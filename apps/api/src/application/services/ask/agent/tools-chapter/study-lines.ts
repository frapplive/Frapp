import { localDateIn } from '#domain/utils/zoned-time';
import type { StandingStudy } from '../../../activity-standing.service';
import { duration, longDay } from './chapter-tool-kit';

/** The asker's own study hours, in words: done, owed, and what is left. */
export function studyLines(
  study: StandingStudy,
  { now, timeZone }: { now: Date; timeZone: string },
): string[] {
  const lines = [
    `Your study time this week: ${duration(study.minutes)}.`,
    `Your study time this semester: ${duration(study.semester_minutes)}.`,
  ];
  const { owed } = study;
  if (!owed) return [...lines, 'You owe no study hours.'];
  const left = owed.minutes - owed.done_minutes;
  const amount = duration(owed.minutes);
  if (owed.kind === 'once' && owed.due_on) {
    const due = longDay(owed.due_on, timeZone);
    const done = duration(owed.done_minutes);
    // The amount stays in the standing through the week it was due in.
    if (owed.due_on < localDateIn(now, timeZone)) {
      return [
        ...lines,
        `You owed ${amount} of study by ${due}, and did ${done} of it.`,
      ];
    }
    return [
      ...lines,
      `You owe ${amount} of study by ${due}, and have done ${done} of it.`,
      left <= 0
        ? 'You have done the study hours you owe.'
        : `You need ${duration(left)} more of study by ${due}.`,
    ];
  }
  return [
    ...lines,
    `You owe ${amount} of study every week.`,
    left <= 0
      ? 'You have done the study hours you owe this week.'
      : `You need ${duration(left)} more of study this week.`,
  ];
}
