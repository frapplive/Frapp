import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HouseView } from "@repo/house-scene/view";

const state = vi.hoisted(() => ({
  session: {} as Record<string, unknown>,
  spaces: [] as unknown[],
  house: null as unknown,
  push: vi.fn(),
  replace: vi.fn(),
  toast: vi.fn(),
  select: vi.fn<(id: string) => Promise<boolean>>(),
  drop: vi.fn<() => Promise<boolean>>(),
}));

vi.mock("next/navigation", () => {
  const router = { push: state.push, replace: state.replace };
  return { usePathname: () => null, useRouter: () => router };
});
vi.mock("@repo/hooks/use-chapters", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useAccessibleChapters: () => ({ data: state.spaces }),
}));
vi.mock("@/lib/auth/select-chapter", () => ({
  useSelectChapter: () => state.select,
}));
vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => ({ isOffline: false }),
}));
vi.mock("../../shell/confirm-drop-uploads", () => ({
  useConfirmDropUploads: () => ({ confirmDrop: state.drop, dialog: null }),
}));
vi.mock("../use-start-session", () => ({
  useStartSession: () => state.session,
}));
// The drawing says nothing; what it was asked to show is kept.
vi.mock("../../house/house", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useHouse: (view: unknown) => {
    state.house = view;
    return { arrived: true, hurry: () => undefined };
  },
  useHouseStage: () => "up",
}));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(state.toast),
}));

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
import { FrappClientProvider } from "@repo/hooks";
import { ERROR_CARD_WORDS, START_WORDS } from "@repo/validation";
import {
  HOME_PATH,
  JOIN_PATH,
  SIGN_IN_PATH,
  START_COUNCIL_PATH,
} from "../../routes";
import { PAGE_PATHS } from "../../shell/pages";
import { CouncilPage } from "./council-page";

const IFC = "Interfraternity Council";

/**
 * The web's screens for starting a council. Which step comes when, what is
 * asked of the API and how each failure goes is `use-council-flow.spec.tsx`'s:
 * here is that each is drawn and wired, and what only a browser has: its
 * address, and its own Back.
 */
