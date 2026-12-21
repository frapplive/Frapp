import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  linkFilingAsk,
  linkFilingNote,
  useLinkFilingPicker,
} from "./link-filing";
import { documentRow, folderRow } from "./resources-fixtures";
import { createHookWrapper } from "./test-utils";
import type { GoogleDriveLinkFiling } from "./use-google-drive-links";

const LINK = "https://drive.google.com/file/d/1AbC_dEf-GhIjKlMnOp/view";
const ok = (data: unknown) => ({
  data,
  error: undefined,
  response: { ok: true, status: 200 },
});

const FOLDERS = [
  folderRow("Bylaws", { id: "f-bylaws", who_can_see: null }),
  folderRow("Cabinet", { id: "f-cabinet", who_can_see: ["role:cab"] }),
  folderRow("Rush", { id: "f-rush", who_can_see: ["tier:act"] }),
  folderRow("Rush / Flyers", { id: "f-flyers", who_can_see: ["tier:act"] }),
];
const OPTIONS = {
  options: [
    { entry: "tier:exec", kind: "tier", id: "exec", name: "Exec" },
    { entry: "tier:act", kind: "tier", id: "act", name: "Actives" },
    { entry: "role:cab", kind: "role", id: "cab", name: "Cabinet" },
  ].map((one) => ({ color: null, tier_id: null, user_ids: [], ...one })),
  always: ["tier:exec"],
};
const FILING: GoogleDriveLinkFiling = {
  document: null,
  places: [
    { folder_id: null, reach: "wider" },
    { folder_id: "f-bylaws", reach: "wider" },
    { folder_id: "f-cabinet", reach: "same" },
    { folder_id: "f-flyers", reach: "wider" },
  ],
  suggested_folder_id: "f-cabinet",
  channel: { id: "c1", name: "cabinet", who_can_see: ["role:cab"] },
};

function picker(filing: Partial<GoogleDriveLinkFiling> = {}, post = vi.fn()) {
  const onAdded = vi.fn();
  const onFailed = vi.fn();
  const GET = vi.fn((path: string) =>
    Promise.resolve(ok(path.endsWith("folders") ? FOLDERS : OPTIONS)),
  );
  const { result } = renderHook(
    () =>
      useLinkFilingPicker({
        link: LINK,
        filing: { ...FILING, ...filing },
        askAgain: vi.fn(),
        onAdded,
        onFailed,
      }),
    {
      wrapper: createHookWrapper({
        client: { GET, POST: post },
        chapterId: "chap-1",
      }),
    },
  );
  return { result, onAdded, onFailed, post };
}

const ready = async (made: ReturnType<typeof picker>) => {
  await waitFor(() =>
    expect(made.result.current.roleOptions.length).toBeGreaterThan(0),
  );
  await waitFor(() => expect(made.result.current.state).toBe("ready"));
};

const place = (made: ReturnType<typeof picker>, label: string) =>
  made.result.current.sections
    .flatMap((section) => section.places)
    .find((one) => one.label === label)!;

