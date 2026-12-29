"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as Sentry from "@sentry/nextjs";
import type { DispatchResult } from "@repo/chat-core/dispatch";
import { rosterResolver } from "@repo/chat-core/match-member";
import { plusCreateContext } from "@repo/chat-core/plus-menu";
import { slashRunOutcome } from "@repo/chat-core/slash-step";
import {
  useChannels,
  useChapterRoster,
  useChatOnly,
  useMyPermissions,
} from "@repo/hooks";
import { announcementsChannelOf } from "@repo/hooks/chapter-chat-model";
import {
  keepCreateDraft,
  useKeptCreateKinds,
  type CreateKind,
} from "@repo/hooks/create-drafts";
import { useNetwork } from "@/lib/providers/network-provider";
import type { useChatChannel } from "@/lib/chat/use-chat-channel";
import { toast } from "@repo/ui/web/toast";
import { useChapterModules } from "./chapter-modules";
import type { ComposerCreate } from "./composer-plus";
import type { ComposerSlash } from "./use-composer-slash";

/**
 * What a conversation's composer makes besides words: the plus's Poll, Event
 * and Task (#6450 step 3c), the board's rows, greyed and left out by the
 * shared model, each opening its form in the pane beside; and slash commands
 * (#7873), run through the dispatch today's web chat runs them through,
 * `/announce` into the chapter's announcements channel and `@member` read
 * against the roster.
 */
export function useComposerPlus({
  channelId,
  viewerId,
  between,
  dispatchSlash,
  openForm,
}: {
  channelId: string;
  viewerId: string | null;
  /** People from more than one chapter are in it: only a poll. */
  between: boolean;
  dispatchSlash: ReturnType<typeof useChatChannel>["dispatchSlash"];
  /** Opens a form's pane; its draft waits while anything else holds it. */
  openForm: (kind: CreateKind) => void;
}): {
  create: ComposerCreate;
  slash: ComposerSlash;
  /** Goes up when a typed command fills a form, so the form opens on it. */
  seeded: number;
} {
  const modules = useChapterModules();
  const chatOnly = useChatOnly();
  const { isOffline } = useNetwork();
  const permissionsRead = useMyPermissions();
  const permissions = permissionsRead.data?.permissions as
    readonly string[] | undefined;
  const keptKinds = useKeptCreateKinds(viewerId, channelId);
  const [seeded, setSeeded] = useState(0);
  // The conversation on screen, for a lost answer that comes after the
  // member has gone to another, where the message that says so isn't seen.
  const shown = useRef<string | null>(null);
  useEffect(() => {
    shown.current = channelId;
    return () => {
      shown.current = null;
    };
  }, [channelId]);
  const create: ComposerCreate = {
    context: plusCreateContext({
      role: permissionsRead,
      modules,
      chatOnly: chatOnly || between,
      offline: isOffline,
      // Read only by the footer, which the new plus doesn't draw.
      roleRetryHint: "",
    }),
    drafts: keptKinds,
    onOpen: (kind, seed) => {
      // A typed command's details fill the form (#7873), as today's chat
      // fills it: kept as the form's draft, and the form opened afresh.
      if (seed !== undefined) {
        keepCreateDraft(viewerId, channelId, kind, seed);
        setSeeded((count) => count + 1);
      }
      openForm(kind);
    },
  };

  const channels = useChannels().data;
  const announcements = useMemo(
    () =>
      Array.isArray(channels)
        ? announcementsChannelOf(
            channels as {
              id: string;
              name: string;
              type: string;
              is_read_only?: boolean | null;
              can_post?: boolean | null;
            }[],
          )
        : undefined,
    [channels],
  );
  const roster = useChapterRoster();
  const resolveMember = useMemo(
    () => rosterResolver(roster.data),
    [roster.data],
  );
  const slash: ComposerSlash = {
    gate: {
      offline: isOffline,
      moduleStatus: modules.status,
      isModuleEnabled: modules.isEnabled,
      canAnnounce: announcements?.can_post !== false,
      permissions,
    },
    resolveMember,
    run: async (command, args) => {
      let result: DispatchResult;
      try {
        result = await dispatchSlash(
          command,
          args,
          announcements?.id ?? null,
          resolveMember,
        );
      } catch (error) {
        // `/poll` and `/announce` reject when the outbox refuses the row:
        // nothing went, so it reads as not run, and is reported.
        Sentry.captureException(error, {
          tags: { slash_command: command.name },
        });
        result = { ok: false };
      }
      const outcome = slashRunOutcome(
        result,
        command,
        shown.current === channelId,
      );
      if (outcome.failure !== null) return outcome;
      if (outcome.lasting)
        toast({
          line: outcome.lasting,
          track: "conversation: lasting",
          lasting: true,
        });
      return null;
    },
  };

  return { create, slash, seeded };
}
