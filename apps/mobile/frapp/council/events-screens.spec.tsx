import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A council's Calendar on the phone (#8909): the list, one event, a chapter at
 * it, and New event. Web's `events-page.spec.tsx` on the same page state. The
 * API is a stand-in at the client.
 */
const h = vi.hoisted(() => ({
  permissions: ["*"] as string[],
  GET: vi.fn(),
  POST: vi.fn(),
  PUT: vi.fn(),
  DELETE: vi.fn(),
  nav: vi.fn(),
  copied: vi.fn(),
}));

vi.mock("react-native", async () => {
  const { reactNativeStub, RenderingFlatList } =
    await import("@/test/react-native-stub");
  return { ...reactNativeStub, FlatList: RenderingFlatList };
});
vi.mock("expo-keep-awake", () => ({ useKeepAwake: vi.fn() }));
vi.mock("@/lib/share-code-picture", () => ({ shareCodePicture: vi.fn() }));
vi.mock("@/lib/chat/share-csv", () => ({ shareCsv: vi.fn() }));
vi.mock("@repo/ui/phone/copy", () => ({ copyText: h.copied }));
vi.mock("@/frapp/shell/use-shell-nav", () => ({ useShellNav: () => h.nav }));
vi.mock("@/frapp/shell/use-shell-access", () => ({
  useShellAccess: () => ({
    access: {
      permissions: h.permissions,
      enabledModules: {},
      kind: "council",
      recruitmentModel: "open_bidding",
    },
  }),
}));
vi.mock("@/frapp/council/council-notice", () => ({
  CouncilNotice: () => null,
}));

import { useRouter } from "expo-router";
import { CALENDAR_WORDS, FrappClientProvider } from "@repo/hooks";
import { COUNCIL_CHECK_IN_WORDS as CHECK_IN } from "@repo/hooks/council-check-in";
import { COUNCIL_EVENT_WORDS as WORDS } from "@repo/hooks/council-events";
import { dropAllKeptDrafts } from "@repo/hooks/kept-drafts";
import { CONTROL_WORDS, moreLabel } from "@repo/validation";
import { CouncilEventFormScreen } from "@/frapp/council/event-form-screen";
import {
  CouncilEventChapterScreen,
  CouncilEventScreen,
} from "@/frapp/council/event-screen";
import { CouncilCalendarScreen } from "@/frapp/council/calendar-screen";
import { councilEventPath } from "@/frapp/shell/places";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

// At noon, so what began an hour ago began today whenever this runs.
vi.useFakeTimers({ toFake: ["Date"], now: new Date().setHours(12, 0, 0, 0) });
const HOUR = 60 * 60_000;
const from = (hours: number) =>
  new Date(Date.now() + hours * HOUR).toISOString();
const chapter = (id: string, name: string, here: number) => ({
  id,
  name,
  mark_text: null,
  color: "#b3261e",
  needed: 8,
  here,
  people: here,
});
const EVENT = {
  id: "e1",
  name: "Hazing prevention",
  description: null,
  location: "Union 214",
  starts_at: from(-1),
  ends_at: from(1),
  chapter_ids: null,
  need_kind: "number",
  need_value: 8,
  need_roles: [],
  check_in_open: false,
  check_in_used: false,
  chapters: [chapter("chi", "Chi Phi", 3), chapter("beta", "Beta Theta Pi", 8)],
  people: 11,
};
const PEOPLE = {
  people: [
    {
      id: "p1",
      name: "Ana Diaz",
      title: "President",
      roles: [],
      typed: false,
      checked_in_at: from(-1),
    },
    {
      id: "p2",
      name: "Sam Ortiz",
      title: null,
      roles: [],
      typed: true,
      checked_in_at: from(-1),
    },
  ],
  semester: [],
};
const OPEN = { ...EVENT, check_in_open: true, check_in_used: true };
/** What the big screen's own read answers, by its link's key. */
const LIVE = {
  council: { id: "council-1", name: "Northfield IFC", mark_text: "IFC" },
  name: EVENT.name,
  open: true,
  code: {
    url: "https://x.test/council-check-in?council=e1&t=live",
    rotates_in_ms: 20_000,
    window_ms: 30_000,
  },
  people: 12,
  chapters: [],
};
let event: object = EVENT;
let live: object = { data: LIVE };
/** The council itself, as `GET /v1/chapters/current` answers it. */
let council: object = {};

