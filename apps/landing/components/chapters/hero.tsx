"use client";

import { FRAPP_HOUSE } from "@repo/house-scene/view";
import { useCallback, useRef } from "react";
import { isNarrow } from "../building/measured";
import words from "../building/words.module.css";
import buttons from "../site/button.module.css";
import { HeroButtons } from "../site/start-link";
import styles from "./hero.module.css";
import { LiveHouse } from "./live-house";
import type { Placing } from "./run-house";

/** The narrowest page with sky enough beside the roof for the moon. */
const MOONLIT = 1500;

/** Across the street from the house at night: where Frapp started. */
export function Hero({ startUrl }: { startUrl: string }) {
  const said = useRef<HTMLDivElement>(null);
  const placed = useCallback<Placing>((canvas) => {
    const width = canvas.clientWidth;
    return {
      frame: isNarrow()
        ? { top: said.current!.offsetHeight + 10 }
        : { left: Math.min(width * 0.44, 760) },
      setting: { shade: 0.86, moon: width < MOONLIT ? null : width * 0.066 },
    };
  }, []);
  return (
    <section className={styles.street} aria-labelledby="chapters-title">
      <LiveHouse view={FRAPP_HOUSE} placed={placed} glances />
      <div ref={said} className={styles.words}>
        <h1 id="chapters-title">Frapp started in our chapter</h1>
        <p className={words.say}>
          It&apos;s the chat app we run our chapter on, at Rensselaer
          Polytechnic Institute in Troy, New York.
        </p>
        <div className={`${buttons.pair} ${styles.buttons}`}>
          <HeroButtons startUrl={startUrl} />
        </div>
      </div>
    </section>
  );
}
