"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  BLOCK_FAILURE_BODY,
  BLOCKED_MEMBERS_EMPTY_TITLE,
  BLOCKED_MEMBERS_ERROR_TITLE,
  BLOCKED_MEMBERS_OFFLINE_BODY,
  BLOCKED_MEMBERS_SCOPE,
  BLOCKED_MEMBERS_STALE,
  BLOCKED_MEMBERS_TITLE,
  UNBLOCK_CONFIRM_BODY,
  UNNAMED_MEMBER,
  unblockConfirmTitle,
  unblockFailedTitle,
} from "@repo/chat-core/block-copy";
import { refreshMaskedCopies } from "@repo/chat-core/blocks";
import {
  CHAT_DENSITY_OPTIONS,
  type ChatDensity,
} from "@repo/chat-core/density";
import {
  AUTOPLAY_GIFS_COPY,
  CHAT_PAGE_WORDS,
  READ_RECEIPTS_COPY,
  blockedMembersValue,
  useAutoplayGifsSetting,
  useBlockedUserIds,
  memberFallbackLabel,
  useFrappClient,
  useMemberDisplayNames,
  useReadReceiptsSetting,
  useUnblockMember,
  useUserSettings,
  type SettingsPageView,
  type useUserSettingSwitch,
} from "@repo/hooks";
import { CONTROL_WORDS } from "@repo/validation";
import { setChatDensity, useChatDensity } from "@/lib/chat/chat-density";
import { useNetwork } from "@/lib/providers/network-provider";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Picker } from "../ui/picker";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { Switch } from "../ui/switch";
import { toast } from "../ui/toast";
import { RowValue } from "./notifications-page";

/**
 * Settings › Chat in the new Frapp (3F2, #7444; R12You): how the thread
 * draws on this browser, whether GIFs play on their own, read receipts on
 * direct messages, and Blocked members, a row with a count that opens the
 * list with Unblock inside the window. Every row saves at once.
 *
 * The phone's page is `apps/mobile/frapp/settings/chat-screen.tsx`: the
 * same rows in the same order and words.
 */
export function ChatPage({ view: opened }: { view?: SettingsPageView }) {
  // A search for the list (`home.view`) opens the page on it.
  const [view, setView] = useState<"page" | "blocked">(
    opened === "blocked" ? "blocked" : "page",
  );
  const settings = useUserSettings();
  const gifs = useAutoplayGifsSetting();
  const receipts = useReadReceiptsSetting();
  return view === "blocked" ? (
    <BlockedMembers onBack={() => setView("page")} />
  ) : (
    <div className="fr:flex fr:flex-col fr:gap-6">
      <section id="chat-density" className="fr:flex fr:flex-col fr:gap-1">
        <Group>
          <DensityRow />
        </Group>
        <p className="fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted">
          {CHAT_PAGE_WORDS.densityLine.web}
        </p>
      </section>
      <Group>
        <SwitchRow copy={AUTOPLAY_GIFS_COPY} setting={gifs} />
        <SwitchRow copy={READ_RECEIPTS_COPY} setting={receipts} />
        <BlockedRow onOpen={() => setView("blocked")} />
      </Group>
      {!settings.data && settings.isError ? (
        <ErrorCard
          title={CHAT_PAGE_WORDS.settingsLoadFailed}
          error={settings.error}
          onRetry={() => void settings.refetch()}
        />
      ) : null}
    </div>
  );
}

const DENSITY_OPTIONS = CHAT_DENSITY_OPTIONS.map((option) => ({
  value: option.value,
  label: option.label,
  detail: option.description,
}));

/** Density is kept on this browser (§11 § Density), so it needs no read. */
function DensityRow() {
  const density = useChatDensity();
  return (
    <Row
      size="compact"
      title={CHAT_PAGE_WORDS.density}
      trailing={
        <Picker<ChatDensity>
          size="chip"
          align="end"
          label={CHAT_PAGE_WORDS.density}
          value={density}
          options={DENSITY_OPTIONS}
          onChange={setChatDensity}
        />
      }
    />
  );
}

/**
 * One account switch (`useUserSettingSwitch`): drawn once settings have
 * answered, so it never shows on and then flips off; held while a save is
 * in flight or offline, and a failed save is said in a toast.
 */
function SwitchRow({
  copy,
  setting,
}: {
  copy: { label: string; description: string; saveFailed: string };
  setting: ReturnType<typeof useUserSettingSwitch>;
}) {
  const { isOffline } = useNetwork();
  // A failed save is said once, when it fails.
  const failed = setting.failed;
  useEffect(() => {
    if (failed) toast({ line: copy.saveFailed });
  }, [failed, copy.saveFailed]);
  if (!setting.ready) return <SkeletonRow lead="none" size="compact" />;
  return (
    <Row
      title={copy.label}
      meta={copy.description}
      trailing={
        <Switch
          label={copy.label}
          checked={setting.enabled}
          disabled={isOffline || setting.pending}
          onCheckedChange={setting.setEnabled}
        />
      }
    />
  );
}

