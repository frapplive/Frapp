"use client";

import {
  SteppedMonitor,
  SteppedPhone,
  useSteps,
  type Spot,
} from "../building/stepped-screen";
import { useSeen } from "../building/motion";
import styles from "./draft-room.module.css";
import appAssigned from "./pictures/draft-app-assigned.webp";
import appPicking from "./pictures/draft-app-picking.webp";
import appPosted from "./pictures/draft-app-posted.webp";
import appUnassigned from "./pictures/draft-app-unassigned.webp";
import webAssigned from "./pictures/draft-web-assigned.webp";
import webPicking from "./pictures/draft-web-picking.webp";
import webPosted from "./pictures/draft-web-posted.webp";
import webUnassigned from "./pictures/draft-web-unassigned.webp";

const APP = [appUnassigned, appPicking, appAssigned, appPosted];
const WEB = [webUnassigned, webPicking, webAssigned, webPosted];

/** From the draft to the posted minutes, and what to press to get to the next one. */
const STEPS: readonly {
  shows: string;
  press?: string;
  app: Spot;
  web: Spot;
  row?: boolean;
}[] = [
  {
    shows:
      "The draft in Frapp, not posted yet, with two tasks assigned and one that needs somebody",
    press: "Add someone",
    app: [31, 690, 134, 34],
    web: [452, 667, 130, 32],
  },
  {
    shows: "Picking Cole Hartman for the Riverhouse deposit",
    press: "Cole Hartman",
    app: [28, 620, 344, 50],
    web: [259, 505, 298, 48],
    row: true,
  },
  {
    shows: "All three tasks assigned, not posted yet",
    press: "Post minutes",
    app: [164, 797, 131, 47],
    web: [641, 8, 123, 43],
  },
  {
    shows: "The minutes posted, with three open tasks",
    app: [350, 800, 36, 36],
    web: [812, 714, 36, 36],
  },
];

/**
 * The draft on a monitor, or on a phone where there's only room for that. The
 * first two presses happen by themselves, and posting is always the visitor's.
 */
export function DraftScreens() {
  const [onMonitor, monitorSeen] = useSeen<HTMLButtonElement>();
  const [onPhone, phoneSeen] = useSeen<HTMLButtonElement>();
  const steps = useSteps(STEPS.length, {
    seen: monitorSeen || phoneSeen,
    plays: [2_600, 4_800],
    cta: "check-draft",
  });
  const { shows, press, app, web, row } = STEPS[steps.step]!;
  const screen = { ...steps, label: shows, press, row };
  return (
    <>
      <SteppedMonitor
        {...screen}
        className={styles.monitor}
        pictures={WEB}
        spot={web}
        button={onMonitor}
      />
      <SteppedPhone
        {...screen}
        className={styles.phone}
        pictures={APP}
        spot={app}
        button={onPhone}
      />
    </>
  );
}
