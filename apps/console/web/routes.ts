/**
 * The one table of the pages that have moved to React (#7174, step 2), and
 * what each reads. The server imports it to decide which addresses get the
 * shell page (src/http/server.ts) and the browser to decide which links
 * navigate in the app (link.tsx), so the two cannot disagree. Every other
 * address of the console is still a server page and is a full load.
 *
 * Nothing here touches the DOM or imports anything: the server bundles this
 * file, and lint holds it to the server's no-DOM rule (eslint.config.mjs).
 */

/** The element the shell page holds for the app (src/http/app-shell.ts writes it, main.tsx mounts into it). */
export const APP_ROOT_ID = "app";

/** One JSON read: its cache key, its address, and the live areas (src/changes.ts) that make it stale. */
export interface Read {
  key: readonly string[];
  url: string;
  areas: readonly string[];
}

/** The state symbols the server draws with (src/http/pages.ts `Symbol`), as the browser's kit names them. */
export type StatusSymbol = "ok" | "wt" | "bad" | "run" | "hand" | "idle" | "dr" | "mg" | "off";

/** One running agent, as the sidebar lists it. */
interface ShellAgent {
  id: string;
  label: string;
  on: string;
  words: string;
  symbol: StatusSymbol;
  needsPerson: boolean;
}

/** `GET /shell.json`: who is signed in, the sidebar's counts, and the running agents. */
export interface ShellData {
  login: string;
  /** What waits on this person (#7180): open cards they may answer, and the steps only their hands can do. */
  inbox: number;
  /** Starts waiting for a slot. */
  queue: number;
  /** Pull requests ready to merge. */
  pulls: number;
  /** True while an incident is open. */
  incident: boolean;
  agents: readonly ShellAgent[];
  moreAgents: number;
}

/** `GET /find.json`: every word a row shows comes from the server, so no state word is typed in the browser. */
export interface FindData {
  results: readonly { number: number; title: string; pull: boolean; word: string; symbol: StatusSymbol; href: string }[];
}

/** The Queue page's address (#7179). Its read is the same address with `.json`. */
export const QUEUE_PATH = "/queue";

/** `GET /queue.json`: the starts that hold a slot, and the line under them. Every word a tile or a row says comes from the server. */
export interface QueueData {
  /** How many agents run at once: the Settings page's "At a time". One tile per slot. */
  atATime: number;
  /** True for the owner, who alone reorders the line. */
  owner: boolean;
  running: readonly {
    start: number;
    /** The row of the line it was started from: what `?row=` names. */
    row: number | null;
    kind: string;
    issue: number | null;
    title: string | null;
    issueHref: string | null;
    account: string;
    words: string;
    symbol: StatusSymbol;
    /** One line saying why it is stuck or paused; null for a tile doing what it should (#7353). */
    reason: string | null;
    /** What this reader may press on it: Release on a stuck tile, for its asker or the owner. Never on one that is working. */
    actions: readonly "release"[];
    /** When its session last called the console, as ISO 8601; null while none has. */
    lastSeenAt: string | null;
    /** Its agent's page, once a session is tied to it; null until then. */
    agentHref: string | null;
  }[];
  line: readonly {
    id: number;
    kind: string;
    issue: number | null;
    title: string | null;
    /** The account named, or the words for none named. */
    account: string;
    by: string;
    words: string;
    symbol: StatusSymbol;
    mayMove: boolean;
    mayRemove: boolean;
    /** The owner's "Start now", in the row's ⋮ menu: on a row that waits, never on a hold or a yes still owed (#7353). */
    mayStartNow: boolean;
    /** What "Start now" asks first when the row waits on an issue that has not closed; null when it starts at once. */
    confirm: string | null;
    /** "Build it" on a build waiting for its plan's yes, for whoever may answer that plan's card (#7353). */
    mayBuild: boolean;
    /** Its issue's page, or its card in the Inbox while it waits for a yes. */
    href: string | null;
  }[];
}

/** The Queue's read. The line announces "agents" and "plans" (src/queue.ts); a slot frees when a pull request or an issue changes. */
export const QUEUE_READ: Read = { key: ["queue"], url: `${QUEUE_PATH}.json`, areas: ["agents", "plans", "pulls", "issues"] };

/** The Inbox's address (#7180), and its page of answered cards. Each read is the same address with `.json`. */
export const INBOX_PATH = "/inbox";
export const ANSWERED_PATH = `${INBOX_PATH}/answered`;

/** One side of a plan's change: its label, and the state it names, if any, as a symbol and that symbol's word. */
interface ChangeSide {
  label: string;
  mark: { symbol: StatusSymbol; word: string } | null;
}

