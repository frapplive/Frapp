import { useState } from "react";
import { StyleSheet, Text } from "react-native";
import { useIsFocused } from "expo-router";
import { useKeepAwake } from "expo-keep-awake";
import { RUSH_BOARD_WORDS, useCurrentChapter } from "@repo/hooks";
import type {
  RushBidVoteAction,
  RushBidVoteNameView,
  RushBidVoteView,
} from "@repo/hooks/rush-bid-vote";
import { RUSH_BID_VOTE_WORDS as WORDS } from "@repo/hooks/rush-bid-vote-words";
import {
  useRushBidVotePage,
  type RushBidVotePage,
} from "@repo/hooks/use-rush-bid-vote";
import { memberViewVocabulary, vocab } from "@repo/org-archetypes";
import { CONTROL_WORDS } from "@repo/validation";
import { attachBidVote } from "@/lib/notifications/use-bid-vote-live";
import { useChapterModules, usePaidWriteHold } from "../chat/chapter-modules";
import { color, size, text } from "../theme";
import { ActionBar } from "../ui/action-bar";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Header } from "../ui/header";
import type { MenuEntry } from "../ui/menu";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { Sheet, SheetList } from "../ui/sheet";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { Symbol } from "../ui/symbol";
import { clearFailure, tellAs } from "../ui/toast";
import { BidVoteList } from "./bid-vote-list";
import { BidVoteNamesSheet } from "./bid-vote-names-sheet";
import {
  BidVoteStage,
  bidVoteBarActions,
  type TakeBidVoteAction,
} from "./bid-vote-stage";

const FAILURE = "bid-vote-screen: line";
const tell = tellAs(FAILURE);

/**
 * The chapter's vote on bids (#7674, `spec/behavior/rush.md` § Voting on
 * bids), at `/bid-vote?vote=<id>`: one name filling the screen in the room,
 * or every name in a list for a vote that stays open. Whoever may answer or
 * runs votes can open it, from a push, Needs you, or the row at the top of
 * Recruitment; it needs no way into Recruitment itself. An address with no
 * vote in it (`voteId` is `null`) reads as a vote that is gone.
 *
 * What it draws is `rushBidVoteView`'s, the same as web's page. A runner's
 * actions are here in the phone's places: the action bar for what the moment
 * is for, the header's menu for ending it.
 */
export function BidVoteScreen({ voteId }: { voteId: string | null }) {
  const focused = useIsFocused();
  const chapter = useCurrentChapter();
  const term = vocab("recruitment", memberViewVocabulary(chapter.data));
  const modules = useChapterModules();
  const moduleOff = modules.status === "ready" && !modules.isEnabled("rush");
  const page = useRushBidVotePage({
    voteId: moduleOff ? null : voteId,
    tell,
    attach: attachBidVote,
    onScreen: focused,
  });
  const { view } = page;
  if (!view || moduleOff) {
    return (
      <Screen header={<Header lead="back" title={WORDS.title} />}>
        {modules.status === "offline" || modules.status === "error" ? (
          <ErrorCard
            title={RUSH_BOARD_WORDS.cantOpen(term)}
            onRetry={modules.retry}
          />
        ) : moduleOff ? (
          <EmptyLine line={RUSH_BOARD_WORDS.off(term)} />
        ) : page.state === "failed" ? (
          <ErrorCard title={WORDS.failed.load} onRetry={page.tryAgain} />
        ) : page.state === "missing" ? (
          <EmptyLine line={WORDS.unavailable} />
        ) : (
          <Skeleton label={WORDS.title}>
            <Group>
              <SkeletonRow />
              <SkeletonRow width="short" />
              <SkeletonRow />
            </Group>
          </Skeleton>
        )}
      </Screen>
    );
  }
  return (
    <>
      {focused && view.running && view.mode === "room" ? <StaysAwake /> : null}
      <Vote view={view} page={page} />
    </>
  );
}

/** The room waits on whoever's phone went to sleep before the next name. */
function StaysAwake() {
  useKeepAwake("bid-vote", { suppressDeactivateWarnings: true });
  return null;
}

