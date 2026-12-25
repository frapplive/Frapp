"use client";

import { useEffect, useState } from "react";
import { captureLandingCta } from "../../lib/posthog/client";
import { ScreenPicture } from "../building/screen-picture";
import { useSeen, useSequence } from "../scenes/motion";
import eventNarrow from "./pictures/event-narrow.webp";
import eventWide from "./pictures/event-wide.webp";
import messageNarrow from "./pictures/message-narrow.webp";
import messageWide from "./pictures/message-wide.webp";
import styles from "./theater.module.css";

const MESSAGE =
  "Your message: movie night in the lounge tonight, 9 to 11. bring a blanket. Under it, a button: Make it an event.";
const EVENT =
  "The event, filled in: Movie night, Friday, November 20, 9 to 11 PM, the lounge, with a button: Create event.";

/** Long enough to read the message first. */
const MAKES_ITSELF_MS = 2_600;

/**
 * Your message on the big screen, and the event Frapp fills in from it. The
 * button is the app's own "Make it an event", and then your message, which
 * takes you back. The event makes itself if nobody has pressed by then.
 */
export function MovieScreen() {
  // Seen once the button is, which is at the foot of the screen.
  const [button, seen] = useSeen<HTMLButtonElement>();
  const [made, setMade] = useState<boolean>();
  useSequence(seen, [
    [MAKES_ITSELF_MS, () => setMade((pressed) => pressed ?? true)],
  ]);
  // The button moves between the foot and the top of the screen: whoever got to it by keyboard keeps it in sight.
  useEffect(() => {
    if (button.current?.matches(":focus-visible"))
      button.current.scrollIntoView({ block: "nearest" });
  }, [button, made]);
  return (
    <div className={styles.screen} data-made={made || undefined}>
      <ScreenPicture
        className={styles.message}
        wide={messageWide}
        narrow={messageNarrow}
        alt={MESSAGE}
        aria-hidden={made}
      />
      <ScreenPicture
        className={styles.event}
        wide={eventWide}
        narrow={eventNarrow}
        alt={EVENT}
        aria-hidden={!made}
      />
      <button
        ref={button}
        type="button"
        aria-label={made ? "See the message again" : "Make it an event"}
        onClick={() => {
          captureLandingCta("make-event", "scene");
          setMade(!made);
        }}
      />
    </div>
  );
}
