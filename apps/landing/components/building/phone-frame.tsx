import Image, { type StaticImageData } from "next/image";
import styles from "./phone-frame.module.css";

/** The status bar's signal, wifi and battery. */
function StatusIcons() {
  return (
    <svg
      className={styles.status}
      viewBox="0 0 78 13"
      fill="#fff"
      aria-hidden="true"
    >
      <rect y="8" width="3.2" height="4.5" rx="1" />
      <rect x="4.8" y="5.7" width="3.2" height="6.8" rx="1" />
      <rect x="9.6" y="3.2" width="3.2" height="9.3" rx="1" />
      <rect x="14.4" y=".5" width="3.2" height="12" rx="1" />
      <g fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round">
        <path d="M25.8 4.9a9.8 9.8 0 0 1 13.4 0" />
        <path d="M28.7 8a5.6 5.6 0 0 1 7.6 0" />
      </g>
      <circle cx="32.5" cy="11" r="1.5" />
      <rect
        x="47.5"
        y=".9"
        width="24"
        height="11.6"
        rx="3.6"
        fill="none"
        stroke="#fff"
        opacity=".45"
      />
      <rect x="49.2" y="2.6" width="20.6" height="8.2" rx="2.2" />
      <path d="M73.3 4.7v4c.9-.3 1.5-1.1 1.5-2s-.6-1.7-1.5-2Z" opacity=".5" />
    </svg>
  );
}

/**
 * An iPhone showing Frapp. What is inside is sized in `var(--pt)`, one of the
 * phone's own points, so a screen keeps the app's sizes at any frame height
 * (`--phone-height`).
 */
export function PhoneFrame({
  time,
  label,
  className,
  children,
}: {
  /** In the status bar, which a lock screen with a clock of its own leaves out. */
  time?: string;
  /** What the screen shows, for somebody who can't see it. */
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={`${styles.phone} ${className ?? ""}`}
      role="img"
      aria-label={label}
    >
      <div className={styles.screen}>
        <span className={styles.island} />
        {time ? (
          <>
            <span className={styles.time}>{time}</span>
            <StatusIcons />
          </>
        ) : null}
        {children}
      </div>
    </div>
  );
}

/** The same iPhone with a picture of a screen under its status bar. */
export function PhonePicture({
  time,
  picture,
  label,
  className,
  preload = false,
  "data-pipe": pipe,
}: {
  time: string;
  picture: StaticImageData;
  label: string;
  className?: string;
  /** For a phone on the first screen of a page. */
  preload?: boolean;
  "data-pipe"?: string;
}) {
  return (
    <PhoneFrame time={time} label={label} className={className}>
      <Image
        className={styles.picture}
        src={picture}
        alt=""
        unoptimized
        preload={preload}
        data-pipe={pipe}
      />
    </PhoneFrame>
  );
}
