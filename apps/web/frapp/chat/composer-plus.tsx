"use client";

import { useState, type ReactNode, type RefObject } from "react";
import {
  composerCardThing,
  type ComposerCard,
} from "@repo/chat-core/composer-card";
import type { ComposerModel } from "@repo/chat-core/composer-model";
import type {
  PlusCreateContext,
  plusCreateRows,
} from "@repo/chat-core/plus-menu";
import type { SlashSeed } from "@repo/chat-core/slash-step";
import type { CreateKind } from "@repo/hooks/create-drafts";
import { composerAnatomy } from "@repo/theme/tokens";
import {
  COMPOSER_CARD_WORDS,
  COMPOSER_WORDS,
  CREATE_CARD_WORDS,
} from "@repo/validation";
import { COMPOSER_GLYPH } from "../ui/composer-glyphs";
import { IconButton } from "../ui/icon-button";
import { Menu, type MenuEntry } from "../ui/menu";
import { S } from "../ui/symbol";
import { GifSymbol } from "./gif-picker";

/** The plus's glyph, by the composer's anatomy (#7626). */
const PlusGlyph = COMPOSER_GLYPH[composerAnatomy.glyph.plus];

/** The symbol on each of the plus's form rows (R6Composer). */
const CREATE_ICONS: Record<CreateKind, ReactNode> = {
  poll: <S.poll />,
  event: <S.calendar />,
  task: <S.done />,
};

/**
 * The plus's Poll, Event and Task: what the shared model needs beyond the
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
        <PlusGlyph aria-hidden="true" />
      </IconButton>
    );
  }
  if (model.plus !== "menu") return null;

  // One card per message: what waits is sent before another is added (#8187).
  const sendFirst = cardWaiting
    ? COMPOSER_CARD_WORDS.sendFirst(composerCardThing(cardWaiting))
    : undefined;
  const gifAdds =
    model.addsCards || (model.adds && cardWaiting?.kind === "gif");
  const entries: MenuEntry[] = [
    ...(takesPhotos
      ? [
          {
            label: COMPOSER_WORDS.photo,
            icon: <S.photo />,
            // Never photos with a card.
            disabled: !model.addsPhotos,
            detail: sendFirst,
            onSelect: onPhoto,
          },
        ]
      : []),
    ...(takesGif
      ? [
          {
            label: COMPOSER_WORDS.gif,
            icon: <GifSymbol />,
            // Another GIF replaces a waiting GIF; any other card holds it.
            disabled: !gifAdds,
            detail: gifAdds ? undefined : sendFirst,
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
          <PlusGlyph aria-hidden="true" />
        </IconButton>
      }
    />
  );
}
