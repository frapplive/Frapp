import { type ReactNode, useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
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
import {
  useFormFill,
  useFormPageRow,
  useFormResponses,
} from "@repo/hooks/form-page";
import {
  FORM_PARAGRAPH_ANSWER_MAX_LENGTH,
  FORM_SHORT_ANSWER_MAX_LENGTH,
  MORE_CARD_WORDS,
} from "@repo/validation";
import { shareCsv } from "@/lib/chat/share-csv";
import { useHeldChannelMessage } from "@/lib/chat/use-message-thread";
import { color, radius, size, space, text } from "../theme";
import { ActionBar } from "../ui/action-bar";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { emojiText } from "../ui/emoji";
import { useFailureToast } from "../ui/failure-toast";
import { TextArea, TextField } from "../ui/field";
import { Header } from "../ui/header";
import { Picker } from "../ui/picker";
import { RadioGroup, RadioRow } from "../ui/row";
import { Screen } from "../ui/screen";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { Choice, ViewSwitch } from "../ui/segments";
import { EmptyLine, ErrorCard, Skeleton, SkeletonLine } from "../ui/states";
import { Symbol } from "../ui/symbol";
import { errorToast, toast } from "../ui/toast";
import { useUnsavedGuard } from "../ui/unsaved-guard";
import { rememberedFormRow } from "./form-rows";

/**
 * A form a card opened, pushed over its conversation (#7590 part 3b): the
 * form to answer, or its creator's Responses. Web docks the same two beside
 * the conversation (`apps/web/frapp/chat/form-pages.tsx`); the phone has no
 * room beside it, so each is its own screen with the back arrow and the
 * swipe, the way a thread is (`thread-screen.tsx`), and as Google Forms
 * opens a form on a phone as one page of questions. The state, the checks
 * and the words are `@repo/hooks/form-page`, which web's pane shares, so the
 * two read the same in the same order.
 *
 * The row is the channel's live one (`useHeldChannelMessage`), so a close
 * or a delete that reaches the conversation reaches the open screen too,
 * else the copy the card handed over (a thread's reply). A form deleted, or
 * no longer read as a form, takes the screen back to the conversation.
 */
export function FormScreen({
  channelId,
  messageId,
  view,
}: {
  channelId: string;
  messageId: string;
  view: FormPageView;
}) {
  const router = useRouter();
  const live = useHeldChannelMessage(channelId, messageId);
  const page = useFormPageRow(live, rememberedFormRow(messageId));
  const left = useRef(false);
  useEffect(() => {
    if (!page.gone || left.current || !router.canGoBack()) return;
    left.current = true;
    router.back();
  }, [page.gone, router]);
  if (!page.message || !page.payload) {
    return (
      <Screen header={<Header lead="back" title={MORE_CARD_WORDS.form} />}>
        <EmptyLine line={FORM_PAGE_WORDS.gone} />
      </Screen>
    );
  }
  return view === "responses" ? (
    <FormResponsesScreen
      key={page.message.id}
      messageId={page.message.id}
      payload={page.payload}
    />
  ) : (
    <FormFillScreen
      key={page.message.id}
      messageId={page.message.id}
      payload={page.payload}
    />
  );
}

/** "Form · Closes Friday": the line over the form, as web's header's. */
function typeLine(head: string, rest: string | null): string {
  return rest ? `${head} · ${rest}` : head;
}

function FormFillScreen({
  messageId,
  payload,
}: {
  messageId: string;
  payload: FormPayload;
}) {
  const router = useRouter();
  const fill = useFormFill(messageId, payload, {
    onSent: (line) => toast({ line, track: "form-screen: line" }),
    onDone: () => router.back(),
  });
  useFailureToast(fill.failure, {
    track: "form-screen: send failed",
    retry: () => void fill.send(),
  });
  // Answers changed and not sent: the back arrow asks first, and Discard
  // drops them. The swipe back and Android's back keep them for the next
  // open (`useFormFill`), as the guard's contract says.
  const guard = useUnsavedGuard({ changed: fill.changed });

  let questions: ReactNode;
  if (fill.pending && fill.note) {
    questions = null;
  } else if (fill.pending) {
    questions = (
      <Skeleton label={FORM_PAGE_WORDS.loadingAnswers}>
        <View style={styles.questions}>
          {payload.questions.map((question) => (
            <View key={question.id} style={styles.question}>
              <SkeletonLine width="long" />
              <SkeletonLine width="full" />
            </View>
          ))}
        </View>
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
      <View style={styles.questions}>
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
      </View>
    );
  }

  return (
    <Screen
      header={
        <Header
          lead="back"
          title={payload.title}
          onLead={() =>
            guard.attempt(() => {
              fill.discard();
              router.back();
            })
          }
        />
      }
      bar={
        fill.closed || (!fill.loaded && !fill.pending) ? undefined : (
          <ActionBar
            main={{
              label: fill.sendLabel,
              track: "form-screen: send label",
              onPress: () => void fill.send(),
              unmet: fill.sendUnmet,
              pending: fill.sending,
            }}
          />
        )
      }
    >
      <View style={styles.body}>
        <View style={styles.intro}>
          <Text style={styles.type}>
            {typeLine(MORE_CARD_WORDS.form, fill.deadline)}
          </Text>
          {payload.description ? (
            <Text style={styles.description}>
              {emojiText(payload.description, "body")}
            </Text>
          ) : null}
          <Text style={styles.notice}>{fill.notice}</Text>
          {fill.note ? (
            <View
              testID="form-note"
              accessible
              accessibilityLiveRegion="polite"
              style={styles.note}
            >
              <Symbol name="problem" size="small" tint={color.bad} />
              <Text style={styles.noteLine}>{fill.note}</Text>
            </View>
          ) : null}
        </View>
        {questions}
        {fill.problemLine ? (
          <Text accessibilityRole="alert" style={styles.problem}>
            {fill.problemLine}
          </Text>
        ) : null}
      </View>
      {guard.dialog}
    </Screen>
  );
}

/**
 * One question: its title (starred when required), its control, and what
 * is wrong with its answer once Send was pressed, in web's controls' phone
 * twins. A question that isn't required can have its one pick cleared.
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
  const textValue = typeof value === "string" ? value : "";
  const picked = Array.isArray(value) ? value : [];
  const spokenTitle = `${FORM_PAGE_WORDS.question(index)}: ${question.title}${
    question.required ? ` ${FORM_PAGE_WORDS.required}` : ""
  }`;
  // A screen reader hears what is wrong with the question's name.
  const spoken = problem ? `${spokenTitle}, ${problem}` : spokenTitle;
  const single =
    question.type === "multiple_choice" || question.type === "yes_no";

  let control: ReactNode;
  switch (question.type) {
    case "short_answer":
      control = (
        <TextField
          value={textValue}
          onChangeText={(next) => onChange(next)}
          maxLength={FORM_SHORT_ANSWER_MAX_LENGTH}
          accessibilityLabel={spoken}
          disabled={readOnly}
          placeholder={readOnly ? undefined : FORM_PAGE_WORDS.yourAnswer}
        />
      );
      break;
    case "paragraph":
      control = (
        <TextArea
          value={textValue}
          onChangeText={(next) => onChange(next)}
          maxLength={FORM_PARAGRAPH_ANSWER_MAX_LENGTH}
          accessibilityLabel={spoken}
          disabled={readOnly}
          placeholder={readOnly ? undefined : FORM_PAGE_WORDS.yourAnswer}
        />
      );
      break;
    case "dropdown":
      control = (
        <View style={styles.start}>
          <Picker<string>
            label={spoken}
            value={textValue || null}
            placeholder={FORM_PAGE_WORDS.choose}
            disabled={readOnly}
            options={(question.options ?? []).map((option) => ({
              value: option.id,
              label: option.label,
            }))}
            onChange={(next) => onChange(next)}
          />
        </View>
      );
      break;
    case "yes_no":
      control = (
        <View style={styles.start}>
          <Choice<string>
            track="form-screen: spoken"
            label={spoken}
            value={textValue || null}
            options={FORM_YES_NO_OPTIONS.map((option) => ({
              value: option.id,
              label: option.label,
              disabled: readOnly,
            }))}
            onChange={(next) => {
              if (readOnly || next === textValue) return;
              onChange(next);
            }}
          />
        </View>
      );
      break;
    case "multiple_choice":
      control = (
        <RadioGroup<string>
          label={spoken}
          value={textValue || null}
          disabled={readOnly}
          onChange={(next) => {
            if (next !== textValue) onChange(next);
          }}
        >
          {(question.options ?? []).map((option) => (
            <RadioRow
              key={option.id}
              value={option.id}
              title={option.label}
              size="base"
            />
          ))}
        </RadioGroup>
      );
      break;
    case "checkboxes":
      control = (
        <View accessibilityLabel={spoken} style={styles.checkboxes}>
          {(question.options ?? []).map((option) => {
            const checked = picked.includes(option.id);
            return (
              <Checkbox
                track="form-screen: option label"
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
        </View>
      );
      break;
  }

  return (
    <View style={styles.question}>
      <Text
        style={styles.questionTitle}
        // The control says the question with its number; the title is for
        // the eye.
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
      >
        {emojiText(question.title, "body")}
        {question.required ? <Text style={styles.star}> *</Text> : null}
      </Text>
      {control}
      {single && !readOnly && textValue && !question.required ? (
        <View style={styles.start}>
          <LinkButton
            size="meta"
            label={FORM_PAGE_WORDS.clearSelection}
            onPress={() => onChange(undefined)}
          />
        </View>
      ) : null}
      {problem ? <Text style={styles.problem}>{problem}</Text> : null}
    </View>
  );
}

/**
 * A form's responses, for the member who posted it (#3926 step 4), as web's
 * pane shows them: a Summary per question, each person's answers
 * (Individual), who hasn't answered yet, and Export, which hands the same
 * rows web exports to the share sheet as a CSV, as today's phone does.
 */
function FormResponsesScreen({
  messageId,
  payload,
}: {
  messageId: string;
  payload: FormPayload;
}) {
  const responses = useFormResponses(messageId, payload);
  const { data, query } = responses;
  const [view, setView] = useState<FormResponsesView>("summary");
  const [exporting, setExporting] = useState(false);
  const answeredAny = !!data && data.responses.length > 0;

  const exportRows = async () => {
    if (exporting) return;
    setExporting(true);
    const shared = await shareCsv(
      responses.exportRows(),
      responses.filenamePrefix,
      FORM_RESPONSES_WORDS.exportTitle,
    );
    setExporting(false);
    if (!shared) errorToast({ line: MORE_CARD_WORDS.exportFailed });
  };

  let body: ReactNode;
  if (data) {
    const total = data.responses.length;
    body = (
      <>
        {total === 0 ? (
          <EmptyLine line={FORM_RESPONSES_WORDS.noneYet} />
        ) : view === "summary" ? (
          <View style={styles.questions}>
            {(responses.summary ?? []).map(
              ({ question, answered, choices, texts }, index) => (
                <View key={question.id} style={styles.summary}>
                  <View>
                    <Text style={styles.questionTitle}>
                      {emojiText(formQuestionHeading(question, index), "body")}
                    </Text>
                    <Text style={styles.meta}>
                      {formQuestionAnsweredLine(answered, total)}
                    </Text>
                  </View>
                  {choices ? (
                    <View style={styles.choices}>
                      {choices.map((choice) => {
                        const percent = formChoicePercent(
                          choice.count,
                          answered,
                        );
                        return (
                          <View
                            key={choice.id}
                            style={styles.choice}
                            accessible
                          >
                            <View style={styles.choiceHead}>
                              <Text style={styles.choiceLabel}>
                                {emojiText(choice.label, "label")}
                              </Text>
                              <Text style={styles.choiceCount}>
                                {`${choice.count} · ${percent}%`}
                              </Text>
                            </View>
                            <View style={styles.track}>
                              <View
                                style={[styles.fill, { width: `${percent}%` }]}
                              />
                            </View>
                          </View>
                        );
                      })}
                    </View>
                  ) : texts && texts.length > 0 ? (
                    <View style={styles.texts}>
                      {texts.map((answer, at) => (
                        <Text key={at} style={styles.textAnswer}>
                          {emojiText(answer, "label")}
                        </Text>
                      ))}
                    </View>
                  ) : null}
                </View>
              ),
            )}
          </View>
        ) : (
          <View style={styles.people}>
            {data.responses.map((response) => (
              <View key={response.user_id} style={styles.person}>
                <Text style={styles.personName}>
                  {responses.labelOf(response.user_id)}
                </Text>
                {payload.questions.map((question, index) => {
                  const answer = formAnswerText(
                    question,
                    response.answers[question.id],
                  );
                  return (
                    <View key={question.id} style={styles.personAnswer}>
                      <Text style={styles.meta}>
                        {emojiText(
                          formQuestionHeading(question, index),
                          "meta",
                        )}
                      </Text>
                      <Text style={answer ? styles.answer : styles.answerNone}>
                        {answer
                          ? emojiText(answer, "label")
                          : FORM_RESPONSES_WORDS.noAnswer}
                      </Text>
                    </View>
                  );
                })}
              </View>
            ))}
          </View>
        )}
        {data.not_responded.length > 0 ? (
          <View>
            <SectionHeader
              title={formNotRespondedLabel(data.not_responded.length)}
            />
            <Text style={styles.names}>
              {data.not_responded.map(responses.labelOf).join(", ")}
            </Text>
          </View>
        ) : null}
      </>
    );
  } else if (query.isPending) {
    body = (
      <Skeleton label={FORM_RESPONSES_WORDS.loading}>
        <View style={styles.questions}>
          {payload.questions.slice(0, 4).map((question) => (
            <View key={question.id} style={styles.summary}>
              <SkeletonLine width="long" />
              <SkeletonLine width="short" size="meta" />
              <SkeletonLine width="full" size="meta" />
            </View>
          ))}
        </View>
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
    <Screen
      header={
        <Header
          lead="back"
          title={payload.title}
          views={
            answeredAny ? (
              <ViewSwitch
                label={FORM_RESPONSES_VIEWS_LABEL}
                views={FORM_RESPONSES_VIEWS}
                value={view}
                onChange={setView}
              />
            ) : undefined
          }
          action={
            answeredAny ? (
              <Button
                size="base"
                symbol="share"
                label={FORM_RESPONSES_WORDS.export}
                pending={exporting}
                onPress={() => void exportRows()}
              />
            ) : undefined
          }
        />
      }
    >
      <View style={styles.body}>
        <Text style={styles.type}>
          {typeLine(
            FORM_PAGE_WORDS.responses,
            formResponsesLine(responses.count, responses.deadline),
          )}
        </Text>
        {body}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: {
    paddingHorizontal: size.screenInset,
    paddingTop: space[2],
    gap: space[6],
  },
  intro: { gap: space[2] },
  type: { ...text("meta"), color: color.textMuted },
  description: { ...text("body"), color: color.text },
  notice: { ...text("meta"), color: color.textMuted },
  note: { flexDirection: "row", alignItems: "flex-start", gap: space[2] },
  noteLine: { ...text("meta"), color: color.text, flexShrink: 1 },
  questions: { gap: space[6] },
  question: { gap: space[2.5] },
  questionTitle: { ...text("body", "semibold"), color: color.text },
  star: { color: color.bad },
  start: { alignSelf: "flex-start" },
  checkboxes: { gap: space[3] },
  problem: { ...text("meta"), color: color.bad },
  meta: { ...text("meta"), color: color.textMuted },
  summary: { gap: space[2] },
  choices: { gap: space[2] },
  choice: { gap: space[1] },
  choiceHead: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: space[3],
  },
  choiceLabel: { ...text("label"), color: color.text, flexShrink: 1 },
  choiceCount: {
    ...text("label"),
    color: color.textMuted,
    fontVariant: ["tabular-nums"],
  },
  track: {
    height: space[1],
    borderRadius: radius.bar,
    overflow: "hidden",
    backgroundColor: color.fillActive,
  },
  fill: {
    height: "100%",
    borderRadius: radius.bar,
    backgroundColor: color.controlMark,
  },
  texts: { gap: space[1] },
  textAnswer: {
    ...text("label"),
    color: color.text,
    borderRadius: radius.tile,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.line,
    backgroundColor: color.raised,
    paddingHorizontal: space[3],
    paddingVertical: space[2],
  },
  people: { gap: space[3] },
  person: {
    gap: space[2],
    borderRadius: radius.group,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.line,
    backgroundColor: color.raised,
    paddingHorizontal: space[3],
    paddingVertical: space[3],
  },
  personName: { ...text("body", "semibold"), color: color.text },
  personAnswer: { gap: space[0.5] },
  answer: { ...text("label"), color: color.text },
  answerNone: { ...text("label"), color: color.textMuted },
  names: { ...text("label"), color: color.text },
});
