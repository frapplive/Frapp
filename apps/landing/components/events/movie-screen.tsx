"use client";

import { SteppedScreen, useSteps, type Spot } from "../building/stepped-screen";
import { useSeen } from "../building/motion";
import eventNarrow from "./pictures/event-narrow.webp";
import eventWide from "./pictures/event-wide.webp";
import madeNarrow from "./pictures/made-narrow.webp";
import madeWide from "./pictures/made-wide.webp";
import messageNarrow from "./pictures/message-narrow.webp";
import messageWide from "./pictures/message-wide.webp";
import styles from "./theater.module.css";

const WIDE = [messageWide, eventWide, madeWide];
const NARROW = [messageNarrow, eventNarrow, madeNarrow];

/** From your message to the event, and what to press to get to the next one. */
const STEPS: readonly {
  shows: string;
  press?: string;
  wide: Spot;
  narrow: Spot;
}[] = [
  {
    shows:
      "Your message in chat: movie night in the lounge tonight, 9 to 11. bring a blanket",
    press: "Make it an event",
    wide: [361, 363, 110, 28],
    narrow: [44, 347, 114, 30],
  },
  {
    shows:
      "The event, filled in: Movie night, Friday, November 20, 9 to 11 PM, the lounge",
    press: "Create event",
    wide: [85, 344, 114, 36],
    narrow: [76.5, 379, 130, 43],
  },
  {
    shows: "Your message, with Event created and Movie night under it",
    wide: [516, 340, 36, 36],
    narrow: [350, 384, 36, 36],
  },
];

/**
 * Your message on the big screen, and the event Frapp fills in from it, which
 * is as far as it gets by itself. The screen is another shape on a phone.
 */
export function MovieScreen() {
  const [onWide, wideSeen] = useSeen<HTMLButtonElement>();
  const [onNarrow, narrowSeen] = useSeen<HTMLButtonElement>();
  const steps = useSteps(STEPS.length, {
    seen: wideSeen || narrowSeen,
    plays: [2_600],
    cta: "make-event",
  });
  const { shows, press, wide, narrow } = STEPS[steps.step]!;
  const screen = { ...steps, label: shows, press };
  return (
    <>
      <SteppedScreen
        {...screen}
        className={`${styles.screen} ${styles.wide}`}
        pictures={WIDE}
        on={[568, 402]}
        spot={wide}
        button={onWide}
      />
      <SteppedScreen
        {...screen}
        className={`${styles.screen} ${styles.narrow}`}
        pictures={NARROW}
        on={[402, 436]}
        spot={narrow}
        button={onNarrow}
      />
    </>
  );
}
