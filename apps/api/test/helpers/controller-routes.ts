import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { RequestMethod } from '@nestjs/common';
import {
  GUARDS_METADATA,
  METHOD_METADATA,
  PATH_METADATA,
  ROUTE_ARGS_METADATA,
} from '@nestjs/common/constants';
import { RouteParamtypes } from '@nestjs/common/enums/route-paramtypes.enum';
import { Reflector } from '@nestjs/core';

/** One route handler, as its decorators describe it. */
export interface ControllerRoute {
  /** `POST channels/:id/read` */
  label: string;
  /** `ChatController.markRead` */
  key: string;
  method: RequestMethod;
  handler: object;
  /** The controller's guards and the handler's own. */
  guards: unknown[];
  /** The class of its `@Body()`, when it takes one. */
  body?: unknown;
}

function joinPath(base: unknown, path: unknown): string {
  return [base, path]
    .map((part) => (typeof part === 'string' ? part : ''))
    .map((part) => part.replace(/^\/+|\/+$/g, ''))
    .filter(Boolean)
    .join('/');
}

/** What a handler's whole `@Body()` is declared as. */
function bodyClassOf(
  controller: new (...args: never[]) => unknown,
  name: string,
): unknown {
  const args = Reflect.getMetadata(ROUTE_ARGS_METADATA, controller, name) as
    Record<string, { index: number }> | undefined;
  const body = Object.entries(args ?? {}).find(([key]) =>
    key.startsWith(`${RouteParamtypes.BODY}:`),
  );
  const types = Reflect.getMetadata(
    'design:paramtypes',
    controller.prototype as object,
    name,
  ) as unknown[] | undefined;
  return body && types?.[body[1].index];
}

/**
 * Every route handler on every controller in the app, for a spec that holds a
 * decorator to a reviewed list of routes. The spec mocks the ESM-only `@repo`
 * packages first, since this loads every controller.
 */
export function controllerRoutes(): ControllerRoute[] {
  const reflector = new Reflector();
  const dir = join(__dirname, '../../src/interface/controllers');
  const found: ControllerRoute[] = [];
  for (const file of readdirSync(dir)) {
    if (!file.endsWith('.controller.ts')) continue;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const exported = require(join(dir, file)) as Record<string, unknown>;
    for (const candidate of Object.values(exported)) {
      if (typeof candidate !== 'function') continue;
      const controller = candidate as new (...args: never[]) => unknown;
      const base: unknown = Reflect.getMetadata(PATH_METADATA, controller);
      if (base === undefined) continue;
      const proto = controller.prototype as Record<string, unknown>;
      for (const name of Object.getOwnPropertyNames(proto)) {
        const handler = proto[name];
        if (name === 'constructor' || typeof handler !== 'function') continue;
        const method = Reflect.getMetadata(METHOD_METADATA, handler) as
          RequestMethod | undefined;
        if (method === undefined) continue;
        const path: unknown = Reflect.getMetadata(PATH_METADATA, handler);
        found.push({
          label: `${RequestMethod[method]} ${joinPath(base, path)}`,
          key: `${controller.name}.${name}`,
          method,
          handler,
          body: bodyClassOf(controller, name),
          guards: reflector.getAllAndMerge<unknown[]>(GUARDS_METADATA, [
            handler as () => unknown,
            controller,
          ]),
        });
      }
    }
  }
  return found;
}
