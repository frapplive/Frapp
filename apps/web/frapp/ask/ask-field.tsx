"use client";

import { useId, useRef, useState, type RefObject } from "react";
import {
  acceptAttribute,
  ASK_ATTACH_COPY,
  ASK_COPY,
  ASK_QUESTION_MAX_LENGTH,
  type AskAttachedKind,
} from "@repo/validation";
import { cn } from "../ui/cn";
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
import { clearFailure, errorToast } from "../ui/toast";
import { useFailureToast } from "../ui/failure-toast";

/** A pick or paste that held a file Ask can't take. */
const PHOTO_REFUSED = "ask-field: photo refused";

/**
 * Frapp Intelligence's one field (R11Start, R11Answer): a question or a
 * request, typed in one place. On the start view it is the tall box under
 * the greeting, Send under the words at its end (no mark since Paul,
 * 2026-12-19: "get this star out"); under a
 * conversation it is one row pinned under the thread, as every chat's is.
 * It grows with what is typed, up to the field's tallest (its owner calls
 * `growField` from `ui/grow-field`, since the owner holds the ref). Enter sends;
 * Shift and Enter is a new line.
 *
 * Send is greyed with its reason while it can't send (`unmet`): a question
 * still being answered, or an allowance used (R15Ask: "Send is greyed").
 *
 * Its plus attaches chats, events and tasks (Paul, 2026-12-19), which sit
 * as chips at the top of the box with the record the page beside opened it
 * on (`useAskAttachments`); the plus leads the foot of the start box and
 * the one row, as the chat composer's does. Its Photo row, or a pasted
 * image, puts photos over the words as the composer's waiting photos are
 * drawn (#8327), and Send waits until they are up.
 *
 * Under the box, one muted line says answers can be wrong (#7739), in both
 * layouts. Its owner's field block spaces the two.
 */
export function AskField({
  field,
  value,
  onChange,
  onSend,
  unmet,
  tall,
  attach,
  attachKinds,
}: {
  field: RefObject<HTMLTextAreaElement | null>;
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  /** Why Send can't send now, or null. Empty words grey it with no reason. */
  unmet: string | null;
  /** The start view's box. */
  tall: boolean;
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
  const blocked = waiting !== null || value.trim().length === 0;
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

  const send = (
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
      rows={tall ? 2 : 1}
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
      className={cn(
        "fr:min-w-0 fr:resize-none fr:border-0 fr:bg-transparent fr:py-1.5 fr:text-body fr:text-text fr:outline-none fr:placeholder:truncate fr:placeholder:text-text-faint",
        // The start box stacks its words over Send, so the words take the
        // box's whole width from its top-left corner and grow downward.
        // Centring them (as the one-row field centres its line beside Send)
        // shrank them to the textarea's own narrow default width in the
        // middle of the box.
        tall
          ? "fr:block fr:w-full fr:max-h-field-area-tall"
          : "fr:max-h-field-area fr:flex-1 fr:self-center",
      )}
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
      className={cn(
        "fr:flex fr:flex-col fr:border fr:border-field-edge fr:bg-fill-field fr:focus-within:border-control-mark",
        tall
          ? "fr:gap-1 fr:rounded-group fr:px-4 fr:pt-2.5 fr:pb-2"
          : "fr:min-h-composer fr:justify-end fr:gap-1.5 fr:rounded-composer fr:p-1.5",
      )}
    >
      {tall ? (
        <>
          {chips}
          {words}
          <div className="fr:flex fr:items-center fr:justify-between">
            {plus}
            {send}
          </div>
        </>
      ) : (
        <>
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
        </>
      )}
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
    <>
      <AskAttachPicker
        anchor={box}
        kind={picking}
        attach={attach}
        onClose={() => {
          setPicking(null);
          field.current?.focus();
        }}
      />
      <p className="fr:m-0 fr:text-center fr:text-meta fr:text-text-muted">
        {ASK_COPY.disclaimer}
      </p>
    </>
  );
}
