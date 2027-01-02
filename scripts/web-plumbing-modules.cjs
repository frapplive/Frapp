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
  // The browser client's fetch, which bounds a sign-in refresh (#5402).
  "supabase/auth-fetch",
  "auth/session",
  "auth/request-token",
  // The live account and chapter check a long upload runs before each
  // step (backwork's and the folder import, both trees; #7900).
  "auth/live-account",
  "auth/use-auth-user-id",
  "auth/rejected-session",
  // The pages that open signed out, which the proxy reads too (#8155).
  "auth/open-pages",
  // Leaving for another address by itself, which the recorder is told of.
  "go-on",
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
  // Where this browser keeps each channel's last background (#8037), set up
  // and dropped by the same provider; it imports only `@repo/hooks`.
  "chat/kept-chat-backgrounds",
  "shell-cache/frame-copy",
  "shell-cache/shell-cache",
  // What keeps each fetched answer, loaded once someone is signed in, and the
  // cache listener it shares with the sync that waits for it.
  "shell-cache/keep-shell-answers",
  "shell-cache/fetched-answers",
  "shell-cache/shell-cache-clear",
  "shell-cache/shell-cache-sync",
  "shell-cache/use-kept-copy",
  // Error and usage reporting.
  "sentry/options",
  // Which ring's build this browser is served, and moving it to its member's
  // (#7339): one cookie for the whole origin, which the proxy, the rewrite in
  // `next.config.js` and the reporting above read too.
  "follow-release-ring",
  "ring-cookie",
  "release-ring",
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
  // The mark on the account menu's row, apart from the notes so that menu
  // doesn't load them on every page (#8692).
  "whats-new-unread",
  // A stale chunk told apart from any other failure (#6447 review): the new
  // tree's error pages offer a reload for it, on today's rule.
  "chunk-load-error",
  // Chat's live wiring (#6450, the Messages pilot): the app-wide realtime
  // binding that keeps the channel list, Messages and the bell live, the
  // realtime client and its change pings, and the chapter's presence and
  // your own status. One realtime manager and one presence channel per
  // browser, whichever app is showing (`realtime-resilience`), so these are
  // one implementation, not a copy per tree.
  "realtime/supabase-realtime",
  "realtime/use-realtime-table",
  "chat/use-chat-realtime-binding",
  "auth/use-frapp-user",
  "realtime/use-chapter-presence",
  "realtime/use-own-status",
  "providers/chapter-presence-provider",
  // Chat's hot path (#6450): the open channel's messages, sending, the
  // outbox that keeps an unsent message across a reload, the draft, the
  // first screenful kept for a fast open, and the channel a member last
  // had open. The new chat draws them; it never runs a second outbox or
  // cache beside today's (`spec/behavior/chat/README.md` § Hot-path client
  // behavior).
  "chat/chat-channel",
  "chat/chat-provider",
  "chat/use-chat-channel",
  "chat/use-channel-draft",
  "chat/offline-queue",
  "chat/chat-scope",
  "tenancy/scope",
  "chat/viewer-id",
  "chat/use-first-chunk-cache",
  "chat/first-chunk-cache",
  "chat/last-channel",
  "chat/chat-links",
  "chat/use-thread-block-list",
  // The member's chat density on this browser (3F2, #7444): Settings › Chat
  // in the new window sets the same one today's chat draws, so a browser
  // keeps one density whichever app is showing. It reads only
  // `@repo/chat-core/density`.
  "chat/chat-density",
  // A photo or file sent from chat (#6450 step 3b): the size, blur and
  // smaller copy a photo is described with before it goes up, the two PUTs
  // (the photo and its smaller copy), the files a paste carries, named as
  // today's chat names a pasted screenshot, and the one function both
  // trees' composers upload a file with (`chat-upload`). One upload path for
  // both trees, so a photo sent from either draws the same for everyone.
  "chat/photo-preview",
  "photo-upload",
  "chat/clipboard-files",
  "chat/chat-upload",
  // The files this tab is uploading, in a box or in a message sent before they
  // were up (#9543), which a sign-out and a chapter switch end, and what either
  // would drop, in the words Bulk upload's own question uses too.
  "chat/staged-files",
  "chat/sending-files",
  "drop-notice",
  // Your profile photo, stored at 512 because every face draws it smaller
  // (#2912; #7437, Profile's Change photo). One downscale for both trees,
  // so a photo set from either is the same file. It imports only
  // `@repo/validation`.
  "downscale-image",
  // How a stored photo draws while it loads: the preview copy first, the
  // original when it fails, over its ThumbHash blur (#7694, Photos' albums).
  // One rule for both trees' albums and chat. It reads only
  // `chat/photo-preview`, above.
  "photo-image",
  // An open thread (#6450 step 2): its replies' own cache, fed by the open
  // channel's realtime and backfilled after a gap, its read cursor, the
  // member's follow, and who is typing in it. One thread cache per browser,
  // whichever app is showing, so the new thread pane draws today's.
  "chat/use-message-thread",
  // The address helpers today's chat opens and closes a thread with (#6450
  // step 2): a close goes Back over the entry its open pushed, so Back never
  // lands on an identical address. History only; it imports nothing.
  "address/address",
  // How those say that something failed: the kit's error toast.
  "chat/chat-toast",
  // The desktop shell's bridge and its waiting update (2026-12-03): the new
  // sidebar's Restart to update asks the same shell the same way today's
  // line does, so there is one reading of the bridge, not one per tree; and
  // the version compare and installer link its download fallback uses.
  "desktop/bridge",
  "desktop/update-ready",
  "desktop/desktop-versions",
  // The desktop app's runtime (#6723): the icon's unread count and dot, a
  // system notification per new row, update-failure reports and the install
  // record, one implementation mounted by both shells; with what it reads:
  // the shell's platform and its one-time setting (and the dismissal store
  // that module keeps), the notices it plans, the update problem it reports,
  // where a notification opens and the addresses that names, the API's
  // lists read defensively, and the restart of a read parked while the
  // window is put away (#8252).
  "desktop/desktop-runtime",
  "desktop/use-desktop-runtime",
  "desktop/parked-reads",
  "desktop/get-the-desktop-app",
  "dismissed-suggestion",
  "desktop/notices",
  "desktop/update-problem",
  "settings/settings-paths",
  "standing/standing-doors",
  "as-array",
  // Backwork (3C12 and 3C13, #7304 and #7305): the zip of a narrowed list,
  // and bulk upload's batch, which outlives the page and belongs to one
  // account and chapter (`session.ts`), with what it goes through: the
  // queue, its files read from a drop, their hashes, the PDF loaded,
  // searched for names, boxed and flattened on this device, the drafts it
  // saves and the AI fill that reads them, and the hooks both trees draw
  // the workspace, the box editor, Check pages and the drafts with. One
  // batch per tab whichever app is showing, so these are one
  // implementation, not a copy per tree.
  "backwork-zip",
  "parse-guarded-int",
  "bulk-upload/queue",
  "bulk-upload/stall",
  "bulk-upload/hash",
  "bulk-upload/collect-files",
  "backwork-bulk/session",
  "backwork-bulk/fields",
  "backwork-bulk/finish",
  "backwork-bulk/geometry",
  "backwork-bulk/pdf",
  "backwork-bulk/assemble",
  "backwork-bulk/flatten-page",
  "backwork-bulk/text-layer",
  "backwork-bulk/suggest-boxes",
  "backwork-bulk/drafts",
  "backwork-bulk/use-suggested-boxes",
  "backwork-bulk/use-draft-autofill",
  "backwork-bulk/use-box-editor",
  "backwork-bulk/use-check-pages",
  "backwork-bulk/use-bulk-workspace",
  "backwork-bulk/use-drafts-review",
  // Documents' folder import (#7900 row 6): the import, which outlives the
  // page and belongs to one chapter, checked on this device and filed in
  // the 25-file batches (`batcher`), each file's title and type suggested
  // from its name (`upload-defaults`). Today's panel and the new pane both
  // draw it, so one import per tab whichever app is showing. They import
  // only `@repo/*` and the bulk-upload modules above.
  "bulk-upload/batcher",
  "documents/folder-import",
  "documents/folder-import-session",
  "documents/upload-defaults",
  // Settings' Account and Linked apps (3F3, #7445): linking Google or Apple
  // to the account through the same `/auth/callback` exchange a sign-in
  // uses, the return address and error mark that exchange writes, and the
  // Discord routes' member-facing refusals. One round trip for both trees,
  // so a link started from either comes back the same way. They import
  // only `@repo/hooks` and `@repo/chat-core`.
  "auth/link-identity",
  "auth/redirect",
  "discord-error-copy",
  // The three returns' reading, stripping and spend-once (Google
  // Calendar's code, Discord's handshake, Link's outcome), which today's
  // rows and the new pages both call, so a return is finished one way
  // whichever tree it lands on.
  "linked-apps/returns",
  // Google's own folder picker for the chapter's Drive folder (3C13, #7505):
  // its sign-in (`drive.file`), loading Google's two scripts once per page,
  // and the pick. Today's Drive panel and the new Connect Google Drive both
  // call it, so a browser loads Google's scripts and holds one sign-in
  // whichever app is showing. It imports only `@sentry/nextjs`.
  "google-drive-picker",
  // The shell's Get the app notice in a phone's browser (3H, #7693): which
  // phone this is, this environment's app and install link, and the
  // browser's dismissal, one marker for both trees' notices so closing it
  // in either closes it in both. They import only `@repo/validation` and
  // `dismissed-suggestion`.
  "use-phone-platform",
  "app-install",
  "get-the-app",
  // Joining from an invite (Cutover 4.2, #6560): starting Google or Apple
  // through the one `/auth/callback` exchange (and the desktop shell's
  // hand-off), sending the six-digit email code, and the invite card's
  // "then" mark and visit id that a sign-in round trip comes back with. One
  // sign-in for both trees' join pages, so a round trip started from either
  // lands the same way. They import only `@repo/hooks`, `supabase/client`,
  // `auth/redirect` and `desktop/bridge`, all open above.
  "auth/oauth",
  "auth/email-code",
  "auth/join-visit",
  // Which desktop shell the API client names in `X-Client-Version` (#6611):
  // `frapp-client-provider` sets it on the one client both trees share.
  "desktop/client-version",
];

module.exports = { WEB_PLUMBING_MODULES };
