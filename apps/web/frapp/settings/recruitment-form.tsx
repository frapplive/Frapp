"use client";

import { useRef, useState, type FocusEvent } from "react";
import {
  withQuestionType,
  isChoiceQuestion,
} from "@repo/hooks/interest-form-questions";
import {
  NEW_QUESTION,
  RECRUITMENT_WORDS as WORDS,
  questionSummary,
  useInterestFormEditor,
} from "@repo/hooks/recruitment-settings";
import type { InterestFormQuestion } from "@repo/hooks/use-interest-form";
import {
  INTEREST_QUESTION_KINDS,
  addQuestionUnmet,
  useInterestQuestionDraft,
} from "@repo/hooks/recruitment-form-model";
import { FORM_CODE_WORDS } from "@repo/hooks/form-code";
import {
  FORM_OPTION_LABEL_MAX_LENGTH,
  FORM_QUESTION_TITLE_MAX_LENGTH,
  INTEREST_FORM_BLURB_MAX_LENGTH,
  INTEREST_FORM_LABEL_MAX_LENGTH,
  interestFormLabelName,
  interestFormShownLink,
  LOCKED_WORDS,
  OFFLINE_WORD,
} from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { formUrl, useAppFormCode, useSaveCode } from "../recruitment/form-code";
import { TwoColumns } from "../ui/two-columns";
import { Button } from "@repo/ui/web/button";
import { EmptyPlace } from "@repo/ui/web/empty-place";
import { ConfirmDelete } from "./roles-parts";
import { Field, TextField } from "@repo/ui/web/field";
import { IconButton } from "@repo/ui/web/icon-button";
import { MoreMenu } from "@repo/ui/web/menu";
import { Picker } from "@repo/ui/web/picker";
import { Group } from "@repo/ui/web/group";
import { Row, RowArrow } from "@repo/ui/web/row";
import { LockedValue, ViewOnly } from "@repo/ui/web/locked";
import { SectionHeader } from "@repo/ui/web/section-header";
import { AddLine } from "@repo/ui/web/add-line";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton } from "@repo/ui/web/skeleton";
import { Switch } from "@repo/ui/web/switch";
import { tellAs } from "@repo/ui/web/toast";
import { ReadOnlyLine } from "./chapter-profile-field";
import { Footnote } from "./footnote";
import { SavedField } from "./saved-field";
import { SkeletonSection } from "./skeleton-section";
import { CopyButton } from "@repo/ui/web/copy-button";
import { DraftRestored } from "@repo/ui/web/unsaved-guard";

/**
 * The chapter's sign-up form on web (3F9, #7451), in Settings › Chapter ›
 * Recruitment and over Recruitment's Sign-ups: taking interest, its link with a copy
 * and a QR code, the referrer question, the blurb, the chapter's own
 * questions (each a level under it, at an address of the page's own), a QR
 * code per place it's shared, and Replace form. Every setting saves on its
 * own; `rush:manage` changes them. The phone's is
 * `apps/mobile/frapp/settings/recruitment-form.tsx`.
 */
const tell = tellAs("recruitment-form: line");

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
  const code = useAppFormCode(path, name);
  const save = useSaveCode();
  const qr = () => save(code, name);
  return (
    <span className="fr:inline-flex fr:items-center fr:gap-1">
      <CopyButton
        value={formUrl(path)}
        label={`${WORDS.form.copyLink}: ${name}`}
        word={WORDS.form.copyLink}
        failed={FORM_CODE_WORDS.copyFailed}
      />
      {onRemove ? (
        <MoreMenu
          size="small"
          label={WORDS.moreFor(name)}
          entries={[
            {
              label: WORDS.form.downloadQr,
              icon: "download",
              onSelect: qr,
            },
            "separator",
            {
              label: WORDS.removeCode,
              icon: "delete",
              danger: true,
              disabled: onRemove.disabled,
              onSelect: onRemove.run,
            },
          ]}
        />
      ) : (
        <IconButton
          symbol="download"
          size="small"
          label={`${WORDS.form.downloadQr}: ${name}`}
          word={WORDS.form.downloadQr}
          onClick={qr}
        />
      )}
    </span>
  );
}

const VIEW_CLASS = "fr:flex fr:flex-col fr:gap-5";