describe("useLinkFilingPicker", () => {
  it("opens on the suggested folder, and says who each folder shows it to", async () => {
    const made = picker();
    await ready(made);
    const { sections, note, unmet, isChosen } = made.result.current;
    expect(
      sections.map(({ title, places }) => [
        title,
        places.map(({ label, meta }) => `${label}: ${meta}`),
      ]),
    ).toEqual([
      ["Suggested", ["Cabinet: Same people as #cabinet"]],
      [
        "All folders",
        [
          "Top of Documents: Everyone in the chapter",
          "Bylaws: Everyone in the chapter",
          "Flyers: Rush · Actives",
        ],
      ],
    ]);
    expect(isChosen(place(made, "Cabinet"))).toBe(true);
    expect(note).toEqual({
      warns: false,
      text: "The same people who saw the link in #cabinet.",
    });
    expect(unmet).toBeNull();
  });

  it("asks again where it could go when that couldn't be read, then opens on the suggestion", async () => {
    const askAgain = vi.fn();
    const GET = vi.fn((path: string) =>
      Promise.resolve(ok(path.endsWith("folders") ? FOLDERS : OPTIONS)),
    );
    const { result, rerender } = renderHook(
      ({ filing }: { filing: GoogleDriveLinkFiling | null }) =>
        useLinkFilingPicker({
          link: LINK,
          filing,
          askAgain,
          onAdded: vi.fn(),
          onFailed: vi.fn(),
        }),
      {
        initialProps: { filing: null as GoogleDriveLinkFiling | null },
        wrapper: createHookWrapper({ client: { GET }, chapterId: "chap-1" }),
      },
    );
    expect(result.current.state).toBe("failed");
    act(() => result.current.retry());
    expect(askAgain).toHaveBeenCalledTimes(1);
    rerender({ filing: FILING });
    await waitFor(() => expect(result.current.state).toBe("ready"));
    expect(result.current.note?.text).toBe(
      "The same people who saw the link in #cabinet.",
    );
    // A later read of the same thing never moves the pick.
    rerender({ filing: { ...FILING, suggested_folder_id: "f-bylaws" } });
    expect(result.current.note?.warns).toBe(false);
  });

  it("starts with nothing chosen when nothing fits, and waits for a folder", async () => {
    const made = picker({ suggested_folder_id: null });
    await ready(made);
    expect(made.result.current.sections.map(({ title }) => title)).toEqual([
      "All folders",
    ]);
    expect(made.result.current.unmet).toBe("Choose a folder");
    act(() => made.result.current.submit());
    expect(made.post).not.toHaveBeenCalled();
  });

  it("warns before a folder more people can see", async () => {
    const made = picker();
    await ready(made);
    act(() => made.result.current.choose(place(made, "Bylaws")));
    expect(made.result.current.note).toEqual({
      warns: true,
      text: "Everyone in the chapter will see it. The link was only in #cabinet.",
    });
    act(() => made.result.current.setWho("channel"));
    expect(made.result.current.whoValue).toBe("Only #cabinet");
    expect(made.result.current.note).toEqual({
      warns: false,
      text: "Only people who can see #cabinet will see it.",
    });
  });

  it("searches every folder, in one list", async () => {
    const made = picker();
    await ready(made);
    act(() => made.result.current.setQuery("fly"));
    expect(made.result.current.sections).toHaveLength(1);
    expect(made.result.current.sections[0]).toMatchObject({
      title: null,
      places: [{ label: "Flyers" }],
    });
    act(() => made.result.current.setQuery("zzz"));
    expect(made.result.current.noMatch).toBe(true);
  });

  it("never adds to a folder the search has hidden", async () => {
    const made = picker();
    await ready(made);
    act(() => made.result.current.setQuery("fly"));
    expect(made.result.current.unmet).toBe("Choose a folder");
    expect(made.result.current.note).toBeNull();
    act(() => made.result.current.submit());
    expect(made.post).not.toHaveBeenCalled();
    act(() => made.result.current.setQuery(""));
    expect(made.result.current.isChosen(place(made, "Cabinet"))).toBe(true);
    expect(made.result.current.unmet).toBeNull();
  });

  it("adds it to the folder, following the folder", async () => {
    const doc = documentRow("Waiver.pdf", { id: "d1" });
    const made = picker({}, vi.fn().mockResolvedValue(ok(doc)));
    await ready(made);
    act(() => made.result.current.submit());
    await waitFor(() => expect(made.onAdded).toHaveBeenCalled());
    expect(made.onAdded).toHaveBeenCalledWith(
      { id: "d1", title: "Waiver.pdf" },
      "Added to Cabinet",
    );
    expect(made.post).toHaveBeenCalledWith("/v1/google-drive-links", {
      body: { link: LINK, folder: "Cabinet" },
    });
  });

  it("sends the channel's own list, or the roles ticked with the ones always kept", async () => {
    const made = picker({}, vi.fn().mockResolvedValue(ok(documentRow("a"))));
    await ready(made);
    act(() => made.result.current.choose(place(made, "Top of Documents")));
    act(() => made.result.current.setWho("channel"));
    act(() => made.result.current.submit());
    await waitFor(() => expect(made.onAdded).toHaveBeenCalledTimes(1));
    expect(made.onAdded.mock.calls[0]![1]).toBe("Added to Documents");
    expect(made.post.mock.calls[0]![1]).toEqual({
      body: { link: LINK, who_can_see: ["role:cab"] },
    });
    act(() => made.result.current.setWho("roles"));
    act(() => made.result.current.roles.setPicked("tier:act", true));
    act(() => made.result.current.submit());
    await waitFor(() => expect(made.onAdded).toHaveBeenCalledTimes(2));
    expect(made.post.mock.calls[1]![1].body.who_can_see).toEqual([
      "tier:exec",
      "tier:act",
    ]);
  });

  it("offers the channel's readers only when a list can hold them", async () => {
    const made = picker({
      channel: { id: "c1", name: "cabinet", who_can_see: null },
    });
    await ready(made);
    expect(made.result.current.whoOptions.map(({ value }) => value)).toEqual([
      "folder",
      "roles",
    ]);
  });

  it("hands back the server's own words when Frapp can't open the file", async () => {
    // GoogleDriveLinkService's own refusal, a 400.
    const reason =
      "Frapp can’t open that file. In Google Drive, set it to Anyone with the link, or share it with bot@example.com as a Viewer, then add it again.";
    const made = picker(
      {},
      vi.fn().mockResolvedValue({
        data: undefined,
        error: { statusCode: 400, message: reason },
        response: { ok: false, status: 400 },
      }),
    );
    await ready(made);
    act(() => made.result.current.submit());
    await waitFor(() => expect(made.onFailed).toHaveBeenCalledWith(reason));
    expect(made.onAdded).not.toHaveBeenCalled();
  });
});

