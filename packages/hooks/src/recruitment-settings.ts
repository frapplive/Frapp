"use client";

import {
  INTEREST_FORM_LABELS_MAX,
  INTEREST_FORM_QUESTIONS_MAX,
  INTEREST_FORM_SETTINGS_COPY,
  LOCKED_WORDS,
  RUSH_BID_VOTE_NAMES_SEEN_BY,
  RUSH_BID_VOTE_PASS_MAX,
  RUSH_BID_VOTE_PASS_MIN,
  RUSH_BID_VOTE_QUORUM_MAX,
  RUSH_BID_VOTE_QUORUM_MIN,
  RUSH_BID_VOTE_ROLES_MAX,
  RUSH_SETTINGS_COPY,
  RUSH_STALE_DAYS_MAX,
  RUSH_STALE_DAYS_MIN,
  RUSH_TAGS_MAX,
  isEveryoneRole,
  normalizeInterestFormLabel,
  rushBidVoteQuorum,
  rushContactsSkippedLine,
  toastLine,
  type RushBidVoteNamesSeenBy,
} from "@repo/validation";
import { CHAPTER_CHANNELS_WORDS } from "./chapter-channels";
import { useChatOnly } from "./chapter-gates";
import { failureLine } from "./error-copy";
import { onFirstTry, useScreenRead } from "./first-try";
import { savedOrSaid } from "./saved-or-said";
import {
  interestQuestionProblem,
  interestQuestionTypeLabel,
  interestQuestionsToSave,
  isChoiceQuestion,
  newInterestFormId,
} from "./interest-form-questions";
import { rushPipelineAccess } from "./rush-pipeline";
import { useChannels } from "./use-chat";
import { useMembers } from "./use-members";
import {
  interestFormErrorCopy,
  useAddInterestFormLabel,
  useInterestFormQuestions,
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
  useRushSettingsSaving,
  useSaveRushSettings,
  useSaveRushStages,
  type RushSettings,
  type RushSettingsPatch,
  type RushStage,
  type RushTag,
} from "./use-rush-pipeline";
import { useRoles } from "./use-roles";
import { useMyPermissions } from "./use-user";
import type { Tell } from "./use-failure-line";

/**
 * Settings › Chapter › Recruitment (3F9, #7451): today's Recruitment module
 * page moved over as it is (Paul, 2026-12-10). Rules hold how the chapter
 * votes on bids, the follow-up days and the three picks (the role picked for
 * someone invited from their prospect, who hears about sign-ups, where their
 * card goes); Tools hold the interest form, the stages and the tags, each opening its own view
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
  replaceTitle: "Replace the sign-up form?",
  removeCode: "Remove code",
  /** Asked before a code goes (#7900): a removal used to run at once. */
  removeCodeTitle: (name: string) => `Remove ${name}?`,
  moreFor: (name: string) => `More for ${name}`,
  showQr: "Show QR code",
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
  deleteQuestionFailed: "Couldn't delete the question.",
  questionGone: "This question isn't on the form anymore.",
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
  nameMissing: "Write a name",
  save: "Save",
  deleteTag: (label: string) => `Delete ${label}`,
  addFailed: (label: string) => `Couldn't add ${label}`,
  renameFailed: (label: string) => `Couldn't rename ${label}`,
  deleteFailed: (label: string) => `Couldn't delete ${label}`,
  cantChange: LOCKED_WORDS.why,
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
  const chatOnly = useChatOnly();
  const access = recruitmentAccess(
    useMyPermissions().data?.permissions as string[] | undefined,
  );
  return { ...access, manage: access.manage && !chatOnly };
}

// ── Rules: the follow-up days ───────────────────────────────────────────────

/** `range`'s words unless `typed` is a whole number from `min` to `max`. */
function numberProblem(
  typed: string,
  min: number,
  max: number,
  range: (min: number, max: number) => string,
): string | null {
  const trimmed = typed.trim();
  const value = Number(trimmed);
  return /^\d+$/.test(trimmed) && value >= min && value <= max
    ? null
    : range(min, max);
}

/** What is wrong with typed days, or `null` once they can be sent. */
export function staleDaysProblem(typed: string): string | null {
  return numberProblem(
    typed,
    RUSH_STALE_DAYS_MIN,
    RUSH_STALE_DAYS_MAX,
    RUSH_SETTINGS_COPY.daysRange,
  );
}

