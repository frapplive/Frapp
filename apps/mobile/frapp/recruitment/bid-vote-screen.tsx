import { useEffect, useRef, useState } from "react";
import { ScrollView, StyleSheet, Text } from "react-native";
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
import { color, size, space, text } from "@repo/theme/phone";
import type { BarAsks } from "@repo/ui/phone/bar-asks";
import { Button } from "@repo/ui/phone/button";
import { Dialog } from "@repo/ui/phone/dialog";
import { AtInset } from "@repo/ui/phone/edge";
import { Header } from "../ui/header";
import type { MenuEntry } from "@repo/ui/phone/menu";
import { Row } from "@repo/ui/phone/row";
import { useSays } from "@repo/ui/phone/says";
import { Screen } from "../ui/screen";
import { Sheet, SheetList } from "@repo/ui/phone/sheet";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonTicket } from "@repo/ui/phone/skeleton";
import { Symbol, type SymbolName } from "@repo/ui/phone/symbol";
import { clearFailure, tellAs } from "@repo/ui/phone/toast";
import { BidVoteList } from "./bid-vote-list";
import { BidVoteNamesSheet } from "./bid-vote-names-sheet";
import {
  BidVoteFoot,
  BidVoteStage,
  BidVoteTop,
  bidVoteBarActions,
} from "./bid-vote-stage";

const FAILURE = "bid-vote-screen: line";
const tell = tellAs(FAILURE);
const untell = () => clearFailure(FAILURE);

/**
 * The chapter's vote on bids (#7674, `spec/behavior/rush.md` § Voting on
 * bids), at `/bid-vote?vote=<id>`: one person at a time, in the room or for a
 * vote that stays open, then everybody in a list. Whoever may answer or
 * runs votes can open it, from a push, Needs you, or the card at the top of
 * Recruitment; it needs no way into Recruitment itself. An address with no
 * vote in it (`voteId` is `null`) reads as a vote that is gone.
 *
 * What it draws is `rushBidVoteView`'s, the same as web's page. A runner's
 * actions are here in the phone's places: the bar while voting is open, the
 * answers' own place once it is over, and the top's menu for ending it.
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
    untell,
    attach: attachBidVote,
    onScreen: focused,
  });
  const { view } = page;
  if (!view || moduleOff) {
    return (
      <Screen header={<Header title={WORDS.title} />}>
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
            <SkeletonTicket next />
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

/** Each control's symbol, where the bar has no room for its words. */
const BID_VOTE_SYMBOLS: Record<RushBidVoteAction["key"], SymbolName> = {
  open: "vote",
  close: "lock",
  next: "goTo",
  skip: "goTo",
  again: "repeat",
  extend: "time",
  end: "done",
};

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

  const { stage } = view;
  const { answer, ask: take, asked } = page;
  useSays(
    stage
      ? [view.title, stage.name, stage.outcome?.word].filter(Boolean).join(", ")
      : view.heading.title,
  );
  const scrollRef = useRef<ScrollView>(null);
  const stageKey = stage?.key;
  // Whoever is up next is read from their name down.
  useEffect(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [stageKey]);
  const inBar = bidVoteBarActions(view);
  const [main, ...options] = inBar;
  // A list's lesser action is under it: the two are one question's answers.
  const under = view.layout === "list" ? view.actions.slice(1) : [];
  // Ending is the menu's.
  const inMenu = view.headerAction ? [view.headerAction] : [];
  const more: MenuEntry[] = inMenu.map((action) => ({
    label: action.label,
    track: `Bid vote: ${action.key}`,
    icon: action.key === "close" ? "lock" : "unavailable",
    detail: action.why ?? undefined,
    disabled: action.disabled,
    onSelect: () => take(action),
  }));
  const bar: BarAsks = {
    main: main
      ? {
          label: main.label,
          track: `Bid vote: ${main.key}`,
          unmet: main.why,
          pending: main.disabled && main.why === null,
          onPress: () => take(main),
        }
      : null,
    options: options.map((action) => ({
      label: action.label,
      symbol: BID_VOTE_SYMBOLS[action.key],
      track: `Bid vote: ${action.key}`,
      unmet: action.why,
      pending: action.disabled && action.why === null,
      onPress: () => take(action),
    })),
  };

  return (
    <>
      <Screen
        refreshable
        scrollRef={scrollRef}
        header={
          stage ? (
            <BidVoteTop
              view={view}
              more={more}
              onNames={() => setListing(true)}
            />
          ) : (
            <Header
              title={view.heading.title}
              line={view.heading.line ?? undefined}
              thing={WORDS.title}
              more={more}
            />
          )
        }
        // Voting takes the whole screen, until a runner has something to do.
        bar={stage && view.running && inBar.length === 0 ? null : bar}
        foot={
          stage ? (
            <BidVoteFoot
              view={view}
              name={stage}
              onAnswer={(choice) => answer(stage, choice)}
              onAction={take}
            />
          ) : null
        }
      >
        {stage ? (
          <BidVoteStage
            view={view}
            name={stage}
            onNames={() => setNamesOf(stage.nameId)}
          />
        ) : (
          <>
            <BidVoteList
              names={view.names}
              onAnswer={answer}
              onNames={setNamesOf}
            />
            {under.length > 0 ? (
              <AtInset style={styles.under}>
                {under.map((action) => (
                  <Button
                    key={action.key}
                    label={action.label}
                    track={`Bid vote: ${action.key}`}
                    unmet={action.why}
                    pending={action.disabled && action.why === null}
                    onPress={() => take(action)}
                  />
                ))}
              </AtInset>
            ) : null}
          </>
        )}
      </Screen>
      <NameList
        open={listing && view.steps !== null}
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
            <Button label={CONTROL_WORDS.cancel} onPress={page.cancel} />
            <Button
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
 * Everybody in the vote, from its title: where each name stands, and the way
 * to one passed over or answered already, as web's list beside the stage.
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
      title={WORDS.everybody}
      edge="flush"
    >
      <SheetList opensAt={names.findIndex(({ nameId }) => nameId === shown)}>
        {names.map((name) => (
          <Row
            key={name.nameId}
            size="compact"
            wrap
            lead={<Text style={styles.number}>{name.number}</Text>}
            title={name.name}
            label={name.standing.spoken}
            track="Bid vote: name"
            current={name.nameId === shown}
            trailing={standing(name.standing)}
            onOpen={() => onLook(name.nameId)}
          />
        ))}
      </SheetList>
    </Sheet>
  );
}

/** At the end of a name's row: a check, a dash, or a word ("Voting"). */
function standing({ mark, word }: RushBidVoteNameView["standing"]) {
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
  under: { alignItems: "flex-end", paddingTop: space[3] },
  number: {
    ...text("label"),
    color: color.textMuted,
    minWidth: size.icon,
    textAlign: "right",
    fontVariant: ["tabular-nums"],
  },
  word: { ...text("meta"), color: color.textMuted },
});
