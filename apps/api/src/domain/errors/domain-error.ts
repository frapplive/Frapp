/**
 * The errors the application layer throws when it refuses a request (#7760,
 * plan 353; `spec/engineering.md` § 3).
 *
 * A service says *what* went wrong (the input is invalid, the caller may not,
 * the thing is gone) and never *how HTTP spells it*: the status lives in one
 * table in `AllExceptionsFilter` (`interface/filters/domain-error-status.ts`),
 * so the domain and application layers import nothing from Nest. Guards,
 * pipes, middleware and the filter sit at the HTTP edge and keep Nest's own
 * exceptions.
 *
 * Each class takes what the Nest exception it replaces took, so converting a
 * throw is a rename and an import swap:
 *
 *     throw new NotFoundException('Event not found');
 *     throw new NotFoundError('Event not found');
 *
 *     throw new ForbiddenException({ code: 'chat.timed_out', message });
 *     throw new NotAllowedError({ code: 'chat.timed_out', message });
 *
 * The response body a member sees is the same either way: the filter builds
 * `ApiErrorResponseDto` from the same `message` and `code`, which
 * `domain-error-parity.spec.ts` proves for every class.
 *
 * A broken assumption in our own code is not a refusal: throw
 * {@link InvariantError}, which reaches the client as a plain 500.
 */

/** What a refusal carries: words, a list of words, or `{ code?, message, … }`. */
export type DomainErrorBody = string | string[] | Record<string, unknown>;

export interface DomainErrorOptions {
  /** The error that led to this one, for logs and Sentry; never sent. */
  cause?: unknown;
}

/** One kind per class; the filter maps each to a status. */
export type DomainErrorKind =
  | 'invalid_input'
  | 'unauthenticated'
  | 'not_allowed'
  | 'not_found'
  | 'conflict'
  | 'gone'
  | 'rate_limited'
  | 'internal_fault'
  | 'upstream'
  | 'unavailable';

/**
 * The words a refusal with no message of its own carries, in the same words
 * Nest's exception would have used, so a bare `new NotFoundError()` reads
 * "Not Found" exactly as `new NotFoundException()` did.
 */
export const DOMAIN_ERROR_DESCRIPTION: Readonly<
  Record<DomainErrorKind, string>
> = {
  invalid_input: 'Bad Request',
  unauthenticated: 'Unauthorized',
  not_allowed: 'Forbidden',
  not_found: 'Not Found',
  conflict: 'Conflict',
  gone: 'Gone',
  rate_limited: 'Too Many Requests',
  internal_fault: 'Internal Server Error',
  upstream: 'Bad Gateway',
  unavailable: 'Service Unavailable',
};

export abstract class DomainError extends Error {
  /**
   * A getter, not a field: the base constructor reads it to fill in a
   * missing message, before a subclass's fields exist.
   */
  abstract get kind(): DomainErrorKind;

  /** What the throw passed, unchanged. The filter builds the response from it. */
  readonly body: DomainErrorBody | undefined;

  constructor(body?: DomainErrorBody, options?: DomainErrorOptions) {
    super(
      messageOf(body),
      options?.cause === undefined ? undefined : { cause: options.cause },
    );
    this.name = new.target.name;
    this.body = body;
    if (!this.message) this.message = this.description;
  }

  /**
   * What a reader of a refusal reads where it read a Nest exception's
   * `getResponse()`: words wrapped as `{ message, error }` and a missing body
   * as `{ message: description }`, as Nest's exceptions build theirs. `errorCodeOf`, `errorMessagesOf`
   * and `errorMessageOf` (`domain/utils/error-code.ts`) give the same answer
   * from it as from the exception it replaced.
   */
  get response(): DomainErrorBody {
    if (this.body === undefined) return { message: this.description };
    if (typeof this.body === 'string' || Array.isArray(this.body)) {
      return { message: this.body, error: this.description };
    }
    return this.body;
  }

  /** The words a reader sees when the throw gave none of its own. */
  get description(): string {
    return DOMAIN_ERROR_DESCRIPTION[this.kind];
  }
}

function messageOf(body: DomainErrorBody | undefined): string {
  if (typeof body === 'string') return body;
  if (body && !Array.isArray(body) && typeof body.message === 'string') {
    return body.message;
  }
  if (Array.isArray(body)) return body.join(', ');
  // The constructor fills in `description`.
  return '';
}

/** The request's input is wrong: 400. Was `BadRequestException`. */
export class InvalidInputError extends DomainError {
  get kind(): DomainErrorKind {
    return 'invalid_input';
  }
}

/** The caller is not signed in, or their sign-in is no good: 401. Was `UnauthorizedException`. */
export class UnauthenticatedError extends DomainError {
  get kind(): DomainErrorKind {
    return 'unauthenticated';
  }
}

/** The caller is known and may not do this: 403. Was `ForbiddenException`. */
export class NotAllowedError extends DomainError {
  get kind(): DomainErrorKind {
    return 'not_allowed';
  }
}

/** The thing asked for does not exist, or the caller may not know it does: 404. Was `NotFoundException`. */
export class NotFoundError extends DomainError {
  get kind(): DomainErrorKind {
    return 'not_found';
  }
}

/** The request clashes with what is already there: 409. Was `ConflictException`. */
export class ConflictError extends DomainError {
  get kind(): DomainErrorKind {
    return 'conflict';
  }
}

/** The thing existed and is gone for good (an expired link, a used code): 410. Was `GoneException`. */
export class GoneError extends DomainError {
  get kind(): DomainErrorKind {
    return 'gone';
  }
}

/** The caller has done this too often: 429. Was `HttpException(…, TOO_MANY_REQUESTS)`. */
export class RateLimitedError extends DomainError {
  get kind(): DomainErrorKind {
    return 'rate_limited';
  }
}

/**
 * Our own fault, with words the member should see: 500. Was
 * `InternalServerErrorException`. Its message is sent, so use it only for
 * words written for a member; a broken assumption is an {@link InvariantError}.
 */
export class InternalFaultError extends DomainError {
  get kind(): DomainErrorKind {
    return 'internal_fault';
  }
}

/** A service we call answered wrongly: 502. Was `BadGatewayException`. */
export class UpstreamError extends DomainError {
  get kind(): DomainErrorKind {
    return 'upstream';
  }
}

/** We can't do this right now (a provider is down, a feature is not set up): 503. Was `ServiceUnavailableException`. */
export class UnavailableError extends DomainError {
  get kind(): DomainErrorKind {
    return 'unavailable';
  }
}

/**
 * A broken assumption in our own code: a registry wired twice, a provider
 * answer that can't happen, a value that should have been checked upstream.
 * Not a refusal, so it is not a {@link DomainError}: the filter treats it
 * like any other unexpected error, a 500 whose body says only "Internal
 * server error" while the message goes to the log and Sentry. It replaces
 * `throw new Error(…)` in `application/` and `interface/`, which lint bans,
 * so a reader can tell a known failure from a bug in the stack trace.
 */
export class InvariantError extends Error {
  constructor(message: string, options?: DomainErrorOptions) {
    super(
      message,
      options?.cause === undefined ? undefined : { cause: options.cause },
    );
    this.name = 'InvariantError';
  }
}
