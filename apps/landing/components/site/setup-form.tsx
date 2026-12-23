"use client";

import { CHAPTER_NAME_MAX_LENGTH } from "@repo/validation";
import { useId, useSyncExternalStore } from "react";
import { captureLandingCta } from "../../lib/posthog/client";
import { Crest } from "./crest";
import button from "./button.module.css";
import styles from "./setup-form.module.css";

/** What the sign and the row over the form say before anything is typed. */
export const UNNAMED_CHAPTER = "Your chapter";

const never = () => () => {};
const timeNow = () =>
  new Date().toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });

/** The visitor's own time, which the server can't know. */
function Now() {
  return <time>{useSyncExternalStore(never, timeNow, () => "")}</time>;
}

/**
 * Where a chapter starts from the site: Frapp asks what the chapter is
 * called, and "Set it up" opens the web app with the name. A visitor who
 * types nothing still gets there. `chapter` is a chapter's name, never a
 * person's, and analytics only hear whether one was typed.
 */
export function SetupForm({
  startUrl,
  name,
  onName,
  className,
}: {
  startUrl: string;
  name: string;
  onName: (name: string) => void;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={className} data-nav-end>
      <div className={styles.ping}>
        <span className={styles.face}>
          <Crest width={18} height={21} />
        </span>
        <div>
          <p className={styles.from}>
            <b>Frapp</b>
            <Now />
          </p>
          <p className={styles.asked}>
            <em>@you</em> what&apos;s your chapter called
          </p>
        </div>
      </div>
      <form
        className={styles.form}
        action={startUrl}
        method="get"
        onSubmit={() =>
          captureLandingCta("start-chapter", "cta-band", {
            named: name.trim() !== "",
          })
        }
      >
        <input
          id={id}
          name="chapter"
          value={name}
          onChange={(event) => onName(event.target.value)}
          maxLength={CHAPTER_NAME_MAX_LENGTH}
          autoComplete="organization"
          placeholder="Your chapter's name"
          aria-label="Your chapter's name"
        />
        <button className={`${button.button} ${button.small}`} type="submit">
          Set it up
        </button>
      </form>
    </div>
  );
}
