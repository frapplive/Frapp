"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import QRCode from "qrcode";
import { statusOf } from "@repo/api-sdk";
import {
  useActiveChapterId,
  useBidNight,
  useChapterAccent,
  useCurrentChapter,
  useMyPermissions,
  type BidNight,
} from "@repo/hooks";
import { recruitmentAccess } from "@repo/hooks/recruitment-settings";
import { chapterAccentVars } from "@repo/chapter-theme/accent-vars";
import { BID_WORDS } from "@repo/validation";
import { layoutHouse } from "@repo/hooks/house-layout";
import { house, timing } from "@repo/theme/tokens";
import { House } from "../onboarding/house";
import { bidNightInput, isBidOut } from "../onboarding/bid/bid-house";
import { ChapterMark } from "../shell/chapter-mark";
import { ErrorCard } from "../ui/states";
import { Window } from "../ui/window";

/**
 * Bid night's words beyond `BID_WORDS`.
 *
 * TODO(#6561): move to BID_WORDS.
 */
export const BID_NIGHT_WORDS = {
  /** "Northfield · Bid night". */
  eyebrow: (chapter: string) => `${chapter} · ${BID_WORDS.bidNight}`,
  /** The chair turned the screen off (the API's 403). */
  offTitle: "Bid night is off",
  offLine: "The recruitment chair turned it off in Recruitment settings.",
  /** No `rush:manage`: the screen is the chair's to put up. */
  notYoursTitle: "Bid night is for whoever runs recruitment",
  notYoursLine: "Ask your recruitment chair to put it on the screen.",
  /** No class picked for bids yet. */
  unnamed: "New members",
  /** The address under the code, as the room reads it. */
  addressOf: (url: string) =>
    url.replace(/^https?:\/\//, "").replace(/\/$/, ""),
} as const;

/**
 * Bid night (Cutover 4.3, #6561; `N-BidStates`, "Bid night, on the
 * projector"): the 16:9 page a recruitment chair (`rush:manage`) puts on
 * the TV. The chapter's mark and "Northfield · Bid night", the class's name
 * big, how many have said yes, and the house whose newest floor fills as
 * each yes comes in, the newest light flickering on with a ring (still,
 * under Reduce Motion). A code opens `frapp.live/bid` on any phone: the
 * link with no token, which shows a signed-in prospect their own bids.
 *
 * Counts only, never names: the board draws names under the class's rooms,
 * and #6561's acceptance criterion overrules it, because the whole room
 * reads the screen. The house draws no faces either.
 *
 * Re-read every few seconds while shown (`useBidNight`). When the chair has
 * turned it off in Recruitment settings the API refuses (403), and the
 * page says so.
 */
export function BidNightPage() {
  const permissions = useMyPermissions();
  const access = recruitmentAccess(
    permissions.data?.permissions as string[] | undefined,
  );
  const chapterId = useActiveChapterId();
  const chapter = useCurrentChapter();
  const roles = useChapterAccent();
  const night = useBidNight(access.manage);
  const accent = roles
    ? (chapterAccentVars(roles) as CSSProperties)
    : undefined;
  const name = chapter.data?.name ?? null;

  let body: React.ReactNode;
  if (!access.manage) {
    body = permissions.isPending ? null : (
      <Notice
        title={BID_NIGHT_WORDS.notYoursTitle}
        line={BID_NIGHT_WORDS.notYoursLine}
      />
    );
  } else if (!chapterId || night.isPending) {
    body = null;
  } else if (night.isError) {
    body =
      statusOf(night.error) === 403 ? (
        <Notice
          title={BID_NIGHT_WORDS.offTitle}
          line={BID_NIGHT_WORDS.offLine}
        />
      ) : (
        <div className="fr:m-auto fr:w-dialog fr:max-w-full">
          <ErrorCard
            error={night.error}
            retrying={night.isFetching}
            onRetry={() => void night.refetch()}
          />
        </div>
      );
  } else if (night.data) {
    body = (
      <Screen
        night={night.data}
        chapterName={name}
        branding={
          (chapter.data as { branding?: Record<string, unknown> | null })
            ?.branding ?? null
        }
        logoUrl={
          (chapter.data as { logo_url?: string | null })?.logo_url ?? null
        }
      />
    );
  }

  return (
    <Window accent={accent}>
      <main
        aria-label={BID_WORDS.bidNight}
        className="fr:relative fr:flex fr:min-h-0 fr:flex-1 fr:items-center fr:justify-center"
      >
        {body}
      </main>
    </Window>
  );
}

function Notice({ title, line }: { title: string; line: string }) {
  return (
    <div
      role="status"
      className="fr:flex fr:max-w-dialog fr:flex-col fr:gap-2 fr:text-center"
    >
      <h1 className="fr:m-0 fr:text-heading fr:text-text">{title}</h1>
      <p className="fr:m-0 fr:text-body fr:text-text-muted">{line}</p>
    </div>
  );
}

/** A box's size, followed as the window changes. */
function useSizeOf<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () =>
      setSize({ width: element.clientWidth, height: element.clientHeight });
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, size] as const;
}

