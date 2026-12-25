"use client";

import { useRef, useState } from "react";
import { captureLandingCta } from "../../lib/posthog/client";
import { useFirstPress } from "../building/motion";
import { Room } from "../building/room";
import rooms from "../building/room.module.css";
import { SteppedPhone, type Spot } from "../building/stepped-screen";
import words from "../building/words.module.css";
import styles from "./bonfire.module.css";
import { Camp } from "./camp";
import onlyYou from "./pictures/chat-only-you.webp";
import posted from "./pictures/chat-posted.webp";
import readyToPost from "./pictures/chat-ready-to-post.webp";

/** The message box's send button. */
const SEND: Spot = [343, 803.5, 39, 39];
const STEPS: {
  picture: typeof onlyYou;
  label: string;
  press?: string;
  spot: Spot;
}[] = [
  {
    picture: onlyYou,
    label:
      "# general in Frapp. A card from Frapp Intelligence that only you can see: last year it was two turkeys, four sides and three pies for 38 people. The potatoes ran out first.",
    press: "Post for everyone here",
    spot: [27.5, 727.5, 198, 46.5],
  },
  {
    picture: readyToPost,
    label:
      "The answer waits over the message box: everyone here will see your question and this answer.",
    press: "Send",
    spot: SEND,
  },
  {
    picture: posted,
    label: "The same answer in # general, posted by Frapp for everyone.",
    spot: SEND,
  },
];

/** How long each of the first two is looked at, before it's pressed by itself. */
const LOOKED_AT = [2600, 1700];

/** Around a bonfire: your answer is on your phone, until you post it and it's on everyone's. */
export function Bonfire() {
  const button = useRef<HTMLButtonElement>(null);
  const [step, setStep] = useState(0);
  const { ref, goingIn, stop } = useFirstPress<HTMLDivElement>(
    { share: 0.75, wait: LOOKED_AT },
    () => setStep((now) => now + 1),
  );
  const { label, press, spot } = STEPS[step]!;
  return (
    <Room className={styles.night} labelledBy="ask-chat">
      <div data-everyone={press ? undefined : true}>
        <Camp size="wide" />
        <div className={`${rooms.inside} ${styles.inside}`}>
          <div className={styles.words}>
            <h2 id="ask-chat">Ask right in a chat</h2>
            <p className={words.say}>
              Keep the answer or post it for everyone.
            </p>
          </div>
          <div
            ref={ref}
            className={styles.phone}
            data-going-in={goingIn || undefined}
          >
            <SteppedPhone
              pictures={STEPS.map(({ picture }) => picture)}
              step={step}
              label={label}
              press={press}
              spot={spot}
              button={button}
              onFocus={stop}
              onPress={() => {
                captureLandingCta("post-answer", "scene");
                stop();
                setStep((step + 1) % STEPS.length);
              }}
            />
          </div>
          <Camp size="narrow" />
        </div>
      </div>
    </Room>
  );
}
