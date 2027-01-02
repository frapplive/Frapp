"use client";

import { useEffect } from "react";
import {
  useSuggestion,
  useSuggestionUpvote,
} from "@repo/hooks/use-suggestions";
import {
  usePathname,
  useRouter,
  useSearchParams,
} from "@repo/ui/web/page-move";
import { tellAs } from "@repo/ui/web/toast";
import {
  suggestionPath,
  SUGGESTION_WORDS as WORDS,
  WEB_ADDRESS_PARAMS,
} from "@repo/validation";
import { recordAt } from "../shell/opens-as";
import { OpeningForm, useLeaveUnopened } from "../shell/opening-form";
import { useAddress } from "../shell/use-address";
import { SuggestionFormPane } from "./suggestion-form";
import { SuggestionPane } from "./suggestion-pane";
import { useSuggestionMenus } from "./use-suggestion-menus";

const PARAMS = WEB_ADDRESS_PARAMS.suggestions;

/**
 * What the suggestions board opens over a page (`shell/opens-as.ts`): a
 * suggestion, Edit on your own, and New suggestion.
 */
export function SuggestionRecord() {
  const params = useSearchParams();
  const record = recordAt(`${usePathname()}?${params}`);
  const id = record?.id ?? "";
  switch (record?.kind) {
    case "suggestion":
      return <OpenSuggestion key={id} id={id} />;
    case "edit-suggestion":
      return <EditSuggestion key={id} id={id} />;
    case "new-suggestion":
      return <NewSuggestion />;
    default:
      return null;
  }
}

const useUpvote = () => useSuggestionUpvote(tellAs("suggestions: upvote"));

function OpenSuggestion({ id }: { id: string }) {
  const { push, replace, finish } = useAddress();
  const opened = useSuggestion(id);
  const { card, movedTo } = opened;
  useEffect(() => {
    if (movedTo) replace({ [PARAMS.suggestion]: movedTo });
  }, [movedTo, replace]);
  // Only Frapp's team is told how many chapters.
  const team = card !== null && card.upvote_chapters !== null;
  const menus = useSuggestionMenus({
    team,
    onEdit: () => push({ [PARAMS.edit]: "1" }),
    onGone: () => finish(),
    onMerged: (_, into) => replace({ [PARAMS.suggestion]: into }),
  });
  return (
    <>
      <SuggestionPane
        opened={opened}
        team={team}
        onUpvote={useUpvote()}
        cardMenu={menus.cardMenu}
        commentMenu={menus.commentMenu}
      />
      {menus.dialogs}
    </>
  );
}

function EditSuggestion({ id }: { id: string }) {
  const { finish } = useAddress();
  const { suggestion, read, gone } = useSuggestion(id);
  useLeaveUnopened(
    suggestion
      ? !suggestion.mine
      : gone
        ? WORDS.gone
        : read.isError
          ? WORDS.oneFailed
          : null,
  );
  const onUpvote = useUpvote();
  return suggestion?.mine ? (
    <SuggestionFormPane
      editing={suggestion}
      onSaved={() => finish()}
      onUpvote={onUpvote}
    />
  ) : (
    <OpeningForm heading={WORDS.edit} />
  );
}

function NewSuggestion() {
  const router = useRouter();
  return (
    <SuggestionFormPane
      editing={null}
      onSaved={(id) => router.replace(suggestionPath(id))}
      onUpvote={useUpvote()}
    />
  );
}
