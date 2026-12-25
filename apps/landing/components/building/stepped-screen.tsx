"use client";

import Image, { type StaticImageData } from "next/image";
import { useEffect, useState } from "react";
import { captureLandingCta } from "../../lib/posthog/client";
import type { LandingCta } from "../../lib/posthog/events";
import { HotSpot, type Size, type Spot } from "./hot-spot";
import { bringIntoView, useFirstPress } from "./motion";
import { PhoneFrame } from "./phone-frame";
import styles from "./stepped-screen.module.css";

const PHONE: Size = [402, 874];
const WINDOW: Size = [864, 766];

/**
 * Which step a screen is at. It gets through the first ones by itself, after
 * each has been looked at for as long as `waits` says (`useFirstPress`), until
 * somebody has the button: the rest is at their pace. After the last one it
 * starts over.
 */
export function useSteps(
  count: number,
  {
    share = 0.95,
    waits,
    cta,
  }: { share?: number; waits: readonly number[]; cta: LandingCta },
) {
  const [step, setStep] = useState(0);
  const { ref, goingIn, stop } = useFirstPress({ share, wait: waits }, () =>
    setStep((now) => now + 1),
  );
  return {
    ref,
    step,
    goingIn,
    onFocus: stop,
    onPress: () => {
      captureLandingCta(cta, "scene");
      stop();
      setStep((step + 1) % count);
    },
  };
}

type Stepped = Omit<ReturnType<typeof useSteps>, "ref"> & {
  className?: string;
  /** What the screen shows now, for somebody who can't see it. */
  label: string;
  /** The same screen at each step. */
  pictures: readonly StaticImageData[];
  /** What to press next. Without it, the screen is at its end and starts over. */
  press?: string;
  spot: Spot;
  row?: boolean;
  button?: React.Ref<HTMLButtonElement>;
  /** What a press brings into view, when it isn't the button. Starting over brings the button back. */
  shows?: React.RefObject<Element | null>;
};

/** Each picture covers the one before it, so all of them are there by the time they're needed. */
function Pictures({ pictures, step }: Pick<Stepped, "pictures" | "step">) {
  return pictures.map((picture, i) => (
    <Image
      key={picture.src}
      src={picture}
      alt=""
      unoptimized
      data-shown={i <= step || undefined}
    />
  ));
}

/**
 * What to press next. It's one button all the way through, so the keyboard
 * stays on it. For somebody who is pressing, the page follows it and a screen
 * reader says what their press did.
 */
function PressHere({
  label,
  step,
  press,
  spot,
  button,
  shows,
  onPress,
  ...rest
}: Omit<Stepped, "className" | "pictures"> & { on: Size }) {
  const [pressed, setPressed] = useState<HTMLButtonElement>();
  useEffect(() => {
    if (pressed) bringIntoView((step > 0 && shows?.current) || pressed);
  }, [pressed, shows, step]);
  return (
    <>
      <span className="sr-only" role="status">
        {pressed ? label : null}
      </span>
      <HotSpot
        {...rest}
        ref={button}
        at={spot}
        label={press}
        next
        onClick={(e) => {
          setPressed(e.currentTarget);
          onPress();
        }}
      />
    </>
  );
}

/** Part of the app that you can press through, on nothing. `on` is its size in points. */
export function SteppedScreen({
  className,
  pictures,
  on,
  ...next
}: Stepped & { on: Size }) {
  return (
    <div className={`${styles.screen} ${className ?? ""}`}>
      <div className={styles.pictures} role="img" aria-label={next.label}>
        <Pictures pictures={pictures} step={next.step} />
      </div>
      <PressHere {...next} on={on} />
    </div>
  );
}

/** An iPhone you can press through. */
export function SteppedPhone({ className, pictures, ...next }: Stepped) {
  return (
    <div className={`${styles.screen} ${className ?? ""}`}>
      <PhoneFrame time="9:41" label={next.label}>
        <div className={`${styles.pictures} ${styles.app}`}>
          <Pictures pictures={pictures} step={next.step} />
        </div>
      </PhoneFrame>
      <PressHere {...next} on={PHONE} />
    </div>
  );
}

/** A computer's monitor on its stand, showing Frapp in a window you can press through. */
export function SteppedMonitor({ className, ...screen }: Stepped) {
  return (
    <div className={`${styles.monitor} ${className ?? ""}`}>
      <SteppedScreen {...screen} on={WINDOW} />
    </div>
  );
}