export function InterestFormView({
  onOpenQuestion: openQuestion,
}: {
  /** Opens one of its questions, or `NEW_QUESTION`, as a level under it. */
  onOpenQuestion: (item: string) => void;
}) {
  const editor = useInterestFormEditor({ tell });
  const { isOffline } = useNetwork();
  const [replacing, setReplacing] = useState(false);
  const [removing, setRemoving] = useState<{ id: string; name: string } | null>(
    null,
  );

  const manage = editor.access.manage;
  const intro = manage ? (
    <Footnote>{WORDS.form.intro}</Footnote>
  ) : (
    <ReadOnlyLine why={WORDS.form.readOnlyWord} />
  );
  if (editor.shows === "loading") {
    return (
      <div className={VIEW_CLASS}>
        {intro}
        <Skeleton label={WORDS.form.loading}>
          <TwoColumns
            coming
            first={<SkeletonSection headed={false} rows={3} row={{}} />}
            side={<SkeletonSection rows={1} row={{}} />}
          />
        </Skeleton>
      </div>
    );
  }
  const failed = editor.loadFailed ? (
    <ErrorCard {...editor.loadFailed} />
  ) : null;
  if (!editor.settings) return failed;
  const form = editor.form;
  if (!form) {
    return (
      <div className={VIEW_CLASS}>
        {failed}
        <EmptyLine line={WORDS.form.nphc} />
      </div>
    );
  }

  const locked = isOffline;
  // A role that can't change the form reads it as facts with locks.
  const role = manage ? false : WORDS.form.readOnlyWord;
  return (
    <div className={VIEW_CLASS}>
      {failed}
      {intro}
      <TwoColumns
        first={
          <>
            <Group>
              <Row
                title={WORDS.form.open}
                trailing={
                  <Switch
                    label={WORDS.form.open}
                    checked={form.is_open}
                    disabled={locked || editor.pending}
                    locked={role}
                    onCheckedChange={(next) =>
                      void editor.update({ is_open: next })
                    }
                  />
                }
              />
              <Row
                title={WORDS.form.link}
                meta={interestFormShownLink(formUrl(form.path))}
                trailing={
                  <LinkTools path={form.path} name={WORDS.form.defaultQr} />
                }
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
          </>
        }
        side={
          <>
            <section className="fr:flex fr:flex-col fr:gap-1">
              <SectionHeader title={WORDS.form.questions} />
              {editor.questions.length === 0 ? (
                <Group>
                  <EmptyPlace
                    place="questions"
                    onAdd={
                      manage ? () => openQuestion(NEW_QUESTION) : undefined
                    }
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
                      onOpen={() => openQuestion(question.id)}
                      trailing={<RowArrow />}
                    />
                  ))}
                </Group>
              )}
              <Footnote>{WORDS.form.questionsHint}</Footnote>
              {manage && editor.questions.length > 0 ? (
                <div className="fr:mt-2">
                  <Button
                    label={WORDS.form.addQuestion}
                    symbol="plus"
                    onClick={() => openQuestion(NEW_QUESTION)}
                    unmet={addQuestionUnmet(editor, isOffline)}
                  />
                </div>
              ) : null}
            </section>

            <section className="fr:flex fr:flex-col fr:gap-1">
              <SectionHeader title={WORDS.form.labels} />
              <Group>
                {editor.settings.labels.length === 0 && !manage ? (
                  <EmptyLine line={WORDS.noCodes} />
                ) : null}
                {editor.settings.labels.map((code) => (
                  <Row
                    key={code.id}
                    title={interestFormLabelName(code.label)}
                    trailing={
                      <LinkTools
                        path={code.path}
                        name={interestFormLabelName(code.label)}
                        onRemove={
                          manage
                            ? {
                                run: () =>
                                  setRemoving({
                                    id: code.id,
                                    name: interestFormLabelName(code.label),
                                  }),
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
                    placeholder={WORDS.form.addLabel}
                    maxLength={INTEREST_FORM_LABEL_MAX_LENGTH}
                    disabled={isOffline || editor.adding}
                    onAdd={editor.addCode}
                  />
                ) : null}
              </Group>
              <Footnote>
                {editor.codesFull ? WORDS.codesFull : WORDS.form.labelsHint}
              </Footnote>
            </section>
          </>
        }
        rest={
          manage ? (
            <div>
              <Button
                label={WORDS.form.replace}
                variant="quiet"
                onClick={() => setReplacing(true)}
                unmet={isOffline ? OFFLINE_WORD : null}
              />
            </div>
          ) : null
        }
      />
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
      <ConfirmDelete
        open={replacing}
        track="recruitment-form: replace form"
        words={{
          title: WORDS.replaceTitle,
          body: WORDS.form.replaceConfirm,
          action: WORDS.form.replace,
        }}
        unmet={isOffline ? OFFLINE_WORD : null}
        pending={editor.replacing}
        onOpenChange={setReplacing}
        onConfirm={() =>
          void editor.replaceForm().then((replaced) => {
            if (replaced) setReplacing(false);
          })
        }
      />
    </div>
  );
}

type Editor = ReturnType<typeof useInterestFormEditor>;

/**
 * One question of the form, or `NEW_QUESTION`. The page it is a level of draws
 * the arrow back to the form.
 */
export function QuestionView({
  item,
  onGone,
}: {
  item: string;
  /** It was deleted. */
  onGone: () => void;
}) {
  const editor = useInterestFormEditor({ tell });
  const loading = editor.shows === "loading";
  return (
    <div className="fr:flex fr:flex-col fr:gap-4">
      {editor.loadFailed ? <ErrorCard {...editor.loadFailed} /> : null}
      {loading ? (
        <Skeleton label={WORDS.form.loading}>
          <SkeletonSection rows={2} row={{}} />
        </Skeleton>
      ) : editor.form ? (
        <Question item={item} editor={editor} onGone={onGone} />
      ) : editor.settings ? (
        <EmptyLine line={WORDS.form.nphc} />
      ) : null}
    </div>
  );
}

/**
 * Its words, its kind, its options, whether it's required. Each change saves
 * the whole list once the question is ready; until then the reason shows
 * under it.
 */
function Question({
  item,
  editor,
  onGone,
}: {
  item: string;
  editor: Editor;
  onGone: () => void;
}) {
  const { isOffline } = useNetwork();
  const locked = !editor.access.manage || isOffline;
  // A role that can't change the form reads each answer as a fact.
  const role = editor.access.manage ? false : WORDS.form.readOnlyWord;
  const question = useInterestQuestionDraft(item, editor, locked);
  const { draft } = question;
  const [deleting, setDeleting] = useState(false);
  const restored = useRef<HTMLDivElement>(null);
  const leaveField = (event: FocusEvent) =>
    question.leaveField(restored.current?.contains(event.relatedTarget));
  if (!draft) return <EmptyLine line={WORDS.questionGone} />;
  return (
    <>
      <SectionHeader
        title={question.onForm ? WORDS.question : WORDS.newQuestion}
        action={role ? <ViewOnly why={role} /> : undefined}
      />
      {question.restored ? (
        <div ref={restored}>
          <DraftRestored
            onDiscard={question.discard}
            disabled={editor.pending}
          />
        </div>
      ) : null}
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
            // Leaving the field saves it, so a restored one waits to be
            // pressed: looking at it sends nothing.
            autoFocus={!question.onForm && !question.restored}
            onChange={(event) => question.setTitle(event.target.value)}
            onBlur={leaveField}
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
                onBlur={leaveField}
              />
              <IconButton
                symbol="close"
                track="recruitment-form: remove option"
                label={WORDS.removeOption(at + 1)}
                disabled={locked || question.options.length <= 1}
                onClick={() => question.removeOption(option.id)}
              />
            </div>
          ))}
          {locked ? null : (
            <div>
              <Button
                label={WORDS.addOption}
                symbol="plus"
                variant="quiet"
                size="small"
                onClick={() => question.addOption()}
              />
            </div>
          )}
        </section>
      ) : null}
      {editor.access.manage && question.onForm ? (
        <div>
          <Button
            label={WORDS.deleteQuestion}
            variant="quiet"
            onClick={() => setDeleting(true)}
            unmet={isOffline ? OFFLINE_WORD : null}
          />
        </div>
      ) : null}
      <ConfirmDelete
        open={deleting}
        track="recruitment-form: delete question"
        words={{
          title: WORDS.deleteQuestionTitle,
          body: WORDS.deleteQuestionLine,
          action: WORDS.deleteQuestion,
        }}
        unmet={isOffline ? OFFLINE_WORD : null}
        pending={editor.pending}
        onOpenChange={setDeleting}
        onConfirm={() =>
          void editor.deleteQuestion(draft.id).then((gone) => {
            if (!gone) return;
            question.forget();
            onGone();
          })
        }
      />
    </>
  );
}
