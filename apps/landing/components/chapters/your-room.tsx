"use client";

import {
  FRAPP_HOUSE,
  WALL_LETTERS,
  type HousePerson,
  type HouseThing,
  type HouseView,
} from "@repo/house-scene/view";
import { useCallback, useMemo, useRef, useState } from "react";
import { PRICE_HEADING, ROUTES } from "../../lib/site";
import { isNarrow } from "../building/measured";
import { useSeen, useSequence } from "../building/motion";
import { Room } from "../building/room";
import words from "../building/words.module.css";
import { SetupForm, UNNAMED_CHAPTER } from "../site/setup-form";
import { ShareButton } from "../site/share-button";
import { LiveHouse } from "./live-house";
import type { Placing } from "./run-house";
import { useCardUnderWall } from "./under-the-wall";
import styles from "./your-room.module.css";

const THINGS: readonly HouseThing[] = [
  "rug",
  "chairs",
  "mantel",
  "lamp",
  "letter",
];
const PEOPLE: readonly HousePerson[] = [
  "OB",
  "EM",
  "LA",
  "GM",
  "TV",
  "DO",
  "MK",
  "JP",
  "PR",
  "SW",
].map((initials) => ({ id: initials, initials, photo: null }));

/** How much of what the room will have is in it: how far up its lights are, and how many things and people. */
type Filled = { light: number; things: number; people: number };

/** As much of a name as the wall has room for, up to the end of a word. */
function onTheWall(name: string): string {
  const all = name.trim().replace(/\s+/g, " ");
  if (all.length <= WALL_LETTERS) return all;
  const end = all.lastIndexOf(" ", WALL_LETTERS);
  return end < 0 ? all : all.slice(0, end);
}

/** The room a new chapter gets, with its name on the wall as it is typed. */
export function YourRoom({ startUrl }: { startUrl: string }) {
  const [name, setName] = useState("");
  const [filled, setFilled] = useState<Filled>({
    light: 0.3,
    things: 0,
    people: 0,
  });
  const [up, setUp] = useState(false);
  const [wall, seen] = useSeen<HTMLDivElement>();
  const card = useRef<HTMLDivElement>(null);
  const lift = useCardUnderWall(card, wall);

  const come = (more: Partial<Filled>) =>
    setFilled((was) => ({ ...was, ...more }));
  useSequence(seen && up, [
    [500, () => come({ light: 0.7 })],
    ...THINGS.map((_, i): [number, () => void] => [
      800 + i * 260,
      () => come({ things: i + 1 }),
    ]),
    [1500, () => come({ light: 1 })],
    ...PEOPLE.map((_, i): [number, () => void] => [
      2300 + i * 330,
      () => come({ people: i + 1 }),
    ]),
  ]);

  const view = useMemo<HouseView>(
    () => ({
      ...FRAPP_HOUSE,
      place: "room",
      name: onTheWall(name) || UNNAMED_CHAPTER,
      frames: true,
      light: filled.light,
      things: THINGS.slice(0, filled.things),
      people: PEOPLE.slice(0, filled.people),
    }),
    [name, filled],
  );
  const placed = useCallback<Placing>(
    (canvas) => {
      const { offsetTop: top, offsetHeight: height } = wall.current!;
      const [over, under] = isNarrow() ? [30, 8] : [34, 14];
      return {
        frame: {
          top: top + over,
          bottom: canvas.clientHeight - top - height + under,
        },
        setting: { far: true },
      };
    },
    [wall],
  );

  return (
    <Room className={styles.room} labelledBy="your-room-title">
      <LiveHouse view={view} placed={placed} onUp={setUp} />
      <div className={styles.words}>
        <h2 id="your-room-title">Your chapter goes here</h2>
        <p className={words.say}>{PRICE_HEADING}.</p>
      </div>
      <div ref={wall} className={styles.wall} />
      <div
        ref={card}
        className={styles.card}
        style={{ translate: `0 ${-lift}px` }}
      >
        <SetupForm
          className={styles.setup}
          startUrl={startUrl}
          name={name}
          onName={setName}
          endsPage={false}
        />
        <div className={styles.share} data-away={lift > 0 || undefined}>
          <ShareButton surface="cta-band" path={ROUTES.chapters} />
        </div>
      </div>
    </Room>
  );
}
