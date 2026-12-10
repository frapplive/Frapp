"use client";

import { DISCORD_ROUTES_WRITE_FOR_MEMBERS } from "@/lib/discord-error-copy";
import {
  DISCORD_LINK_FAILURE_COPY,
  DISCORD_LINK_RETURN_COPY,
  discordLinkedMessage,
  discordUnlinkedMessage,
  useActiveChapterId,
  useBeginDiscordAuthorLink,
  useDiscordAuthorLink,
  useUnlinkDiscordAuthor,
} from "@repo/hooks";
import { RotateCcw, Unlink } from "lucide-react";
import { discordLinkedState } from "@repo/hooks";
import { Button } from "@/components/ui/button";
import { ActionMenuButton } from "@/components/shared/row-menu";
import { LinkedAppRow } from "@/components/linked-apps/linked-app-row";
import { DiscordMark } from "@/components/linked-apps/brand-marks";
import { useToast } from "@/lib/hooks/use-toast";
import { getErrorMessage } from "@/lib/utils";
import {
  useDiscordLinkReturn,
  useRefreshDiscordThreads,
} from "@/lib/linked-apps/returns";

/**
 * Discord's row on Settings → Linked apps (`/preferences?section=apps`,
 * #2878, #5407): a member links their own Discord account so the chapter's
 * imported Discord history they wrote is attributed to them. It was the
 * Discord history section until Linked apps gathered every linked account.
 *
 * Linking is a round trip through Discord's sign-in. Discord sends the browser
 * back here with `?discord=pending&handshake=<token>`, and this card spends the
 * token from the member's own session on arrival, exactly once. Only the
 * member who started the handshake can spend it (the API checks), which is
 * what stops an authorize link completed by somebody else from putting their
 * history under this member's name.
 *
 * Linking and unlinking change who a message's sender is on the server.
 * Imported messages never arrive over Realtime, so afterwards cached chat
 * threads no screen shows are dropped, and an open one holding the affected
 * accounts' imported messages is refetched (`refreshTimelinesForDiscordAuthor`, #4543):
 * chat stays mounted beside this page.
 */
export function DiscordRow() {
  const chapterId = useActiveChapterId();
  const link = useDiscordAuthorLink();
  const begin = useBeginDiscordAuthorLink();
  const unlink = useUnlinkDiscordAuthor();
  const { toast } = useToast();

  const refreshThreads = useRefreshDiscordThreads();
  // The return's reading, stripping and spend-once are shared with the new
  // Settings (`lib/linked-apps/returns.ts`).
  const { confirming } = useDiscordLinkReturn(link.data, {
    returned: (kind) =>
      toast({
        variant: kind === "declined" ? undefined : "destructive",
        description: DISCORD_LINK_RETURN_COPY[kind],
      }),
    linked: (count) => toast({ description: discordLinkedMessage(count) }),
    confirmFailed: (error) =>
      toast({
        variant: "destructive",
        description: getErrorMessage(
          error,
          DISCORD_LINK_FAILURE_COPY.confirm,
          DISCORD_ROUTES_WRITE_FOR_MEMBERS,
        ),
      }),
  });

  async function startLink() {
    try {
      const result = await begin.mutateAsync({ client: "web" });
      if (!result?.authorize_url) {
        throw new Error("The API did not return a Discord link.");
      }
      // A full navigation: Discord's sign-in refuses to render in a frame, and
      // a popup is what browsers block.
      window.location.assign(result.authorize_url);
    } catch (error) {
      toast({
        variant: "destructive",
        description: getErrorMessage(
          error,
          DISCORD_LINK_FAILURE_COPY.start,
          DISCORD_ROUTES_WRITE_FOR_MEMBERS,
        ),
      });
    }
  }

  async function removeLink() {
    // Read before the unlink: its response doesn't name the account, and the
    // link status it invalidates may refetch first.
    const discordUserId = link.data?.discord_user_id ?? null;
    try {
      const result = await unlink.mutateAsync();
      refreshThreads(discordUserId === null ? null : [discordUserId]);
      toast({
        description: discordUnlinkedMessage(result?.messages_restored ?? 0),
      });
    } catch (error) {
      toast({
        variant: "destructive",
        description: getErrorMessage(
          error,
          DISCORD_LINK_FAILURE_COPY.unlink,
          DISCORD_ROUTES_WRITE_FOR_MEMBERS,
        ),
      });
    }
  }

  // No row before a chapter is active (the link is the chapter's), while the
  // status is unread, or where the server doesn't offer linking. A failed
  // read draws the row with a retry rather than "Not linked", which would
  // be a claim.
  if (!chapterId) return null;
  const busy = confirming || begin.isPending || unlink.isPending;
  if (link.isError) {
    return (
      <LinkedAppRow
        icon={<DiscordMark />}
        name="Discord"
        state={{ tone: "off", detail: "Couldn't load your Discord link" }}
      >
        <Button
          variant="ghost"
          size="icon"
          aria-label="Try loading your Discord link again"
          onClick={() => void link.refetch()}
        >
          <RotateCcw aria-hidden="true" />
        </Button>
      </LinkedAppRow>
    );
  }
  const state = confirming
    ? { tone: "off" as const, detail: "Linking…" }
    : discordLinkedState(link.data);
  if (!state) return null;

  return (
    <LinkedAppRow icon={<DiscordMark />} name="Discord" state={state}>
      {state.tone === "connected" ? (
        <ActionMenuButton
          label="More for Discord"
          entries={[
            {
              type: "item",
              key: "unlink",
              label: "Unlink",
              icon: Unlink,
              disabled: busy,
              onSelect: () => void removeLink(),
            },
          ]}
        />
      ) : (
        <Button
          variant="secondary"
          size="toolbar"
          aria-label="Link Discord account"
          disabled={busy}
          onClick={() => void startLink()}
        >
          Link
        </Button>
      )}
    </LinkedAppRow>
  );
}