// ── Rules: voting on bids ───────────────────────────────────────────────────

const VOTING = RUSH_SETTINGS_COPY.voting;

/** What is wrong with a typed quorum, or `null` once it can be sent. */
export function voteQuorumProblem(typed: string): string | null {
  return numberProblem(
    typed,
    RUSH_BID_VOTE_QUORUM_MIN,
    RUSH_BID_VOTE_QUORUM_MAX,
    VOTING.percentRange,
  );
}

/** What is wrong with a typed share of yes votes, or `null`. */
export function votePassProblem(typed: string): string | null {
  return numberProblem(
    typed,
    RUSH_BID_VOTE_PASS_MIN,
    RUSH_BID_VOTE_PASS_MAX,
    VOTING.percentRange,
  );
}

/** A role in Who votes: ticked or not, and how many people hold it. */
export type VoterRoleOption = {
  id: string;
  label: string;
  /** `null` until the members are read. */
  people: number | null;
  /** The role with its head count, for a screen reader. */
  spoken: string;
  picked: boolean;
  /** Why it can't be changed: the last one picked, or no room for another. */
  held: string | null;
};

export type BidVoteSettings = {
  who: {
    /** The pill: the one role's name, or how many; `null` for none. */
    value: string | null;
    options: VoterRoleOption[];
  };
  /** `of` is "24 of 47", or `null` while the head count isn't known. */
  quorum: { percent: number; of: string | null };
  pass: { percent: number };
  abstain: boolean;
  namesSeenBy: {
    value: RushBidVoteNamesSeenBy;
    label: string;
    options: { value: RushBidVoteNamesSeenBy; label: string }[];
  };
};

type VoteSettings = Pick<
  RushSettings,
  | "vote_role_ids"
  | "vote_member_count"
  | "vote_quorum_percent"
  | "vote_pass_percent"
  | "vote_can_abstain"
  | "vote_names_seen_by"
>;

/**
 * Voting on bids, as its five controls draw it. `saving` is every change on
 * its way (`useRushSettingsSaving`): it shows at once, so the next tick builds
 * on it. The voters it picks are counted from the members, each person once,
 * until the server's own count comes back.
 * Everyone is not offered, as in every other pick of roles.
 */
export function bidVoteSettings({
  settings,
  saving,
  roles,
  members,
}: {
  settings: VoteSettings;
  saving?: RushSettingsPatch | null;
  roles: readonly RoleLike[] | undefined;
  members: readonly { role_ids?: readonly string[] | null }[] | undefined;
}): BidVoteSettings {
  const shown: VoteSettings = { ...settings, ...saving };
  const holding = (ids: readonly string[]) =>
    members
      ? members.filter((member) =>
          (member.role_ids ?? []).some((id) => ids.includes(id)),
        ).length
      : null;
  const picked = shown.vote_role_ids;
  const voters = saving?.vote_role_ids
    ? holding(picked)
    : settings.vote_member_count;

  const offered = (roles ?? []).filter((role) => !isEveryoneRole(role));
  const chosen = offered.filter((role) => picked.includes(role.id));
  const only = chosen.length === 1 ? chosen[0] : undefined;
  return {
    who: {
      value: only
        ? only.name
        : chosen.length > 0
          ? VOTING.whoCount(chosen.length)
          : null,
      options: offered.map((role) => {
        const people = holding([role.id]);
        const isPicked = picked.includes(role.id);
        return {
          id: role.id,
          label: role.name,
          people,
          spoken:
            people === null ? role.name : VOTING.whoSpoken(role.name, people),
          picked: isPicked,
          held: isPicked
            ? only
              ? VOTING.whoLast
              : null
            : chosen.length >= RUSH_BID_VOTE_ROLES_MAX
              ? VOTING.whoFull(RUSH_BID_VOTE_ROLES_MAX)
              : null,
        };
      }),
    },
    quorum: {
      percent: shown.vote_quorum_percent,
      of: voters
        ? VOTING.quorumOf(
            rushBidVoteQuorum(voters, shown.vote_quorum_percent),
            voters,
          )
        : null,
    },
    pass: { percent: shown.vote_pass_percent },
    abstain: shown.vote_can_abstain,
    namesSeenBy: {
      value: shown.vote_names_seen_by,
      label: VOTING.namesSeenByOptions[shown.vote_names_seen_by],
      options: RUSH_BID_VOTE_NAMES_SEEN_BY.map((value) => ({
        value,
        label: VOTING.namesSeenByOptions[value],
      })),
    },
  };
}

