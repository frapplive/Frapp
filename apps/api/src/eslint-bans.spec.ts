import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

/**
 * The standing proof that the `frapp/*` bans in `apps/api/eslint.config.mjs`
 * still fire (#3269).
 *
 * The real tree gives every one of them nothing to catch: the audit-log ban
 * exempts the only two files that match it, and the logger bans were clean
 * when they replaced the source scans that held them. So `npm run lint` is
 * green whether a selector works or matches nothing. A typo in an edit, or a
 * typescript-eslint upgrade that moves an AST path, would switch a ban off in
 * silence (`docs/ci-cd/quality-gates.md` § dependency-cruiser has the same
 * problem and the same fix). This lints fixtures through the real config, and
 * fails when a shape stops being reported or a legitimate one starts.
 *
 * Each fixture is linted as the text of `src/main.ts`, a real file that no
 * ban exempts: typed linting only accepts a path its project service knows.
 */
const API_ROOT = join(__dirname, '..');
// `eslint`'s exports map hides `bin/`, but not its package.json.
const ESLINT_BIN = join(
  dirname(require.resolve('eslint/package.json')),
  'bin/eslint.js',
);
const AS_PATH = 'src/main.ts';

interface LintMessage {
  ruleId: string | null;
  line: number;
  fatal?: boolean;
  message: string;
}

/** Every `frapp/*` report for `text`, by line. Throws on a parse failure. */
function frappReports(
  text: string,
  asPath: string = AS_PATH,
): Map<number, string[]> {
  const run = spawnSync(
    process.execPath,
    [ESLINT_BIN, '--stdin', '--stdin-filename', asPath, '-f', 'json'],
    { cwd: API_ROOT, input: text, encoding: 'utf8', maxBuffer: 1 << 26 },
  );
  if (!run.stdout) throw new Error(`eslint produced no output: ${run.stderr}`);
  const [result] = JSON.parse(run.stdout) as Array<{
    messages: LintMessage[];
  }>;
  const fatal = result.messages.find((m) => m.fatal);
  if (fatal) throw new Error(`fixture did not parse: ${fatal.message}`);
  const byLine = new Map<number, string[]>();
  for (const { ruleId, line } of result.messages) {
    if (!ruleId?.startsWith('frapp/')) continue;
    byLine.set(line, [...(byLine.get(line) ?? []), ruleId]);
  }
  return byLine;
}

/**
 * Every `frapp/*` report for each `{ asPath, text }`, by line, from one ESLint
 * process: `lintText` with each fixture's `filePath`, through the real
 * config. Throws on a parse failure.
 */
function frappReportsBatch(
  cases: Array<{ asPath: string; text: string }>,
): Array<Map<number, string[]>> {
  const script = `
    const { ESLint } = require(${JSON.stringify(require.resolve('eslint'))});
    let input = '';
    process.stdin.on('data', (c) => (input += c));
    process.stdin.on('end', async () => {
      const eslint = new ESLint({ cwd: process.cwd() });
      const out = [];
      for (const { asPath, text } of JSON.parse(input)) {
        const [result] = await eslint.lintText(text, { filePath: asPath });
        out.push(result.messages);
      }
      process.stdout.write(JSON.stringify(out));
    });`;
  const run = spawnSync(process.execPath, ['-e', script], {
    cwd: API_ROOT,
    input: JSON.stringify(cases),
    encoding: 'utf8',
    maxBuffer: 1 << 26,
  });
  if (!run.stdout) throw new Error(`eslint produced no output: ${run.stderr}`);
  return (JSON.parse(run.stdout) as LintMessage[][]).map((messages) => {
    const fatal = messages.find((m) => m.fatal);
    if (fatal) throw new Error(`fixture did not parse: ${fatal.message}`);
    const byLine = new Map<number, string[]>();
    for (const { ruleId, line } of messages) {
      if (!ruleId?.startsWith('frapp/')) continue;
      byLine.set(line, [...(byLine.get(line) ?? []), ruleId]);
    }
    return byLine;
  });
}

