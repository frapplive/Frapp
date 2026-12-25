"use client";

import { useState } from "react";
import { captureLandingCta } from "../../lib/posthog/client";
import { useSeen, useSequence } from "../scenes/motion";
import styles from "./draft-room.module.css";
import appAssigned from "./pictures/draft-app-assigned.webp";
import appPicking from "./pictures/draft-app-picking.webp";
import appPosted from "./pictures/draft-app-posted.webp";
import appUnassigned from "./pictures/draft-app-unassigned.webp";
import webAssigned from "./pictures/draft-web-assigned.webp";
import webPicking from "./pictures/draft-web-picking.webp";
import webPosted from "./pictures/draft-web-posted.webp";
import webUnassigned from "./pictures/draft-web-unassigned.webp";
import { SteppedMonitor, SteppedPhone, type Spot } from "./stepped-screen";

const APP = [appUnassigned, appPicking, appAssigned, appPosted];
const WEB = [webUnassigned, webPicking, webAssigned, webPosted];

/** From the draft to the posted minutes, and what to press to get to the next one. */
const STEPS: readonly {
  shows: string;
  press?: { label: string; app: Spot; web: Spot };
}[] = [
  {
    shows:
      "The draft in Frapp, not posted yet, with two tasks assigned and one that needs somebody",
    press: {
      label: "Add someone",
      app: { at: [31, 690, 134, 34] },
      web: { at: [452, 667, 130, 32] },
    },
  },
  {
    shows: "Picking Cole Hartman for the Riverhouse deposit",
    press: {
      label: "Cole Hartman",
      app: { at: [28, 620, 344, 50], row: true },
      web: { at: [259, 505, 298, 48], row: true },
    },
  },
  {
    shows: "All three tasks assigned, not posted yet",
    press: {
      label: "Post minutes",
      app: { at: [164, 797, 131, 47] },
      web: { at: [641, 8, 123, 43] },
    },
  },
  { shows: "The minutes posted, with three open tasks" },
];

/**
 * The draft on a monitor, or on a phone where there's only room for that. The
 * first two presses happen by themselves unless somebody gets there first, and
 * posting is always theirs.
 */
export function DraftScreens() {
  const [step, setStep] = useState(0);
  const [taken, setTaken] = useState(false);
  const [onMonitor, monitorSeen] = useSeen<HTMLButtonElement>();
  const [onPhone, phoneSeen] = useSeen<HTMLButtonElement>();
  useSequence((monitorSeen || phoneSeen) && !taken, [
    [2_600, () => setStep(1)],
    [4_800, () => setStep(2)],
  ]);
  const { shows, press } = STEPS[step]!;
  const screen = {
    label: shows,
    step,
    onPress: () => {
      captureLandingCta("check-draft", "scene");
      setTaken(true);
      setStep(step + 1);
    },
  };
  return (
    <>
      <SteppedMonitor
        {...screen}
        className={styles.monitor}
        pictures={WEB}
        press={press && { label: press.label, spot: press.web }}
        button={onMonitor}
      />
      <SteppedPhone
        {...screen}
        className={styles.phone}
        pictures={APP}
        press={press && { label: press.label, spot: press.app }}
        button={onPhone}
      />
    </>
  );
}
