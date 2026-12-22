"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useTaskPhotoUrl, type LiveTaskPhoto } from "@repo/hooks";
import { taskPhotosProblem } from "@repo/hooks/task-photo-upload";
import {
  TASK_PAGE_WORDS,
  type TaskPageHandedIn,
} from "@repo/hooks/use-task-page";
import {
  acceptAttribute,
  LINK_NOT_WORKING_CAPTION,
  TASK_COMPLETION_NOTE_MAX,
  TASK_PHOTOS_MAX,
  type TaskProofKind,
} from "@repo/validation";
import { Button } from "../ui/button";
import { Field, TextArea, TextField } from "../ui/field";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "../ui/focus";
import { IconButton } from "../ui/icon-button";
import { S } from "../ui/symbol";
import { errorToast, clearFailure } from "../ui/toast";
import { TASK_PHOTO_ATTRIBUTE, TaskPhotoViewer } from "./task-photo-viewer";

const PHOTOS_REFUSED = "task-proof: photos refused";

/** What the assignee has put together for Mark done, before it sends. */
export interface ProofDraft {
  link: string;
  note: string;
  photos: File[];
}

export const EMPTY_PROOF: ProofDraft = { link: "", note: "", photos: [] };

const PHOTO_SIZE_CLASSES = {
  thumb: "fr:size-control fr:rounded-tile",
  large: "fr:size-photo fr:rounded-tile",
} as const;

/**
 * One stored photo; a quiet block while its link loads. With `onOpen` it is
 * a button that opens it large (#6770), named `label`.
 */
export function TaskPhoto({
  taskId,
  photo,
  size,
  label,
  onOpen,
}: {
  taskId: string;
  photo: LiveTaskPhoto;
  size: "thumb" | "large";
  label?: string;
  onOpen?: () => void;
}) {
  const url = useTaskPhotoUrl(taskId, photo);
  const photoClass = PHOTO_SIZE_CLASSES[size];
  const drawn = url.data ? (
    // A signed link on the storage origin, not a Next image asset.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={url.data}
      alt=""
      className={cn("fr:block fr:object-cover", photoClass)}
    />
  ) : (
    <span
      aria-hidden="true"
      className={cn("fr:block fr:bg-fill-active", photoClass)}
    />
  );
  if (!onOpen) return drawn;
  return (
    <button
      type="button"
      aria-label={label}
      {...{ [TASK_PHOTO_ATTRIBUTE]: photo.id }}
      disabled={!url.data}
      onClick={onOpen}
      className={cn(
        "fr:block fr:shrink-0 fr:cursor-pointer fr:overflow-hidden fr:border-0 fr:bg-transparent fr:p-0 fr:disabled:cursor-default",
        photoClass,
        FOCUS_CLASS,
      )}
    >
      {drawn}
    </button>
  );
}

/**
 * A task's photo that opens itself large: the reviewer's thumbnail beside a
 * person's part of a task, with its own viewer.
 */
export function OpenableTaskPhoto({
  taskId,
  title,
  photo,
  size,
}: {
  taskId: string;
  title: string;
  photo: LiveTaskPhoto;
  size: "thumb" | "large";
}) {
  const [viewing, setViewing] = useState<string | null>(null);
  return (
    <>
      <TaskPhoto
        taskId={taskId}
        photo={photo}
        size={size}
        label={TASK_PAGE_WORDS.proofPhoto(1, 1)}
        onOpen={() => setViewing(photo.id)}
      />
      <TaskPhotoViewer
        taskId={taskId}
        title={title}
        photos={[photo]}
        openId={viewing}
        onShow={setViewing}
        onClose={() => setViewing(null)}
      />
    </>
  );
}

/**
 * What was handed in (R3Phones' "Jordan Ellis marked this done"): who and
 * when, the photos, the link and the note that came with it.
 */
