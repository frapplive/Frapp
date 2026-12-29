"use client";

import {
  Children,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent as PointerPress,
  type ReactNode,
} from "react";
import { size, space, timing } from "@repo/theme/tokens";
import { START_WORDS } from "@repo/validation";
import type { HouseFrame, HouseView } from "@repo/house-scene/view";
import { useHouse, useHouseStage, useWordsBefore } from "../house/house";
import { cn } from "../ui/cn";
import { useHoldContent } from "@repo/ui/web/hold-content";
import { IconButton } from "@repo/ui/web/icon-button";
import { MoreMenu, type MenuEntry } from "@repo/ui/web/menu";
import { OnHouseProvider } from "@repo/ui/web/stands-on";
import { Window } from "../ui/window";
import { useAway } from "./away";
import { type BrowserBack, useBrowserBack } from "./browser-back";
import { FrappLockup } from "@repo/ui/web/frapp-lockup";
import { Shade } from "./shade";
import { useSeen, type Seen } from "./use-seen";
import { useWalkIn } from "./walk-in";

/** The words' column on a computer: in from the window's edge, and as wide. */
const COLUMN = { from: space[14], width: size.startColumn } as const;
/** Between the column and the house, and round the house beside it. */
const HOUSE_ROOM = { beside: space[8], round: space[10] } as const;
/** Round it where a phone's keyboard has left little of the window. */
const ROUND_SHORT = space[3];
/** How far into the window the buttons in its top corners come, and into the house's room on a computer. */
const CORNER = space[3] + size.touch;
const CORNER_BESIDE = space[14] + size.touch - HOUSE_ROOM.round;
/** The bar's share of the top, which results stop under. */
const BAR = space[2] + size.touch + space[1];
/** The same on a computer, where the bar stands lower. */
const BAR_BESIDE = space[6] + size.touch + space[2];
/** Shorter than this and there is only room for what is being typed. */
const SHORT = 480;

type Around = {
  /** The words are beside the house, on a computer; else under it. */
  beside: boolean;
  narrow: boolean;
  /** Beside the house in a low window, as on a phone turned sideways. */
  short: boolean;
  /** A phone's keyboard is up, and only what is needed to type is with it. */
  typing: boolean;
};

const AroundContext = createContext<Around>({
  beside: false,
  narrow: false,
  short: false,
  typing: false,
});

/** How this step is laid out, for the words in it. */
export const useAround = (): Around => useContext(AroundContext);

/**
 * One step of the pages before the app, over the house (`useHouse`), the web's
 * twin of the phone's `frapp/start/stage.tsx`. On a computer what it says and
 * asks is a column on the left, with the house beside it; in a phone's browser
 * it is a panel at the foot, with the house in the space above.
 *
 * **The keyboard.** A phone's browser covers the page with it, so the panel
 * stands on whatever can be seen (`useSeen`), and what isn't needed to type
 * (`Aside`) steps away. The house comes after the words, so they bring the dark
 * they are read on with them (`Shade`).
 *
 * **Walking.** The words wait while you walk into a room, and a press gets you
 * there now. Between the street and the door they are up at once.
 *
 * **Back.** The browser's own Back is the arrow's (`useBrowserBack`), unless
 * the step says otherwise: some draw no arrow, and Back is still pressed.
 */
