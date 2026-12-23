import { ROUTE_ARGS_METADATA } from '@nestjs/common/constants';
import type { ExecutionContext } from '@nestjs/common';
import { SchoolPagesController } from './council-school.controller';

/** Whose pages `GET /v1/school-pages/mine` reads (#8827). */
describe('SchoolPagesController', () => {
  /** The route's own params, resolved against a request the way Nest does. */
  const paramsOf = (request: unknown) => {
    const ctx = {
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;
    const args = Reflect.getMetadata(
      ROUTE_ARGS_METADATA,
      SchoolPagesController,
      'mine',
    ) as Record<
      string,
      {
        index: number;
        data?: unknown;
        factory: (data: unknown, ctx: ExecutionContext) => unknown;
      }
    >;
    return Object.values(args)
      .sort((a, b) => a.index - b.index)
      .map((arg) => arg.factory(arg.data, ctx));
  };
  const request = (confirmed: string | null) => ({
    appUser: { id: 'user-1' },
    supabaseUser: { email: 'dean@school.edu', email_confirmed_at: confirmed },
    body: { email: 'victim@school.edu' },
    query: { email: 'victim@school.edu' },
  });

  it("reads the address Auth verified, never the request's own", () => {
    expect(paramsOf(request('2027-01-02T00:00:00Z'))).toEqual([
      'user-1',
      'dean@school.edu',
    ]);
  });

  it('reads no address while the account is unconfirmed', () => {
    expect(paramsOf(request(null))).toEqual(['user-1', null]);
  });
});
