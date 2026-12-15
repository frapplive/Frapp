"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { codeOf } from "@repo/api-sdk";
import { errorCopy } from "@repo/hooks/error-copy";
import { formatBytes } from "@repo/formatting";
import {
  inspectMeetingRecordingFile,
  type ChosenRecording,
} from "@repo/hooks/meeting-recording-file";
import {
  ResumableUploadError,
  blobSource,
  uploadResumable,
} from "@repo/hooks/resumable-upload";
import {
  useConfirmMeetingRecording,
  useMeetingRecorderAvailability,
  useMeetingRecording,
  useRemoveMeetingRecording,
  useStartMeetingRecording,
} from "@repo/hooks/use-meetings";
import {
  MEETING_NOTES_COPY,
  MEETING_RECORDING_ACCEPT,
  MEETING_RECORDING_FAILURE_COPY,
  MEETING_RECORDING_NOTICE,
  MEETING_RECORDING_UPLOAD_COPY,
  MINUTES_NOT_YET_COPY,
  STANDARDS_MEETING_NOTE,
  meetingRecordingLengthLabel,
} from "@repo/validation";
import { useMeetGate } from "../ask/meet-dialog";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { Dialog } from "../ui/dialog";

const COPY = MEETING_RECORDING_UPLOAD_COPY;

type Sending = { uploadId: string; sent: number; total: number };
type Asking = "replace" | "stop" | null;

export type RecordingUpload = {
  /** Whether this member may upload a recording at all. */
  offered: boolean;
  /** The Upload a recording button, for the start card's row. */
  button: ReactNode;
  /** What that button does, for a menu row: start the minutes if needed, then pick the file. */
  open: () => void;
  /** Where the recording stands, under the row; null with nothing to say. */
  line: ReactNode;
  /** The dialogs, rendered once anywhere in the card. */
  dialogs: ReactNode;
};

/**
 * Uploading a meeting's recording from the start card (cutover 3B5, #7281;
 * R15Meetings, "The same meeting, for whoever takes the minutes"), as
 * today's notes box does (`spec/behavior/meetings.md` § Uploading a
 * recording): pick the file the phone recorded, confirm the room was told,
 * and leave; the transcript arrives in a few minutes and the draft reads it
 * beside everyone's notes. Rebuilt in the new tree on the shared hooks, not
 * imported: the file checks are `@repo/hooks/meeting-recording-file`, and
 * the words `MEETING_RECORDING_UPLOAD_COPY`, both shared with today's.
 *
 * `start` starts the minutes when they aren't yet (the first press is what
 * makes them), and answers their id.
 */
