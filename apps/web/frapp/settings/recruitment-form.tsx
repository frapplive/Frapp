"use client";

import QRCode from "qrcode";
import { useState } from "react";
import {
  withQuestionType,
  isChoiceQuestion,
} from "@repo/hooks/interest-form-questions";
import {
  NEW_QUESTION,
  RECRUITMENT_WORDS as WORDS,
  interestFormUrl,
  questionSummary,
  shownFormUrl,
  useInterestFormEditor,
} from "@repo/hooks/recruitment-settings";
import type { InterestFormQuestion } from "@repo/hooks/use-interest-form";
import {
  INTEREST_QUESTION_KINDS,
  addQuestionUnmet,
  useInterestQuestionDraft,
} from "@repo/hooks/recruitment-form-model";
import { typedAdder } from "@repo/hooks/recruitment-lists-model";
import {
  CONTROL_WORDS,
  FORM_OPTION_LABEL_MAX_LENGTH,
  FORM_QUESTION_TITLE_MAX_LENGTH,
  INTEREST_FORM_BLURB_MAX_LENGTH,
  INTEREST_FORM_LABEL_MAX_LENGTH,
  LOCKED_WORDS,
  OFFLINE_WORD,
} from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { Button } from "../ui/button";
import { CopyButton } from "../ui/copy-button";
import { Dialog } from "../ui/dialog";
import { EmptyPlace } from "../ui/empty-place";
import { S } from "../ui/symbol";
import { ConfirmDelete } from "./roles-parts";
import { Field, TextField } from "../ui/field";
import { IconButton } from "../ui/icon-button";
import { MoreMenu } from "../ui/menu";
import { Picker } from "../ui/picker";
import { Group, Row } from "../ui/row";
import { LockedValue, ViewOnly } from "../ui/locked";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { AddLine } from "../ui/sortable";
import { EmptyLine, ErrorCard, SkeletonRow } from "../ui/states";
import { Switch } from "../ui/switch";
import { tellAs } from "../ui/toast";
import { ReadOnlyLine } from "./chapter-profile-field";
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
const tell = tellAs("recruitment-form: line");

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

/**
 * A link's Copy, and its QR code: a button of its own, or, for a code its
 * manager can remove, in the code's ⋯ with Remove last behind a separator
 * (#7900: no one-item menu), as the phone's `LinkTools` holds them.
 */
function LinkTools({
  path,
  name,
  onRemove,
}: {
  path: string;
  name: string;
  onRemove?: { run: () => void; disabled: boolean };
}) {
  const qr = () =>
    void downloadQr(path, name).catch(() => tell(WORDS.qrFailed, "failed"));
  return (
    <span className="fr:inline-flex fr:items-center fr:gap-1">
      <CopyButton
        value={fullUrl(path)}
        label={`${WORDS.form.copyLink}: ${name}`}
        word={WORDS.form.copyLink}
        failed={WORDS.copyFailed}
      />
      {onRemove ? (
        <MoreMenu
          size="small"
          label={WORDS.moreFor(name)}
          entries={[
            {
              label: WORDS.form.downloadQr,
              icon: <S.download />,
              onSelect: qr,
            },
            "separator",
            {
              label: WORDS.removeCode,
              icon: <S.delete />,
              danger: true,
              disabled: onRemove.disabled,
              onSelect: onRemove.run,
            },
          ]}
        />
      ) : (
        <IconButton
          size="small"
          label={`${WORDS.form.downloadQr}: ${name}`}
          word={WORDS.form.downloadQr}
          onClick={qr}
        >
          <S.download aria-hidden="true" />
        </IconButton>
      )}
    </span>
  );
}

