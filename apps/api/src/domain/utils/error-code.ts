/**
 * The structured `code` an `HttpException`'s response carries, such as
 * `new ForbiddenException({ code: 'chat.timed_out', message })`, or
 * `undefined` when it has none. Only a non-empty string counts. Takes the
 * response (`exception.getResponse()`) so the domain layer needs no Nest
 * import; the exception filter and any service that branches on a refusal
 * read the code through this one rule (#1020, #6006).
 */
export function errorCodeOf(response: unknown): string | undefined {
  if (!response || typeof response !== 'object') return undefined;
  const { code } = response as { code?: unknown };
  return typeof code === 'string' && code.length > 0 ? code : undefined;
}

/**
 * The words an `HttpException`'s response carries, as one string: the
 * response itself when it is a string, its `message` when that is a string,
 * its messages joined when it is a list (the validation pipe's), and
 * `fallback` otherwise. For a service that reports a refusal as data, such
 * as one member's answer in a bulk save, where the filter never sees it.
 */
export function errorMessageOf(response: unknown, fallback: string): string {
  if (typeof response === 'string') return response;
  if (!response || typeof response !== 'object') return fallback;
  const { message } = response as { message?: unknown };
  if (typeof message === 'string') return message;
  if (
    Array.isArray(message) &&
    message.length > 0 &&
    message.every((entry) => typeof entry === 'string')
  ) {
    return message.join(', ');
  }
  return fallback;
}
