"use client";

import { DISCORD_ROUTES_WRITE_FOR_MEMBERS } from "@/lib/discord-error-copy";
import { useNetwork } from "@/lib/providers/network-provider";
import { useEffect, useRef } from "react";
import {
  useBeginDiscordConnect,
  useConfirmDiscordConnect,
  useDiscordAvailability,
  useDiscordConnection,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import { statusOf } from "@repo/api-sdk";
import { Button } from "../../ui/button";
import { Checkbox } from "../../ui/checkbox";
import { Face } from "../../ui/face";
import { Group, Row } from "../../ui/row";
import { LinkButton, SectionHeader } from "../../ui/section-header";
import { ErrorCard, Skeleton, SkeletonRow } from "../../ui/states";
import { toast } from "../../ui/toast";

/**
 * Where the browser comes back to after Discord: today's address,
 * `DISCORD_IMPORT_SETTINGS_PATH` (`lib/settings/settings-paths.ts`, fenced)
 * plus `wizard=bot`, so the page reopens the wizard on this step. With the
 * preview switch on, the preview and `old-links` send it to the new Chat
 * page's Discord import, carrying `wizard`, `discord` and `handshake`; off,
 * today's page opens. The API reduces it to a site-relative path
 * (`safeReturnPath`) and resolves it against its own app origin, so it can't
 * become an off-site redirect.
 */
const DISCORD_CONNECT_RETURN_PATH =
  "/settings?tab=chat&tool=discord-import&wizard=bot";

const MUTED_CLASS = "fr:m-0 fr:text-label fr:text-text-muted";
const STRONG_CLASS = "fr:font-semibold fr:text-text";

/**
 * Link the chapter's Discord server.
 *
 * One button and a status line, which is the point: the admin never sees,
 * pastes or stores a token. They authorize the Frapp bot through Discord's
 * ordinary "Add to Server" screen, and Frapp keeps a server id, a public
 * number that does nothing without the install behind it.
 *
 * Discord only lets this finish for someone with **Manage Server** on the
 * server they pick. Discord checks it and the API re-reads it under the
 * authorizing account's own token; the browser asserts nothing.
 *
 * Nothing from the address is ever drawn here: the handshake is only sent
 * back to the API, and the confirm's refusal is shown through `errorCopy`.
 */
export function ConnectStep({
  onConnected,
  accessGiven,
  onAccessGivenChange,
  handshake = null,
  onHandshakeSpent,
  confirmError,
  onConfirmErrorChange,
}: {
  onConnected: () => void;
  /**
   * The admin's answer to "have you given the bot access to the channels?".
   * Asked before the scan, not discovered after it: Discord shows the bot
   * only what its roles can see, and most chapter servers hide their
   * channels from a newcomer (the first real import could read 2 of 78,
   * #2812). Held by the wizard, like consent, so Back does not clear it.
   */
  accessGiven: boolean;
  onAccessGivenChange: (next: boolean) => void;
  /**
   * The one-time token the OAuth callback put on the redirect, present
   * exactly when this browser just completed the authorization. Confirming
   * is what links the server: the callback parks it and links nothing, so an
   * authorize URL completed by somebody else's Discord admin cannot attach
   * their server to whoever generated it.
   */
  handshake?: string | null;
  /**
   * Whether the wizard should stop passing the token. `true` the moment the
   * confirm is sent: Back unmounts this step, and a fresh one would post it
   * again. `false` if the confirm then failed with anything but the API's
   * 400, so a later visit can send it again rather than make the admin
   * authorize from the start. A 503 (Discord withdrawn) is refused before
   * the token is touched; a 5xx from linking, or a lost response, may follow
   * a spent token, and resending one costs only a refused 400.
   */
  onHandshakeSpent?: (spent: boolean) => void;
  /**
   * Why the last confirm was refused, held by the wizard: Back unmounts this
   * step, and a refused token is not sent again, so a revisit would
   * otherwise show the plain "not connected" pitch with the reason gone.
   */
  confirmError: string | null;
  onConfirmErrorChange: (message: string | null) => void;
}) {
  const connection = useDiscordConnection();
  const { isOffline } = useNetwork();
  const availability = useDiscordAvailability();
  const beginConnect = useBeginDiscordConnect();
  const confirmConnect = useConfirmDiscordConnect();

  const connected = connection.data?.connected === true;
  // The API can withdraw the flow while this step is open: it re-reads
  // Discord before every connect. Only an explicit `false` withdraws; a
  // pending or failed availability read leaves the button alone.
  const withdrawn = availability.data?.available === false;

  // Confirmed automatically, and exactly once. The admin who started this in
  // this chapter has nothing to decide, and the chapter check happens
  // server-side either way. The ref stops React's double-invoke in
  // development spending the token twice, which would leave the second
  // attempt reporting a failure over a connection that succeeded.
  const attempted = useRef(false);

  useEffect(() => {
    if (!handshake || attempted.current) return;
    attempted.current = true;
    onHandshakeSpent?.(true);
    confirmConnect
      .mutateAsync({ handshake })
      .then(() => onConfirmErrorChange(null))
      .catch((error: unknown) => {
        // The API answers a spent, expired or other chapter's token with one
        // 400, which only a fresh authorization gets past. Any other failure
        // may have left the token unspent (see `onHandshakeSpent`).
        if (statusOf(error) !== 400) onHandshakeSpent?.(false);
        onConfirmErrorChange(
          errorCopy(
            error,
            "That Discord authorization could not be confirmed for this chapter.",
            DISCORD_ROUTES_WRITE_FOR_MEMBERS,
          ),
        );
      });
  }, [handshake, confirmConnect, onHandshakeSpent, onConfirmErrorChange]);

  async function startConnect() {
    try {
      const result = await beginConnect.mutateAsync({
        return_path: DISCORD_CONNECT_RETURN_PATH,
      });
      const url = (result as { authorize_url?: string } | undefined)
        ?.authorize_url;
      if (!url) throw new Error("The API did not return a Discord link.");
      // A full navigation, not a popup: Discord's consent screen refuses to
      // render in an iframe, and a popup is the thing browsers block.
      window.location.assign(url);
    } catch (error) {
      toast({
        line: errorCopy(
          error,
          "Could not start the Discord connection.",
          DISCORD_ROUTES_WRITE_FOR_MEMBERS,
        ),
      });
    }
  }

  const retry = () => void connection.refetch();

  if (confirmConnect.isPending) {
    return (
      <Skeleton label="Confirming your Discord server…">
        <Group>
          <SkeletonRow lead="thing" />
        </Group>
      </Skeleton>
    );
  }

  // Offline with nothing read, both ways a read goes offline: it pauses (and
  // used to sit on "Checking…" for as long as the link was down), or, with
  // the API unreachable, it fails, which read as a failure to check.
  const nothingRead = connection.data === undefined;
  if (
    (isOffline && nothingRead) ||
    (connection.isPending && connection.isPaused)
  ) {
    return (
      <ErrorCard
        title="Can't check Discord offline"
        body="Reconnect to check whether your server is connected."
        onRetry={retry}
      />
    );
  }

  if (connection.isPending) {
    return (
      <Skeleton label="Checking whether Discord is connected…">
        <Group>
          <SkeletonRow lead="thing" />
        </Group>
      </Skeleton>
    );
  }

  // `useDiscordConnection` sets `retry: false`, so a 500 or a dropped request
  // ends in `isError`. Without this it fell through to the "not connected"
  // pitch, telling a connected chapter to add the bot again. Only with
  // nothing read: a refetch that fails keeps the last answer, shown below.
  if (connection.isError && nothingRead) {
    return (
      <ErrorCard
        title="Couldn't check the Discord connection"
        body="Retry to see whether your server is connected."
        onRetry={retry}
      />
    );
  }

  // A refetch that failed keeps the last answer above, which may no longer
  // hold (the bot removed elsewhere since), so say it is the last one.
  const staleNotice = (
    <div role="status" className="fr:empty:hidden">
      {connection.isError && !nothingRead ? (
        <p className="fr:m-0 fr:flex fr:flex-wrap fr:items-center fr:gap-x-2 fr:text-meta fr:text-warn">
          <span>
            Couldn&apos;t recheck the Discord connection. This is the last
            answer that loaded.
          </span>
          <LinkButton size="meta" onClick={retry}>
            Try again
          </LinkButton>
        </p>
      ) : null}
    </div>
  );

  if (connected) {
    const guild = connection.data?.guild_name ?? "your Discord server";
    return (
      <div className="fr:flex fr:flex-col fr:gap-4">
        {staleNotice}
        <div className="fr:flex fr:flex-col fr:gap-1">
          <Group>
            <Row
              lead={<Face name={guild} shape="thing" size="medium" />}
              title={`Connected to ${guild}`}
              meta={
                connection.data?.connected_discord_username
                  ? `Authorized by ${connection.data.connected_discord_username}.`
                  : "Authorized."
              }
            />
          </Group>
          <p className="fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted">
            Frapp was added with permission to view channels and read their
            history, and nothing else. It can do more only if you give it a role
            that allows more.
          </p>
        </div>

        <section className="fr:flex fr:flex-col fr:gap-2">
          <SectionHeader title="Give the bot access to the channels you want to import" />
          <p className={MUTED_CLASS}>
            Discord shows the Frapp bot only the channels its roles can see, and
            most servers hide their channels from new members. Before Frapp
            reads your server, give the bot a role that can see every channel
            you want to import: in Discord, open{" "}
            <strong className={STRONG_CLASS}>
              Server Settings → Members → Frapp
            </strong>{" "}
            and add the role.
          </p>
          <p className={MUTED_CLASS}>
            A role that can also moderate or manage the server lends those
            powers to the bot, so take the role off Frapp once the import has
            finished. To keep the bot read-only instead, allow the Frapp role
            View Channel and Read Message History on each channel (Edit Channel
            → Permissions), or on a category for the channels still synced to
            it. Anything it still cannot see is listed after the scan, and you
            can scan again.
          </p>
          <Checkbox
            checked={accessGiven}
            onCheckedChange={onAccessGivenChange}
            className="fr:pt-1"
          >
            I have given the Frapp bot a role that can see the channels I want
            to import.
          </Checkbox>
        </section>

        <p className={MUTED_CLASS}>
          Continue to tell your chapter what you are about to do, then choose
          where each channel lands.
        </p>

        <div className="fr:flex fr:flex-wrap fr:gap-2">
          <Button
            variant="main"
            unmet={
              accessGiven
                ? null
                : "Give the Frapp bot a role that can see the channels first"
            }
            onClick={onConnected}
          >
            Continue
          </Button>
          <Button
            onClick={() => void startConnect()}
            pending={beginConnect.isPending}
            disabled={withdrawn}
          >
            Connect a different server
          </Button>
        </div>
        {withdrawn ? (
          <p className={MUTED_CLASS}>
            Connecting a different server is not available here right now. This
            server stays connected.
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="fr:flex fr:flex-col fr:gap-4">
      {staleNotice}
      {confirmError ? (
        // Shown rather than toasted: the admin is looking at a step that says
        // "not connected" right after authorizing, and needs the reason in
        // front of them, most often that a different chapter was active.
        <ErrorCard title="Could not confirm that server" body={confirmError} />
      ) : null}

      <p className={MUTED_CLASS}>
        Add the Frapp bot to your Discord server. Discord will ask you which
        server, and will only allow it if you have the{" "}
        <strong className={STRONG_CLASS}>Manage Server</strong> permission
        there.
      </p>
      <p className={MUTED_CLASS}>
        The bot asks for two permissions and no others:{" "}
        <strong className={STRONG_CLASS}>View Channels</strong> and{" "}
        <strong className={STRONG_CLASS}>Read Message History</strong>. With
        only those it cannot send messages, change anything, or remove anyone.
        You can remove it from your server at any time. After adding it, you
        will give it a role that can see the channels to import.
      </p>

      {withdrawn ? (
        <Group>
          <Row
            wrap
            title="Connecting Discord is not available here right now"
            meta="Go back and choose Upload an export, which does the same job."
          />
        </Group>
      ) : null}

      <div>
        <Button
          variant="main"
          onClick={() => void startConnect()}
          pending={beginConnect.isPending}
          disabled={withdrawn}
        >
          {beginConnect.isPending ? "Opening Discord…" : "Add to Server"}
        </Button>
      </div>
    </div>
  );
}
