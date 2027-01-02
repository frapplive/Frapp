"use client";

import { useState, type ReactElement } from "react";
import {
  useAskAttachChoices,
  type AskPhotoAttached,
  type useAskAttachments,
} from "@repo/hooks";
import {
  ASK_ATTACH_COPY,
  type AskAttachedKind,
  type AskAttachedShown,
} from "@repo/validation";
import { ComposerUploads } from "../chat/composer-uploads";
import { Chip } from "@repo/ui/web/chip";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import { pressAttributes } from "@repo/ui/web/press-name";
import { cn } from "../ui/cn";
import { IconButton } from "@repo/ui/web/icon-button";
import { Menu, type MenuEntry } from "@repo/ui/web/menu";
import { PickerList } from "@repo/ui/web/picker";
import { Popover } from "@repo/ui/web/popover";
import { Symbol } from "@repo/ui/web/symbol";
import { ASK_PHOTO_ATTRIBUTE, AskPhotoViewer } from "./ask-photo-viewer";

/** What Ask's field carries with a question (`useAskAttachments`). */
export type AskAttachments = ReturnType<typeof useAskAttachments>;

/** Each kind's symbol: on its menu row, its chip and its question's chip. */
const ATTACH_SYMBOL = {
  channel: "channel",
  event: "calendar",
  task: "task",
} as const satisfies Record<AskAttachedKind, unknown>;

/**
 * The records a question carries, as chips at the top of the field (with an
 * X each) or over the question it went with (without).
 */
export function AskAttachedChips({
  chips,
  onRemove,
  className,
}: {
  chips: readonly AskAttachedShown[];
  onRemove?: (chip: AskAttachedShown) => void;
  className?: string;
}) {
  if (chips.length === 0) return null;
  return (
    <ul
      aria-label={ASK_ATTACH_COPY.attached}
      className={cn(
        "fr:m-0 fr:flex fr:min-w-0 fr:list-none fr:flex-wrap fr:gap-1.5 fr:p-0",
        className,
      )}
    >
      {chips.map((chip) => {
        const symbol = ATTACH_SYMBOL[chip.kind];
        return (
          <li key={`${chip.kind}:${chip.id}`} className="fr:flex fr:min-w-0">
            <Chip
              label={chip.name}
              lead={<Symbol name={symbol} size="small" />}
              {...(onRemove
                ? {
                    onRemove: () => onRemove(chip),
                    removeLabel: ASK_ATTACH_COPY.remove(chip.name),
                  }
                : {})}
            />
          </li>
        );
      })}
    </ul>
  );
}

/**
 * The photos on the field (#8327), as the chat composer's waiting photos
 * are drawn (`ComposerUploads`): grey with a ring while one goes up, grey
 * without one when it didn't, each with its X.
 */
export function AskFieldPhotos({
  photos,
}: {
  photos: AskAttachments["photos"];
}) {
  if (photos.chips.length === 0) return null;
  return (
    <ComposerUploads
      under="words"
      files={photos.chips.map((chip) => ({
        key: chip.key,
        filename: ASK_ATTACH_COPY.photoName.toLowerCase(),
        previewUrl: chip.url,
        progress: 0,
        status: chip.status,
      }))}
      onRemove={photos.remove}
    />
  );
}

/**
 * The photos a question went with, over it (#8327), each opening large over
 * the page. A kept chat's are links that work for an hour.
 */
