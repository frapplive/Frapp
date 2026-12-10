"use client";

import {
  INTEREST_FORM_LABELS_MAX,
  INTEREST_FORM_QUESTIONS_MAX,
  INTEREST_FORM_SETTINGS_COPY,
  RUSH_BID_EXPIRY_DAYS_MAX,
  RUSH_BID_EXPIRY_DAYS_MIN,
  RUSH_SETTINGS_COPY,
  RUSH_STALE_DAYS_MAX,
  RUSH_STALE_DAYS_MIN,
  RUSH_TAGS_MAX,
  normalizeInterestFormLabel,
  rushContactsSkippedLine,
} from "@repo/validation";
import { CHAPTER_CHANNELS_WORDS } from "./chapter-channels";
import { errorCopy } from "./error-copy";
import {
  interestQuestionProblem,
  interestQuestionTypeLabel,
  interestQuestionsToSave,
  isChoiceQuestion,
  newInterestFormId,
} from "./interest-form-questions";
import { rushPipelineAccess } from "./rush-pipeline";
import { useChannels } from "./use-chat";
import {
  interestFormErrorCopy,
  useAddInterestFormLabel,
  useInterestFormSettings,
  useRemoveInterestFormLabel,
  useReplaceInterestForm,
  useUpdateInterestForm,
  type InterestFormQuestion,
  type InterestFormSettings,
  type InterestFormUpdate,
} from "./use-interest-form";
import { useRushStageEditor } from "./use-rush-stage-editor";
import {
  useCreateRushTag,
  useDeleteRushTag,
  useRenameRushTag,
  useRushPipeline,
  useRushSettings,
  useSaveRushSettings,
  useSaveRushStages,
  type RushSettings,
  type RushSettingsPatch,
  type RushStage,
  type RushTag,
} from "./use-rush-pipeline";
import { useRoles } from "./use-roles";
import { useMyPermissions } from "./use-user";

/**
 * Settings › Chapter › Recruitment (3F9, #7451): today's Recruitment module
 * page moved over as it is, nothing added (Paul, 2026-12-10). Rules hold the
 * follow-up and bid days and the three picks (the role an accepted prospect
 * joins with, who hears about sign-ups, where their card goes); Tools hold
 * the interest form, the stages and the tags, each opening its own view
 * (`?view=interest-form|stages|tags`), and one question of the form is a
 * step inside its view (`&item=<questionId>`, or `new`).
 *
 * Who reads: `members:view` with `rush:view` (every read here is refused
 * without them, and while Recruitment is off); who changes: `rush:manage`
 * (`rushPipelineAccess`), as today's pages. Web's page
 * (`apps/web/frapp/settings/recruitment-page.tsx`) and the phone's screen
 * (`apps/mobile/frapp/settings/recruitment-screen.tsx`) both draw this.
 */
export const RECRUITMENT_WORDS = {
  ...RUSH_SETTINGS_COPY,
  form: INTEREST_FORM_SETTINGS_COPY,
  daysLabel: {
    stale: "Days without a logged contact before a prospect needs follow-up",
    bid: "Days a bid stays open before it expires",
  },
  stageCount: (count: number) =>
    count === 1 ? "1 stage" : `${count.toLocaleString("en-US")} stages`,
  tagCount: (count: number) =>
    count === 1 ? "1 tag" : `${count.toLocaleString("en-US")} tags`,
  formStatus: {
    open: "Open",
    closed: INTEREST_FORM_SETTINGS_COPY.closed,
    notOffered: "Not offered",
  },
  skipped: rushContactsSkippedLine,
  pickFailed: (what: string) => `Couldn't change ${what}`,
  pickWhat: {
    role: "the new member role",
    contacts: "the recruitment contacts",
    card: "the card channel",
  },
  /** The form's own words past today's copy. */
  qrFailed: "Couldn't make the QR code.",
  copyFailed: "Couldn't copy the link.",
  replaceTitle: "Replace the interest form?",
  removeCode: "Remove code",
  moreFor: (name: string) => `More for ${name}`,
  showQr: "Show QR code",
  shareLink: "Share link",
  question: "Question",
  newQuestion: "New question",
  questionTitle: "Question",
  questionPlaceholder: "Ask a question",
  kind: "Kind",
  options: "Options",
  option: (at: number) => `Option ${at}`,
  addOption: "Add option",
  removeOption: (at: number) => `Remove option ${at}`,
  required: "Required",
  deleteQuestion: "Delete question",
  deleteQuestionTitle: "Delete this question?",
  deleteQuestionLine: "Answers already sent keep it.",
  questionGone: "This question isn't on the form anymore.",
  noQuestions: "No questions of your own yet.",
  noCodes: "No codes yet.",
  needsTitle: "Write the question to save it.",
  needsOption: "Name an option to save it.",
  questionsFull: `A form can ask up to ${INTEREST_FORM_QUESTIONS_MAX} questions.`,
  codesFull: `A form can have up to ${INTEREST_FORM_LABELS_MAX} codes.`,
  tagsFull: RUSH_SETTINGS_COPY.tags.full(RUSH_TAGS_MAX),
  rename: "Rename",
  renameStage: "Rename stage",
  renameTag: "Rename tag",
  name: "Name",
  nameMissing: "Write a name.",
  save: "Save",
  deleteTag: (label: string) => `Delete ${label}`,
  addFailed: (label: string) => `Couldn't add ${label}`,
  renameFailed: (label: string) => `Couldn't rename ${label}`,
  deleteFailed: (label: string) => `Couldn't delete ${label}`,
  stagesLabel: (category: string) => `${category} stages`,
  cantChange: RUSH_SETTINGS_COPY.roleCantChange,
  offline: CHAPTER_CHANNELS_WORDS.offline,
} as const;