export function InterestFormView({ item }: { item?: string }) {
  const editor = useInterestFormEditor({ tell });
  const { isOffline } = useNetwork();
  // The question open as a step of its own: its id, or `new`.
  const [step, setStep] = useState<string | null>(item ?? null);
  const [replacing, setReplacing] = useState(false);
  const [removing, setRemoving] = useState<{ id: string; name: string } | null>(
    null,
  );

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
  const locked = isOffline;
  // A role that can't change the form reads it as facts with locks.
  const role = manage ? false : WORDS.form.readOnlyWord;
  return (
    <div className="fr:flex fr:flex-col fr:gap-5">
      {manage ? (
        <Footnote>{WORDS.form.intro}</Footnote>
      ) : (
        <ReadOnlyLine why={WORDS.form.readOnlyWord} />
      )}
      <Group>
        <Row
          title={WORDS.form.open}
          trailing={
            <Switch
              label={WORDS.form.open}
              checked={form.is_open}
              disabled={locked || editor.pending}
              locked={role}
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
              locked={role}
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
          locked={role}
          onSave={editor.saveBlurb}
        />
      </div>

      <section className="fr:flex fr:flex-col fr:gap-1">
        <SectionHeader title={WORDS.form.questions} />
        {editor.questions.length === 0 ? (
          <Group>
            <EmptyPlace
              place="questions"
              onAdd={manage ? () => setStep(NEW_QUESTION) : undefined}
              unmet={addQuestionUnmet(editor, isOffline)}
            />
          </Group>
        ) : (
          <Group>
            {editor.questions.map((question) => (
              <Row
                key={question.id}
                title={question.title}
                meta={questionSummary(question)}
                onOpen={() => setStep(question.id)}
                trailing={
                  <S.open
                    aria-hidden="true"
                    className="fr:size-icon-small fr:text-text-faint"
                  />
                }
              />
            ))}
          </Group>
        )}
        <Footnote>{WORDS.form.questionsHint}</Footnote>
        {manage && editor.questions.length > 0 ? (
          <div className="fr:mt-2">
            <Button
              onClick={() => setStep(NEW_QUESTION)}
              unmet={addQuestionUnmet(editor, isOffline)}
            >
              <S.plus aria-hidden="true" className="fr:size-icon-small" />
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
                <LinkTools
                  path={code.path}
                  name={code.label}
                  onRemove={
                    manage
                      ? {
                          run: () =>
                            setRemoving({ id: code.id, name: code.label }),
                          disabled: isOffline,
                        }
                      : undefined
                  }
                />
              }
            />
          ))}
          {manage && !editor.codesFull ? (
            <AddLine
              label={WORDS.form.addLabel}
              placeholder={WORDS.form.labelPlaceholder}
              maxLength={INTEREST_FORM_LABEL_MAX_LENGTH}
              disabled={isOffline || editor.adding}
              onAdd={typedAdder(editor.addCode)}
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
            unmet={isOffline ? OFFLINE_WORD : null}
          >
            {WORDS.form.replace}
          </Button>
        </div>
      ) : null}
      <ConfirmDelete
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
        words={{
          title: removing ? WORDS.removeCodeTitle(removing.name) : "",
          action: WORDS.removeCode,
        }}
        unmet={isOffline ? OFFLINE_WORD : null}
        onConfirm={() => {
          if (!removing) return;
          setRemoving(null);
          void editor.removeCode(removing.id);
        }}
      />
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
              unmet={isOffline ? OFFLINE_WORD : null}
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
  const locked = !editor.access.manage || isOffline;
  // A role that can't change the form reads each answer as a fact.
  const role = editor.access.manage ? false : WORDS.form.readOnlyWord;
  const question = useInterestQuestionDraft(item, editor, locked);
  const { draft } = question;
  const [deleting, setDeleting] = useState(false);
  const back = (
    <div className="fr:mb-2">
      <LinkButton onClick={onBack} className="fr:inline-flex fr:items-center">
        <S.back aria-hidden="true" className="fr:size-icon-small" />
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
  return (
    <div className="fr:flex fr:flex-col fr:gap-4">
      {back}
      <SectionHeader
        title={question.onForm ? WORDS.question : WORDS.newQuestion}
        action={role ? <ViewOnly why={role} /> : undefined}
      />
      <Field label={WORDS.questionTitle} error={question.problem}>
        {role ? (
          <LockedValue why={role} tone="body">
            {draft.title.trim() || LOCKED_WORDS.notSet}
          </LockedValue>
        ) : (
          <TextField
            value={draft.title}
            maxLength={FORM_QUESTION_TITLE_MAX_LENGTH}
            placeholder={WORDS.questionPlaceholder}
            disabled={locked}
            autoFocus={!question.onForm}
            onChange={(event) => question.setTitle(event.target.value)}
            onBlur={() => question.commit(draft)}
          />
        )}
      </Field>
      <Group>
        <Row
          title={WORDS.kind}
          trailing={
            role ? (
              <LockedValue why={role}>
                {INTEREST_QUESTION_KINDS.find(
                  (kind) => kind.value === draft.type,
                )?.label ?? LOCKED_WORDS.notSet}
              </LockedValue>
            ) : (
              <Picker<InterestFormQuestion["type"]>
                label={WORDS.kind}
                value={draft.type}
                options={INTEREST_QUESTION_KINDS}
                disabled={locked}
                align="end"
                onChange={(type) =>
                  question.commit(withQuestionType(draft, type))
                }
              />
            )
          }
        />
        <Row
          title={WORDS.required}
          trailing={
            <Switch
              label={WORDS.required}
              checked={draft.required}
              disabled={locked}
              locked={role}
              onCheckedChange={(required) =>
                question.commit({ ...draft, required })
              }
            />
          }
        />
      </Group>
      {isChoiceQuestion(draft.type) ? (
        <section className="fr:flex fr:flex-col fr:gap-2">
          <SectionHeader title={WORDS.options} />
          {role ? (
            <Group>
              {question.options.map((option) => (
                <Row key={option.id} title={option.label} />
              ))}
            </Group>
          ) : null}
          {(role ? [] : question.options).map((option, at) => (
            <div key={option.id} className="fr:flex fr:items-center fr:gap-2">
              <TextField
                size="base"
                aria-label={WORDS.option(at + 1)}
                placeholder={WORDS.option(at + 1)}
                value={option.label}
                maxLength={FORM_OPTION_LABEL_MAX_LENGTH}
                disabled={locked}
                onChange={(event) =>
                  question.setOption(option.id, event.target.value)
                }
                onBlur={() => question.commit(draft)}
              />
              <IconButton
                track="recruitment-form: remove option"
                label={WORDS.removeOption(at + 1)}
                disabled={locked || question.options.length <= 1}
                onClick={() => question.removeOption(option.id)}
              >
                <S.close aria-hidden="true" />
              </IconButton>
            </div>
          ))}
          {locked ? null : (
            <div>
              <Button
                variant="quiet"
                size="small"
                onClick={() => question.addOption()}
              >
                <S.plus aria-hidden="true" className="fr:size-icon-small" />
                {WORDS.addOption}
              </Button>
            </div>
          )}
        </section>
      ) : null}
      {editor.access.manage && question.onForm ? (
        <div>
          <Button
            variant="quiet"
            onClick={() => setDeleting(true)}
            unmet={isOffline ? OFFLINE_WORD : null}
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
