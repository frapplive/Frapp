/**
 * Reads the source for the specs that hold every control to a class
 * (`reach.spec.ts`, `link-ring.spec.ts`): jsdom lays nothing out, matches no
 * media query and draws no ring.
 */

/** The opening tag that starts at `start`, to its first `>` outside braces and quotes. */
export function tagAt(source: string, start: number): string {
  let depth = 0;
  let quote: string | null = null;
  let end = start + 1;
  for (; end < source.length; end++) {
    const char = source[end]!;
    if (quote) {
      if (char === quote) quote = null;
    } else if (char === '"' || char === "'" || char === "`") quote = char;
    else if (char === "{") depth++;
    else if (char === "}") depth--;
    else if (char === ">" && depth === 0 && source[end - 1] !== "=") break;
  }
  return source.slice(start, end + 1);
}

/** What a component takes from a function of its file: `const { a } = use()`. */
const TAKEN = /\n +const (?:\{([^}]*)\}|(\w+)) = (\w+)\(/g;

/** `known`, and the names this file defines whose definition carries one. */
export function namesWearing(
  source: string,
  known: readonly string[],
): string[] {
  const names = [...known];
  // A definition runs from its name to the next one or a blank line.
  const definition =
    /(?:^|\n)(?:export )?(?:const|function) (\w+)\b([\s\S]*?)(?=\n\n|\n(?:export )?const |$)/g;
  let grew = true;
  while (grew) {
    grew = false;
    for (
      let match = definition.exec(source);
      match;
      match = definition.exec(source)
    ) {
      const [, name, body] = match;
      if (names.includes(name!)) continue;
      if (names.some((worn) => new RegExp(`\\b${worn}\\b`).test(body!))) {
        names.push(name!);
        grew = true;
      }
    }
    definition.lastIndex = 0;
  }
  for (const [, parts, name, from] of source.matchAll(TAKEN)) {
    if (!names.includes(from!)) continue;
    const taken = name ? [name] : parts!.split(",").map((part) => part.trim());
    // Only what is worn: the rest of what it hands back is no class.
    names.push(...taken.filter((part) => /class/i.test(part)));
  }
  return names;
}
