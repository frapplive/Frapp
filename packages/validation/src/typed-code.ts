/**
 * What an emailed code's field holds after a change, from its whole new text:
 * only digits, at most `length`. A whole code pasted after digits already
 * there takes their place, since it is the one being checked next. `null` when
 * nothing new came in, so the same code isn't checked twice by itself.
 */
export function typedCode(
  text: string,
  held: string,
  length: number,
): string | null {
  const digits = text.replace(/\D/g, "");
  const added = digits.startsWith(held) ? digits.slice(held.length) : digits;
  if (added.length >= length) return added.slice(0, length);
  const code = digits.slice(0, length);
  return code === held ? null : code;
}
