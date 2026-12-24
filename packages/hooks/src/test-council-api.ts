import type { FrappClient } from "./use-frapp-client";

/*
 * An API that knows schools and councils and answers as the real one does, for
 * the specs of starting a council: the flow's own, and the screens web and the
 * phone draw it with. Schools and people are made up (the TV show Greek's).
 */

export const CRU = {
  id: "s-cru",
  name: "Cyprus-Rhodes University",
  short_name: "CRU",
};
export const NORTH = {
  id: "s-north",
  name: "Hudson State North",
  short_name: "HSN",
};
export const SOUTH = {
  id: "s-south",
  name: "Hudson State South",
  short_name: "HSS",
};
export const PANHELLENIC = {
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
/** Thrown by what an answer runs first, as the API's refusal. */
export const refuse = (refusal: Refusal) => {
  throw new Refused(refusal);
};
export const provedAt = (school: object, email: string) => ({
  school,
  status: "active",
  verified_email: email,
  verified_at: "2026-12-24T00:00:00Z",
});

/** A fresh API. Change `api` for what it knows or refuses. */
export function fakeCouncilApi() {
  /** What it knows, and what an answer runs first. */
  const api = {
    /** The schools this person proved. */
    mine: [] as unknown[],
    domains: { "cru.edu": [CRU] } as Record<string, unknown[]>,
    found: [] as unknown[],
    councils: [PANHELLENIC] as unknown[],
    signIn: () => undefined as void,
    send: () => undefined as void,
    confirm: () => undefined as void,
    name: () => undefined as void,
    create: () => undefined as void,
    ask: () => undefined as void,
  };
  /** Everything it was asked to do, in order. */
  const sent: { path: string; school?: string; body?: unknown }[] = [];
  /** Every step of the start funnel, as "event outcome". */
  const funnel: string[] = [];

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

  return { api, sent, funnel, client };
}