const LOGGER_EXTRA = 'frapp/no-throwable-logger-extra';
const WARN_STACK = 'frapp/no-logger-warn-stack';
const COERCION = 'frapp/no-hand-rolled-error-coercion';
const AUDIT_WRITER = 'frapp/chapter-audit-log-one-writer';
const BARE_ERROR = 'frapp/no-bare-error-throw';
const NEST_EXCEPTION = 'frapp/no-nest-exception-in-core';

/**
 * The errors bans (#7760) cover `application/` and friends, not `main.ts`, so
 * their fixtures are linted as a real service that is not on the baseline.
 */
const AS_SERVICE = 'src/application/services/ai-run-registry.ts';

/**
 * One statement per entry, each with the rule it must trip. These are the
 * shapes the deleted `log-throwable-call-sites.spec.ts` and
 * `chapter-audit-log-writer.spec.ts` pinned, plus the ones review found the
 * first selectors missed.
 */
const MUST_FIRE: Array<[rule: string, statement: string]> = [
  [AUDIT_WRITER, "supabase.from('chapter_audit_log').insert({});"],
  [AUDIT_WRITER, 'supabase.from("chapter_audit_log");'],
  [AUDIT_WRITER, 'supabase.from(`chapter_audit_log`);'],
  [AUDIT_WRITER, "supabase.from('chapter_audit_log',);"],
  [AUDIT_WRITER, "supabase?.from('chapter_audit_log');"],
  [LOGGER_EXTRA, "this.logger.error('m', error);"],
  [LOGGER_EXTRA, "logger.warn('m', err);"],
  [LOGGER_EXTRA, "this.logger.error('m', e);"],
  [LOGGER_EXTRA, "this.logger.error('m', reason);"],
  [LOGGER_EXTRA, "this.logger.error('m', updateError);"],
  [LOGGER_EXTRA, "this.logger.error('m', result.reason);"],
  [LOGGER_EXTRA, "this.logger.error('m', result?.reason);"],
  [LOGGER_EXTRA, "this.logger.warn('m', ok ? 'x' : result.reason);"],
  [
    LOGGER_EXTRA,
    "this.logger.error('m', result.reason.stack ?? result.reason);",
  ],
  [LOGGER_EXTRA, "this.logger.error('m', error as Error);"],
  [LOGGER_EXTRA, "this.logger.error('m', error as Error & { code?: string });"],
  [LOGGER_EXTRA, "this.logger.error('m', error as Error | undefined);"],
  [LOGGER_EXTRA, "this.logger.error('m', error as Error[]);"],
  [LOGGER_EXTRA, "this.logger.error('m', String(error as Error));"],
  [LOGGER_EXTRA, "this.logger.error('m', (error as Error).message);"],
  [
    LOGGER_EXTRA,
    "this.logger.error('m', error instanceof Error ? error.stack : error);",
  ],
  [WARN_STACK, "this.logger.warn('m', (error as Error).stack);"],
  [WARN_STACK, "this.logger.warn('m', error?.stack);"],
  [WARN_STACK, "logger.warn('m', `at ${error.stack}`);"],
  [COERCION, 'v = error instanceof Error ? error.stack : String(error);'],
  [COERCION, 'v = err instanceof Error ? err.message : String(err);'],
  [
    COERCION,
    'v = r.reason instanceof Error ? r.reason.message : String(r.reason);',
  ],
  [
    COERCION,
    'v = error instanceof Error ? (error.stack ?? error.message) : String(error);',
  ],
  [
    COERCION,
    'v = `failed: ${error instanceof Error ? error.message : error}`;',
  ],
  [
    COERCION,
    'v = err instanceof Error ? err.message : String(err).slice(0, 200);',
  ],
  [
    COERCION,
    "v = err instanceof Error ? err.message : String(err) + ' (non-Error)';",
  ],
  [COERCION, "v = err instanceof Error ? err.message : err || 'unknown';"],
  [COERCION, "v = error instanceof Error ? error.message : error ?? 'x';"],
  [COERCION, 'v = error instanceof Error ? error.message : (error as string);'],
];

