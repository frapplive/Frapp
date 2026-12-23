"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  SCHOOL_SEARCH_MIN_LENGTH,
  schoolStepErrorCopy,
  startFailureOf,
  useConfirmSchoolVerification,
  useDebouncedValue,
  useSchoolSearch,
  useSendAgainCountdown,
  useStartSchoolVerification,
  useStartStepFailed,
  type RecordStartStep,
  type SchoolSummary,
} from "@repo/hooks";
import { canTryAgain } from "@repo/hooks/error-copy";
import { useFieldFailure } from "@repo/hooks/use-failure-line";
import { timing } from "@repo/theme/tokens";
import {
  SCHOOL_CODE_LENGTH,
  SCHOOL_CODE_RESEND_SECONDS,
  SCHOOL_STEP_COPY as WORDS,
  schoolCodeSentLine,
  schoolEmailPlaceholder,
  schoolResendWaitLine,
  schoolVerifiedLine,
  toastLine,
} from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { Button } from "../ui/button";
import { CodeBoxes } from "../ui/code-boxes";
import {
  actionFailure,
  type ActionFailure,
  useFailureToast,
} from "../ui/failure-toast";
import { Field, SearchField, TextField } from "../ui/field";
import { ErrorCard, Skeleton, SkeletonRow } from "../ui/states";

type Stage =
  | { kind: "pick" }
  | { kind: "email"; school: SchoolSummary }
  | { kind: "code"; school: SchoolSummary; sentTo: string; wait: number }
  | { kind: "done"; school: SchoolSummary };

/** What `SchoolVerify` records to on a page outside the start funnel. */
const UNCOUNTED: RecordStartStep = () => false;

/** Records why a call of the school check failed. */
function useCheckFailed(record: RecordStartStep) {
  const { isOffline } = useNetwork();
  return (error: unknown) =>
    record({
      step: "verify-school",
      outcome: "failed",
      reason: startFailureOf(error, isOffline),
    });
}

/**
 * Proving a school email in the new look (#8150): pick the school, type an
 * address on its own domain, type the six-digit code sent to it, and
 * "You're verified at <school>". The same beats and words as today's school
 * step (`SCHOOL_STEP_COPY`; `spec/behavior/onboarding.md` § After joining),
 * drawn with the new kit: the search is the founding flow's (a dimmed last
 * answer while the next is out), the code is sign-in's boxes, which check
 * themselves at six digits. It works the way Handshake's and Discord
 * Student Hubs' school check does: only an address on the school's domain
 * counts, proved by a code.
 *
 * It sits inside a page's own pane and draws no frame or way out: the page
 * around it has those. Confirming refreshes the caller's schools
 * (`useConfirmSchoolVerification`), so a page reading `useMySchools` moves
 * on by itself; the done stage holds the verified line until it does.
 *
 * On the way to starting a council the page passes the start funnel's
 * `record`, and how the check goes is its `verify-school` (#8874). Anywhere
 * else nothing is counted.
 */
export function SchoolVerify({
  record = UNCOUNTED,
  onDone,
}: {
  record?: RecordStartStep;
  onDone: () => void;
}) {
  const [stage, setStage] = useState<Stage>({ kind: "pick" });
  // Kept here, not in each stage, so Change and Use another email come back
  // to what was typed.
  const [query, setQuery] = useState("");
  const [email, setEmail] = useState("");

  if (stage.kind === "done") {
    return (
      <div className="fr:flex fr:flex-col fr:gap-3">
        <p role="status" className="fr:m-0 fr:text-body fr:text-text">
          {schoolVerifiedLine(stage.school.name)}
        </p>
        {/* The page moves on once it reads the school; this asks again if
            that read failed. */}
        <Button variant="main" className="fr:w-full" onClick={onDone}>
          {WORDS.continue}
        </Button>
      </div>
    );
  }
  if (stage.kind === "pick") {
    return (
      <PickSchool
        query={query}
        record={record}
        onQuery={setQuery}
        onPick={(school) => setStage({ kind: "email", school })}
      />
    );
  }
  const change = () => setStage({ kind: "pick" });
  return (
    <div className="fr:flex fr:flex-col fr:gap-4">
      <ChosenSchool school={stage.school} onChange={change} />
      {stage.kind === "email" ? (
        <SchoolEmail
          school={stage.school}
          record={record}
          email={email}
          onEmail={setEmail}
          onSent={(sentTo, wait) =>
            setStage({ kind: "code", school: stage.school, sentTo, wait })
          }
        />
      ) : (
        <SchoolCode
          // A new send starts the boxes and the wait over.
          key={`${stage.sentTo}:${stage.wait}`}
          school={stage.school}
          record={record}
          sentTo={stage.sentTo}
          wait={stage.wait}
          onVerified={() => setStage({ kind: "done", school: stage.school })}
          onAnotherEmail={() =>
            setStage({ kind: "email", school: stage.school })
          }
        />
      )}
    </div>
  );
}