/** The pick's "none" value: the default role, no contacts, no card. */
export const RECRUITMENT_NONE = "__none";

/** The `item` that opens a question not yet on the form. */
export const NEW_QUESTION = "new";

export type RecruitmentAccess = {
  /** `members:view` and `rush:view`: every read here needs both. */
  view: boolean;
  /** `rush:manage`: every write here needs it. */
  manage: boolean;
};

/** Who reads and who changes Recruitment's settings, as today's pages. */
export function recruitmentAccess(
  permissions: readonly string[] | null | undefined,
): RecruitmentAccess {
  const access = rushPipelineAccess(permissions);
  return { view: access.view, manage: access.manage };
}

export function useRecruitmentAccess(): RecruitmentAccess {
  return recruitmentAccess(
    useMyPermissions().data?.permissions as string[] | undefined,
  );
}

// ── Rules: the days ─────────────────────────────────────────────────────────

export type RecruitmentDays = "stale" | "bid";

export const RECRUITMENT_DAYS: Record<
  RecruitmentDays,
  {
    min: number;
    max: number;
    label: string;
    hint: string;
    readOnly: (days: number) => string;
    failed: string;
    field: keyof Pick<RushSettingsPatch, "stale_days" | "bid_expiry_days">;
  }
> = {
  stale: {
    min: RUSH_STALE_DAYS_MIN,
    max: RUSH_STALE_DAYS_MAX,
    label: RUSH_SETTINGS_COPY.staleDays.label,
    hint: RUSH_SETTINGS_COPY.staleDays.hint,
    readOnly: RUSH_SETTINGS_COPY.staleDays.readOnly,
    failed: RUSH_SETTINGS_COPY.staleDays.failed,
    field: "stale_days",
  },
  bid: {
    min: RUSH_BID_EXPIRY_DAYS_MIN,
    max: RUSH_BID_EXPIRY_DAYS_MAX,
    label: RUSH_SETTINGS_COPY.bidDays.label,
    hint: RUSH_SETTINGS_COPY.bidDays.hint,
    readOnly: RUSH_SETTINGS_COPY.bidDays.readOnly,
    failed: RUSH_SETTINGS_COPY.bidDays.failed,
    field: "bid_expiry_days",
  },
};

/** A keystroke a days field takes: up to two digits. */
export function acceptDays(next: string): boolean {
  return /^\d{0,2}$/.test(next);
}

/** What is wrong with typed days, or `null` once they can be sent. */
export function daysProblem(
  kind: RecruitmentDays,
  typed: string,
): string | null {
  const { min, max } = RECRUITMENT_DAYS[kind];
  const trimmed = typed.trim();
  const days = Number(trimmed);
  if (!/^\d+$/.test(trimmed) || days < min || days > max) {
    return RUSH_SETTINGS_COPY.daysRange(min, max);
  }
  return null;
}

// ── Rules: the picks ────────────────────────────────────────────────────────

export type RecruitmentOption = { value: string; label: string };

type RoleLike = { id: string; name: string; permissions?: string[] | null };
type ChannelLike = {
  id: string;
  name: string;
  type?: string | null;
  archived_at?: string | null;
};

