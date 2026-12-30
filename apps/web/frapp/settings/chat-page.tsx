"use client";

import { useState } from "react";
import {
  BLOCKED_MEMBERS_ERROR_TITLE,
  BLOCKED_MEMBERS_OFFLINE_BODY,
  BLOCKED_MEMBERS_STALE,
  BLOCKED_MEMBERS_TITLE,
} from "@repo/chat-core/block-copy";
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
  useMemberDisplayNames,
  useReadReceiptsSetting,
  useUserSettings,
  type SettingsPageView,
} from "@repo/hooks";
import { useFindable } from "@repo/hooks/findable";
import { settingMark } from "@repo/hooks/settings-search";
import {
  useBlockedPeople,
  useUnblockPersonAsk,
  type BlockedPerson,
} from "@repo/hooks/use-blocked-people";
import { setChatDensity, useChatDensity } from "@/lib/chat/chat-density";
import { AskFirst } from "../chat/moderation-dialogs";
import { TwoColumns } from "../ui/two-columns";
import { Button } from "@repo/ui/web/button";
import { EmptyPlace } from "@repo/ui/web/empty-place";
import { Picker } from "@repo/ui/web/picker";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { LinkButton } from "@repo/ui/web/link-button";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/web/skeleton";
import { Face } from "@repo/ui/web/face";
import { FindableSection } from "./findable-section";
import { Footnote } from "./footnote";
import { SwitchRow } from "./switch-row";
import { tellAs } from "@repo/ui/web/toast";

/** Says a switch that couldn't be saved. */
const tellSave = tellAs("chat-page: save failed");

/**
 * Settings › Chat in the new Frapp (3F2, #7444; R12You): how the thread
 * draws on this browser, whether GIFs play on their own, read receipts on
 * direct messages, Blocked members, a row with a count that opens the list
 * with Unblock inside the window, and whether people at other chapters can
 * find you. Every row saves at once.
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
  const gifs = useAutoplayGifsSetting(tellSave);
  const receipts = useReadReceiptsSetting(tellSave);
  return view === "blocked" ? (
    <BlockedMembers onBack={() => setView("page")} />
  ) : (
    <TwoColumns
      first={
        <section
          id="chat-density"
          {...settingMark("chat-density")}
          className="fr:flex fr:flex-col fr:gap-1"
        >
          <Group>
            <DensityRow />
          </Group>
          <Footnote>{CHAT_PAGE_WORDS.densityLine.web}</Footnote>
        </section>
      }
      side={
        <>
          <Group>
            <SwitchRow
              settingId="autoplay-gifs"
              copy={AUTOPLAY_GIFS_COPY}
              setting={gifs}
            />
            <SwitchRow
              settingId="read-receipts"
              copy={READ_RECEIPTS_COPY}
              setting={receipts}
            />
            <BlockedRow onOpen={() => setView("blocked")} />
          </Group>
          {!settings.data && settings.isError ? (
            <ErrorCard
              title={CHAT_PAGE_WORDS.settingsLoadFailed}
              error={settings.error}
              onRetry={() => void settings.refetch()}
            />
          ) : null}
        </>
      }
      rest={<OtherChapters />}
    />
  );
}

const DENSITY_OPTIONS = CHAT_DENSITY_OPTIONS.map((option) => ({
  value: option.value,
  label: option.label,
  detail: option.description,
}));

/** Density is kept on this browser, so it needs no read. */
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

/** Reads the switch apart from the page, which needn't draw again with the list it rides on. */
function OtherChapters() {
  const findable = useFindable(tellSave);
  return findable && <FindableSection {...findable} />;
}

function BlockedRow({ onOpen }: { onOpen: () => void }) {
  const blocked = useBlockedPeople();
  return (
    <Row
      size="compact"
      setting="blocked-members"
      title={BLOCKED_MEMBERS_TITLE}
      onOpen={onOpen}
      value={
        blocked.status === "ready"
          ? blockedMembersValue(blocked.people.length)
          : null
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
  const blocked = useBlockedPeople();
  const { people } = blocked;
  const { avatarTintFor } = useMemberDisplayNames();
  const [asking, setAsking] = useState<BlockedPerson | null>(null);
  const unblock = useUnblockPersonAsk(asking);
  const note =
    blocked.status === "unavailable" && people.length > 0
      ? BLOCKED_MEMBERS_STALE
      : null;

  return (
    <section className="fr:flex fr:flex-col fr:gap-1">
      <div className="fr:mb-2">
        <LinkButton
          label={CHAT_PAGE_WORDS.back}
          symbol="back"
          onClick={onBack}
        />
      </div>
      <SectionHeader title={BLOCKED_MEMBERS_TITLE} />
      {blocked.status === "loading" && people.length === 0 ? (
        <Skeleton label={BLOCKED_MEMBERS_TITLE}>
          <Group>
            <SkeletonRow lead="none" size="compact" />
          </Group>
        </Skeleton>
      ) : blocked.isPaused && people.length === 0 ? (
        // The first read waits for the network: a retry can't help.
        <EmptyLine line={BLOCKED_MEMBERS_OFFLINE_BODY} />
      ) : blocked.status === "unavailable" && people.length === 0 ? (
        <ErrorCard
          title={BLOCKED_MEMBERS_ERROR_TITLE}
          onRetry={blocked.retry}
          retrying={blocked.isRetrying}
        />
      ) : people.length === 0 ? (
        <Group>
          <EmptyPlace place="blocked" />
        </Group>
      ) : (
        <Group>
          {people.map((person) => (
            <Row
              key={person.key}
              size="compact"
              // Each one's face, as a member's row reads everywhere else.
              lead={
                person.from === "chapter" ? (
                  <Face
                    size="small"
                    name={person.name}
                    src={person.avatar}
                    tint={avatarTintFor(person.userId)}
                  />
                ) : (
                  <Face size="small" name={person.name} symbol="person" />
                )
              }
              title={person.name}
              meta={
                (person.from === "chapter" ? person.where : person.when) ??
                undefined
              }
              trailing={
                <Button
                  label={CHAT_PAGE_WORDS.unblock}
                  size="small"
                  disabled={asking !== null}
                  onClick={() => setAsking(person)}
                />
              }
            />
          ))}
        </Group>
      )}
      {note ? <Footnote>{note}</Footnote> : null}
      <AskFirst
        open={asking !== null}
        onClose={() => setAsking(null)}
        {...unblock}
      />
    </section>
  );
}
