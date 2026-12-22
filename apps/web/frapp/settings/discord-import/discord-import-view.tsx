"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  DISCORD_CONNECT_MESSAGES,
  useCancelDiscordImport,
  useClearDiscordImport,
  useDeleteDiscordImport,
  useDiscordImports,
  useStartDiscordImport,
} from "@repo/hooks";
import { failureLine } from "@repo/hooks/error-copy";
import {
  currentImport,
  importStage,
} from "@repo/hooks/discord-import/current-import";
import {
  DELETE_IMPORT_STARTED,
  deleteImportConfirmation,
  type DeleteImportConfirmation,
} from "@repo/hooks/discord-import/delete-import-copy";
import type { ImportRow } from "@repo/hooks/discord-import/import-progress";
import type { ImportSource } from "@repo/hooks/discord-import/staged";
import { useBotUsable } from "@repo/hooks/discord-import/use-bot-usable";
import { DISCORD_ROUTES_WRITE_FOR_MEMBERS } from "@/lib/discord-error-copy";
import { useNetwork } from "@/lib/providers/network-provider";
import { Button } from "../../ui/button";
import { Dialog } from "../../ui/dialog";
import { Group } from "../../ui/row";
import { LinkButton, SectionHeader } from "../../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../../ui/states";
import { errorToast, toast } from "../../ui/toast";
import { ImportWizard, type WizardStep } from "./import-wizard";
import {
  ImportDeleting,
  ImportFinished,
  ImportIssues,
  ImportLanding,
  ImportRunning,
} from "./states";
import { ImportChannels } from "./watch-panel";

/** Where the wizard opens: the step after "Choose how" for a picked source. */
type WizardStart = { source: ImportSource | null; step: WizardStep };

const FIRST_STEP: Record<ImportSource, WizardStep> = {
  bot: "connect",
  upload: "consent",
};

/** The view's words that aren't a step's or a state's. */
export const DISCORD_IMPORT_VIEW_WORDS = {
  loading: "Loading the import",
  offline: "Reconnect to load your chapter's Discord import.",
  errorTitle: "Couldn't load the import",
  stale: "Couldn't refresh the import. This is the last update that loaded.",
  retry: "Try again",
  backToImport: "Import",
  issuesTitle: "Didn't come over",
  stopping: "Stopping the import.",
  resuming: "Resuming the import.",
  cancel: "Cancel",
} as const;

/**
 * What Discord's return left on the address (`old-links.ts` sends today's
 * `?tool=discord-import` to Chat's view with it): `wizard=bot` reopens the
 * connect step, `handshake` is the one-time token it spends, `discord` is
 * the outcome's code, and `page=issues` opens what didn't come over.
 */
export type DiscordReturn = {
  handshake: string | null;
  resumeBot: boolean;
  page: "issues" | null;
};

/**
 * Reads Discord's return off the address ONCE, says its outcome, and takes
 * the marks off. The Chat page calls it whatever the viewer may do, as
 * today's page did outside its permission gate: the handshake is a one-time
 * credential, and an address is the most-copied place a value can sit, so
 * it comes off even when the view never opens (no permission, a failed
 * read).
 *
 * Read into state, never live: `useSearchParams()` re-renders without the
 * marks once they are stripped, and a view that opens later, once the
 * permissions load, would land on "Choose how" with the token lost.
 *
 * `?discord=` carries a code, never text: the API keeps Discord's own
 * `error_description` off the address, since outside words in our own
 * chrome are a phishing surface. The sentences are
 * `DISCORD_CONNECT_MESSAGES`, and a code it doesn't know says nothing.
 */
export function useDiscordReturn(): DiscordReturn {
  const searchParams = useSearchParams();
  const [found] = useState<DiscordReturn>(() => ({
    handshake: searchParams.get("handshake"),
    resumeBot: searchParams.get("wizard") === "bot",
    page: searchParams.get("page") === "issues" ? "issues" : null,
  }));
  const announced = useRef(false);
  const outcome = searchParams.get("discord");
  useEffect(() => {
    if (announced.current) return;
    const url = new URL(window.location.href);
    const marked = ["discord", "wizard", "handshake"].some((key) =>
      url.searchParams.has(key),
    );
    if (!marked) return;
    announced.current = true;
    // `pending` isn't an outcome: the connect step is about to confirm the
    // parked server and say what actually happened.
    const known =
      outcome && outcome !== "pending"
        ? DISCORD_CONNECT_MESSAGES[outcome]
        : undefined;
    if (known)
      // Cancelling at Discord is the officer's own choice, not a failure.
      (known.variant === "success" || outcome === "declined"
        ? toast
        : errorToast)({
        line: known.message,
        track: "discord-import-view: message",
      });
    url.searchParams.delete("discord");
    url.searchParams.delete("wizard");
    url.searchParams.delete("handshake");
    window.history.replaceState(window.history.state, "", url.toString());
  }, [outcome]);
  return found;
}