let tree: ReactTestRenderer | undefined;
const settle = () => act(async () => void (await vi.dynamicImportSettled()));
const said = () => screenText(tree!);
const draw = async (page: ReactElement) => {
  await act(async () => {
    tree = create(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <FrappClientProvider client={h as never} chapterId="council-1">
          <FrappUi>{page}</FrappUi>
        </FrappClientProvider>
      </QueryClientProvider>,
    );
  });
  // A chapter's names are read once its event is in.
  await settle();
  await settle();
  return said();
};
const find = (label: string | RegExp, does: string) =>
  tree!.root.findAll(
    (one) =>
      typeof one.props.accessibilityLabel === "string" &&
      (typeof label === "string"
        ? one.props.accessibilityLabel === label
        : label.test(one.props.accessibilityLabel)) &&
      typeof one.props[does] === "function",
  );
const reads = () =>
  h.GET.mock.calls.filter(([path]) => path === "/v1/council-screens/{key}");
const press = async (label: string | RegExp) => {
  const nodes = find(label, "onPress");
  expect(nodes.length, `nothing to press at ${String(label)}`).toBeGreaterThan(
    0,
  );
  await act(async () =>
    nodes.at(-1)!.props.onPress({ nativeEvent: { pageX: 0, pageY: 0 } }),
  );
  await settle();
};
const type = async (label: string | RegExp, words: string) => {
  const nodes = find(label, "onChangeText");
  expect(
    nodes.length,
    `nothing to type in at ${String(label)}`,
  ).toBeGreaterThan(0);
  await act(async () => nodes.at(-1)!.props.onChangeText(words));
};

