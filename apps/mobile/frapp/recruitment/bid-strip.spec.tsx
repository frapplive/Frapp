import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RushPipelineCandidate, RushStage } from "@repo/hooks";

/**
 * The bid on a prospect's phone screen (#7501, 3G8; R15Recruit), web's
 * `bid-strip.tsx` on the phone: each state's strip and main button, with
 * and without `rush:bid` and `rush:manage`, the Record an answer sheet
 * (Accepted with the email checked, Declined asked first, Rescind red and
 * last with a reason), and the paid-write hold. Which actions a viewer gets
 * is `@repo/hooks`' `rushBidActions`, with its own spec.
 */
const { state, mutation } = vi.hoisted(() => {
  const state = {
    calls: {} as Record<string, ReturnType<typeof vi.fn>>,
  };
  const mutation = (name: string) => () => {
    state.calls[name] ??= vi.fn();
    return { mutate: state.calls[name], isPending: false };
  };
  return { state, mutation };
});

vi.mock("react-native", async () => {
  const { reactNativeStub, RenderingFlatList } =
    await import("@/test/react-native-stub");
  return { ...reactNativeStub, FlatList: RenderingFlatList };
});
vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useChapterAccent: () => null,
}));
// Subpath imports escape a barrel mock: each write is mocked at its own path.
vi.mock("@repo/hooks/use-rush-pipeline", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-rush-pipeline")>()),
  useRecordRushDecline: mutation("decline"),
  useRecordRushAcceptance: mutation("accept"),
  useConfirmRushAcceptance: mutation("confirm"),
  useRescindRushBid: mutation("rescind"),
}));
vi.mock("@repo/hooks/use-rush", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-rush")>()),
  useBidRushCandidate: mutation("extend"),
}));

import {
  RUSH_BID_STRIP_WORDS as STRIP,
  RUSH_BID_WORDS,
} from "@repo/hooks";
import { rushPipelineAccess } from "@repo/hooks/rush-pipeline";
import { ProspectStrip, useProspectBid } from "@/frapp/recruitment/bid-strip";
import { MoreMenu } from "@/frapp/ui/menu";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

const TODAY = "2026-12-10";

function stage(
  key: string,
  label: string,
  category: RushStage["category"],
  position: number,
): RushStage {
  return {
    id: key,
    chapter_id: "c",
    key,
    label,
    category,
    position,
    hidden: false,
    created_at: "",
    updated_at: "",
  };
}

const STAGES = [
  stage("new", "New", "new", 0),
  stage("bid_ready", "Bid ready", "bid_ready", 0),
  stage("passed", "Passed", "closed", 0),
];

function candidate(
  extra: Partial<RushPipelineCandidate> = {},
): RushPipelineCandidate {
  return {
    id: "p1",
    display_name: "Owen Bradley",
    user_id: null,
    stage: "bid_ready",
    closed_reason: null,
    created_by: "u",
    created_by_name: "Finn Gallagher",
    origin: "manual",
    created_at: `${TODAY}T03:00:00.000Z`,
    tag_ids: [],
    owner_id: null,
    owner_name: null,
    last_contact_on: null,
    follow_up_on: null,
    bid_state: "none",
    bid_extended_at: null,
    bid_extended_by_name: null,
    bid_expires_at: null,
    bid_acceptance_recorded_at: null,
    bid_acceptance_recorded_by_name: null,
    bid_confirm_emailed: false,
    bid_answered_at: null,
    bid_answered_by_name: null,
    bid_answered_via: null,
    bid_rescind_reason: null,
    bid_invite_sent: null,
    ...extra,
  } as RushPipelineCandidate;
}

/** An open bid, out yesterday and expiring in a week. */
const OPEN = {
  bid_state: "extended",
  bid_extended_at: "2026-12-09T15:00:00.000Z",
  bid_extended_by_name: "Cole Hartman",
  bid_expires_at: "2026-12-17T15:00:00.000Z",
} as const;

const BID = ["members:view", "rush:view", "rush:add", "rush:bid"];
const CHAIR = [...BID, "rush:manage"];