export function HandedIn({
  taskId,
  title,
  handedIn,
}: {
  taskId: string;
  title: string;
  handedIn: TaskPageHandedIn;
}) {
  const [viewing, setViewing] = useState<string | null>(null);
  const total = handedIn.photos.length;
  return (
    <section
      aria-label={handedIn.line}
      className="fr:flex fr:flex-col fr:gap-2 fr:rounded-group fr:border fr:border-line fr:bg-raised fr:px-control-inset fr:py-3"
    >
      <p className="fr:m-0 fr:text-body fr:font-semibold fr:text-text">
        {handedIn.line}
      </p>
      {handedIn.note ? (
        <p className="fr:m-0 fr:text-label fr:text-text">“{handedIn.note}”</p>
      ) : null}
      {handedIn.link?.opens ? (
        <a
          href={handedIn.link.opens}
          target="_blank"
          rel="noreferrer"
          className="fr:text-label fr:font-semibold fr:text-accent-text"
        >
          {handedIn.link.text}
        </a>
      ) : handedIn.link ? (
        <p className="fr:m-0 fr:text-label fr:text-text-muted">
          {handedIn.link.text} · {LINK_NOT_WORKING_CAPTION}
        </p>
      ) : null}
      {handedIn.photos.length > 0 ? (
        <div className="fr:flex fr:flex-wrap fr:gap-2">
          {handedIn.photos.map((photo, at) => (
            <TaskPhoto
              key={photo.id}
              taskId={taskId}
              photo={photo}
              size="large"
              label={TASK_PAGE_WORDS.proofPhoto(at + 1, total)}
              onOpen={() => setViewing(photo.id)}
            />
          ))}
        </div>
      ) : null}
      <TaskPhotoViewer
        taskId={taskId}
        title={title}
        photos={handedIn.photos}
        openId={viewing}
        onShow={setViewing}
        onClose={() => setViewing(null)}
      />
    </section>
  );
}

/** A picked photo's preview, freed when it goes. */
function PickedPhoto({ file, onRemove }: { file: File; onRemove: () => void }) {
  const url = useMemo(() => URL.createObjectURL(file), [file]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  return (
    <div className="fr:relative">
      {/* eslint-disable-next-line @next/next/no-img-element -- a local preview */}
      <img
        src={url}
        alt={file.name}
        className="fr:size-control-large fr:rounded-tile fr:object-cover"
      />
      <IconButton
        label={TASK_PAGE_WORDS.removePhoto}
        size="small"
        className="fr:absolute fr:-top-2 fr:-right-2"
        onClick={onRemove}
      >
        <S.close aria-hidden="true" />
      </IconButton>
    </div>
  );
}

/**
 * The proof Mark done waits for (R3Phones' "Proof · A link is needed"): a
 * link, photos, and on a task sent back a reply to the officer. Only what
 * the task asks for is drawn; Mark done says what is still missing.
 */
export function ProofFields({
  proofKind,
  sentBack,
  draft,
  onChange,
}: {
  proofKind: TaskProofKind;
  sentBack: boolean;
  draft: ProofDraft;
  onChange: (draft: ProofDraft) => void;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const asksLink = proofKind === "link" || sentBack;
  const asksPhotos = proofKind === "photo" || sentBack;
  if (!asksLink && !asksPhotos) return null;
  const room = TASK_PHOTOS_MAX - draft.photos.length;
  return (
    <section className="fr:flex fr:flex-col fr:gap-3">
      {asksLink ? (
        <Field label={TASK_PAGE_WORDS.linkLabel}>
          <TextField
            type="url"
            inputMode="url"
            value={draft.link}
            placeholder={TASK_PAGE_WORDS.linkPlaceholder}
            onChange={(event) =>
              onChange({ ...draft, link: event.target.value })
            }
          />
        </Field>
      ) : null}
      {asksPhotos ? (
        <div className="fr:flex fr:flex-col fr:gap-2">
          <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-3">
            {draft.photos.map((file, index) => (
              <PickedPhoto
                key={`${file.name}-${index}`}
                file={file}
                onRemove={() =>
                  onChange({
                    ...draft,
                    photos: draft.photos.filter((_, at) => at !== index),
                  })
                }
              />
            ))}
            {room > 0 ? (
              <Button size="small" onClick={() => picker.current?.click()}>
                <S.addPhoto aria-hidden="true" />
                {TASK_PAGE_WORDS.addPhotos}
              </Button>
            ) : null}
          </div>
          <input
            ref={picker}
            type="file"
            multiple
            hidden
            accept={acceptAttribute("task_photo")}
            onChange={(event) => {
              const picked = Array.from(event.target.files ?? []);
              event.target.value = "";
              const next = [...draft.photos, ...picked];
              const wrong = taskPhotosProblem(next);
              if (wrong) {
                errorToast({
                  line: wrong,
                  track: PHOTOS_REFUSED,
                });
              } else {
                clearFailure(PHOTOS_REFUSED);
                onChange({ ...draft, photos: next });
              }
            }}
          />
        </div>
      ) : null}
      {sentBack ? (
        <Field label={TASK_PAGE_WORDS.replyLabel}>
          <TextArea
            value={draft.note}
            placeholder={TASK_PAGE_WORDS.replyPlaceholder}
            maxLength={TASK_COMPLETION_NOTE_MAX}
            onChange={(event) =>
              onChange({ ...draft, note: event.target.value })
            }
          />
        </Field>
      ) : null}
    </section>
  );
}
