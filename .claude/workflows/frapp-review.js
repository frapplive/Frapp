export const meta = {
  name: 'frapp-review',
  description:
    "/diff-review's workflow round: diff-finders for criteria, correctness and one home, then one claim-verifier per flagged line and a second lens only on REFUTED",
  whenToUse:
    "Only from the diff-review skill, when scripts/diff-review-scope.mjs says review: 'workflow'; pass its output as args. Not a standalone review.",
  phases: [
    { title: 'Find', detail: 'bundled diff-finders, in parallel' },
    { title: 'Verify', detail: 'one claim-verifier per flagged line; a second lens only for what it refutes' },
  ],
}

// This file owns the workflow round's mechanics: which angles share a finder, candidate caps,
// grouping, and the verify rule. .claude/skills/diff-review/SKILL.md owns when it runs and what
// happens to its results; angles.md beside it owns what each angle means.
// Why this shape: finders share angles because each agent pays to load its own context. The second
// lens runs only on REFUTED, because a lone verifier drops real findings and a second vote can't
// change any other outcome.
//
// args: the JSON line `node scripts/diff-review-scope.mjs` prints
//         { mode: 'full' | 'delta', base, head, branchBase, root, changedLines, dirty, ui, sensitive }
//       or, for an explicit target, { mode: 'full', base, head, ui, sensitive }
//       where ui: true (the diff touches a screen) adds the UI and UX finder, and sensitive: false
//         (it touches no API, database, console server, CI or secrets path) leaves out the
//         invariants finder; any other value of sensitive keeps it, since unknown is not "no"
//       plus acceptance: the issue's "Done when" lines, word for word, when there is an issue
//       plus howItRan: the "How it ran" text the session will put in its pull request
//       plus model (optional): a model for every finder and verifier, such as 'opus'. Absent, each
//         agent runs on the session's model, as before.

const A = args || {}
const SHA = /^[0-9a-f]{7,40}$/
if (A.mode !== 'full' && A.mode !== 'delta') {
  throw new Error(`frapp-review: scope mode is "${A.mode}"; only full and delta get a review`)
}
const FULL = A.mode === 'full'
for (const key of FULL ? ['base', 'head'] : ['base', 'head', 'branchBase']) {
  if (!SHA.test(String(A[key] || ''))) throw new Error(`frapp-review needs ${key} as a SHA: pass the output of scripts/diff-review-scope.mjs`)
}
// Only a measured line count can shrink a full review; a missing count means "not known". Zero is
// measured: a branch that touches only generated files.
const SMALL = !FULL || (typeof A.changedLines === 'number' && A.changedLines < 150)

// Every finding lands in one of three groups, reported in this order (angles.md; Paul,
// 2026-12-16, #8126): what the issue asked that the diff doesn't do or show, bugs with a failure
// scenario, and logic that already has a home. Style is no group, so it is no finding.
const GROUPS = ['criteria', 'correctness', 'one-home']
const CRITERIA = ['Acceptance criteria', 'How it ran', 'Test adequacy', 'Verification honesty']
const CHANGES = ['Hunk scan', 'Language pitfalls', 'Docs references']
const DEPENDENTS = ['Removed behavior', 'Caller/callee tracing']
const INVARIANTS = ['Tenant isolation', 'Permission enforcement', 'Migration safety', 'Secrets and tracker']
const ONE_HOME = ['One home']
const GROUP_OF = new Map([
  ...CRITERIA.map((a) => [a, 'criteria']),
  ['UI and UX', 'criteria'],
  ...[...CHANGES, ...DEPENDENTS, ...INVARIANTS].map((a) => [a, 'correctness']),
  ...ONE_HOME.map((a) => [a, 'one-home']),
].map(([a, g]) => [angleKey(a), g]))
// The schema pins `angle` to the bundle's names; this also forgives a stray case or full stop.
function angleKey(a) {
  return String(a || '').toLowerCase().replace(/[^a-z/]+/g, ' ').trim()
}
// An angle the map doesn't know falls to its bundle's one group, or, in a mixed bundle, to
// correctness: a mis-tagged finding is still verified and reported, never dropped.
function groupOf(angle, b) {
  const g = GROUP_OF.get(angleKey(angle))
  if (g) return g
  const own = new Set(b.angles.map((a) => GROUP_OF.get(angleKey(a))))
  return own.size === 1 ? [...own][0] : 'correctness'
}

