import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  unlinkSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { readDeployedCommit } from './deployed-commit';

/**
 * API source-map upload (Render Docker builder, after `nest build`).
 *
 * Live `frapp-api` issues showed compiled `/app/apps/api/dist/*.js` frames
 * with ContextLines on-disk JS. That is not TypeScript symbolication: the
 * Node SDK reads the running `.js`, and nothing in the image build invoked
 * `sentry-cli`. Next.js apps upload from `withSentryConfig`; the API never
 * did.
 *
 * Same skip as web: no `SENTRY_AUTH_TOKEN` → inject/upload are skipped, the
 * build still succeeds. CI `api-docker-build` must not pass the token — that
 * job's image is discarded, and a second inject would mint debug IDs that
 * never run. Upload belongs on the build of the image that serves traffic:
 * Render's own build of a git-backed service, which passes the token as a
 * build ARG, or the deploy job's GitHub build of the image an image-backed
 * service pulls (#2506), which mounts it as the BuildKit secret
 * `sentry_auth_token` (`SENTRY_TOKEN_SECRET_FILE`) so it stays out of the
 * image's build metadata.
 *
 * Best effort when the token IS set, too (#2431): if `sentry-cli` cannot be
 * resolved or started, exits non-zero, is killed by a signal, or outlives its
 * time bound, this logs one `WARNING:` line naming the step, puts dist right
 * (restore after a failed inject, then strip), logs a second, plain line
 * saying what it did only once it is done, and returns `'failed'`; the build
 * still succeeds. Symbolicated stack traces are telemetry; they must not
 * gate shipping the API. Before this, a failing inject turned every
 * `frapp-api-staging` Render build red for days while staging kept serving
 * an old image. Two things stay hard failures, because each would ship a
 * wrong image: stripping `*.map` (the runner must never ship TypeScript, so
 * every path strips), and restoring dist after a failed inject (see
 * INJECT_SNAPSHOT_PREFIX). An error in either still exits 1.
 *
 * Do not `ENV` the token in the Dockerfile. ARG is enough for this RUN.
 */
export const API_SENTRY_ORG = 'frapp-live';

/** Where BuildKit mounts `--secret id=sentry_auth_token` for the Docker step. */
export const SENTRY_TOKEN_SECRET_FILE = '/run/secrets/sentry_auth_token';

/**
 * The env the Docker step runs on: `SENTRY_AUTH_TOKEN` from the build ARG when
 * set, otherwise from the mounted BuildKit secret, when there is one. No
 * secret mounted (CI, a laptop) leaves the env as it is, so the step skips.
 */
export function withMountedSentryToken(
  env: NodeJS.ProcessEnv,
  readFile: (path: string) => string = (path) => readFileSync(path, 'utf8'),
): NodeJS.ProcessEnv {
  if (env.SENTRY_AUTH_TOKEN) return env;
  let token = '';
  try {
    token = readFile(SENTRY_TOKEN_SECRET_FILE).trim();
  } catch {
    // caught-failure-exempt: no secret mounted is the normal unset case, which the plan skips
    return env;
  }
  return token ? { ...env, SENTRY_AUTH_TOKEN: token } : env;
}
export const API_SENTRY_PROJECT = 'frapp-api';

/**
 * Wall-clock bound per `sentry-cli` step, so a hung CLI cannot hold the
 * Render build open. On expiry the child is SIGKILLed and the step reports
 * `ETIMEDOUT`, which is a best-effort failure like any other.
 *
 * Inject only rewrites files already on local disk (a few hundred `*.js` /
 * `*.map` pairs, seconds of work), so two minutes is wide headroom that still
 * catches a wedged process. Upload is the network step: a few MB of maps
 * through Sentry's chunked upload, where a stalled connection is the likely
 * hang. Ten minutes allows a slow link several times over without letting
 * one failed telemetry call dominate a build.
 */
export const SENTRY_CLI_INJECT_TIMEOUT_MS = 2 * 60 * 1000;
export const SENTRY_CLI_UPLOAD_TIMEOUT_MS = 10 * 60 * 1000;