/** Legitimate shapes the bans must leave alone. */
const MUST_PASS: string[] = [
  "supabase.channel('x').on('postgres_changes', { table: 'chapter_audit_log' }, cb);",
  "supabase.from('chapter_audit_log_view');",
  "this.logger.error('m', (error as Error).stack);",
  "this.logger.error('m', error.stack);",
  "this.logger.error('m', { code: 'x' });",
  "this.logger.error('m', `failed: ${String(error)}`);",
  "this.logger.error('m', JSON.stringify(result));",
  "this.logger.error('m', result.reason.message);",
  "this.logger.warn('m', 'SomeContext');",
  "this.logger.log('m', error);",
  "v = error instanceof Error ? error.message : 'unknown error';",
  'v = error instanceof Error ? error.name : String(error);',
];

/** Wrap statements one per line in a method, returning each one's line. */
function fixture(statements: string[]): { text: string; lineOf: number[] } {
  const head = [
    'declare const supabase: any;',
    'declare const logger: any;',
    'declare const cb: any;',
    'declare const ok: boolean;',
    'export class Fixture {',
    '  private readonly logger: any;',
    '  run(error: any, err: any, e: any, reason: any, updateError: any, result: any, r: any): unknown {',
    '    let v: unknown;',
  ];
  const tail = ['    return v;', '  }', '}', ''];
  return {
    text: [...head, ...statements.map((s) => `    ${s}`), ...tail].join('\n'),
    lineOf: statements.map((_, i) => head.length + i + 1),
  };
}

/**
 * The errors bans' fixtures: whole files, since one is an import, each linted
 * as a real file in a scope the ban must cover (or must leave alone), none of
 * them on the baseline.
 */
const AS_CONTROLLER = 'src/interface/controllers/act.controller.ts';
const AS_DOMAIN = 'src/domain/utils/csv.ts';
const AS_INFRASTRUCTURE =
  'src/infrastructure/storage/supabase-archive-media-copier.service.ts';
const AS_GUARD = 'src/interface/guards/ai-enabled.guard.ts';

const NEST_NOT_FOUND =
  "import { NotFoundException } from '@nestjs/common';\nvoid NotFoundException;\n";

const ERRORS_MUST_FIRE: Array<
  [rule: string, asPath: string, text: string, line: number]
> = [
  [BARE_ERROR, AS_SERVICE, "throw new Error('x');\n", 1],
  [BARE_ERROR, AS_SERVICE, "throw Error('x');\n", 1],
  [BARE_ERROR, AS_CONTROLLER, "throw new Error('x');\n", 1],
  [BARE_ERROR, AS_GUARD, "throw new Error('x');\n", 1],
  [NEST_EXCEPTION, AS_SERVICE, NEST_NOT_FOUND, 1],
  [NEST_EXCEPTION, AS_CONTROLLER, NEST_NOT_FOUND, 1],
  [NEST_EXCEPTION, AS_DOMAIN, NEST_NOT_FOUND, 1],
  [NEST_EXCEPTION, AS_INFRASTRUCTURE, NEST_NOT_FOUND, 1],
  [
    NEST_EXCEPTION,
    AS_SERVICE,
    "import { Injectable, HttpException as H } from '@nestjs/common';\nvoid Injectable;\nvoid H;\n",
    1,
  ],
  [
    NEST_EXCEPTION,
    AS_CONTROLLER,
    "import { ThrottlerException } from '@nestjs/throttler';\nvoid ThrottlerException;\n",
    1,
  ],
];

const ERRORS_MUST_PASS: Array<[asPath: string, text: string]> = [
  [
    AS_SERVICE,
    "import { ServerError, NotFoundError } from '#domain/errors/domain-error';\nthrow new ServerError('x');\nvoid NotFoundError;\n",
  ],
  [
    AS_SERVICE,
    "import { Injectable, Logger, HttpStatus } from '@nestjs/common';\nvoid Injectable;\nvoid Logger;\nvoid HttpStatus;\n",
  ],
  [
    AS_SERVICE,
    "const e = new Error('kept as a value, not thrown');\nvoid e;\n",
  ],
  // The HTTP edge keeps Nest's exceptions.
  [AS_GUARD, NEST_NOT_FOUND],
  // The domain may hold a bare Error (its own helpers); the ban is for the
  // layers that answer a request.
  [AS_DOMAIN, "throw new Error('x');\n"],
];