const BUNDLES = SMALL
  ? [{ key: 'correctness', angles: [...CHANGES, ...DEPENDENTS, ...ONE_HOME], cap: 6 }]
  : [
      { key: 'correctness-changes', angles: CHANGES, cap: 6 },
      { key: 'correctness-dependents', angles: [...DEPENDENTS, ...ONE_HOME], cap: 6 },
    ]
// Every workflow round checks the diff against its brief, and whether its tests would notice.
BUNDLES.push({ key: 'criteria', angles: CRITERIA, cap: 6, worktree: true })
// The invariants only break where the API, the database, auth or secrets are touched.
if (A.sensitive !== false) BUNDLES.push({ key: 'invariants', angles: INVARIANTS, cap: 6 })
// A diff that touches a screen also gets a finder who uses it as a member would, since the code
// angles above miss what a person hits on the first tap (Paul, 2026-12-14). Its findings are criteria.
if (A.ui === true) BUNDLES.push({ key: 'ui', angles: ['UI and UX'], cap: 6 })

const DIRTY = A.dirty ? ', plus the uncommitted changes in `git diff HEAD`' : ''
const SCOPE = FULL
  ? `the diff \`git diff ${A.base} ${A.head}\`${DIRTY}`
  : `the changes since the last review, \`git diff ${A.base} ${A.head}\`${DIRTY} (${A.base} may be a tree, the reviewed commit with main merged in: use it only with \`git diff\`). ` +
    `For context only, the whole branch is \`git diff ${A.branchBase} ${A.head}\`. Report defects in those changes, or ones they create with the rest of the branch`
const CODE_AT = A.dirty ? `the working tree (commit ${A.head} plus its uncommitted changes)` : `commit ${A.head}`
const PINNED = 'The SHAs are pinned: use them as given and never re-resolve `origin/main`, which a background fetch can move mid-review.'
const EXPLAINS = 'One wording finding counts: copy that breaks the "Don\'t explain" line of .claude/skills/ui-development/rulebook.md, outside the exceptions that line names. The fix for untrue copy is fewer words, never an added condition.'
const NO_STYLE = 'Skip style, naming, wording and taste: a finding with no failure, no unmet criterion and no second home is not a finding. ' + EXPLAINS

// Every agent() call sets effort. Without it an agent inherits the session's effort, which can be
// xhigh (.claude/skills/multi-agent/SKILL.md § Effort).
const EFFORT = { finder: 'high', verifier: 'medium', escalation: 'high' }
// args.model pins the model of every agent() call; without it nothing is passed and agents inherit.
const MODEL = typeof A.model === 'string' && A.model ? A.model : null

const candidatesSchema = (cap, angles) => ({
  type: 'object',
  properties: {
    candidates: {
      type: 'array',
      maxItems: cap,
      items: {
        type: 'object',
        properties: {
          file: { type: 'string' },
          line: { type: 'integer' },
          angle: { type: 'string', enum: angles },
          summary: { type: 'string' },
          failure_scenario: { type: 'string' },
        },
        required: ['file', 'line', 'angle', 'summary', 'failure_scenario'],
      },
    },
    problem: { type: 'string', description: 'Set when you could not review some or all of your angles; say what stopped you. Still return the candidates you found.' },
  },
  required: ['candidates'],
})

const VERDICTS = {
  type: 'object',
  properties: {
    verdicts: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          finding: { type: 'integer', description: 'The number the finding has in the prompt' },
          verdict: { type: 'string', enum: ['CONFIRMED', 'PLAUSIBLE', 'REFUTED'] },
          evidence: { type: 'string' },
          confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
        },
        required: ['finding', 'verdict', 'evidence', 'confidence'],
      },
    },
  },
  required: ['verdicts'],
}

