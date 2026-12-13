"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import {
  CircleAlert,
  ClipboardCopy,
  FileSpreadsheet,
  FileText,
  WifiOff,
} from "lucide-react";
import {
  FORM_RESPONSES_VIEWS,
  FORM_RESPONSES_VIEWS_LABEL,
  FORM_RESPONSES_WORDS,
  formAnswerText,
  formChoicePercent,
  formNotRespondedLabel,
  formQuestionAnsweredLine,
  formQuestionHeading,
  formResponsesLine,
  type FormResponsesView,
} from "@repo/chat-core/form-responses";
import {
  FORM_PAGE_WORDS,
  FORM_YES_NO_OPTIONS,
  type FormPageView,
  type FormPayload,
  type FormQuestion,
} from "@repo/chat-core/forms";
import type { ChatMessage } from "@repo/chat-core/types";
import {
  useFormFill,
  useFormPageRow,
  useFormResponses,
} from "@repo/hooks/form-page";
import { REPORTS_PAGE_WORDS } from "@repo/hooks/reports-settings";
import {
  FORM_PARAGRAPH_ANSWER_MAX_LENGTH,
  FORM_SHORT_ANSWER_MAX_LENGTH,
} from "@repo/validation";
import {
  exportReportRows,
  type ReportExportFormat,
} from "../settings/reports-export";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { cn } from "../ui/cn";
import { EmojiText } from "../ui/emoji";
import { TextArea, TextField } from "../ui/field";
import { Menu, type MenuEntry } from "../ui/menu";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { Picker } from "../ui/picker";
import { RadioGroup, RadioRow } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { Choice, ViewSwitch } from "../ui/segments";
import { EmptyLine, ErrorCard, Skeleton, SkeletonLine } from "../ui/states";
import { toast } from "../ui/toast";
import { useUnsavedGuard } from "../ui/unsaved-guard";

/**
 * A form a card opened, beside its conversation (#7590 part 3b): the form to
 * answer, or its creator's Responses. Today's chat opens both over the
 * conversation in a dialog (`components/chat/form-fill-dialog.tsx`,
 * `form-responses-dialog.tsx`); the new look docks a whole record or form in
 * place and keeps dialogs for a short question (rulebook § 2), so here it is
 * the one pane beside the conversation, as a thread, Pinned and the plus's
 * forms are, the way Slack opens a workflow's form beside the channel and
 * Google Forms reads one page of questions.
 *
 * The conversation hands it the card's live row on every render, so a close
 * or a delete that reaches the timeline reaches the open pane too; a form
 * deleted, or no longer drawn as a form, takes the pane with it. Its state
 * and its words are `@repo/hooks/form-page`, which the phone's screens share.
 */
export function FormPagePane({
  row,
  view,
  onClose,
  back,
}: {
  /** The card's live row: the conversation's copy, else the one opened. */
  row: ChatMessage | null;
  view: FormPageView;
  onClose: () => void;
  /** In a narrow window, back to the conversation. */
  back?: { to: string; onBack: () => void };
}) {
  const page = useFormPageRow(row);
  useEffect(() => {
    if (page.gone) onClose();
  }, [page.gone, onClose]);
  if (!page.message || !page.payload) return null;
  return view === "responses" ? (
    <FormResponsesPane
      key={page.message.id}
      messageId={page.message.id}
      payload={page.payload}
      onClose={onClose}
      back={back}
    />
  ) : (
    <FormFillPane
      key={page.message.id}
      messageId={page.message.id}
      payload={page.payload}
      onClose={onClose}
      back={back}
    />
  );
}

/** "Form · Closes Friday": the line under the title in the pane's header. */
function typeLine(head: string, rest: string | null): string {
  return rest ? `${head} · ${rest}` : head;
}