export function AskQuestionPhotos({
  photos,
}: {
  photos: readonly AskPhotoAttached[] | undefined;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  if (!photos?.length) return null;
  return (
    <ul
      aria-label={ASK_ATTACH_COPY.attached}
      className="fr:m-0 fr:ml-auto fr:flex fr:max-w-4/5 fr:list-none fr:flex-wrap fr:justify-end fr:gap-1.5 fr:p-0"
    >
      {photos.map((photo) => (
        <li key={photo.url} className="fr:flex">
          <button
            type="button"
            {...pressAttributes("ask-attach: open photo")}
            {...{ [ASK_PHOTO_ATTRIBUTE]: photo.url }}
            onClick={() => setOpenId(photo.url)}
            className={`fr:block fr:cursor-pointer fr:p-0 fr:size-16 fr:overflow-hidden fr:rounded-tile fr:border fr:border-line-strong fr:bg-fill-active ${FOCUS_CLASS}`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- a blob: URL or a signed storage link, which Next's image optimiser can't load. */}
            <img
              src={photo.url}
              alt={ASK_ATTACH_COPY.photoName}
              className="fr:block fr:size-full fr:object-cover"
            />
          </button>
        </li>
      ))}
      <AskPhotoViewer
        photos={photos}
        openId={openId}
        onShow={setOpenId}
        onClose={() => setOpenId(null)}
      />
    </ul>
  );
}

/**
 * The field's plus (Paul, 2026-12-19: "let user ... attach chats or events
 * as they want", "let user send images"): Photo, then Chat, Event and Task,
 * each opening its searchable list over the field (`AskAttachPicker`), as
 * the composer's plus opens its GIF picker. Photo opens the file picker.
 * Once the field holds all one question carries, its rows say so.
 */
export function AskAttachPlus({
  kinds,
  full,
  photosFull,
  onChoose,
  onPhoto,
}: {
  /** What it offers (`useAskAttachKinds`): no Event or Task with that part off. */
  kinds: readonly AskAttachedKind[];
  full: boolean;
  /** The question holds its most photos. */
  photosFull: boolean;
  /** A row was picked: open that kind's list once the menu has closed. */
  onChoose: (kind: AskAttachedKind) => void;
  /** Photo was picked: open the file picker. */
  onPhoto: () => void;
}) {
  const photo: MenuEntry = {
    label: ASK_ATTACH_COPY.photo,
    icon: "photo",
    disabled: photosFull,
    ...(photosFull ? { detail: ASK_ATTACH_COPY.photosFull } : {}),
    onSelect: onPhoto,
  };
  const entries: MenuEntry[] = [
    photo,
    ...kinds.map((kind) => {
      return {
        label: ASK_ATTACH_COPY.kind[kind],
        icon: ATTACH_SYMBOL[kind],
        disabled: full,
        ...(full ? { detail: ASK_ATTACH_COPY.full } : {}),
        // The list opens over the field and takes the focus.
        movesFocus: true,
        onSelect: () => onChoose(kind),
      };
    }),
  ];
  return (
    <Menu
      side="top"
      align="start"
      label={ASK_ATTACH_COPY.attach}
      entries={entries}
      trigger={
        <IconButton
          symbol="plus"
          label={ASK_ATTACH_COPY.attach}
          corner="flush"
        />
      }
    />
  );
}

/**
 * One kind's list, floating over the field it attaches to: a search line,
 * then the member's chats, events (coming up, then earlier) or tasks. A
 * pick puts the record on the field and closes it; what the field already
 * holds is ticked.
 */
export function AskAttachPicker({
  anchor,
  kind,
  attach,
  onClose,
}: {
  /** The field, which the list floats from. */
  anchor: ReactElement;
  kind: AskAttachedKind | null;
  attach: AskAttachments;
  /** It closed, by a pick or not: the cursor goes back to the field. */
  onClose: () => void;
}) {
  return (
    <Popover
      anchor={anchor}
      open={kind !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      onCloseAutoFocus={(event) => event.preventDefault()}
      side="top"
      align="start"
      padded={false}
      label={kind ? ASK_ATTACH_COPY.title[kind] : undefined}
      className="fr:w-popover"
    >
      {kind ? (
        <AttachList
          kind={kind}
          has={attach.has}
          onPick={(choice) => {
            attach.add(choice);
            onClose();
          }}
        />
      ) : null}
    </Popover>
  );
}

function AttachList({
  kind,
  has,
  onPick,
}: {
  kind: AskAttachedKind;
  has: AskAttachments["has"];
  onPick: (choice: AskAttachedShown) => void;
}) {
  // The hook matches nothing typed: the list's own search does, by the
  // rule every picker in both apps matches by.
  const { rows, loading } = useAskAttachChoices(kind);
  return (
    <PickerList
      value={null}
      label={ASK_ATTACH_COPY.title[kind]}
      search={ASK_ATTACH_COPY.search[kind]}
      empty={loading ? "" : ASK_ATTACH_COPY.empty[kind]}
      options={rows.map((choice) => ({
        value: choice.id,
        label: choice.name,
        ...(choice.detail ? { detail: choice.detail } : {}),
        ...(choice.section ? { group: ASK_ATTACH_COPY[choice.section] } : {}),
      }))}
      checked={(id) => has({ kind, id })}
      onPick={(id) => {
        const choice = rows.find((row) => row.id === id);
        if (choice) onPick({ kind, id: choice.id, name: choice.name });
      }}
    />
  );
}
