import { useState } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRouter } from "expo-router";
import { NavigationContext } from "expo-router/react-navigation";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BackHandler, Platform } from "react-native";
import type { HouseView } from "@repo/house-scene/view";

const state = vi.hoisted(() => ({
  session: {} as Record<string, unknown>,
  house: null as unknown,
  toast: vi.fn(),
  select: vi.fn<(id: string) => Promise<boolean>>(),
  openLink: vi.fn(),
}));

// The drawing says nothing; what it was asked to show is kept.
vi.mock("../app-ahead", () => ({ AppAhead: () => null }));
vi.mock("../../house/house", () => ({
  useHouse: (view: unknown) => {
    state.house = view;
    return { arrived: true, hurry: () => undefined };
  },
}));
vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(state.toast),
}));
vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => state.session,
}));
vi.mock("@/lib/connection/use-connection", () => ({
  useConnection: () => ({ isOffline: false }),
}));
vi.mock("@/lib/test-lab", () => ({ isFirebaseTestLab: () => false }));
vi.mock("@/lib/select-chapter", () => ({
  useSelectChapter: () => state.select,
}));
vi.mock("@/lib/chat/open-link", () => ({ openMessageLink: state.openLink }));

import { FrappClientProvider } from "@repo/hooks";
import {
  CRU,
  fakeCouncilApi,
  NORTH,
  PANHELLENIC,
  provedAt,
  refuse,
  SOUTH,
} from "@repo/hooks/test-council-api";
import { forgetCouncilFlow } from "@repo/hooks/use-council-flow";
import { START_WORDS } from "@repo/validation";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";
import { landingThenPath } from "../../shell/land-in-app";
import { HOME_PATH, SHELL_PATHS } from "../../shell/places";
import { timing } from "@repo/theme/phone";
import { FrappUi } from "../../ui/provider";
import { CouncilFlow } from "./council-flow";

const IFC = "Interfraternity Council";

/**
 * The phone's screens for starting a council. Which step comes when, what is
 * asked of the API and how each failure goes is `use-council-flow.spec.tsx`'s:
 * here is that each is drawn and wired, and what only a phone has: its back
 * button and its swipe.
 */