/**
 * Name prefix of the copy of `distDir` taken just before inject, as a fresh
 * sibling of it (`/app/apps/api/.sentry-inject-snapshot-XXXXXX` in the image).
 *
 * `sentry-cli sourcemaps inject` rewrites every `*.js` and `*.js.map` in
 * place: strace of 3.8.0 and of 4.8.0 shows `open(O_WRONLY|O_CREAT|O_TRUNC)`
 * and then a write on each one, with no temp file and rename. A step killed at its time
 * bound or by the OOM killer, or one that hits ENOSPC mid-write, can leave a
 * module empty or cut short, and the best-effort path would ship it. So on
 * any inject failure dist is restored from this snapshot before stripping,
 * and a failed restore fails the build. Upload needs no snapshot: strace of
 * 3.8.0 shows it opens dist files read-only and writes only a bundle under
 * the system temp dir. v4's upload injects any debug ID it finds missing
 * unless told not to, so it runs with `--no-rewrite` (see
 * `planSentrySourcemapUpload`). strace of 4.8.0's upload with it, up to its
 * network call (against a closed port), shows one process opening dist
 * read-only; the chunk upload itself was not traced.
 *
 * A sibling, never inside `distDir`: inject would rewrite a snapshot there,
 * and the runner stage copies `apps/api/dist/` wholesale. From `apps/api/`
 * the runner copies only `dist/` and `package.json` (the Docker wiring test
 * pins that), so even a snapshot whose removal failed cannot ship. Removal
 * is still attempted on every path; a failure logs a NOTE, not a WARNING.
 */
export const INJECT_SNAPSHOT_PREFIX = '.sentry-inject-snapshot-';

export type SentryCliStep = 'inject' | 'upload';

export type CliResult = {
  status: number | null;
  /** Set when the child was killed by a signal (then `status` is null). */
  signal?: NodeJS.Signals | null;
  /**
   * Set when the child never ran (ENOENT, EACCES) or was stopped by
   * spawnSync itself (ETIMEDOUT, ENOBUFS; then `signal` is set too).
   */
  error?: { code?: string; message: string };
  stdout: string;
  stderr: string;
};

type SentryCliRunner = (
  args: string[],
  options: { timeoutMs: number },
) => CliResult;

export type SourcemapUploadOutcome = 'skipped' | 'uploaded' | 'failed';

export type SourcemapUploadPlan =
  | { kind: 'skip'; reason: 'missing-auth-token'; distDir: string }
  | {
      kind: 'upload';
      org: typeof API_SENTRY_ORG;
      project: typeof API_SENTRY_PROJECT;
      release: string | undefined;
      distDir: string;
      /** Added to the CLI's env: v4 takes the org and project from it. */
      cliEnv: { SENTRY_ORG: string; SENTRY_PROJECT: string };
      injectArgs: string[];
      uploadArgs: string[];
    };

export function planSentrySourcemapUpload(options: {
  env?: NodeJS.Dict<string | undefined>;
  distDir: string;
}): SourcemapUploadPlan {
  const env = options.env ?? process.env;
  const distDir = options.distDir;
  if (!env.SENTRY_AUTH_TOKEN) {
    return { kind: 'skip', reason: 'missing-auth-token', distDir };
  }
  const release = readDeployedCommit(env);
  const injectArgs = ['sourcemaps', 'inject', distDir];
  // `--no-rewrite`: inject already wrote the debug IDs, and without it v4's
  // upload injects any it finds missing, so it could write to dist outside
  // the snapshot that guards inject. `--no-wait`: v4 waits for Sentry to
  // process the upload when it thinks it runs in CI; the step only needs the
  // upload accepted, as v3 did, and a fixed answer either way.
  const uploadArgs = [
    'sourcemaps',
    'upload',
    distDir,
    '--no-rewrite',
    '--no-wait',
  ];
  if (release) {
    uploadArgs.push('--release', release);
  }
  return {
    kind: 'upload',
    org: API_SENTRY_ORG,
    project: API_SENTRY_PROJECT,
    release,
    distDir,
    cliEnv: { SENTRY_ORG: API_SENTRY_ORG, SENTRY_PROJECT: API_SENTRY_PROJECT },
    injectArgs,
    uploadArgs,
  };
}