const onMove = vi.fn();

/** The screen's header as the bid draws into it: the main button, the "...", the questions. */
function Harness({
  of,
  permissions,
  hold = null,
}: {
  of: RushPipelineCandidate;
  permissions: string[];
  hold?: string | null;
}) {
  const bid = useProspectBid({
    candidate: of,
    stages: STAGES,
    access: rushPipelineAccess(permissions),
    viewerId: "me",
    hold,
    onMove,
  });
  return (
    <>
      <ProspectStrip candidate={of} stages={STAGES} today={TODAY} />
      {bid.action}
      <MoreMenu
        label="More for Owen Bradley"
        entries={[
          ...bid.entries,
          ...(bid.danger.length > 0 ? ["separator" as const, ...bid.danger] : []),
        ]}
      />
      {bid.dialogs}
    </>
  );
}

let tree: ReactTestRenderer | undefined;
const draw = async (
  of: RushPipelineCandidate,
  permissions: string[],
  hold: string | null = null,
) => {
  await act(async () => {
    tree = create(
      <FrappUi>
        <Harness of={of} permissions={permissions} hold={hold} />
      </FrappUi>,
    );
  });
};
const text = () => screenText(tree!);
const find = (label: string | RegExp, handler = "onPress") =>
  tree!.root.findAll(
    (node) =>
      typeof node.props[handler] === "function" &&
      typeof node.props.accessibilityLabel === "string" &&
      (typeof label === "string"
        ? node.props.accessibilityLabel === label
        : label.test(node.props.accessibilityLabel)),
  );
const labels = () =>
  find(/./).map((node) => node.props.accessibilityLabel as string);
const press = async (label: string | RegExp) => {
  const [node] = find(label);
  if (!node) throw new Error(`Nothing to press named ${String(label)}`);
  await act(async () =>
    node.props.onPress({ nativeEvent: { pageX: 0, pageY: 0 } }),
  );
};
const type = async (label: string | RegExp, value: string) => {
  const [node] = find(label, "onChangeText");
  if (!node) throw new Error(`No field named ${String(label)}`);
  await act(async () => node.props.onChangeText(value));
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 10, 12));
  state.calls = {};
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
  vi.useRealTimers();
});