function Vote({
  view: drawn,
  page,
}: {
  view: RushBidVoteView;
  page: RushBidVotePage;
}) {
  const { hold } = usePaidWriteHold();
  const view = hold === null ? drawn : heldBack(drawn, hold);
  const [namesOf, setNamesOf] = useState<string | null>(null);
  const [listing, setListing] = useState(false);

  // What failed is over once somebody presses again.
  const take: TakeBidVoteAction = (action) => {
    clearFailure(FAILURE);
    page.ask(action);
  };
  const answer: RushBidVotePage["answer"] = (name, choice) => {
    clearFailure(FAILURE);
    page.answer(name, choice);
  };
  const { stage } = view;
  const { asked } = page;
  const bar = bidVoteBarActions(view);
  const [main, ...options] = bar;
  // Ending is the menu's, on a list as in the room.
  const inMenu = [
    view.headerAction,
    ...(view.layout === "list" ? view.actions.slice(1) : []),
  ].filter((action) => action !== null);
  const more: MenuEntry[] = inMenu.map((action) => ({
    label: action.label,
    track: `Bid vote: ${action.key}`,
    icon: action.key === "close" ? "lock" : "unavailable",
    detail: action.why ?? undefined,
    disabled: action.disabled,
    onSelect: () => take(action),
  }));
  const body =
    view.layout === "list" ? (
      <BidVoteList view={view} onAnswer={answer} onNames={setNamesOf} />
    ) : stage ? (
      <BidVoteStage
        key={stage.key}
        view={view}
        name={stage}
        onAnswer={(choice) => answer(stage, choice)}
        onAction={take}
        onNames={() => setNamesOf(stage.nameId)}
      />
    ) : (
      <EmptyLine line={WORDS.noNames} />
    );

  return (
    <>
      <Screen
        refreshable
        header={
          view.layout === "list" ? (
            <Header
              lead="back"
              title={view.titleLine}
              thing={WORDS.title}
              more={more}
            />
          ) : (
            <Header
              lead="close"
              title={view.titleLine}
              thing={WORDS.title}
              onTitle={view.rail ? () => setListing(true) : undefined}
              titleLabel={WORDS.bidReady}
              more={more}
            />
          )
        }
        bar={
          main ? (
            <ActionBar
              main={{
                label: main.label,
                track: `Bid vote: ${main.key}`,
                unmet: main.why,
                pending: main.disabled && main.why === null,
                onPress: () => take(main),
              }}
              options={options.map((action) => (
                <Button
                  key={action.key}
                  label={action.label}
                  track={`Bid vote: ${action.key}`}
                  unmet={action.why}
                  pending={action.disabled && action.why === null}
                  onPress={() => take(action)}
                />
              ))}
            />
          ) : undefined
        }
      >
        {body}
      </Screen>
      <NameList
        open={listing && view.rail}
        onClose={() => setListing(false)}
        names={view.names}
        shown={stage?.nameId ?? null}
        onLook={(nameId) => {
          setListing(false);
          page.look(nameId);
        }}
      />
      <BidVoteNamesSheet
        of={
          view.names.find(
            (name) => name.nameId === namesOf && name.opensNames,
          ) ?? null
        }
        onClose={() => setNamesOf(null)}
      />
      <Dialog
        open={asked !== null}
        onClose={page.cancel}
        title={asked?.confirm.title ?? ""}
        line={asked?.confirm.body}
        track="Bid vote: confirm"
        actions={
          <>
            <Button
              size="base"
              label={CONTROL_WORDS.cancel}
              onPress={page.cancel}
            />
            <Button
              size="base"
              variant="danger"
              label={asked?.confirm.action ?? ""}
              track={`Bid vote: ${asked?.key} confirmed`}
              unmet={hold ?? asked?.why}
              pending={asked?.disabled && asked.why === null}
              onPress={page.confirm}
            />
          </>
        }
      />
    </>
  );
}

/** The vote with every runner's control greyed, and why. */
function heldBack(view: RushBidVoteView, why: string): RushBidVoteView {
  const held = (action: RushBidVoteAction) => ({
    ...action,
    disabled: true,
    why,
  });
  return {
    ...view,
    headerAction: view.headerAction && held(view.headerAction),
    actions: view.actions.map(held),
  };
}

/**
 * Everybody in a vote in the room, from its title: where each name stands,
 * and the way to one that was passed over, as web's list beside the stage.
 * It opens with the name on the stage in view.
 */
function NameList({
  open,
  onClose,
  names,
  shown,
  onLook,
}: {
  open: boolean;
  onClose: () => void;
  names: readonly RushBidVoteNameView[];
  /** The name on the stage. */
  shown: string | null;
  onLook: (nameId: string) => void;
}) {
  return (
    <Sheet
      scrolls={false}
      open={open}
      onClose={onClose}
      title={WORDS.bidReady}
      edge="flush"
    >
      <SheetList opensAt={names.findIndex(({ nameId }) => nameId === shown)}>
        {names.map((name) => (
          <Row
            key={name.nameId}
            size="compact"
            lead={<Text style={styles.number}>{name.number}</Text>}
            title={name.name}
            label={name.rail.spoken}
            track="Bid vote: name"
            current={name.nameId === shown}
            trailing={standing(name.rail)}
            onOpen={() => onLook(name.nameId)}
          />
        ))}
      </SheetList>
    </Sheet>
  );
}

/** At the end of a name's row: a check, a dash, or a word ("Voting"). */
function standing({ mark, word }: RushBidVoteNameView["rail"]) {
  if (mark) {
    return mark === "passed" ? (
      <Symbol name="check" size="small" tint={color.ok} />
    ) : (
      <Symbol name="minus" size="small" tint={color.textMuted} />
    );
  }
  return word ? <Text style={styles.word}>{word}</Text> : null;
}

const styles = StyleSheet.create({
  number: {
    ...text("label"),
    color: color.textMuted,
    minWidth: size.icon,
    textAlign: "right",
    fontVariant: ["tabular-nums"],
  },
  word: { ...text("meta"), color: color.textMuted },
});