export function Stage({
  step,
  label,
  view,
  brand = false,
  back = null,
  browserBack = back,
  menu,
  above,
  layers,
  children,
}: {
  /** Names this step among the others on its page. */
  step: string;
  /** What this step is, for a screen reader: its title, where it has one. */
  label: string;
  /** What the house shows. Null leaves it as it is, or away if it isn't up. */
  view: HouseView | null;
  /** Frapp's mark and name, outside the house. `stays`: also once the words are put away. */
  brand?: boolean | "stays";
  back?: (() => void) | null;
  /** Where the browser's own Back leads, where that isn't the arrow's. */
  browserBack?: BrowserBack;
  /** The account's menu, in the corner. */
  menu?: readonly MenuEntry[];
  /** Over the words: what is waiting for this account already. */
  above?: ReactNode;
  /** What opens over the page (a dialog), in the window's own layers. */
  layers?: ReactNode;
  children: ReactNode;
}) {
  const seen = useSeen();
  const { beside, narrow } = seen;
  const away = useAway();
  const { panel, height, grew, free } = useFree(
    seen,
    // Its flag would fly behind Frapp's name.
    brand && view?.letters ? BAR : 0,
    !!menu,
  );
  const inside = view?.place === "room";
  const outside = useWalkIn(inside, useHouseStage());
  const { arrived, hurry } = useHouse(
    view && {
      ...view,
      place: away === "through" ? "through" : outside ? "street" : view.place,
      // Only what is being typed is looked at up close, and only where the
      // keyboard has left little else.
      look: seen.keyboard ? view.look : null,
    },
    free,
  );
  const shown = away === "no" && !outside && (!inside || arrived);
  const nameShown = shown || (brand === "stays" && away !== "no" && !outside);
  // Its content is its words: a house with none yet is still loading.
  useHoldContent(!shown || Children.toArray(children).length === 0);
  const fadeClass = useWordsBefore(shown) ? FADE_CLASS : FIRST_FADE_CLASS;
  const main = useStepFocus(step, shown);
  useBrowserBack(browserBack);

  // The second half of a double press was meant for the step before this one.
  const takesPressesAt = useRef(0);
  useLayoutEffect(() => {
    takesPressesAt.current = Date.now() + timing.stepTakesTaps;
  }, [step, shown]);
  const secondHalf = (event: MouseEvent) => {
    const { pointerType } = event.nativeEvent as PointerEvent;
    if (pointerType !== "touch" && event.detail < 2) return;
    if (Date.now() >= takesPressesAt.current) return;
    event.preventDefault();
    event.stopPropagation();
  };

  const short = beside && seen.height < SHORT;
  const typing = seen.keyboard && (!beside || short);
  const tight = typing && narrow;
  const around = useMemo(
    () => ({ beside, narrow, short, typing }),
    [beside, narrow, short, typing],
  );

  return (
    <OnHouseProvider value>
      <Window onHouse>
        <main
          ref={main}
          aria-label={label}
          tabIndex={-1}
          className="fr:absolute fr:inset-x-0 fr:outline-none"
          style={{ top: seen.top, height: seen.height }}
          onPointerDown={(event: PointerPress) => {
            if (!shown && event.isPrimary) hurry();
          }}
          onClickCapture={secondHalf}
        >
          {beside || height === null ? null : (
            <div
              className={cn(
                fadeClass,
                shown ? "fr:opacity-shown" : "fr:opacity-hidden",
              )}
            >
              <Shade key={`${seen.height} ${grew}`} tall={height} />
            </div>
          )}
          <div className="fr:relative fr:size-full fr:overflow-y-auto">
            {brand && !beside ? (
              // It scrolls with words taller than the window, never over them.
              <div
                className={cn(
                  "fr:pointer-events-none fr:absolute fr:inset-x-0 fr:top-4 fr:flex fr:justify-center",
                  fadeClass,
                  nameShown ? "fr:opacity-shown" : "fr:opacity-hidden",
                )}
              >
                <FrappLockup />
              </div>
            ) : null}
            <div
              className={cn(
                "fr:flex fr:min-h-full fr:flex-col fr:pt-14",
                beside
                  ? "fr:justify-center fr:pb-14 fr:pl-14"
                  : "fr:justify-end",
              )}
              // The words end where the bar does, however tall they are.
              style={
                beside && !short ? { paddingBlock: BAR_BESIDE } : undefined
              }
            >
              <div
                ref={panel}
                data-toast-clears={beside ? undefined : ""}
                className={cn(
                  "fr:relative fr:flex fr:flex-col",
                  beside
                    ? "fr:w-start-column fr:gap-7"
                    : "fr:mx-auto fr:w-full fr:max-w-start-words fr:px-4 fr:pb-4",
                  !beside && !tight && "fr:pt-2",
                )}
              >
                {brand && beside ? (
                  <div
                    className={cn(
                      fadeClass,
                      nameShown ? "fr:opacity-shown" : "fr:opacity-hidden",
                    )}
                  >
                    <FrappLockup size="large" />
                  </div>
                ) : null}
                <div
                  // Out of sight, and out of the keyboard's and a reader's way.
                  inert={!shown}
                  className={cn(
                    "fr:flex fr:flex-col",
                    beside ? "fr:gap-4" : "fr:gap-3.5",
                    fadeClass,
                    shown ? SHOWN_CLASS : HIDDEN_CLASS,
                  )}
                >
                  <AroundContext value={around}>
                    {beside || !above ? (
                      above
                    ) : (
                      <div
                        className="fr:absolute fr:inset-x-4 fr:bottom-full fr:flex fr:flex-col fr:justify-end"
                        style={{
                          maxHeight: seen.height - (height ?? 0) - BAR,
                        }}
                      >
                        {above}
                      </div>
                    )}
                    {children}
                  </AroundContext>
                </div>
              </div>
            </div>
          </div>
          <div
            inert={!shown}
            className={cn(
              "fr:pointer-events-none fr:absolute fr:inset-x-0 fr:top-0 fr:flex fr:items-center",
              beside ? "fr:px-14" : "fr:px-3",
              beside && !short ? "fr:pt-6" : "fr:pt-2",
              fadeClass,
              shown ? "fr:opacity-shown" : "fr:opacity-hidden",
            )}
          >
            {back ? (
              <span className={shown ? "fr:pointer-events-auto" : undefined}>
                <IconButton
                  symbol="back"
                  label={START_WORDS.back}
                  onClick={back}
                />
              </span>
            ) : null}
            {menu ? (
              <span
                className={cn("fr:ml-auto", shown && "fr:pointer-events-auto")}
              >
                <MoreMenu label={START_WORDS.menu} entries={menu} />
              </span>
            ) : null}
          </div>
        </main>
        {layers}
      </Window>
    </OnHouseProvider>
  );
}