/**
 * The three picks as today's page draws them. The new-member role lists
 * the default first ("Pledge (default)") when the chapter's New members tier
 * has a role, else asks for a pick (`noRole`); the President's `*` role is
 * never offered. A saved pick no longer in the list shows nothing picked.
 */
export function recruitmentPicks({
  settings,
  roles,
  channels,
}: {
  settings: RushSettings;
  roles: readonly RoleLike[] | undefined;
  channels: readonly ChannelLike[] | undefined;
}) {
  const offered = (roles ?? []).filter(
    (role) => !(role.permissions ?? []).includes("*"),
  );
  const fallback =
    offered.find((role) => role.id === settings.default_new_member_role_id) ??
    null;
  const known = (id: string | null) => offered.some((role) => role.id === id);

  const picked = settings.new_member_role_id;
  const roleValue =
    picked === null
      ? fallback
        ? RECRUITMENT_NONE
        : null
      : known(picked)
        ? picked
        : null;
  const roleOptions: RecruitmentOption[] = [
    ...(fallback
      ? [
          {
            value: RECRUITMENT_NONE,
            label: `${fallback.name}${RUSH_SETTINGS_COPY.joining.defaultSuffix}`,
          },
        ]
      : []),
    ...offered
      .filter((role) => role.id !== fallback?.id)
      .map((role) => ({ value: role.id, label: role.name })),
  ];

  const contactsValue =
    settings.contacts_role_id === null
      ? RECRUITMENT_NONE
      : known(settings.contacts_role_id)
        ? settings.contacts_role_id
        : null;
  const contactsOptions: RecruitmentOption[] = [
    { value: RECRUITMENT_NONE, label: RUSH_SETTINGS_COPY.signUps.noContacts },
    ...offered.map((role) => ({ value: role.id, label: role.name })),
  ];

  const open = (channels ?? []).filter(
    (channel) =>
      !channel.archived_at &&
      channel.type !== "DM" &&
      channel.type !== "GROUP_DM",
  );
  const cardValue =
    settings.card_channel_id === null
      ? RECRUITMENT_NONE
      : open.some((channel) => channel.id === settings.card_channel_id)
        ? settings.card_channel_id
        : null;
  const cardOptions: RecruitmentOption[] = [
    { value: RECRUITMENT_NONE, label: RUSH_SETTINGS_COPY.signUps.noCard },
    ...open.map((channel) => ({
      value: channel.id,
      label: `#${channel.name}`,
    })),
  ];

  const skipped = settings.contacts_role_skipped.map(
    (member) => member.display_name,
  );
  return {
    role: {
      value: roleValue,
      options: roleOptions,
      noRole: picked === null && !fallback && roles !== undefined,
    },
    contacts: {
      value: contactsValue,
      options: contactsOptions,
      skipped: skipped.length > 0 ? rushContactsSkippedLine(skipped) : null,
    },
    card: { value: cardValue, options: cardOptions },
  };
}

/** A pick's value as the save takes it: "none" is null. */
export function pickedId(value: string): string | null {
  return value === RECRUITMENT_NONE ? null : value;
}

// ── Tools: the rows ─────────────────────────────────────────────────────────

/** The interest form row's value: whether it's taking interest. */
export function interestFormStatus(
  settings: InterestFormSettings | undefined,
): string | null {
  if (!settings) return null;
  if (!settings.offered || !settings.form) {
    return RECRUITMENT_WORDS.formStatus.notOffered;
  }
  return settings.form.is_open
    ? RECRUITMENT_WORDS.formStatus.open
    : RECRUITMENT_WORDS.formStatus.closed;
}

/** How many stages show on the board (a hidden one doesn't count). */
export function shownStageCount(stages: readonly RushStage[]): string {
  return RECRUITMENT_WORDS.stageCount(
    stages.filter((stage) => !stage.hidden).length,
  );
}

/** The tags in the order a person finds them: by name. */
export function sortedTags(tags: readonly RushTag[]): RushTag[] {
  return [...tags].sort((a, b) => a.label.localeCompare(b.label));
}

// ── The interest form ───────────────────────────────────────────────────────

/** A form link in full, from the app's own origin. */
export function interestFormUrl(origin: string, path: string): string {
  return `${origin.replace(/\/$/, "")}${path}`;
}

