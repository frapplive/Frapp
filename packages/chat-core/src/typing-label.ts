import { firstNameOf, memberFallbackLabel } from "@repo/validation";

/** One run of the typing row's words: a typist's name, or the words around. */
export type TypingPart = { text: string; name: boolean };

/** Who the typing row shows, and what it says. */
export type TypingLine = {
  /** The typists it names, in the order they started: their faces lead the row. */
  typists: readonly { id: string; name: string }[];
  /** The words, each name marked so a surface can set it apart. */
  parts: readonly TypingPart[];
  /** The same words as one line: what a screen reader hears. */
  spoken: string;
};

/**
 * The typing row's words, for a channel and for a message thread (#3785)
 * alike, on web and mobile: `Paul Carlson is typing`, `Paul and Shawn are
 * typing`, `Paul, Shawn and Alex are typing`, then `Paul, Shawn and 3 others
 * are typing`. One typist is named in full, as above their messages; more go
 * by first name so the row stays one line, unless two would share one, when
 * everyone is named in full. A name `keepWhole` answers yes for is never cut:
 * a chapter nickname ("Big Mike", #8231) is what the member goes by, not a
 * first and last name. No ellipsis: the row's dots move. `null` when nobody
 * is. Surfaces read it through `useTypingRow` in `@repo/hooks`.
 *
 * Who may be named is the caller's filter (`visibleTypingUsers` in
 * `./blocks`: never the viewer, never a member the viewer blocked); this only
 * words it. Pass `typistLabelFor` from `useMemberDisplayNames`: a member the
 * roster holds with no name reads as `Member 2f4a1c`, as above their messages,
 * kept whole, and only one a loaded roster doesn't hold yet comes back
 * `null`. That typist is left out rather than called `Someone`, the anonymous
 * line Paul asked to be rid of (#4493, 2026-11-12): the chat surfaces re-read
 * the roster when they meet an id it lacks (`useRosterCatchUp`, which
 * `useTypingRow` calls), so they are named a moment later.
 */
export function typingLine(
  typistIds: readonly string[],
  nameOf: (userId: string) => string | null | undefined,
  keepWhole: (userId: string) => boolean = () => false,
): TypingLine | null {
  const typists = typistIds.flatMap((id) => {
    const name = nameOf(id)?.trim();
    return name ? [{ id, name }] : [];
  });
  if (typists.length === 0) return null;
  const shortNames = typists.map(({ id, name }) =>
    keepWhole(id) || name === memberFallbackLabel(id)
      ? name
      : (firstNameOf(name) ?? name),
  );
  const clash = new Set(shortNames).size < shortNames.length;
  const names =
    typists.length === 1 || clash
      ? typists.map((typist) => typist.name)
      : shortNames;
  const name = (text: string): TypingPart => ({ text, name: true });
  const words = (text: string): TypingPart => ({ text, name: false });
  const [first, second, third] = names as [string, string?, string?];
  let parts: TypingPart[];
  if (names.length === 1) {
    parts = [name(first), words(" is typing")];
  } else if (names.length === 2) {
    parts = [name(first), words(" and "), name(second!), words(" are typing")];
  } else if (names.length === 3) {
    parts = [
      name(first),
      words(", "),
      name(second!),
      words(" and "),
      name(third!),
      words(" are typing"),
    ];
  } else {
    parts = [
      name(first),
      words(", "),
      name(second!),
      words(` and ${names.length - 2} others are typing`),
    ];
  }
  return {
    typists,
    parts,
    spoken: parts.map((part) => part.text).join(""),
  };
}
