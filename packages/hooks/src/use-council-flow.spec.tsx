import { type ReactNode, useEffect, useRef } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { START_WORDS } from "@repo/validation";
import {
  forgetCouncilFlow,
  useCouncilFlow,
  type CouncilFlow,
  type CouncilStep,
} from "./use-council-flow";
import {
  CRU,
  fakeCouncilApi,
  NORTH,
  PANHELLENIC,
  provedAt,
  refuse,
  SOUTH,
} from "./test-council-api";
import { FrappClientProvider } from "./use-frapp-client";

/*
 * Starting a council, which web and the phone both draw, over an API that
 * answers as the real one does (`test-council-api.ts`).
 */

describe("useCouncilFlow", () => {
  let { api, sent, funnel, client } = fakeCouncilApi();
  let active: string | null = null;
  const say = vi.fn();
  const go = { back: vi.fn(), toSetup: vi.fn(), intoApp: vi.fn() };
  const selectChapter = vi.fn(async (id: string) => {
    active = id;
    return true;
  });
  const mayLeave = vi.fn(async () => true);

  let queries = new QueryClient();
  /** Both apps drop what they hold of a space once another one is theirs. */
  function Space({ children }: { children: ReactNode }) {
    const last = useRef(active);
    useEffect(() => {
      if (last.current && last.current !== active) queries.clear();
      last.current = active;
    });
    return children;
  }
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queries}>
      <FrappClientProvider client={client} chapterId={active}>
        <Space>{children}</Space>
      </FrappClientProvider>
    </QueryClientProvider>
  );

  let signedIn = true;
  function open(email = "casey@gmail.com") {
    const hook = renderHook(
      () =>
        useCouncilFlow({
          app: "web",
          account: signedIn
            ? { userId: "u-casey", email }
            : { userId: null, email: null },
          records: true,
          offline: false,
          waits: { typing: 0, beat: 0, longest: 2_000 },
          calls: { selectChapter, mayLeave },
          say,
          go,
        }),
      { wrapper },
    );
    return {
      get now() {
        return hook.result.current;
      },
      rerender: hook.rerender,
      unmount: hook.unmount,
      do: (what: (flow: CouncilFlow) => void) =>
        act(async () => what(hook.result.current)),
      until: (step: CouncilStep) =>
        waitFor(() => {
          hook.rerender();
          expect(hook.result.current.step).toBe(step);
          expect(hook.result.current.known).toBe(true);
        }),
    };
  }
  type Page = ReturnType<typeof open>;

  /** From the school's councils to the last thing asked. */
  async function toYou(page: Page) {
    await page.do((flow) => flow.pickType("ifc"));
    await page.do((flow) => flow.pickTitle(flow.titles[0]!.key));
    await waitFor(() => expect(page.now.named.ready).toBe(true));
  }

  beforeEach(() => {
    ({ api, sent, funnel, client } = fakeCouncilApi());
    active = null;
    signedIn = true;
    vi.clearAllMocks();
    mayLeave.mockImplementation(async () => true);
    selectChapter.mockImplementation(async (id) => {
      active = id;
      return true;
    });
    queries = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    forgetCouncilFlow();
  });
  afterEach(() => {
    onlineManager.setOnline(true);
    forgetCouncilFlow();
  });

  describe("the school", () => {
    it("isn't asked for once it is proved", async () => {
      api.mine = [provedAt(CRU, "casey@cru.edu")];
      const page = open();
      expect(page.now.known).toBe(false);
      await page.until("councils");
      expect(page.now.title.line).toBe(CRU.name);
      expect(page.now.house.name).toBe("CRU");
      expect(sent).toEqual([]);
      expect(funnel).toEqual(["start-describe-council reached"]);
    });

    it("is picked by someone who proved several", async () => {
      api.mine = [provedAt(NORTH, "a@north.edu"), provedAt(CRU, "a@cru.edu")];
      const page = open();
      await page.until("campus");
      expect(page.now.campuses).toEqual([NORTH, CRU]);
      await page.do((flow) => flow.pickCampus(CRU.id));
      await page.until("councils");
      expect(page.now.approvalEmail).toBe("a@cru.edu");
    });

    it("is proved by signing in with an address there, with no code", async () => {
      const page = open("casey@cru.edu");
      await page.until("councils");
      expect(sent.map(({ path }) => path)).toEqual([
        "/v1/schools/{schoolId}/verification/sign-in",
      ]);
      expect(page.now.approvalEmail).toBe("casey@cru.edu");
      expect(funnel).toContain("start-verify-school finished");
    });

    it("falls back to a code, with the address there, when signing in didn't prove it", async () => {
      api.signIn = () => refuse({ status: 409, code: "school.email.taken" });
      const page = open("casey@cru.edu");
      await page.until("email");
      expect(page.now.form.email).toBe("casey@cru.edu");
      expect(page.now.form.error).toBeNull();
    });

    it("asks which campus, for an address several share", async () => {
      api.domains["hudson.edu"] = [NORTH, SOUTH];
      const page = open("casey@hudson.edu");
      await page.until("campus");
      await page.do((flow) => flow.pickCampus(SOUTH.id));
      await page.until("councils");
      expect(sent[0]!.school).toBe(SOUTH.id);
    });

    it("is found by the address typed, goes up on the banner, and takes a code", async () => {
      const page = open();
      await page.until("email");
      await page.do((flow) => flow.typeEmail("casey@cru.edu"));
      await waitFor(() => expect(page.now.house.name).toBe("CRU"));
      await page.do((flow) => flow.send());
      await page.until("code");
      expect(sent).toEqual([
        {
          path: "/v1/schools/{schoolId}/verification",
          school: CRU.id,
          body: { email: "casey@cru.edu" },
        },
      ]);
      expect(page.now.title.line).toContain("casey@cru.edu");
      const dark = page.now.house.light;
      await page.do((flow) => flow.form.setCode("123"));
      expect(page.now.house.light).toBeGreaterThan(dark);
      await page.do((flow) => flow.form.check("123456"));
      await page.until("councils");
    });

    it("sends the digits again from the toast after a dropped connection", async () => {
      api.confirm = () => {
        throw new TypeError("Failed to fetch");
      };
      const page = open();
      await page.until("email");
      await page.do((flow) => flow.typeEmail("casey@cru.edu"));
      await page.do((flow) => flow.send());
      await page.until("code");
      await page.do((flow) => flow.form.setCode("123456"));
      await page.do((flow) => flow.form.check("123456"));
      await waitFor(() => expect(say).toHaveBeenCalled());
      expect(page.now.form.code).toBe("123456");
      api.confirm = () => undefined;
      await page.do(() => say.mock.lastCall![2]());
      await page.until("councils");
    });

    it("counts a wrong code, clears it, and stays", async () => {
      api.confirm = () =>
        refuse({
          status: 400,
          code: "school.code.wrong",
          message: "That code isn't right.",
        });
      const page = open();
      await page.until("email");
      await page.do((flow) => flow.typeEmail("casey@cru.edu"));
      await page.do((flow) => flow.send());
      await page.until("code");
      await page.do((flow) => flow.form.setCode("123456"));
      await page.do((flow) => flow.form.check("123456"));
      await waitFor(() => expect(page.now.form.wrongCodes).toBe(1));
      expect(page.now.form.error).toBe("That code isn't right.");
      expect(page.now.form.code).toBe("");
      expect(page.now.step).toBe("code");
      expect(funnel).toContain("start-verify-school failed");
    });

    it("goes back from the code to the address as it was typed", async () => {
      const page = open();
      await page.until("email");
      await page.do((flow) => flow.typeEmail("casey@cru.edu"));
      await page.do((flow) => flow.send());
      await page.until("code");
      await page.do((flow) => flow.back!());
      expect(page.now.step).toBe("email");
      expect(page.now.form.email).toBe("casey@cru.edu");
    });

    it.each(["casey@gmail.com", "casey"])(
      "won't send to %s, which is no school's",
      async (address) => {
        const page = open();
        await page.until("email");
        await page.do((flow) => flow.typeEmail(address));
        await page.do((flow) => flow.send());
        await waitFor(() =>
          expect(page.now.form.error).toBe(START_WORDS.notASchoolEmail),
        );
        expect(page.now.step).toBe("email");
        expect(sent).toEqual([]);
      },
    );

    it("asks which school an address no school is known by is at", async () => {
      api.found = [NORTH];
      const page = open();
      await page.until("email");
      await page.do((flow) => flow.typeEmail("casey@students.edu"));
      await page.do((flow) => flow.send());
      await page.until("school");
      await page.do((flow) => flow.typeSchool("Hudson"));
      await waitFor(() => expect(page.now.schools?.rows).toHaveLength(1));
      await page.do((flow) => flow.pickSchool(flow.schools!.rows[0]!));
      await page.until("code");
      expect(sent[0]).toMatchObject({
        school: NORTH.id,
        body: { email: "casey@students.edu" },
      });
      expect(page.now.house.name).toBe(NORTH.short_name);
    });

    it("says on the address why a code to a campus was refused", async () => {
      api.domains["hudson.edu"] = [NORTH, SOUTH];
      api.send = () =>
        refuse({
          status: 409,
          code: "school.email.taken",
          message: "Another account uses that address.",
        });
      const page = open();
      await page.until("email");
      await page.do((flow) => flow.typeEmail("casey@hudson.edu"));
      await page.do((flow) => flow.send());
      await page.until("campus");
      await page.do((flow) => flow.pickCampus(NORTH.id));
      await page.until("email");
      expect(page.now.form.error).toBe("Another account uses that address.");
    });
  });

  describe("which council", () => {
    beforeEach(() => {
      api.mine = [provedAt(CRU, "casey@cru.edu")];
    });

    it("offers no type the school has, but always another", async () => {
      api.councils = [PANHELLENIC, { ...PANHELLENIC, council_type: "other" }];
      const page = open();
      await page.until("councils");
      expect(page.now.types.map(({ type }) => type)).toEqual([
        "ifc",
        "nphc",
        "mgc",
        "other",
      ]);
    });

    it("asks to join one that is there, and its row says so", async () => {
      const page = open();
      await page.until("councils");
      await page.do((flow) => flow.ask(flow.existing[0]!));
      await waitFor(() => expect(page.now.existing[0]!.standing).toBe("asked"));
    });

    it("says when asking failed", async () => {
      api.ask = () => refuse({ status: 500 });
      const page = open();
      await page.until("councils");
      await page.do((flow) => flow.ask(flow.existing[0]!));
      await waitFor(() => expect(say).toHaveBeenCalledOnce());
      expect(page.now.existing[0]!.standing).toBe("none");
    });

    it("has one of no known type named, starting from its school", async () => {
      const page = open();
      await page.until("councils");
      await page.do((flow) => flow.pickType("other"));
      expect(page.now.step).toBe("council-name");
      expect(page.now.ownName).toBe("CRU ");
      expect(page.now.nameEnough).toBe(false);
      await page.do((flow) => flow.toYou());
      expect(page.now.step).toBe("council-name");
      await page.do((flow) => flow.typeName("CRU Greek Council "));
      await page.do((flow) => flow.toYou());
      expect(page.now.step).toBe("you");
      expect(page.now.house.name).toBe("CRU Greek Council");
      await page.do((flow) => flow.back!());
      expect(page.now.step).toBe("council-name");
    });

    it("drops a title picked for another type, and keeps the rest for next time", async () => {
      const page = open();
      await page.until("councils");
      await toYou(page);
      const picked = page.now.titleKey;
      await page.do((flow) => flow.back!());
      await page.do((flow) => flow.pickType("ifc"));
      expect(page.now.titleKey).toBe(picked);
      page.unmount();

      const again = open();
      await again.until("councils");
      await again.do((flow) => flow.pickType("ifc"));
      expect(again.now.titleKey).toBe(picked);
      await again.do((flow) => flow.back!());
      await again.do((flow) => flow.pickType("nphc"));
      expect(again.now.titleKey).toBeNull();
      expect(again.now.unmet).toBe(START_WORDS.needed("Title"));
    });
  });

  describe("starting it", () => {
    beforeEach(() => {
      api.mine = [provedAt(CRU, "casey@cru.edu")];
    });

    it("makes it, goes into it, and waits on the Frapp team", async () => {
      const page = open();
      await page.until("councils");
      await toYou(page);
      expect(page.now.house.seat).toEqual({
        title: "President",
        name: "Casey Cartwright",
      });
      await page.do((flow) => flow.start());
      await page.until("waiting");
      expect(sent.at(-1)).toEqual({
        path: "/v1/councils",
        school: undefined,
        body: {
          school_id: CRU.id,
          council_type: "ifc",
          name: "CRU IFC",
          title_key: "president",
          accept_terms_privacy: true,
        },
      });
      expect(selectChapter).toHaveBeenCalledWith("c-new");
      expect(page.now.rows.map(({ words, state }) => [words, state])).toEqual([
        ["Casey Cartwright, President", "done"],
        ["2 channels", "done"],
      ]);
      expect(page.now.house.flags).toBe(true);
      expect(funnel).toEqual([
        "start-describe-council reached",
        "start-describe-council finished",
        "start-open-council reached",
        "start-open-council finished",
      ]);
      await page.do((flow) => flow.enter());
      expect(go.toSetup).toHaveBeenCalledOnce();
      expect(selectChapter).toHaveBeenCalledOnce();
    });

    it("says who and what it came with to someone who has a chapter already", async () => {
      active = "c-old";
      queries.setQueryData(
        ["channels"],
        ["general", "exec", "social"].map((name) => ({
          id: name,
          name,
          type: "PUBLIC",
        })),
      );
      const page = open();
      await page.until("councils");
      await toYou(page);
      await page.do((flow) => flow.start());
      await page.until("waiting");
      expect(page.now.rows.map(({ words, state }) => [words, state])).toEqual([
        ["Casey Cartwright, President", "done"],
        ["2 channels", "done"],
      ]);
      expect(page.now.house.seat).toEqual({
        title: "President",
        name: "Casey Cartwright",
      });
    });

    it("sends a title of their own", async () => {
      const page = open();
      await page.until("councils");
      await toYou(page);
      await page.do((flow) => flow.pickTitle("custom"));
      expect(page.now.unmet).not.toBeNull();
      await page.do((flow) => flow.start());
      expect(sent).toEqual([]);
      await page.do((flow) => flow.typeTitle(" Recruitment Chair "));
      await page.do((flow) => flow.start());
      await page.until("waiting");
      expect(sent.at(-1)!.body).toMatchObject({
        title_key: "custom",
        custom_title: "Recruitment Chair",
      });
    });

    it("is never made twice, and is gone into from the last step when that failed", async () => {
      selectChapter.mockImplementationOnce(async () => false);
      const page = open();
      await page.until("councils");
      await toYou(page);
      await page.do((flow) => {
        flow.start();
        flow.start();
      });
      await page.until("waiting");
      await page.do((flow) => flow.start());
      expect(sent.filter(({ path }) => path === "/v1/councils")).toHaveLength(
        1,
      );
      await page.do((flow) => flow.enter());
      await waitFor(() => expect(go.toSetup).toHaveBeenCalledOnce());
    });

    it("goes back to the councils when someone else just started it", async () => {
      api.create = () => {
        api.councils = [
          PANHELLENIC,
          { ...PANHELLENIC, id: "c-ifc", council_type: "ifc" },
        ];
        refuse({
          status: 409,
          code: "council.type_taken",
          message: "CRU has an IFC on Frapp already.",
        });
      };
      const page = open();
      await page.until("councils");
      await toYou(page);
      await page.do((flow) => flow.start());
      await page.until("councils");
      expect(say.mock.calls[0]![0]).toBe("CRU has an IFC on Frapp already.");
      await waitFor(() => expect(page.now.existing).toHaveLength(2));
      expect(funnel).toContain("start-open-council failed");
    });

    it("stays where it was when the API didn't answer, and one press does it", async () => {
      api.create = () => refuse({ status: 503 });
      const page = open();
      await page.until("councils");
      await toYou(page);
      await page.do((flow) => flow.start());
      await waitFor(() => expect(page.now.startFailure).not.toBeNull());
      expect(page.now.step).toBe("you");
      expect(page.now.startFailure!.retry).toBe(true);
      api.create = () => undefined;
      await page.do((flow) => flow.start());
      await page.until("waiting");
    });

    it("asks nothing of the API offline", async () => {
      const page = open();
      await page.until("councils");
      await toYou(page);
      onlineManager.setOnline(false);
      await page.do((flow) => flow.start());
      expect(say).toHaveBeenCalledOnce();
      expect(page.now.step).toBe("you");
      expect(sent).toEqual([]);
    });

    it("stays while something of the space they are in would be lost", async () => {
      mayLeave.mockImplementation(async () => false);
      const page = open();
      await page.until("councils");
      await toYou(page);
      await page.do((flow) => flow.start());
      expect(page.now.step).toBe("you");
      expect(sent).toEqual([]);
      expect(funnel).not.toContain("start-open-council reached");
    });
  });

  it("waits to know who is here, with their schools already read", async () => {
    api.mine = [provedAt(CRU, "casey@cru.edu")];
    const before = open();
    await before.until("councils");
    before.unmount();
    signedIn = false;
    const page = open();
    expect(page.now.known).toBe(false);
    signedIn = true;
    await page.until("councils");
  });

  it("records schools that couldn't be read", async () => {
    vi.spyOn(client, "GET").mockImplementation((async () => ({
      error: { status: 500 },
    })) as never);
    open();
    await waitFor(() => expect(funnel).toContain("start-verify-school failed"));
  });

  it("can be asked again when the schools couldn't be read", async () => {
    const mine = vi.spyOn(client, "GET").mockImplementationOnce((async () => ({
      error: { status: 500 },
    })) as never);
    const page = open();
    await waitFor(() => expect(page.now.failure).not.toBeNull());
    expect(page.now.known).toBe(false);
    await page.do((flow) => flow.failure!.retry());
    await page.until("email");
    mine.mockRestore();
  });
});
