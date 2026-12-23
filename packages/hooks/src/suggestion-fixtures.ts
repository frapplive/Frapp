import {
  SUGGESTION_NOT_FOUND_CODE,
  type Suggestion,
  type SuggestionCard,
  type SuggestionComment,
  type SuggestionPerson,
  type SuggestionState,
  type SuggestionView,
} from "@repo/validation";

/**
 * For specs only: the suggestions board (#8869) as a server in memory, so
 * the hooks' spec and both apps' screens run the real hooks against the same
 * answers. A `.ts` file, like `rush-fixtures.ts`, because the apps' specs
 * import it too; no product code does.
 */

export const SUGGESTION_VIEWER: SuggestionPerson = {
  user_id: "me",
  name: "Ana Reyes",
  avatar_url: null,
  chapter_name: null,
};

export function suggestionPersonFixture(
  user_id: string,
  name: string,
  chapter_name: string | null = null,
): SuggestionPerson {
  return { user_id, name, avatar_url: null, chapter_name };
}

export function suggestionCommentFixture(
  id: string,
  over: Partial<SuggestionComment> = {},
): SuggestionComment {
  return {
    id,
    body: "yes please",
    created_at: "2026-12-01T17:00:00.000Z",
    mine: false,
    from_team: false,
    person: 1,
    author: null,
    ...over,
  };
}

/** One from another chapter, unnamed, that nobody has answered. */
export function suggestionFixture(
  id: string,
  over: Partial<Suggestion> = {},
): Suggestion {
  const thread = over.thread ?? [];
  return {
    id,
    title: `Suggestion ${id}`,
    details: null,
    state: "open",
    created_at: "2026-12-01T16:00:00.000Z",
    edited_at: null,
    mine: false,
    author: null,
    upvotes: 3,
    upvoted: false,
    own_chapter_upvotes: 0,
    own_chapter_upvoters: [],
    upvote_chapters: null,
    comments: thread.length,
    answered: thread.some(({ from_team }) => from_team),
    chapters: null,
    ...over,
    thread,
  };
}

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
type Asked = {
  params?: { path?: Record<string, string>; query?: Record<string, unknown> };
  body?: Record<string, unknown>;
};
export type SuggestionCall = { method: Method; path: string } & Asked;

/** A refusal in the API's own shape, for `refuse`. */
export function suggestionRefusal(
  statusCode: number,
  code?: string,
  message = "no",
) {
  return { statusCode, message, ...(code ? { code } : {}) };
}

/**
 * The board's API in memory. `client` takes the place of the real one;
 * `writes()` is what was sent, in order; `refuse` fails the next call to one
 * route, and `hold` keeps its answer back until it is let go.
 */
