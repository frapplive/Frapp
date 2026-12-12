import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GoneException,
  HttpException,
  HttpStatus,
  InternalServerErrorException,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import type {
  DomainError,
  DomainErrorBody,
  DomainErrorKind,
  DomainErrorOptions,
} from '#domain/errors/domain-error';

type HttpExceptionFor = (
  body: DomainErrorBody | undefined,
  options: DomainErrorOptions | undefined,
) => HttpException;

/**
 * The Nest exception each kind of domain error stands for (#7760, plan 353;
 * `spec/engineering.md` § 3). Each row builds the exception the domain error
 * replaced, from the same arguments, so the filter reads `message`, `code`
 * and the status from it through the one path every Nest exception already
 * takes: a member sees the same body whichever was thrown. The status each
 * row carries must equal the kind's row of `DOMAIN_ERROR_STATUS`, the one
 * table of them; `domain-error-parity.spec.ts` holds every row to both.
 */
export const DOMAIN_ERROR_HTTP: Readonly<
  Record<DomainErrorKind, HttpExceptionFor>
> = {
  invalid_input: (body, options) => new BadRequestException(body, options),
  unauthenticated: (body, options) => new UnauthorizedException(body, options),
  not_allowed: (body, options) => new ForbiddenException(body, options),
  not_found: (body, options) => new NotFoundException(body, options),
  conflict: (body, options) => new ConflictException(body, options),
  gone: (body, options) => new GoneException(body, options),
  // Nest has no class for 429; the services built it by hand.
  rate_limited: (body, options) =>
    new HttpException(
      body ?? 'Too Many Requests',
      HttpStatus.TOO_MANY_REQUESTS,
      options,
    ),
  internal_fault: (body, options) =>
    new InternalServerErrorException(body, options),
  upstream: (body, options) => new BadGatewayException(body, options),
  unavailable: (body, options) =>
    new ServiceUnavailableException(body, options),
};

/** The Nest exception a domain error stands for, with its cause kept. */
export function httpExceptionFor(error: DomainError): HttpException {
  return DOMAIN_ERROR_HTTP[error.kind](
    error.body,
    // Undefined, not `{}`, when there is no cause: Nest reads its default
    // description ("Not Found") only from a missing second argument, and
    // `{}` would leave a body with no message.
    error.cause === undefined ? undefined : { cause: error.cause },
  );
}
