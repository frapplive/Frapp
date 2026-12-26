"use client";

import { FRAPP_HOUSE, type HouseView } from "@repo/house-scene/view";
import { useMemo, useState } from "react";
import { isNarrow } from "../building/measured";
import { useFirstPress } from "../building/motion";
import { Room } from "../building/room";
import words from "../building/words.module.css";
import buttons from "../site/button.module.css";
import { RecordedLink } from "../site/recorded-link";
import { LiveHouse } from "./live-house";
import styles from "./next-door.module.css";
import type { Placing } from "./run-house";

const YOURS: HouseView = { ...FRAPP_HOUSE, accent: "#2E7D6B", letters: "LM" };
const THEIRS: HouseView = { ...FRAPP_HOUSE, accent: "#C0503A", letters: "DR" };

/** How wide a page the houses are as big as drawn on, before the phone's layout shows them smaller. */
const AS_BIG_AS_DRAWN = 820;
const shown = (canvas: HTMLCanvasElement) =>
  isNarrow() ? canvas.parentElement!.clientWidth / AS_BIG_AS_DRAWN : 1;
const onTheLeft: Placing = (canvas) => ({
  setting: { pair: "left", shown: shown(canvas) },
});
const onTheRight: Placing = (canvas) => ({
  setting: {
    pair: "right",
    shown: shown(canvas),
    windows: { dark: [1, 11], company: [3, 8, 12] },
  },
});

/** Two chapters next door to each other. The lights on the string between them come on, and then the second house's do. */
export function NextDoor({ planUrl }: { planUrl: string }) {
  const [yoursUp, setYoursUp] = useState(false);
  const [theirsUp, setTheirsUp] = useState(false);
  const [lit, setLit] = useState(false);
  const { ref } = useFirstPress({ share: 0.5, wait: 600, goesIn: false }, () =>
    setLit(true),
  );
  const theirs = useMemo<HouseView>(
    () => ({ ...THEIRS, lit: lit && theirsUp }),
    [lit, theirsUp],
  );
  return (
    <Room className={styles.night} labelledBy="next-door-title">
      <div
        className={styles.houses}
        data-up={(yoursUp && theirsUp) || undefined}
        aria-hidden="true"
      >
        <LiveHouse view={YOURS} placed={onTheLeft} onUp={setYoursUp} />
        <LiveHouse
          className={styles.theirs}
          view={theirs}
          placed={onTheRight}
          onUp={setTheirsUp}
        />
        <i ref={ref} className={styles.enough} />
      </div>
      <div className={styles.words}>
        <h2 id="next-door-title">Bring in another chapter</h2>
        <p className={words.say}>
          You both get two free months once they&apos;re up and running.
        </p>
        <RecordedLink
          className={`${buttons.button} ${buttons.outlined} ${styles.link}`}
          href={planUrl}
          cta="refer-chapter"
          surface="page"
        >
          Get your chapter&apos;s link
        </RecordedLink>
      </div>
    </Room>
  );
}