describe("starting a council on the phone", () => {
  const router = vi.mocked(useRouter)();
  const os = Platform.OS;
  const navigation = {
    setOptions: vi.fn(),
    getParent: () => undefined,
    isFocused: () => true,
    addListener: () => () => undefined,
  };
  let { api, sent, client } = fakeCouncilApi();
  let tree: ReactTestRenderer | undefined;
  const { find, press } = pressByLabel(() => tree!);
  const words = () => screenText(tree!);
  const house = () => state.house as HouseView;

  const wait = (ms = 0) =>
    act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });
  /**
   * What was asked of the API is answered and drawn, and what that asks for
   * next: a read is drawn only once the wait it came back in is over.
   */
  const settle = async () => {
    for (let read = 0; read < 4; read += 1) await wait(timing.searchDebounce);
  };
  const tap = async (label: string | RegExp) => {
    await press(label);
    await settle();
  };
  const type = async (label: string, value: string) => {
    const [field] = find(label, "onChangeText");
    if (!field) throw new Error(`No field named ${label}`);
    await act(async () => field.props.onChangeText(value));
    await settle();
  };

  /** The flow, in whichever space was gone into last, as the app has it. */
  function InSpace({ queries }: { queries: QueryClient }) {
    const [space, setSpace] = useState<string | null>(null);
    state.select.mockImplementation(async (id) => {
      setSpace(id);
      return true;
    });
    return (
      <QueryClientProvider client={queries}>
        <FrappClientProvider client={client} chapterId={space}>
          <FrappUi>
            <CouncilFlow />
          </FrappUi>
        </FrappClientProvider>
      </QueryClientProvider>
    );
  }
  async function draw() {
    const queries = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    await act(async () => {
      tree = create(
        <NavigationContext.Provider value={navigation as never}>
          <InSpace queries={queries} />
        </NavigationContext.Provider>,
      );
    });
    await settle();
  }
  /** As far as the last thing asked, for a school proved before. */
  async function toYou() {
    api.mine = [provedAt(CRU, "casey@cru.edu")];
    await draw();
    await tap(IFC);
    expect(words()).toContain(START_WORDS.nameTitle);
  }
  async function started() {
    for (let beat = 0; beat < 5; beat += 1) await wait(timing.setUpBeat);
    expect(words()).toContain(START_WORDS.contacted);
  }
  /** Android's back: the newest listener still subscribed answers it. */
  async function pressBack() {
    const { calls, results } = vi.mocked(BackHandler.addEventListener).mock;
    const at = calls.findLastIndex(
      (_, index) =>
        vi.mocked(results[index]!.value.remove).mock.calls.length === 0,
    );
    let answered: boolean | null | undefined = false;
    await act(async () => {
      answered = calls[at]?.[1]({} as never);
    });
    return answered;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    ({ api, sent, client } = fakeCouncilApi());
    state.session = {
      status: "authenticated",
      userId: "u-casey",
      email: "casey@gmail.com",
    };
    vi.mocked(router.canGoBack).mockReturnValue(false);
    forgetCouncilFlow();
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    Platform.OS = os;
    vi.useRealTimers();
    forgetCouncilFlow();
  });

  it("goes from an address at the school to its councils", async () => {
    await draw();
    expect(house()).toMatchObject({ place: "room", room: "council" });
    await press(START_WORDS.schoolMissing);
    expect(state.openLink).toHaveBeenCalledWith(START_WORDS.schoolMissingMail);

    await type(START_WORDS.schoolEmail, "casey@cru.edu");
    await tap(START_WORDS.sendCode);
    expect(words()).toContain(START_WORDS.codeTitle);
    // The address's field is still there until this one has the keyboard.
    const code = tree!.root
      .findAll(({ props }) => typeof props.onChangeText === "function")
      .at(-1)!;
    await act(async () => code.props.onChangeText("123456"));
    await settle();
    expect(words()).toContain(START_WORDS.whichCouncil);
    expect(words()).toContain(CRU.name);
  });

  it("says at the field that an address is no school's", async () => {
    await draw();
    await type(START_WORDS.schoolEmail, "casey@gmail.com");
    await tap(START_WORDS.sendCode);
    expect(words()).toContain(START_WORDS.notASchoolEmail);
    expect(sent).toEqual([]);
  });

  it("asks which school an address several share is at", async () => {
    api.domains["hudson.edu"] = [NORTH, SOUTH];
    await draw();
    await type(START_WORDS.schoolEmail, "casey@hudson.edu");
    await tap(START_WORDS.sendCode);
    expect(words()).toContain(START_WORDS.whichSchool);
    await tap(SOUTH.name);
    expect(words()).toContain(START_WORDS.codeTitle);
    expect(sent[0]!.school).toBe(SOUTH.id);
  });

  it("looks for the school of an address it doesn't know", async () => {
    api.found = [NORTH];
    await draw();
    await type(START_WORDS.schoolEmail, "casey@students.edu");
    await tap(START_WORDS.sendCode);
    await type(START_WORDS.school, "Hudson");
    await tap(`${NORTH.name}, ${NORTH.short_name}`);
    expect(words()).toContain(START_WORDS.codeTitle);
    expect(sent[0]!.school).toBe(NORTH.id);
  });

  it("has each council that is there with what can be done with it, over the new ones", async () => {
    api.mine = [provedAt(CRU, "casey@cru.edu")];
    api.councils = [
      PANHELLENIC,
      { ...PANHELLENIC, id: "c-mine", name: "CRU MGC", standing: "member" },
    ];
    await draw();
    expect(words()).toContain(START_WORDS.councilsThere);
    expect(words()).toContain(START_WORDS.startedBy("Ashleigh Howard"));
    expect(words()).toContain(START_WORDS.councilsNew);
    // Asking agrees to them: a yes makes them a member.
    expect(words()).toContain(START_WORDS.terms.terms);
    await tap(`${START_WORDS.ask}, ${PANHELLENIC.name}`);
    expect(find(`${START_WORDS.ask}, ${PANHELLENIC.name}`)).toEqual([]);
    expect(words()).toContain(START_WORDS.asked);
    await tap(`${START_WORDS.openCouncil}, CRU MGC`);
    expect(state.select).toHaveBeenCalledWith("c-mine");
    expect(router.replace).toHaveBeenCalledOnce();
  });

  it("has a council of another kind named first", async () => {
    api.mine = [provedAt(CRU, "casey@cru.edu")];
    await draw();
    await tap("Another council");
    await tap(START_WORDS.continue);
    expect(words()).toContain(START_WORDS.councilName);
    await type(START_WORDS.councilName, "CRU Greek Council");
    await tap(START_WORDS.continue);
    expect(words()).toContain(START_WORDS.nameTitle);
    expect(house().name).toBe("CRU Greek Council");
  });

  it("starts it, says where the approval goes, and opens its setup", async () => {
    await toYou();
    expect(words()).toContain(START_WORDS.terms.lead.trim());
    await tap("President");
    expect(house().seat).toMatchObject({ title: "President" });
    await tap(START_WORDS.setUpCouncil);
    await started();
    expect(words()).toContain("casey@cru.edu");
    expect(words()).toContain(START_WORDS.willEmail);
    expect(find(START_WORDS.back)).toEqual([]);
    await tap(START_WORDS.setUpYourCouncil);
    expect(router.replace).toHaveBeenCalledExactlyOnceWith(
      landingThenPath(SHELL_PATHS.setup),
    );
  });

  it("takes a title in the founder's own words", async () => {
    await toYou();
    await tap(START_WORDS.otherTitle);
    await type(START_WORDS.ownTitle, "Recruitment Chair");
    await tap(START_WORDS.setUpCouncil);
    await started();
    expect(sent.at(-1)!.body).toMatchObject({
      title_key: "custom",
      custom_title: "Recruitment Chair",
    });
  });

  it("offers one press more when the council couldn't be started", async () => {
    api.create = () => refuse({ status: 503 });
    await toYou();
    await tap("President");
    await tap(START_WORDS.setUpCouncil);
    expect(state.toast).toHaveBeenCalledOnce();
    api.create = () => undefined;
    await act(async () => state.toast.mock.calls[0]![0].retry());
    await started();
  });

  describe("going back", () => {
    it("goes a step, then to the screen it was opened from, or to the app", async () => {
      vi.mocked(router.canGoBack).mockReturnValue(true);
      await toYou();
      await tap(START_WORDS.back);
      expect(words()).toContain(START_WORDS.whichCouncil);
      await tap(START_WORDS.back);
      expect(router.back).toHaveBeenCalledOnce();
      expect(router.replace).not.toHaveBeenCalled();
      vi.mocked(router.canGoBack).mockReturnValue(false);
      await tap(START_WORDS.back);
      expect(router.replace).toHaveBeenCalledExactlyOnceWith(HOME_PATH);
    });

    it("is held while the council is being made, and goes into it after", async () => {
      Platform.OS = "android";
      await toYou();
      await tap("President");
      await press(START_WORDS.setUpCouncil);
      await wait();
      expect(find(START_WORDS.back)).toEqual([]);
      expect(await pressBack()).toBe(true);
      expect(router.replace).not.toHaveBeenCalled();
      await started();
      expect(await pressBack()).toBe(true);
      await settle();
      expect(router.replace).toHaveBeenCalledExactlyOnceWith(
        landingThenPath(SHELL_PATHS.setup),
      );
    });

    it("never by an iPhone's swipe, which would leave the whole flow", async () => {
      await draw();
      expect(navigation.setOptions).toHaveBeenLastCalledWith({
        gestureEnabled: false,
      });
    });
  });

  it("sends a session that ended to sign in", async () => {
    state.session = { status: "unauthenticated" };
    await draw();
    expect(router.replace).toHaveBeenCalledWith("/sign-in");
  });
});
