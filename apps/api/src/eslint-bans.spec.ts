import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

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
 * Each fixture is linted as the text of a real file, so the config's `files`
 * and exemptions decide which bans reach it, as they do in `npm run lint`.
 */
const API_ROOT = join(__dirname, '..');
const AS_PATH = 'src/main.ts';

interface Fixture {
  asPath: string;
  text: string;
}

/** The `frapp/*` rules reported for one fixture, by line. */
type Reports = Map<number, string[]>;

/** The `frapp/*` rules the config turns on for one file, at `error` or below it. */
type Scope = { errors: string[]; weaker: string[] };

interface LintMessage {
  ruleId: string | null;
  line: number;
  fatal?: boolean;
  message: string;
}

/**
 * Lints every fixture through the real config, and reads what it turns on for
 * each of `paths`, in one ESLint process. Throws on a parse failure.
 *
 * The bans are selectors over syntax, so the run leaves out the rules that
 * need types and the type information itself. With them this file built the
 * whole API's types four times over, and took 87 seconds.
 */
function lintFixtures(
  fixtures: Fixture[],
  paths: string[],
): { reports: Reports[]; scopes: Scope[] } {
  const script = `
    const { ESLint } = require(${JSON.stringify(require.resolve('eslint'))});
    let input = '';
    process.stdin.on('data', (c) => (input += c));
    process.stdin.on('end', async () => {
      const eslint = new ESLint({
        cwd: process.cwd(),
        ruleFilter: ({ ruleId }) => ruleId.startsWith('frapp/'),
        overrideConfig: {
          languageOptions: { parserOptions: { projectService: false } },
        },
      });
      const { fixtures, paths } = JSON.parse(input);
      const linted = [];
      for (const { asPath, text } of fixtures) {
        const [result] = await eslint.lintText(text, { filePath: asPath });
        linted.push(result.messages);
      }
      const rules = [];
      for (const path of paths) {
        rules.push((await eslint.calculateConfigForFile(path)).rules);
      }
      process.stdout.write(JSON.stringify({ linted, rules }));
    });`;
  const run = spawnSync(process.execPath, ['-e', script], {
    cwd: API_ROOT,
    input: JSON.stringify({ fixtures, paths }),
    encoding: 'utf8',
    maxBuffer: 1 << 26,
  });
  if (!run.stdout) throw new Error(`eslint produced no output: ${run.stderr}`);
  const { linted, rules } = JSON.parse(run.stdout) as {
    linted: LintMessage[][];
    rules: Array<Record<string, [severity: number]>>;
  };
  const reports = linted.map((messages) => {
    const fatal = messages.find((m) => m.fatal);
    if (fatal) throw new Error(`fixture did not parse: ${fatal.message}`);
    const byLine: Reports = new Map();
    for (const { ruleId, line } of messages) {
      if (!ruleId?.startsWith('frapp/')) continue;
      byLine.set(line, [...(byLine.get(line) ?? []), ruleId]);
    }
    return byLine;
  });
  const scopes = rules.map((on) => {
    const bans = Object.entries(on).filter(([id]) => id.startsWith('frapp/'));
    const at = (wanted: (severity: number) => boolean) =>
      bans.filter(([, [severity]]) => wanted(severity)).map(([id]) => id);
    return {
      errors: at((severity) => severity === 2).sort(),
      weaker: at((severity) => severity !== 2),
    };
  });
  return { reports, scopes };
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
  'src/infrastructure/discord/discord-oauth-client.service.ts';
const AS_GUARD = 'src/interface/guards/ai-enabled.guard.ts';
const AUDIT_REPOSITORY =
  'src/infrastructure/supabase/repositories/supabase-chapter-audit-log.repository.ts';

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

/**
 * Which bans hold each kind of file, all as errors: `npm run lint` lets a
 * warning through. A ban's scope that grows or shrinks shows up here, where
 * the fixtures above are linted as one or two of the files it covers.
 */
const LOGGING = [LOGGER_EXTRA, WARN_STACK];
const SCOPES: Array<[path: string, bans: string[]]> = [
  [AS_PATH, [AUDIT_WRITER, ...LOGGING, COERCION]],
  [
    AS_SERVICE,
    [AUDIT_WRITER, ...LOGGING, COERCION, BARE_ERROR, NEST_EXCEPTION],
  ],
  [
    AS_CONTROLLER,
    [AUDIT_WRITER, ...LOGGING, COERCION, BARE_ERROR, NEST_EXCEPTION],
  ],
  [AS_GUARD, [AUDIT_WRITER, ...LOGGING, COERCION, BARE_ERROR]],
  [AS_INFRASTRUCTURE, [AUDIT_WRITER, ...LOGGING, COERCION, NEST_EXCEPTION]],
  // It may not import observability, and its own helpers may throw an Error.
  [AS_DOMAIN, [AUDIT_WRITER, ...LOGGING, NEST_EXCEPTION]],
  // The audit log's one writer, and the check of its insert type.
  [AUDIT_REPOSITORY, [...LOGGING, COERCION, NEST_EXCEPTION]],
  [
    'src/infrastructure/supabase/database.types.insert-check.ts',
    [...LOGGING, COERCION, NEST_EXCEPTION],
  ],
  ['src/domain/utils/csv.spec.ts', []],
  ['src/application/services/ai-run-registry.spec.ts', []],
];

describe('frapp/* lint bans still fire (#3269)', () => {
  const banned = fixture(MUST_FIRE.map(([, statement]) => statement));
  const legitimate = fixture(MUST_PASS);
  // The equality the deleted spec asserted: the one real writer must still
  // match, or a renamed table or a reworded selector leaves the ban inert.
  const auditLogRepository = readFileSync(
    join(API_ROOT, AUDIT_REPOSITORY),
    'utf8',
  );

  let bannedReports: Reports;
  let legitimateReports: Reports;
  let repositoryReports: Reports;
  let errorsFired: Reports[];
  let errorsPassed: Reports[];
  let scopes: Scope[];
  beforeAll(() => {
    const linted = lintFixtures(
      [
        { asPath: AS_PATH, text: banned.text },
        { asPath: AS_PATH, text: legitimate.text },
        { asPath: AS_PATH, text: auditLogRepository },
        ...ERRORS_MUST_FIRE.map(([, asPath, text]) => ({ asPath, text })),
        ...ERRORS_MUST_PASS.map(([asPath, text]) => ({ asPath, text })),
      ],
      SCOPES.map(([path]) => path),
    );
    scopes = linted.scopes;
    const [first, second, third, ...errors] = linted.reports;
    bannedReports = first;
    legitimateReports = second;
    repositoryReports = third;
    errorsFired = errors.slice(0, ERRORS_MUST_FIRE.length);
    errorsPassed = errors.slice(ERRORS_MUST_FIRE.length);
  }, 60_000);

  it('reports every banned shape under the rule that owns it', () => {
    const missed = MUST_FIRE.filter(
      ([rule], i) =>
        !(bannedReports.get(banned.lineOf[i]) ?? []).includes(rule),
    ).map(([rule, statement]) => `${rule}: ${statement}`);
    expect(missed).toEqual([]);
  });

  it('leaves the legitimate shapes alone', () => {
    const flagged = MUST_PASS.flatMap((statement, i) => {
      const rules = legitimateReports.get(legitimate.lineOf[i]);
      return rules ? [`${statement} (${rules.join(', ')})`] : [];
    });
    expect(flagged).toEqual([]);
  });

  it.each(SCOPES)('holds %s to its own bans, as errors', (path, bans) => {
    const at = SCOPES.findIndex(([one]) => one === path);
    expect(scopes[at]).toEqual({ errors: [...bans].sort(), weaker: [] });
  });

  it("matches the audit-log repository's own writes once its exemption is lifted", () => {
    expect([...repositoryReports.values()].flat()).toContain(AUDIT_WRITER);
  });

  describe('the errors bans (#7760)', () => {
    it('fire on every banned shape, in every scope they cover', () => {
      const missed = ERRORS_MUST_FIRE.filter(
        ([rule, , , line], i) =>
          !(errorsFired[i].get(line) ?? []).includes(rule),
      ).map(([rule, asPath, text]) => `${rule} in ${asPath}: ${text}`);
      expect(missed).toEqual([]);
    });

    it('leave the edge and legitimate files alone', () => {
      const flagged = ERRORS_MUST_PASS.flatMap(([asPath, text], i) => {
        const rules = [...errorsPassed[i].values()].flat();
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
    const CEILING = 159;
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
