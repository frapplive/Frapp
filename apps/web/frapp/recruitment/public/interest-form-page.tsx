"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  interestFormErrorCopy,
  usePublicInterestForm,
  useStartInterestFormCode,
  useSubmitInterestForm,
  useVerifyInterestFormCode,
  type InterestFormSubmitted,
  type InterestFormVerified,
  type PublicInterestForm,
} from "@repo/hooks";
import { canTryAgain } from "@repo/hooks/error-copy";
import { useFieldFailure } from "@repo/hooks/use-failure-line";
import type { FormQuestion } from "@repo/chat-core/forms";
import { formatWeekdayDay } from "@repo/formatting";
import {
  COUNCIL_FORM_COPY,
  INTEREST_FORM_CODE_LENGTH,
  INTEREST_FORM_CODE_RESEND_SECONDS,
  INTEREST_FORM_COPY as COPY,
  INTEREST_FORM_NAME_MAX_LENGTH,
  INTEREST_FORM_PHONE_MAX_LENGTH,
  INTEREST_FORM_REFERRER_MAX_LENGTH,
  interestFormDoneLine,
  interestFormFieldProblems,
  INTEREST_FORM_REFUSAL,
  isPlainSchoolEmail,
  schoolCodeSentLine,
  schoolEmailPlaceholder,
  schoolResendWaitLine,
  toastLine,
} from "@repo/validation";
import { codeOf, statusOf } from "@repo/api-sdk";
import { Button } from "@repo/ui/web/button";
import { Checkbox } from "@repo/ui/web/checkbox";
import {
  actionFailure,
  type ActionFailure,
  useFailureToast,
} from "@repo/ui/web/failure-toast";
import { Field, TextField } from "@repo/ui/web/field";
import { ErrorCard } from "@repo/ui/web/error-card";
import { SkeletonLine, Skeleton } from "@repo/ui/web/skeleton";
import { CodeBoxes } from "@repo/ui/web/code-boxes";
import { ChapterPicks } from "./chapter-picks";
import { PublicHeader, PublicNotice } from "./public-header";
import { QuestionField, type QuestionAnswer } from "./question-field";

type Answers = Record<string, QuestionAnswer>;

type FormDraft = {
  /** The verified email address this in-memory draft belongs to. */
  email: string;
  firstName: string;
  lastName: string;
  preferred: string;
  classYear: string;
  phone: string;
  referrer: string;
  answers: Answers;
  /** On a council's form, the chapters ticked. */
  chapterIds: readonly string[];
  /** The ones the page arrived ticked with: unticking one leaves that chapter. */
  arrivedTicked: readonly string[];
  agree: boolean;
};

function draftFromPrefill(verified: InterestFormVerified): FormDraft {
  const prefill = verified.prefill;
  return {
    email: verified.email,
    firstName: prefill?.first_name ?? "",
    lastName: prefill?.last_name ?? "",
    preferred: prefill?.preferred_name ?? "",
    classYear: prefill?.class_year ? String(prefill.class_year) : "",
    phone: prefill?.phone ?? "",
    referrer: "",
    answers: {},
    // What they picked before, on any form: leaving one ticked keeps it.
    chapterIds: verified.chapter_ids,
    arrivedTicked: verified.chapter_ids,
    agree: false,
  };
}

/** A label with today's "Optional" after it, in the field's own words. */
function optional(label: string): string {
  return `${label} · ${COPY.optional}`;
}

/**
 * The public interest form in the new look (3G9, #7422; R15Recruit "The
 * email check", R14Signups): what a PNM opens from a chapter's QR code, with
 * no account. Built for a phone browser, as Google Forms and Typeform open
 * from a link, but it checks the address first, as a school sign-up does:
 *
 * 1. the email, then the six-digit code sent to it; nothing of the form
 *    shows until the code is entered, so a stranger who types someone's
 *    address learns nothing;
 * 2. the form, filled with what this address last gave;
 * 3. the approved consent text above the button, never behind a link, and
 *    the required "I agree, and I'm 18 or older".
 *
 * A council's form (#8802) is the same page with its chapters to tick, and
 * says when its season opens while it isn't open.
 *
 * Its words are today's page's, exactly (`INTEREST_FORM_COPY`): the
 * privacy and consent lines are Paul's to change, so this step changes the
 * look and nothing a prospect reads.
 */
