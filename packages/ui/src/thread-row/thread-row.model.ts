export type ThreadRowProps = {
  /** What it is called: the words that started it. */
  title: string;
  /** What a screen reader hears, where the title isn't all of it. */
  label?: string;
  /** Its recorded name: its title is a member's words. */
  track?: string;
  /** What the line drops from: the row's mark, or its face. */
  from?: "channel" | "face";
  /** The last under its row: the line stops here. */
  last: boolean;
  /** Replies new to the reader, or one that won't say so. */
  state?: "unread" | "muted";
};

export const THREAD_ROW_TRACK = "Thread row";