/**
 * The entry module of the `@sentry/cli` that `apps/api/package.json`
 * declares, found by Node resolution from this module's directory, never
 * from `process.cwd()`.
 *
 * Hoisting decides where the package lands, and it moves between lockfile
 * re-resolutions. It is nested at `apps/api/node_modules/@sentry/cli` while
 * `@sentry/react-native` keeps an older major at the root (the layout since
 * v4), and the Docker deps stage (`npm ci --workspace=apps/api ...`) may not
 * install that root copy at all. It was hoisted at the root from #3335 to the
 * v4 bump. Resolving from here finds either layout. The old fixed path
 * `/app/node_modules/.bin/sentry-cli` did not exist in the image, and
 * spawnSync failed with ENOENT, which surfaced as `inject failed (null):`
 * (#2431).
 */
export function resolveSentryCliModule(
  resolveFrom: string = __dirname,
): string {
  return require.resolve('@sentry/cli', { paths: [resolveFrom] });
}

/** The nearest directory at or above `entry`'s that holds a package.json. */
function packageRootOf(entry: string): string {
  let dir = dirname(entry);
  while (!existsSync(join(dir, 'package.json'))) {
    const up = dirname(dir);
    if (up === dir) throw new Error(`${entry} has no package.json above it`);
    dir = up;
  }
  return dir;
}

/**
 * The script that is `sentry-cli`: the `bin` entry of the `@sentry/cli` that
 * `resolveSentryCliModule` finds.
 *
 * From v4, `@sentry/cli` is the CLI itself, written for Node
 * (`dist/bin.cjs`): there is no native executable and no
 * `SentryCli.getPath()` to find one. v3 was spawned as its native binary
 * because its `bin/sentry-cli` was a Node wrapper that ran the binary as a
 * child: the wrapper turned a child killed by a signal into exit 0, and a
 * timeout's SIGKILL reached only the wrapper and orphaned the binary, which
 * went on rewriting dist. v4 has no such split: strace of 4.8.0 running
 * `sourcemaps inject` shows a single `execve` (its own) and the writes in
 * that process, so spawning the script under node puts a kill on the process
 * doing the writing, as before.
 */
export function sentryCliScript(resolveFrom: string = __dirname): string {
  const root = packageRootOf(resolveSentryCliModule(resolveFrom));
  const { bin } = JSON.parse(
    readFileSync(join(root, 'package.json'), 'utf8'),
  ) as { bin?: unknown };
  const script =
    typeof bin === 'string'
      ? bin
      : typeof bin === 'object' && bin !== null
        ? (bin as Record<string, unknown>)['sentry-cli']
        : undefined;
  if (typeof script !== 'string' || script === '') {
    throw new Error(
      `${join(root, 'package.json')} names no sentry-cli bin; the @sentry/cli package changed`,
    );
  }
  return join(root, script);
}

/** What to spawn for `sentry-cli <args>`: `file`, then `args`, then those. */
export type SentryCliCommand = { file: string; args: string[] };

/** `sentry-cli` as this node running its script (see `sentryCliScript`). */
export function sentryCliCommand(
  resolveFrom: string = __dirname,
): SentryCliCommand {
  return { file: process.execPath, args: [sentryCliScript(resolveFrom)] };
}

/**
 * Set on every `sentry-cli` run. v4 sends usage and error telemetry about
 * itself to Sentry's own project, and checks for a newer release, unless told
 * not to; a build step should do neither.
 */
export const SENTRY_CLI_QUIET_ENV = {
  SENTRY_CLI_NO_TELEMETRY: '1',
  SENTRY_CLI_NO_UPDATE_CHECK: '1',
} as const;

export function stripSourceMapFiles(distDir: string): string[] {
  const removed: string[] = [];
  walkAndStrip(distDir, removed);
  return removed;
}

