import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GoneException,
  HttpException,
  HttpStatus,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import type { ArgumentsHost } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import {
  ConflictError,
  DomainError,
  GoneError,
  InternalFaultError,
  InvalidInputError,
  InvariantError,
  NotAllowedError,
  NotFoundError,
  RateLimitedError,
  UnauthenticatedError,
  UnavailableError,
  UpstreamError,
  type DomainErrorBody,
} from '#domain/errors/domain-error';
import {
  errorCodeOf,
  errorMessageOf,
  errorMessagesOf,
} from '#domain/utils/error-code';
import { AllExceptionsFilter } from './all-exceptions.filter';
import { DOMAIN_ERROR_HTTP } from './domain-error-status';

jest.mock('@sentry/nestjs', () => ({
  captureException: jest.fn(() => 'sentry-event-1'),
  captureMessage: jest.fn(),
  getTraceData: jest.fn(() => undefined),
}));

jest.mock('../../infrastructure/analytics/posthog-runtime', () => ({
  captureSentryErrorCorrelated: jest.fn(),
  enqueueSanitizedLog: jest.fn(),
}));

type Body = DomainErrorBody | undefined;
type Options = { cause: unknown } | undefined;

/**
 * Each domain error beside the Nest exception it replaces, built the way the
 * services build that exception today (#7760, plan 353).
 */
const PAIRS: Array<
  [
    name: string,
    domain: (body: Body, options: Options) => DomainError,
    nest: (body: Body, options: Options) => HttpException,
  ]
> = [
  [
    'InvalidInputError',
    (b, o) => new InvalidInputError(b, o),
    (b, o) => new BadRequestException(b, o),
  ],
  [
    'UnauthenticatedError',
    (b, o) => new UnauthenticatedError(b, o),
    (b, o) => new UnauthorizedException(b, o),
  ],
  [
    'NotAllowedError',
    (b, o) => new NotAllowedError(b, o),
    (b, o) => new ForbiddenException(b, o),
  ],
  [
    'NotFoundError',
    (b, o) => new NotFoundError(b, o),
    (b, o) => new NotFoundException(b, o),
  ],
  [
    'ConflictError',
    (b, o) => new ConflictError(b, o),
    (b, o) => new ConflictException(b, o),
  ],
  [
    'GoneError',
    (b, o) => new GoneError(b, o),
    (b, o) => new GoneException(b, o),
  ],
  [
    'RateLimitedError',
    (b, o) => new RateLimitedError(b, o),
    // The hand-built 429 always passed a body; a bare one has Nest's words.
    (b, o) =>
      new HttpException(
        b ?? 'Too Many Requests',
        HttpStatus.TOO_MANY_REQUESTS,
        o,
      ),
  ],
  [
    'InternalFaultError',
    (b, o) => new InternalFaultError(b, o),
    (b, o) => new InternalServerErrorException(b, o),
  ],
  [
    'UpstreamError',
    (b, o) => new UpstreamError(b, o),
    (b, o) => new BadGatewayException(b, o),
  ],
  [
    'UnavailableError',
    (b, o) => new UnavailableError(b, o),
    (b, o) => new ServiceUnavailableException(b, o),
  ],
];

const CAUSE = new Error('the provider said no');

const BODIES: Array<[label: string, body: Body, options: Options]> = [
  ['no body', undefined, undefined],
  ['a string', 'That event is over.', undefined],
  [
    'a code and message',
    { code: 'chat.timed_out', message: 'You are timed out.' },
    undefined,
  ],
  [
    'a code, message and extra fields',
    { code: 'school.cooldown', message: 'Try later.', retryAfterSeconds: 60 },
    undefined,
  ],
  ['a list of messages', ['name is too long', 'email is invalid'], undefined],
  ['a string and a cause', 'Google is not answering.', { cause: CAUSE }],
  [
    'a code with no message',
    { code: 'chapter.module.disabled' },
    { cause: CAUSE },
  ],
];

interface Seen {
  status: number | undefined;
  json: unknown;
  warn: unknown[];
  error: unknown[];
  sentryCalls: number;
}

