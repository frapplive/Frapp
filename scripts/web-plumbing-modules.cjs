/**
 * The modules of web's `lib/` the new Frapp may import: the plumbing a root
 * must go through to stand up at all (`spec/ui/cutover.md` § The fence).
 *
 * Web's `lib/` is fenced whole. The new tree mounts its own root since
 * #6447 (until then the current app's root wrapped it and handed these over
 * in context, which no import rule could see), and one sign-in and one
 * stored chapter serve both apps while a tester moves between them, so the
 * session, the API client and the chapter store are one implementation, not
 * a copy per tree.
 *
 * Named one by one, as the phone's look modules are, with no directory and
 * no pattern: a module crosses only by being added here on purpose, with
 * what it is. Each is a path under `apps/web/lib/`, without its extension.
 * An open module that leads to anything still fenced (a legacy component,
 * the legacy theme, a `lib/` module not on this list) is caught by the
 * chain rule, `new-ui-no-legacy-reachable`; `dependency-cruiser.rules.test.mjs`
 * proves both halves for every line.
 */
const WEB_PLUMBING_MODULES = [
  // The root's providers, in the order it mounts them.
  "providers/query-provider",
  "providers/frapp-client-provider",
  "providers/observability-identity-provider",
  "providers/analytics-provider",
  "providers/network-provider",
  // The session: its browser client, its token, who is signed in, signing
  // out, and what happens when the API stops accepting it.
  "supabase/client",
  "auth/session",
  "auth/request-token",
  "auth/use-auth-user-id",
  "auth/rejected-session",
  "auth/base64url",
  // The chapter the app is showing: the store both apps keep it in, the
  // sign-in's claim that seeds it, and choosing another.
  "stores/chapter-store",
  "auth/active-chapter-claim",
  "auth/use-claim-chapter-sync",
  "auth/select-chapter",
  // An officer looking at the app as one of its roles: writes are refused
  // by the API client while it runs.
  "stores/role-preview-store",
  // What the session provider drops when the account or the chapter
  // changes, so one account's rows never show under another.
  "chat/first-chunk-wipe",
  "theme/accent-cache",
  "shell-cache/shell-cache",
  "shell-cache/shell-cache-clear",
  "shell-cache/shell-cache-sync",
  // Error and usage reporting.
  "sentry/options",
  "sentry/trace-targets",
  "sentry/query-errors",
  "sentry/auth-failures",
  "posthog/config",
  "observability/reset",
  // What's new's markers (#6447): which entry this browser has shown, and
  // which lines the last deploy brought, and when an entry opens by itself.
  // One decision over one set of markers for both apps' hosts, so a tester
  // moving between them is shown an entry once.
  "whats-new",
  "whats-new-fresh",
  "whats-new-decision",
  "onboarding/welcome-due",
  // A stale chunk told apart from any other failure (#6447 review): the new
  // tree's error pages offer a reload for it, on today's rule.
  "chunk-load-error",
];

module.exports = { WEB_PLUMBING_MODULES };
