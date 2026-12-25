"use client";

import type { StaticImageData } from "next/image";
import { useRef, useState } from "react";
import { captureLandingCta } from "../../lib/posthog/client";
import { Arm } from "../building/arms";
import { useFirstPress } from "../building/motion";
import { Room } from "../building/room";
import rooms from "../building/room.module.css";
import { Someone } from "../building/standing";
import { SteppedScreen, type Spot } from "../building/stepped-screen";
import { Capsule } from "./capsule";
import { MailTube } from "./mail-tube";
import { MinutesFolder } from "./minutes-folder";
import styles from "./minutes-room.module.css";
import notPostedNarrow from "./pictures/meeting-not-posted-narrow.webp";
import notPostedWide from "./pictures/meeting-not-posted-wide.webp";
import postedNarrow from "./pictures/meeting-posted-narrow.webp";
import postedWide from "./pictures/meeting-posted-wide.webp";

/** The meeting at the two widths there's room for, in its own points: how big it is, and where Post minutes and then Start over are on it. */
const MEETINGS = [
  {
    className: styles.wide,
    pictures: [notPostedWide, postedWide],
    on: [470, 318],
    post: [251, 8, 118, 38],
    again: [331, 9, 36, 36],
  },
  {
    className: styles.narrow,
    pictures: [notPostedNarrow, postedNarrow],
    on: [372, 318],
    post: [153, 8, 118, 38],
    again: [233, 9, 36, 36],
  },
] as const satisfies readonly {
  className?: string;
  pictures: readonly StaticImageData[];
  on: readonly [number, number];
  post: Spot;
  again: Spot;
}[];

/** Maya, who posts them, with the next capsule ready. */
function Maya({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 220 292" aria-hidden="true">
      <g transform="translate(110 280) scale(1.12)">
        <Someone who="MK" />
        <Arm who="MK" elbow={[-52, -84]} hand={[-48, -46]} />
        <Arm who="MK" elbow={[66, -112]} hand={[62, -172]}>
          <g transform="translate(62 -187) rotate(-90)">
            <Capsule />
          </g>
        </Arm>
      </g>
    </svg>
  );
}

/** Post the minutes on one side, and they go through the mail tube to their folder on the other. */
export function MinutesRoom() {
  const scene = useRef<HTMLDivElement>(null);
  const wide = useRef<HTMLButtonElement>(null);
  const narrow = useRef<HTMLButtonElement>(null);
  const [posted, setPosted] = useState(false);
  const { ref, goingIn, stop } = useFirstPress<HTMLElement>(
    { share: 0.9, wait: 1_800 },
    () => setPosted(true),
  );
  return (
    <Room className={styles.mailRoom} labelledBy="minutes-title">
      <h2 id="minutes-title" className={styles.title}>
        Posted minutes go straight to Documents
      </h2>
      <div className={rooms.inside}>
        <div ref={scene} className={styles.scene}>
          <MailTube scene={scene} sent={posted} />
          <i ref={ref} className={styles.enough} />
          <div
            className={styles.meeting}
            data-pipe="meeting"
            data-going-in={goingIn || undefined}
          >
            {MEETINGS.map(({ className, pictures, on, post, again }, i) => (
              <SteppedScreen
                key={on[0]}
                className={className}
                label={
                  posted
                    ? "The same meeting with its minutes posted."
                    : "The weekly meeting of November 15, with minutes not posted yet and a Post minutes button."
                }
                pictures={pictures}
                on={on}
                step={posted ? 1 : 0}
                press={posted ? undefined : "Post minutes"}
                spot={posted ? again : post}
                button={[wide, narrow][i]!}
                onFocus={stop}
                onPress={() => {
                  captureLandingCta("post-minutes", "scene");
                  stop();
                  setPosted(!posted);
                }}
              />
            ))}
          </div>
          <Maya className={styles.maya} />
          <MinutesFolder posted={posted} />
        </div>
      </div>
    </Room>
  );
}