function FormFillPane({
  messageId,
  payload,
  onClose,
  back,
}: {
  messageId: string;
  payload: FormPayload;
  onClose: () => void;
  back?: { to: string; onBack: () => void };
}) {
  const fill = useFormFill(messageId, payload, {
    onSent: (line) => toast({ line }),
    onDone: onClose,
  });
  // Answers changed and not sent: the X and the back arrow ask first.
  const guard = useUnsavedGuard({ changed: fill.changed });
  const leave = () => guard.attempt(onClose);
  const commit = fill.closed ? null : (
    <Button
      variant="main"
      size="small"
      unmet={fill.sendUnmet}
      pending={fill.sending}
      onClick={() => void fill.send()}
    >
      {fill.sendLabel}
    </Button>
  );

  let questions: ReactNode;
  if (fill.pending && fill.note) {
    questions = null;
  } else if (fill.pending) {
    // The questions' own shape, a title over its control, so nothing moves
    // when the answers land.
    questions = (
      <Skeleton
        label={FORM_PAGE_WORDS.loadingAnswers}
        className="fr:flex fr:flex-col fr:gap-6"
      >
        {payload.questions.map((question) => (
          <div key={question.id} className="fr:flex fr:flex-col fr:gap-3">
            <SkeletonLine width="long" />
            <SkeletonLine width="full" className="fr:h-control-large" />
          </div>
        ))}
      </Skeleton>
    );
  } else if (!fill.loaded) {
    questions = (
      <ErrorCard
        title={FORM_PAGE_WORDS.loadFailed}
        error={fill.loadError ?? undefined}
        onRetry={fill.retry}
      />
    );
  } else {
    questions = (
      <ol className="fr:m-0 fr:flex fr:list-none fr:flex-col fr:gap-6 fr:p-0">
        {payload.questions.map((question, index) => (
          <QuestionField
            key={question.id}
            index={index}
            question={question}
            value={fill.current[question.id]}
            onChange={(value) => fill.setAnswer(question.id, value)}
            readOnly={fill.readOnly}
            problem={fill.problemOf(question.id)}
          />
        ))}
      </ol>
    );
  }

  return (
    <Pane width={back ? "fill" : "side"} aria-label={payload.title}>
      <PaneHeader
        compact
        stacked
        title={payload.title}
        meta={typeLine(FORM_PAGE_WORDS.form, fill.deadline)}
        back={
          back
            ? { to: back.to, onBack: () => guard.attempt(back.onBack) }
            : undefined
        }
        action={commit}
        onClose={back ? undefined : leave}
      />
      <form
        noValidate
        className="fr:flex fr:min-h-0 fr:flex-1 fr:flex-col"
        onSubmit={(event) => {
          event.preventDefault();
          void fill.send();
        }}
      >
        <PaneBody>
          <div className="fr:flex fr:flex-col fr:gap-2">
            {payload.description ? (
              <p className="fr:m-0 fr:text-body fr:whitespace-pre-wrap fr:break-words fr:text-text">
                <EmojiText text={payload.description} />
              </p>
            ) : null}
            <p className="fr:m-0 fr:text-meta fr:text-text-muted">
              {fill.notice}
            </p>
            {fill.note ? (
              <p
                role="status"
                className="fr:m-0 fr:flex fr:items-start fr:gap-2 fr:text-meta fr:text-text"
              >
                {fill.read === "offline" ? (
                  <WifiOff
                    aria-hidden="true"
                    className="fr:size-icon-small fr:shrink-0 fr:text-bad"
                  />
                ) : (
                  <CircleAlert
                    aria-hidden="true"
                    className="fr:size-icon-small fr:shrink-0 fr:text-bad"
                  />
                )}
                <span>{fill.note}</span>
              </p>
            ) : null}
          </div>
          {questions}
          {/* A long form also ends with its commit (rulebook § 9), with what
              stopped the last press beside it. */}
          {fill.problemLine || (commit && fill.loaded) ? (
            <div className="fr:flex fr:flex-wrap fr:items-center fr:justify-end fr:gap-3">
              {fill.problemLine ? (
                <p
                  role="alert"
                  className="fr:m-0 fr:mr-auto fr:text-meta fr:text-bad"
                >
                  {fill.problemLine}
                </p>
              ) : null}
              {commit && fill.loaded ? commit : null}
            </div>
          ) : null}
        </PaneBody>
      </form>
      {guard.dialog}
    </Pane>
  );
}

/**
 * One question: its title (starred when required), its control, and what
 * is wrong with its answer once Send was pressed. Text is typed; a dropdown
 * is the `Picker`; yes or no is a `Choice`; one of several is a
 * `RadioGroup`; checkboxes are `Checkbox`es. A question that isn't required
 * can have its one pick cleared.
 */
