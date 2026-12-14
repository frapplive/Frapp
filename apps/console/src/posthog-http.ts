/**
 * One PostHog read as the console makes it (#7513): the key as a bearer to the host it was kept with (connections.ts),
 * JSON, and no redirect followed, so the key never reaches another host. Agents' `analytics_query` (tools-reads.ts) and
 * Speed's members active (api-load.ts) both call through here; each maps PostHog's answer to its own errors.
 */
export function posthogRequest(key: { key: string; host: string }, path: string, body: unknown, signal: AbortSignal): [string, RequestInit] {
  return [
    `https://${key.host}${path}`,
    {
      method: body === undefined ? "GET" : "POST",
      headers: { Authorization: `Bearer ${key.key}`, Accept: "application/json", ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      redirect: "error",
      signal,
    },
  ];
}

/** The project PostHog's `/api/projects/` answer lists first, or null: the one project both environments share. */
export function firstProject(answer: unknown): { id: number; name: string } | null {
  const results = (answer as { results?: unknown } | null)?.results;
  const first = Array.isArray(results) ? (results[0] as { id?: unknown; name?: unknown } | undefined) : undefined;
  return typeof first?.id === "number" ? { id: first.id, name: typeof first.name === "string" ? first.name : "" } : null;
}