/**
 * Puts `distDir` back exactly as `snapshotDir` holds it: everything in
 * `distDir` is removed, then the snapshot is copied in. Throws on any error,
 * which the caller must treat as fatal, because a half-restored dist must
 * not ship.
 */
function restoreDistFromSnapshot(snapshotDir: string, distDir: string): void {
  try {
    for (const entry of readdirSync(distDir)) {
      rmSync(join(distDir, entry), { recursive: true, force: true });
    }
    cpSync(snapshotDir, distDir, { recursive: true, preserveTimestamps: true });
  } catch (error) {
    throw new Error(
      `restoring ${distDir} from its pre-inject snapshot ${snapshotDir} failed: ` +
        describeError(error, []),
    );
  }
}

function walkAndStrip(dir: string, removed: string[]): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      walkAndStrip(path, removed);
      continue;
    }
    if (entry.name.endsWith('.map')) {
      unlinkSync(path);
      removed.push(path);
    }
  }
}

// Duck-typed, not `instanceof Error`: spawnSync's error comes from Node's own
// realm, which fails `instanceof` inside a vm context such as Jest's.
function toCliError(error: unknown): { code?: string; message: string } {
  if (typeof error !== 'object' || error === null) {
    return { message: String(error) };
  }
  const { code, message } = error as { code?: unknown; message?: unknown };
  const text = typeof message === 'string' ? message : 'unknown error';
  return typeof code === 'string' ? { code, message: text } : { message: text };
}

export function defaultRunSentryCli(
  args: string[],
  options: {
    timeoutMs: number;
    cwd?: string;
    env?: NodeJS.Dict<string | undefined>;
    /** Defaults to `sentryCliCommand()`; tests point it at a fake CLI. */
    command?: SentryCliCommand;
  },
): CliResult {
  // Inject prints a line per modified file; the default 1 MiB buffer would
  // kill the child with ENOBUFS on a large dist. SIGKILL on timeout, because
  // spawnSync waits for the child to exit and a CLI stuck in a network call
  // may not act on SIGTERM. `env` is the one the upload was planned with:
  // sentry-cli reads SENTRY_AUTH_TOKEN (and, from v4, SENTRY_ORG and
  // SENTRY_PROJECT) from its own environment, and a token read from the
  // BuildKit secret file is in that env, not in process.env.
  const env: NodeJS.Dict<string> = {};
  for (const [name, value] of Object.entries(options.env ?? process.env)) {
    if (value !== undefined) env[name] = value;
  }
  Object.assign(env, SENTRY_CLI_QUIET_ENV);
  const command = options.command ?? sentryCliCommand();
  const result = spawnSync(command.file, [...command.args, ...args], {
    encoding: 'utf8',
    cwd: options.cwd ?? process.cwd(),
    env,
    maxBuffer: 64 * 1024 * 1024,
    timeout: options.timeoutMs,
    killSignal: 'SIGKILL',
  });
  return {
    status: result.status,
    signal: result.signal,
    ...(result.error ? { error: toCliError(result.error) } : {}),
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
  };
}

/** Exit 0 alone is not success: a spawn error or a signal overrides it. */
export function cliSucceeded(result: CliResult): boolean {
  return result.status === 0 && !result.signal && !result.error;
}

// The value as stored and its trimmed form (a pasted secret often carries a
// trailing newline the CLI would not echo), longest first so the trimmed form
// never splits the full one. Whitespace-only values are not secrets.
function secretVariants(secret: string | undefined): string[] {
  if (!secret) return [];
  const variants = new Set([secret, secret.trim()]);
  return [...variants]
    .filter((variant) => variant.trim() !== '')
    .sort((a, b) => b.length - a.length);
}

function redact(text: string, secrets: string[]): string {
  return secrets.reduce(
    (out, secret) => out.split(secret).join('[redacted]'),
    text,
  );
}

// Redact the raw text first (a secret containing whitespace would no longer
// match once flattened), again after flattening, and only then truncate, so
// a cut can never leave half a secret behind.
function cleanLine(text: string, secrets: string[], limit = 2000): string {
  const flat = redact(
    redact(text, secrets).replace(/\s+/g, ' ').trim(),
    secrets,
  );
  return flat.length > limit ? `${flat.slice(0, limit)}…` : flat;
}