/** Everything the filter does for one throw: the response and what it logged. */
function run(exception: unknown): Seen {
  jest.clearAllMocks();
  const seen: Seen = {
    status: undefined,
    json: undefined,
    warn: [],
    error: [],
    sentryCalls: 0,
  };
  // The 5xx log line carries the stack, which names the class and the line
  // that threw; everything else in it must match.
  const withoutStacks = (line: string): unknown => {
    const parsed = JSON.parse(line) as Record<string, unknown>;
    delete parsed.error;
    delete parsed.cause;
    delete parsed.timestamp;
    return parsed;
  };
  jest.spyOn(Logger.prototype, 'warn').mockImplementation((m: unknown) => {
    seen.warn.push(withoutStacks(String(m)));
  });
  jest.spyOn(Logger.prototype, 'error').mockImplementation((m: unknown) => {
    seen.error.push(withoutStacks(String(m)));
  });
  jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  const request = {
    requestId: 'req-parity',
    method: 'POST',
    url: '/v1/chapters/x/events',
    ip: '203.0.113.42',
    ips: [],
    headers: {},
    route: { path: '/v1/chapters/:id/events' },
  };
  const host = {
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => ({
        status: (code: number) => {
          seen.status = code;
          return {
            json: (body: unknown) => {
              seen.json = body;
            },
          };
        },
      }),
    }),
  } as unknown as ArgumentsHost;
  new AllExceptionsFilter().catch(exception, host);
  seen.sentryCalls = jest.mocked(Sentry.captureException).mock.calls.length;
  jest.restoreAllMocks();
  return seen;
}

describe('domain errors reach the member exactly as the Nest exceptions they replace (#7760)', () => {
  const originalSalt = process.env.ANALYTICS_HMAC_SALT;
  beforeAll(() => {
    process.env.ANALYTICS_HMAC_SALT = 'parity-spec-salt';
  });
  afterAll(() => {
    if (originalSalt === undefined) delete process.env.ANALYTICS_HMAC_SALT;
    else process.env.ANALYTICS_HMAC_SALT = originalSalt;
  });

  it('has a row in the status table for every class', () => {
    const kinds = PAIRS.map(([, domain]) => domain(undefined, undefined).kind);
    expect([...kinds].sort()).toEqual(Object.keys(DOMAIN_ERROR_HTTP).sort());
  });

  describe.each(PAIRS)('%s', (_name, domain, nest) => {
    it.each(BODIES)(
      'with %s: same status, body, logs and Sentry report',
      (_label, body, options) => {
        const fromNest = run(nest(body, options));
        const fromDomain = run(domain(body, options));
        expect(fromDomain).toEqual(fromNest);
        expect(fromDomain.status).toBe(nest(body, options).getStatus());
      },
    );

    it.each(BODIES)(
      'with %s: errorCodeOf and errorMessagesOf read it the same',
      (_label, body, options) => {
        const error = domain(body, options);
        // Nest's hand-built 429 keeps a list unwrapped, so its readers found
        // no message in it; no service throws a 429 with a list.
        if (error.kind === 'rate_limited' && Array.isArray(body)) return;
        const response = nest(body, options).getResponse();
        expect(errorCodeOf(error.response)).toBe(errorCodeOf(response));
        expect(errorMessagesOf(error.response)).toEqual(
          errorMessagesOf(response),
        );
        expect(errorMessageOf(error.response, 'fallback')).toBe(
          errorMessageOf(response, 'fallback'),
        );
      },
    );

    it('keeps its cause and its own name', () => {
      const error = domain('x', { cause: CAUSE });
      expect(error.cause).toBe(CAUSE);
      expect(error.name).toBe(_name);
      expect(error).toBeInstanceOf(DomainError);
      expect(error).toBeInstanceOf(Error);
    });
  });

  it('sends an InvariantError as a bare Error was sent: a 500 with no detail', () => {
    const fromError = run(new Error('AI task x is chat, not transcription'));
    const fromInvariant = run(
      new InvariantError('AI task x is chat, not transcription'),
    );
    expect(fromInvariant).toEqual(fromError);
    expect(fromInvariant.status).toBe(500);
    expect(fromInvariant.json).toMatchObject({
      message: 'Internal server error',
    });
    expect(new InvariantError('m')).not.toBeInstanceOf(DomainError);
  });
});
