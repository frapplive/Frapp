import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { bidVoteFacts, useRushBidVoteAbout } from "./rush-bid-vote-about";
import { rushCandidateFixture, rushPipelineFixture } from "./rush-fixtures";
import { createHookWrapper } from "./test-utils";
import type { RushContact, RushNote } from "./use-rush-pipeline";

const TODAY = "2026-11-24";
const contact = (kind: RushContact["kind"], contacted_on: string) => ({
  kind,
  contacted_on,
});

describe("bidVoteFacts", () => {
  const facts = (
    last_contact_on: string | null,
    contacts: ReturnType<typeof contact>[],
  ) =>
    bidVoteFacts({ last_contact_on }, contacts, TODAY).map(
      (fact) => fact.words,
    );

  it("says when they were last met, and the last contact when it came after", () => {
    const met = [
      contact("in_person", "2026-11-10"),
      contact("in_person", "2026-11-12"),
    ];
    expect(facts("2026-11-12", met)).toEqual(["Met in person November 12"]);
    expect(
      facts("2026-11-14", [...met, contact("text", "2026-11-14")]),
    ).toEqual(["Met in person November 12", "Last contact November 14"]);
  });

  it("says the last contact alone of somebody never met, or that there is none", () => {
    expect(facts("2026-11-14", [contact("call", "2026-11-14")])).toEqual([
      "Last contact November 14",
    ]);
    expect(facts(null, [])).toEqual(["No contact logged yet"]);
  });
});

describe("useRushBidVoteAbout", () => {
  const note = (id: string, day: number): RushNote => ({
    id,
    candidate_id: "p1",
    author_id: "u2",
    author_name: "Finn Gallagher",
    body: `Note ${id}`,
    created_at: `2026-11-${String(day).padStart(2, "0")}T12:00:00Z`,
    updated_at: `2026-11-${String(day).padStart(2, "0")}T12:00:00Z`,
  });
  const THREE = [note("a", 10), note("b", 12), note("c", 11)];
  type Options = Parameters<typeof useRushBidVoteAbout>[0];

  function about(
    options: Partial<Options> = {},
    {
      permissions = ["*"],
      notes = THREE as RushNote[] | "waiting" | null,
    }: { permissions?: string[]; notes?: RushNote[] | "waiting" | null } = {},
  ) {
    /** Whose notes were asked for. */
    const asked: string[] = [];
    const GET = vi.fn(
      async (path: string, sent?: { params: { path: { id: string } } }) => {
        switch (path) {
          case "/v1/users/me":
            return { data: { id: "me" } };
          case "/v1/users/me/permissions":
            return { data: { permissions } };
          case "/v1/chapters/current":
            return { data: { id: "c1", enabled_modules: { rush: true } } };
          case "/v1/rush/pipeline":
            return {
              data: rushPipelineFixture({
                candidates: [
                  rushCandidateFixture({ last_contact_on: "2026-11-14" }),
                  rushCandidateFixture({ id: "p2" }),
                ],
              }),
            };
          case "/v1/rush/candidates/{id}/contacts":
            return { data: [] };
          case "/v1/rush/candidates/{id}/notes":
            asked.push(sent!.params.path.id);
            if (notes === "waiting") return new Promise<never>(() => undefined);
            return notes ? { data: notes } : { error: { statusCode: 403 } };
          default:
            return { data: [] };
        }
      },
    );
    const initialProps: Options = {
      name: { candidateId: "p1", key: "n1:1", turnout: null, split: null },
      ...options,
    };
    const view = renderHook((props: Options) => useRushBidVoteAbout(props), {
      wrapper: createHookWrapper({
        client: { GET },
        chapterId: "c1",
        userId: "me",
      }),
      initialProps,
    });
    return {
      ...view,
      asked,
      reads: () => GET.mock.calls.map(([path]) => path),
      become: (next: Partial<Options>) =>
        view.rerender({ ...initialProps, ...next }),
      ready: () =>
        waitFor(() => expect(view.result.current.loading).toBe(false)),
    };
  }
  const shown = ({ result }: ReturnType<typeof about>) =>
    result.current.notes.map(({ id }) => id);

  it("says the notes are on their way while they are", async () => {
    const view = about({}, { notes: "waiting" });
    await waitFor(() => expect(view.result.current.loadingNotes).toBe(true));
    expect(view.result.current.loading).toBe(true);
    expect(shown(view)).toEqual([]);
  });

  it("shows the two newest notes, and the rest once asked for", async () => {
    const view = about();
    expect(view.result.current.loading).toBe(true);
    await view.ready();
    expect(view.result.current.loadingNotes).toBe(false);
    // Three notes: folding would hide just one.
    expect(shown(view)).toEqual(["b", "c", "a"]);
    expect(view.result.current.showAll).toBeNull();

    const four = about({}, { notes: [...THREE, note("d", 8)] });
    await four.ready();
    expect(shown(four)).toEqual(["b", "c"]);
    expect(four.result.current.showAll?.label).toBe("Show all 4");
    act(() => four.result.current.showAll!.show());
    expect(shown(four)).toEqual(["b", "c", "a", "d"]);
    expect(four.result.current.showAll).toBeNull();
    // The next person's are folded again.
    four.become({
      name: { candidateId: "p2", key: "n2:1", turnout: null, split: null },
    });
    await four.ready();
    expect(shown(four)).toEqual(["b", "c"]);
  });

  it("shows one on a small phone, and once there is a result", async () => {
    const small = about({ few: true });
    await small.ready();
    expect(shown(small)).toEqual(["b"]);
    const split = { yes: 3, no: 1, abstain: 0, line: "3 yes, 1 no" };
    const over = about({
      name: { candidateId: "p1", key: "n1:1", turnout: null, split },
    });
    await over.ready();
    expect(shown(over)).toEqual(["b"]);
    expect(over.result.current.facts).toEqual([]);
  });

  it("reads the next person ahead", async () => {
    const view = about({ upNext: { candidateId: "p2" } });
    await view.ready();
    await waitFor(() => expect([...view.asked].sort()).toEqual(["p1", "p2"]));
  });

  it("asks for nothing a voter's role doesn't read", async () => {
    const outside = about({}, { permissions: ["members:view"] });
    await outside.ready();
    expect(outside.reads()).not.toContain("/v1/rush/pipeline");
    expect(outside.result.current).toMatchObject({
      notes: [],
      facts: [],
      failed: false,
    });
    // Recruitment without its notes: how lately anyone was in touch.
    const viewer = about({}, { permissions: ["members:view", "rush:view"] });
    await viewer.ready();
    expect(viewer.asked).toEqual([]);
    expect(viewer.result.current.notes).toEqual([]);
    expect(viewer.result.current.facts.map(({ key }) => key)).toEqual(["last"]);
  });

  it("reads nothing for a wall the whole room looks at", async () => {
    const view = about({ hidden: true });
    await view.ready();
    expect(view.reads()).not.toContain("/v1/rush/pipeline");
    expect(view.result.current.notes).toEqual([]);
  });

  it("says the notes couldn't be read, with another go", async () => {
    const view = about({}, { notes: null });
    await waitFor(() => expect(view.result.current.failed).toBe(true));
    const before = view.asked.length;
    act(() => view.result.current.tryAgain());
    await waitFor(() => expect(view.asked.length).toBeGreaterThan(before));
  });
});
