"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  useSuggestion,
  useSuggestionBoard,
  useSuggestionUpvote,
} from "@repo/hooks/use-suggestions";
import {
  DOCKED_PANELS,
  SUGGESTION_VIEWS,
  SUGGESTION_WORDS as WORDS,
  WEB_ADDRESS_PARAMS,
  type SuggestionView,
} from "@repo/validation";
import {
  closeAddress,
  pushAddress,
  replaceAddress,
} from "@/lib/address/address";
import { CHAT_PATH } from "../shell/pages";
import { useReturnTo } from "../shell/place-address";
import { useWindowForm } from "../shell/use-window-form";
import { cn } from "../ui/cn";
import { useElementWidth } from "../ui/element-width";
import { EmptyPlace, NothingFound } from "@repo/ui/web/empty-place";
import { SearchField } from "@repo/ui/web/field";
import { MoreSentinel } from "../ui/more-sentinel";
import { PaneHeaderFoldContext } from "@repo/ui/web/pane-fold";
import { Pane, PaneBody, usePaneEdge } from "../ui/pane";
import { NewButton, PANE_TIGHT_WIDTH, PaneHeader } from "../ui/pane-header";
import { Group } from "@repo/ui/web/group";
import { ViewSwitch } from "@repo/ui/web/segments";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/web/skeleton";
import { tellAs } from "@repo/ui/web/toast";
import { SuggestionFormPane } from "./suggestion-form";
import { SuggestionPane } from "./suggestion-pane";
import { SuggestionRow } from "./suggestion-row";
import { useSuggestionMenus } from "./use-suggestion-menus";
import { useRouter } from "@repo/ui/web/page-move";

const PARAMS = WEB_ADDRESS_PARAMS.suggestions;
/** Everything that opens beside the list. */
const BESIDE = [PARAMS.suggestion, PARAMS.edit, PARAMS.panel];
const NOTHING_BESIDE = Object.fromEntries(BESIDE.map((name) => [name, null]));

const viewIn = (value: string | null): SuggestionView | null =>
  SUGGESTION_VIEWS.find((view) => view === value) ?? null;

/**
 * Suggestions for Frapp (#8869; `spec/behavior/suggestions.md`): one board
 * every chapter reads, upvotes and comments on. A name shows only inside its
 * own chapter, and to Frapp's team, whose board opens on what it hasn't
 * answered.
 *
 * A suggestion, its Edit and New suggestion open beside the list at their
 * own address, so a link opens them and Back closes them; in a narrow window
 * they take the list's place.
 */
export function SuggestionsPage() {
  const router = useRouter();
  const returnTo = useReturnTo();
  const params = useSearchParams();
  const form = useWindowForm();
  const single = form !== "wide";
  const [typed, setTyped] = useState("");
  const board = useSuggestionBoard(viewIn(params.get(PARAMS.view)), typed);
  const upvote = useSuggestionUpvote(tellAs("suggestions: upvote"));

  const openId = params.get(PARAMS.suggestion);
  const adding = params.get(PARAMS.panel) === DOCKED_PANELS.suggestions.new;
  const opened = useSuggestion(adding ? null : openId);
  const { movedTo } = opened;
  useEffect(() => {
    if (movedTo) replaceAddress({ [PARAMS.suggestion]: movedTo });
  }, [movedTo]);

  const open = (id: string) => {
    const changes = { ...NOTHING_BESIDE, [PARAMS.suggestion]: id };
    if (openId || adding) replaceAddress(changes);
    else pushAddress(changes);
  };
  const close = () => closeAddress(BESIDE);
  const add = () =>
    pushAddress({
      ...NOTHING_BESIDE,
      [PARAMS.panel]: DOCKED_PANELS.suggestions.new,
    });
  const menus = useSuggestionMenus({
    team: board.team,
    onEdit: (id) =>
      pushAddress({
        ...NOTHING_BESIDE,
        [PARAMS.suggestion]: id,
        [PARAMS.edit]: "1",
      }),
    onGone: (id) => {
      if (id === openId) close();
    },
    onMerged: (id, into) => {
      if (id === openId) replaceAddress({ [PARAMS.suggestion]: into });
    },
  });

  const backTo = (onBack: () => void) =>
    single ? { to: WORDS.title, onBack } : undefined;
  const editing =
    params.get(PARAMS.edit) !== null && opened.suggestion?.mine
      ? opened.suggestion
      : null;
  const closeEdit = () => closeAddress([PARAMS.edit]);
  const beside = adding ? (
    <SuggestionFormPane
      key="new"
      editing={null}
      back={backTo(close)}
      onClose={close}
      onSaved={open}
      onOpen={open}
      onUpvote={upvote}
    />
  ) : editing ? (
    <SuggestionFormPane
      key={`edit:${editing.id}`}
      editing={editing}
      back={backTo(closeEdit)}
      onClose={closeEdit}
      onSaved={closeEdit}
      onOpen={open}
      onUpvote={upvote}
    />
  ) : openId ? (
    <SuggestionPane
      key={openId}
      opened={opened}
      team={board.team}
      back={backTo(close)}
      onClose={close}
      onUpvote={upvote}
      cardMenu={menus.cardMenu}
      commentMenu={menus.commentMenu}
    />
  ) : null;

  return (
    <>
      {menus.dialogs}
      {single && beside ? null : (
        <Pane>
          <PaneHeader
            title={form === "rail" ? WORDS.titleShort : WORDS.title}
            action={<NewButton thing="suggestion" onClick={add} />}
            onClose={() => router.push(returnTo(CHAT_PATH))}
          />
          <Board
            board={board}
            typed={typed}
            onType={setTyped}
            openId={adding ? null : openId}
            menuFor={menus.cardMenu}
            onOpen={open}
            onAdd={add}
            onUpvote={upvote}
          />
        </Pane>
      )}
      {beside}
    </>
  );
}

/** The views and the search over the list, which scrolls under them. */
function Board({
  board,
  typed,
  onType,
  openId,
  menuFor,
  onOpen,
  onAdd,
  onUpvote,
}: {
  board: ReturnType<typeof useSuggestionBoard>;
  typed: string;
  onType: (typed: string) => void;
  openId: string | null;
  menuFor: ReturnType<typeof useSuggestionMenus>["cardMenu"];
  onOpen: (id: string) => void;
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
                replaceAddress({ [PARAMS.view]: next });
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
                  onOpen={() => onOpen(card.id)}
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