describe('frapp/* lint bans still fire (#3269)', () => {
  // One lint run per fixture: typed linting costs seconds to start.
  jest.setTimeout(120_000);

  it('reports every banned shape under the rule that owns it', () => {
    const { text, lineOf } = fixture(
      MUST_FIRE.map(([, statement]) => statement),
    );
    const reports = frappReports(text);
    const missed = MUST_FIRE.filter(
      ([rule], i) => !(reports.get(lineOf[i]) ?? []).includes(rule),
    ).map(([rule, statement]) => `${rule}: ${statement}`);
    expect(missed).toEqual([]);
  });

  it('leaves the legitimate shapes alone', () => {
    const { text, lineOf } = fixture(MUST_PASS);
    const reports = frappReports(text);
    const flagged = MUST_PASS.flatMap((statement, i) => {
      const rules = reports.get(lineOf[i]);
      return rules ? [`${statement} (${rules.join(', ')})`] : [];
    });
    expect(flagged).toEqual([]);
  });

  it("matches the audit-log repository's own writes once its exemption is lifted", () => {
    // The equality the deleted spec asserted: the one real writer must still
    // match, or a renamed table or a reworded selector leaves the ban inert.
    const repository = readFileSync(
      join(
        API_ROOT,
        'src/infrastructure/supabase/repositories/supabase-chapter-audit-log.repository.ts',
      ),
      'utf8',
    );
    const rules = [...frappReports(repository).values()].flat();
    expect(rules).toContain(AUDIT_WRITER);
  });

  describe('the errors bans (#7760)', () => {
    // One ESLint process for every fixture: a typed lint run costs a second
    // or more of memory and start-up each, and twenty of them beside the
    // other suites starved CI's jest workers.
    let fired: Array<Map<number, string[]>>;
    let passed: Array<Map<number, string[]>>;
    beforeAll(() => {
      const all = frappReportsBatch([
        ...ERRORS_MUST_FIRE.map(([, asPath, text]) => ({ asPath, text })),
        ...ERRORS_MUST_PASS.map(([asPath, text]) => ({ asPath, text })),
      ]);
      fired = all.slice(0, ERRORS_MUST_FIRE.length);
      passed = all.slice(ERRORS_MUST_FIRE.length);
    });

    it('fire on every banned shape, in every scope they cover', () => {
      const missed = ERRORS_MUST_FIRE.filter(
        ([rule, , , line], i) => !(fired[i].get(line) ?? []).includes(rule),
      ).map(([rule, asPath, text]) => `${rule} in ${asPath}: ${text}`);
      expect(missed).toEqual([]);
    });

    it('leave the edge and legitimate files alone', () => {
      const flagged = ERRORS_MUST_PASS.flatMap(([asPath, text], i) => {
        const rules = [...passed[i].values()].flat();
        return rules.length ? [`${asPath}: ${text} (${rules.join(', ')})`] : [];
      });
      expect(flagged).toEqual([]);
    });
  });
});

/**
 * The Nest-exception baseline only shrinks (#7760, plan 353). A converted
 * file must leave it, or the ban would never start covering that file again.
 */
describe('nest-exception-baseline.json', () => {
  const { files } = JSON.parse(
    readFileSync(join(API_ROOT, 'nest-exception-baseline.json'), 'utf8'),
  ) as { files: string[] };
  const NEST_EXCEPTION_IMPORT =
    /import\s*(?:type\s*)?\{[^}]*\b\w*Exception\b[^}]*\}\s*from\s*'@nestjs\/[\w-]+'/;

  it('never grows', () => {
    // Lower this with each file you convert; never raise it. A new file
    // that throws a Nest exception is converted, not listed.
    const CEILING = 163;
    expect(files.length).toBeLessThanOrEqual(CEILING);
  });

  it('lists each file once, sorted', () => {
    expect(files).toEqual([...new Set(files)].sort());
  });

  it('lists only files that still import a Nest exception', () => {
    const stale = files.filter((file) => {
      const path = join(API_ROOT, file);
      return (
        !existsSync(path) ||
        !NEST_EXCEPTION_IMPORT.test(readFileSync(path, 'utf8'))
      );
    });
    // A file here was converted or deleted: remove it from the baseline.
    expect(stale).toEqual([]);
  });
});