function finderPrompt(b) {
  // A workflow worktree starts at origin/<default-branch>, not at the reviewed commit, so the
  // finder moves it there itself; worktrees share the object store, so the commit is present.
  const tree = b.worktree
    ? `You run in your own git worktree, which starts at origin/main, not at the reviewed commit. First note \`git rev-parse HEAD\`, then run ` +
      `\`git checkout -q --detach ${A.head}\` and confirm HEAD is ${A.head}; if you can't, set \`problem\` and return no candidates. ` +
      'You may mutate source there to prove whether a test bites. Before you return, revert every mutation and check out the HEAD you noted, so the harness can remove the worktree. ' +
      `Report paths relative to the repo root.${
        A.dirty
          ? ` Your worktree has only committed code. Read the uncommitted changes with \`git -C ${A.root || '<the main checkout>'} diff HEAD\`, and check their claims and criteria too.`
          : ''
      }`
    : 'You share the working tree with other agents: never edit, stash, check out, or reset anything.'
  const criteria = b.worktree
    ? (A.acceptance
        ? `\n\nThe brief's acceptance criteria, word for word:\n${A.acceptance}`
        : `\n\nNo acceptance criteria were passed: check the diff against what its commit messages (\`git log ${A.branchBase || A.base}..${A.head}\`) say it does.`) +
      (A.howItRan
        ? `\n\nHow it ran, as the session will put it in its pull request:\n${A.howItRan}`
        : `\n\nNo "How it ran" text was passed.${A.ui === true ? ' This diff touches a screen.' : ''}`)
    : ''
  return (
    `Review ${SCOPE}. ${PINNED}\n\n` +
    `Your angles: ${b.angles.join('; ')}. Their definitions are in .claude/skills/diff-review/angles.md; read the ones you hold before you start. ` +
    `Cover every angle you hold, and tag each candidate with the angle that found it. Other finders hold the remaining angles. ${NO_STYLE}\n\n` +
    `Return at most ${b.cap} candidates, most severe first. ${tree}${criteria}`
  )
}

// agent() returns null for a skipped or dead agent, but can also throw (an unknown agent type, a
// denied tool pool). Either way the check didn't run, and the caller must be able to see that.
async function safeAgent(prompt, opts) {
  try {
    return await agent(prompt, MODEL ? { ...opts, model: MODEL } : opts)
  } catch (err) {
    log(`${opts.label} threw: ${err && err.message ? err.message : err}`)
    return null
  }
}

