import { useState } from "react";
import { useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";
import { FORM_CODE_WORDS } from "@repo/hooks/form-code";
import {
  isChoiceQuestion,
  withQuestionType,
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
import { useConnection } from "@/lib/connection/use-connection";
import { CodeFullScreen } from "../recruitment/code-full-screen";
import { formUrl, useAppFormCode } from "../recruitment/form-code";
import { settingsPageRoute } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { space } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { IconButton } from "@repo/ui/phone/icon-button";
import { ConfirmDelete } from "./roles-parts";
import { AtInset } from "@repo/ui/phone/edge";
import { EmptyPlace } from "@repo/ui/phone/empty-place";
import { Field, TextField } from "@repo/ui/phone/field";
import { Header } from "../ui/header";
import { LockedValue } from "@repo/ui/phone/locked";
import { MoreMenu, type MenuEntry } from "@repo/ui/phone/menu";
import { Picker } from "@repo/ui/phone/picker";
import { Group, GroupNote } from "@repo/ui/phone/group";
import { Row, RowArrow } from "@repo/ui/phone/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { shareLink } from "../ui/share-link";
import { AddLine } from "@repo/ui/phone/add-line";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import {
  Skeleton,
  SkeletonControl,
  SkeletonRow,
  SkeletonWords,
} from "@repo/ui/phone/skeleton";
import { Switch } from "@repo/ui/phone/switch";
import { tellAs } from "@repo/ui/phone/toast";
import { ReadOnlyLine } from "./chapter-profile-field";
import { RECRUITMENT_TITLE } from "./recruitment-lists";
import { SavedField } from "./saved-field";
import { CopyButton } from "@repo/ui/phone/copy-button";
import { DraftRestored } from "@repo/ui/phone/unsaved-guard";

/**
 * Settings › Chapter › Recruitment › Sign-up form on the phone (3F9,
 * #7451): the same settings, words and order as web's
 * `apps/web/frapp/settings/recruitment-form.tsx`. A link's "..." shares it
 * or shows its code full screen. One question is its own screen
 * (`&item=<id>`, or `new`).
 */
const tell = tellAs("recruitment-form: line");

type QrTarget = { name: string; path: string };

function LinkTools({
  target,
  onQr,
  onRemove,
}: {
  target: QrTarget;
  onQr: (target: QrTarget) => void;
  /** A code's Remove, last behind a separator, for whoever manages it. */
  onRemove?: { run: () => void; disabled: boolean };
}) {
  const entries: MenuEntry[] = [
    {
      label: FORM_CODE_WORDS.share,
      icon: "share",
      onSelect: () =>
        shareLink(formUrl(target.path), FORM_CODE_WORDS.shareFailed),
    },
    { label: WORDS.showQr, icon: "qrCode", onSelect: () => onQr(target) },
    ...(onRemove
      ? [
          "separator" as const,
          {
            label: WORDS.removeCode,
            icon: "delete" as const,
            danger: true,
            disabled: onRemove.disabled,
            onSelect: onRemove.run,
          },
        ]
      : []),
  ];
  return (
    <View style={styles.tools}>
      <CopyButton
        track="recruitment-form: copy link"
        value={formUrl(target.path)}
        label={`${WORDS.form.copyLink}: ${target.name}`}
        failed={FORM_CODE_WORDS.copyFailed}
      />
      <MoreMenu
        size="small"
        label={WORDS.moreFor(target.name)}
        entries={entries}
      />
    </View>
  );
}

export function InterestFormScreen({ item }: { item?: string }) {
  if (item) return <QuestionScreen key={item} item={item} />;
  return <FormScreen />;
}

function FormScreen() {
  const editor = useInterestFormEditor({ tell });
  const { isOffline } = useConnection();
  const open = useShellNav();
  const [qr, setQr] = useState<QrTarget | null>(null);
  const [removing, setRemoving] = useState<{ id: string; name: string } | null>(
    null,
  );
  const [replacing, setReplacing] = useState(false);
  const top = {
    bar: { backTo: RECRUITMENT_TITLE },
    header: <Header title={WORDS.form.title} />,
  };
  const { form } = editor;
  const failed = editor.loadFailed ? (
    <ErrorCard {...editor.loadFailed} />
  ) : null;
  const manage = editor.access.manage;
  const intro = manage ? (
    <GroupNote>{WORDS.form.intro}</GroupNote>
  ) : (
    <ReadOnlyLine why={WORDS.form.readOnlyWord} />
  );
  let body = null;
  if (editor.shows === "loading") {
    body = (
      <AtInset style={styles.stack}>
        {intro}
        <Skeleton label={WORDS.form.loading}>
          <Group>
            <SkeletonRow lead="none" size="base" />
            <SkeletonRow lead="none" />
            <SkeletonRow lead="none" size="base" />
          </Group>
        </Skeleton>
      </AtInset>
    );
  } else if (!editor.settings) {
    body = failed;
  } else if (!form) {
    body = (
      <AtInset style={styles.stack}>
        {failed}
        <EmptyLine line={WORDS.form.nphc} />
      </AtInset>
    );
  } else {
    const locked = isOffline;
    // A role that can't change the form reads it as facts with locks.
    const role = manage ? false : WORDS.form.readOnlyWord;
    const step = (id: string) =>
      open(
        settingsPageRoute(
          { id: "recruitment" },
          { view: "interest-form", item: id },
        ),
      );
    body = (
      <AtInset style={styles.stack}>
        {failed}
        {intro}
        <Group>
          <Row
            size="base"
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
            size="large"
            title={WORDS.form.link}
            meta={interestFormShownLink(formUrl(form.path))}
            trailing={
              <LinkTools
                target={{ name: WORDS.form.defaultQr, path: form.path }}
                onQr={setQr}
              />
            }
          />
          <Row
            size="base"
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
        <View>
          <SectionHeader title={WORDS.form.questions} />
          {editor.questions.length === 0 ? (
            <Group>
              <EmptyPlace
                place="questions"
                onAdd={manage ? () => step(NEW_QUESTION) : undefined}
                unmet={addQuestionUnmet(editor, isOffline)}
              />
            </Group>
          ) : (
            <Group>
              {editor.questions.map((question) => (
                <Row
                  key={question.id}
                  size="large"
                  title={question.title}
                  meta={questionSummary(question)}
                  trailing={<RowArrow />}
                  onOpen={() => step(question.id)}
                />
              ))}
            </Group>
          )}
          <GroupNote>{WORDS.form.questionsHint}</GroupNote>
          {manage && editor.questions.length > 0 ? (
            <View style={styles.action}>
              <Button
                variant="quiet"
                symbol="plus"
                label={WORDS.form.addQuestion}
                unmet={addQuestionUnmet(editor, isOffline)}
                onPress={() => step(NEW_QUESTION)}
              />
            </View>
          ) : null}
        </View>
        <View>
          <SectionHeader title={WORDS.form.labels} />
          {editor.settings.labels.length === 0 && !manage ? (
            <EmptyLine line={WORDS.noCodes} />
          ) : (
            <Group>
              {editor.settings.labels.map((code) => (
                <Row
                  key={code.id}
                  size="base"
                  title={interestFormLabelName(code.label)}
                  trailing={
                    <LinkTools
                      target={{
                        name: interestFormLabelName(code.label),
                        path: code.path,
                      }}
                      onQr={setQr}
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
                  ruled={editor.settings.labels.length > 0}
                  onAdd={editor.addCode}
                />
              ) : null}
            </Group>
          )}
          <GroupNote>
            {editor.codesFull ? WORDS.codesFull : WORDS.form.labelsHint}
          </GroupNote>
        </View>
        {manage ? (
          <Button
            variant="quietDanger"
            label={WORDS.form.replace}
            unmet={isOffline ? OFFLINE_WORD : null}
            onPress={() => setReplacing(true)}
          />
        ) : null}
      </AtInset>
    );
  }
  return (
    <Screen {...top}>
      {body}
      {qr ? <ShownCode target={qr} onClose={() => setQr(null)} /> : null}
      <ConfirmDelete
        open={removing !== null}
        onClose={() => setRemoving(null)}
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
        onClose={() => setReplacing(false)}
        onConfirm={() =>
          void editor.replaceForm().then((replaced) => {
            if (replaced) setReplacing(false);
          })
        }
      />
    </Screen>
  );
}

/** One code with the whole phone to itself, from its "...". */
function ShownCode({
  target,
  onClose,
}: {
  target: QrTarget;
  onClose: () => void;
}) {
  return (
    <CodeFullScreen
      code={useAppFormCode(target.path, target.name)}
      onClose={onClose}
    />
  );
}

/**
 * One question as its own screen: its words, kind, options and whether
 * it's required. Each change saves the whole list once the question is
 * ready; until then the reason shows under it.
 */
function QuestionScreen({ item }: { item: string }) {
  const editor = useInterestFormEditor({ tell });
  const top = {
    bar: { backTo: WORDS.form.title },
    header: <Header title={WORDS.question} />,
  };
  return (
    <Screen {...top}>
      {editor.shows === "loading" ? (
        <AtInset>
          <Skeleton label={WORDS.form.loading}>
            <View style={styles.stack}>
              <View style={styles.field}>
                <SkeletonWords size="label" width="short" />
                <SkeletonControl />
              </View>
              <Group>
                <SkeletonRow lead="none" size="base" />
                <SkeletonRow lead="none" size="base" />
              </Group>
            </View>
          </Skeleton>
        </AtInset>
      ) : (
        <AtInset style={styles.stack}>
          {editor.loadFailed ? <ErrorCard {...editor.loadFailed} /> : null}
          {editor.shows ? <QuestionBody item={item} editor={editor} /> : null}
        </AtInset>
      )}
    </Screen>
  );
}

type Editor = ReturnType<typeof useInterestFormEditor>;

function QuestionBody({ item, editor }: { item: string; editor: Editor }) {
  const { isOffline } = useConnection();
  const router = useRouter();
  const locked = !editor.access.manage || isOffline;
  // A role that can't change the form reads each answer as a fact.
  const role = editor.access.manage ? false : WORDS.form.readOnlyWord;
  const question = useInterestQuestionDraft(item, editor, locked);
  const { draft } = question;
  const [deleting, setDeleting] = useState(false);
  if (!draft || !editor.form) return <EmptyLine line={WORDS.questionGone} />;
  return (
    <>
      {role ? <ReadOnlyLine why={role} /> : null}
      {question.restored ? (
        <DraftRestored onDiscard={question.discard} disabled={editor.pending} />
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
            onChangeText={question.setTitle}
            onBlur={() => question.leaveField()}
          />
        )}
      </Field>
      <Group>
        <Row
          size="base"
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
                size="small"
                label={WORDS.kind}
                value={draft.type}
                options={INTEREST_QUESTION_KINDS}
                disabled={locked}
                onChange={(type) =>
                  question.commit(withQuestionType(draft, type))
                }
              />
            )
          }
        />
        <Row
          size="base"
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
        <View style={styles.options}>
          <SectionHeader title={WORDS.options} />
          {role ? (
            <Group>
              {question.options.map((option) => (
                <Row key={option.id} size="base" title={option.label} />
              ))}
            </Group>
          ) : null}
          {role
            ? null
            : question.options.map((option, at) => (
                <View key={option.id} style={styles.option}>
                  <View style={styles.optionField}>
                    <TextField
                      accessibilityLabel={WORDS.option(at + 1)}
                      placeholder={WORDS.option(at + 1)}
                      value={option.label}
                      maxLength={FORM_OPTION_LABEL_MAX_LENGTH}
                      disabled={locked}
                      onChangeText={(label) =>
                        question.setOption(option.id, label)
                      }
                      onBlur={() => question.leaveField()}
                    />
                  </View>
                  {locked || question.options.length <= 1 ? null : (
                    <IconButton
                      track="recruitment-form: remove option"
                      symbol="close"
                      label={WORDS.removeOption(at + 1)}
                      onPress={() => question.removeOption(option.id)}
                    />
                  )}
                </View>
              ))}
          {locked ? null : (
            <Button
              variant="quiet"
              symbol="plus"
              label={WORDS.addOption}
              onPress={() => question.addOption()}
            />
          )}
        </View>
      ) : null}
      {editor.access.manage && question.onForm ? (
        <Button
          variant="quietDanger"
          label={WORDS.deleteQuestion}
          unmet={isOffline ? OFFLINE_WORD : null}
          onPress={() => setDeleting(true)}
        />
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
        onClose={() => setDeleting(false)}
        onConfirm={() =>
          void editor.deleteQuestion(draft.id).then((gone) => {
            if (!gone) return;
            question.forget();
            router.back();
          })
        }
      />
    </>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space[4] },
  field: { gap: space[1.5] },
  tools: { flexDirection: "row", alignItems: "center", gap: space[1] },
  action: { marginTop: space[2], alignItems: "flex-start" },
  options: { gap: space[2] },
  option: { flexDirection: "row", alignItems: "center", gap: space[2] },
  optionField: { flex: 1 },
});