function QuestionField({
  index,
  question,
  value,
  onChange,
  readOnly,
  problem,
}: {
  index: number;
  question: FormQuestion;
  value: string | string[] | undefined;
  onChange: (value: string | string[] | undefined) => void;
  readOnly: boolean;
  problem: string | undefined;
}) {
  const id = useId();
  const labelId = `${id}-label`;
  const errorId = `${id}-error`;
  const invalid = problem ? true : undefined;
  const describedBy = problem ? errorId : undefined;
  const text = typeof value === "string" ? value : "";
  const picked = Array.isArray(value) ? value : [];
  const spokenTitle = `${FORM_PAGE_WORDS.question(index)}: ${question.title}${
    question.required ? ` ${FORM_PAGE_WORDS.required}` : ""
  }`;
  const single =
    question.type === "multiple_choice" || question.type === "yes_no";

  let control: ReactNode;
  switch (question.type) {
    case "short_answer":
      control = (
        <TextField
          id={id}
          value={text}
          onChange={(event) => onChange(event.target.value)}
          maxLength={FORM_SHORT_ANSWER_MAX_LENGTH}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          readOnly={readOnly}
          placeholder={readOnly ? undefined : FORM_PAGE_WORDS.yourAnswer}
        />
      );
      break;
    case "paragraph":
      control = (
        <TextArea
          id={id}
          value={text}
          onChange={(event) => onChange(event.target.value)}
          maxLength={FORM_PARAGRAPH_ANSWER_MAX_LENGTH}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          readOnly={readOnly}
          placeholder={readOnly ? undefined : FORM_PAGE_WORDS.yourAnswer}
        />
      );
      break;
    case "dropdown":
      control = (
        <Picker<string>
          label={spokenTitle}
          value={text || null}
          placeholder={FORM_PAGE_WORDS.choose}
          disabled={readOnly}
          options={(question.options ?? []).map((option) => ({
            value: option.id,
            label: option.label,
          }))}
          onChange={(next) => onChange(next)}
          className="fr:self-start"
        />
      );
      break;
    case "yes_no":
      control = (
        <Choice<string>
          label={spokenTitle}
          size="base"
          value={text || null}
          options={FORM_YES_NO_OPTIONS.map((option) => ({
            value: option.id,
            label: option.label,
            disabled: readOnly,
          }))}
          onChange={(next) => {
            if (readOnly || next === text) return;
            onChange(next);
          }}
          className="fr:self-start"
        />
      );
      break;
    case "multiple_choice":
      control = (
        <RadioGroup<string>
          label={spokenTitle}
          value={text || null}
          disabled={readOnly}
          onChange={(next) => onChange(next)}
        >
          {(question.options ?? []).map((option) => (
            <RadioRow key={option.id} value={option.id} title={option.label} />
          ))}
        </RadioGroup>
      );
      break;
    case "checkboxes":
      control = (
        <div
          role="group"
          aria-labelledby={labelId}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          className="fr:flex fr:flex-col fr:gap-3"
        >
          {(question.options ?? []).map((option) => {
            const checked = picked.includes(option.id);
            return (
              <Checkbox
                key={option.id}
                checked={checked}
                disabled={readOnly}
                onCheckedChange={() => {
                  const next = checked
                    ? picked.filter((each) => each !== option.id)
                    : [...picked, option.id];
                  onChange(next.length > 0 ? next : undefined);
                }}
              >
                {option.label}
              </Checkbox>
            );
          })}
        </div>
      );
      break;
  }

  const textual =
    question.type === "short_answer" || question.type === "paragraph";
  const title = (
    <>
      <span className="fr:sr-only">{FORM_PAGE_WORDS.question(index)}: </span>
      <EmojiText text={question.title} />
      {question.required ? (
        <>
          <span aria-hidden="true" className="fr:ml-1 fr:text-bad">
            *
          </span>
          <span className="fr:sr-only"> {FORM_PAGE_WORDS.required}</span>
        </>
      ) : null}
    </>
  );
  return (
    <li className="fr:flex fr:flex-col fr:gap-2.5">
      {textual ? (
        <label
          id={labelId}
          htmlFor={id}
          className="fr:text-body fr:font-semibold fr:break-words fr:text-text"
        >
          {title}
        </label>
      ) : (
        <p
          id={labelId}
          className="fr:m-0 fr:text-body fr:font-semibold fr:break-words fr:text-text"
        >
          {title}
        </p>
      )}
      {control}
      {single && !readOnly && text && !question.required ? (
        <LinkButton
          size="meta"
          className="fr:self-start"
          onClick={() => onChange(undefined)}
        >
          {FORM_PAGE_WORDS.clearSelection}
        </LinkButton>
      ) : null}
      {problem ? (
        <p id={errorId} className="fr:m-0 fr:text-meta fr:text-bad">
          {problem}
        </p>
      ) : null}
    </li>
  );
}