export function InterestFormPage({
  slug,
  src,
}: {
  slug: string;
  src: string | null;
}) {
  const form = usePublicInterestForm(slug, src);
  const [verified, setVerified] = useState<InterestFormVerified | null>(null);
  const [draft, setDraft] = useState<FormDraft | null>(null);
  const [done, setDone] = useState<InterestFormSubmitted | null>(null);
  // Why the page went back to the email step: a proof that timed out.
  const [notice, setNotice] = useState<string | null>(null);

  if (form.isPending) return <FormSkeleton />;
  // Only when there is no form to show: a background refetch that fails
  // keeps the form already on screen, and what was typed into it.
  if (!form.data) {
    if (statusOf(form.error) === 404) {
      return (
        <PublicNotice title={COPY.notFoundTitle} body={COPY.notFoundBody} />
      );
    }
    return (
      <ErrorCard
        title={COPY.loadFailedTitle}
        error={form.error}
        onRetry={() => void form.refetch()}
        retrying={form.isFetching}
      />
    );
  }
  const data = form.data;
  const council = data.kind === "council";

  return (
    <div className="fr:flex fr:flex-col fr:gap-6">
      <PublicHeader chapter={data.chapter} />
      {done ? (
        council ? (
          <CouncilDone council={data.chapter.name} chapters={done.chapters} />
        ) : (
          <PublicNotice
            title={COPY.doneTitle}
            body={interestFormDoneLine(data.chapter.name)}
          />
        )
      ) : !data.is_open ? (
        <PublicNotice
          title={council ? COUNCIL_FORM_COPY.closedTitle : COPY.closedTitle}
          body={
            !council
              ? COPY.closedBody
              : data.opens_at
                ? COUNCIL_FORM_COPY.opens(
                    formatWeekdayDay(data.opens_at, new Date()) ?? "",
                  )
                : COUNCIL_FORM_COPY.closedBody
          }
        />
      ) : (
        <>
          {data.blurb ? (
            <p className="fr:m-0 fr:text-body fr:whitespace-pre-line fr:text-text">
              {data.blurb}
            </p>
          ) : null}
          {verified && draft ? (
            <DetailsStep
              slug={slug}
              form={data}
              verified={verified}
              draft={draft}
              onDraftChange={(update) =>
                setDraft((current) => (current ? update(current) : current))
              }
              onTimedOut={() => {
                setNotice(COPY.checkTimedOut);
                setVerified(null);
              }}
              onChaptersChanged={() => void form.refetch()}
              onDone={(submitted) => {
                setDraft(null);
                setDone(submitted);
              }}
            />
          ) : (
            <VerifyStep
              slug={slug}
              form={data}
              initialEmail={draft?.email ?? ""}
              notice={notice}
              onVerified={(next) => {
                setNotice(null);
                setDraft((current) =>
                  current &&
                  current.email.toLowerCase() === next.email.toLowerCase()
                    ? current
                    : draftFromPrefill(next),
                );
                setVerified(next);
              }}
            />
          )}
        </>
      )}
    </div>
  );
}

/** Signed up on a council's form, with the chapters they picked. */
function CouncilDone({
  council,
  chapters,
}: {
  council: string;
  chapters: readonly string[];
}) {
  return (
    <PublicNotice
      title={COUNCIL_FORM_COPY.doneTitle}
      body={
        chapters.length > 0
          ? COUNCIL_FORM_COPY.doneChapters
          : COUNCIL_FORM_COPY.doneNone(council)
      }
    >
      {chapters.length > 0 ? (
        <ul className="fr:m-0 fr:mb-3 fr:flex fr:list-none fr:flex-col fr:gap-1 fr:p-0 fr:text-body fr:text-text">
          {chapters.map((name) => (
            <li key={name}>{name}</li>
          ))}
        </ul>
      ) : null}
      <p className="fr:m-0 fr:text-body fr:text-text-muted">
        {COUNCIL_FORM_COPY.doneEmailed}
      </p>
    </PublicNotice>
  );
}

/** The loaded header's shape, so nothing jumps when the form lands. */
function FormSkeleton() {
  return (
    <Skeleton label="Opening the form" className="fr:flex fr:flex-col fr:gap-6">
      <SkeletonLine width="short" size="meta" />
      <div className="fr:flex fr:items-center fr:gap-4">
        <span
          aria-hidden="true"
          className="fr:block fr:size-face-large fr:shrink-0 fr:rounded-tile fr:bg-fill-active"
        />
        <div className="fr:flex fr:flex-1 fr:flex-col fr:gap-2">
          <SkeletonLine width="long" />
          <SkeletonLine width="medium" size="meta" />
        </div>
      </div>
      <span
        aria-hidden="true"
        className="fr:block fr:h-control-large fr:w-full fr:rounded-control fr:bg-fill-active"
      />
    </Skeleton>
  );
}