/** A thrown error on one line, led by its code unless the message is. */
function describeError(error: unknown, secrets: string[]): string {
  const { code, message } = toCliError(error);
  const text = cleanLine(message, secrets) || '(no message)';
  return code && !text.startsWith(code) ? `${code}: ${text}` : text;
}

/** One line: step, exit status, signal, spawn error, then CLI output. */
export function describeCliFailure(
  step: SentryCliStep,
  result: CliResult,
  secret?: string,
): string {
  const secrets = secretVariants(secret);
  const error = result.error
    ? `${result.error.code ?? 'error'}: ${cleanLine(result.error.message, secrets) || '(no message)'}`
    : 'none';
  const output =
    cleanLine(result.stderr, secrets) ||
    cleanLine(result.stdout, secrets) ||
    '(no output)';
  return (
    `sentry-cli sourcemaps ${step} failed ` +
    `(status=${String(result.status)} signal=${result.signal ?? 'none'} error=${error}): ` +
    output
  );
}

export type SourcemapUploadOptions = {
  env?: NodeJS.Dict<string | undefined>;
  distDir: string;
  cwd?: string;
  runCli?: SentryCliRunner;
  /** What the default runner spawns; tests point it at a fake CLI. */
  cliCommand?: SentryCliCommand;
  timeoutsMs?: Record<SentryCliStep, number>;
  log?: (message: string) => void;
};

function stderrLog(message: string): void {
  process.stderr.write(`${message}\n`);
}

export function runSentrySourcemapUpload(
  options: SourcemapUploadOptions,
): SourcemapUploadOutcome {
  const env = options.env ?? process.env;
  const log = options.log ?? stderrLog;
  const plan = planSentrySourcemapUpload({ env, distDir: options.distDir });
  if (plan.kind === 'skip') {
    log('SENTRY_AUTH_TOKEN unset; skipping frapp-api source-map inject/upload');
    stripSourceMapFiles(plan.distDir);
    return 'skipped';
  }

  const timeoutsMs = options.timeoutsMs ?? {
    inject: SENTRY_CLI_INJECT_TIMEOUT_MS,
    upload: SENTRY_CLI_UPLOAD_TIMEOUT_MS,
  };
  const runCli: SentryCliRunner =
    options.runCli ??
    ((args, { timeoutMs }) =>
      defaultRunSentryCli(args, {
        timeoutMs,
        cwd: options.cwd,
        env: { ...env, ...plan.cliEnv },
        command: options.cliCommand,
      }));
  const run = (step: SentryCliStep, args: string[]): CliResult => {
    try {
      return runCli(args, { timeoutMs: timeoutsMs[step] });
    } catch (error) {
      // e.g. `@sentry/cli` not installed: sentryCliCommand() throws.
      return { status: null, error: toCliError(error), stdout: '', stderr: '' };
    }
  };
  const secrets = secretVariants(env.SENTRY_AUTH_TOKEN);
  // Best effort (see the module comment): report, clean up dist, succeed. A
  // failed upload after a good inject leaves debug IDs in the shipped JS with
  // no maps behind them, which symbolicates no worse than no inject at all.
  //
  // The WARNING states only the failure and goes out first, so a restore or
  // strip that then throws still leaves the cause in the build log. What was
  // done to dist is logged only after it is done.
  // The WARNING claims only what is known when it is written: the step
  // failed, so the upload is not confirmed (a step stopped mid-upload may
  // have sent part of it). Whether the build continues, and the cache advice
  // that only a continuing build needs, go on the cleanup line after it.
  const warn = (what: string) =>
    log(
      `WARNING: ${what}; frapp-api source-map upload not confirmed ` +
        `(best effort, #2431)`,
    );
  const stripAndContinue = (done: string[] = []): 'failed' => {
    stripSourceMapFiles(plan.distDir);
    log(
      `${[...done, 'stripped *.map'].join(', ')}; build continues ` +
        `(clear the Docker build cache to retry the upload)`,
    );
    return 'failed';
  };
  const giveUp = (what: string) => {
    warn(what);
    return stripAndContinue();
  };

  // Inject under a snapshot of dist (see INJECT_SNAPSHOT_PREFIX).
  let snapshotDir: string | undefined;
  try {
    try {
      snapshotDir = mkdtempSync(
        join(dirname(resolve(plan.distDir)), INJECT_SNAPSHOT_PREFIX),
      );
      cpSync(plan.distDir, snapshotDir, {
        recursive: true,
        preserveTimestamps: true,
      });
    } catch (error) {
      // Nothing has touched dist yet, so skipping inject keeps it pristine.
      return giveUp(
        `could not snapshot ${plan.distDir} before sentry-cli sourcemaps inject, ` +
          `so inject did not run (${describeError(error, secrets)})`,
      );
    }
    const injected = run('inject', plan.injectArgs);
    // Restore on ANY failure, never only on some of its shapes: a step
    // stopped at its time bound (ETIMEDOUT) or for overflowing its output
    // buffer (ENOBUFS) carries both `error` and `signal`, and was killed
    // wherever it was, possibly mid-write.
    if (!cliSucceeded(injected)) {
      warn(describeCliFailure('inject', injected, env.SENTRY_AUTH_TOKEN));
      restoreDistFromSnapshot(snapshotDir, plan.distDir);
      return stripAndContinue([
        `restored ${plan.distDir} from its pre-inject snapshot`,
      ]);
    }
  } finally {
    if (snapshotDir) discardSnapshot(snapshotDir, log);
  }

  const uploaded = run('upload', plan.uploadArgs);
  if (!cliSucceeded(uploaded)) {
    return giveUp(
      describeCliFailure('upload', uploaded, env.SENTRY_AUTH_TOKEN),
    );
  }
  stripSourceMapFiles(plan.distDir);
  log(
    `uploaded API source maps to ${plan.org}/${plan.project}` +
      (plan.release ? ` release ${plan.release}` : ' (no DEPLOYED_GIT_COMMIT)'),
  );
  return 'uploaded';
}

