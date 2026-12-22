"use client";

import { useState } from "react";
import { formatTimeOfDay } from "@repo/formatting";
import {
  useAddInterestFormLabel,
  useInterestFormSettings,
  useUpdateInterestForm,
  type RushPipelineCandidate,
} from "@repo/hooks";
import { errorCopy, failureLine } from "@repo/hooks/error-copy";
import { featurePage } from "@repo/hooks/settings-feature-page";
import { settingsPagePath } from "@repo/hooks/settings-pages";
import { useFieldFailure } from "@repo/hooks/use-failure-line";
import {
  RUSH_SIGNUPS_WORDS as WORDS,
  rushSignupCodes,
  rushSignedUpAt,
  rushSignupsToday,
  type RushSignupCode,
} from "@repo/hooks/rush-signups";
import { rushMayBeDuplicate } from "@repo/hooks/rush-work";
import {
  CONTROL_WORDS,
  INTEREST_FORM_LABEL_MAX_LENGTH,
  INTEREST_FORM_LABELS_MAX,
} from "@repo/validation";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Face } from "../ui/face";
import { useFailureToast } from "../ui/failure-toast";
import { Field, TextField } from "../ui/field";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { StatusSymbol } from "../ui/status-symbol";
import { Switch } from "../ui/switch";
import { S } from "../ui/symbol";
import { errorToast } from "../ui/toast";

/** How many of today's sign-ups show before "Show all". */
const TODAY_SHOWN = 3;

/** The sign-up form's view in Settings › Recruitment (`?view=interest-form`). */
const FORM_SETTINGS_PATH = `${settingsPagePath(featurePage("recruitment"))}?view=interest-form`;

/**
 * Recruitment's Sign-ups (R14Signups, #6457 step 3G6): the interest form,
 * its codes and today's sign-ups in one view, for everyone who can open
 * Recruitment (the settings read takes `rush:view`), so a recruiter at the
 * table can show a code. Opening or closing the form and adding a code are
 * `rush:manage`'s, as every change to the form is.
 *
 * - **Sign-up form:** open or closed, a switch that saves at once, and how
 *   many questions it asks. For `rush:manage`, Questions opens the form in
 *   Settings › Recruitment (3F, #6456), where the questions are changed, as
 *   R14Signups' chevron draws; Settings lists that page for no one else.
 *   "Who hears about a sign-up" isn't drawn: the settings read doesn't
 *   carry it.
 * - **Codes:** each code, then the link with no code; New code adds one.
 *   Picking one opens its QR code beside (`CodeCard`). The board's counts
 *   per code wait on the pipeline read carrying each prospect's code (B0).
 * - **Today:** who signed up on the form today, newest first; a row opens
 *   the prospect. Give to recruiters opens the List on prospects with no
 *   owner, where Give to works one at a time (giving many is #7477).
 */
