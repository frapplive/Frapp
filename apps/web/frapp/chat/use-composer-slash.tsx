"use client";

import {
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import type { ComposerTarget } from "@repo/chat-core/composer-target";
import type {
  DispatchChoice,
  DispatchChoices,
  ResolveMember,
} from "@repo/chat-core/dispatch";
import type { SlashCommand } from "@repo/chat-core/integrations";
import {
  slashListQuery,
  slashListRows,
  slashRefusal,
  type SlashGate,
  type SlashRunFailure,
} from "@repo/chat-core/slash-step";
import type { useComposerState } from "@repo/hooks/use-composer";
import { SLASH_WORDS } from "@repo/validation";
import {
  SuggestList,
  suggestRowId,
  suggestStep,
} from "@repo/ui/web/suggest-list";
import { errorToast } from "@repo/ui/web/toast";
import type { useMentionList } from "./use-mention-list";

/**
 * A channel's slash commands (#7873): what gates them, who `@member` names,
 * and running one. The run answers with why it didn't go (and, when it named
 * several prospects, which to pick from), or `null` once it ran (a line that
 * stays, for a write that went with something lost, is the host's to show).
 */
export type ComposerSlash = {
  gate: SlashGate;
  resolveMember: ResolveMember;
  run: (command: SlashCommand, args: string) => Promise<SlashRunFailure | null>;
};

/**
 * Slash commands in the message box (#7873): the `/` list over the field and
 * the choices of a command that named several prospects (#5985), the keys
 * each has while open, and running one. What a typed command does is
 * `slash-step`'s, in `@repo/chat-core`.
 */
export function useComposerSlash({
  slash,
  target,
  text,
  write,
  field,
  files,
  composer,
  picks,
  onDraftChange,
}: {
  slash: ComposerSlash | null;
  target: ComposerTarget | null;
  text: string;
  /** Writes in the box as typing does. */
  write: (next: string) => void;
  field: RefObject<HTMLTextAreaElement | null>;
  /** How many photos and files wait in the box. */
  files: number;
  composer: Pick<
    ReturnType<typeof useComposerState>,
    "hold" | "say" | "emptyDraft" | "isShown" | "isEmptyNow"
  >;
  /** The `@` and `+` picks, which leave and come back with the words. */
  picks: Pick<
    ReturnType<typeof useMentionList>,
    "heldPicks" | "clearPicks" | "restorePicks"
  >;
  onDraftChange: (text: string) => void;
}): {
  /** The list open over the field, or `null`. */
  list: ReactNode;
  /** What the field says it opened, while a list is open. */
  popup: { controls: string; active: string | undefined } | null;
  /** Handles a key the open list has. Answers whether it did. */
  onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => boolean;
  run: (command: SlashCommand, args: string) => void;
  /** The words changed: the choices were for the ones before. */
  dropChoices: () => void;
} {
  const { hold: setHeld, say: setSaid } = composer;

  // The `/` list: while the command word is typed in a channel's own box,
  // until Escape closes it for these words.
  const listId = useId();
  const [closedFor, setClosedFor] = useState<string | null>(null);
  const [current, setCurrent] = useState(0);
  const listed =
    target?.kind !== "edit" &&
    target?.kind !== "forward" &&
    target?.kind !== "ask";
  const query = slash && listed ? slashListQuery(text) : null;
  const [queryWas, setQueryWas] = useState(query);
  if (query !== queryWas) {
    setQueryWas(query);
    setCurrent(0);
  }
  const rows =
    slash && query !== null && text !== closedFor
      ? slashListRows(query, slash.gate)
      : [];
  const open = rows.length > 0;
  const at = Math.min(current, rows.length - 1);
  const pickCommand = (command: SlashCommand) => {
    const next = `/${command.displayName ?? command.name} `;
    write(next);
    requestAnimationFrame(() => {
      field.current?.focus();
      field.current?.setSelectionRange(next.length, next.length);
    });
  };

  // A command that named several prospects (#5985): its choices over the
  // box, with the words and why back in it, until one is picked (Enter or a
  // click), Escape or Tab, a keystroke, or the box turns to something else
  // (an edit, a reply, a forward, an answer, a card). Never picked for the
  // member.
  const choiceListId = useId();
  const [choosingState, setChoosing] = useState<{
    command: SlashCommand;
    choices: DispatchChoices;
    at: number;
  } | null>(null);
  const choosable = slash !== null && target === null;
  if (choosingState && !choosable) setChoosing(null);
  const choosing = choosable ? choosingState : null;
  const closeChoices = () => {
    setChoosing(null);
    // Its "Pick one" goes with it: nothing is left to pick.
    setHeld(null);
  };
  const pickChoice = (choice: DispatchChoice) => {
    if (!choosing || !slash) return;
    setChoosing(null);
    // The same gate a typed command passes, now, not when it was typed.
    const refusal = slashRefusal(choosing.command, slash.gate, {
      files,
      replying: false,
    });
    if (refusal) {
      setHeld(refusal);
      return;
    }
    run(choosing.command, choice.args);
  };

  // A command on its way: the box cleared as it went, and its words come
  // back if it didn't run while the box is still empty.
  const out = useRef(false);
  const run = (command: SlashCommand, args: string) => {
    if (!slash || out.current) return;
    out.current = true;
    const words = text;
    const held = picks.heldPicks();
    setHeld(null);
    setChoosing(null);
    setSaid(null);
    composer.emptyDraft();
    picks.clearPicks();
    void slash
      .run(command, args)
      .then((answer) => {
        if (answer === null) return;
        if (composer.isShown() && composer.isEmptyNow()) {
          onDraftChange(words);
          picks.restorePicks(held);
          if (answer.choices) {
            setHeld(answer.failure);
            setChoosing({ command, choices: answer.choices, at: 0 });
            return;
          }
        }
        // Gone on (new words, another conversation), the choices can't open
        // over a box that isn't theirs, so it says to send it again.
        errorToast({
          line: answer.choices
            ? SLASH_WORDS.pickAgain(answer.choices.title)
            : answer.failure,
          track: "composer: failure",
        });
      })
      .finally(() => {
        out.current = false;
      });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): boolean => {
    if (event.nativeEvent.isComposing) return false;
    // A command's choices, while open, have the arrows, Enter and Escape.
    // Tab closes them and moves on as ever: a pick runs a write, so only
    // Enter or a click makes one.
    if (choosing) {
      const count = choosing.choices.options.length;
      const next = suggestStep(event.key, choosing.at, count);
      if (next !== null) {
        event.preventDefault();
        setChoosing({ ...choosing, at: next });
        return true;
      }
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        const choice = choosing.choices.options[choosing.at];
        if (choice) pickChoice(choice);
        return true;
      }
      if (event.key === "Tab") {
        closeChoices();
        return true;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        closeChoices();
        return true;
      }
    }
    // The `/` list, while open, has the arrows, Enter, Tab and Escape.
    if (open) {
      const next = suggestStep(event.key, at, rows.length);
      if (next !== null) {
        event.preventDefault();
        setCurrent(next);
        return true;
      }
      const row = rows[at];
      // Enter on a command already typed in full runs it, as Send would.
      const typedInFull =
        event.key === "Enter" &&
        row !== undefined &&
        (row.displayName ?? row.name) === query;
      if (
        (event.key === "Enter" || event.key === "Tab") &&
        !event.shiftKey &&
        !typedInFull
      ) {
        event.preventDefault();
        if (row) pickCommand(row);
        return true;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        setClosedFor(text);
        return true;
      }
    }
    return false;
  };

  const shown = choosing
    ? {
        id: choiceListId,
        label: choosing.choices.title,
        title: choosing.choices.title,
        rows: choosing.choices.options.map(({ label, detail }, index) => ({
          key: `choice-${index}`,
          label,
          detail,
        })),
        lit: choosing.at,
      }
    : open
      ? {
          id: listId,
          label: SLASH_WORDS.list,
          rows: rows.map(({ name, displayName, description }) => ({
            key: name,
            label: `/${displayName ?? name}`,
            detail: description,
          })),
          lit: at,
        }
      : null;
  const row = shown?.rows[shown.lit];
  const pick = (index: number) => {
    const choice = choosing?.choices.options[index];
    const command = rows[index];
    if (choice) pickChoice(choice);
    else if (!choosing && command) pickCommand(command);
  };

  return {
    list: shown && <SuggestList {...shown} onPick={pick} />,
    popup: shown && {
      controls: shown.id,
      active: row && suggestRowId(shown.id, row.key),
    },
    onKeyDown,
    run,
    dropChoices: () => setChoosing(null),
  };
}
