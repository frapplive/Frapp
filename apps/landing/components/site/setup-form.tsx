"use client";

import { CHAPTER_NAME_MAX_LENGTH } from "@repo/validation";
import {
  useEffect,
  useEffectEvent,
  useId,
  useState,
  useSyncExternalStore,
} from "react";
import { captureLandingCta } from "../../lib/posthog/client";
import { ChatMessage } from "./chat-message";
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

/** What is in the field before the page is ready to hear it, which React would empty. */
function useTypedEarly(id: string, tell: (typed: string) => void) {
  const [typed] = useState(() =>
    typeof document === "undefined"
      ? ""
      : (document.getElementById(id) as HTMLInputElement | null)?.value,
  );
  const pass = useEffectEvent(() => typed && tell(typed));
  useEffect(() => void pass(), []);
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
  endsPage = true,
}: {
  startUrl: string;
  name: string;
  onName: (name: string) => void;
  className?: string;
  /** Whether the page is over from here on, which is where the nav steps aside. */
  endsPage?: boolean;
}) {
  const id = useId();
  useTypedEarly(id, onName);
  return (
    <div className={className} data-nav-end={endsPage || undefined}>
      <ChatMessage
        face={<Crest width={18} height={21} />}
        from="Frapp"
        time={<Now />}
        ping
      >
        <em>@you</em> what&apos;s your chapter called
      </ChatMessage>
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