export function RecruitmentSignups({
  candidates,
  today,
  openCode,
  onOpenCode,
  onOpen,
  onGive,
  canManage,
  writable,
}: {
  candidates: readonly RushPipelineCandidate[];
  /** `YYYY-MM-DD` on this device. */
  today: string;
  /** The code open beside, by its id (`""` for the link with no code). */
  openCode: string | null;
  onOpenCode: (code: RushSignupCode) => void;
  onOpen: (candidate: RushPipelineCandidate) => void;
  onGive: () => void;
  /** `rush:manage`: the switch and New code show. */
  canManage: boolean;
  /** No paid-write hold: the switch and New code show. */
  writable: boolean;
}) {
  const settings = useInterestFormSettings();
  const update = useUpdateInterestForm();
  const [adding, setAdding] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const signups = rushSignupsToday(candidates, today);
  const shown = showAll ? signups : signups.slice(0, TODAY_SHOWN);

  if (!settings.data) {
    return settings.isError ? (
      <ErrorCard
        title={WORDS.cantLoad}
        error={settings.error}
        retrying={settings.isFetching}
        onRetry={() => void settings.refetch()}
      />
    ) : (
      <Skeleton label={WORDS.form}>
        <SkeletonRow lead="none" />
        <SkeletonRow lead="none" />
      </Skeleton>
    );
  }
  if (!settings.data.offered || !settings.data.form) {
    return <EmptyLine>{WORDS.notOffered}</EmptyLine>;
  }
  const form = settings.data.form;
  const codes = rushSignupCodes(settings.data);
  const canChange = canManage && writable;
  const canAddCode =
    canChange && settings.data.labels.length < INTEREST_FORM_LABELS_MAX;

  return (
    <div className="fr:flex fr:flex-col fr:gap-6 fr:pb-6">
      <Group>
        <Row
          title={WORDS.form}
          trailing={
            <span className="fr:flex fr:items-center fr:gap-3">
              <span className="fr:text-meta fr:text-text-muted">
                {form.is_open ? WORDS.open : WORDS.closed}
              </span>
              {canChange ? (
                <Switch
                  label={WORDS.openSwitch}
                  checked={form.is_open}
                  disabled={update.isPending}
                  onCheckedChange={(open) =>
                    update.mutate(
                      { is_open: open },
                      {
                        onError: (error) =>
                          errorToast({
                            line: failureLine(
                              error,
                              open ? WORDS.failed.open : WORDS.failed.close,
                            ),
                          }),
                      },
                    )
                  }
                />
              ) : null}
            </span>
          }
        />
        {/* Settings › Recruitment lists the form only for a role that changes
            it, so the row opens it only for one. */}
        <Row
          title={WORDS.questions}
          href={canManage ? FORM_SETTINGS_PATH : undefined}
          trailing={
            <span className="fr:flex fr:items-center fr:gap-2 fr:text-meta fr:text-text-muted fr:tabular-nums">
              {form.questions.length}
              {canManage ? (
                <S.open
                  aria-hidden="true"
                  className="fr:size-icon-small fr:text-text-faint"
                />
              ) : null}
            </span>
          }
        />
      </Group>

      <section className="fr:flex fr:flex-col fr:gap-1">
        <SectionHeader
          title={WORDS.codes}
          count={settings.data.labels.length}
          action={
            canAddCode ? (
              <LinkButton onClick={() => setAdding(true)}>
                {WORDS.newCode}
              </LinkButton>
            ) : undefined
          }
        />
        <Group>
          {codes.map((code) => (
            <Row
              key={code.id ?? ""}
              lead={<S.qrCode aria-hidden="true" className="fr:size-icon" />}
              title={code.name}
              current={openCode === (code.id ?? "")}
              onOpen={() => onOpenCode(code)}
              trailing={
                <S.open
                  aria-hidden="true"
                  className="fr:size-icon-small fr:text-text-faint"
                />
              }
            />
          ))}
        </Group>
      </section>

      <section className="fr:flex fr:flex-col fr:gap-1">
        <SectionHeader
          title={WORDS.today}
          count={signups.length}
          action={
            signups.length > 0 ? (
              <LinkButton onClick={onGive}>{WORDS.giveToRecruiters}</LinkButton>
            ) : undefined
          }
        />
        {signups.length === 0 ? (
          <EmptyLine>{WORDS.noneToday}</EmptyLine>
        ) : (
          <Group>
            {shown.map((candidate) => (
              <Row
                key={candidate.id}
                lead={<Face size="medium" name={candidate.display_name} />}
                title={candidate.display_name}
                meta={formatTimeOfDay(rushSignedUpAt(candidate))}
                trailing={
                  rushMayBeDuplicate(candidate) ? (
                    <StatusSymbol status="duplicate" />
                  ) : undefined
                }
                onOpen={() => onOpen(candidate)}
              />
            ))}
            {signups.length > shown.length ? (
              <div role="listitem" className="fr:px-4 fr:py-2.5">
                <LinkButton
                  track="signups: show all"
                  onClick={() => setShowAll(true)}
                >
                  {WORDS.showAll(signups.length)}
                </LinkButton>
              </div>
            ) : null}
          </Group>
        )}
      </section>

      <NewCodeDialog open={adding} onOpenChange={setAdding} />
    </div>
  );
}

/** New code: one name, in a centred dialog; the API folds it to a slug. */
function NewCodeDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const add = useAddInterestFormLabel();
  const [label, setLabel] = useState("");
  const { error: problem, failure, say, clear } = useFieldFailure();
  const typed = label.trim();

  const submit = () => {
    if (!typed || add.isPending) return;
    clear();
    add.mutate(typed, {
      onSuccess: () => {
        setLabel("");
        onOpenChange(false);
      },
      onError: (error) =>
        say(
          error,
          errorCopy(error, WORDS.failed.addCode),
          WORDS.failed.addCode,
        ),
    });
  };
  useFailureToast(failure, {
    track: "signups: add code failed",
    retry: submit,
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && add.isPending) return;
        clear();
        onOpenChange(next);
      }}
      title={WORDS.newCode}
      line={WORDS.newCodeHint}
      actions={
        <>
          <Button variant="quiet" onClick={() => onOpenChange(false)}>
            {CONTROL_WORDS.cancel}
          </Button>
          <Button
            type="submit"
            form="recruitment-new-code"
            variant="main"
            pending={add.isPending}
            unmet={typed ? null : WORDS.newCodeField}
          >
            {WORDS.addCode}
          </Button>
        </>
      }
    >
      <form
        id="recruitment-new-code"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <Field label={WORDS.newCodeField} error={problem}>
          <TextField
            value={label}
            autoFocus
            autoComplete="off"
            maxLength={INTEREST_FORM_LABEL_MAX_LENGTH}
            onChange={(event) => {
              setLabel(event.target.value);
              clear();
            }}
          />
        </Field>
      </form>
    </Dialog>
  );
}