/** The seconds left before another code may be sent; 0 once it may. */
function useResendWait(until: number | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (until === null) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a new wait starts counting from now
    setNow(Date.now());
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(tick);
  }, [until]);
  return until === null ? 0 : Math.max(0, Math.ceil((until - now) / 1000));
}

/** Step 1: the email, then the code. */
function VerifyStep({
  slug,
  form,
  initialEmail,
  notice,
  onVerified,
}: {
  slug: string;
  form: PublicInterestForm;
  /** The last verified address, kept when a timed-out check brings them back. */
  initialEmail: string;
  /** Why the visitor is back here, shown until they send a code. */
  notice: string | null;
  onVerified: (verified: InterestFormVerified) => void;
}) {
  const start = useStartInterestFormCode(slug);
  const verify = useVerifyInterestFormCode(slug);
  const [email, setEmail] = useState(initialEmail);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState("");
  // A wrong code or address is said beside its field; a code that couldn't go
  // or be checked, in the error toast.
  const { error, failure, refuse, say, clear } = useFieldFailure();
  const again = useRef<() => void>(undefined);
  useFailureToast(failure, {
    track: "interest-form-page: code failed",
    retry: () => again.current?.(),
  });
  const [resendAt, setResendAt] = useState<number | null>(null);
  const wait = useResendWait(resendAt);
  const school = form.verify.school_name;
  const domains = form.verify.domains;

  function send(event?: FormEvent) {
    event?.preventDefault();
    clear();
    if (!isPlainSchoolEmail(email)) {
      refuse(COPY.notAnEmail);
      return;
    }
    start.mutate(email.trim(), {
      onSuccess: (sent) => {
        setSentTo(sent.email);
        setCode("");
        setResendAt(
          Date.now() +
            (sent.resend_after_seconds ?? INTEREST_FORM_CODE_RESEND_SECONDS) *
              1000,
        );
      },
      onError: (caught) => {
        again.current = () => send();
        say(
          caught,
          interestFormErrorCopy(caught, COPY.sendFailed),
          COPY.sendFailed,
        );
      },
    });
  }

  function check(typed: string) {
    clear();
    if (typed.length !== INTEREST_FORM_CODE_LENGTH || !sentTo) {
      refuse(COPY.codeIncomplete);
      return;
    }
    verify.mutate(
      { email: sentTo, code: typed },
      {
        onSuccess: onVerified,
        onError: (caught) => {
          again.current = () => check(typed);
          // A wrong code leaves the boxes empty for the right one; one that
          // couldn't be checked stays, so Try again sends the same digits.
          if (!canTryAgain(caught)) setCode("");
          say(
            caught,
            interestFormErrorCopy(caught, COPY.verifyFailed),
            COPY.verifyFailed,
          );
        },
      },
    );
  }

  if (!sentTo) {
    return (
      <form className="fr:flex fr:flex-col fr:gap-4" onSubmit={send} noValidate>
        {notice ? (
          <p role="status" className="fr:m-0 fr:text-body fr:text-text">
            {notice}
          </p>
        ) : null}
        <Field
          label={school ? COPY.schoolEmailLabel : COPY.emailLabel}
          error={error}
        >
          <TextField
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            value={email}
            placeholder={
              domains.length
                ? schoolEmailPlaceholder(domains)
                : "you@example.com"
            }
            onChange={(event) => {
              setEmail(event.target.value);
              // Try again would send to the address before this one.
              clear();
            }}
          />
        </Field>
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">
          {COPY.emailHint}
        </p>
        <div>
          <Button
            label={COPY.sendCode}
            type="submit"
            variant="main"
            pending={start.isPending}
          />
        </div>
      </form>
    );
  }

  const errorId = "interest-form-code-error";
  return (
    <form
      className="fr:flex fr:flex-col fr:gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        check(code);
      }}
      noValidate
    >
      <p className="fr:m-0 fr:text-body fr:text-text">
        {schoolCodeSentLine(sentTo)}
      </p>
      <CodeBoxes
        value={code}
        onChange={(typed) => {
          setCode(typed);
          clear();
        }}
        length={INTEREST_FORM_CODE_LENGTH}
        label={COPY.codeLabel}
        invalid={Boolean(error)}
        describedBy={error ? errorId : undefined}
        checking={verify.isPending}
        onComplete={check}
      />
      <div aria-live="polite">
        {error ? (
          <p id={errorId} className="fr:m-0 fr:text-meta fr:text-bad">
            {error}
          </p>
        ) : null}
      </div>
      <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-2">
        <Button
          label={COPY.verify}
          type="submit"
          variant="main"
          pending={verify.isPending}
        />
        <Button
          label={wait > 0 ? schoolResendWaitLine(wait) : COPY.resend}
          track="interest-form-page: school resend wait line"
          type="button"
          pending={start.isPending}
          // The wait counts down in the button's own words (R15Recruit).
          disabled={wait > 0}
          onClick={() => send()}
        />
        <Button
          label={COPY.useAnotherEmail}
          type="button"
          onClick={() => {
            setSentTo(null);
            clear();
            setResendAt(null);
          }}
        />
      </div>
    </form>
  );
}

