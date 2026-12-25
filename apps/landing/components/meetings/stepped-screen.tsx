"use client";

import Image, { type StaticImageData } from "next/image";
import { useEffect, useState } from "react";
import { PhoneFrame } from "../building/phone-frame";
import { prefersStill } from "../scenes/motion";
import styles from "./stepped-screen.module.css";

/** Something on a screen that can be pressed, in that screen's own points: left, top, width, height. */
export type Spot = {
  at: readonly [left: number, top: number, width: number, height: number];
  /** It's a row in a list, not a round button. */
  row?: boolean;
};
type Size = readonly [width: number, height: number];

const PHONE: Size = [402, 874];
const WINDOW: Size = [864, 766];

type Stepped = {
  className?: string;
  /** What the screen shows now, for somebody who can't see it. */
  label: string;
  /** The same screen at each step, and which step it's at. */
  pictures: readonly StaticImageData[];
  step: number;
  /** What to press next, if anything. */
  press?: { label: string; spot: Spot };
  button: React.RefObject<HTMLButtonElement | null>;
  onPress: () => void;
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
  press,
  on: [width, height],
  button,
  onPress,
}: Omit<Stepped, "className" | "pictures" | "step"> & { on: Size }) {
  const [pressed, setPressed] = useState(false);
  const spot = press?.spot;
  useEffect(() => {
    const next = button.current;
    if (!next || !(pressed || next === document.activeElement)) return;
    next.scrollIntoView({
      block: "nearest",
      behavior: prefersStill() ? "auto" : "smooth",
    });
  }, [button, pressed, spot]);
  const share = (points: number, of: number) => `${(points / of) * 100}%`;
  return (
    <>
      <span className="sr-only" role="status">
        {pressed ? label : null}
      </span>
      {press ? (
        <button
          ref={button}
          type="button"
          className={styles.press}
          style={{
            left: share(press.spot.at[0], width),
            top: share(press.spot.at[1], height),
            width: share(press.spot.at[2], width),
            height: share(press.spot.at[3], height),
          }}
          data-row={press.spot.row}
          aria-label={press.label}
          onClick={() => {
            setPressed(true);
            onPress();
          }}
        />
      ) : null}
    </>
  );
}

/** An iPhone you can press through. */
export function SteppedPhone({
  className,
  label,
  pictures,
  step,
  ...next
}: Stepped) {
  return (
    <div className={`${styles.screen} ${className ?? ""}`}>
      <PhoneFrame time="9:41" label={label}>
        <div className={`${styles.pictures} ${styles.app}`}>
          <Pictures pictures={pictures} step={step} />
        </div>
      </PhoneFrame>
      <PressHere {...next} label={label} on={PHONE} />
    </div>
  );
}

/** A computer's monitor on its stand, showing Frapp in a window you can press through. */
export function SteppedMonitor({
  className,
  label,
  pictures,
  step,
  ...next
}: Stepped) {
  return (
    <div className={`${styles.monitor} ${className ?? ""}`}>
      <div className={styles.screen}>
        <div className={styles.pictures} role="img" aria-label={label}>
          <Pictures pictures={pictures} step={step} />
        </div>
        <PressHere {...next} label={label} on={WINDOW} />
      </div>
    </div>
  );
}
