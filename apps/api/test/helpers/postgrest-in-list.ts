/**
 * PostgREST's reading of an `in.(...)` list (its `pgrstList` parser), for
 * specs that check what a filter really asks for (#7133): values split on `,`;
 * a value in double quotes runs to the closing quote, and a `\` inside it
 * takes the next character as it is. Anything else after a closing quote is a
 * list PostgREST misreads (on the local stack, `.in('folder',
 * ['Rush, "Fall" 2024'])` matched nothing), so this throws.
 *
 * Takes the list with or without its `in.` prefix: `in.("a","b")` as the URL
 * carries it, or `("a","b")` as `query.filter(column, 'in', list)` is given it.
 */
export function parsePostgrestInList(list: string): string[] {
  const malformed = (why: string) =>
    new Error(`PostgREST would refuse in list ${list}: ${why}`);
  const bare = list.startsWith('in.') ? list.slice(3) : list;
  if (!bare.startsWith('(') || !bare.endsWith(')')) {
    throw malformed('not in brackets');
  }
  const body = bare.slice(1, -1);
  if (body === '') return [];
  const values: string[] = [];
  let i = 0;
  while (i <= body.length) {
    let value = '';
    if (body[i] === '"') {
      i += 1;
      while (i < body.length && body[i] !== '"') {
        if (body[i] === '\\') i += 1;
        value += body[i] ?? '';
        i += 1;
      }
      if (body[i] !== '"') throw malformed('unclosed quote');
      i += 1;
    } else {
      while (i < body.length && body[i] !== ',') {
        value += body[i];
        i += 1;
      }
    }
    values.push(value);
    if (i < body.length && body[i] !== ',') {
      throw malformed(`'${body[i]}' after a quoted value`);
    }
    i += 1;
  }
  return values;
}