describe("the bid on a prospect's screen", () => {
  it("offers Extend bid in the ... before a bid, to rush:bid only", async () => {
    await draw(candidate(), BID);
    expect(labels()).not.toContain(STRIP.recordAnswer);
    await press("More for Owen Bradley");
    await press(RUSH_BID_WORDS.extend);
    expect(state.calls.extend).toHaveBeenCalledWith("p1", expect.anything());

    act(() => tree?.unmount());
    await draw(candidate(), ["members:view", "rush:view", "rush:add"]);
    await press("More for Owen Bradley");
    expect(labels()).not.toContain(RUSH_BID_WORDS.extend);
  });

  it("shows an open bid's strip and Record an answer, with Accepted and Declined, and no Rescind without rush:manage", async () => {
    await draw(candidate(OPEN), BID);
    expect(text()).toContain("by Cole Hartman");
    await press(STRIP.recordAnswer);
    expect(labels()).toEqual(
      expect.arrayContaining([STRIP.accepted, STRIP.declined]),
    );
    expect(labels()).not.toContain(RUSH_BID_WORDS.rescindTitle);
  });

  it("has no answer to record for a role without rush:bid", async () => {
    await draw(candidate(OPEN), ["members:view", "rush:view", "rush:add"]);
    expect(labels()).not.toContain(STRIP.recordAnswer);
  });

  it("checks the email before recording an acceptance", async () => {
    await draw(candidate(OPEN), BID);
    await press(STRIP.recordAnswer);
    await press(STRIP.accepted);
    expect(text()).toContain(RUSH_BID_WORDS.acceptanceTitle);
    expect(text()).toContain(RUSH_BID_WORDS.acceptanceEmailHint);
    await type(/^Their email/, "not an address");
    await press(RUSH_BID_WORDS.recordAcceptance);
    expect(state.calls.accept).not.toHaveBeenCalled();
    expect(text()).toContain("Check the email address");
    await type(/^Their email/, "owen@example.edu");
    await press(RUSH_BID_WORDS.recordAcceptance);
    expect(state.calls.accept).toHaveBeenCalledWith(
      { candidateId: "p1", email: "owen@example.edu" },
      expect.anything(),
    );
  });

  it("asks before recording a decline", async () => {
    await draw(candidate(OPEN), BID);
    await press(STRIP.recordAnswer);
    await press(STRIP.declined);
    expect(text()).toContain(RUSH_BID_WORDS.declineQuestion("Owen Bradley"));
    expect(state.calls.decline).not.toHaveBeenCalled();
    await press(RUSH_BID_WORDS.recordDecline);
    expect(state.calls.decline).toHaveBeenCalledWith(
      { candidateId: "p1" },
      expect.anything(),
    );
  });

  it("puts Rescind red and last for rush:manage, and asks why first", async () => {
    await draw(candidate(OPEN), CHAIR);
    await press(STRIP.recordAnswer);
    const rows = labels();
    expect(rows.indexOf(RUSH_BID_WORDS.rescindTitle)).toBeGreaterThan(
      rows.indexOf(STRIP.declined),
    );
    await press(RUSH_BID_WORDS.rescindTitle);
    expect(text()).toContain(RUSH_BID_WORDS.rescindQuestion("Owen Bradley"));
    await press(RUSH_BID_WORDS.rescindTitle);
    expect(state.calls.rescind).not.toHaveBeenCalled();
    await type(RUSH_BID_WORDS.rescindReasonLabel, "Grades");
    await press(RUSH_BID_WORDS.rescindTitle);
    expect(state.calls.rescind).toHaveBeenCalledWith(
      { candidateId: "p1", reason: "Grades" },
      expect.anything(),
    );
  });

  it("lets rush:manage confirm a recorded acceptance, and nobody else", async () => {
    const waiting = candidate({
      ...OPEN,
      bid_acceptance_recorded_at: "2026-12-10T01:00:00.000Z",
      bid_acceptance_recorded_by_name: "Cole Hartman",
    });
    await draw(waiting, CHAIR);
    await press(STRIP.confirm);
    expect(state.calls.confirm).toHaveBeenCalledWith(
      { candidateId: "p1" },
      expect.anything(),
    );

    act(() => tree?.unmount());
    await draw(waiting, BID);
    expect(labels()).not.toContain(STRIP.confirm);
  });

  it("offers Extend again on an expired bid", async () => {
    await draw(
      candidate({
        bid_state: "expired",
        bid_extended_at: "2026-12-01T15:00:00.000Z",
        bid_expires_at: "2026-12-08T15:00:00.000Z",
      }),
      BID,
    );
    await press(STRIP.extendAgain);
    expect(state.calls.extend).toHaveBeenCalledWith("p1", expect.anything());
  });

  it("holds the bid's writes under the paid-write hold", async () => {
    await draw(candidate(OPEN), CHAIR, "Billing needs attention");
    await press(STRIP.recordAnswer);
    expect(labels()).not.toContain(STRIP.accepted);
    expect(labels()).not.toContain("More for Owen Bradley");
  });

  it("closes an open prospect from the ..., and reopens a closed one in the first working stage", async () => {
    await draw(candidate({ stage: "new" }), BID);
    await press("More for Owen Bradley");
    await press(STRIP.close);
    expect(onMove).toHaveBeenCalledWith(
      expect.objectContaining({ id: "p1" }),
      [expect.objectContaining({ key: "passed" })],
    );

    act(() => tree?.unmount());
    onMove.mockClear();
    await draw(
      candidate({ stage: "passed", closed_reason: "not_interested" }),
      BID,
    );
    expect(text()).toContain("Passed");
    await press(STRIP.reopen);
    expect(onMove).toHaveBeenCalledWith(
      expect.objectContaining({ id: "p1" }),
      [expect.objectContaining({ key: "new" })],
    );
  });
});
