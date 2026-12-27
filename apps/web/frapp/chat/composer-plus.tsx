"use client";

import { useState, type ReactNode, type RefObject } from "react";
import type { ComposerCard } from "@repo/chat-core/composer-card";
import {
  plusMediaRows,
  type ComposerModel,
} from "@repo/chat-core/composer-model";
import type {
  PlusCreateContext,
  plusCreateRows,
} from "@repo/chat-core/plus-menu";
import type { SlashSeed } from "@repo/chat-core/slash-step";
import type { CreateKind } from "@repo/hooks/create-drafts";
import { composerAnatomy } from "@repo/theme/tokens";
import { COMPOSER_WORDS, CREATE_CARD_WORDS } from "@repo/validation";
import { IconButton } from "../ui/icon-button";
import { Menu, type MenuEntry } from "../ui/menu";
import { Symbol } from "@repo/ui/web/symbol";

/** The plus's glyph, by the composer's anatomy (#7626). */
/** The symbol on each of the plus's form rows (R6Composer). */
const CREATE_ICONS: Record<CreateKind, ReactNode> = {
  poll: <Symbol name="poll" />,
  event: <Symbol name="calendar" />,
  find_time: <Symbol name="findTime" />,
  task: <Symbol name="done" />,
};

/**
 * The plus's form rows: what the shared model needs beyond the
 * composer's own reply and photos, which forms hold a draft, and what
 * picking one does.
 */
export type ComposerCreate = {
  context: PlusCreateContext;
  drafts: ReadonlySet<CreateKind>;
  /** Opens a form: on its kept draft, or on `seed` from a typed command. */
  onOpen: (kind: CreateKind, seed?: SlashSeed) => void;
};

/**
 * The plus, and what it opens: a menu, or the GIF picker itself where a GIF
 * is all it holds. `null` where the model draws none.
 *
 * A hook of the composer's, not a component where the plus is drawn: the
 * plus moves to the other side of the words as the box changes shape
 * (#8151), and its menu has to stay open. The phone's is `useComposerPlus`.
 */
export function useComposerPlusButton({
  model,
  cardWaiting,
  takesPhotos,
  takesGif,
  forms,
  create,
  button,
  pickingGif,
  onPickingGif,
  onPhoto,
}: {
  model: Pick<ComposerModel, "plus" | "adds" | "addsCards" | "addsPhotos">;
  cardWaiting: ComposerCard | null;
  takesPhotos: boolean;
  takesGif: boolean;
  /** The forms' rows, by the shared model. */
  forms: ReturnType<typeof plusCreateRows>;
  create: ComposerCreate | undefined;
  /** The button that opens the GIF picker itself. */
  button: RefObject<HTMLButtonElement | null>;
  pickingGif: boolean;
  onPickingGif: (picking: boolean) => void;
  /** Opens the computer's file picker. */
  onPhoto: () => void;
}): ReactNode {
  const [adding, setAdding] = useState(false);

  // Where a GIF is all the plus holds, it opens the picker itself rather
  // than a menu of one.
  if (model.plus === "gif") {
    return (
      <IconButton
        ref={button}
        label={COMPOSER_WORDS.sendGif}
        corner="flush"
        aria-expanded={pickingGif}
        onClick={() => onPickingGif(!pickingGif)}
      >
        <Symbol name={composerAnatomy.glyph.plus} />
      </IconButton>
    );
  }
  if (model.plus !== "menu") return null;

  const media = plusMediaRows({ model, cardWaiting });
  const entries: MenuEntry[] = [
    ...(takesPhotos
      ? [
          {
            label: COMPOSER_WORDS.photo,
            icon: <Symbol name="photo" />,
            ...media.photo,
            onSelect: onPhoto,
          },
        ]
      : []),
    ...(takesGif
      ? [
          {
            label: COMPOSER_WORDS.gif,
            icon: <Symbol name="gif" />,
            ...media.gif,
            // The picker's search takes the focus.
            movesFocus: true,
            onSelect: () => onPickingGif(true),
          },
        ]
      : []),
    ...forms.map(({ kind, label, why }): MenuEntry => ({
      label,
      track: "composer: label",
      icon: CREATE_ICONS[kind],
      detail:
        why ?? (create?.drafts.has(kind) ? CREATE_CARD_WORDS.draft : undefined),
      disabled: why !== null,
      // The form's title takes the focus.
      movesFocus: true,
      onSelect: () => create?.onOpen(kind),
    })),
  ];
  return (
    <Menu
      open={adding}
      onOpenChange={setAdding}
      side="top"
      align="start"
      label={COMPOSER_WORDS.add}
      entries={entries}
      trigger={
        <IconButton label={COMPOSER_WORDS.add} quietLabel corner="flush">
          <Symbol name={composerAnatomy.glyph.plus} />
        </IconButton>
      }
    />
  );
}