beforeEach(() => {
  vi.clearAllMocks();
  dropAllKeptDrafts();
  h.permissions = ["*"];
  event = EVENT;
  live = { data: LIVE };
  council = {};
  h.GET.mockImplementation((path: string) =>
    path === "/v1/council-screens/{key}"
      ? Promise.resolve(live)
      : Promise.resolve({
          data:
            path === "/v1/chapters/current"
              ? council
              : path === "/v1/council/events"
                ? [EVENT]
                : path === "/v1/council/events/{id}"
                  ? event
                  : path.endsWith("/links")
                    ? {
                        screen: "https://x.test/event-code/k",
                        picture: "https://x",
                      }
                    : path.endsWith("/chapters/{chapterId}")
                      ? PEOPLE
                      : [],
        }),
  );
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

describe("a council's Calendar on the phone", () => {
  it("lists what is coming and opens one", async () => {
    const words = await draw(<CouncilCalendarScreen />);
    expect(words).toContain("Hazing prevention");
    expect(words).toContain("8 from each chapter");
    await press(/^Hazing prevention/);
    expect(useRouter().push).toHaveBeenCalledWith(councilEventPath("e1"));
  });

  it("gives New event only to the officers who run it", async () => {
    await draw(<CouncilCalendarScreen />);
    expect(find(/^New event/, "onPress").length).toBeGreaterThan(0);
    act(() => tree?.unmount());
    h.permissions = ["members:view"];
    expect(await draw(<CouncilCalendarScreen />)).toContain(
      "Hazing prevention",
    );
    expect(find(/^New event/, "onPress")).toHaveLength(0);
  });

  it("starts New event on the day the calendar is at", async () => {
    await draw(<CouncilCalendarScreen initialDay="2027-02-02" />);
    await press(/^New event/);
    expect(h.nav).toHaveBeenCalledWith("/council-event-new?day=2027-02-02");
  });

  it("tells a member who can't open the calendar so", async () => {
    h.permissions = [];
    expect(await draw(<CouncilCalendarScreen />)).toContain(WORDS.noAccess);
    expect(
      h.GET.mock.calls.filter(([path]) => path === "/v1/council/events"),
    ).toHaveLength(0);
  });

  it("says the calendar didn't load, with a way to read it again", async () => {
    h.GET.mockResolvedValue({ error: { statusCode: 500, message: "no" } });
    expect(await draw(<CouncilCalendarScreen />)).toContain(
      CALENDAR_WORDS.cantLoad,
    );
  });

  it("is read only while the council isn't paying, and keeps the names", async () => {
    council = { name: "Northfield IFC", chat_only: true };
    const words = await draw(<CouncilCalendarScreen />);
    expect(words).toContain("Read only");
    expect(words).toContain("Hazing prevention");
    expect(find(/^New event/, "onPress")).toHaveLength(0);
    act(() => tree?.unmount());
    const one = await draw(<CouncilEventScreen eventId="e1" />);
    expect(one).toContain("Read only");
    expect(one).not.toContain(WORDS.checkInClosed);
    expect(find(/^Chi Phi/, "onPress").length).toBeGreaterThan(0);
  });
});

describe("New event on the phone", () => {
  it("creates one asking a percent of every chapter", async () => {
    const saved = vi.fn();
    h.POST.mockResolvedValue({ data: EVENT });
    await draw(
      <CouncilEventFormScreen
        editing={null}
        onClose={vi.fn()}
        onSaved={saved}
      />,
    );
    await type(WORDS.name, "Risk training");
    await press(new RegExp(`^${WORDS.percent}`));
    await type(new RegExp(`^${WORDS.percent}`), "80");
    await press(WORDS.create);
    expect(h.POST.mock.calls[0]?.[1].body).toMatchObject({
      name: "Risk training",
      chapter_ids: null,
      need_kind: "percent",
      need_value: 80,
    });
    expect(saved).toHaveBeenCalled();
  });

  it("doesn't send one without a name", async () => {
    await draw(
      <CouncilEventFormScreen
        editing={null}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    );
    await press(WORDS.create);
    expect(h.POST).not.toHaveBeenCalled();
  });
});

describe("Edit on the phone", () => {
  it("sends the whole event, changed, and nothing until it is", async () => {
    const saved = vi.fn();
    h.PUT.mockResolvedValue({ data: EVENT });
    await draw(
      <CouncilEventFormScreen
        editing={EVENT as never}
        onClose={vi.fn()}
        onSaved={saved}
      />,
    );
    await press(WORDS.save);
    expect(h.PUT).not.toHaveBeenCalled();
    await type(WORDS.name, "Hazing prevention night");
    await press(WORDS.save);
    expect(h.PUT.mock.calls[0]?.[1]).toMatchObject({
      params: { path: { id: "e1" } },
      body: {
        name: "Hazing prevention night",
        need_kind: "number",
        need_value: 8,
      },
    });
    expect(saved).toHaveBeenCalled();
  });
});

describe("one event on the phone", () => {
  it("deletes one after asking", async () => {
    h.DELETE.mockResolvedValue({});
    await draw(<CouncilEventScreen eventId="e1" />);
    await press(moreLabel(EVENT.name));
    await press(WORDS.delete);
    expect(h.DELETE).not.toHaveBeenCalled();
    await press(WORDS.delete);
    expect(h.DELETE.mock.calls[0]?.[1].params.path).toEqual({ id: "e1" });
  });

  it("counts each chapter, opens check-in, and hands on its link and picture", async () => {
    h.PUT.mockResolvedValue({ data: { ...EVENT, check_in_open: true } });
    const words = await draw(<CouncilEventScreen eventId="e1" />);
    expect(words).toContain("11 of 16 here");
    expect(words.indexOf("Chi Phi")).toBeLessThan(
      words.indexOf("Beta Theta Pi"),
    );
    expect(words).toContain(WORDS.checkInClosed);
    const [toggle] = tree!.root.findAll(
      (one) =>
        one.props.accessibilityRole === "switch" &&
        typeof one.props.onValueChange === "function",
    );
    await act(async () => toggle!.props.onValueChange(true));
    await settle();
    expect(h.PUT.mock.calls[0]?.[1].body).toEqual({ open: true });
    expect(said()).toContain(WORDS.checkInOpen);
    await press(moreLabel(EVENT.name));
    await press(new RegExp(`^${WORDS.copyLink}`));
    expect(h.copied.mock.calls[0]?.[0]).toBe("https://x.test/event-code/k");
    await press(moreLabel(EVENT.name));
    expect(said()).toContain(WORDS.sharePicture);
  });

  it("shows the live code over the phone, never the picture's", async () => {
    event = OPEN;
    await draw(<CouncilEventScreen eventId="e1" />);
    expect(reads()).toHaveLength(0);
    await press(WORDS.showCodeShort);
    await settle();
    expect(reads()[0]?.[1].params.path).toEqual({ key: "k" });
    expect(said()).toContain(CHECK_IN.scan);
    expect(
      tree!.root.findAllByProps({ accessibilityLabel: CHECK_IN.codeLabel }),
    ).not.toHaveLength(0);
    expect(said()).toContain("12 here");
    await press(CONTROL_WORDS.close);
    expect(said()).not.toContain(CHECK_IN.scan);
  });

  it("holds the code back until check-in is open", async () => {
    await draw(<CouncilEventScreen eventId="e1" />);
    expect(find(WORDS.showCodeShort, "onPress")).toHaveLength(0);
  });

  it("says when check-in closed under the code, and when it can't load", async () => {
    event = OPEN;
    live = { data: { ...LIVE, open: false, code: null } };
    await draw(<CouncilEventScreen eventId="e1" />);
    await press(WORDS.showCodeShort);
    await settle();
    expect(said()).toContain(CHECK_IN.closed);
    await press(CONTROL_WORDS.close);
    live = { error: { statusCode: 500, code: "unknown", message: "" } };
    await press(WORDS.showCodeShort);
    await settle();
    expect(said()).toContain(CHECK_IN.screenFailed);
    live = { data: LIVE };
    await press(CHECK_IN.tryAgain);
    await settle();
    expect(said()).toContain(CHECK_IN.scan);
  });

  it("wears its day's end once it is over, with no code to show", async () => {
    event = {
      ...EVENT,
      starts_at: from(-30),
      ends_at: from(-28),
      check_in_used: true,
    };
    const words = await draw(<CouncilEventScreen eventId="e1" />);
    expect(words).toContain("11 came · 1 of 2 chapters sent enough");
    expect(words).toContain(WORDS.short);
    expect(words).toContain(WORDS.full);
    expect(find(WORDS.showCodeShort, "onPress")).toHaveLength(0);
  });

  it("holds one chapter, thirty, and none at all", async () => {
    event = { ...EVENT, chapters: [chapter("chi", "Chi Phi", 3)] };
    expect(await draw(<CouncilEventScreen eventId="e1" />)).toContain(
      "Chi Phi",
    );
    act(() => tree?.unmount());
    event = {
      ...EVENT,
      chapters: Array.from({ length: 30 }, (_, at) =>
        chapter(`c${at}`, `Chapter ${at}`, at % 9),
      ),
    };
    expect(await draw(<CouncilEventScreen eventId="e1" />)).toContain(
      "Chapter 29",
    );
    act(() => tree?.unmount());
    event = { ...EVENT, chapter_ids: [], chapters: [], people: 0 };
    const words = await draw(<CouncilEventScreen eventId="e1" />);
    expect(words).toContain(WORDS.councilOnly);
    expect(words).not.toContain(WORDS.chapters);
    expect(find(WORDS.showCodeShort, "onPress")).toHaveLength(0);
  });

  it("shows a council member the counts and nothing to run", async () => {
    h.permissions = ["members:view"];
    const words = await draw(<CouncilEventScreen eventId="e1" />);
    expect(words).toContain("11 of 16 here");
    expect(words).not.toContain(WORDS.checkInClosed);
    expect(find(moreLabel(EVENT.name), "onPress")).toHaveLength(0);
    expect(find(/^Chi Phi/, "onPress")).toHaveLength(0);
  });

  it("says a deleted event is gone", async () => {
    h.GET.mockResolvedValue({
      error: { statusCode: 404, code: "council_event.not_found", message: "" },
    });
    expect(await draw(<CouncilEventScreen eventId="e1" />)).toContain(
      WORDS.gone,
    );
  });

  it("names who came from one chapter, and only a typed name has a menu", async () => {
    const words = await draw(
      <CouncilEventChapterScreen eventId="e1" chapterId="chi" />,
    );
    expect(words).toContain("3 of 8 here");
    expect(words).toContain("Ana Diaz");
    expect(find(moreLabel("Ana Diaz"), "onPress")).toHaveLength(0);
    expect(find(moreLabel("Sam Ortiz"), "onPress").length).toBeGreaterThan(0);
  });
});
