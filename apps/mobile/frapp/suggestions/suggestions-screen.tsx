import { useCallback, useState } from "react";
import { useIsFocused } from "expo-router";
import { suggestionsEmptyLine } from "@repo/hooks/suggestions-board";
import {
  useSuggestionBoard,
  useSuggestionUpvote,
} from "@repo/hooks/use-suggestions";
import {
  SUGGESTION_WORDS as WORDS,
  type SuggestionView,
} from "@repo/validation";
import { useBackToClose } from "@/lib/back-to-close";
import type { ScreenScroll } from "@/lib/screen-scroll";
import { editSuggestionPath, suggestionScreenPath } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { ActionBar } from "../ui/action-bar";
import { IconButton } from "../ui/button";
import { SearchField } from "../ui/field";
import { Header } from "../ui/header";
import { Group } from "../ui/row";
import { Screen } from "../ui/screen";
import { LinkButton } from "../ui/section-header";
import { ViewSwitch } from "../ui/segments";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { tellAs } from "../ui/toast";
import { SuggestionFormSheet } from "./suggestion-form-sheet";
import { SuggestionRow } from "./suggestion-row";
import { useSuggestionMenus } from "./use-suggestion-menus";

const TELL_UPVOTE = tellAs("suggestions: upvote");

/**
 * Suggestions for Frapp on the phone (#8869; `spec/behavior/suggestions.md`),
 * web's `suggestions-page.tsx` on the same reads: one board every chapter
 * reads, upvotes and comments on, pushed from your own menu. A row pushes
 * the suggestion; New suggestion is a sheet over the list.
 */
export function SuggestionsScreen() {
  const nav = useShellNav();
  const focused = useIsFocused();
  const [chosen, setChosen] = useState<SuggestionView | null>(null);
  /** What is typed in the search, or null while it is shut. */
  const [typed, setTyped] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const board = useSuggestionBoard(chosen, typed ?? "");
  const upvote = useSuggestionUpvote(TELL_UPVOTE);
  const { read, items, view, query, total, turning } = board;
  const {
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError: moreFailed,
    fetchNextPage,
  } = read;

  const open = (id: string) => nav(suggestionScreenPath(id));
  /** From New suggestion to the one just posted, or one already there. */
  const leaveFor = (id: string) => {
    setAdding(false);
    open(id);
  };
  const shutSearch = useCallback(() => setTyped(null), []);
  // Android's back shuts the search first, as the header's arrow does.
  useBackToClose(focused && typed !== null, shutSearch);
  const menus = useSuggestionMenus({
    team: board.team,
    onEdit: (id) => nav(editSuggestionPath(id)),
    onGone: () => undefined,
    onMerged: () => undefined,
  });

  // The first day: nothing to sort or search.
  const bare =
    !read.isPending && !read.isError && total === 0 && typed === null;
  const loadMore = ({ y, viewport, content }: ScreenScroll) => {
    if (!hasNextPage || isFetchingNextPage || moreFailed) return;
    if (content - y - viewport < viewport) void fetchNextPage();
  };

  return (
    <>
      <Screen
        refreshable
        keep={`suggestions:${view}`}
        onScroll={loadMore}
        bar={
          <ActionBar
            main={{
              label: WORDS.add,
              symbol: "plus",
              onPress: () => setAdding(true),
            }}
          />
        }
        header={
          <Header
            lead="back"
            title={WORDS.titleShort}
            onLead={typed === null ? undefined : shutSearch}
            field={
              typed === null ? undefined : (
                <SearchField
                  autoFocus
                  onWash
                  value={typed}
                  onChange={setTyped}
                  placeholder={WORDS.search(total)}
                />
              )
            }
            search={
              bare || typed !== null ? undefined : (
                <IconButton
                  symbol="search"
                  surface="glass"
                  label={WORDS.search(0)}
                  track="Search suggestions"
                  onPress={() => setTyped("")}
                />
              )
            }
            views={
              bare || typed !== null ? undefined : (
                <ViewSwitch
                  label={WORDS.title}
                  track="Suggestion views"
                  // No count: beside it "Unanswered" would be cut short.
                  views={board.views.map(({ value, label }) => ({
                    value,
                    label,
                  }))}
                  value={view}
                  onChange={setChosen}
                />
              )
            }
          />
        }
      >
        {read.isPending || turning ? (
          <Skeleton label={WORDS.loading}>
            <SkeletonRow lead="thing" />
            <SkeletonRow lead="thing" width="long" />
            <SkeletonRow lead="thing" />
            <SkeletonRow lead="thing" width="long" />
            <SkeletonRow lead="thing" />
          </Skeleton>
        ) : read.isError && items.length === 0 ? (
          <ErrorCard
            title={WORDS.loadFailed}
            error={read.error}
            retrying={read.isFetching}
            onRetry={() => void read.refetch()}
          />
        ) : items.length === 0 ? (
          <EmptyLine
            line={suggestionsEmptyLine(view, query)}
            action={
              total === 0 ? (
                <LinkButton
                  label={WORDS.first}
                  onPress={() => setAdding(true)}
                />
              ) : undefined
            }
          />
        ) : (
          <>
            <Group>
              {items.map((card) => (
                <SuggestionRow
                  key={card.id}
                  card={card}
                  menu={menus.cardMenu(card)}
                  onOpen={() => open(card.id)}
                  onUpvote={upvote}
                />
              ))}
            </Group>
            {moreFailed ? (
              <ErrorCard
                title={WORDS.loadFailed}
                error={read.error}
                retrying={isFetchingNextPage}
                onRetry={() => void fetchNextPage()}
              />
            ) : null}
          </>
        )}
      </Screen>
      {menus.dialogs}
      {adding ? (
        <SuggestionFormSheet
          editing={null}
          onClose={() => setAdding(false)}
          onSaved={leaveFor}
          onOpen={leaveFor}
          onUpvote={upvote}
        />
      ) : null}
    </>
  );
}