export function fakeSuggestionServer({
  suggestions = [],
  matches = [],
  blocks = [],
  team = false,
  pageSize = 50,
  also = {},
}: {
  suggestions?: Suggestion[];
  matches?: string[];
  blocks?: { id: string; created_at: string }[];
  team?: boolean;
  pageSize?: number;
  /** What another read a screen makes answers, by its path. */
  also?: Record<string, unknown>;
} = {}) {
  let rows = [...suggestions];
  let held = [...blocks];
  let made = 0;
  const calls: SuggestionCall[] = [];
  const refusals = new Map<string, unknown>();
  const holds = new Map<string, Promise<void>>();

  const find = (id: string) => rows.find((row) => row.id === id);
  const put = (id: string, change: (row: Suggestion) => Suggestion) => {
    rows = rows.map((row) => (row.id === id ? change(row) : row));
    return find(id);
  };
  const withComment = (id: string, body: string, from_team: boolean) =>
    put(id, (row) => {
      const thread = [
        ...row.thread,
        suggestionCommentFixture(`made-${(made += 1)}`, {
          body,
          from_team,
          mine: !from_team,
          person: from_team ? null : 1,
          author: from_team ? null : SUGGESTION_VIEWER,
        }),
      ];
      return {
        ...row,
        thread,
        comments: thread.length,
        answered: row.answered || from_team,
      };
    });
  const upvote = (id: string, on: boolean) =>
    put(id, (row) =>
      row.upvoted === on
        ? row
        : {
            ...row,
            upvoted: on,
            upvotes: row.upvotes + (on ? 1 : -1),
            own_chapter_upvotes: row.own_chapter_upvotes + (on ? 1 : -1),
            own_chapter_upvoters: on
              ? [SUGGESTION_VIEWER, ...row.own_chapter_upvoters]
              : row.own_chapter_upvoters.filter(
                  ({ user_id }) => user_id !== SUGGESTION_VIEWER.user_id,
                ),
          },
    );
  const list = (query: Record<string, unknown>) => {
    const opening = team ? "unanswered" : "top";
    // Unanswered is the team's: anyone else asking gets the opening view.
    const view =
      query.view === undefined || (query.view === "unanswered" && !team)
        ? opening
        : (query.view as SuggestionView);
    const q = String(query.q ?? "").toLowerCase();
    const inView = (row: Suggestion) =>
      q
        ? row.title.toLowerCase().includes(q)
        : view === "yours"
          ? row.mine || row.upvoted
          : view === "unanswered"
            ? !row.answered
            : row.state === "open" || row.state === "building";
    const shown = rows.filter(inView);
    const from = Number(query.offset ?? 0);
    const next = from + pageSize;
    return {
      items: shown.slice(from, next) as SuggestionCard[],
      next_offset: next < shown.length ? next : null,
      total: rows.length,
      view,
      team,
      unanswered: team ? rows.filter((row) => !row.answered).length : null,
    };
  };

  const answer = (
    method: Method,
    path: string,
    { params, body = {} }: Asked,
  ): unknown => {
    const id = params?.path?.id ?? "";
    const route = `${method} ${path.replace("/v1/suggestions", "")}`;
    switch (route) {
      case "GET ":
        return list(params?.query ?? {});
      case "GET /matches":
        return matches.map(find).filter(Boolean);
      case "GET /blocks":
        return held;
      case "GET /{id}":
        return find(id);
      case "POST ": {
        const row = suggestionFixture(`made-${(made += 1)}`, {
          title: String(body.title),
          details: (body.details as string | null) ?? null,
          mine: true,
          author: SUGGESTION_VIEWER,
          upvotes: 1,
          upvoted: true,
          own_chapter_upvotes: 1,
          own_chapter_upvoters: [SUGGESTION_VIEWER],
        });
        rows = [...rows, row];
        return row;
      }
      case "PATCH /{id}":
        return put(id, (row) => ({
          ...row,
          title: String(body.title),
          details: (body.details as string | null) ?? null,
          edited_at: "2026-12-02T16:00:00.000Z",
        }));
      case "PUT /{id}/upvote":
      case "DELETE /{id}/upvote":
        return upvote(id, method === "PUT");
      case "POST /{id}/comments":
        return withComment(id, String(body.body), false);
      case "POST /{id}/team/answers":
        return withComment(id, String(body.body), true);
      case "DELETE /{id}/comments/{commentId}":
        return put(id, (row) => {
          const thread = row.thread.filter(
            (comment) => comment.id !== params?.path?.commentId,
          );
          return { ...row, thread, comments: thread.length };
        });
      case "PATCH /{id}/team/state":
        return put(id, (row) => ({
          ...row,
          state: body.state as SuggestionState,
        }));
      case "POST /{id}/team/merge":
        rows = rows.filter((row) => row.id !== id);
        return find(String(body.into_id));
      case "DELETE /blocks/{blockId}":
        held = held.filter((block) => block.id !== params?.path?.blockId);
        return null;
      case "DELETE /{id}":
      case "DELETE /{id}/team":
      case "POST /{id}/block":
        if (!body.comment_id) rows = rows.filter((row) => row.id !== id);
        return null;
      case "POST /{id}/reports":
        return null;
      default:
        return undefined;
    }
  };

  const send =
    (method: Method) =>
    async (path: string, asked: Asked = {}) => {
      const { params, body } = asked;
      if (method === "GET" && path in also) return ok(also[path]);
      if (path === "/v1/users/me") {
        const { user_id, name } = SUGGESTION_VIEWER;
        return ok({ id: user_id, display_name: name, avatar_url: null });
      }
      if (path === "/v1/chapters/current") {
        return ok({ id: "chapter-1", name: "Northfield", kind: "chapter" });
      }
      calls.push({ method, path, params, body });
      const key = `${method} ${path}`;
      await holds.get(key);
      const refused = refusals.get(key);
      if (refused !== undefined) {
        refusals.delete(key);
        const { statusCode = 500 } = refused as { statusCode?: number };
        return { error: refused, response: answered(statusCode) };
      }
      const data = answer(method, path, asked);
      return data === undefined
        ? {
            error: suggestionRefusal(404, SUGGESTION_NOT_FOUND_CODE),
            response: answered(404),
          }
        : ok(data);
    };

  return {
    client: {
      GET: send("GET"),
      POST: send("POST"),
      PUT: send("PUT"),
      PATCH: send("PATCH"),
      DELETE: send("DELETE"),
    },
    calls,
    writes: () => calls.filter(({ method }) => method !== "GET"),
    reads: (path = "/v1/suggestions") =>
      calls.filter((call) => call.method === "GET" && call.path === path),
    row: find,
    refuse: (route: string, error: unknown = suggestionRefusal(500)) => {
      refusals.set(route, error);
    },
    hold: (route: string) => {
      let letGo = () => {};
      holds.set(
        route,
        new Promise<void>((resolve) => {
          letGo = () => {
            holds.delete(route);
            resolve();
          };
        }),
      );
      return () => letGo();
    },
  };
}

const answered = (status: number) => new Response(null, { status });
const ok = (data: unknown) => ({
  data: data ?? undefined,
  response: answered(200),
});
