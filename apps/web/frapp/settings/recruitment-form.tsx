"use client";

import {
  ChevronLeft,
  ChevronRight,
  Download,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import QRCode from "qrcode";
import { useState } from "react";
import {
  INTEREST_QUESTION_TYPES,
  withQuestionType,
  isChoiceQuestion,
  newInterestFormId,
} from "@repo/hooks/interest-form-questions";
import {
  NEW_QUESTION,
  RECRUITMENT_WORDS as WORDS,
  interestFormUrl,
  newInterestQuestion,
  questionProblem,
  questionSummary,
  shownFormUrl,
  useInterestFormEditor,
} from "@repo/hooks/recruitment-settings";
import type { InterestFormQuestion } from "@repo/hooks/use-interest-form";
import {
  CONTROL_WORDS,
  FORM_OPTION_LABEL_MAX_LENGTH,
  FORM_QUESTION_TITLE_MAX_LENGTH,
  INTEREST_FORM_BLURB_MAX_LENGTH,
  INTEREST_FORM_LABEL_MAX_LENGTH,
} from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { Button } from "../ui/button";
import { CopyButton } from "../ui/copy-button";
import { Dialog } from "../ui/dialog";
import { Field, TextField } from "../ui/field";
import { IconButton } from "../ui/icon-button";
import { MoreMenu } from "../ui/menu";
import { Picker } from "../ui/picker";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { AddLine } from "../ui/sortable";
import { EmptyLine, ErrorCard, SkeletonRow } from "../ui/states";
import { Switch } from "../ui/switch";
import { toast } from "../ui/toast";
import { Footnote } from "./recruitment-lists";
import { SavedField } from "./saved-field";

/**
 * Settings › Chapter › Recruitment › Interest form on web (3F9, #7451):
 * today's form settings moved over. Taking interest, its link with a copy
 * and a QR code, the referrer question, the blurb, the chapter's own
 * questions (each a step of its own: `&item=<questionId>`, or `new`), a QR
 * code per place it's shared, and Replace form. Every setting saves on its
 * own; `rush:manage` changes them. The phone's is
 * `apps/mobile/frapp/settings/recruitment-form.tsx`.
 */
function tell(line: string) {
  toast({ line });
}

/** A form link in full, on this app's own origin. */
function fullUrl(path: string): string {
  return interestFormUrl(
    typeof window === "undefined" ? "" : window.location.origin,
    path,
  );
}

/** A link's QR code, saved as a PNG large enough to print on a table tent. */
async function downloadQr(path: string, name: string): Promise<void> {
  const data = await QRCode.toDataURL(fullUrl(path), {
    width: 1024,
    margin: 2,
    errorCorrectionLevel: "M",
  });
  const link = document.createElement("a");
  link.href = data;
  link.download = `${name}-qr.png`;
  link.click();
}

function LinkTools({ path, name }: { path: string; name: string }) {
  return (
    <span className="fr:inline-flex fr:items-center fr:gap-1">
      <CopyButton
        value={fullUrl(path)}
        label={`${WORDS.form.copyLink}: ${name}`}
        failed={WORDS.copyFailed}
      />
      <IconButton
        size="small"
        label={`${WORDS.form.downloadQr}: ${name}`}
        onClick={() =>
          void downloadQr(path, name).catch(() => tell(WORDS.qrFailed))
        }
      >
        <Download aria-hidden="true" />
      </IconButton>
    </span>
  );
}

export function InterestFormView({ item }: { item?: string }) {
  const editor = useInterestFormEditor({ tell });
  const { isOffline } = useNetwork();
  // The question open as a step of its own: its id, or `new`.
  const [step, setStep] = useState<string | null>(item ?? null);
  const [replacing, setReplacing] = useState(false);

  if (editor.query.isPending) {
    return (
      <Group>
        <SkeletonRow lead="none" />
        <SkeletonRow lead="none" />
        <SkeletonRow lead="none" />
      </Group>
    );
  }
  if (editor.query.isError || !editor.settings) {
    return (
      <ErrorCard
        title={WORDS.form.loadFailed}
        error={editor.query.error ?? undefined}
        onRetry={() => void editor.query.refetch()}
        retrying={editor.query.isFetching}
      />
    );
  }
  const form = editor.form;
  if (!form) return <EmptyLine>{WORDS.form.nphc}</EmptyLine>;

  if (step) {
    return (
      <QuestionStep
        key={step}
        item={step}
        editor={editor}
        onBack={() => setStep(null)}
      />
    );
  }

  const manage = editor.access.manage;
  const locked = !manage || isOffline;
  return (
    <div className="fr:flex fr:flex-col fr:gap-5">
      <Footnote>{manage ? WORDS.form.intro : WORDS.form.readOnly}</Footnote>
      <Group>
        <Row
          title={WORDS.form.open}
          trailing={
            <Switch
              label={WORDS.form.open}
              checked={form.is_open}
              disabled={locked || editor.pending}
              onCheckedChange={(next) => void editor.update({ is_open: next })}
            />
          }
        />
        <Row
          title={WORDS.form.link}
          meta={shownFormUrl(fullUrl(form.path))}
          trailing={<LinkTools path={form.path} name={WORDS.form.defaultQr} />}
        />
        <Row
          title={WORDS.form.askReferrer}
          trailing={
            <Switch
              label={WORDS.form.askReferrer}
              checked={form.ask_referrer}
              disabled={locked || editor.pending}
              onCheckedChange={(next) =>
                void editor.update({ ask_referrer: next })
              }
            />
          }
        />
      </Group>

      <div className="fr:flex fr:flex-col fr:gap-1">
        <SavedField
          key={form.id}
          label={WORDS.form.blurb}
          value={form.blurb ?? ""}
          maxLength={INTEREST_FORM_BLURB_MAX_LENGTH}
          placeholder={WORDS.form.blurbHint}
          disabled={locked}
          onSave={editor.saveBlurb}
        />
      </div>

      <section className="fr:flex fr:flex-col fr:gap-1">
        <SectionHeader title={WORDS.form.questions} />
        {editor.questions.length === 0 ? (
          <EmptyLine>{WORDS.noQuestions}</EmptyLine>
        ) : (
          <Group>
            {editor.questions.map((question) => (
              <Row
                key={question.id}
                title={question.title}
                meta={questionSummary(question)}
                onOpen={() => setStep(question.id)}
                trailing={
                  <ChevronRight
                    aria-hidden="true"
                    className="fr:size-icon-small fr:text-text-faint"
                  />
                }
              />
            ))}
          </Group>
        )}
        <Footnote>{WORDS.form.questionsHint}</Footnote>
        {manage ? (
          <div className="fr:mt-2">
            <Button
              onClick={() => setStep(NEW_QUESTION)}
              unmet={
                editor.questionsFull
                  ? WORDS.questionsFull
                  : isOffline
                    ? WORDS.offline
                    : null
              }
            >
              <Plus aria-hidden="true" className="fr:size-icon-small" />
              {WORDS.form.addQuestion}
            </Button>
          </div>
        ) : null}
      </section>

      <section className="fr:flex fr:flex-col fr:gap-1">
        <SectionHeader title={WORDS.form.labels} />
        <Group>
          {editor.settings.labels.length === 0 && !manage ? (
            <EmptyLine>{WORDS.noCodes}</EmptyLine>
          ) : null}
          {editor.settings.labels.map((code) => (
            <Row
              key={code.id}
              title={code.label}
              trailing={
                <span className="fr:inline-flex fr:items-center fr:gap-1">
                  <LinkTools path={code.path} name={code.label} />
                  {manage ? (
                    <MoreMenu
                      size="small"
                      label={WORDS.moreFor(code.label)}
                      entries={[
                        {
                          label: WORDS.removeCode,
                          icon: <Trash2 />,
                          danger: true,
                          disabled: isOffline,
                          onSelect: () => void editor.removeCode(code.id),
                        },
                      ]}
                    />
                  ) : null}
                </span>
              }
            />
          ))}
          {manage && !editor.codesFull ? (
            <AddLine
              label={WORDS.form.addLabel}
              placeholder={WORDS.form.labelPlaceholder}
              maxLength={INTEREST_FORM_LABEL_MAX_LENGTH}
              disabled={isOffline || editor.adding}
              onAdd={(typed) => {
                // Cleared once added; a refusal is said and the line kept.
                if (!typed.trim()) return false;
                void editor.addCode(typed);
                return true;
              }}
            />
          ) : null}
        </Group>
        <Footnote>
          {editor.codesFull ? WORDS.codesFull : WORDS.form.labelsHint}
        </Footnote>
      </section>

      {manage ? (
        <div>
          <Button
            variant="quiet"
            onClick={() => setReplacing(true)}
            unmet={isOffline ? WORDS.offline : null}
          >
            {WORDS.form.replace}
          </Button>
        </div>
      ) : null}
      <Dialog
        open={replacing}
        onOpenChange={setReplacing}
        title={WORDS.replaceTitle}
        line={WORDS.form.replaceConfirm}
        actions={
          <>
            <Button variant="quiet" onClick={() => setReplacing(false)}>
              {CONTROL_WORDS.cancel}
            </Button>
            <Button
              variant="danger"
              pending={editor.replacing}
              unmet={isOffline ? WORDS.offline : null}
              onClick={() =>
                void editor.replaceForm().then(() => setReplacing(false))
              }
            >
              {WORDS.form.replace}
            </Button>
          </>
        }
      />
    </div>
  );
}

type Editor = ReturnType<typeof useInterestFormEditor>;

const KINDS = INTEREST_QUESTION_TYPES.map((entry) => ({
  value: entry.type,
  label: entry.label,
}));

/**
 * One question, a step inside the form's view: its words, its kind, its
 * options, whether it's required. Each change saves the whole list once
 * the question is ready; until then the reason shows under it.
 */
function QuestionStep({
  item,
  editor,
  onBack,
}: {
  item: string;
  editor: Editor;
  onBack: () => void;
}) {
  const { isOffline } = useNetwork();
  const saved = editor.questions.find((question) => question.id === item);
  const [draft, setDraft] = useState<InterestFormQuestion | null>(() =>
    saved ? saved : item === NEW_QUESTION ? newInterestQuestion() : null,
  );
  const [touched, setTouched] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const back = (
    <div className="fr:mb-2">
      <LinkButton onClick={onBack} className="fr:inline-flex fr:items-center">
        <ChevronLeft aria-hidden="true" className="fr:size-icon-small" />
        {WORDS.form.title}
      </LinkButton>
    </div>
  );
  if (!draft) {
    return (
      <div>
        {back}
        <EmptyLine>{WORDS.questionGone}</EmptyLine>
      </div>
    );
  }
  const locked = !editor.access.manage || isOffline;
  const problem = touched ? questionProblem(draft) : null;
  const onForm = editor.questions.some((question) => question.id === draft.id);
  const options = draft.options ?? [];

  /** The question as changed: shown at once, saved once it's ready. */
  const commit = (next: InterestFormQuestion) => {
    setDraft(next);
    setTouched(true);
    if (locked || questionProblem(next)) return;
    void editor.saveQuestion(next);
  };
  const setOption = (id: string, label: string) =>
    setDraft({
      ...draft,
      options: options.map((option) =>
        option.id === id ? { ...option, label } : option,
      ),
    });

  return (
    <div className="fr:flex fr:flex-col fr:gap-4">
      {back}
      <SectionHeader title={onForm ? WORDS.question : WORDS.newQuestion} />
      <Field label={WORDS.questionTitle} error={problem}>
        <TextField
          value={draft.title}
          maxLength={FORM_QUESTION_TITLE_MAX_LENGTH}
          placeholder={WORDS.questionPlaceholder}
          disabled={locked}
          autoFocus={!onForm}
          onChange={(event) =>
            setDraft({ ...draft, title: event.target.value })
          }
          onBlur={() => commit(draft)}
        />
      </Field>
      <Group>
        <Row
          title={WORDS.kind}
          trailing={
            <Picker<InterestFormQuestion["type"]>
              label={WORDS.kind}
              value={draft.type}
              options={KINDS}
              disabled={locked}
              align="end"
              onChange={(type) => commit(withQuestionType(draft, type))}
            />
          }
        />
        <Row
          title={WORDS.required}
          trailing={
            <Switch
              label={WORDS.required}
              checked={draft.required}
              disabled={locked}
              onCheckedChange={(required) => commit({ ...draft, required })}
            />
          }
        />
      </Group>
      {isChoiceQuestion(draft.type) ? (
        <section className="fr:flex fr:flex-col fr:gap-2">
          <SectionHeader title={WORDS.options} />
          {options.map((option, at) => (
            <div key={option.id} className="fr:flex fr:items-center fr:gap-2">
              <TextField
                aria-label={WORDS.option(at + 1)}
                placeholder={WORDS.option(at + 1)}
                value={option.label}
                maxLength={FORM_OPTION_LABEL_MAX_LENGTH}
                disabled={locked}
                onChange={(event) => setOption(option.id, event.target.value)}
                onBlur={() => commit(draft)}
              />
              <IconButton
                size="small"
                label={WORDS.removeOption(at + 1)}
                disabled={locked || options.length <= 1}
                onClick={() =>
                  commit({
                    ...draft,
                    options: options.filter((each) => each.id !== option.id),
                  })
                }
              >
                <X aria-hidden="true" />
              </IconButton>
            </div>
          ))}
          {locked ? null : (
            <div>
              <Button
                variant="quiet"
                size="small"
                onClick={() =>
                  setDraft({
                    ...draft,
                    options: [
                      ...options,
                      { id: newInterestFormId(), label: "" },
                    ],
                  })
                }
              >
                <Plus aria-hidden="true" className="fr:size-icon-small" />
                {WORDS.addOption}
              </Button>
            </div>
          )}
        </section>
      ) : null}
      {editor.access.manage ? null : <Footnote>{WORDS.form.readOnly}</Footnote>}
      {editor.access.manage && onForm ? (
        <div>
          <Button
            variant="quiet"
            onClick={() => setDeleting(true)}
            unmet={isOffline ? WORDS.offline : null}
          >
            {WORDS.deleteQuestion}
          </Button>
        </div>
      ) : null}
      <Dialog
        open={deleting}
        onOpenChange={setDeleting}
        title={WORDS.deleteQuestionTitle}
        line={WORDS.deleteQuestionLine}
        actions={
          <>
            <Button variant="quiet" onClick={() => setDeleting(false)}>
              {CONTROL_WORDS.cancel}
            </Button>
            <Button
              variant="danger"
              pending={editor.pending}
              onClick={() =>
                void editor.deleteQuestion(draft.id).then((done) => {
                  setDeleting(false);
                  if (done) onBack();
                })
              }
            >
              {WORDS.deleteQuestion}
            </Button>
          </>
        }
      />
    </div>
  );
}
