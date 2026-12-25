"use client";

import { Check } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { captureLandingCta } from "../../lib/posthog/client";
import { Person } from "../building/bust";
import { NARROW, useMeasured } from "../building/measured";
import { Room } from "../building/room";
import rooms from "../building/room.module.css";
import { COUNCIL_CLOTH } from "./chapters";
import { show, tick, TICKS, TO_START } from "./school";
import styles from "./school-room.module.css";
import { SchoolScreen, type Space } from "./school-screen";

function measure(screen: HTMLElement): Space {
  if (window.matchMedia(NARROW).matches) return "phone";
  const width = screen.clientWidth;
  if (width > 640) return "wide";
  return width < 504 ? "tight" : "snug";
}

/** The council's office: what it has ticked to share, and the school's window with exactly that in it. */
export function SchoolRoom() {
  const [shared, setShared] = useState(TO_START);
  const ticks = useRef<HTMLDivElement>(null);
  const screen = useRef<HTMLDivElement>(null);
  const space = useMeasured<HTMLDivElement, Space>(screen, measure, "wide");
  useEffect(() => {
    // The boxes work before this script does, so some may already have changed.
    const boxes = [...ticks.current!.querySelectorAll("input")];
    setShared((before) =>
      TICKS.flatMap((group) => group.pieces).reduce(
        (now, { piece }, i) =>
          boxes[i]!.checked === before.pieces.includes(piece)
            ? now
            : tick(now, piece, boxes[i]!.checked),
        before,
      ),
    );
  }, []);
  return (
    <Room className={styles.office} labelledBy="school-title">
      <div className={rooms.inside}>
        <h2 id="school-title">You pick what the school sees</h2>
        <div className={styles.desk}>
          <div className={styles.council}>
            <div
              ref={ticks}
              className={styles.ticks}
              role="group"
              aria-labelledby="school-title"
            >
              {TICKS.map(({ title, pieces }) => (
                <fieldset key={title}>
                  <legend>{title}</legend>
                  {pieces.map(({ piece, label, column }) => (
                    <label
                      key={piece}
                      className={column ? styles.under : undefined}
                    >
                      <input
                        type="checkbox"
                        checked={shared.pieces.includes(piece)}
                        onChange={(event) => {
                          captureLandingCta("pick-shared", "page");
                          setShared(tick(shared, piece, event.target.checked));
                        }}
                      />
                      <span className={styles.box}>
                        <Check size={15} strokeWidth={3} aria-hidden="true" />
                      </span>
                      {label}
                    </label>
                  ))}
                </fieldset>
              ))}
            </div>
            <Person className={styles.officer} who="JR" shirt={COUNCIL_CLOTH} />
          </div>
          <div className={styles.window}>
            <p className={styles.sign} aria-hidden="true">
              Student Life
            </p>
            <div className={styles.opening}>
              <div className={styles.monitor}>
                <div
                  className={styles.screen}
                  role="region"
                  aria-label="What the school sees"
                >
                  <div ref={screen}>
                    <SchoolScreen
                      shared={shared}
                      space={space}
                      onList={(list) => {
                        captureLandingCta("pick-list", "page");
                        setShared(show(shared, list));
                      }}
                    />
                  </div>
                </div>
              </div>
            </div>
            <div className={styles.counter} />
          </div>
        </div>
      </div>
    </Room>
  );
}
