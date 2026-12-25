"use client";

import { useRef, useState } from "react";
import { captureLandingCta } from "../../lib/posthog/client";
import { HotSpot } from "../building/hot-spot";
import { useFirstPress } from "../building/motion";
import { PhoneFrame } from "../building/phone-frame";
import type { Spot } from "../building/stepped-screen";
import cardConfirmed from "./pictures/photo-card-confirmed.webp";
import cardToDo from "./pictures/photo-card-to-do.webp";
import cardWaiting from "./pictures/photo-card-waiting.webp";
import phoneConfirmed from "./pictures/photo-phone-confirmed.webp";
import phoneToDo from "./pictures/photo-phone-to-do.webp";
import phoneWaiting from "./pictures/photo-phone-waiting.webp";
import styles from "./raked-lawn.module.css";
import { Stacked } from "./stacked";

/** The task before there is a photo, while it waits on you, and once you've confirmed it. */
const TO_DO = 0;
const WAITING = 1;
const CONFIRMED = 2;
type Step = typeof TO_DO | typeof WAITING | typeof CONFIRMED;

const STEPS = [
  {
    says: "Rake the front lawn, for Andre Boateng, still to do.",
    time: "9:12",
    phone: phoneToDo,
    card: cardToDo,
  },
  {
    says: "Rake the front lawn: Andre Boateng marked it done today at 9:12 AM, with a photo of the raked lawn, and buttons to send it back or confirm it.",
    time: "9:41",
    phone: phoneWaiting,
    card: cardWaiting,
  },
  {
    says: "Rake the front lawn, confirmed today at 9:41 AM.",
    time: "9:41",
    phone: phoneConfirmed,
    card: cardConfirmed,
  },
];
const ON_THE_PHONE = STEPS.map(({ phone }) => ({ picture: phone, alt: "" }));
const ON_THE_CARD = STEPS.map(({ card, says }) => ({
  picture: card,
  alt: says,
}));

/** Where the buttons are on the whole phone, and on the card that takes its place where there is no room for one. */
type Buttons = {
  on: readonly [width: number, height: number];
  sendBack: Spot;
  confirm: Spot;
  /** Confirm again, beside Andre's name. */
  confirmAndre?: Spot;
  again: Spot;
};
const PHONE: Buttons = {
  on: [402, 874],
  sendBack: [94, 796, 110, 48],
  confirm: [213, 796, 94.5, 48],
  confirmAndre: [296, 609, 77, 32],
  again: [242, 802, 36, 36],
};
const CARD: Buttons = {
  on: [402, 284],
  sendBack: [94, 219, 110, 44],
  confirm: [211, 219, 96.5, 44],
  again: [241, 223, 36, 36],
};

/** What you can do with the photo. Confirm is the same button all the way through, so the keyboard stays on it. */
function Answer({
  on,
  sendBack,
  confirm,
  confirmAndre,
  again,
  step,
  onStep,
}: Buttons & { step: Step; onStep: (step: Step) => void }) {
  const main = useRef<HTMLButtonElement>(null);
  if (step === TO_DO) return null;
  const waiting = step === WAITING;
  return (
    <>
      {waiting ? (
        <HotSpot
          at={sendBack}
          on={on}
          label="Send it back"
          onClick={() => onStep(TO_DO)}
        />
      ) : null}
      <HotSpot
        ref={main}
        className={styles.confirm}
        at={waiting ? confirm : again}
        on={on}
        label="Confirm it"
        next
        again={!waiting}
        onClick={() => onStep(waiting ? CONFIRMED : TO_DO)}
      />
      {waiting && confirmAndre ? (
        <HotSpot
          className={styles.confirm}
          at={confirmAndre}
          on={on}
          label="Confirm it for Andre Boateng"
          onClick={() => {
            main.current?.focus();
            onStep(CONFIRMED);
          }}
        />
      ) : null}
    </>
  );
}

/** The raked lawn in a phone's camera, and the photo on your phone, where you confirm it or send it back. */
export function Camera({
  view,
  children,
}: {
  /** What the camera is pointed at. */
  view: React.ReactNode;
  /** Everything around it. */
  children: React.ReactNode;
}) {
  const [step, setStep] = useState<Step>(TO_DO);
  const [photos, setPhotos] = useState(0);
  const [pressed, setPressed] = useState(false);
  const shutter = useRef<HTMLButtonElement>(null);
  const takePhoto = () => {
    setPhotos((taken) => taken + 1);
    setStep(WAITING);
  };
  const { ref, goingIn, stop } = useFirstPress<HTMLDivElement>(
    { share: 0.7, wait: 2200 },
    takePhoto,
  );
  const { says, time } = STEPS[step]!;

  function press(next: Step) {
    captureLandingCta("take-photo", "scene");
    setPressed(true);
    if (next === WAITING) return takePhoto();
    setStep(next);
    // The buttons that brought you back here are gone, and the next photo is taken with this one.
    if (next === TO_DO) shutter.current?.focus({ preventScroll: true });
  }

  const answer = { step, onStep: press };
  return (
    <div className={styles.scene} onFocus={stop} onClick={stop}>
      {children}
      <div ref={ref} className={styles.camera}>
        {view}
        <i className={styles.corners} />
        <i className={styles.thirds} />
        <button
          ref={shutter}
          type="button"
          className={styles.shutter}
          aria-label="Take the photo"
          aria-disabled={step !== TO_DO}
          data-going-in={goingIn || undefined}
          onClick={() => {
            if (step === TO_DO) press(WAITING);
          }}
        />
      </div>
      {photos ? <i key={photos} className={styles.flash} /> : null}
      <span className="sr-only" role="status">
        {pressed ? says : null}
      </span>
      <div className={styles.phone}>
        <PhoneFrame time={time} label={says}>
          <Stacked className={styles.app} shots={ON_THE_PHONE} shown={step} />
        </PhoneFrame>
        <Answer {...PHONE} {...answer} />
      </div>
      <div className={styles.card}>
        <Stacked shots={ON_THE_CARD} shown={step} />
        <Answer {...CARD} {...answer} />
      </div>
    </div>
  );
}