describe("starting a council on the web", () => {
  let { api, sent, client } = fakeCouncilApi();
  let shown: ReturnType<typeof render> | null = null;
  const house = () => state.house as HouseView;
  const button = (name: string | RegExp) =>
    screen.findByRole("button", { name });
  const heading = (name: string) => screen.findByRole("heading", { name });
  const press = async (name: string | RegExp) =>
    fireEvent.click(await button(name));
  const type = async (label: string, value: string) =>
    fireEvent.change(await screen.findByRole("textbox", { name: label }), {
      target: { value },
    });
  /** The page, in whichever space was gone into last, as the app has it. */
  function InSpace({ queries }: { queries: QueryClient }) {
    const [space, setSpace] = useState<string | null>(null);
    state.select.mockImplementation(async (id) => {
      setSpace(id);
      return true;
    });
    return (
      <QueryClientProvider client={queries}>
        <FrappClientProvider client={client} chapterId={space}>
          <CouncilPage />
        </FrappClientProvider>
      </QueryClientProvider>
    );
  }
  function draw() {
    const queries = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    shown = render(<InSpace queries={queries} />);
  }
  /** Its rows are ticked a beat apart. */
  const started = () =>
    screen.findByRole(
      "heading",
      { name: START_WORDS.contacted },
      { timeout: 5_000 },
    );
  /** As far as the last thing asked, for a school proved before. */
  async function toYou() {
    api.mine = [provedAt(CRU, "casey@cru.edu")];
    draw();
    await press(IFC);
    await heading(START_WORDS.nameTitle);
  }

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true, advanceTimeDelta: 60 });
    vi.clearAllMocks();
    ({ api, sent, client } = fakeCouncilApi());
    state.session = {
      state: "signed-in",
      userId: "u-casey",
      email: "casey@gmail.com",
      asking: false,
      recheck: vi.fn(),
    };
    state.spaces = [];
    state.drop.mockResolvedValue(true);
    forgetCouncilFlow();
  });
  afterEach(() => {
    cleanup();
    forgetCouncilFlow();
    vi.useRealTimers();
  });

  it("goes from an address at the school to its councils", async () => {
    draw();
    expect((await button(START_WORDS.sendCode)).textContent).toBe(
      START_WORDS.sendCode,
    );
    expect(house()).toMatchObject({ place: "room", room: "council" });
    expect(
      screen
        .getByRole("link", { name: START_WORDS.schoolMissing })
        .getAttribute("href"),
    ).toBe(START_WORDS.schoolMissingMail);

    await type(START_WORDS.schoolEmail, "casey@cru.edu");
    await press(START_WORDS.sendCode);
    await heading(START_WORDS.codeTitle);
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "123456" },
    });
    await heading(START_WORDS.whichCouncil);
    screen.getByText(CRU.name);
  });

  it("says at the field that an address is no school's", async () => {
    draw();
    await type(START_WORDS.schoolEmail, "casey@gmail.com");
    await press(START_WORDS.sendCode);
    await screen.findByText(START_WORDS.notASchoolEmail);
    expect(screen.getByRole("textbox")).toHaveAccessibleDescription(
      START_WORDS.notASchoolEmail,
    );
    expect(sent).toEqual([]);
  });

  it("asks which school an address several share is at", async () => {
    api.domains["hudson.edu"] = [NORTH, SOUTH];
    draw();
    await type(START_WORDS.schoolEmail, "casey@hudson.edu");
    await press(START_WORDS.sendCode);
    await heading(START_WORDS.whichSchool);
    await press(SOUTH.name);
    await heading(START_WORDS.codeTitle);
    expect(sent[0]!.school).toBe(SOUTH.id);
  });

  it("looks for the school of an address it doesn't know", async () => {
    api.found = [NORTH];
    draw();
    await type(START_WORDS.schoolEmail, "casey@students.edu");
    await press(START_WORDS.sendCode);
    await type(START_WORDS.school, "Hudson");
    await press(`${NORTH.name}, ${NORTH.short_name}`);
    await heading(START_WORDS.codeTitle);
    expect(sent[0]!.school).toBe(NORTH.id);
  });

  it("has each council that is there with what can be done with it, over the new ones", async () => {
    api.mine = [provedAt(CRU, "casey@cru.edu")];
    api.councils = [
      PANHELLENIC,
      { ...PANHELLENIC, id: "c-mine", name: "CRU MGC", standing: "member" },
    ];
    draw();
    const there = within(
      await screen.findByRole("region", { name: START_WORDS.councilsThere }),
    );
    there.getAllByText(START_WORDS.startedBy("Ashleigh Howard"));
    // Asking agrees to them: a yes makes them a member.
    there.getByRole("link", { name: START_WORDS.terms.terms });
    fireEvent.click(
      there.getByRole("button", {
        name: `${START_WORDS.ask}, ${PANHELLENIC.name}`,
      }),
    );
    const asked = await there.findByRole("button", {
      name: `${START_WORDS.asked}, ${PANHELLENIC.name}`,
    });
    expect(asked).toHaveProperty("ariaBusy", "true");
    expect(sent.at(-1)!.body).toEqual({ accept_terms_privacy: true });
    fireEvent.click(
      there.getByRole("button", {
        name: `${START_WORDS.openCouncil}, CRU MGC`,
      }),
    );
    await waitFor(() => expect(state.replace).toHaveBeenCalledWith(HOME_PATH));
    expect(state.select).toHaveBeenCalledWith("c-mine");
    screen.getByRole("region", { name: START_WORDS.councilsNew });
  });

  it("has a council of another kind named first", async () => {
    api.mine = [provedAt(CRU, "casey@cru.edu")];
    draw();
    await press("Another council");
    const named = await button(START_WORDS.continue);
    expect(named).toHaveProperty("ariaDisabled", "true");
    await type(START_WORDS.councilName, "CRU Greek Council");
    await press(START_WORDS.continue);
    await heading(START_WORDS.nameTitle);
    expect(house().name).toBe("CRU Greek Council");
  });

  it("starts it, says where the approval goes, and opens its setup", async () => {
    await toYou();
    const start = await button(START_WORDS.setUpCouncil);
    expect(start).toHaveProperty("ariaDisabled", "true");
    const president = screen.getByRole("button", { name: "President" });
    fireEvent.click(president);
    expect(president.getAttribute("aria-pressed")).toBe("true");
    expect(house().seat).toMatchObject({ title: "President" });

    await press(START_WORDS.setUpCouncil);
    await started();
    screen.getByText("casey@cru.edu");
    screen.getByText(START_WORDS.willEmail);
    expect(screen.queryByRole("button", { name: "Back" })).toBeNull();
    await press(START_WORDS.setUpYourCouncil);
    await waitFor(() =>
      expect(state.replace).toHaveBeenCalledWith(PAGE_PATHS.setup),
    );
  });

  it("takes a title in the founder's own words", async () => {
    await toYou();
    await press("Something else");
    await type(START_WORDS.ownTitle, "Recruitment Chair");
    await press(START_WORDS.setUpCouncil);
    await started();
    expect(sent.at(-1)!.body).toMatchObject({
      title_key: "custom",
      custom_title: "Recruitment Chair",
    });
  });

  it("offers one press more when the council couldn't be started", async () => {
    api.create = () => refuse({ status: 503 });
    await toYou();
    await press("President");
    await press(START_WORDS.setUpCouncil);
    await waitFor(() => expect(state.toast).toHaveBeenCalledOnce());
    api.create = () => undefined;
    await act(async () => state.toast.mock.calls[0]![0].retry());
    await started();
  });

  it("goes back a step, and out of the first to where they were", async () => {
    await toYou();
    await press("Back");
    await heading(START_WORDS.whichCouncil);
    await press("Back");
    expect(state.push).toHaveBeenCalledWith(JOIN_PATH);

    shown!.unmount();
    state.spaces = [{ id: "ch-ktg" }];
    draw();
    await heading(START_WORDS.whichCouncil);
    await press("Back");
    expect(state.push).toHaveBeenLastCalledWith(HOME_PATH);
  });

  it("sends a session that ended to sign in, and back here after", async () => {
    state.session = { ...state.session, state: "signed-out", userId: null };
    draw();
    await waitFor(() =>
      expect(state.replace).toHaveBeenCalledWith(
        `${SIGN_IN_PATH}?redirectTo=${encodeURIComponent(START_COUNCIL_PATH)}`,
      ),
    );
  });

  it("can be asked again when who is signed in couldn't be read", async () => {
    const recheck = vi.fn();
    state.session = { ...state.session, state: "failed", recheck };
    draw();
    await screen.findByText(ERROR_CARD_WORDS.title);
    await press(ERROR_CARD_WORDS.retry);
    expect(recheck).toHaveBeenCalledOnce();
  });
});
