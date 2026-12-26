"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import { captureLandingCta } from "../../lib/posthog/client";
import { placedOn, type Spot } from "../building/hot-spot";
import { prefersStill, useFirstPress } from "../building/motion";
import { Room } from "../building/room";
import { Bylaws } from "./bylaws";
import styles from "./cork-board.module.css";
import { Flyer } from "./flyer";
import oldLink from "./pictures/old-link.webp";
import { LinkPipe } from "./pipes";

/** The message in its own points: how big it is, and where the link is on it. */
const MESSAGE = [402, 194] as const;
const LINK: Spot = [51, 94, 338, 85];

function Tack() {
  return (
    <svg className={styles.tack} viewBox="0 0 44 44">
      <ellipse cx="25" cy="30" rx="15" ry="9" opacity=".3" />
      <circle cx="21" cy="19" r="16" fill="#d2422f" />
      <circle cx="21" cy="17" r="10" fill="#db6758" />
      <circle cx="17" cy="12" r="4" fill="#fff" opacity=".6" />
    </svg>
  );
}

const EASED = { easing: "ease-in-out" };
/** The papers, lifted a little off the board and let go. */
const LIFT: Keyframe[] = [
  { transform: "none", ...EASED },
  {
    transform: "translateY(-9px) rotate(-1.2deg) scale(1.025)",
    offset: 0.4,
    ...EASED,
  },
  { transform: "none" },
];

/** A cork board: a message from September, and what its link opens now. The newest bylaws land over the old ones, and lift a little whenever the link is pressed after that. */
export function CorkBoard() {
  const [landed, setLanded] = useState(false);
  const [opened, setOpened] = useState(false);
  const papers = useRef<HTMLDivElement>(null);
  const { ref, stop } = useFirstPress(
    { share: 0.5, wait: 700, goesIn: false },
    () => setLanded(true),
  );
  function open() {
    captureLandingCta("open-link", "scene");
    stop();
    setOpened(true);
    if (!landed) setLanded(true);
    else if (!prefersStill()) papers.current?.animate(LIFT, 500);
  }
  return (
    <Room className={styles.wall} labelledBy="link-title">
      <div className={styles.board}>
        <LinkPipe className={styles.columns}>
          <div className={styles.said}>
            <h2 id="link-title">Old links open the newest version</h2>
            <div className={styles.message} data-pipe="message">
              <i className={styles.pin} />
              <i className={styles.pin} />
              <Image
                src={oldLink}
                alt="Priya Raman, September 8 at 3:20 PM: here are the bylaws, with a link to the Bylaws document and an Open button."
                unoptimized
              />
              <button
                type="button"
                className={styles.link}
                style={placedOn(MESSAGE, LINK)}
                aria-label="Open the bylaws"
                data-pipe="link"
                onFocus={stop}
                onClick={open}
              />
              <span className="sr-only" role="status">
                {opened ? "Bylaws, as of November 15, 2026" : null}
              </span>
            </div>
            <Flyer className={styles.flyer} />
          </div>
          <div ref={ref} className={styles.pinned}>
            <div
              ref={papers}
              className={styles.papers}
              role="img"
              aria-label={
                landed
                  ? "The bylaws as of November 15, 2026, pinned over the ones as of September 1, 2026"
                  : "The bylaws as of September 1, 2026"
              }
              data-pipe="bylaws"
              data-landed={landed || undefined}
            >
              <Bylaws
                className={styles.old}
                asOf="September 1, 2026"
                data-pipe="old-bylaws"
              />
              <Bylaws
                className={styles.newest}
                asOf="November 15, 2026"
                changed
              />
              <Tack />
            </div>
          </div>
        </LinkPipe>
      </div>
    </Room>
  );
}