/**
 * The search and a row per school. A school that can't verify students yet
 * says so under the list and stays picked, so the founder sees why.
 */
function PickSchool({
  query,
  record,
  onQuery,
  onPick,
}: {
  query: string;
  record: RecordStartStep;
  onQuery: (query: string) => void;
  onPick: (school: SchoolSummary) => void;
}) {
  const [unready, setUnready] = useState<SchoolSummary | null>(null);
  const debounced = useDebouncedValue(query, timing.searchDebounce);
  const search = useSchoolSearch(debounced);
  const trimmed = debounced.trim();
  const asked = trimmed.length >= SCHOOL_SEARCH_MIN_LENGTH;
  const rows = Array.isArray(search.data) ? search.data : [];
  const { isOffline } = useNetwork();
  useStartStepFailed(
    record,
    "verify-school",
    asked && search.isError ? search.error : null,
    isOffline,
  );

  let results: React.ReactNode = null;
  if (asked && search.isError) {
    results = (
      <ErrorCard
        title={WORDS.searchFailed}
        error={search.error}
        onRetry={() => void search.refetch()}
        retrying={search.isFetching}
      />
    );
  } else if (asked && search.isPending) {
    results = (
      <Skeleton
        label={WORDS.searchLabel}
        className="fr:overflow-hidden fr:rounded-group fr:border fr:border-line fr:bg-raised"
      >
        <div role="list" aria-hidden="true">
          <SkeletonRow lead="thing" />
          <SkeletonRow lead="thing" />
        </div>
      </Skeleton>
    );
  } else if (asked && rows.length === 0) {
    results = (
      <p className="fr:m-0 fr:text-meta fr:text-text-muted">
        {WORDS.noMatchNoSkip}
      </p>
    );
  } else if (asked) {
    results = (
      <ul
        aria-label={WORDS.searchLabel}
        className="fr:m-0 fr:flex fr:list-none fr:flex-col fr:max-h-picker-list fr:overflow-y-auto fr:rounded-group fr:border fr:border-line fr:bg-raised fr:p-0"
      >
        {rows.map((row) => (
          <li key={row.id} className="fr:border-line fr:not-last:border-b">
            <button
              type="button"
              aria-current={unready?.id === row.id || undefined}
              onClick={() => {
                if (row.verifiable) {
                  onPick(row);
                  return;
                }
                record({
                  step: "verify-school",
                  outcome: "failed",
                  reason: "not_set_up",
                });
                setUnready(row);
              }}
              className="fr:flex fr:w-full fr:cursor-pointer fr:flex-col fr:bg-transparent fr:p-3 fr:text-left fr:transition-colors fr:hover:bg-fill-hover fr:focus-visible:bg-fill-hover fr:focus-visible:outline-none"
            >
              <span className="fr:truncate fr:text-label fr:font-semibold fr:text-text">
                {row.name}
              </span>
              {row.short_name && row.short_name !== row.name ? (
                <span className="fr:truncate fr:text-meta fr:text-text-muted">
                  {row.short_name}
                </span>
              ) : null}
            </button>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div className="fr:flex fr:flex-col fr:gap-3">
      <SearchField
        value={query}
        onChange={(next) => {
          onQuery(next);
          setUnready(null);
        }}
        label={WORDS.searchLabel}
        placeholder={WORDS.searchPlaceholder}
        autoFocus
      />
      {results}
      {unready ? (
        <p role="status" className="fr:m-0 fr:text-meta fr:text-text-muted">
          {WORDS.notSetUp}
        </p>
      ) : null}
    </div>
  );
}

/** The picked school, one row, with Change to search again. */
function ChosenSchool({
  school,
  onChange,
}: {
  school: SchoolSummary;
  onChange: () => void;
}) {
  return (
    <div className="fr:flex fr:items-center fr:justify-between fr:gap-3 fr:rounded-group fr:border fr:border-line fr:bg-raised fr:px-3 fr:py-2">
      <span className="fr:flex fr:min-w-0 fr:flex-col">
        <span className="fr:truncate fr:text-label fr:font-semibold fr:text-text">
          {school.name}
        </span>
        {school.short_name && school.short_name !== school.name ? (
          <span className="fr:truncate fr:text-meta fr:text-text-muted">
            {school.short_name}
          </span>
        ) : null}
      </span>
      <Button variant="quiet" size="small" onClick={onChange}>
        {WORDS.change}
      </Button>
    </div>
  );
}

/** The school address, and Send code. */
function SchoolEmail({
  school,
  record,
  email,
  onEmail,
  onSent,
}: {
  school: SchoolSummary;
  record: RecordStartStep;
  email: string;
  onEmail: (email: string) => void;
  onSent: (sentTo: string, wait: number) => void;
}) {
  const start = useStartSchoolVerification();
  const failed = useCheckFailed(record);
  const { error, failure, refuse, say, clear } = useFieldFailure();
  const field = useRef<HTMLInputElement>(null);
  // Sending holds the field, which lets go of the focus; a send that failed
  // gives it back, so the fix is typed straight in.
  useEffect(() => {
    if ((error || failure) && !start.isPending) field.current?.focus();
  }, [error, failure, start.isPending]);

  async function send(event?: FormEvent) {
    event?.preventDefault();
    if (start.isPending) return;
    const address = email.trim();
    if (!address.includes("@")) {
      refuse(WORDS.notAnEmail);
      return;
    }
    clear();
    try {
      const sent = await start.mutateAsync({
        schoolId: school.id,
        email: address,
      });
      onSent(
        sent.email,
        sent.resend_after_seconds ?? SCHOOL_CODE_RESEND_SECONDS,
      );
    } catch (caught) {
      failed(caught);
      say(
        caught,
        schoolStepErrorCopy(caught, WORDS.sendFailed),
        WORDS.sendFailed,
      );
    }
  }
  useFailureToast(failure, {
    track: "school-verify: send code failed",
    retry: () => void send(),
  });

  return (
    <form
      noValidate
      className="fr:flex fr:flex-col fr:gap-3"
      onSubmit={(event) => void send(event)}
    >
      <Field label={WORDS.emailLabel} error={error}>
        <TextField
          type="email"
          autoComplete="email"
          autoFocus
          placeholder={schoolEmailPlaceholder(school.email_domains)}
          ref={field}
          value={email}
          disabled={start.isPending}
          onChange={(event) => {
            onEmail(event.target.value);
            clear();
          }}
        />
      </Field>
      <Button
        type="submit"
        variant="main"
        className="fr:w-full"
        pending={start.isPending}
      >
        {WORDS.sendCode}
      </Button>
    </form>
  );
}

/**
 * The six boxes, which check themselves once full, never the same wrong
 * code twice; Send a new code after the wait, and Use another email.
 */
function SchoolCode({
  school,
  record,
  sentTo,
  wait: initialWait,
  onVerified,
  onAnotherEmail,
}: {
  school: SchoolSummary;
  record: RecordStartStep;
  sentTo: string;
  wait: number;
  onVerified: () => void;
  onAnotherEmail: () => void;
}) {
  const start = useStartSchoolVerification();
  const confirm = useConfirmSchoolVerification();
  const wait = useSendAgainCountdown(initialWait);
  const failed = useCheckFailed(record);
  const [code, setCode] = useState("");
  // What the code itself got wrong, said under its boxes; anything else
  // that failed is a toast, with what to do again.
  const [error, setError] = useState<string | null>(null);
  const [failure, setFailure] = useState<
    (ActionFailure & { of: "verify" | "send" }) | null
  >(null);
  const [sentLine, setSentLine] = useState(sentTo);
  // A new send draws the boxes afresh, so they take the focus back from the
  // Send a new code button that the wait replaces.
  const [round, setRound] = useState(0);
  const lastTried = useRef<string | null>(null);

  async function verify(value: string) {
    if (confirm.isPending || value.length < SCHOOL_CODE_LENGTH) return;
    if (value === lastTried.current) return;
    lastTried.current = value;
    setError(null);
    setFailure(null);
    try {
      await confirm.mutateAsync({ schoolId: school.id, code: value });
      record({ step: "verify-school", outcome: "finished" });
      onVerified();
    } catch (caught) {
      failed(caught);
      lastTried.current = null;
      const line = schoolStepErrorCopy(caught, WORDS.verifyFailed);
      if (canTryAgain(caught)) {
        // The digits stay, so Try again sends the same ones.
        setFailure({
          line: toastLine(WORDS.verifyFailed, line),
          retry: true,
          of: "verify",
        });
        return;
      }
      setError(line);
      setCode("");
    }
  }

  async function sendAgain() {
    if (start.isPending) return;
    setError(null);
    setFailure(null);
    try {
      const sent = await start.mutateAsync({
        schoolId: school.id,
        email: sentLine,
      });
      setSentLine(sent.email);
      setCode("");
      setRound((count) => count + 1);
      lastTried.current = null;
      wait.restart(sent.resend_after_seconds ?? SCHOOL_CODE_RESEND_SECONDS);
    } catch (caught) {
      failed(caught);
      setFailure({
        ...actionFailure(
          caught,
          toastLine(
            WORDS.sendFailed,
            schoolStepErrorCopy(caught, WORDS.sendFailed),
          ),
        ),
        of: "send",
      });
    }
  }
  useFailureToast(failure, {
    track: "school-verify: code step failed",
    retry: () => void (failure?.of === "send" ? sendAgain() : verify(code)),
  });

  return (
    <div className="fr:flex fr:flex-col fr:gap-3">
      <p className="fr:m-0 fr:text-meta fr:text-text-muted">
        {schoolCodeSentLine(sentLine)}
      </p>
      <div className="fr:flex fr:justify-center">
        <CodeBoxes
          key={round}
          value={code}
          length={SCHOOL_CODE_LENGTH}
          label={WORDS.codeLabel}
          glow="gold"
          autoFocus
          invalid={error !== null}
          disabled={confirm.isPending}
          onChange={(next) => {
            setCode(next);
            setError(null);
            setFailure(null);
          }}
          onComplete={(value) => void verify(value)}
        />
      </div>
      {error ? (
        <p
          role="alert"
          className="fr:m-0 fr:text-center fr:text-meta fr:text-bad"
        >
          {error}
        </p>
      ) : null}
      {wait.seconds > 0 ? (
        <p className="fr:m-0 fr:text-center fr:text-meta fr:text-text-faint">
          {schoolResendWaitLine(wait.seconds)}
        </p>
      ) : (
        <Button
          variant="plain"
          size="small"
          className="fr:self-center"
          pending={start.isPending}
          onClick={() => void sendAgain()}
        >
          {WORDS.resend}
        </Button>
      )}
      <Button
        variant="plain"
        className="fr:w-full"
        disabled={confirm.isPending}
        onClick={onAnotherEmail}
      >
        {WORDS.useAnotherEmail}
      </Button>
    </div>
  );
}
