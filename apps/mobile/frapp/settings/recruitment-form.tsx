import { useState } from "react";
import { useRouter } from "expo-router";
import { Share, StyleSheet, Text, View } from "react-native";
import QRCode from "react-native-qrcode-svg";
import {
  isChoiceQuestion,
  withQuestionType,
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
import { useConnection } from "@/lib/connection/use-connection";
import { webAppOrigin } from "@/lib/onboarding/chapter-wizard/invite-link";
import { settingsPageRoute } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { color, radius, space, text } from "@repo/theme/phone";
import { Button, IconButton } from "../ui/button";
import { CopyButton } from "../ui/copy-button";
import { Dialog } from "../ui/dialog";
import { ConfirmDelete } from "./roles-parts";
import { AtInset } from "../ui/edge";
import { EmptyPlace } from "../ui/empty-place";
import { Field, TextField } from "../ui/field";
import { Header } from "../ui/header";
import { LockedValue } from "../ui/locked";
import { MoreMenu, type MenuEntry } from "../ui/menu";
import { Picker } from "../ui/picker";
import { Group, Row, GroupNote } from "../ui/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "../ui/section-header";
import { Sheet } from "../ui/sheet";
import { AddLine } from "../ui/sortable";
import { EmptyLine, ErrorCard } from "../ui/states";
import { Switch } from "../ui/switch";
import { Symbol } from "../ui/symbol";
import { tellAs } from "../ui/toast";
import { ReadOnlyLine } from "./chapter-profile-field";
import { RECRUITMENT_TITLE } from "./recruitment-lists";
import { SavedField } from "./saved-field";

/**
 * Settings › Chapter › Recruitment › Interest form on the phone (3F9,
 * #7451): the same settings, words and order as web's
 * `apps/web/frapp/settings/recruitment-form.tsx`. A link's "..." shares it
 * or shows its QR code, large and dark on light so a phone held up at a
 * table scans it. One question is its own screen (`&item=<id>`, or `new`).
 */
/** A QR code's side: large enough to scan held up across a table. */
const QR_SIDE = 240;

const tell = tellAs("recruitment-form: line");

function fullUrl(path: string): string {
  return interestFormUrl(webAppOrigin(), path);
}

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
      label: WORDS.shareLink,
      icon: "share",
      onSelect: () => void Share.share({ message: fullUrl(target.path) }),
    },
    { label: WORDS.showQr, icon: "sheet", onSelect: () => onQr(target) },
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
        value={fullUrl(target.path)}
        label={`${WORDS.form.copyLink}: ${target.name}`}
        failed={WORDS.copyFailed}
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
  const form = editor.form;
  let body = null;
  if (editor.query.isError) {
    body = (
      <ErrorCard
        title={WORDS.form.loadFailed}
        error={editor.query.error}
        onRetry={() => void editor.query.refetch()}
      />
    );
  } else if (!editor.settings) {
    body = null;
  } else if (!form) {
    body = <EmptyLine line={WORDS.form.nphc} />;
  } else {
    const manage = editor.access.manage;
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
        {manage ? (
          <GroupNote>{WORDS.form.intro}</GroupNote>
        ) : (
          <ReadOnlyLine why={WORDS.form.readOnlyWord} />
        )}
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
            meta={shownFormUrl(fullUrl(form.path))}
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
                  trailing={
                    <Symbol name="open" size="small" tint={color.textFaint} />
                  }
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
                  title={code.label}
                  trailing={
                    <LinkTools
                      target={{ name: code.label, path: code.path }}
                      onQr={setQr}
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
                  ruled={editor.settings.labels.length > 0}
                  onAdd={typedAdder(editor.addCode)}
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
      <Sheet
        track="recruitment-form: qr name"
        open={qr !== null}
        onClose={() => setQr(null)}
        title={qr?.name ?? WORDS.form.defaultQr}
      >
        {qr ? (
          <View style={styles.qrSheet}>
            <View
              style={styles.qr}
              accessible
              accessibilityLabel={`QR code for ${shownFormUrl(fullUrl(qr.path))}`}
            >
              <QRCode
                value={fullUrl(qr.path)}
                size={QR_SIDE}
                // A code scans dark on light, whatever the theme.
                color={color.onMainButton}
                backgroundColor={color.mainButton}
              />
            </View>
            <Text style={styles.qrUrl}>{shownFormUrl(fullUrl(qr.path))}</Text>
          </View>
        ) : null}
      </Sheet>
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
      <Dialog
        open={replacing}
        title={WORDS.replaceTitle}
        line={WORDS.form.replaceConfirm}
        onClose={() => setReplacing(false)}
        actions={
          <>
            <Button
              variant="quiet"
              label={CONTROL_WORDS.cancel}
              onPress={() => setReplacing(false)}
            />
            <Button
              variant="danger"
              label={WORDS.form.replace}
              pending={editor.replacing}
              unmet={isOffline ? OFFLINE_WORD : null}
              onPress={() =>
                void editor.replaceForm().then(() => setReplacing(false))
              }
            />
          </>
        }
      />
    </Screen>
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
  if (editor.query.isError) {
    return (
      <Screen {...top}>
        <ErrorCard
          title={WORDS.form.loadFailed}
          error={editor.query.error}
          onRetry={() => void editor.query.refetch()}
        />
      </Screen>
    );
  }
  if (!editor.settings) return <Screen {...top}>{null}</Screen>;
  return (
    <Screen {...top}>
      <QuestionBody item={item} editor={editor} />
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
    <AtInset style={styles.stack}>
      {role ? <ReadOnlyLine why={role} /> : null}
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
            onChangeText={question.setTitle}
            onBlur={() => question.commit(draft)}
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
                      onBlur={() => question.commit(draft)}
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
      <Dialog
        open={deleting}
        title={WORDS.deleteQuestionTitle}
        line={WORDS.deleteQuestionLine}
        onClose={() => setDeleting(false)}
        actions={
          <>
            <Button
              variant="quiet"
              label={CONTROL_WORDS.cancel}
              onPress={() => setDeleting(false)}
            />
            <Button
              variant="danger"
              label={WORDS.deleteQuestion}
              pending={editor.pending}
              onPress={() =>
                void editor.deleteQuestion(draft.id).then((done) => {
                  setDeleting(false);
                  if (done) router.back();
                })
              }
            />
          </>
        }
      />
    </AtInset>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space[4] },
  tools: { flexDirection: "row", alignItems: "center", gap: space[1] },
  action: { marginTop: space[2], alignItems: "flex-start" },
  options: { gap: space[2] },
  option: { flexDirection: "row", alignItems: "center", gap: space[2] },
  optionField: { flex: 1 },
  qrSheet: { alignItems: "center", gap: space[3], paddingBottom: space[4] },
  qr: {
    padding: space[4],
    borderRadius: radius.group,
    backgroundColor: color.mainButton,
  },
  qrUrl: { ...text("meta"), color: color.textMuted },
});