/**
 * Whether a yes just came in: the count went up since the last read. True
 * for a beat (`timing.arrivedBeat`), while the newest light comes on.
 */
function useNewYes(yes: number): boolean {
  const last = useRef<number | null>(null);
  const [fresh, setFresh] = useState(false);
  useEffect(() => {
    const before = last.current;
    last.current = yes;
    if (before === null || yes <= before) return;
    setFresh(true);
    const timer = window.setTimeout(() => setFresh(false), timing.arrivedBeat);
    return () => window.clearTimeout(timer);
  }, [yes]);
  return fresh;
}

function Screen({
  night,
  chapterName,
  branding,
  logoUrl,
}: {
  night: BidNight;
  chapterName: string | null;
  branding: Record<string, unknown> | null;
  logoUrl: string | null;
}) {
  const [box, room] = useSizeOf<HTMLDivElement>();
  const [wordsBox, words] = useSizeOf<HTMLDivElement>();
  const fresh = useNewYes(night.yes);
  const size = night.yes + night.out;
  const className = night.class?.name ?? null;
  const input = bidNightInput(night, fresh);
  // The house as big as its half of the screen holds it, and the words
  // beside it drawn at the house's own scale, so the room reads both from
  // the back: the board is drawn at 1000 wide and scaled as one piece.
  const natural = layoutHouse(input, house);
  const half = room.width / 2;
  const houseWidth = Math.max(
    0,
    Math.min(half, (room.height * natural.width) / natural.height),
  );
  // The words keep their own size and grow by the house's scale, as far as
  // their half of the screen holds them.
  const fit =
    words.width > 0 && words.height > 0
      ? Math.min(
          houseWidth > 0 ? houseWidth / natural.width : 1,
          half / words.width,
          room.height / words.height,
        )
      : 1;
  const scale = Math.max(1, fit);
  return (
    <div
      ref={box}
      data-bid-night=""
      className="fr:grid fr:h-full fr:w-full fr:grid-cols-2 fr:items-center fr:p-pane-pad"
    >
      <div className="fr:flex fr:min-w-0 fr:justify-center">
        {houseWidth > 0 ? (
          <House
            input={input}
            waiting={isBidOut}
            state={fresh ? "newFaces" : "lit"}
            flicker
            faceless
            chapter={{ name: chapterName, branding, logoUrl }}
            width={houseWidth}
          />
        ) : null}
      </div>
      <div className="fr:min-w-0">
        <div
          ref={wordsBox}
          className="fr:flex fr:w-max fr:max-w-full fr:origin-left fr:flex-col fr:gap-8"
          style={{ scale }}
        >
          <div className="fr:flex fr:items-center fr:gap-3">
            <ChapterMark
              name={chapterName}
              branding={branding}
              logoUrl={logoUrl}
            />
            <p className="fr:m-0 fr:truncate fr:text-body-large fr:font-semibold fr:text-text-muted">
              {BID_NIGHT_WORDS.eyebrow(chapterName ?? "")}
            </p>
          </div>
          <div className="fr:flex fr:flex-col fr:gap-2">
            <h1 className="fr:m-0 fr:text-display-large fr:font-bold fr:break-words fr:text-text">
              {className ?? BID_NIGHT_WORDS.unnamed}
            </h1>
            <p
              role="status"
              aria-live="polite"
              data-bid-night-count=""
              className="fr:m-0 fr:text-heading fr:text-text-muted"
            >
              {BID_WORDS.classYes(night.yes, size, null)}
            </p>
          </div>
          <BidCode url={night.bid_url} />
        </div>
      </div>
    </div>
  );
}

/** The code the room scans, and where it goes. */
function BidCode({ url }: { url: string }) {
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    QRCode.toDataURL(url, { width: 512, margin: 1, errorCorrectionLevel: "M" })
      .then((data) => {
        if (live) setQr(data);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [url]);
  return (
    <div className="fr:flex fr:items-center fr:gap-5">
      {qr ? (
        // eslint-disable-next-line @next/next/no-img-element -- a QR code drawn here, as a data address
        <img
          src={qr}
          alt=""
          className="fr:block fr:size-qr-code fr:shrink-0 fr:rounded-tile"
        />
      ) : (
        <span className="fr:block fr:size-qr-code fr:shrink-0" />
      )}
      <div className="fr:flex fr:min-w-0 fr:flex-col fr:gap-1">
        <p className="fr:m-0 fr:text-heading fr:text-text">
          {BID_WORDS.openBid}
        </p>
        <p className="fr:m-0 fr:truncate fr:text-body-large fr:text-text-muted">
          {BID_NIGHT_WORDS.addressOf(url)}
        </p>
      </div>
    </div>
  );
}
