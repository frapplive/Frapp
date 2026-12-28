"use client";

import { useId, useRef, useState, type RefObject } from "react";
import {
  acceptAttribute,
  ASK_ATTACH_COPY,
  ASK_COPY,
  ASK_QUESTION_MAX_LENGTH,
  type AskAttachedKind,
} from "@repo/validation";
import { SendButton } from "../ui/send-button";
import {
  AskAttachedChips,
  AskAttachPicker,
  AskAttachPlus,
  AskFieldPhotos,
  type AskAttachments,
} from "./ask-attach";
import { filesFromClipboard } from "@/lib/chat/clipboard-files";
import { imageFilesOf, useAskPhotoUpload } from "./ask-photo-upload";
import { clearFailure, errorToast } from "@repo/ui/web/toast";
import { useFailureToast } from "@repo/ui/web/failure-toast";

/** A pick or paste that held a file Ask can't take. */
const PHOTO_REFUSED = "ask-field: photo refused";

/**
 * Frapp Intelligence's one field: a question or a request, typed in one place,
 * at the pane's foot before the first question and after it, in Frapp's gold
 * light. It grows with what is typed, up to the field's tallest (its owner
 * calls `growField` from `@repo/ui/web/grow-field`, since the owner holds the ref).
 * Enter sends; Shift and Enter is a new line.
 *
 * Send is greyed with its reason while it can't send (`unmet`). While a
 * question is being answered it is Stop.
 *
 * Its plus attaches chats, events and tasks (Paul, 2026-12-19), which sit
 * as chips at the top of the box with the record the page beside opened it
 * on (`useAskAttachments`). Its Photo row, or a pasted image, puts photos over
 * the words as the composer's waiting photos are drawn (#8327), and Send waits
 * until they are up.
 */
export function AskField({
  field,
  value,
  onChange,
  onSend,
  onStop,
  unmet,
  attach,
  attachKinds,
}: {
  field: RefObject<HTMLTextAreaElement | null>;
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  /** Stops the question being answered; null while there is none. */
  onStop: (() => void) | null;
  /** Why Send can't send now, or null. Empty words grey it with no reason. */
  unmet: string | null;
  /** What goes with the question, and the plus that adds to it. */
  attach: AskAttachments;
  /** What the plus offers (`useAskAttachKinds`). */
  attachKinds: readonly AskAttachedKind[];
}) {
  const reasonId = useId();
  const [picking, setPicking] = useState<AskAttachedKind | null>(null);
  const filePicker = useRef<HTMLInputElement>(null);
  const uploadOf = useAskPhotoUpload();
  const photos = attach.photos;
  useFailureToast(photos.failure, {
    track: "ask-field: photo not uploaded",
    retry: photos.retryFailed,
  });
  const waiting = unmet ?? photos.unmet;
  const blocked =
    onStop !== null || waiting !== null || value.trim().length === 0;
  const addPhotos = (files: readonly File[]) => {
    let refusedOne = false;
    for (const file of files.slice(0, photos.room)) {
      const upload = uploadOf(file);
      if (upload) photos.add(URL.createObjectURL(file), upload);
      else refusedOne = true;
    }
    if (refusedOne) {
      errorToast({ line: ASK_ATTACH_COPY.photoRefused, track: PHOTO_REFUSED });
    } else clearFailure(PHOTO_REFUSED);
  };

  const send = onStop ? (
    <SendButton
      label={ASK_COPY.stop}
      glyph="stop"
      blocked={false}
      reason={null}
      reasonId={reasonId}
      onClick={onStop}
    />
  ) : (
    <SendButton
      label={ASK_COPY.send}
      blocked={blocked}
      reason={waiting}
      reasonId={reasonId}
      onClick={() => {
        if (!blocked) onSend();
      }}
    />
  );
  const words = (
    <textarea
      ref={field}
      data-grows
      rows={1}
      value={value}
      maxLength={ASK_QUESTION_MAX_LENGTH}
      placeholder={ASK_COPY.placeholder}
      aria-label={ASK_COPY.placeholder}
      onChange={(event) => onChange(event.target.value)}
      onPaste={(event) => {
        // A pasted image goes on the field as a photo; pasted words as
        // words. The chat composer's reading of a paste decides which it is
        // (named, from items, and text the member meant wins).
        const images = imageFilesOf(filesFromClipboard(event.clipboardData));
        if (images.length === 0) return;
        event.preventDefault();
        addPhotos(images);
      }}
      onKeyDown={(event) => {
        if (
          event.key === "Enter" &&
          !event.shiftKey &&
          !event.nativeEvent.isComposing
        ) {
          event.preventDefault();
          if (!blocked) onSend();
        }
      }}
      className="fr:max-h-field-area fr:min-w-0 fr:flex-1 fr:resize-none fr:self-center fr:border-0 fr:bg-transparent fr:py-1.5 fr:text-body fr:text-text fr:outline-none fr:placeholder:truncate fr:placeholder:text-text-muted"
    />
  );
  const plus = (
    <AskAttachPlus
      kinds={attachKinds}
      full={attach.full}
      photosFull={photos.full}
      onChoose={setPicking}
      onPhoto={() => filePicker.current?.click()}
    />
  );
  const chips = (
    <>
      <AskAttachedChips chips={attach.chips} onRemove={attach.remove} />
      <AskFieldPhotos photos={photos} />
    </>
  );
  const hasChips = attach.chips.length > 0 || photos.chips.length > 0;
  const box = (
    <div
      onMouseDown={(event) => {
        if (
          event.target instanceof Element &&
          event.target.closest(
            "button, a, input, textarea, [role='button'], [role='menuitem']",
          )
        ) {
          return;
        }
        event.preventDefault();
        field.current?.focus();
      }}
      className="fr:flex fr:min-h-composer fr:flex-col fr:justify-end fr:gap-1.5 fr:rounded-composer fr:border fr:border-line-strong fr:bg-float fr:p-1.5 fr:shadow-ask-glow fr:focus-within:border-control-mark"
    >
      {hasChips ? (
        <div className="fr:flex fr:flex-col fr:gap-1.5 fr:px-1.5 fr:pt-1">
          {chips}
        </div>
      ) : null}
      <div className="fr:flex fr:items-end fr:gap-2.5">
        {plus}
        {words}
        {send}
      </div>
      <span id={reasonId} hidden>
        {waiting}
      </span>
      <input
        ref={filePicker}
        type="file"
        multiple
        hidden
        accept={acceptAttribute("image")}
        onChange={(event) => {
          addPhotos(imageFilesOf(event.target.files));
          // The same photo can be picked again after its X.
          event.target.value = "";
          field.current?.focus();
        }}
      />
    </div>
  );
  return (
    <AskAttachPicker
      anchor={box}
      kind={picking}
      attach={attach}
      onClose={() => {
        setPicking(null);
        field.current?.focus();
      }}
    />
  );
}
