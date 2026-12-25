/** What you can see through a window: somewhere with something on that day, or a room nobody is in. */
export type View =
  | "meeting"
  | "soccer"
  | "study"
  | "exec"
  | "cake"
  | "carWash"
  | "bloodDrive"
  | "trail"
  | "turkey"
  | "formal"
  | EmptyRoom;
export type EmptyRoom = "bare" | "blinds" | "curtains" | "cat" | "plant";

/** November 2026, a week to a floor. The last one runs into December. */
const WEEKS: readonly (readonly View[])[] = [
  ["meeting", "soccer", "study", "exec", "cake", "curtains", "carWash"],
  ["meeting", "soccer", "study", "blinds", "bloodDrive", "curtains", "cat"],
  ["meeting", "soccer", "study", "exec", "bare", "cake", "trail"],
  ["turkey", "soccer", "curtains", "blinds", "plant", "cake", "curtains"],
  ["meeting", "blinds", "study", "exec", "cake", "curtains", "formal"],
];
const DAYS = 30;
const TODAY = 20;

const EVENTS: Partial<Record<View, string>> = {
  meeting: "Weekly meeting",
  soccer: "Intramural soccer",
  study: "Study hours",
  exec: "Exec",
  carWash: "Car wash",
  bloodDrive: "Blood drive",
  trail: "Trail cleanup",
  turkey: "Friendsgiving",
  formal: "Formal",
};
/** Whose cake it is, in the order the birthdays come. */
const BIRTHDAYS = [
  "Owen Barlow",
  "Ben Pruitt",
  "Jonah Pritchard",
  "Kira Tolbert",
];

export type Day = {
  view: View;
  /** Which floor its window is on, counted from the top. */
  week: number;
  date: number;
  event?: string;
  when: "today" | "november" | "december";
};

const VIEWS = WEEKS.flat();
export const WINDOWS: readonly Day[] = VIEWS.map((view, i) => {
  const day = i + 1;
  const cakes = VIEWS.slice(0, i).filter((before) => before === "cake").length;
  return {
    view,
    week: Math.floor(i / 7),
    date: day > DAYS ? day - DAYS : day,
    event: view === "cake" ? `${BIRTHDAYS[cakes]}'s birthday` : EVENTS[view],
    when: day === TODAY ? "today" : day > DAYS ? "december" : "november",
  };
});