describe("linkFilingNote", () => {
  const base = { who: "folder", audience: "Actives", channel: "cabinet" };
  it.each([
    [
      { reach: "narrower" },
      false,
      "Not everyone in #cabinet will see it here.",
    ],
    [
      { reach: "wider", audience: "Limited" },
      true,
      "People outside #cabinet will see it. The link was only in #cabinet.",
    ],
    [
      { reach: "wider", channel: null },
      true,
      "Actives will see it. Fewer people can see the document it came from.",
    ],
    [
      { reach: "wider", channel: null, audience: "Limited" },
      true,
      "More people will see it than can see the document it came from.",
    ],
    [{ reach: "same", channel: null }, false, "Actives will see it."],
    [{ reach: null, channel: null }, false, "Actives will see it."],
    [
      { reach: null, channel: null, audience: "Limited" },
      false,
      "Whoever can see the folder can see the file.",
    ],
    [
      { reach: "wider", who: "roles" },
      false,
      "Only the roles you choose will see it.",
    ],
  ])("%o", (given, warns, text) => {
    expect(
      linkFilingNote({ ...base, ...given } as Parameters<
        typeof linkFilingNote
      >[0]),
    ).toEqual({ warns, text });
  });
});

describe("linkFilingAsk", () => {
  const source = (target: Record<string, unknown> & { type: string }) => ({
    id: "s1",
    kind: "chat",
    title: "#cabinet",
    detail: null,
    date: null,
    target,
  });

  it("says where the link was found, and asks nothing about any other site", () => {
    const message = source({
      type: "message",
      channel_id: "c1",
      message_id: "m1",
    });
    expect(linkFilingAsk({ url: LINK, title: "Waiver" }, message)).toEqual({
      link: LINK,
      title: "Waiver",
      channel_id: "c1",
      document_id: null,
    });
    expect(
      linkFilingAsk(
        { url: LINK, title: null },
        source({ type: "document", document_id: "d1", page: null }),
      ),
    ).toMatchObject({ channel_id: null, document_id: "d1" });
    expect(
      linkFilingAsk({ url: "https://forms.gle/abc", title: null }, message),
    ).toBeNull();
  });
});