/** One card waiting on the reader, with every word it shows. */
export interface InboxCard {
  id: number;
  issue: number;
  title: string | null;
  issueHref: string;
  /** The headline: what is true after (a plan's outcome), else the card's question. */
  headline: string;
  question: string;
  /** The Claude account that asked. */
  by: string;
  askedAt: string;
  /** Why the recommended option is recommended. */
  reason: string;
  /** Said when a build of it never checked in and the plan waits again (#7087); null otherwise. */
  returned: string | null;
  pull: { number: number; href: string; added: number | null; removed: number | null } | null;
  changes: readonly { what: string; now: ChangeSide; after: ChangeSide }[];
  youWillSee: readonly string[];
  /** The size, as tiles: a number or a short word over what it counts. */
  size: readonly { value: string; word: string }[];
  /** Recommended first. `value` is what the answer sends; `leads` says where a press on it lands. */
  options: readonly { value: number; label: string; effect: string; recommended: boolean; builds: boolean; leads: string }[];
  /** The plan's words as the console's own safe HTML (src/http/markdown.ts); null for a card with no plan. */
  planHtml: string | null;
}

/** One step only the reader's hands can do: an agent waiting on them, a gap only they can grant, or a `[human]` issue of theirs. */
export interface InboxHand {
  key: string;
  title: string;
  detail: string;
  symbol: StatusSymbol;
  word: string;
  /** Where the row leads: the agent's page, or the issue. Null for a gap that names no issue. */
  href: string | null;
  /** The gap a "Granted" press marks, when the reader may; null otherwise. */
  grant: number | null;
}

/** `GET /inbox.json`: only what waits on the reader (#7180). Every word comes from the server. */
export interface InboxData {
  words: { plans: string; decisions: string; hands: string; answered: string };
  plans: readonly InboxCard[];
  decisions: readonly InboxCard[];
  hands: readonly InboxHand[];
  /** How many cards have been answered: the foot's quiet link shows only above zero. */
  answered: number;
}

/** `GET /inbox/answered.json`: the newest answered cards, one row each. */
export interface AnsweredData {
  title: string;
  total: number;
  cards: readonly { id: number; question: string; answer: string; detail: string; issueHref: string }[];
}

/** What an answer or a Granted press tells the Inbox: where to go, what came of it, or why nothing was done. */
export type InboxAnswer = { href: string } | { notice: string } | { problem: string };

/** The Inbox's read: cards, gaps, agents and issues each change what it shows; a pull request changes what an agent waits on. */
export const INBOX_READ: Read = { key: ["inbox"], url: `${INBOX_PATH}.json`, areas: ["cards", "gaps", "plans", "agents", "issues", "pulls"] };
export const ANSWERED_READ: Read = { key: ["inbox", "answered"], url: `${ANSWERED_PATH}.json`, areas: ["cards"] };

const FIND_KINDS = ["all", "issues", "pulls"] as const;
export type FindKind = (typeof FIND_KINDS)[number];
export const findKind = (asked: string | null): FindKind => FIND_KINDS.find((kind) => kind === asked) ?? "all";

/** Find's address for a question and a kind, without the parts that are the default. */
export function findHref(text: string, kind: FindKind = "all"): string {
  const query = new URLSearchParams();
  if (text.trim()) query.set("q", text.trim());
  if (kind !== "all") query.set("kind", kind);
  const search = query.toString();
  return search ? `/find?${search}` : "/find";
}

/** Find's read for an address's query: the question and the kind. */
export function findRead(search: URLSearchParams): Read {
  const text = (search.get("q") ?? "").trim();
  const kind = findKind(search.get("kind"));
  return { key: ["find", text, kind], url: `/find.json?${new URLSearchParams({ q: text, kind })}`, areas: ["issues", "pulls"] };
}

export interface MovedRoute {
  id: "find" | "queue" | "inbox" | "answered";
  /** `/find`, or with a named part: `/things/:number`. */
  path: string;
  /** What the page reads, from its address's query. */
  read(search: URLSearchParams): Read;
}

/** The sidebar's read, on every React page. It listens to what the old sidebar did (src/http/pages.ts `SIDEBAR_AREAS`), and to plans for the queue's count. */
export const SHELL_READ: Read = { key: ["shell"], url: "/shell.json", areas: ["agents", "cards", "gaps", "stalls", "talk", "issues", "plans"] };

export const ROUTES: readonly MovedRoute[] = [
  {
    id: "find",
    path: "/find",
    read: findRead,
  },
  {
    id: "queue",
    path: QUEUE_PATH,
    read: () => QUEUE_READ,
  },
  {
    id: "inbox",
    path: INBOX_PATH,
    read: () => INBOX_READ,
  },
  {
    id: "answered",
    path: ANSWERED_PATH,
    read: () => ANSWERED_READ,
  },
];

const matches = (pattern: string, path: string) => {
  const want = pattern.split("/");
  const got = path.split("/");
  return want.length === got.length && want.every((part, index) => (part.startsWith(":") ? Boolean(got[index]) : part === got[index]));
};

/** The moved page at a path, or null when the path is still the server's. */
export const movedRoute = (path: string): MovedRoute | null => ROUTES.find((route) => matches(route.path, path)) ?? null;

/** Every area a React page can listen to: what the browser asks the live stream for. */
export const LIVE_AREAS: readonly string[] = [...new Set([...SHELL_READ.areas, ...ROUTES.flatMap((route) => route.read(new URLSearchParams()).areas)])];