const ROOT = A.root ? String(A.root).replace(/\/+$/, '') + '/' : null
function norm(file) {
  let f = String(file).replace(/^.*\/\.claude\/worktrees\/[^/]+\//, '')
  if (ROOT && f.startsWith(ROOT)) f = f.slice(ROOT.length)
  return f.replace(/^\.\//, '')
}

const kept = []
const refuted = []
const unverified = []
const finderFailures = []
const cappedFinders = []
let received = 0
let verifiers = 0
let escalations = 0

log(`${A.mode} review: ${BUNDLES.length} finders${SMALL ? ' (small)' : ''}`)
phase('Find')
const found = await parallel(
  BUNDLES.map((b) => () => {
    const opts = { agentType: 'diff-finder', effort: EFFORT.finder, schema: candidatesSchema(b.cap, b.angles), phase: 'Find', label: `find:${b.key}` }
    if (b.worktree) opts.isolation = 'worktree'
    return safeAgent(finderPrompt(b), opts)
  }),
)

// A barrier on purpose: candidates at the same file:line, from any finder, go to one verifier
// together, so nothing is verified twice and two defects at one line each get their own verdict.
const lines = new Map()
BUNDLES.forEach((b, i) => {
  const res = found[i]
  const source = `find:${b.key}`
  if (!res || res.problem) {
    finderFailures.push({ source, angles: b.angles, problem: res ? res.problem : 'returned nothing' })
    log(`${source} ${res ? `could not review all of it: ${res.problem}` : 'returned nothing'}. Cover its angles (${b.angles.join('; ')}) inline before reporting`)
    if (!res) return
  }
  received += res.candidates.length
  if (res.candidates.length >= b.cap) {
    cappedFinders.push(source)
    log(`${source} hit its cap of ${b.cap}; it may have had more`)
  }
  for (const c of res.candidates) {
    const f = { ...c, file: norm(c.file), source, group: groupOf(c.angle, b) }
    const key = `${f.file}:${f.line}`
    lines.set(key, [...(lines.get(key) || []), f])
  }
})

async function judge(findings, lens, effort, label) {
  verifiers++
  const list = findings
    .map((f, i) => `${i + 1}. ${f.file}:${f.line} (${f.angle}): ${f.summary}\n   Failure scenario: ${f.failure_scenario}`)
    .join('\n')
  const ask =
    lens === 'reproduce'
      ? `Lens: reproduce. Trace each stated failure scenario through ${CODE_AT} and decide whether it actually happens.`
      : `Lens: material. Looking at ${CODE_AT}, decide whether each finding points at a real defect a reviewer should act on, even if its stated scenario is inexact. ` +
        'Return REFUTED only when nothing there needs changing.'
  // A screen's outcome can hang on layout no one can run here; unproven is not disproven.
  const crit = findings.some((f) => f.group === 'criteria')
    ? ' For a criteria finding, the defect is a criterion unmet or not shown to be met: refute it only when the diff both meets it and shows it.'
    : ''
  const ui = findings.some((f) => f.angle === 'UI and UX')
    ? ' For a UI and UX finding whose outcome depends on how the screen renders on a device, and the code neither proves nor rules it out, return PLAUSIBLE, not REFUTED.'
    : ''
  // Copy that explains is true and breaks nothing, so the lenses above would refute it.
  const copy = ` ${EXPLAINS} Judge such a finding against that line, not by whether anything fails.`
  const res = await safeAgent(
    `Try to disprove ${findings.length > 1 ? 'each of these review findings. They share a line, but judge each on its own' : 'this review finding'}; ` +
      `return one verdict per finding, numbered as below.\n\n${list}\n\nThey come from a review of ${SCOPE}. ${PINNED}\n\n${ask}${crit}${ui}${copy}`,
    { agentType: 'claim-verifier', effort, schema: VERDICTS, phase: 'Verify', label },
  )
  return findings.map((_, i) => (res ? res.verdicts.find((v) => v.finding === i + 1) : null) || null)
}

async function verifyLine(key, findings) {
  const label = key.split('/').pop()
  const first = await judge(findings, 'reproduce', EFFORT.verifier, `verify:${label}`)
  const escalate = []
  findings.forEach((f, i) => {
    const v = first[i]
    if (!v) unverified.push({ ...f, missing: 'first verdict' })
    else if (v.verdict !== 'REFUTED') kept.push({ ...f, verdict: v.verdict, evidence: v.evidence, confidence: v.confidence, escalated: false })
    else escalate.push(f)
  })
  if (!escalate.length) return
  // The second lens never sees the first verdict; a finding is dropped only when both refute it.
  escalations += escalate.length
  const second = await judge(escalate, 'material', EFFORT.escalation, `verify2:${label}`)
  escalate.forEach((f, i) => {
    const v = second[i]
    if (!v) unverified.push({ ...f, missing: 'second verdict after REFUTED' })
    else if (v.verdict !== 'REFUTED') kept.push({ ...f, verdict: v.verdict, evidence: v.evidence, confidence: v.confidence, escalated: true })
    else refuted.push({ file: f.file, line: f.line, summary: f.summary })
  })
}

phase('Verify')
await parallel([...lines].map(([key, findings]) => () => verifyLine(key, findings)))

// Group first, then CONFIRMED above PLAUSIBLE, so the report reads criteria, correctness, one home.
const rank = (f) => GROUPS.indexOf(f.group) * 2 + (f.verdict === 'CONFIRMED' ? 0 : 1)
kept.sort((x, y) => rank(x) - rank(y))
const groups = Object.fromEntries(GROUPS.map((g) => [g, kept.filter((f) => f.group === g).length]))

const counts = { finders: BUNDLES.length, candidates: received, lines: lines.size, verifiers, escalations, agents: BUNDLES.length + verifiers }
log(
  `${counts.agents} agents: ${counts.finders} finders, ${verifiers} verifiers (${escalations} findings escalated); ` +
    `${kept.length} kept (${GROUPS.map((g) => `${g} ${groups[g]}`).join(', ')}), ${refuted.length} refuted, ${unverified.length} unverified`,
)

return { mode: A.mode, base: A.base, head: A.head, counts, groups, kept, refuted, unverified, finderFailures, cappedFinders }