/** Step 2: the fixed fields, a council's chapters, the questions, consent. */
function DetailsStep({
  slug,
  form,
  verified,
  draft,
  onDraftChange,
  onTimedOut,
  onChaptersChanged,
  onDone,
}: {
  slug: string;
  form: PublicInterestForm;
  verified: InterestFormVerified;
  draft: FormDraft;
  onDraftChange: (update: (current: FormDraft) => FormDraft) => void;
  onTimedOut: () => void;
  /** A picked chapter left the form meanwhile: read the list again. */
  onChaptersChanged: () => void;
  onDone: (submitted: InterestFormSubmitted) => void;
}) {
  const submit = useSubmitInterestForm(slug);
  const {
    firstName,
    lastName,
    preferred,
    classYear,
    phone,
    referrer,
    answers,
    chapterIds,
    arrivedTicked,
    agree,
  } = draft;
  const council = form.kind === "council";
  // One that left the form since it was ticked is no longer a pick.
  const picked = form.chapters
    .map((chapter) => chapter.id)
    .filter((id) => chapterIds.includes(id));
  const [problems, setProblems] = useState<Record<string, string>>({});
  const box = useRef<HTMLFormElement>(null);
  // The button is a long way under the first field: go to what stopped it.
  useEffect(() => {
    const first = box.current?.querySelector<HTMLElement>(
      "[aria-invalid], [data-problem]",
    );
    const control = first?.matches("input, textarea")
      ? first
      : first?.querySelector<HTMLElement>("input, textarea, button");
    control?.focus();
  }, [problems]);
  const [failure, setFailure] = useState<ActionFailure | null>(null);
  const questions = form.questions as FormQuestion[];

  function patch(fields: Partial<FormDraft>) {
    onDraftChange((current) => ({ ...current, ...fields }));
  }

  function validate(): Record<string, string> {
    const found: Record<string, string> = {
      ...interestFormFieldProblems({ firstName, lastName, classYear, phone }),
    };
    for (const question of questions) {
      const value = answers[question.id];
      const blank =
        value === undefined ||
        (typeof value === "string" && !value.trim()) ||
        (Array.isArray(value) && value.length === 0);
      if (question.required && blank) found[question.id] = COPY.answerRequired;
    }
    if (!agree) found.agree = COPY.agreeRequired;
    return found;
  }

  useFailureToast(failure, {
    track: "interest-form-page: send failed",
    retry: () => send(),
  });

  function send(event?: FormEvent) {
    event?.preventDefault();
    setFailure(null);
    const found = validate();
    setProblems(found);
    if (Object.keys(found).length > 0) return;
    const cleaned: Record<string, string | string[]> = {};
    for (const [key, value] of Object.entries(answers)) {
      if (value !== undefined) cleaned[key] = value;
    }
    submit.mutate(
      {
        proof: verified.proof,
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        preferred_name: preferred.trim() || null,
        class_year: classYear.trim() ? Number(classYear.trim()) : null,
        phone: phone.trim() || null,
        answers: cleaned,
        ...(council
          ? {
              chapter_ids: picked,
              left_chapter_ids: form.chapters
                .map((chapter) => chapter.id)
                .filter(
                  (id) => arrivedTicked.includes(id) && !picked.includes(id),
                ),
            }
          : {}),
        referrer: form.ask_referrer ? referrer.trim() || null : null,
        source_label: form.source_label,
        agree: true,
        consent_version: form.consent.version,
      },
      {
        onSuccess: onDone,
        onError: (error) => {
          if (codeOf(error) === INTEREST_FORM_REFUSAL.badProof) {
            onTimedOut();
            return;
          }
          if (codeOf(error) === INTEREST_FORM_REFUSAL.chaptersChanged) {
            onChaptersChanged();
          }
          setFailure(
            actionFailure(
              error,
              toastLine(
                COPY.submitFailed,
                interestFormErrorCopy(error, COPY.submitFailed),
              ),
            ),
          );
        },
      },
    );
  }

  return (
    <form
      ref={box}
      className="fr:flex fr:flex-col fr:gap-5"
      onSubmit={send}
      noValidate
    >
      <p className="fr:m-0 fr:text-label fr:text-text-muted">
        {verified.email}
      </p>
      <div className="fr:flex fr:flex-col fr:gap-2">
        <div className="fr:grid fr:grid-cols-2 fr:gap-3">
          <Field label={COPY.firstName}>
            <TextField
              autoComplete="given-name"
              value={firstName}
              maxLength={INTEREST_FORM_NAME_MAX_LENGTH}
              aria-invalid={problems.name ? true : undefined}
              onChange={(event) => patch({ firstName: event.target.value })}
            />
          </Field>
          <Field label={COPY.lastName}>
            <TextField
              autoComplete="family-name"
              value={lastName}
              maxLength={INTEREST_FORM_NAME_MAX_LENGTH}
              aria-invalid={problems.name ? true : undefined}
              onChange={(event) => patch({ lastName: event.target.value })}
            />
          </Field>
        </div>
        <div aria-live="polite">
          {problems.name ? (
            <p className="fr:m-0 fr:text-meta fr:text-bad">{problems.name}</p>
          ) : null}
        </div>
      </div>
      <Field label={optional(COPY.preferredName)}>
        <TextField
          autoComplete="nickname"
          value={preferred}
          maxLength={INTEREST_FORM_NAME_MAX_LENGTH}
          onChange={(event) => patch({ preferred: event.target.value })}
        />
      </Field>
      <div className="fr:grid fr:grid-cols-2 fr:gap-3">
        <Field label={optional(COPY.classYear)} error={problems.classYear}>
          <TextField
            inputMode="numeric"
            value={classYear}
            maxLength={4}
            placeholder={String(new Date().getFullYear() + 4)}
            onChange={(event) => patch({ classYear: event.target.value })}
          />
        </Field>
        <Field label={optional(COPY.phone)} error={problems.phone}>
          <TextField
            type="tel"
            autoComplete="tel"
            value={phone}
            maxLength={INTEREST_FORM_PHONE_MAX_LENGTH}
            onChange={(event) => patch({ phone: event.target.value })}
          />
        </Field>
      </div>

      {council && form.chapters.length > 0 ? (
        <ChapterPicks
          chapters={form.chapters}
          picked={picked}
          onChange={(chapterIds) => patch({ chapterIds })}
        />
      ) : null}

      {questions.length > 0 ? (
        <ol className="fr:m-0 fr:flex fr:list-none fr:flex-col fr:gap-5 fr:p-0">
          {questions.map((question, index) => (
            <QuestionField
              key={question.id}
              index={index}
              question={question}
              value={answers[question.id]}
              onChange={(value) =>
                onDraftChange((current) => ({
                  ...current,
                  answers: { ...current.answers, [question.id]: value },
                }))
              }
              problem={problems[question.id]}
            />
          ))}
        </ol>
      ) : null}

      {form.ask_referrer ? (
        <Field label={optional(COPY.referrer)}>
          <TextField
            value={referrer}
            maxLength={INTEREST_FORM_REFERRER_MAX_LENGTH}
            placeholder={COPY.referrerHint}
            onChange={(event) => patch({ referrer: event.target.value })}
          />
        </Field>
      ) : null}

      <p className="fr:m-0 fr:text-meta fr:text-text-muted">
        {form.consent.runs.map((run, at) =>
          run.strong ? (
            <strong key={at} className="fr:font-semibold fr:text-text">
              {run.text}
            </strong>
          ) : (
            <span key={at}>{run.text}</span>
          ),
        )}
      </p>
      <div
        data-problem={problems.agree ? true : undefined}
        className="fr:flex fr:flex-col fr:gap-2"
      >
        <div className="fr:rounded-group fr:border fr:border-line fr:bg-raised fr:p-3">
          <Checkbox
            track="interest-form-page: agree label"
            checked={agree}
            onCheckedChange={(checked) => patch({ agree: checked })}
          >
            {form.consent.agree_label}
          </Checkbox>
        </div>
        <div aria-live="polite">
          {problems.agree ? (
            <p className="fr:m-0 fr:text-meta fr:text-bad">{problems.agree}</p>
          ) : null}
        </div>
      </div>

      <div>
        <Button
          label={
            submit.isPending
              ? (council ? COUNCIL_FORM_COPY : COPY).submitting
              : (council ? COUNCIL_FORM_COPY : COPY).submit
          }
          track="interest-form-page: sign up"
          type="submit"
          variant="main"
          pending={submit.isPending}
        />
      </div>
    </form>
  );
}