const FADE_CLASS =
  "fr:transition-opacity fr:duration-standard fr:motion-reduce:transition-none";
const FIRST_FADE_CLASS = `${FADE_CLASS} fr:starting:opacity-hidden`;
const SHOWN_CLASS = "fr:opacity-shown";
const HIDDEN_CLASS = "fr:pointer-events-none fr:opacity-hidden";

/**
 * What the words leave free for the house, once they have been measured, under
 * Frapp's name where that is over a chapter's own house (`named`).
 */
function useFree(
  { beside, keyboard, top, under }: Seen,
  named: number,
  menu: boolean,
) {
  const [{ height, grew }, setPanel] = useState<{
    height: number | null;
    /** How many times a step has been taller than the one before it. */
    grew: number;
  }>({ height: null, grew: 0 });
  const panel = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    const watch = new ResizeObserver(() =>
      setPanel((last) => {
        const next = node.offsetHeight;
        if (next === last.height) return last;
        const taller = last.height !== null && next > last.height;
        return { height: next, grew: last.grew + (taller ? 1 : 0) };
      }),
    );
    watch.observe(node);
    return () => watch.disconnect();
  }, []);
  const round = keyboard ? ROUND_SHORT : HOUSE_ROOM.round;
  const free: HouseFrame | null = beside
    ? {
        top: top + round,
        right: HOUSE_ROOM.round,
        bottom: under + round,
        left: COLUMN.from + COLUMN.width + HOUSE_ROOM.beside,
        corners: CORNER_BESIDE,
        menu,
      }
    : height === null
      ? null
      : {
          top: top + named,
          right: 0,
          bottom: under + height,
          left: 0,
          corners: CORNER,
          menu,
        };
  return { panel, height, grew, free };
}

