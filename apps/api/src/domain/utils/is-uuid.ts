const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Whether a value off a query string or a body is a uuid the database can take. */
export function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}
