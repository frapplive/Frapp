/** `at TaskService.create (…)`, `at async Task.read [as get] (…)`, `at check (…)`. */
const FRAME =
  /^ +at (?:async )?(?:new )?([\w$]+(?:\.[\w$]+)*)(?: \[as [\w$]+\])? \((.+)\)$/gm;

/** Node's own code, a package's, or a built-in V8 gives no file for. */
const NOT_OURS = /^(?:node:|<anonymous>|index \d)|[\\/]node_modules[\\/]/;

/**
 * Where a refusal was thrown (`TaskService.create`), for the many that carry
 * no code of their own: a name from our source, so it survives a line moving.
 * The nearest method, because the checks many methods share say less about
 * which one refused; the nearest function where no method was on the way.
 *
 * Read after the message, which can hold a line that looks like one of these
 * and that a member typed.
 */
export function thrownAt(exception: unknown): string | undefined {
  if (!(exception instanceof Error)) return undefined;
  const { stack = '', message } = exception;
  const written = stack.indexOf(message);
  const frames = written < 0 ? stack : stack.slice(written + message.length);
  const ours = [...frames.matchAll(FRAME)]
    .filter(([, , file]) => !NOT_OURS.test(file))
    .map(([, name]) => name);
  return ours.find((name) => name.includes('.')) ?? ours[0];
}
