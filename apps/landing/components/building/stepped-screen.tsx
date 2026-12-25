"use client";

import { RotateCcw } from "lucide-react";
import Image, { type StaticImageData } from "next/image";
import { useEffect, useState } from "react";
import { captureLandingCta } from "../../lib/posthog/client";
import type { LandingCta } from "../../lib/posthog/events";
import { prefersStill, useSequence } from "./motion";
import { PhoneFrame } from "./phone-frame";
import styles from "./stepped-screen.module.css";

/** Something on a screen that can be pressed, in that screen's own points. */
export type Spot = readonly [
  left: number,
  top: number,
  width: number,
  height: number,
];
type Size = readonly [width: number, height: number];

/** Where a spot goes on a picture `on` big, whatever size the picture is shown at. */
export function placedOn(
  [across, down]: Size,
  [left, top, width, height]: Spot,
): React.CSSProperties {
  const share = (points: number, of: number) => `${(points / of) * 100}%`;
  return {
    left: share(left, across),
    top: share(top, down),
    width: share(width, across),
    height: share(height, down),
  };
}

const PHONE: Size = [402, 874];
const WINDOW: Size = [864, 766];

/**
 * Which step a screen is at. It gets through the first ones by itself, at
 * `plays` after it's `seen`, until somebody has the button: the rest is at
 * their pace. After the last one it starts over.
 */
export function useSteps(
  count: number,
  {
    seen,
    plays,
    cta,
  }: { seen: boolean; plays: readonly number[]; cta: LandingCta },
) {
  const [step, setStep] = useState(0);
  const [taken, setTaken] = useState(false);
  useSequence(
    seen && !taken,
    plays.map((ms, i) => [ms, () => setStep(i + 1)]),
  );
  return {
    step,
    onFocus: () => setTaken(true),
    onPress: () => {
      captureLandingCta(cta, "scene");
      setTaken(true);
      setStep((step + 1) % count);
    },
  };
}

type Stepped = ReturnType<typeof useSteps> & {
  className?: string;
  /** What the screen shows now, for somebody who can't see it. */
  label: string;
  /** The same screen at each step. */
  pictures: readonly StaticImageData[];
  /** What to press next. Without it, the screen is at its end and starts over. */
  press?: string;
  spot: Spot;
  /** What to press is a row in a list, not a round button. */
  row?: boolean;
  button: React.RefObject<HTMLButtonElement | null>;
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
 * A gold ring around what to press next. It's one button all the way through,
 * so the keyboard stays on it. For somebody who is pressing, the page follows
 * it and a screen reader says what their press did.
 */
function PressHere({
  label,
  step,
  press,
  spot,
  row,
  on,
  button,
  onFocus,
  onPress,
}: Omit<Stepped, "className" | "pictures"> & { on: Size }) {
  const [pressed, setPressed] = useState(false);
  useEffect(() => {
    if (pressed)
      button.current?.scrollIntoView({
        block: "nearest",
        behavior: prefersStill() ? "auto" : "smooth",
      });
  }, [button, pressed, step]);
  return (
    <>
      <span className="sr-only" role="status">
        {pressed ? label : null}
      </span>
      <button
        ref={button}
        type="button"
        className={press ? styles.press : styles.again}
        style={placedOn(on, spot)}
        data-row={row}
        aria-label={press ?? "Start over"}
        onFocus={onFocus}
        onClick={() => {
          setPressed(true);
          onPress();
        }}
      >
        {press ? null : <RotateCcw />}
      </button>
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
