"use client";

import type { CSSProperties, ReactNode } from "react";
import { houseInputFrom, type House as HouseRead } from "@repo/hooks";
import {
  founderClassName,
  foundingArrival,
  foundingChannelChips,
} from "@repo/hooks/founding";
import { FOUND_WORDS, JOIN_WORDS } from "@repo/validation";
import { Button } from "../../ui/button";
import { Chip } from "../../ui/chip";
import { Face } from "../../ui/face";
import { House } from "../house";
import { JoinFrame, JoinHeading } from "../join/join-frame";
import { FOUNDER_SEAT_HOUSE } from "./found-look";

type Mark = {
  name: string;
  branding: Record<string, unknown>;
  logoUrl: string | null;
};

/** What both screens after the opening share: the chapter and its house. */
type ChapterScreen = {
  chapterName: string;
  school: string;
  mark: Mark;
  accent: CSSProperties | undefined;
  /** The new chapter's house, once its read answers. */
  house: HouseRead | undefined;
};

/**
 * The house as one of these screens draws it: the read's house, or, for
 * the moment before it answers, the founder's seat in the standing house.
 */
export function FoundHouse({
  house,
  seenAt,
  state,
  mark,
  width,
}: {
  house: HouseRead | undefined;
  seenAt?: string | null;
  state: "building" | "lit" | "newFaces";
  mark: Mark;
  width: number;
}) {
  return (
    <House
      input={house ? houseInputFrom(house, { seenAt }) : FOUNDER_SEAT_HOUSE}
      state={house ? state : "lit"}
      chapter={mark}
      width={width}
    />
  );
}

/**
 * The chapter is open (`mf2`): the house builds and the founder's room
 * lights first, the chapter's seeded channels as chips, and Bring them in
 * or Later.
 */
export function OpenScreen({
  chapterName,
  school,
  mark,
  accent,
  house,
  channelNames,
  onBringThemIn,
  onLater,
}: ChapterScreen & {
  channelNames: readonly string[];
  onBringThemIn: () => void;
  onLater: () => void;
}) {
  const chips = foundingChannelChips(channelNames);
  return (
    <JoinFrame
      label={FOUND_WORDS.openTitle(chapterName)}
      accent={accent}
      heading={
        <JoinHeading
          eyebrow={JOIN_WORDS.eyebrow(chapterName, school)}
          title={FOUND_WORDS.openTitle(chapterName)}
          line={house ? FOUND_WORDS.openLine(founderClassName(house)) : null}
        />
      }
      house={(width) => (
        <FoundHouse house={house} state="building" mark={mark} width={width} />
      )}
      panel={
        <>
          {chips.chips.length > 0 ? (
            <ul className="fr:m-0 fr:flex fr:list-none fr:flex-wrap fr:justify-center fr:gap-2 fr:pointer-coarse:gap-y-4.5 fr:p-0">
              {chips.chips.map((name) => (
                <li key={name}>
                  <Chip>{`# ${name}`}</Chip>
                </li>
              ))}
              {chips.more > 0 ? (
                <li>
                  <Chip>{FOUND_WORDS.moreChannels(chips.more)}</Chip>
                </li>
              ) : null}
            </ul>
          ) : null}
          <Button variant="main" className="fr:w-full" onClick={onBringThemIn}>
            {FOUND_WORDS.bringThemIn}
          </Button>
          <Button
            variant="quiet"
            className="fr:w-full fr:border-transparent fr:bg-transparent"
            onClick={onLater}
          >
            {FOUND_WORDS.later}
          </Button>
        </>
      }
    />
  );
}

/**
 * They are moving in (`mf4`): the house live, each brother who arrived
 * since the chapter opened ringed, how many are home, and one line naming
 * who moved in last. Open <chapter> goes into the app; Share again reopens
 * the sheet.
 */
export function MovingScreen({
  chapterName,
  school,
  mark,
  accent,
  house,
  openedAt,
  onOpenChapter,
  onShareAgain,
}: ChapterScreen & {
  /** When the chapter opened: who arrived after it is new. */
  openedAt: string | null;
  onOpenChapter: () => void;
  onShareAgain: () => void;
}) {
  const arrival = house ? foundingArrival(house, openedAt) : null;
  const newest = arrival?.newest ?? null;
  const newestFace = newest
    ? (house?.members.find((member) => member.id === newest.memberId)
        ?.avatar_url ?? null)
    : null;
  const line =
    arrival && arrival.newest
      ? FOUND_WORDS.movingLine(arrival.home)
      : FOUND_WORDS.waitingLine;
  let card: ReactNode = null;
  if (newest) {
    card = (
      <div className="fr:flex fr:items-center fr:gap-3 fr:rounded-group fr:border fr:border-line fr:bg-raised fr:p-3">
        <Face name={newest.name} src={newestFace} />
        <div className="fr:flex fr:min-w-0 fr:flex-1 fr:flex-col">
          <span className="fr:truncate fr:text-label fr:font-semibold fr:text-text">
            {FOUND_WORDS.movedIn(newest.name)}
          </span>
          <span className="fr:truncate fr:text-meta fr:text-text-muted">
            {FOUND_WORDS.movedInClass(newest.className)}
          </span>
        </div>
      </div>
    );
  }
  return (
    <JoinFrame
      label={FOUND_WORDS.movingTitle}
      accent={accent}
      heading={
        <JoinHeading
          eyebrow={JOIN_WORDS.eyebrow(chapterName, school)}
          title={FOUND_WORDS.movingTitle}
          line={line}
        />
      }
      house={(width) => (
        <FoundHouse
          house={house}
          seenAt={openedAt}
          state={arrival && arrival.arrivedIds.length > 0 ? "newFaces" : "lit"}
          mark={mark}
          width={width}
        />
      )}
      panel={
        <>
          {/* Each arrival is said once, as its room lights. */}
          <div aria-live="polite">{card}</div>
          <Button
            track="house-steps: open chapter"
            variant="main"
            className="fr:w-full"
            onClick={onOpenChapter}
          >
            {FOUND_WORDS.openChapter(chapterName)}
          </Button>
          <Button
            variant="quiet"
            className="fr:w-full fr:border-transparent fr:bg-transparent"
            onClick={onShareAgain}
          >
            {FOUND_WORDS.shareAgain}
          </Button>
        </>
      }
    />
  );
}
