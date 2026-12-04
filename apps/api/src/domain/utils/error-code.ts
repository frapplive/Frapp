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
 * The words an `HttpException`'s response carries, as the response gives
 * them: the response itself when it is a string, its `message` when that is
 * a string or a list of strings (the validation pipe's), and `undefined`
 * otherwise. The exception filter sends a list as a list, so a client that
 * shows each validation message keeps them apart; {@link errorMessageOf}
 * joins it for a reader that needs one sentence (#6583).
 */
export function errorMessagesOf(
  response: unknown,
): string | string[] | undefined {
  if (typeof response === 'string') return response;
  if (!response || typeof response !== 'object') return undefined;
  const { message } = response as { message?: unknown };
  if (typeof message === 'string') return message;
  if (
    Array.isArray(message) &&
    message.every((entry) => typeof entry === 'string')
  ) {
    return message;
  }
  return undefined;
}

/**
 * The words an `HttpException`'s response carries, as one string: what
 * {@link errorMessagesOf} reads, with a list joined by ", ", and `fallback`
 * when there are none. For a service that reports a refusal as data, such
 * as one member's answer in a bulk save or one suggestion's in a batch
 * decision, where the filter never sees it.
 */
export function errorMessageOf(response: unknown, fallback: string): string {
  const messages = errorMessagesOf(response);
  if (Array.isArray(messages)) {
    return messages.length > 0 ? messages.join(', ') : fallback;
  }
  return messages ?? fallback;
}