// Not fatal: the snapshot sits beside dist, and from apps/api/ the runner
// stage copies only dist/ and package.json, so a leftover cannot ship. Logged
// as NOTE, not WARNING: `WARNING:` lines mean a sentry-cli step failed, and a
// leftover snapshot is not that.
function discardSnapshot(
  snapshotDir: string,
  log: (message: string) => void,
): void {
  try {
    rmSync(snapshotDir, { recursive: true, force: true });
  } catch (error) {
    log(
      `NOTE: could not remove the pre-inject snapshot ${snapshotDir} ` +
        `(${describeError(error, [])}); it is outside dist, so it does not ship`,
    );
  }
}

/**
 * The Docker step's entry. Returns the exit code: 0 for every outcome,
 * including `'failed'`, and 1 only for an error that would ship a wrong
 * image (stripping `*.map`, or restoring dist after a failed inject), which
 * must fail the build.
 */
export function main(
  options: Omit<SourcemapUploadOptions, 'distDir'> & { distDir?: string } = {},
): number {
  const log = options.log ?? stderrLog;
  try {
    runSentrySourcemapUpload({
      ...options,
      distDir: options.distDir ?? join(__dirname, '../..'),
      log,
    });
    return 0;
  } catch (error) {
    const env = options.env ?? process.env;
    log(
      `ERROR: ${cleanLine(toCliError(error).message, secretVariants(env.SENTRY_AUTH_TOKEN))}; ` +
        `frapp-api source-map step failed where it must not ` +
        `(stripping *.map, or restoring dist after a failed inject), failing the build`,
    );
    return 1;
  }
}

function isDirectCli(): boolean {
  const entry = process.argv[1];
  return (
    typeof entry === 'string' &&
    /upload-sentry-sourcemaps\.[cm]?js$/.test(entry)
  );
}

if (isDirectCli()) {
  process.exitCode = main({ env: withMountedSentryToken(process.env) });
}