export function useRecordingUpload({
  meetingId: givenId,
  start,
}: {
  meetingId: string | null;
  start: () => Promise<string | null>;
}): RecordingUpload {
  const ids = useId();
  const availability = useMeetingRecorderAvailability();
  const [startedId, setStartedId] = useState<string | null>(null);
  const meetingId = givenId ?? startedId;
  const recording = useMeetingRecording(meetingId);
  const begin = useStartMeetingRecording();
  const confirmUploaded = useConfirmMeetingRecording();
  const remove = useRemoveMeetingRecording();
  // A recording is transcribed by Frapp Intelligence, so an officer who
  // hasn't answered its question meets it first (#7569), as today's upload
  // does; a yes carries on to the file.
  const { ensureConsent, consentDialog } = useMeetGate();

  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState<Asking>(null);
  const [chosen, setChosen] = useState<ChosenRecording | null>(null);
  const [reading, setReading] = useState(false);
  const [told, setTold] = useState(false);
  const [formProblem, setFormProblem] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  /** The upload this tab is sending: null after a reload. */
  const [sending, setSending] = useState<Sending | null>(null);
  const abort = useRef<AbortController | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const limits = availability.data
    ? {
        maxBytes: availability.data.max_bytes,
        maxSeconds: availability.data.max_seconds,
      }
    : null;
  const state = recording.data ?? null;

  // Leaving mid-upload loses it, so the browser asks first.
  useEffect(() => {
    if (!sending) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [sending]);
  useEffect(() => () => abort.current?.abort(), []);
  // Removed or replaced from elsewhere while this tab was sending: stop.
  const sendingId = sending?.uploadId ?? null;
  const serverUploadId = state?.upload_id ?? null;
  useEffect(() => {
    if (sendingId && state && serverUploadId !== sendingId) {
      abort.current?.abort();
    }
  }, [sendingId, serverUploadId, state]);

  async function openDialog() {
    setProblem(null);
    if (availability.data?.blocked === "consent_required") {
      try {
        if (!(await ensureConsent())) return;
      } catch {
        setProblem(MEETING_NOTES_COPY.consentCheckFailed);
        return;
      }
    }
    if (availability.data?.blocked === "chapter_off") {
      setProblem(MEETING_RECORDING_FAILURE_COPY.chapter_off);
      return;
    }
    setOpening(true);
    const id = meetingId ?? (await start());
    setOpening(false);
    if (!id) return;
    setStartedId(id);
    setChosen(null);
    setTold(false);
    setFormProblem(null);
    setOpen(true);
  }

  async function pick(file: File | undefined) {
    setFormProblem(null);
    setChosen(null);
    if (!file || !limits) return;
    setReading(true);
    const result = await inspectMeetingRecordingFile(file, limits);
    setReading(false);
    if ("problem" in result) setFormProblem(result.problem);
    else setChosen(result.chosen);
  }

  function pressUpload() {
    if (!chosen) {
      setFormProblem(COPY.chooseFirst);
      return;
    }
    if (!told) {
      setFormProblem(MEETING_RECORDING_NOTICE.unconfirmed);
      return;
    }
    if (state?.status === "ready" || state?.status === "transcribing") {
      setAsking("replace");
      return;
    }
    void upload();
  }

  async function upload() {
    if (!chosen || !meetingId) return;
    const { file, seconds } = chosen;
    let target;
    try {
      const started = await begin.mutateAsync({
        id: meetingId,
        body: {
          file_name: file.name.slice(0, 200),
          mime_type: file.type || null,
          size_bytes: file.size,
          duration_seconds: Math.round(seconds),
          notice_confirmed: true,
        },
      });
      target = started.upload;
      if (!target) throw new Error("no upload");
    } catch (error) {
      const code = codeOf(error);
      setFormProblem(
        code === "meeting.standards_refused"
          ? STANDARDS_MEETING_NOTE
          : code === "ai.consent.required"
            ? MEETING_RECORDING_FAILURE_COPY.consent_required
            : code === "ai.chapter_off"
              ? MEETING_RECORDING_FAILURE_COPY.chapter_off
              : errorCopy(error, COPY.startFailed),
      );
      return;
    }

    setOpen(false);
    const controller = new AbortController();
    abort.current = controller;
    const uploadId = target.upload_id;
    setSending({ uploadId, sent: 0, total: file.size });
    try {
      await uploadResumable(
        blobSource(file),
        {
          bucket: target.bucket,
          path: target.path,
          token: target.token,
          contentType: target.content_type,
        },
        {
          supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
          signal: controller.signal,
          onProgress: (sent, total) => setSending({ uploadId, sent, total }),
        },
      );
      await confirmUploaded.mutateAsync({ id: meetingId, uploadId });
    } catch (error) {
      if (controller.signal.aborted) return;
      // Nothing half-sent is kept: only this upload, as another tab may
      // have replaced it since.
      void remove
        .mutateAsync({ id: meetingId, uploadId })
        .catch(() => undefined);
      setProblem(
        error instanceof ResumableUploadError
          ? error.failure === "network"
            ? COPY.network
            : error.failure === "too_large"
              ? COPY.tooLarge
              : COPY.refused
          : errorCopy(error, COPY.didntFinish),
      );
    } finally {
      abort.current = null;
      setSending(null);
    }
  }

  async function removeIt() {
    if (!meetingId) return;
    const own = sending?.uploadId;
    abort.current?.abort();
    setProblem(null);
    try {
      await remove.mutateAsync({
        id: meetingId,
        ...(own ? { uploadId: own } : {}),
      });
    } catch {
      setProblem(COPY.removeFailed);
    }
  }

  const offered = !!availability.data?.available || !!availability.data?.blocked;
  const interrupted = state?.status === "uploading" && !sending;
  const busy =
    opening || begin.isPending || confirmUploaded.isPending || remove.isPending;

  // The one line under the row, and the one thing to do about it.
  let line: { tone: "quiet" | "bad"; text: string } | null = null;
  let action: { label: string; run: () => void } | null = null;
  const percent =
    sending && sending.total > 0
      ? Math.floor((sending.sent / sending.total) * 100)
      : sending
        ? 0
        : null;
  if (sending) {
    line = { tone: "quiet", text: COPY.uploading(percent ?? 0, formatBytes(sending.total)) };
    action = { label: COPY.cancel, run: () => void removeIt() };
  } else if (problem) {
    line = { tone: "bad", text: problem };
  } else if (interrupted) {
    line = { tone: "bad", text: COPY.interrupted };
  } else if (state?.status === "transcribing") {
    line = { tone: "quiet", text: COPY.transcribing(state.duration_seconds ?? 0) };
    action = { label: COPY.stop, run: () => setAsking("stop") };
  } else if (state?.status === "ready") {
    line = {
      tone: "quiet",
      text: COPY.ready(state.duration_seconds ?? 0, state.speaker_count),
    };
  } else if (state?.status === "failed") {
    line = {
      tone: "bad",
      text: state.failure_message ?? MEETING_RECORDING_FAILURE_COPY.failed,
    };
  }
  const uploaded = state?.status === "ready" || state?.status === "transcribing";

  const button = offered ? (
    <Button
      size="small"
      pending={busy || !!sending}
      onClick={() => void openDialog()}
    >
      {uploaded ? COPY.uploadAnother : MINUTES_NOT_YET_COPY.upload}
    </Button>
  ) : null;

  const lineNode = line ? (
    <div className="fr:flex fr:flex-col fr:gap-2">
      <div className="fr:flex fr:items-start fr:gap-3">
        <p
          role="status"
          className={
            line.tone === "bad"
              ? "fr:m-0 fr:min-w-0 fr:flex-1 fr:text-meta fr:text-bad"
              : "fr:m-0 fr:min-w-0 fr:flex-1 fr:text-meta fr:text-text-muted"
          }
        >
          {line.text}
        </p>
        {action ? (
          <Button size="small" pending={busy} onClick={action.run}>
            {action.label}
          </Button>
        ) : null}
      </div>
      {percent !== null ? (
        <div
          role="progressbar"
          aria-label={COPY.progress}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          className="fr:h-1 fr:overflow-hidden fr:rounded-full fr:bg-fill-active"
        >
          <div
            className="fr:h-full fr:bg-text-muted fr:transition-all"
            style={{ width: `${percent}%` }}
          />
        </div>
      ) : null}
    </div>
  ) : null;

  const dialogs = (
    <>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!begin.isPending) setOpen(next);
        }}
        title={MEETING_RECORDING_NOTICE.heading}
        line={MEETING_RECORDING_NOTICE.rule}
        size="wide"
        actions={
          <>
            <Button
              size="small"
              pending={begin.isPending}
              onClick={() => setOpen(false)}
            >
              {COPY.cancel}
            </Button>
            <Button
              size="small"
              variant="main"
              pending={reading || begin.isPending}
              onClick={pressUpload}
            >
              {COPY.upload}
            </Button>
          </>
        }
      >
        <div className="fr:flex fr:flex-col fr:gap-4">
          <figure className="fr:m-0 fr:flex fr:flex-col fr:gap-1.5">
            <figcaption className="fr:text-meta fr:text-text-muted">
              {MEETING_RECORDING_NOTICE.scriptLabel}
            </figcaption>
            <blockquote className="fr:m-0 fr:rounded-control fr:border fr:border-line fr:px-control-inset fr:py-2.5 fr:text-body">
              {MEETING_RECORDING_NOTICE.script}
            </blockquote>
          </figure>
          <p className="fr:m-0 fr:text-label fr:text-text-muted">
            {MEETING_RECORDING_NOTICE.whatHappens}{" "}
            {MEETING_RECORDING_NOTICE.standards}
          </p>
          <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-3">
            <input
              ref={fileInput}
              id={`${ids}-file`}
              type="file"
              accept={MEETING_RECORDING_ACCEPT}
              hidden
              onChange={(event) => {
                void pick(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
            <Button
              size="small"
              pending={reading || begin.isPending}
              onClick={() => fileInput.current?.click()}
            >
              {chosen ? COPY.chooseAnother : COPY.choose}
            </Button>
            <p className="fr:m-0 fr:min-w-0 fr:flex-1 fr:text-meta fr:break-words fr:text-text-muted">
              {reading
                ? COPY.reading
                : chosen
                  ? `${chosen.file.name} · ${meetingRecordingLengthLabel(chosen.seconds)} · ${formatBytes(chosen.file.size)}`
                  : limits
                    ? COPY.formats(limits.maxSeconds)
                    : null}
            </p>
          </div>
          <Checkbox
            checked={told}
            onCheckedChange={(checked) => {
              setTold(checked);
              setFormProblem(null);
            }}
          >
            {MEETING_RECORDING_NOTICE.confirmLabel}
          </Checkbox>
          <div aria-live="polite">
            {formProblem ? (
              <p className="fr:m-0 fr:text-meta fr:text-bad">{formProblem}</p>
            ) : null}
          </div>
        </div>
      </Dialog>
      <Dialog
        open={asking !== null}
        onOpenChange={(next) => {
          if (!next) setAsking(null);
        }}
        title={asking === "stop" ? COPY.stopTitle : COPY.replaceTitle}
        line={
          asking === "stop"
            ? COPY.stopBody
            : state?.status === "ready"
              ? COPY.replaceReady
              : COPY.replaceTranscribing
        }
        actions={
          <>
            <Button size="small" onClick={() => setAsking(null)}>
              {COPY.cancel}
            </Button>
            <Button
              size="small"
              variant={asking === "stop" ? "danger" : "main"}
              onClick={() => {
                const was = asking;
                setAsking(null);
                if (was === "stop") void removeIt();
                else void upload();
              }}
            >
              {asking === "stop" ? COPY.stop : COPY.replace}
            </Button>
          </>
        }
      />
      {consentDialog}
    </>
  );

  return {
    offered,
    button,
    open: () => void openDialog(),
    line: lineNode,
    dialogs,
  };
}
