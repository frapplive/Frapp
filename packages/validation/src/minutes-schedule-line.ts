/**
 * A past meeting's row in the new Calendar's Schedule once its minutes are
 * posted (cutover 3B12, #7290; board R7Phones, "A member, looking back in
 * Calendar": "The row says the minutes are posted and how many tasks are
 * yours"). The line stands where the row's time and place would: "Minutes
 * posted · 2 tasks for you", or "Minutes posted" alone when none of the
 * viewer's open tasks came from them. Web and phone draw the same words.
 */
export const MINUTES_SCHEDULE_POSTED = "Minutes posted";

export function minutesScheduleLine(openTasksForYou: number): string {
  if (openTasksForYou <= 0) return MINUTES_SCHEDULE_POSTED;
  const tasks = openTasksForYou === 1 ? "1 task" : `${openTasksForYou} tasks`;
  return `${MINUTES_SCHEDULE_POSTED} · ${tasks} for you`;
}
