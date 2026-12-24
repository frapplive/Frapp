import type { ReactNode } from "react";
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
import { FrappClientProvider, type FrappClient } from "./use-frapp-client";

/*
 * Starting a council, which web and the phone both draw, over an API that
 * answers as the real one does. Schools and people are made up (the TV show
 * Greek's).
 */

const CRU = {
  id: "s-cru",
  name: "Cyprus-Rhodes University",
  short_name: "CRU",
};
const NORTH = { id: "s-north", name: "Hudson State North", short_name: "HSN" };
const SOUTH = { id: "s-south", name: "Hudson State South", short_name: "HSS" };
const PANHELLENIC = {
  id: "c-pan",
  name: "CRU Panhellenic",
  council_type: "panhellenic",
  started_by_name: "Ashleigh Howard",
  standing: "none",
};
const CHANNELS = [
  { id: "ch-1", name: "general", type: "PUBLIC" },
  { id: "ch-2", name: "announcements", type: "PUBLIC" },
];

type Refusal = { status: number; code?: string; message?: string };
class Refused extends Error {
  constructor(readonly refusal: Refusal) {
    super(refusal.message ?? "refused");
  }
}
const refuse = (refusal: Refusal) => {
  throw new Refused(refusal);
};
const provedAt = (school: object, email: string) => ({
  school,
  status: "active",
  verified_email: email,
  verified_at: "2026-12-24T00:00:00Z",
});

describe("useCouncilFlow", () => {
  /** What the API knows, and everything it was asked to do. */
  let api = {
    mine: [] as unknown[],
    domains: {} as Record<string, unknown[]>,
    found: [] as unknown[],
    councils: [PANHELLENIC] as unknown[],
    signIn: () => undefined as void,
    send: () => undefined as void,
    confirm: () => undefined as void,
    name: () => undefined as void,
    create: () => undefined as void,
    ask: () => undefined as void,
  };
  let sent: { path: string; school?: string; body?: unknown }[] = [];
  let funnel: string[] = [];
  let active: string | null = null;
  const say = vi.fn();
  const go = { back: vi.fn(), toSetup: vi.fn(), intoApp: vi.fn() };
  const selectChapter = vi.fn(async (id: string) => {
    active = id;
    return true;
  });
  const mayLeave = vi.fn(async () => true);

  const answer = async (work: () => unknown) => {
    try {
      return { data: await work() };
    } catch (cause) {
      if (cause instanceof Refused) return { error: cause.refusal };
      throw cause;
    }
  };
  const client = {
    GET: (
      path: string,
      init: { params?: { query?: Record<string, string> } },
    ) =>
      answer(() => {
        const query = init.params?.query ?? {};
        if (path === "/v1/schools/mine") return api.mine;
        if (path === "/v1/schools/by-domain") {
          return api.domains[query.domain!] ?? [];
        }
        if (path === "/v1/schools") return api.found;
        if (path.endsWith("/councils")) return api.councils;
        if (path === "/v1/users/me") {
          return {
            id: "u-casey",
            first_name: "Casey",
            last_name: "Cartwright",
            display_name: "Casey Cartwright",
          };
        }
        if (path === "/v1/channels") return CHANNELS;
        return null;
      }),
    POST: (
      path: string,
      init: { params?: { path?: { schoolId?: string } }; body?: unknown },
    ) =>
      answer(() => {
        const school = init.params?.path?.schoolId;
        if (path === "/v1/analytics/events") {
          const { name, properties } = init.body as {
            name: string;
            properties: { outcome: string };
          };
          funnel.push(`${name} ${properties.outcome}`);
          return null;
        }
        sent.push({ path, school, body: init.body });
        const email = (init.body as { email?: string } | undefined)?.email;
        const where = [CRU, NORTH, SOUTH].find(({ id }) => id === school)!;
        if (path.endsWith("/verification/sign-in")) {
          api.signIn();
          return provedAt(where, "casey@cru.edu");
        }
        if (path.endsWith("/verification/confirm")) {
          api.confirm();
          return provedAt(where, "casey@students.edu");
        }
        if (path.endsWith("/verification")) {
          api.send();
          return { email, resend_after_seconds: 60 };
        }
        if (path.endsWith("/join-requests")) {
          api.ask();
          return null;
        }
        if (path === "/v1/councils") {
          api.create();
          const { name } = init.body as { name: string };
          return { id: "c-new", name };
        }
        return null;
      }),
    PATCH: (path: string, init: { body?: unknown }) =>
      answer(() => {
        sent.push({ path, body: init.body });
        api.name();
        return init.body;
      }),
  } as unknown as FrappClient;

  let queries = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queries}>
      <FrappClientProvider client={client} chapterId={active}>
        {children}
      </FrappClientProvider>
    </QueryClientProvider>
  );

  function open(email = "casey@gmail.com") {
    const hook = renderHook(
      () =>
        useCouncilFlow({
          app: "web",
          account: { userId: "u-casey", email },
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
    api = {
      mine: [],
      domains: { "cru.edu": [CRU] },
      found: [],
      councils: [PANHELLENIC],
      signIn: () => undefined,
      send: () => undefined,
      confirm: () => undefined,
      name: () => undefined,
      create: () => undefined,
      ask: () => undefined,
    };
    sent = [];
    funnel = [];
    active = null;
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
