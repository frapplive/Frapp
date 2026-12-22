"use client";

import { DRIVE_STATUS_WORDS } from "@repo/hooks/google-drive-line";
import { toastLine } from "@repo/validation";
import { useEffect, useRef, useState } from "react";
import {
  DRIVE_STATUS_WORDS as WORDS,
  RESOURCES_WORDS,
  driveFolderUrl,
  useConnectGoogleDrive,
  useConnectPickedGoogleDrive,
  useGoogleDriveStatus,
} from "@repo/hooks";
import { codeOf } from "@repo/api-sdk";
import { errorCopy } from "@repo/hooks/error-copy";
import { useFieldFailure } from "@repo/hooks/use-failure-line";
import {
  DRIVE_SHARE_BY_HAND,
  DRIVE_SHARE_CHECK_MS,
  DRIVE_SHARE_WAIT_MS,
  DrivePickerError,
  isPassingDriveFailure,
  forgetDrivePickerSignIn,
  pickDriveFolder,
  preloadDrivePicker,
  type DrivePickerConfig,
  type PickedFolder,
} from "@/lib/google-drive-picker";
import { Button } from "../ui/button";
import { CopyButton } from "../ui/copy-button";
import { Dialog } from "../ui/dialog";
import {
  actionFailure,
  type ActionFailure,
  useFailureToast,
} from "../ui/failure-toast";
import { Field, TextField } from "../ui/field";
import { Group, Row } from "../ui/row";
import { S } from "../ui/symbol";
import { toast } from "../ui/toast";

function refusal(caught: unknown): string {
  return errorCopy(caught, DRIVE_STATUS_WORDS.cantConnect, {
    serverWritesForMembers: true,
  });
}

/**
 * Connect Google Drive in the new look (R4Empty; 3C11, then 3C13 for the
 * picker, #7505). Where this server has Google's picker
 * (`GoogleDriveStatusDto.picker`), choosing the folder in Google's own
 * window comes first and the folder's link is one press away, as today's
 * Drive panel has it (#5583). Comparable: Notion's and Slack's Google Drive
 * connections, which open Google's picker first.
 *
 * A pick connects at once. Google lets that sign-in share only an empty
 * folder with Frapp, so for any other the dialog shows Frapp's address to
 * share it with in Drive and connects by itself once the share lands
 * (Paul's pick, 2026-11-25). The folder comes in open; who sees it is the
 * folder's own Who can see and edit, from Drive's settings.
 *
 * One picker module serves both apps (`lib/google-drive-picker.ts`, opened
 * to the new tree in `scripts/web-plumbing-modules.cjs`), so one sign-in
 * and one load of Google's scripts serve whichever is showing.
 */
export function ConnectDriveDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const status = useGoogleDriveStatus({ enabled: open });
  const picker = status.data?.picker ?? null;
  const email = status.data?.service_account_email ?? null;
  // Each Connect starts on Google's picker, whatever the last one used.
  const [byLink, setByLink] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setByLink(false);
  }
  const flow = usePickedConnect(picker, open && !byLink, onClose);

  // Google's window opens over the page, so the dialog steps aside while it
  // is up: a modal dialog would hold the pointer away from it.
  return (
    <Dialog
      open={open && !flow.picking}
      onOpenChange={(next) => (next ? undefined : onClose())}
      title={WORDS.connectTitle}
    >
      {!open ? null : picker && !byLink ? (
        <PickView
          flow={flow}
          email={email}
          onClose={onClose}
          onUseLink={() => setByLink(true)}
        />
      ) : (
        <LinkForm
          email={email}
          onClose={onClose}
          onUsePicker={picker ? () => setByLink(false) : null}
        />
      )}
    </Dialog>
  );
}

type PickFlow = ReturnType<typeof usePickedConnect>;

/**
 * Picking and connecting a picked folder, kept outside the dialog's body so
 * it lives while the dialog steps aside for Google's window. Closing the
 * dialog forgets it; a check still running then lands on nothing.
 */
