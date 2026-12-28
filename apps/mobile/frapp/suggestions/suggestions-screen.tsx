import { useState } from "react";
import {
  useSuggestionBoard,
  useSuggestionUpvote,
} from "@repo/hooks/use-suggestions";
import {
  SUGGESTION_WORDS as WORDS,
  type SuggestionView,
} from "@repo/validation";
import type { ScreenScroll } from "@/lib/screen-scroll";
import { editSuggestionPath, suggestionScreenPath } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { EmptyPlace, NothingFound } from "@repo/ui/phone/empty-place";
import { Header } from "../ui/header";
import { Group } from "@repo/ui/phone/group";
import { Screen } from "../ui/screen";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";
import { tellAs } from "@repo/ui/phone/toast";
import { SuggestionFormSheet } from "./suggestion-form-sheet";
import { SuggestionRow } from "./suggestion-row";
import { ViewWord } from "@repo/ui/phone/view-word";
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
  const [chosen, setChosen] = useState<SuggestionView | null>(null);
  const [typed, setTyped] = useState("");
  const [adding, setAdding] = useState(false);
  const board = useSuggestionBoard(chosen, typed);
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
  const menus = useSuggestionMenus({
    team: board.team,
    onEdit: (id) => nav(editSuggestionPath(id)),
    onGone: () => undefined,
    onMerged: () => undefined,
  });

  // The first day: nothing to sort or search.
  const bare = !read.isPending && !read.isError && total === 0 && typed === "";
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
          // The empty place's own button makes the first one.
          bare
            ? undefined
            : {
                main: {
                  label: WORDS.add,
                  symbol: "plus",
                  onPress: () => setAdding(true),
                },
                search: {
                  value: typed,
                  onChange: setTyped,
                  placeholder: WORDS.search(total),
                },
              }
        }
        header={
          <Header
            title={WORDS.titleShort}
            picture="suggestionBox"
            view={
              bare || typed !== "" ? undefined : (
                <ViewWord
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
          query ? (
            <NothingFound query={query} onClear={() => setTyped("")} />
          ) : view === "unanswered" && !bare ? (
            <EmptyLine line={WORDS.noneUnanswered} />
          ) : (
            <EmptyPlace place="suggestions" onAdd={() => setAdding(true)} />
          )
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