/** A link as a row shows it: without its scheme. */
export function shownFormUrl(url: string): string {
  return url.replace(/^https?:\/\//, "");
}

/** A question's row: its kind, and Required when it is. */
export function questionSummary(question: InterestFormQuestion): string {
  const kind = interestQuestionTypeLabel(question.type);
  return question.required ? `${kind} · ${RECRUITMENT_WORDS.required}` : kind;
}

/** A question not yet on the form: a short answer, not required. */
export function newInterestQuestion(): InterestFormQuestion {
  return {
    id: newInterestFormId(),
    type: "short_answer",
    title: "",
    required: false,
  };
}

/** Why one question isn't saved yet, or `null` once it can be. */
export function questionProblem(question: InterestFormQuestion): string | null {
  const topic = interestQuestionProblem(question);
  if (topic) return topic;
  if (!question.title.trim()) return RECRUITMENT_WORDS.needsTitle;
  if (
    isChoiceQuestion(question.type) &&
    !(question.options ?? []).some((option) => option.label.trim())
  ) {
    return RECRUITMENT_WORDS.needsOption;
  }
  return null;
}

/** The form's questions with this one in its place, or added at the end. */
export function questionsWith(
  questions: readonly InterestFormQuestion[],
  question: InterestFormQuestion,
): InterestFormQuestion[] {
  return questions.some((each) => each.id === question.id)
    ? questions.map((each) => (each.id === question.id ? question : each))
    : [...questions, question];
}

/** The form's questions without this one. */
export function questionsWithout(
  questions: readonly InterestFormQuestion[],
  id: string,
): InterestFormQuestion[] {
  return questions.filter((each) => each.id !== id);
}

/** The form's settings, its writes, and their failures said through `tell`. */
export function useInterestFormEditor({
  tell,
}: {
  tell: (line: string) => void;
}) {
  const access = useRecruitmentAccess();
  const query = useInterestFormSettings({ enabled: access.view });
  const update = useUpdateInterestForm();
  const addLabel = useAddInterestFormLabel();
  const removeLabel = useRemoveInterestFormLabel();
  const replace = useReplaceInterestForm();
  const failed = (error: unknown) =>
    tell(interestFormErrorCopy(error, INTEREST_FORM_SETTINGS_COPY.saveFailed));
  const run = async (send: () => Promise<unknown>): Promise<boolean> => {
    try {
      await send();
      return true;
    } catch (error) {
      failed(error);
      return false;
    }
  };
  const settings = query.data;
  const form = settings?.offered ? settings.form : null;
  const questions = (form?.questions ?? []) as InterestFormQuestion[];
  return {
    access,
    query,
    settings,
    form,
    questions,
    pending: update.isPending,
    adding: addLabel.isPending,
    replacing: replace.isPending,
    codesFull: (settings?.labels.length ?? 0) >= INTEREST_FORM_LABELS_MAX,
    questionsFull: questions.length >= INTEREST_FORM_QUESTIONS_MAX,
    update: (body: InterestFormUpdate) => run(() => update.mutateAsync(body)),
    /** The blurb, for a `SavedField`: `true` once stored, else the failure. */
    saveBlurb: async (blurb: string): Promise<true | string> => {
      try {
        await update.mutateAsync({ blurb: blurb.trim() || null });
        return true;
      } catch (error) {
        return interestFormErrorCopy(
          error,
          INTEREST_FORM_SETTINGS_COPY.saveFailed,
        );
      }
    },
    /** One question's draft, saved into the list once the list is ready. */
    saveQuestion: async (question: InterestFormQuestion): Promise<boolean> => {
      const ready = interestQuestionsToSave(questionsWith(questions, question));
      if (!ready) return false;
      return run(() => update.mutateAsync({ questions: ready }));
    },
    deleteQuestion: (id: string) => {
      const ready = interestQuestionsToSave(questionsWithout(questions, id));
      // A question not yet saved, or a list another question holds back:
      // send only what the server will take.
      if (!ready) return Promise.resolve(false);
      return run(() => update.mutateAsync({ questions: ready }));
    },
    /** A new code; `false` leaves what was typed in place. */
    addCode: (typed: string): Promise<boolean> => {
      const label = normalizeInterestFormLabel(typed);
      if (!label) return Promise.resolve(false);
      return run(() => addLabel.mutateAsync(label));
    },
    removeCode: (id: string) => run(() => removeLabel.mutateAsync(id)),
    replaceForm: () => run(() => replace.mutateAsync()),
  };
}

// ── The page's own reads and saves ──────────────────────────────────────────

function listOf<T>(data: unknown): T[] | undefined {
  return Array.isArray(data) ? (data as T[]) : undefined;
}

/**
 * Rules and Tools' reads: the pipeline (the follow-up days, the stages and
 * tags), the settings (the bid days and the picks), the form's status, and
 * the roles and channels the picks list. Nothing is read without
 * `rush:view`.
 */
export function useRecruitmentSettings({
  tell,
}: {
  tell: (line: string) => void;
}) {
  const access = useRecruitmentAccess();
  const pipeline = useRushPipeline({ enabled: access.view });
  const settings = useRushSettings({ enabled: access.view });
  const form = useInterestFormSettings({ enabled: access.view });
  const roles = useRoles({ enabled: access.view });
  const channels = useChannels({ enabled: access.view });
  const save = useSaveRushSettings();
  const picks = settings.data
    ? recruitmentPicks({
        settings: settings.data,
        roles: listOf<RoleLike>(roles.data),
        channels: listOf<ChannelLike>(channels.data),
      })
    : null;
  return {
    access,
    pipeline,
    settings,
    form,
    roles,
    channels,
    picks,
    saving: save.isPending,
    days: (kind: RecruitmentDays): number | null =>
      kind === "stale"
        ? (pipeline.data?.stale_days ?? null)
        : (settings.data?.bid_expiry_days ?? null),
    /** A days field's save, for a `SavedField`. */
    saveDays: async (
      kind: RecruitmentDays,
      typed: string,
    ): Promise<true | string> => {
      try {
        await save.mutateAsync({
          [RECRUITMENT_DAYS[kind].field]: Number(typed.trim()),
        });
        return true;
      } catch (error) {
        return errorCopy(error, RECRUITMENT_DAYS[kind].failed);
      }
    },
    pick: async (
      which: "role" | "contacts" | "card",
      value: string,
    ): Promise<boolean> => {
      const id = pickedId(value);
      const patch: RushSettingsPatch =
        which === "role"
          ? { new_member_role_id: id }
          : which === "contacts"
            ? { contacts_role_id: id }
            : { card_channel_id: id };
      try {
        await save.mutateAsync(patch);
        return true;
      } catch (error) {
        tell(
          `${RECRUITMENT_WORDS.pickFailed(RECRUITMENT_WORDS.pickWhat[which])}. ${errorCopy(error)}`,
        );
        return false;
      }
    },
  };
}

const NO_STAGES: readonly RushStage[] = [];

/** The stages view: the list as edited, its problem and its save. */
export function useRecruitmentStages({
  tell,
}: {
  tell: (line: string) => void;
}) {
  const access = useRecruitmentAccess();
  const pipeline = useRushPipeline({ enabled: access.view });
  const save = useSaveRushStages();
  const editor = useRushStageEditor(
    pipeline.data?.stages ?? NO_STAGES,
    save,
    (error) => tell(errorCopy(error, RUSH_SETTINGS_COPY.stages.failed)),
  );
  return { access, pipeline, ...editor, saving: save.isPending };
}

/** The tags view: by name, with add, rename and delete. */
export function useRecruitmentTags({ tell }: { tell: (line: string) => void }) {
  const access = useRecruitmentAccess();
  const pipeline = useRushPipeline({ enabled: access.view });
  const create = useCreateRushTag();
  const rename = useRenameRushTag();
  const remove = useDeleteRushTag();
  const tags = sortedTags(pipeline.data?.tags ?? []);
  const run = async (
    send: () => Promise<unknown>,
    failed: string,
  ): Promise<boolean> => {
    try {
      await send();
      return true;
    } catch (error) {
      tell(`${failed}. ${errorCopy(error)}`);
      return false;
    }
  };
  return {
    access,
    pipeline,
    tags,
    full: tags.length >= RUSH_TAGS_MAX,
    pending: create.isPending || rename.isPending || remove.isPending,
    add: (typed: string): Promise<boolean> => {
      const label = typed.trim();
      if (!label) return Promise.resolve(false);
      return run(
        () => create.mutateAsync(label),
        RECRUITMENT_WORDS.addFailed(label),
      );
    },
    rename: (tag: RushTag, typed: string): Promise<boolean> => {
      const label = typed.trim();
      if (!label || label === tag.label) return Promise.resolve(true);
      return run(
        () => rename.mutateAsync({ tagId: tag.id, label }),
        RECRUITMENT_WORDS.renameFailed(tag.label),
      );
    },
    remove: (tag: RushTag) =>
      run(
        () => remove.mutateAsync(tag.id),
        RECRUITMENT_WORDS.deleteFailed(tag.label),
      ),
  };
}