function BlockedRow({ onOpen }: { onOpen: () => void }) {
  const blocked = useBlockedUserIds();
  return (
    <Row
      size="compact"
      title={BLOCKED_MEMBERS_TITLE}
      onOpen={onOpen}
      trailing={
        <>
          {blocked.status === "ready" ? (
            <RowValue>{blockedMembersValue(blocked.ids.size)}</RowValue>
          ) : null}
          <ChevronRight
            aria-hidden="true"
            className="fr:size-icon-small fr:text-text-faint"
          />
        </>
      }
    />
  );
}

/**
 * Blocked members, opened inside the window: the one place a block can
 * always be undone (`spec/behavior/chat/README.md` § Block). Unblock asks
 * first, then brings the member's hidden messages back.
 */
function BlockedMembers({ onBack }: { onBack: () => void }) {
  const blocked = useBlockedUserIds();
  const { nameFor } = useMemberDisplayNames();
  const unblock = useUnblockMember();
  const client = useFrappClient();
  const queryClient = useQueryClient();
  // Who is being asked about stays after the dialog closes, so its title
  // doesn't change while it fades out.
  const [asking, setAsking] = useState<{ id: string; name: string } | null>(
    null,
  );
  const [open, setOpen] = useState(false);

  // A member the roster can't name (one who left) reads as today's list
  // reads them, "Member 1a2b3c4d", so two such rows can be told apart.
  const rows = [...blocked.ids]
    .map((id) => ({ id, name: nameFor(id) ?? memberFallbackLabel(id) }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const confirm = () => {
    if (!asking) return;
    const { id, name } = asking;
    setOpen(false);
    unblock
      .mutateAsync(id)
      .then(() => void refreshMaskedCopies(queryClient, client, id))
      .catch(() =>
        toast({ line: `${unblockFailedTitle(name)}. ${BLOCK_FAILURE_BODY}` }),
      );
  };

  return (
    <section className="fr:flex fr:flex-col fr:gap-1">
      <div className="fr:mb-2">
        <LinkButton onClick={onBack} className="fr:inline-flex fr:items-center">
          <ChevronLeft aria-hidden="true" className="fr:size-icon-small" />
          {CHAT_PAGE_WORDS.back}
        </LinkButton>
      </div>
      <SectionHeader title={BLOCKED_MEMBERS_TITLE} />
      {blocked.status === "loading" && rows.length === 0 ? (
        <Skeleton label={BLOCKED_MEMBERS_TITLE}>
          <Group>
            <SkeletonRow lead="none" size="compact" />
          </Group>
        </Skeleton>
      ) : blocked.isPaused && rows.length === 0 ? (
        // The first read waits for the network: a retry can't help.
        <EmptyLine>{BLOCKED_MEMBERS_OFFLINE_BODY}</EmptyLine>
      ) : blocked.status === "unavailable" && rows.length === 0 ? (
        <ErrorCard
          title={BLOCKED_MEMBERS_ERROR_TITLE}
          onRetry={blocked.retry}
          retrying={blocked.isRetrying}
        />
      ) : rows.length === 0 ? (
        <EmptyLine>{BLOCKED_MEMBERS_EMPTY_TITLE}</EmptyLine>
      ) : (
        <Group>
          {rows.map((row) => (
            <Row
              key={row.id}
              size="compact"
              title={row.name}
              trailing={
                <Button
                  size="small"
                  disabled={unblock.isPending}
                  onClick={() => {
                    setAsking(row);
                    setOpen(true);
                  }}
                >
                  {CHAT_PAGE_WORDS.unblock}
                </Button>
              }
            />
          ))}
        </Group>
      )}
      <p className="fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted">
        {blocked.status === "unavailable" && rows.length > 0
          ? BLOCKED_MEMBERS_STALE
          : BLOCKED_MEMBERS_SCOPE}
      </p>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={unblockConfirmTitle(asking?.name ?? UNNAMED_MEMBER)}
        line={UNBLOCK_CONFIRM_BODY}
        actions={
          <>
            <Button variant="quiet" onClick={() => setOpen(false)}>
              {CONTROL_WORDS.cancel}
            </Button>
            <Button variant="main" onClick={confirm}>
              {CHAT_PAGE_WORDS.unblock}
            </Button>
          </>
        }
      />
    </section>
  );
}
