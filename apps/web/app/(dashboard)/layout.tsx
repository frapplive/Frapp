// The current app's stylesheet. Each of its layouts and root boundaries
// imports it, because the root layout no longer does: one imported there
// would load for the new Frapp too (`app/current-app-root.tsx`, #6447).
import "../globals.css";
import { cookies } from "next/headers";
import { AskHost } from "@/components/ask/ask-host";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { ChapterPresenceProvider } from "@/lib/providers/chapter-presence-provider";
import {
  NAV_COLLAPSED_COOKIE,
  parseNavCollapsed,
} from "@/components/layout/nav-collapse";
import {
  CHAT_OPEN_COOKIE,
  CHAT_WIDTH_COOKIE,
  parseChatOpen,
  parseChatWidth,
} from "@/components/layout/shell-prefs";
import {
  CHAT_MEMBERS_HIDDEN_COOKIE,
  parseMembersHidden,
} from "@/lib/chat/members-panel";
import { ChapterAccentStyle } from "@/lib/theme/chapter-accent-style";
import { readCachedAccentPaint } from "@/lib/theme/server-accent";
import { tokenStartsWithoutChapter } from "@/lib/auth/active-chapter-claim";
import { readAccessTokenFromCookies } from "@/lib/auth/access-token-cookie";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Read the nav collapse preference here, on the server, so the very first
  // paint is already the right width. Doing it in a client effect would render
  // the 264px sidebar and then snap to the 56px rail after hydration on every
  // route, which is exactly the layout shift the first-paint contract budgets
  // to zero.
  const cookieStore = await cookies();
  const navCollapsed = parseNavCollapsed(
    cookieStore.get(NAV_COLLAPSED_COOKIE)?.value,
  );
  // The same for the chat panel the shell hosts (#3779): open or closed
  // beside a page, its width there (#5575), and its member column.
  const chatOpen = parseChatOpen(cookieStore.get(CHAT_OPEN_COOKIE)?.value);
  const chatWidth = parseChatWidth(cookieStore.get(CHAT_WIDTH_COOKIE)?.value);
  const membersHidden = parseMembersHidden(
    cookieStore.get(CHAT_MEMBERS_HIDDEN_COOKIE)?.value,
  );

  // The same argument, for colour rather than width: the chapter accent
  // otherwise arrives from `GET /v1/chapters/current` long after `signet.css`
  // has painted the house default, so a chapter with its own accent opens in
  // another chapter's gold. `lib/theme/server-accent.ts` reads the last known
  // accent for the member and chapter *this request* is authenticated as, so
  // the markup already carries it. `cookies()` is request-memoised, so reading
  // the jar a second time in there costs nothing.
  const accentPaint = await readCachedAccentPaint();

  // A signed-in token that names no chapter: an account with none yet (or
  // several and none picked). The shell holds `/chat` back until it knows
  // whether this account goes to `/join` instead, so an invited member never
  // sees chat flash first (#5077). Nearly every member's token names their
  // chapter and never waits. Decoded, not verified: it only picks what paints
  // first, and the API decides everything else.
  const startsWithoutChapter = tokenStartsWithoutChapter(
    readAccessTokenFromCookies(cookieStore.getAll()),
  );

  // Presence is published for as long as the app is open on any dashboard
  // route, not only while the Directory is mounted — otherwise the dot would
  // mean "has the Directory open" and everyone in Chat would render Offline.
  return (
    <ChapterPresenceProvider>
      {/*
        First child of the dashboard subtree on purpose. A stylesheet applies
        from wherever it is parsed, so anything rendered above it could paint
        once in the house default before this rule exists — and everything the
        accent touches (the nav's active item, the primary button, the member's
        own name in chat) is below.
      */}
      <ChapterAccentStyle paint={accentPaint} />
      {/*
        Frapp Intelligence's conversation is owned out here, above the shell, so it is
        the same thread in every channel and is still there after a tool page
        covered the chat (`components/ask/ask-host.tsx`).
      */}
      <AskHost>
        <DashboardShell
          defaultNavCollapsed={navCollapsed}
          defaultChatOpen={chatOpen}
          defaultChatWidth={chatWidth}
          defaultMembersHidden={membersHidden}
          startsWithoutChapter={startsWithoutChapter}
        >
          {children}
        </DashboardShell>
      </AskHost>
    </ChapterPresenceProvider>
  );
}
