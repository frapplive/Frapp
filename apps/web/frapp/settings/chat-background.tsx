"use client";

import { ChevronRight } from "lucide-react";
import { useRef, useState } from "react";
import {
  CHAPTER_CHAT_WORDS,
  chatBackgroundErrorCopy,
  useChapterChatBackground,
  useCurrentChapter,
  useSetChapterChatBackground,
} from "@repo/hooks";
import { chapterMarkFor } from "@repo/hooks/chapter-identity";
import {
  CHAT_BACKGROUND_BUILT_INS,
  CHAT_BACKGROUND_LABELS,
  CHAT_BACKGROUND_PHOTO,
  CHAT_BACKGROUND_PHOTO_NOTE,
  MAX_UPLOAD_LABEL,
  acceptAttribute,
  fileExtension,
  inspectUploadFile,
  isAllowedUploadMime,
  isChatBackgroundKey,
  type ChatBackgroundKey,
} from "@repo/validation";
import { paintStyle } from "@/lib/chat/chat-background-paint";
import { useNetwork } from "@/lib/providers/network-provider";
import { Button } from "../ui/button";
import { Group, RadioGroup, RadioRow, Row } from "../ui/row";
import { ErrorCard, SkeletonRow } from "../ui/states";
import { RowValue } from "./notifications-page";

/**
 * The chapter's default chat background (#3973), on Settings › Chapter ›
 * Chat's Chat tab: every channel without its own background shows it, DMs
 * stay plain. Set by whoever edits the chapter profile
 * (`CHAPTER_PROFILE_PERMISSIONS`, as the logo is; the caller gates the row).
 * A channel's own background stays in that channel's menu.
 *
 * The picker is radio rows, each led by its paint as members will see it
 * (`lib/chat/chat-background-paint.ts`, the thread's own drawing), then the
 * photo. A pick saves at once. The phone's is
 * `apps/mobile/frapp/settings/chat-background.tsx`.
 */

/** The row on the Chat tab: the default's name, opening the picker. */
export function ChatBackgroundRow({ onOpen }: { onOpen: () => void }) {
  const current = useChapterChatBackground();
  const key = current.data?.background;
  return (
    <Row
      title={CHAPTER_CHAT_WORDS.chatBackground}
      onOpen={onOpen}
      trailing={
        <>
          {isChatBackgroundKey(key) ? (
            <RowValue>{CHAT_BACKGROUND_LABELS[key]}</RowValue>
          ) : null}
          <ChevronRight
            aria-hidden="true"
            className="fr:size-icon-small fr:text-text-faint"
          />
        </>
      }
    />
  );
}

function useChapterLetters(): string {
  const chapter = useCurrentChapter().data;
  return chapter ? chapterMarkFor(chapter).text : "";
}

/** The picker, opened as a view inside the window. */
export function ChatBackgroundView() {
  const current = useChapterChatBackground();
  const setDefault = useSetChapterChatBackground();
  const letters = useChapterLetters();
  const { isOffline } = useNetwork();
  const fileInput = useRef<HTMLInputElement>(null);
  const [refusal, setRefusal] = useState<string | null>(null);

  if (current.isPending) {
    return (
      <Group>
        <SkeletonRow lead="none" />
        <SkeletonRow lead="none" />
        <SkeletonRow lead="none" />
      </Group>
    );
  }
  if (current.isError) {
    return (
      <ErrorCard
        title={CHAPTER_CHAT_WORDS.chatBackgroundFailed}
        error={current.error}
        onRetry={() => void current.refetch()}
        retrying={current.isFetching}
      />
    );
  }

  const stored = current.data?.background;
  const value: ChatBackgroundKey = isChatBackgroundKey(stored)
    ? stored
    : "plain";
  const busy = setDefault.isPending || isOffline;
  const isPhoto = value === CHAT_BACKGROUND_PHOTO;

  const save = (background: ChatBackgroundKey, file?: File, type?: string) =>
    setDefault.mutate({
      background,
      photo:
        file && type
          ? { body: file, filename: file.name, contentType: type }
          : undefined,
    });

  return (
    <div className="fr:flex fr:flex-col fr:gap-3">
      <p className="fr:m-0 fr:text-meta fr:text-text-muted">
        {CHAPTER_CHAT_WORDS.chatBackgroundLine}
      </p>
      <RadioGroup<ChatBackgroundKey>
        label={CHAPTER_CHAT_WORDS.chatBackground}
        value={value}
        // Arrows move the focus only: each pick saves, so a walk through the
        // list mustn't save every paint on the way.
        arrowsPick={false}
        onChange={(next) => {
          if (busy) return;
          setRefusal(null);
          if (next === CHAT_BACKGROUND_PHOTO) {
            fileInput.current?.click();
            return;
          }
          save(next);
        }}
      >
        {CHAT_BACKGROUND_BUILT_INS.map((key) => (
          <RadioRow
            key={key}
            value={key}
            title={CHAT_BACKGROUND_LABELS[key]}
            lead={
              <span
                aria-hidden="true"
                data-swatch={key}
                className="fr:block fr:size-8 fr:rounded-chip fr:border fr:border-line"
                style={paintStyle(key, letters)}
              />
            }
          />
        ))}
        <RadioRow
          value={CHAT_BACKGROUND_PHOTO}
          title={CHAT_BACKGROUND_LABELS.photo}
          meta={CHAT_BACKGROUND_PHOTO_NOTE}
        />
      </RadioGroup>
      {isPhoto ? (
        <div>
          <Button
            onClick={() => fileInput.current?.click()}
            pending={setDefault.isPending}
            disabled={isOffline}
          >
            {CHAPTER_CHAT_WORDS.replacePhoto}
          </Button>
        </div>
      ) : null}
      <input
        ref={fileInput}
        type="file"
        className="fr:sr-only"
        tabIndex={-1}
        aria-hidden="true"
        aria-label={CHAPTER_CHAT_WORDS.uploadPhoto}
        accept={acceptAttribute("image")}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          // The same gate as every web upload (#4262): a file saved with no
          // extension is judged by its type, as the API judges it.
          const named =
            fileExtension(file.name) || !isAllowedUploadMime("image", file.type)
              ? file
              : {
                  name: `${file.name}.${file.type.slice("image/".length)}`,
                  type: file.type,
                  size: file.size,
                };
          const inspected = inspectUploadFile("image", named);
          if (!inspected.ok) {
            setRefusal(
              inspected.reason === "size"
                ? CHAPTER_CHAT_WORDS.photoSizeRefusal(MAX_UPLOAD_LABEL)
                : CHAPTER_CHAT_WORDS.photoTypeRefusal,
            );
            return;
          }
          setRefusal(null);
          save(CHAT_BACKGROUND_PHOTO, file, inspected.contentType);
        }}
      />
      {setDefault.isPending ? (
        <p role="status" className="fr:m-0 fr:text-meta fr:text-text-muted">
          {CHAPTER_CHAT_WORDS.saving}
        </p>
      ) : null}
      {refusal || setDefault.error ? (
        <p role="alert" className="fr:m-0 fr:text-meta fr:text-bad">
          {refusal ?? chatBackgroundErrorCopy(setDefault.error)}
        </p>
      ) : null}
    </div>
  );
}
