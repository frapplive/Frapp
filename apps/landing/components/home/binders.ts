export type Binder = {
  id: string;
  title: string;
  date: string;
  /** How wide it is next to the others, and how tall against the shelf. */
  width: number;
  height: number;
  cloth: string;
  /** Left off a phone's shelf, which only has room for some of them. */
  wideOnly?: boolean;
  /** Followed by a little space, so the shelf isn't one solid row. */
  gap?: boolean;
};

const TEAL = "#35505a";
const VIOLET = "#544a86";
const CLAY = "#7a4637";
const PLUM = "#5e3a55";
const MOSS = "#3f5f4c";
const OCHRE = "#7d6234";

/** What the chapter in Home's drawings has kept this year, oldest first. */
export const BINDERS: readonly Binder[] = [
  {
    id: "bylaws",
    title: "Bylaws",
    date: "August 24",
    width: 1.25,
    height: 0.96,
    cloth: TEAL,
  },
  {
    id: "august-30",
    title: "Meeting",
    date: "August 30",
    width: 1,
    height: 0.8,
    cloth: PLUM,
    wideOnly: true,
  },
  {
    id: "september-13",
    title: "Meeting",
    date: "September 13",
    width: 1,
    height: 0.86,
    cloth: VIOLET,
  },
  {
    id: "tent",
    title: "Tent rental",
    date: "September 19",
    width: 1,
    height: 0.78,
    cloth: MOSS,
    wideOnly: true,
  },
  {
    id: "september-27",
    title: "Meeting",
    date: "September 27",
    width: 1,
    height: 0.86,
    cloth: CLAY,
    wideOnly: true,
    gap: true,
  },
  {
    id: "exec-october",
    title: "Exec",
    date: "October 6",
    width: 0.9,
    height: 0.72,
    cloth: TEAL,
    wideOnly: true,
  },
  {
    id: "october-11",
    title: "Meeting",
    date: "October 11",
    width: 1,
    height: 0.84,
    cloth: PLUM,
  },
  {
    id: "october-25",
    title: "Meeting",
    date: "October 25",
    width: 1,
    height: 0.86,
    cloth: VIOLET,
    wideOnly: true,
  },
  {
    id: "tailgate",
    title: "Tailgate",
    date: "October 31",
    width: 0.9,
    height: 0.76,
    cloth: OCHRE,
    wideOnly: true,
    gap: true,
  },
  {
    id: "november-15",
    title: "Meeting",
    date: "November 15",
    width: 1.2,
    height: 0.92,
    cloth: CLAY,
  },
  {
    id: "contract",
    title: "Riverhouse contract",
    date: "November 20",
    width: 1.2,
    height: 1,
    cloth: MOSS,
  },
  {
    id: "december-6",
    title: "Meeting",
    date: "December 6",
    width: 1,
    height: 0.86,
    cloth: TEAL,
    gap: true,
  },
  {
    id: "exec-january",
    title: "Exec",
    date: "January 12",
    width: 0.9,
    height: 0.74,
    cloth: PLUM,
    wideOnly: true,
  },
  {
    id: "january-17",
    title: "Meeting",
    date: "January 17",
    width: 1,
    height: 0.86,
    cloth: VIOLET,
  },
  {
    id: "bus-quotes",
    title: "Bus quotes",
    date: "January 18",
    width: 1.1,
    height: 0.84,
    cloth: OCHRE,
  },
];
