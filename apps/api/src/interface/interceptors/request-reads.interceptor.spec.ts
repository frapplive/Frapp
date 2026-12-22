import type { CallHandler, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { lastValueFrom, of } from 'rxjs';
import { RequestReadsInterceptor } from './request-reads.interceptor';
import { KeepsGuardReads } from '../decorators/keeps-guard-reads.decorator';
import {
  requestReadsActive,
  runWithRequestReads,
} from '../../infrastructure/supabase/request-reads';

class Routes {
  plain(this: void) {}

  @KeepsGuardReads()
  marked(this: void) {}
}

/** The line between a write's guards (shared reads) and its handler (#3728). */
describe('RequestReadsInterceptor', () => {
  const interceptor = new RequestReadsInterceptor(new Reflector());
  const routes = new Routes();

  const activeInHandler = (method: string, route: () => void) =>
    runWithRequestReads(method, () => {
      let seen: boolean | undefined;
      const handler: CallHandler = {
        handle: () => {
          seen = requestReadsActive();
          return of('ok');
        },
      };
      const context = {
        getHandler: () => route,
      } as unknown as ExecutionContext;
      return lastValueFrom(interceptor.intercept(context, handler)).then(
        () => seen,
      );
    });

  it.each(['POST', 'PATCH', 'PUT', 'DELETE'])(
    'seals the store before a %s handler runs',
    async (method) => {
      await expect(activeInHandler(method, routes.plain)).resolves.toBe(false);
    },
  );

  it('leaves a marked write handler sharing its guards’ reads', async () => {
    await expect(activeInHandler('POST', routes.marked)).resolves.toBe(true);
  });

  it.each(['GET', 'HEAD'])(
    'leaves a %s handler sharing its guards’ reads',
    async (method) => {
      await expect(activeInHandler(method, routes.plain)).resolves.toBe(true);
    },
  );
});