/**
 * The roles that vote once this one is ticked or unticked, or `null` when it
 * is held.
 */
export function voterRolesAfter(
  options: readonly VoterRoleOption[],
  roleId: string,
): string[] | null {
  const role = options.find((option) => option.id === roleId);
  if (!role || role.held) return null;
  return options
    .filter((option) => (option.id === roleId ? !option.picked : option.picked))
    .map((option) => option.id);
}

/**
 * Voting on bids' reads and saves. The page draws its card once
 * `useRecruitmentSettings` has the settings; `vote` is `null` until then.
 */
export function useBidVoteSettings({ tell }: { tell: Tell }) {
  const access = useRecruitmentAccess();
  const settings = useRushSettings({ enabled: access.view });
  const roles = useRoles({ enabled: access.view });
  const members = useMembers({ enabled: access.view });
  const save = useSaveRushSettings();
  const saving = useRushSettingsSaving();
  const vote = settings.data
    ? bidVoteSettings({
        settings: settings.data,
        saving,
        roles: listOf<RoleLike>(roles.data),
        members: members.data,
      })
    : null;
  const change = async (patch: RushSettingsPatch, failed: string) => {
    try {
      await save.mutateAsync(patch);
    } catch (error) {
      tell(failureLine(error, failed), "failed");
    }
  };
  const saveNumber = (patch: RushSettingsPatch, failed: string) =>
    savedOrSaid(() => save.mutateAsync(patch), failed);
  return {
    access,
    roles,
    vote,
    toggleRole: (roleId: string) => {
      const next = vote && voterRolesAfter(vote.who.options, roleId);
      if (next) void change({ vote_role_ids: next }, VOTING.failed.who);
    },
    /** The two numbers' saves, each for a `SavedField`. */
    saveQuorum: (typed: string) =>
      saveNumber(
        { vote_quorum_percent: Number(typed.trim()) },
        VOTING.failed.quorum,
      ),
    savePass: (typed: string) =>
      saveNumber(
        { vote_pass_percent: Number(typed.trim()) },
        VOTING.failed.pass,
      ),
    setAbstain: (on: boolean) =>
      void change({ vote_can_abstain: on }, VOTING.failed.abstain),
    pickNamesSeenBy: (value: RushBidVoteNamesSeenBy) =>
      void change({ vote_names_seen_by: value }, VOTING.failed.namesSeenBy),
  };
}

// ── Rules: the picks ────────────────────────────────────────────────────────

export type RecruitmentOption = { value: string; label: string };

type RoleLike = {
  id: string;
  name: string;
  permissions?: string[] | null;
  system_key?: string | null;
};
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

/**
 * The Rules while they load: each group, whether it has a heading, and
 * which of its rows have a line under their title.
 */
