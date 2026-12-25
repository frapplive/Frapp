import Image, { type StaticImageData } from "next/image";
import { PhoneComposer } from "./phone-composer";
import { PhoneFrame } from "./phone-frame";
import styles from "./conversation.module.css";

/**
 * A conversation on a phone, its newest message just over the message box. When
 * you start typing the box gets taller, and the messages make room for it.
 */
export function Conversation({
  className,
  time = "9:41",
  label,
  to,
  top,
  messages,
  below = 0,
  words,
  typing = false,
  preload = false,
  "data-pipe": pipe,
}: {
  className?: string;
  time?: string;
  /** What the screen shows, for somebody who can't see it. */
  label: string;
  to: string;
  /** The conversation's name, 100 of the phone's points tall. */
  top: StaticImageData;
  messages: StaticImageData;
  /** How many points of the messages haven't come in yet. */
  below?: number;
  /** What you type. */
  words?: string;
  typing?: boolean;
  preload?: boolean;
  "data-pipe"?: string;
}) {
  return (
    <PhoneFrame time={time} label={label} className={className}>
      <Image
        className={styles.top}
        src={top}
        alt=""
        unoptimized
        preload={preload}
      />
      <div
        className={styles.messages}
        style={{ "--below": below } as React.CSSProperties}
        data-typing={typing || undefined}
        data-pipe={pipe}
      >
        <Image src={messages} alt="" unoptimized preload={preload} />
      </div>
      <PhoneComposer to={to} words={words} typing={typing} />
    </PhoneFrame>
  );
}
