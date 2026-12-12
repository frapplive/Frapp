import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import * as domainErrors from './domain-error';

/**
 * `scripts/codemods/domain-errors.mjs` (#7760, plan 353) is what E2 runs
 * over the services, and what an open API PR runs after `merge:main`. These
 * pin what it rewrites and what it must leave for a hand fix.
 */
const CODEMOD = join(
  __dirname,
  '../../../../../scripts/codemods/domain-errors.mjs',
);

function convert(text: string): {
  out: string;
  handFix: Array<{ line: number; why: string }>;
} {
  const run = spawnSync(process.execPath, [CODEMOD, '--stdin', 'x.ts'], {
    input: text,
    encoding: 'utf8',
  });
  if (run.status !== 0) throw new Error(`codemod failed: ${run.stderr}`);
  return {
    out: run.stdout,
    handFix: JSON.parse(run.stderr) as Array<{ line: number; why: string }>,
  };
}

describe('the domain-errors codemod', () => {
  it('swaps the classes and the import', () => {
    const { out, handFix } = convert(
      [
        "import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';",
        "import { thing } from './thing';",
        'export class S {',
        '  a(): never {',
        "    throw new NotFoundException('Event not found');",
        '  }',
        '  b(): never {',
        "    throw new ForbiddenException({ code: 'x', message: 'y' });",
        '  }',
        '}',
        '',
      ].join('\n'),
    );
    expect(out).toContain("import { Injectable } from '@nestjs/common';");
    expect(out).toContain(
      "import { NotAllowedError, NotFoundError } from '#domain/errors/domain-error';",
    );
    expect(out).toContain("throw new NotFoundError('Event not found');");
    expect(out).toContain(
      "throw new NotAllowedError({ code: 'x', message: 'y' });",
    );
    expect(out).not.toContain('Exception');
    expect(handFix).toEqual([]);
  });

  it('reads a 429 HttpException, and drops HttpStatus once nothing uses it', () => {
    const { out, handFix } = convert(
      [
        "import { HttpException, HttpStatus } from '@nestjs/common';",
        'export function f(): never {',
        "  throw new HttpException({ code: 'c', message: 'm' }, HttpStatus.TOO_MANY_REQUESTS);",
        '}',
        'export function g(): never {',
        "  throw new HttpException('slow down', 429, { cause: 1 });",
        '}',
        '',
      ].join('\n'),
    );
    expect(out).not.toContain('@nestjs/common');
    expect(out).toContain(
      "throw new RateLimitedError({ code: 'c', message: 'm' });",
    );
    expect(out).toContain(
      "throw new RateLimitedError('slow down', { cause: 1 });",
    );
    expect(handFix).toEqual([]);
  });

  it('converts a spec in the same pass, and leaves getResponse() alone', () => {
    const { out } = convert(
      [
        "import { BadRequestException } from '@nestjs/common';",
        "it('x', async () => {",
        '  await expect(run()).rejects.toThrow(BadRequestException);',
        '  const e = await run().catch((x: unknown) => x);',
        '  expect((e as BadRequestException).getResponse()).toEqual({});',
        '});',
        '',
      ].join('\n'),
    );
    expect(out).toContain('rejects.toThrow(InvalidInputError)');
    // A domain error answers getResponse() as the Nest exception did.
    expect(out).toContain('(e as InvalidInputError).getResponse()');
  });

  it('reads `instanceof HttpException` as isRefusal, which knows both', () => {
    const { out, handFix } = convert(
      [
        "import { HttpException } from '@nestjs/common';",
        'export function f(error: unknown): boolean {',
        '  return error instanceof HttpException && error.getStatus() < 500;',
        '}',
        '',
      ].join('\n'),
    );
    expect(out).not.toContain('@nestjs/common');
    expect(out).toContain(
      "import { isRefusal } from '#domain/errors/domain-error';",
    );
    expect(out).toContain(
      'return isRefusal(error) && error.getStatus() < 500;',
    );
    expect(handFix).toEqual([]);
  });

  it("lists another Nest package's exception for a hand fix", () => {
    const { handFix } = convert(
      [
        "import { ThrottlerException } from '@nestjs/throttler';",
        "throw new ThrottlerException('slow');",
        '',
      ].join('\n'),
    );
    expect(handFix.map((h) => h.line)).toEqual([1]);
  });

  it('leaves what it cannot prove for a hand fix', () => {
    const text = [
      "import { HttpException, NotFoundException } from '@nestjs/common';",
      'export function f(status: number, e: unknown): unknown {',
      '  if (e instanceof NotFoundException) return null;',
      "  throw new HttpException('x', status);",
      '}',
      'export type R = HttpException;',
      '',
    ].join('\n');
    const { out, handFix } = convert(text);
    expect(out).toContain("import { HttpException } from '@nestjs/common';");
    expect(out).toContain("throw new HttpException('x', status);");
    expect(out).toContain('e instanceof NotFoundError');
    expect(handFix.map((h) => h.line).sort()).toEqual([3, 4, 6]);
  });

  it('changes nothing the second time, on a file it left half done', () => {
    const once = convert(
      [
        "import { HttpException, HttpStatus, NotFoundException } from '@nestjs/common';",
        "import { GoneError } from '#domain/errors/domain-error';",
        'export function f(status: number): never {',
        "  if (status === 1) throw new GoneError('gone');",
        "  if (status === 2) throw new NotFoundException('none');",
        "  if (status === 3) throw new HttpException('slow', HttpStatus.TOO_MANY_REQUESTS);",
        "  throw new HttpException('x', status);",
        '}',
        '',
      ].join('\n'),
    ).out;
    expect(once).toContain(
      "import { GoneError, NotFoundError, RateLimitedError } from '#domain/errors/domain-error';",
    );
    expect(convert(once).out).toBe(once);
  });

  it('maps to exactly the domain errors the domain module exports', () => {
    const run = spawnSync(process.execPath, [CODEMOD, '--classes'], {
      encoding: 'utf8',
    });
    const refusals = Object.entries(domainErrors)
      .filter(
        ([, value]) =>
          typeof value === 'function' &&
          value.prototype instanceof domainErrors.DomainError,
      )
      .map(([name]) => name)
      .sort();
    expect(JSON.parse(run.stdout)).toEqual(refusals);
  });

  it('changes nothing in a converted file', () => {
    const text = [
      "import { NotFoundError } from '#domain/errors/domain-error';",
      "throw new NotFoundError('gone');",
      '',
    ].join('\n');
    expect(convert(text).out).toBe(text);
  });
});