export function usePickedConnect(
  picker: DrivePickerConfig | null,
  active: boolean,
  onConnected: () => void,
) {
  const connect = useConnectPickedGoogleDrive();
  const [picking, setPicking] = useState(false);
  const [folder, setFolder] = useState<PickedFolder | null>(null);
  const [failure, setFailure] = useState<ActionFailure | null>(null);
  const [shareStep, setShareStep] = useState(false);
  const [waitingSince, setWaitingSince] = useState<number | null>(null);
  // Bumped by every new pick and by closing: an answer for an older one is
  // dropped. The ref follows it for the async answers to read.
  const [round, setRound] = useState(0);
  const generation = useRef(round);
  useEffect(() => {
    generation.current = round;
  }, [round]);
  // The round whose check is in flight: one at a time per pick, so a new
  // pick never waits on (or is skipped for) the last one's check.
  const checking = useRef<number | null>(null);

  // Preloaded while the dialog is up, so Google's sign-in window opens
  // straight from the press (browsers block a popup opened long after it).
  useEffect(() => {
    if (active && picker) void preloadDrivePicker().catch(() => undefined);
  }, [active, picker]);

  const [wasActive, setWasActive] = useState(active);
  if (active !== wasActive) {
    setWasActive(active);
    if (!active) {
      setRound((last) => last + 1);
      setFolder(null);
      setFailure(null);
      setShareStep(false);
      setWaitingSince(null);
    }
  }

  async function attempt(picked: PickedFolder, quiet: boolean) {
    const mine = generation.current;
    if (checking.current === mine) return;
    checking.current = mine;
    try {
      await connect.mutateAsync({
        folderId: picked.id,
        accessToken: picked.accessToken,
      });
      if (mine !== generation.current) return;
      toast({
        line: WORDS.connectedFolder(picked.name || WORDS.untitledFolder),
        track: "drive-connect: connected folder",
      });
      onConnected();
    } catch (caught) {
      if (mine !== generation.current) return;
      if (codeOf(caught) === DRIVE_SHARE_BY_HAND) {
        // Keep the folder and the sign-in: once it's shared, the same
        // request connects it.
        setShareStep(true);
        if (!quiet) setWaitingSince(Date.now());
        return;
      }
      if (quiet && isPassingDriveFailure(caught)) return;
      // A folder they can only view, a school account that blocks sharing
      // out, a folder another chapter has, or an expired sign-in: pick
      // again, with Google's account chooser.
      forgetDrivePickerSignIn();
      setFolder(null);
      setShareStep(false);
      setWaitingSince(null);
      setFailure(
        actionFailure(
          caught,
          toastLine(DRIVE_STATUS_WORDS.cantConnect, refusal(caught)),
        ),
      );
    } finally {
      if (checking.current === mine) checking.current = null;
    }
  }

  async function choose() {
    if (picking || !picker) return;
    setFailure(null);
    setPicking(true);
    let result: PickedFolder | null = null;
    try {
      result = await pickDriveFolder(picker);
    } catch (caught) {
      setFailure({
        line:
          caught instanceof DrivePickerError ? caught.message : WORDS.cantPick,
        retry: true,
      });
    } finally {
      setPicking(false);
    }
    // Closed without a pick: the last folder, if any, stays.
    if (!result) return;
    generation.current += 1;
    setRound(generation.current);
    setFolder(result);
    setShareStep(false);
    setWaitingSince(null);
    void attempt(result, false);
  }

  // While the officer shares it in Drive: check every few seconds, and at
  // once when they come back to this tab, for ten minutes. Paused while
  // Google's window is up, where a pick may replace the folder.
  const attemptRef = useRef(attempt);
  useEffect(() => {
    attemptRef.current = attempt;
  });
  useEffect(() => {
    if (!folder || waitingSince === null || picking) return;
    const check = () => {
      if (Date.now() - waitingSince > DRIVE_SHARE_WAIT_MS) {
        setWaitingSince(null);
        return;
      }
      void attemptRef.current(folder, true);
    };
    const timer = window.setInterval(check, DRIVE_SHARE_CHECK_MS);
    window.addEventListener("focus", check);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", check);
    };
  }, [folder, waitingSince, picking]);

  // Either way the next try starts from picking a folder.
  useFailureToast(failure, {
    track: "drive-connect: pick failed",
    retry: () => void choose(),
  });

  return {
    picking,
    folder,
    shareStep,
    waiting: waitingSince !== null,
    connecting: connect.isPending && waitingSince === null,
    choose: () => void choose(),
    /** After the wait ran out: ask once more, and wait again. */
    checkAgain: () => {
      if (folder) void attempt(folder, false);
    },
  };
}

function PickView({
  flow,
  email,
  onClose,
  onUseLink,
}: {
  flow: PickFlow;
  email: string | null;
  onClose: () => void;
  onUseLink: () => void;
}) {
  const { folder, shareStep, waiting, connecting } = flow;
  return (
    <div className="fr:flex fr:flex-col fr:gap-4.5">
      <p className="fr:m-0 fr:text-label fr:text-text-muted">
        {WORDS.pickLine}
      </p>
      <div className="fr:flex fr:flex-col fr:gap-2">
        <Group>
          <Row
            lead={
              <S.folder
                aria-hidden="true"
                className="fr:size-icon-small fr:text-text-muted"
              />
            }
            title={
              folder ? folder.name || WORDS.untitledFolder : WORDS.chooseFolder
            }
            meta={folder ? WORDS.pickAgain : undefined}
            onOpen={flow.picking || connecting ? undefined : flow.choose}
            trailing={
              <S.open
                aria-hidden="true"
                className="fr:size-icon-small fr:text-text-faint"
              />
            }
          />
        </Group>
      </div>
      {shareStep && folder ? (
        <ShareByHand
          folderId={folder.id}
          email={email}
          waiting={waiting}
          onCheck={flow.checkAgain}
        />
      ) : null}
      <div className="fr:flex fr:flex-wrap fr:items-center fr:justify-between fr:gap-2">
        <Button size="small" variant="quiet" onClick={onUseLink}>
          {WORDS.useLink}
        </Button>
        <Button size="small" onClick={onClose}>
          {RESOURCES_WORDS.cancel}
        </Button>
      </div>
    </div>
  );
}