const NO_RETURN: DiscordReturn = {
  handshake: null,
  resumeBot: false,
  page: null,
};

/**
 * Discord import, Chat's view in the new Settings (3H step 5, #7697;
 * P3HDiscord): the chapter's one import, in the state it is in. Nothing
 * imported shows what comes over and the two ways in; a running import
 * counts up; a finished one says what came over and what didn't; a
 * deleting one counts down. The API refuses a second import while the
 * first still holds its messages, so there is no list of jobs. Only an
 * admin who manages channels reaches it (`chapter-chat-page.tsx`), which
 * hands it what Discord's return left (`useDiscordReturn`).
 */
export function DiscordImportView({
  discordReturn = NO_RETURN,
}: {
  discordReturn?: DiscordReturn;
}) {
  const [handshake, setHandshake] = useState(discordReturn.handshake);
  const [wizard, setWizard] = useState<WizardStart | null>(() =>
    discordReturn.resumeBot ? { source: "bot", step: "connect" } : null,
  );
  const [issuesOpen, setIssuesOpen] = useState(discordReturn.page === "issues");
  // A resume is spent when its wizard closes, cancelled or started: kept,
  // a later start reopened on the connect step and confirmed the spent
  // handshake a second time.
  function closeWizard() {
    setWizard(null);
    setHandshake(null);
  }

  if (wizard) {
    // Above every state branch: the wizard holds every answer in its own
    // state, and a branch that unmounts it loses them.
    return (
      <ImportWizard
        initialSource={wizard.source}
        initialStep={wizard.step}
        handshake={handshake}
        onCancel={closeWizard}
        onStarted={closeWizard}
      />
    );
  }

  return (
    <ImportState
      issuesOpen={issuesOpen}
      onIssues={setIssuesOpen}
      openWizard={setWizard}
    />
  );
}

