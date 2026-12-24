"use client";

import { useEffect, useRef, useState } from "react";
import {
  COUNCIL_CHECK_IN_WORDS as WORDS,
  type CouncilScreen,
} from "@repo/hooks/council-check-in";
import {
  councilCheckInIsGone,
  useCouncilScreen,
} from "@repo/hooks/use-council-check-in";
import { cn } from "../../ui/cn";
import { IconButton } from "../../ui/icon-button";
import { ErrorCard, Skeleton } from "../../ui/states";
import { S } from "../../ui/symbol";
import { Window } from "../../ui/window";
import { MemberMark } from "../recruitment-tables";
import { QrSvg } from "./qr-svg";

/**
 * The page behind the link on a council's slide (#8909; boards ce-4, ce-9):
 * the code to scan, how many are here, and each chapter's mark lighting as it
 * sends enough. It opens signed out, on whatever laptop runs the slides.
 */
export function CodeScreen({ screenKey }: { screenKey: string }) {
  const read = useCouncilScreen(screenKey);
  useScreenAwake();
  return (
    <Window className="fr:flex-col">
      {read.data && read.state ? (
        <Stage screen={read.data} state={read.state} />
      ) : (
        <div className="fr:m-auto">
          {councilCheckInIsGone(read.error) ? (
            <h1 className="fr:m-0 fr:text-display">{WORDS.screenGone}</h1>
          ) : read.isError ? (
            <ErrorCard
              title={WORDS.screenFailed}
              error={read.error}
              retrying={read.isFetching}
              onRetry={() => void read.refetch()}
            />
          ) : (
            <Skeleton label={WORDS.screenLoading}>
              <span
                aria-hidden="true"
                className="fr:block fr:size-qr-code fr:rounded-group fr:bg-fill-active"
              />
            </Skeleton>
          )}
        </div>
      )}
    </Window>
  );
}

function Stage({
  screen,
  state,
}: {
  screen: CouncilScreen;
  state: "code" | "closed" | "offline";
}) {
  const code = state === "code" ? screen.code : null;
  return (
    <div className="fr:relative fr:flex fr:min-h-0 fr:flex-1 fr:flex-col fr:gap-6 fr:overflow-y-auto fr:p-6 fr:narrow:px-12 fr:narrow:py-8">
      <header className="fr:flex fr:items-center fr:gap-3">
        <MemberMark chapter={screen.council} />
        <p className="fr:m-0 fr:min-w-0 fr:flex-1 fr:truncate fr:text-title">
          {screen.council.name}
        </p>
        <FullScreenButton />
      </header>
      <main className="fr:flex fr:flex-1 fr:flex-col fr:items-center fr:gap-6 fr:rail:flex-row fr:rail:gap-12 fr:narrow:gap-16">
        <div className="fr:flex fr:min-w-0 fr:flex-col fr:gap-4 fr:self-stretch fr:rail:flex-1 fr:rail:self-center">
          <p className="fr:m-0 fr:text-display-small fr:text-balance fr:text-text-muted">
            {screen.name}
          </p>
          <h1 className="fr:m-0 fr:text-display-stage fr:text-balance">
            {state === "code"
              ? WORDS.scan
              : state === "closed"
                ? WORDS.closed
                : WORDS.offline}
          </h1>
          {screen.people > 0 ? (
            <p className="fr:m-0 fr:flex fr:items-baseline fr:gap-3 fr:narrow:mt-6">
              <span className="fr:text-display-stage fr:tabular-nums">
                {screen.people.toLocaleString()}
              </span>
              <span className="fr:text-display-small fr:text-text-muted">
                {WORDS.here}
              </span>
            </p>
          ) : null}
        </div>
        {code ? (
          <div className="fr:relative fr:aspect-square fr:min-h-qr-code fr:max-w-full fr:flex-1 fr:rail:h-full fr:rail:max-w-1/2 fr:rail:flex-none">
            <div className="fr:size-full fr:overflow-hidden fr:rounded-pane">
              <QrSvg value={code.url} label={WORDS.codeLabel} />
            </div>
            <TimeLeft
              key={code.url}
              left={code.rotates_in_ms}
              of={code.window_ms}
            />
          </div>
        ) : null}
      </main>
      {screen.chapters.length > 0 ? (
        <ul className="fr:m-0 fr:flex fr:list-none fr:flex-wrap fr:gap-2 fr:p-0 fr:pt-4">
          {screen.chapters.map((chapter) => (
            <li
              key={chapter.id}
              aria-label={chapter.name}
              data-lit={chapter.lit ? "" : undefined}
              className={cn(
                "fr:transition-opacity",
                !chapter.lit && "fr:opacity-disabled",
              )}
            >
              <MemberMark chapter={chapter} />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** How long this code has, running down until the next one takes its place. */
function TimeLeft({ left, of }: { left: number; of: number }) {
  const bar = useRef<HTMLSpanElement>(null);
  const [from] = useState({ left, of });
  useEffect(() => {
    const running = bar.current?.animate?.(
      [
        { transform: `scaleX(${from.left / from.of})` },
        { transform: "scaleX(0)" },
      ],
      { duration: from.left, fill: "forwards" },
    );
    return () => running?.cancel();
  }, [from]);
  return (
    <span
      aria-hidden="true"
      className="fr:absolute fr:inset-x-0 fr:top-full fr:mt-3 fr:block fr:h-1 fr:overflow-hidden fr:rounded-full fr:bg-fill-active"
    >
      <span
        ref={bar}
        className="fr:block fr:size-full fr:origin-left fr:rounded-full fr:bg-text"
      />
    </span>
  );
}

function FullScreenButton() {
  const [full, setFull] = useState(false);
  useEffect(() => {
    const read = () => setFull(document.fullscreenElement !== null);
    document.addEventListener("fullscreenchange", read);
    return () => document.removeEventListener("fullscreenchange", read);
  }, []);
  return (
    <IconButton
      label={full ? WORDS.leaveFullScreen : WORDS.fullScreen}
      track="council code: full screen"
      onClick={() => {
        // A browser that won't (an iPhone's) leaves the page as it is.
        const asked = full
          ? document.exitFullscreen?.()
          : document.documentElement.requestFullscreen?.();
        asked?.catch(() => undefined);
      }}
    >
      {full ? <S.collapsePane /> : <S.expandPane />}
    </IconButton>
  );
}

/** Keeps the laptop from dimming while people queue, where the browser can. */
function useScreenAwake() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let live = true;
    const hold = () => {
      if (document.visibilityState !== "visible") return;
      void navigator.wakeLock
        ?.request("screen")
        .then((held) => {
          if (live) lock = held;
          else void held.release();
        })
        // Refused on a low battery: the screen dims as it would have.
        .catch(() => undefined);
    };
    hold();
    // The browser lets go whenever the tab is hidden.
    document.addEventListener("visibilitychange", hold);
    return () => {
      live = false;
      document.removeEventListener("visibilitychange", hold);
      void lock?.release();
    };
  }, []);
}