/**
 * A form's responses, for the member who posted it (#3926 step 4), as Google
 * Forms' Responses tab shows its owner: a Summary per question (each
 * option's count with a bar, each text answer listed), each person's
 * answers (Individual), who hasn't answered yet, and Export (CSV, Excel, or
 * a copy for Google Sheets, through Reports' own export). The two views are
 * the header's switch, where a page's views live (rulebook § 2).
 */
function FormResponsesPane({
  messageId,
  payload,
  onClose,
  back,
}: {
  messageId: string;
  payload: FormPayload;
  onClose: () => void;
  back?: { to: string; onBack: () => void };
}) {
  const responses = useFormResponses(messageId, payload);
  const { data, query } = responses;
  const [view, setView] = useState<FormResponsesView>("summary");

  const exportTo = (format: ReportExportFormat) => {
    const rows = responses.exportRows();
    if (rows.length === 0) return;
    exportReportRows(rows, responses.filenamePrefix, format)
      .then(() => {
        if (format === "sheets") {
          toast({ line: REPORTS_PAGE_WORDS.copied(rows.length) });
        }
      })
      .catch(() =>
        toast({
          line:
            format === "sheets"
              ? REPORTS_PAGE_WORDS.copyFailed
              : REPORTS_PAGE_WORDS.exportFailed,
        }),
      );
  };
  const entries: MenuEntry[] = [
    {
      label: REPORTS_PAGE_WORDS.csv,
      icon: <FileText />,
      onSelect: () => exportTo("csv"),
    },
    {
      label: REPORTS_PAGE_WORDS.xlsx,
      icon: <FileSpreadsheet />,
      onSelect: () => exportTo("xlsx"),
    },
    {
      label: REPORTS_PAGE_WORDS.sheets,
      icon: <ClipboardCopy />,
      onSelect: () => exportTo("sheets"),
    },
  ];

  let body: ReactNode;
  if (data) {
    const total = data.responses.length;
    body = (
      <>
        {total === 0 ? (
          <EmptyLine className="fr:px-0">
            {FORM_RESPONSES_WORDS.noneYet}
          </EmptyLine>
        ) : view === "summary" ? (
          <ol className="fr:m-0 fr:flex fr:list-none fr:flex-col fr:gap-6 fr:p-0">
            {(responses.summary ?? []).map(
              ({ question, answered, choices, texts }, index) => (
                <li key={question.id} className="fr:flex fr:flex-col fr:gap-2">
                  <div>
                    <p className="fr:m-0 fr:text-body fr:font-semibold fr:break-words fr:text-text">
                      <EmojiText text={formQuestionHeading(question, index)} />
                    </p>
                    <p className="fr:m-0 fr:text-meta fr:text-text-muted">
                      {formQuestionAnsweredLine(answered, total)}
                    </p>
                  </div>
                  {choices ? (
                    <ul className="fr:m-0 fr:flex fr:list-none fr:flex-col fr:gap-2 fr:p-0">
                      {choices.map((choice) => {
                        const percent = formChoicePercent(
                          choice.count,
                          answered,
                        );
                        return (
                          <li
                            key={choice.id}
                            className="fr:flex fr:flex-col fr:gap-1"
                          >
                            <span className="fr:flex fr:justify-between fr:gap-3 fr:text-label fr:text-text">
                              <span className="fr:min-w-0 fr:break-words">
                                <EmojiText text={choice.label} />
                              </span>
                              <span className="fr:shrink-0 fr:text-text-muted fr:tabular-nums">
                                {choice.count} · {percent}%
                              </span>
                            </span>
                            <span
                              aria-hidden="true"
                              className="fr:block fr:h-1 fr:overflow-hidden fr:rounded-bar fr:bg-fill-active"
                            >
                              <span
                                className="fr:block fr:h-full fr:rounded-bar fr:bg-control-mark"
                                style={{ width: `${percent}%` }}
                              />
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  ) : texts && texts.length > 0 ? (
                    <ul className="fr:m-0 fr:flex fr:list-none fr:flex-col fr:gap-1 fr:p-0">
                      {texts.map((text, at) => (
                        <li
                          key={at}
                          className="fr:rounded-tile fr:border fr:border-line fr:bg-raised fr:px-control-inset fr:py-2 fr:text-label fr:whitespace-pre-wrap fr:break-words fr:text-text"
                        >
                          <EmojiText text={text} />
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              ),
            )}
          </ol>
        ) : (
          <ul className="fr:m-0 fr:flex fr:list-none fr:flex-col fr:gap-3 fr:p-0">
            {data.responses.map((response) => (
              <li
                key={response.user_id}
                className="fr:rounded-group fr:border fr:border-line fr:bg-raised fr:px-control-inset fr:py-3"
              >
                <p className="fr:m-0 fr:text-body fr:font-semibold fr:text-text">
                  {responses.labelOf(response.user_id)}
                </p>
                <dl className="fr:m-0 fr:mt-2 fr:flex fr:flex-col fr:gap-2">
                  {payload.questions.map((question, index) => {
                    const text = formAnswerText(
                      question,
                      response.answers[question.id],
                    );
                    return (
                      <div key={question.id}>
                        <dt className="fr:text-meta fr:text-text-muted">
                          <EmojiText
                            text={formQuestionHeading(question, index)}
                          />
                        </dt>
                        <dd
                          className={cn(
                            "fr:m-0 fr:text-label fr:whitespace-pre-wrap fr:break-words",
                            text ? "fr:text-text" : "fr:text-text-muted",
                          )}
                        >
                          {text ? (
                            <EmojiText text={text} />
                          ) : (
                            FORM_RESPONSES_WORDS.noAnswer
                          )}
                        </dd>
                      </div>
                    );
                  })}
                </dl>
              </li>
            ))}
          </ul>
        )}
        {data.not_responded.length > 0 ? (
          <section className="fr:flex fr:flex-col fr:gap-1">
            <SectionHeader
              title={formNotRespondedLabel(data.not_responded.length)}
            />
            <p className="fr:m-0 fr:text-label fr:text-text">
              {data.not_responded.map(responses.labelOf).join(", ")}
            </p>
          </section>
        ) : null}
      </>
    );
  } else if (query.isPending) {
    body = (
      <Skeleton
        label={FORM_RESPONSES_WORDS.loading}
        className="fr:flex fr:flex-col fr:gap-6"
      >
        {payload.questions.slice(0, 4).map((question) => (
          <div key={question.id} className="fr:flex fr:flex-col fr:gap-2.5">
            <SkeletonLine width="long" />
            <SkeletonLine width="short" size="meta" />
            <SkeletonLine width="full" size="meta" />
          </div>
        ))}
      </Skeleton>
    );
  } else {
    body = (
      <ErrorCard
        title={FORM_RESPONSES_WORDS.loadFailed}
        error={query.error}
        retrying={query.isFetching}
        onRetry={() => void query.refetch()}
      />
    );
  }

  return (
    <Pane width={back ? "fill" : "side"} aria-label={payload.title}>
      <PaneHeader
        compact
        stacked
        title={payload.title}
        meta={typeLine(
          FORM_PAGE_WORDS.responses,
          formResponsesLine(responses.count, responses.deadline),
        )}
        back={back}
        views={
          data && data.responses.length > 0 ? (
            <ViewSwitch
              size="small"
              label={FORM_RESPONSES_VIEWS_LABEL}
              views={FORM_RESPONSES_VIEWS}
              value={view}
              onChange={setView}
            />
          ) : undefined
        }
        action={
          data && data.responses.length > 0 ? (
            <Menu
              label={FORM_RESPONSES_WORDS.export}
              entries={entries}
              trigger={
                <Button size="small">{FORM_RESPONSES_WORDS.export}</Button>
              }
            />
          ) : undefined
        }
        onClose={back ? undefined : onClose}
      />
      <PaneBody>{body}</PaneBody>
    </Pane>
  );
}
