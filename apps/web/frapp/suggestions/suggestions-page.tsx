"use client";

import { useState } from "react";
import {
  useSuggestionBoard,
  useSuggestionUpvote,
} from "@repo/hooks/use-suggestions";
import {
  DOCKED_PANELS,
  suggestionPath,
  SUGGESTION_VIEWS,
  SUGGESTION_WORDS as WORDS,
  WEB_ADDRESS_PARAMS,
  type SuggestionView,
} from "@repo/validation";
import { addressWith } from "@/lib/address/address";
import { useListSteps } from "../shell/list-steps";
import { PAGE_PATHS } from "../shell/pages";
import {
  isOpenNow,
  showInstead,
  useAddress,
  useOpenId,
} from "../shell/use-address";
import { useWindowForm } from "../shell/use-window-form";
import { cn } from "../ui/cn";
import { useElementWidth } from "../ui/element-width";
import { EmptyPlace, NothingFound } from "@repo/ui/web/empty-place";
import { SearchField } from "@repo/ui/web/field";
import { MoreSentinel } from "../ui/more-sentinel";
import { PaneHeaderFoldContext } from "@repo/ui/web/pane-fold";
import { Pane, PaneBody, usePaneEdge } from "../ui/pane";
import { usePaneFrame } from "../ui/pane-frame";
import { NewButton, PANE_TIGHT_WIDTH, PaneHeader } from "../ui/pane-header";
import { Group } from "@repo/ui/web/group";
import { ViewSwitch } from "@repo/ui/web/segments";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/web/skeleton";
import { tellAs } from "@repo/ui/web/toast";
import { SuggestionRow } from "./suggestion-row";
import { useSuggestionMenus } from "./use-suggestion-menus";
import { useRouter, useSearchParams } from "@repo/ui/web/page-move";

const PARAMS = WEB_ADDRESS_PARAMS.suggestions;
/** What its rows open, for Up and Down through them. */
const ROWS_OPEN = ["suggestion"] as const;
const NEW_SUGGESTION_ADDRESS = addressWith(PAGE_PATHS.suggestions, {
  [PARAMS.panel]: DOCKED_PANELS.suggestions.new,
});

const viewIn = (value: string | null): SuggestionView | null =>
  SUGGESTION_VIEWS.find((view) => view === value) ?? null;

/**
 * Suggestions for Frapp (#8869; `spec/behavior/suggestions.md`): one board
 * every chapter reads, upvotes and comments on. A name shows only inside its
 * own chapter, and to Frapp's team, whose board opens on what it hasn't
 * answered. A suggestion, its Edit and New suggestion open over it
 * (`suggestion-record.tsx`).
 */
export function SuggestionsPage() {
  const router = useRouter();
  const frame = usePaneFrame();
  const { replace } = useAddress();
  const asked = viewIn(useSearchParams().get(PARAMS.view));
  const [typed, setTyped] = useState("");
  const board = useSuggestionBoard(asked, typed);
  const upvote = useSuggestionUpvote(tellAs("suggestions: upvote"));
  const openId = useOpenId("suggestion");
  const steps = useListSteps(ROWS_OPEN);
  const add = () => router.push(NEW_SUGGESTION_ADDRESS);
  const menus = useSuggestionMenus({
    team: board.team,
    onEdit: (id) =>
      router.push(addressWith(suggestionPath(id), { [PARAMS.edit]: "1" })),
    onGone: (id) => {
      if (isOpenNow(suggestionPath(id))) frame?.onClearSide();
    },
    onMerged: (id, into) => {
      if (isOpenNow(suggestionPath(id))) showInstead(suggestionPath(into));
    },
  });

  return (
    <>
      {menus.dialogs}
      <Pane {...steps}>
        <PaneHeader
          title={useWindowForm() === "rail" ? WORDS.titleShort : WORDS.title}
          action={<NewButton thing="suggestion" onClick={add} />}
        />
        <Board
          board={board}
          typed={typed}
          onType={setTyped}
          onView={(view) => replace({ [PARAMS.view]: view })}
          openId={openId}
          menuFor={menus.cardMenu}
          onAdd={add}
          onUpvote={upvote}
        />
      </Pane>
    </>
  );
}