/**
 * The one step Google leaves to the officer: share the picked folder with
 * Frapp's address in Drive. While `waiting`, the dialog connects by itself
 * once they have; after that, Check again asks once more.
 */
function ShareByHand({
  folderId,
  email,
  waiting,
  onCheck,
}: {
  folderId: string;
  email: string | null;
  waiting: boolean;
  onCheck: () => void;
}) {
  return (
    <div className="fr:flex fr:flex-col fr:gap-3 fr:rounded-group fr:border fr:border-line fr:bg-raised fr:px-4 fr:py-3">
      <p className="fr:m-0 fr:text-label fr:font-semibold">
        {WORDS.shareTitle}
      </p>
      <p className="fr:m-0 fr:text-meta fr:text-text-muted">
        {WORDS.shareLine}
      </p>
      {email ? <ShareAddress email={email} /> : null}
      <div className="fr:flex fr:flex-wrap fr:items-center fr:justify-between fr:gap-2">
        <Button size="small" asChild>
          <a
            href={driveFolderUrl(folderId)}
            target="_blank"
            rel="noopener noreferrer"
          >
            {WORDS.openFolder}
            <S.opens aria-hidden="true" />
          </a>
        </Button>
        {waiting ? (
          <p role="status" className="fr:m-0 fr:text-meta fr:text-text-muted">
            {WORDS.waiting}
          </p>
        ) : (
          <Button size="small" variant="main" onClick={onCheck}>
            {WORDS.checkShare}
          </Button>
        )}
      </div>
    </div>
  );
}

/** Frapp's address, to share the folder with, and its Copy. */
function ShareAddress({ email }: { email: string }) {
  return (
    <div className="fr:flex fr:min-w-0 fr:items-center fr:gap-2">
      <code className="fr:min-w-0 fr:flex-1 fr:truncate fr:select-all fr:text-meta">
        {email}
      </code>
      <CopyButton
        value={email}
        label={WORDS.copyAddress}
        failed={WORDS.copyFailed}
      />
    </div>
  );
}

/** Connect by the folder's link, once it is shared with Frapp. */
function LinkForm({
  email,
  onClose,
  onUsePicker,
}: {
  email: string | null;
  onClose: () => void;
  /** Back to Google's picker, where this server has one. */
  onUsePicker: (() => void) | null;
}) {
  const connect = useConnectGoogleDrive();
  const [link, setLink] = useState("");
  const { error, failure, say, clear } = useFieldFailure();
  const trimmed = link.trim();

  const submit = () => {
    if (!trimmed || connect.isPending) return;
    clear();
    connect.mutate(
      { folderLink: trimmed },
      {
        onSuccess: () => {
          toast({ line: WORDS.connected });
          onClose();
        },
        onError: (caught) =>
          say(caught, refusal(caught), DRIVE_STATUS_WORDS.cantConnect),
      },
    );
  };
  useFailureToast(failure, {
    track: "drive-connect: link failed",
    retry: submit,
  });

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      className="fr:flex fr:flex-col fr:gap-4.5"
    >
      <p className="fr:m-0 fr:text-label fr:text-text-muted">
        {WORDS.connectLine(email)}
      </p>
      <Field label={WORDS.folderLink} error={error}>
        <TextField
          size="base"
          autoFocus
          value={link}
          placeholder={WORDS.folderLinkPlaceholder}
          onChange={(event) => {
            setLink(event.target.value);
            clear();
          }}
        />
      </Field>
      <div className="fr:flex fr:flex-wrap fr:items-center fr:justify-end fr:gap-2">
        {onUsePicker ? (
          <Button
            size="small"
            variant="quiet"
            className="fr:mr-auto"
            onClick={onUsePicker}
          >
            {WORDS.usePicker}
          </Button>
        ) : null}
        <Button size="small" onClick={onClose}>
          {RESOURCES_WORDS.cancel}
        </Button>
        <Button
          size="small"
          variant="main"
          type="submit"
          pending={connect.isPending}
          unmet={trimmed ? null : WORDS.folderLink}
        >
          {WORDS.connect}
        </Button>
      </div>
    </form>
  );
}
