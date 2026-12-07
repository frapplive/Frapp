/**
 * A value-free shape for a PostgREST request, so a Sentry trace can tell its
 * database reads apart (#5661).
 *
 * The API reaches Supabase through PostgREST, and every call used to reach
 * Sentry as `GET /rest/v1/<table>`: the scrubber cuts every URL to its path,
 * because a query string carries ids and values. Six different
 * `chat_messages` reads looked identical, and telling the slow ones apart took
 * reading `pg_stat_statements` on the database.
 *
 * A PostgREST query string is `column=operator.value` pairs plus a few
 * reserved keys (`select`, `order`, `limit`, `offset`, `or`, `and`,
 * `on_conflict`, `columns`). The **keys** name the query's shape and come from
 * the repository code that built it; the **values** carry the data. So the
 * shape keeps keys and never a value:
 * `/rest/v1/chat_messages?select&kind&is_deleted&chat_channels.chapter_id&order&limit`.
 *
 * A key survives only when it reads as a column path (identifiers joined by
 * dots, the form an embedded resource's filter takes). Anything else, such as
 * a JSON path (`data->>name`), an encoded oddity, or an empty key, is dropped
 * rather than kept, so a key can never carry a value through. The API's span
 * naming and the scrubber both read keys through {@link postgrestQueryShape},
 * so they share one rule. The scrubber passes a stricter `keep` (a key its
 * free-text sweep would rewrite is dropped too), so it can only show less
 * than the API named, never more.
 */

/** `/rest/v1/<table>` or `/rest/v1/rpc/<function>`, and nothing deeper. */
const POSTGREST_PATH_RE = /^\/rest\/v1\/(?:rpc\/)?[A-Za-z_][A-Za-z0-9_]*$/;

/** A column, or an embedded resource's column: `kind`, `chat_channels.chapter_id`. */
const POSTGREST_KEY_RE =
  /^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*$/;

/**
 * At most this many keys survive. Repository queries use well under ten, and
 * the cap keeps a pathological query from making a span name unbounded.
 */
const MAX_POSTGREST_KEYS = 20;

/** Whether an origin-form path is a PostgREST table or RPC endpoint. */
export function isPostgrestPath(path: string): boolean {
  return POSTGREST_PATH_RE.test(path);
}

/**
 * The value-free `?key&key` form of a query string, or `''` when no key
 * qualifies. `query` may start with `?` and may carry a `#fragment`; the
 * fragment is dropped. Keys keep their first-seen order, once each. `keep`
 * can drop a key the column-path rule would allow.
 */
export function postgrestQueryShape(
  query: string,
  keep: (key: string) => boolean = () => true,
): string {
  const hash = query.indexOf("#");
  const bare = (hash === -1 ? query : query.slice(0, hash)).replace(/^\?/, "");
  if (!bare) return "";

  const keys: string[] = [];
  for (const pair of bare.split("&")) {
    const eq = pair.indexOf("=");
    const raw = eq === -1 ? pair : pair.slice(0, eq);
    let key: string;
    try {
      key = decodeURIComponent(raw.replace(/\+/g, " "));
    } catch {
      continue;
    }
    if (!POSTGREST_KEY_RE.test(key) || !keep(key) || keys.includes(key)) {
      continue;
    }
    keys.push(key);
    if (keys.length === MAX_POSTGREST_KEYS) break;
  }
  return keys.length > 0 ? `?${keys.join("&")}` : "";
}

/**
 * The value-free target for an origin-form request path with its query
 * (`/rest/v1/chat_messages?select=id&kind=eq.text`), or `undefined` when the
 * path is not PostgREST's. The API names its fetch spans with this.
 */
export function postgrestSpanTarget(pathWithQuery: string): string | undefined {
  const cut = pathWithQuery.search(/[?#]/);
  const path = cut === -1 ? pathWithQuery : pathWithQuery.slice(0, cut);
  if (!isPostgrestPath(path)) return undefined;
  return cut === -1
    ? path
    : `${path}${postgrestQueryShape(pathWithQuery.slice(cut))}`;
}