/** The views and the search over the list, which scrolls under them. */
function Board({
  board,
  typed,
  onType,
  onView,
  openId,
  menuFor,
  onAdd,
  onUpvote,
}: {
  board: ReturnType<typeof useSuggestionBoard>;
  typed: string;
  onType: (typed: string) => void;
  onView: (view: SuggestionView) => void;
  openId: string | null;
  menuFor: ReturnType<typeof useSuggestionMenus>["cardMenu"];
  onAdd: () => void;
  onUpvote: ReturnType<typeof useSuggestionUpvote>;
}) {
  const { read, items, view, views, query, total, turning } = board;
  const edgeClass = usePaneEdge();
  const { ref, width } = useElementWidth<HTMLDivElement>();
  const tight = width !== null && width < PANE_TIGHT_WIDTH;
  // The first day: nothing to sort or search.
  const bare = !read.isPending && !read.isError && total === 0 && !typed;
  const { isFetchNextPageError: moreFailed, fetchNextPage } = read;
  return (
    <>
      <div
        ref={ref}
        className={cn(
          "fr:flex fr:shrink-0 fr:gap-3 fr:pb-4",
          tight ? "fr:flex-col" : "fr:items-center fr:justify-between",
          edgeClass,
          bare && "fr:hidden",
        )}
      >
        <PaneHeaderFoldContext
          // Four views, for Frapp's team, are wider than a phone's window.
          value={tight && views.length > 3 ? "narrow" : "wide"}
        >
          <div className="fr:flex fr:shrink-0 fr:self-start">
            <ViewSwitch
              label={WORDS.title}
              none={WORDS.allViews}
              track="Suggestion views"
              views={views}
              // A search is over all of them, so none is held; one pressed ends it.
              value={typed.trim() ? null : view}
              onChange={(next) => {
                onType("");
                onView(next);
              }}
            />
          </div>
        </PaneHeaderFoldContext>
        <div className={tight ? undefined : "fr:w-sidebar"}>
          <SearchField
            size="base"
            value={typed}
            onChange={onType}
            placeholder={WORDS.search(total)}
          />
        </div>
      </div>
      <PaneBody keep={`suggestions:${view}`} className="fr:gap-3">
        {read.isPending || turning ? (
          <Skeleton label={WORDS.loading}>
            <Group>
              {["medium", "long", "medium", "long", "medium"].map(
                (row, index) => (
                  <SkeletonRow
                    key={index}
                    lead="thing"
                    width={row as "medium" | "long"}
                  />
                ),
              )}
            </Group>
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
            <NothingFound query={query} onClear={() => onType("")} />
          ) : view === "unanswered" && !bare ? (
            <EmptyLine line={WORDS.noneUnanswered} />
          ) : (
            <EmptyPlace place="suggestions" onAdd={onAdd} />
          )
        ) : (
          <>
            <Group>
              {items.map((card) => (
                <SuggestionRow
                  key={card.id}
                  card={card}
                  current={card.id === openId}
                  tight={tight}
                  menu={() => menuFor(card)}
                  onUpvote={onUpvote}
                />
              ))}
            </Group>
            {moreFailed ? (
              <ErrorCard
                title={WORDS.loadFailed}
                error={read.error}
                retrying={read.isFetchingNextPage}
                onRetry={() => void fetchNextPage()}
              />
            ) : read.hasNextPage ? (
              <MoreSentinel
                key={items.length}
                onReach={() => void fetchNextPage()}
              />
            ) : null}
          </>
        )}
      </PaneBody>
    </>
  );
}