export const RECRUITMENT_RULES_SHAPE = [
  { headed: false, rows: [true] },
  { headed: true, rows: [true, true, true, true, true] },
  { headed: true, rows: [true] },
  { headed: true, rows: [true, true] },
] as const;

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
export function useInterestFormEditor({ tell }: { tell: Tell }) {
  const access = useRecruitmentAccess();
  const query = useInterestFormSettings({ enabled: access.view });
  const update = useUpdateInterestForm();
  const addLabel = useAddInterestFormLabel();
  const removeLabel = useRemoveInterestFormLabel();
  const replace = useReplaceInterestForm();
  const run = async (
    send: () => Promise<unknown>,
    line: string = INTEREST_FORM_SETTINGS_COPY.saveFailed,
  ): Promise<boolean> => {
    try {
      await send();
      return true;
    } catch (error) {
      tell(interestFormErrorCopy(error, line), "failed");
      return false;
    }
  };
  const { shows, failed: loadFailed } = useScreenRead(
    query,
    RECRUITMENT_WORDS.form,
  );
  const settings = shows === "read" ? query.data : undefined;
  const form = settings?.offered ? settings.form : null;
  const questions = useInterestFormQuestions(settings);
  /**
   * Saves the list as `change` leaves it, `false` while that holds a question
   * that isn't ready: the server takes only a list that is.
   */
  const saveQuestions = (
    change: (now: readonly InterestFormQuestion[]) => InterestFormQuestion[],
    line?: string,
  ): Promise<boolean> => {
    if (!interestQuestionsToSave(change(questions))) {
      return Promise.resolve(false);
    }
    return run(
      () =>
        update.mutateAsync((now) => {
          const ready = interestQuestionsToSave(change(now));
          if (!ready) throw new Error("A question isn't ready to save.");
          return { questions: ready };
        }),
      line,
    );
  };
  return {
    access,
    shows,
    loadFailed,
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
        const what = INTEREST_FORM_SETTINGS_COPY.saveFailed;
        return toastLine(what, interestFormErrorCopy(error, what));
      }
    },
    /** One question's draft, saved into the list once the list is ready. */
    saveQuestion: (question: InterestFormQuestion) =>
      saveQuestions((now) => questionsWith(now, question)),
    deleteQuestion: (id: string) =>
      saveQuestions(
        (now) => questionsWithout(now, id),
        RECRUITMENT_WORDS.deleteQuestionFailed,
      ),
    /** A new code; `false` leaves what was typed in place. */
    addCode: (typed: string): Promise<boolean> => {
      const label = normalizeInterestFormLabel(typed);
      if (!label) return Promise.resolve(false);
      return run(() => addLabel.mutateAsync(label));
    },
    removeCode: (id: string) => run(() => removeLabel.mutateAsync(id)),
    /** A new link and codes in place of the old, which stop working. */
    replaceForm: () =>
      run(
        () => replace.mutateAsync(),
        INTEREST_FORM_SETTINGS_COPY.replaceFailed,
      ),
  };
}

// ── The page's own reads and saves ──────────────────────────────────────────

function listOf<T>(data: unknown): T[] | undefined {
  return Array.isArray(data) ? (data as T[]) : undefined;
}

/** Whether Rules are out for the first time (`rulesComing`). */
export function useRecruitmentRulesComing(): boolean {
  const { view: enabled } = useRecruitmentAccess();
  const pipeline = useRushPipeline({ enabled });
  const settings = useRushSettings({ enabled });
  return onFirstTry(pipeline) || onFirstTry(settings);
}

/**
 * Rules and Tools' reads: the pipeline (the follow-up days, the stages and
 * tags), the settings (the picks), the form's status, and
 * the roles and channels the picks list. Nothing is read without
 * `rush:view`.
 */
export function useRecruitmentSettings({ tell }: { tell: Tell }) {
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
    staleDays: pipeline.data?.stale_days ?? null,
    /** The follow-up days' save, for a `SavedField`. */
    saveStaleDays: (typed: string) =>
      savedOrSaid(
        () => save.mutateAsync({ stale_days: Number(typed.trim()) }),
        RUSH_SETTINGS_COPY.staleDays.failed,
      ),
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
          failureLine(
            error,
            RECRUITMENT_WORDS.pickFailed(RECRUITMENT_WORDS.pickWhat[which]),
          ),
          "failed",
        );
        return false;
      }
    },
  };
}

const NO_STAGES: readonly RushStage[] = [];

/** The stages view: the list as edited, its problem and its save. */
export function useRecruitmentStages({ tell }: { tell: Tell }) {
  const access = useRecruitmentAccess();
  const pipeline = useRushPipeline({ enabled: access.view });
  const save = useSaveRushStages();
  const editor = useRushStageEditor(
    pipeline.data?.stages ?? NO_STAGES,
    save,
    (error) =>
      tell(failureLine(error, RUSH_SETTINGS_COPY.stages.failed), "failed"),
  );
  return { access, pipeline, ...editor };
}

/** The tags view: by name, with add, rename and delete. */
export function useRecruitmentTags({ tell }: { tell: Tell }) {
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
      tell(failureLine(error, failed), "failed");
      return false;
    }
  };
  return {
    access,
    pipeline,
    tags,
    full: tags.length >= RUSH_TAGS_MAX,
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
