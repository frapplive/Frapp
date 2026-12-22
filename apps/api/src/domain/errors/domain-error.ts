/**
 * The errors the application layer throws when it refuses a request (#7760,
 * plan 353; `spec/engineering.md` § 3).
 *
 * A service says *what* went wrong (the input is invalid, the caller may not,
 * the thing is gone) by the class it throws, and imports nothing from Nest.
 * Each kind's status is one row of {@link DOMAIN_ERROR_STATUS}, so a service
 * that reports a refusal as data reads it from the error; the filter builds
 * the Nest exception the kind stands for (`interface/filters/
 * domain-error-status.ts`) and answers with it. Guards, pipes, middleware and
 * the filter sit at the HTTP edge and keep Nest's own exceptions.
 *
 * A domain error has the shape of a Nest `HttpException` (`status`,
 * `getStatus()`, `getResponse()`, `initMessage()`), because code outside the
 * filter reads that shape: `LoggingInterceptor` logs `err.status`, Sentry's
 * Nest tracing treats an error with those three methods as control flow, not
 * a failed span, and services that report a refusal as data call
 * `getStatus()` and `getResponse()`. Tell a refusal apart with
 * {@link isRefusal}, never `instanceof HttpException`, which misses it.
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
 * A failure with no words for a member (a broken assumption, a read that
 * failed) is not a refusal: throw {@link ServerError}, which reaches the
 * client as a plain 500.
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

/**
 * The status each kind reaches a client with, the one table of them. The
 * filter's Nest exception for each kind must carry the same status, which
 * `domain-error-parity.spec.ts` checks row by row.
 */
export const DOMAIN_ERROR_STATUS: Readonly<Record<DomainErrorKind, number>> = {
  invalid_input: 400,
  unauthenticated: 401,
  not_allowed: 403,
  not_found: 404,
  conflict: 409,
  gone: 410,
  rate_limited: 429,
  internal_fault: 500,
  upstream: 502,
  unavailable: 503,
};

export abstract class DomainError extends Error {
  /**
   * A getter, not a field: the base constructor reads it to fill in a
   * missing message, before a subclass's fields exist.
   */
  abstract get kind(): DomainErrorKind;

  /** What the throw passed, unchanged. The filter builds the response from it. */
  readonly body: DomainErrorBody | undefined;

  /**
   * Whether the throw passed options. Nest takes its default description
   * from a missing second argument only, so `{ cause }` leaves its body's
   * `error` empty; {@link getResponse} keeps that quirk.
   */
  private readonly withOptions: boolean;

  constructor(body?: DomainErrorBody, options?: DomainErrorOptions) {
    super(
      messageOf(body),
      options?.cause === undefined ? undefined : { cause: options.cause },
    );
    this.name = new.target.name;
    this.body = body;
    this.withOptions = options !== undefined;
    if (!this.message) this.message = this.description;
  }

  /** The status this refusal reaches a client with: {@link DOMAIN_ERROR_STATUS}. */
  get status(): number {
    return DOMAIN_ERROR_STATUS[this.kind];
  }

  /** As `HttpException.getStatus()`, for the readers of that shape. */
  getStatus(): number {
    return this.status;
  }

  /**
   * As `HttpException.getResponse()`: the body Nest's exception for this kind
   * would have built from the same arguments, so `errorCodeOf`,
   * `errorMessagesOf` and `errorMessageOf` (`domain/utils/error-code.ts`)
   * read a domain error exactly as they read the exception it replaced.
   */
  getResponse(): DomainErrorBody {
    const { body } = this;
    // Nest has no 429 class; the services built it as a bare
    // `HttpException`, which keeps its body as given.
    if (this.kind === 'rate_limited') return body ?? this.description;
    const description = this.withOptions ? undefined : this.description;
    if (body === undefined) {
      return { message: description, statusCode: this.status };
    }
    if (typeof body === 'string' || Array.isArray(body)) {
      return { message: body, error: description, statusCode: this.status };
    }
    return body;
  }

  /**
   * As `HttpException.initMessage()`. Sentry's Nest integration looks for
   * it, with the two above, to tell a refusal from a failure, and never calls
   * it. There is nothing to do here: the constructor has set the message.
   */
  initMessage(): void {}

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
 * words written for a member; a failure with no words for one is a {@link ServerError}.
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
 * Our own failure, with nothing to tell a member: a broken assumption (a
 * registry wired twice, an answer that can't happen) or a read or write that
 * failed where no refusal explains it. Not a refusal, so not a
 * {@link DomainError}: the filter treats it like any other unexpected error,
 * a 500 whose body says only "Internal server error" while the message goes
 * to the log and Sentry. It replaces `throw new Error(…)` in `application/`
 * and `interface/`, which lint bans, so the class says this was ours.
 */
export class ServerError extends Error {
  constructor(message: string, options?: DomainErrorOptions) {
    super(
      message,
      options?.cause === undefined ? undefined : { cause: options.cause },
    );
    this.name = 'ServerError';
  }
}

/** A refusal with a status a client sees, Nest's or ours. */
export interface Refusal {
  getStatus(): number;
  getResponse(): unknown;
  readonly message: string;
}

/**
 * True for a refusal: a {@link DomainError}, or a Nest `HttpException`,
 * recognised by its shape because the domain imports nothing from Nest. Use
 * it where a service tells another service's refusal from a failure; an
 * `instanceof HttpException` there misses every domain error.
 */
export function isRefusal(error: unknown): error is Refusal {
  if (error instanceof DomainError) return true;
  if (!(error instanceof Error)) return false;
  const candidate = error as Partial<Record<keyof Refusal, unknown>>;
  return (
    typeof candidate.getStatus === 'function' &&
    typeof candidate.getResponse === 'function'
  );
}