/**
 * Each step is told to a screen reader as it comes up, and the keyboard starts
 * at its first control, unless the step puts you in a field of its own. One
 * that came up out of sight couldn't take you (`inert`), so it does here.
 */
function useStepFocus(step: string, shown: boolean) {
  const main = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!shown || !main.current) return;
    const { activeElement } = document;
    if (
      activeElement !== main.current &&
      main.current.contains(activeElement) &&
      // The last step's field, about to go (`FieldRelay`).
      !activeElement?.closest("[aria-hidden]")
    )
      return;
    const field = main.current.querySelector<HTMLElement>(
      "[data-autofocus]:not([aria-hidden] *)",
    );
    (field ?? main.current).focus({ preventScroll: true });
  }, [step, shown]);
  return main;
}

/**
 * Part of a step that isn't needed to type: a title over a field that says the
 * same, a way out. It gives its room to a phone's keyboard.
 */
export function Aside({ children }: { children: ReactNode }) {
  const { typing } = useAround();
  return <div className={typing ? "fr:hidden" : "fr:contents"}>{children}</div>;
}

/**
 * Fields that follow each other with a phone's keyboard up: the last one
 * stays, out of sight, until the next has taken the keyboard from it, so the
 * keyboard never goes down between two steps. The next one takes it with
 * `autoFocus`.
 */
export function FieldRelay({
  at,
  children,
}: {
  at: string;
  children: (at: string) => ReactNode;
}) {
  const [{ now, last }, setRunning] = useState({
    now: at,
    last: null as string | null,
  });
  if (at !== now) setRunning({ now: at, last: now });
  useEffect(() => {
    if (last === null) return;
    const timer = setTimeout(
      () => setRunning((running) => ({ ...running, last: null })),
      timing.fieldRelay,
    );
    return () => clearTimeout(timer);
  }, [last]);
  return [last, at]
    .filter((step) => step !== null)
    .map((step) => (
      <div
        key={step}
        aria-hidden={step === at ? undefined : true}
        className={
          step === at
            ? "fr:contents"
            : "fr:pointer-events-none fr:absolute fr:inset-x-0 fr:top-0 fr:h-0 fr:overflow-hidden fr:opacity-hidden"
        }
      >
        {children(step)}
      </div>
    ));
}

/**
 * A field with what it found: over it where the words are at the foot, and
 * under it where they are beside the house. The results lie over whatever is
 * there, so the field never moves while it is typed in, and they scroll when
 * there are more than there is room for. On a phone turned sideways its
 * keyboard leaves no room under the field, so they lie over the house.
 */
export function WithResults({
  results,
  children,
}: {
  results: ReactNode;
  children: ReactNode;
}) {
  const { beside, typing } = useAround();
  const overHouse = beside && typing;
  const seen = useSeen();
  const field = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(0);
  // With every answer: what steps away for it changes where the field stands.
  useLayoutEffect(() => {
    const at = field.current?.getBoundingClientRect();
    if (!at) return;
    setRoom(
      Math.floor(
        beside
          ? seen.top + seen.height - at.bottom - space[8]
          : at.top - seen.top - BAR - space[2],
      ),
    );
  }, [beside, seen.top, seen.height, results]);
  return (
    <div ref={field} className="fr:relative">
      {children}
      {results ? (
        <div
          className={cn(
            "fr:z-float fr:flex fr:flex-col",
            overHouse
              ? "fr:fixed fr:max-w-start-column"
              : beside
                ? "fr:absolute fr:inset-x-0 fr:top-full fr:pt-2"
                : "fr:absolute fr:inset-x-0 fr:bottom-full fr:justify-end fr:pb-3",
          )}
          style={
            overHouse
              ? {
                  top: seen.top + space[2],
                  left: COLUMN.from + COLUMN.width + space[4],
                  right: COLUMN.from,
                  maxHeight: seen.height - space[4],
                }
              : { maxHeight: room }
          }
        >
          {results}
        </div>
      ) : null}
    </div>
  );
}
