# What `/diff-review` looks for

What a [`/diff-review`](SKILL.md) reports, in three groups and in this order (Paul, 2026-12-16,
#8126):

1. [**Criteria**](#1-criteria-not-met-or-not-shown-to-be-met): what the issue asked for that the
   diff doesn't do, or doesn't show it does.
2. [**Correctness**](#2-correctness-bugs-with-a-concrete-failure-scenario): bugs with a concrete
   failure scenario.
3. [**One home**](#3-logic-that-already-has-a-home): logic that already has a home, or is written
   twice for web and phone.

**Skip style, naming, wording and taste. A finding with no failure, no unmet criterion and no second
home is not a finding.** A reviewer asked to find problems will always find something, and fixing
every finding adds layers and tests for cases that can't happen; the bugs that hurt were missing or
broken behaviour against what the issue asked.

**The one wording finding: copy that breaks the rulebook's
["Don't explain"](../ui-development/rulebook.md#the-five-that-matter-most) line,** outside the
exceptions that line names. An inline round files it under
`criteria`. Untrue copy is still a finding, and its fix is
fewer words, never an added condition: checking copy against the code is what kept making it longer.

In a workflow round each `diff-finder` reads the angles it holds, by their bold names below; an
inline review checks every angle that applies itself.

**Blast radius, not diff radius.** A rule every reviewer applies, not an angle. "Pre-existing" is no
reason to drop a candidate. Judge it against [`spec/engineering.md`](../../../spec/engineering.md#changing-existing-code)
§ Changing existing code, which draws the fence.

## The brief

The review starts from the issue the branch closes (`Fixes #N`), and from its console plan when
there is one. The launcher lists the issue's "Done when" or acceptance lines word for word and
passes them as `acceptance`, with `howItRan`: the "How it ran" text the session will put in its pull
request (the web walk, the emulator run, or "not run on a phone"). With no issue, the criteria are
what the commit messages say the change does.

## 1. Criteria not met, or not shown to be met

A finding here names the criterion, says whether it is unmet or only claimed, and says what in the
diff shows it. These run as one finder in its own worktree, every workflow round.

- **Acceptance criteria.** Each line of the brief: met, unmet, or claimed without proof. A criterion
  the diff claims to meet but doesn't is a finding; so is one left silently unmet.
- **How it ran.** A diff that touches a screen (`ui: true`) whose `howItRan` is missing, or says
  nothing was run, is "not shown to be met" for every criterion a member would see.
- **Test adequacy.** Whether the tests that changed, or should have, would fail if the new behavior
  broke. Prove it where you can: mutate the source in your worktree, run the narrowest test, and
  revert. A test that still passes with the guard removed means "not shown". A worktree has no
  `node_modules` or `.env.local` of its own: resolution walks up to the main checkout's, whose
  workspace links point at the main checkout's packages. So a mutation proves something only when
  the test reaches the mutated file by a relative import inside one workspace. Where it can't be
  proven, say what stopped you rather than reporting "doesn't bite".
- **Verification honesty.** A comment, doc line, `howItRan` or commit message claiming a check ran
  that the diff shows could not have (an E2E pass when the stack can't start).

## UI and UX

The member-facing case of group 1: does a member get what the issue asked, in every state? Its
findings report as criteria. One finder holds this angle, and only when the diff touches a screen
(`ui: true` from `scripts/diff-review-scope.mjs`); an inline review checks it itself when the delta
does. It exists because the code angles find a niche logic path and miss what a member hits on the
first tap (Paul, 2026-12-14): a button that changes sides while you type, a menu that drops the
keyboard and floats over the gap, a label cut to one letter, Back leaving the screen you came from.

Judge against the heuristics in [`ui-development`](../ui-development/SKILL.md), the one list of
what good UI means here, plus the rulings in its rulebook. This angle adds no list of its own, only
how to apply that one to a diff. They are heuristics, not a checklist: a problem of the same kind
counts on a screen no ruling names. Read each screen the diff touches as a member, an officer and
an exec would use it, on the phone and on the web:

- **Intent.** Say why most people open the screen, in each state it has (upcoming, live, over;
  draft, posted; theirs, someone else's). Its main action should be that reason, or absent. A rare
  fix as the main action, or a main button on a screen people open to read, is a finding.
- **Walk the states, not the still frame.** At rest, focused, typing, long text and long names,
  sending, error, empty, many items (a chapter of 50 with 100 roles), keyboard up and down, a menu
  or picker open and closed, the largest text size, a narrow web window. A control that moves,
  swaps places, vanishes, loses its label, gets clipped, or takes or drops focus between two states
  is a finding. So is a list that can't scroll to its end.
- **Follow the tap.** Each tappable thing opens only what was tapped, near it, with focus where the
  person meant. Back, swipe, Escape and Cancel return to where they came from, and typed work is
  never lost without asking (a tap outside, a drag down, a Done that doesn't save). A screen swapped
  in place of another instead of pushed is suspect for Back.
- **Same control.** Controls doing the same kind of job on one screen that work differently, so a
  member trips on the second one; a menu item whose effect shows nowhere.
- **Phone and web.** The paired screen
  ([`ui-development` § Paired screens](../ui-development/SKILL.md#paired-screens-web-and-phone))
  does the same thing with the same parts, including its guards (a hold, a permission). Where it
  does it with its own copy of the logic, that is group 3's question.
- **The old app is evidence.** A feature the old screen has that the new one lacks, a new feature
  built only into the frozen old UI ([`spec/ui/cutover.md`](../../../spec/ui/cutover.md)), or an old pattern
  copied into the new tree.

A shared component's other callers are in the blast radius: a defect in a shared sheet, dialog or
row is reported once, naming the screens it reaches. Code reading predicts rendering; where the
outcome depends on layout or a device you can't run, say so, and the verifier rates it
`PLAUSIBLE` rather than dropping it. The failure scenario names who, the device, the state and the
tap, then what they see: "member on the phone, keyboard up, taps + → the keyboard drops and the
menu floats over an empty gap". A look someone would merely prefer, with nothing a person would trip
on, is style: skip it.

## 2. Correctness bugs with a concrete failure scenario

A finding here states specific inputs or state that lead to a wrong result, a broken reference, a
failed check, or a lost behavior.

- **Hunk scan.** Every changed hunk, plus the unchanged lines of each touched function, since most
  bugs are interactions between new and existing lines. A secret value written into any file is a
  finding here too.
- **Removed behavior.** For each deleted or replaced line, what it did and who depended on it:
  guards, error branches, cleanup, fallbacks.
- **Caller/callee tracing.** For each changed signature, return shape, or thrown error, grep every
  caller; the diff doesn't show all uses.
- **Language pitfalls.** Missing `await` (a floating promise swallows its rejection),
  `null`/`undefined` confusion, off-by-one, `catch` blocks that discard the error, unquoted shell
  variables or a missing `set -u`, and an N+1 or repeated full scan that fails or times out at a
  real chapter's size.
- **Docs references**, read against
  [`DOCUMENTATION_CONVENTIONS.md`](../../../docs/internal/DOCUMENTATION_CONVENTIONS.md). A
  dangling reference is a concrete failure: the next reader follows it to nothing, or to a stale
  copy. No check requires a doc edit, so never flag a PR for lacking one, and where a fact is placed
  or how a doc reads is not a finding. Grep the whole tree, not only `docs/` and `spec/`: source
  comments and tests key on doc headings too.
  - **Section references.** For each heading the diff renames or removes (including a
    `* ## Heading` in a block comment), search for the old text as a bare heading, as `§ Heading`
    and `§ "Heading"`, and as a `#slug` anchor. `.github/workflows/links.yml` validates markdown
    `#anchor` links in the trees it walks; nothing validates a prose `§` reference.
  - **Deletion sweep.** For each deleted file, exported symbol, npm script, workflow job id, or
    command, find prose that still names it. A live instruction is a finding; a deliberately
    historical mention (a removals table, a dated amendment) is not. When unsure, treat it as live.
    A citation inside a shipped migration is neither: it keeps the path it shipped with
    ([`DOCUMENTATION_CONVENTIONS.md` § When a doc turns out to be wrong](../../../docs/internal/DOCUMENTATION_CONVENTIONS.md#when-a-doc-turns-out-to-be-wrong)),
    so a stale path there is not a finding.
  - **Roster drift.** For each array, job id, workspace list, table, or version constant the diff
    changes, search for docs that restate it by hand; the breakage sits in a doc nobody on the PR
    opened. Known restatements (not exhaustive; treat an unlisted source the same way):

    | Source of truth | Docs that restate it |
    | --- | --- |
    | `scripts/ci/lib/required-checks.mjs` (`CI_CHECKS` / `DOCS_CHECKS` / `DRIFT_CHECKS`) | `frapp-internal/releases/required-checks.mdx`, `spec/environments/README.md`, `quality-gates.md`, `docs/README.md`, `docs/hooks/README.md` |
    | `CHAT_MESSAGE_KINDS`, declared in three files (`@repo/validation`, `chat.entity.ts`, `@repo/chat-core`) | `spec/behavior/chat/README.md`, `spec/architecture/README.md` |
    | `push-rules.ts:defaultLevelFor` | `spec/behavior/notifications.md`, `spec/architecture/README.md` |
    | `packages/validation/src/upload-allowlists.ts` (`MAX_UPLOAD_BYTES`, kinds); per-bucket caps differ, and `config.toml` is a different number | `frapp-internal/security/file-uploads.mdx` (the owner), `spec/architecture/README.md` § 7 |
    | `buildChapterConfigFromArchetype` (which seeds are `structuredClone`d) | `spec/engineering.md`, `spec/architecture/README.md` |
    | `DEFAULT_SYSTEM_ROLES` / `DEFAULT_CHANNELS` / `SystemPermissions` | `spec/behavior/rbac.md`, `spec/behavior/chat/README.md`, `spec/behavior/alumni.md`, `spec/product/modules.md`, `spec/product/personas.md`, `frapp-internal/security/access-model.mdx` |
    | `scripts/check-env-slugs.mjs:INFISICAL_ENV_SLUGS` | `ENV_REFERENCE.md` (the owner), and the slug warnings in `SECRETS_MANAGEMENT.md`, `LOCAL_DEV.md`, `agent-infra.md`, `.claude/skills/infrastructure-research/SKILL.md` |
    | Storage bucket declarations in `supabase/migrations/` | `spec/architecture/README.md` § 7, `frapp-internal/security/access-model.mdx` |
    | `apps/web/tests/visual/routes.ts` | `apps/web/tests/visual/README.md` |
    | The React pin in every `package.json`, root `overrides` included (`git ls-files '*package.json' \| xargs grep -ln '"react": "19'`) | Held by `npm run check:react-pin`, not by a doc; `frapp-internal/phone/gotchas.mdx` describes it |
    | `QueryClient` defaults in `apps/web/lib/providers/query-provider.tsx` and `apps/mobile/lib/query-client.ts`; they differ, and an unset option resolves per platform | `spec/ui/resilience/api-retry.md`, `spec/ui/web-dashboard/README.md` |
    | The `delete from` block of the `anonymize_user` RPC (the latest migration re-creating it wins) | `spec/behavior/data-retention.md` |
    | `throttle-profiles.decorator.ts` and every handler applying a profile (applied per route, never inherited) | `spec/behavior/README.md` § Per-route rate limits, `docs/guides/api-architecture.md` |
    | Appearance config: `apps/web/app/providers.tsx` (whether a theme provider exists) and `userInterfaceStyle` in `apps/mobile/app.json` | `spec/architecture/README.md` §§ 3.2 and 3.3, `spec/ui/web-dashboard/README.md`, `spec/ui/mobile/README.md` |

    A hand-maintained count is the riskiest form: prefer deleting it and linking over syncing it.

  This angle sees only the drift the diff makes visible. It can't catch two files drifting apart
  when neither is in the diff, and CI doesn't close that gap either (what CI still scans is in
  [`docs-ci.md`](../../../docs/ci-cd/docs-ci.md)). Never report a clean review as evidence
  that the corpus is clean.

### Sensitive invariants

Correctness findings, held by their own finder unless the diff is only screens, prose and tests
(`sensitive: true` from `scripts/diff-review-scope.mjs` for anything else: the API, the database,
the console's server, CI, actions, hooks, scripts, config); an inline review checks them when the
delta does. They encode
invariants the codebase can't enforce for itself.

- **Tenant isolation.** RLS is on for every base table with no permissive policies (the chat hot
  path's narrow client-read policies are the audited exception; see
  `frapp-internal/security/access-model.mdx`), but the API holds the `service_role` key, which
  bypasses RLS. Isolation for API queries is therefore application-layer only. Flag a new query
  without `.eq('chapter_id', chapterId)`, and a role or permission lookup not re-scoped by
  `chapter_id` (a cross-chapter `role_id` leaks permissions). Reference pattern:
  `apps/api/src/application/services/search.service.ts`, which filters through `canAccessChannel`
  and re-scopes roles by chapter, over the chapter-filtered queries in
  `apps/api/src/infrastructure/supabase/repositories/supabase-search.repository.ts`.
- **Permission enforcement.** New controller routes need `@RequirePermissions` or
  `@RequireAnyOfPermissions`. Anything invoked on a member's behalf enforces that caller's
  permissions, not the service's ambient authority.
- **Migration safety.** Migrations pass `npm run check:migration-safety` and replay under PGlite
  (`npm run check:pglite-migrations`); `create extension` is the known PGlite breaker. Flag
  destructive DDL with no stated backfill or rollback.
- **Secrets and tracker.** No secret values in source, logs, error messages, or committed files.
  Local Supabase demo keys are not secrets; real Stripe or Infisical values are. Nothing writes to a
  retired tracker: issues live on GitHub
  ([`routines.md`](../../../docs/ci-cd/routines.md#shared-ownership-boundary-all-routines)).

## 3. Logic that already has a home

A finding here names both homes: the new code and the existing one it repeats, or the web and phone
copies.

- **One home.** An existing helper, hook or shared package the new code duplicates instead of
  calling. Logic written twice, once for web and once for phone, where `@repo/hooks` or another
  shared package is its one home. A second picker, form, editor or menu for a job something already
  does.