function ImportState({
  issuesOpen,
  onIssues,
  openWizard,
}: {
  issuesOpen: boolean;
  onIssues: (open: boolean) => void;
  openWizard: (start: WizardStart) => void;
}) {
  const words = DISCORD_IMPORT_VIEW_WORDS;
  const { isOffline } = useNetwork();
  const imports = useDiscordImports();
  const deleteImport = useDeleteDiscordImport();
  const cancelImport = useCancelDiscordImport();
  const clearImport = useClearDiscordImport();
  const startImport = useStartDiscordImport();
  const botAvailable = useBotUsable();
  // The delete confirmation lives above the read's branches: the import is
  // polled while it moves, and a dialog inside a branch that swaps out
  // would unmount and lose the admin's press (#2944).
  const [asking, setAsking] = useState<{
    row: ImportRow;
    words: DeleteImportConfirmation;
  } | null>(null);

  function failed(error: unknown, fallback: string) {
    errorToast({
      line: failureLine(error, fallback, DISCORD_ROUTES_WRITE_FOR_MEMBERS),
      track: "discord-import-view: error copy",
    });
  }

  async function stop(row: ImportRow) {
    try {
      await cancelImport.mutateAsync({ id: row.id });
      toast({ line: words.stopping, track: "discord-import-view: stopping" });
    } catch (error) {
      failed(error, "Could not stop the import.");
    }
  }

  // A failed import picks up where it stopped; its cutoff and mappings
  // are kept.
  async function resume(row: ImportRow) {
    try {
      await startImport.mutateAsync({ id: row.id });
      toast({ line: words.resuming, track: "discord-import-view: resuming" });
    } catch (error) {
      failed(error, "Could not resume the import.");
    }
  }

  async function dismiss(row: ImportRow) {
    try {
      await clearImport.mutateAsync({ id: row.id });
    } catch (error) {
      failed(error, "Could not clear the import.");
    }
  }

  async function purge(row: ImportRow) {
    try {
      await deleteImport.mutateAsync({ id: row.id });
      toast({ line: DELETE_IMPORT_STARTED });
    } catch (error) {
      failed(error, "Could not delete the import.");
    }
  }

  // One press used to start an irreversible purge (#2944); the dialog
  // names what goes, from the import as it reads now.
  function askToDelete(row: ImportRow) {
    setAsking({ row, words: deleteImportConfirmation(row) });
  }

  const dialog = (
    <Dialog
      track="discord-import-view: words title"
      open={asking !== null}
      onOpenChange={(open) => {
        if (!open) setAsking(null);
      }}
      title={asking?.words.title ?? ""}
      line={asking?.words.description}
      actions={
        <>
          <Button
            track="discord-import-view: cancel"
            onClick={() => setAsking(null)}
          >
            {words.cancel}
          </Button>
          <Button
            track="discord-import-view: confirm label"
            variant="danger"
            pending={deleteImport.isPending}
            onClick={() => {
              const row = asking?.row;
              setAsking(null);
              if (row) void purge(row);
            }}
          >
            {asking?.words.confirmLabel ?? ""}
          </Button>
        </>
      }
    />
  );

  // `data === undefined`, not `isError` alone: a failed background read
  // keeps what it held, and an admin watching a deletion count down keeps
  // the meter rather than an error over a read the next poll likely mends.
  if (imports.data === undefined) {
    if (imports.isError) {
      return (
        <ErrorCard
          title={words.errorTitle}
          error={imports.error}
          onRetry={() => void imports.refetch()}
        />
      );
    }
    if (isOffline || imports.isPaused) {
      return <EmptyLine>{words.offline}</EmptyLine>;
    }
    return (
      <Skeleton label={words.loading}>
        <Group>
          <SkeletonRow />
          <SkeletonRow />
        </Group>
      </Skeleton>
    );
  }

  const rows = (imports.data ?? []) as ImportRow[];
  const { current, lastDeleted, unfinished } = currentImport(rows);
  const stage = current ? importStage(current) : null;

  // What didn't come over, for a finished import. Asked for an import
  // that isn't finished (or none), the import shows instead.
  const issues = issuesOpen && current !== null && stage === "finished";

  return (
    <div className="fr:flex fr:flex-col fr:gap-3">
      {dialog}
      {/* What a failed refresh leaves is the last good read: say so, or a
          meter that stopped moving reads as stuck rather than stale. */}
      {imports.isError ? (
        <p className="fr:m-0 fr:flex fr:items-center fr:gap-2 fr:text-meta fr:text-warn">
          {words.stale}
          <LinkButton
            track="discord-import-view: retry"
            onClick={() => void imports.refetch()}
          >
            {words.retry}
          </LinkButton>
        </p>
      ) : null}
      {issues ? (
        <>
          <div>
            <LinkButton
              track="discord-import-view: back to import"
              onClick={() => onIssues(false)}
            >
              {words.backToImport}
            </LinkButton>
          </div>
          <SectionHeader title={words.issuesTitle} />
          <ImportIssues row={current} />
        </>
      ) : current === null ? (
        <ImportLanding
          botAvailable={botAvailable}
          onPick={(source) => openWizard({ source, step: FIRST_STEP[source] })}
          lastDeleted={lastDeleted}
          onDismissDeleted={() => lastDeleted && void dismiss(lastDeleted)}
          unfinished={unfinished}
          onDeleteUnfinished={() => unfinished && askToDelete(unfinished)}
          deleting={deleteImport.isPending}
        />
      ) : stage === "importing" ? (
        <ImportRunning
          row={current}
          onStop={() => void stop(current)}
          stopping={cancelImport.isPending}
          channels={<ImportChannels row={current} moving />}
        />
      ) : stage === "deleting" ? (
        <ImportDeleting row={current} />
      ) : (
        <ImportFinished
          row={current}
          onDelete={() => askToDelete(current)}
          deleting={deleteImport.isPending}
          onResume={() => void resume(current)}
          resuming={startImport.isPending}
          channels={<ImportChannels row={current} moving={false} />}
          onOpenIssues={() => onIssues(true)}
        />
      )}
    </div>
  );
}

/** Today's words for a viewer the import isn't open to (`writing.md` §7). */
export const DISCORD_IMPORT_GATE_WORDS = {
  denied:
    "Your role can't import Discord history. Ask your chapter president for access.",
  offline: "Reconnect to check whether you can import Discord history.",
  errorTitle: "Couldn't check your access",
} as const;

/**
 * The view for an address that opens the import before the viewer's
 * permissions can say it's theirs: a read that failed or waits for the
 * network isn't a refusal, so it offers a retry (today's page's gate,
 * `offlineFallback`), and a refusal says who to ask (`deniedFallback`).
 */
export function DiscordImportGate({
  reason,
  error,
  onRetry,
}: {
  reason: "denied" | "offline" | "error";
  error?: unknown;
  onRetry?: () => void;
}) {
  const words = DISCORD_IMPORT_GATE_WORDS;
  if (reason === "error") {
    return (
      <ErrorCard title={words.errorTitle} error={error} onRetry={onRetry} />
    );
  }
  return (
    <EmptyLine
      action={
        reason === "offline" && onRetry ? (
          <LinkButton onClick={onRetry}>
            {DISCORD_IMPORT_VIEW_WORDS.retry}
          </LinkButton>
        ) : undefined
      }
    >
      {reason === "offline" ? words.offline : words.denied}
    </EmptyLine>
  );
}
