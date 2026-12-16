/**
 * PostgREST's reading of an `in.(...)` list, for specs that check what a
 * filter really asks for (#7133). It follows PostgREST's `pListElement`:
 * values split on `,`; a value in double quotes runs to the closing quote, a
 * `\` inside it taking the next character as it is, but only when the
 * closing quote ends the value (a `,` or the end of the list follows it).
 * Otherwise the value is read unquoted, to the next `,`, quotes and all. That
 * is how `.in('folder', ['Rush, "Fall" 2024'])` came to match nothing on the
 * local stack, with no error.
 *
 * Takes the list with or without its `in.` prefix: `in.("a","b")` as the URL
 * carries it, or `("a","b")` as `query.filter(column, 'in', list)` is given it.
 */
export function parsePostgrestInList(list: string): string[] {
  const bare = list.startsWith('in.') ? list.slice(3) : list;
  if (!bare.startsWith('(') || !bare.endsWith(')')) {
    throw new Error(`not an in list: ${list}`);
  }
  const body = bare.slice(1, -1);
  if (body === '') return [];
  const values: string[] = [];
  let i = 0;
  while (i <= body.length) {
    const quoted = body[i] === '"' ? readQuoted(body, i) : null;
    if (quoted && (quoted.end === body.length || body[quoted.end] === ',')) {
      values.push(quoted.value);
      i = quoted.end + 1;
      continue;
    }
    const comma = body.indexOf(',', i);
    const end = comma === -1 ? body.length : comma;
    values.push(body.slice(i, end));
    i = end + 1;
  }
  return values;
}

function readQuoted(
  body: string,
  start: number,
): { value: string; end: number } | null {
  let value = '';
  let i = start + 1;
  while (i < body.length && body[i] !== '"') {
    if (body[i] === '\\') i += 1;
    if (i >= body.length) return null;
    value += body[i];
    i += 1;
  }
  return i < body.length ? { value, end: i + 1 } : null;
}

/**
 * The list postgrest-js `.in(column, values)` writes for `values`: a string
 * holding `,`, `(` or `)` in double quotes, nothing escaped, repeats dropped.
 * The tenant harness reads an array through this and
 * {@link parsePostgrestInList}, so a spec sees what the server would match.
 */
export function postgrestJsInList(values: readonly unknown[]): string {
  return `(${[...new Set(values)]
    .map((value) =>
      typeof value === 'string' && /[,()]/.test(value)
        ? `"${value}"`
        : `${String(value)}`,
    )
    .join(',')})`;
}
