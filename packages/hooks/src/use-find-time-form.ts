import { useState } from "react";
import { canSendAgain } from "@repo/chat-core/failed-send-notice";
import {
  addFindTimeRow,
  checkFindTimeForm,
  emptyFindTimeDraft,
  FIND_TIME_FORM_WORDS,
  findTimeFormUnmet,
  type FindTimeFormDraft,
} from "@repo/chat-core/find-time-draft";
import {
  buildFindTimeMessage,
  FIND_TIME_OPTIONS_MAX,
  FIND_TIME_OPTIONS_MIN,
  findTimeClosesAt,
  type FindTimePayload,
} from "@repo/chat-core/find-times";
import { useCreateDraft } from "./create-drafts";

/**
 * How a Find a time card posts, into the conversation its form was opened
 * from (`@repo/chat-core/dispatch`'s `postFindTime`). It never rejects, and
 * reports what refused it itself.
 */
export type PostFindTime = (card: {
  content: string;
  payload: FindTimePayload;
}) => Promise<{ ok: true; warning?: string } | FindTimeRefusal>;
type FindTimeRefusal = { ok: false; error: string; cause?: unknown };

type Problems = Extract<
  ReturnType<typeof checkFindTimeForm>,
  { ok: false }
>["problems"];

/**
 * The Find a time form (#6335, #9181), once for web's pane and the phone's
 * screen: its kept draft, what is wrong with it, and its post. One draft per
 * conversation, whether it was opened from the plus or from New event.
 */
export function useFindTimeForm({
  viewerId,
  channelId,
  post,
  onDone,
  onWarning,
}: {
  viewerId: string | null;
  channelId: string;
  post: PostFindTime;
  onDone: () => void;
  /**
   * Posted, but this device couldn't finish saving it: said until closed, so
   * nobody posts it twice.
   */
  onWarning: (line: string) => void;
}) {
  const kept = useCreateDraft<FindTimeFormDraft>(
    { viewerId, channelId, onDone },
    "find_time",
    () => emptyFindTimeDraft(),
  );
  const { draft } = kept;
  const [problems, setProblems] = useState<Problems>({});
  const change = (next: Partial<FindTimeFormDraft>) => {
    setProblems({});
    kept.update({ ...draft, ...next });
  };

  const submit = () => {
    const now = new Date();
    const checked = checkFindTimeForm(draft, now);
    if (!checked.ok) {
      setProblems(checked.problems);
      return;
    }
    void kept.send(async () => {
      const result = await post(
        buildFindTimeMessage({
          title: draft.title,
          note: draft.note,
          durationMinutes: draft.durationMinutes,
          startsAt: checked.startsAt,
          closesAt: findTimeClosesAt(draft.closes, now.getTime()),
          onEnd: draft.onEnd,
        }),
      );
      if (!result.ok)
        return {
          line: result.error || FIND_TIME_FORM_WORDS.failed,
          retry: canSendAgain(result.cause),
        };
      if (result.warning) onWarning(result.warning);
      return null;
    });
  };

  return {
    kept,
    draft,
    problems,
    /** Why Post waits, or `null`. */
    unmet: findTimeFormUnmet(draft),
    change,
    setTime: (key: string, next: { date?: string; time?: string }) =>
      change({
        times: draft.times.map((each) =>
          each.key === key ? { ...each, ...next } : each,
        ),
      }),
    /** Adds the evening after the latest, or `null` at the most it can hold. */
    addTime:
      draft.times.length < FIND_TIME_OPTIONS_MAX
        ? () => change(addFindTimeRow(draft))
        : null,
    /** Takes a time out, or `null` at the fewest it can hold. */
    removeTime:
      draft.times.length > FIND_TIME_OPTIONS_MIN
        ? (key: string) =>
            change({ times: draft.times.filter((each) => each.key !== key) })
        : null,
    submit,
  };
}
