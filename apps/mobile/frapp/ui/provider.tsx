import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { AccessibilityInfo } from "react-native";
import { type ChapterAccentRoles, useChapterAccent } from "@repo/hooks";
import { useReduceMotion } from "@/lib/use-reduce-motion";
import { FacePaint } from "../face-paint";
import { accent as houseAccent } from "@repo/theme/phone";
import { LayerHost } from "./layer";
import { oneAtATime, OnePressContext } from "./one-press";

/**
 * What the new Frapp's components read at runtime, beside the fixed tokens
 * in `@repo/theme/phone` (#6446).
 *
 * - `accent`: the chapter's colour by role. The active chapter's stored
 *   palette, or the tokens' default (the house gold run through the same
 *   engine) while none is loaded or stored. A component reads a role from
 *   here, never from the token module, or it would draw gold in a chapter
 *   that picked its own colour.
 * - `reduceTransparency`, `reduceMotion`: what the member asked their phone
 *   for. Glass goes solid under the first; movement becomes a fade or a cut
 *   under the second.
 * - `screenReader`: VoiceOver or TalkBack is on. Something that would leave
 *   by itself while offering an action (a toast's Undo) waits instead.
 */
export type Ui = {
  accent: ChapterAccentRoles;
  reduceTransparency: boolean;
  reduceMotion: boolean;
  screenReader: boolean;
};

const UiContext = createContext<Ui>({
  accent: houseAccent,
  reduceTransparency: false,
  reduceMotion: false,
  screenReader: false,
});

/** The two settings the provider follows itself, each with the event that reports its changes. */
const SETTINGS = {
  reduceTransparency: {
    changed: "reduceTransparencyChanged",
    read: () => AccessibilityInfo.isReduceTransparencyEnabled?.(),
  },
  screenReader: {
    changed: "screenReaderChanged",
    read: () => AccessibilityInfo.isScreenReaderEnabled?.(),
  },
} as const;

/**
 * Reduce Transparency, or whether a screen reader is on, as it is now: read
 * when the provider mounts, then followed live. A change heard before the
 * first read answers is newer than that read, as in `useReduceMotion`.
 */
function useAccessibilitySetting(setting: keyof typeof SETTINGS): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const { changed, read } = SETTINGS[setting];
    let heard = false;
    const subscription = AccessibilityInfo.addEventListener?.(
      changed,
      (value: boolean) => {
        heard = true;
        setOn(value);
      },
    );
    void read()
      ?.then((value) => {
        if (!heard) setOn(value);
      })
      .catch(() => undefined);
    return () => {
      heard = true;
      subscription?.remove();
    };
  }, [setting]);
  return on;
}

/**
 * The new Frapp's provider on the phone: mounted once, over every new
 * route (`app/(app)/_layout.tsx`). It hands the components the
 * chapter's colour and the member's accessibility settings, mounts the new
 * tree's own face paint (#6515), and holds the layer every sheet, menu,
 * dialog and toast draws in.
 *
 * `over` is drawn over every screen and every layer (`LayerHost`'s `over`):
 * the shell's status pills.
 *
 * The chapter's palette comes through `useChapterAccent` in `@repo/hooks`,
 * so the phone parses nothing itself and needs no dependency of its own on
 * the accent engine's package.
 */
export function FrappUi({
  children,
  over,
}: {
  children: ReactNode;
  over?: ReactNode;
}) {
  const stored = useChapterAccent();
  const reduceTransparency = useAccessibilitySetting("reduceTransparency");
  const screenReader = useAccessibilitySetting("screenReader");
  const reduceMotion = useReduceMotion();
  const [once] = useState(oneAtATime);
  const ui = useMemo<Ui>(
    () => ({
      accent: stored ?? houseAccent,
      reduceTransparency,
      reduceMotion,
      screenReader,
    }),
    [stored, reduceTransparency, reduceMotion, screenReader],
  );
  return (
    <UiContext value={ui}>
      <OnePressContext value={once}>
        <FacePaint>
          <LayerHost over={over} plainDim={reduceTransparency}>
            {children}
          </LayerHost>
        </FacePaint>
      </OnePressContext>
    </UiContext>
  );
}

/** The provider's values. Outside a provider: the house gold, nothing reduced, no screen reader. */
export function useUi(): Ui {
  return useContext(UiContext);
}

/** The chapter's colour by role: `useAccent().text` marks selected, on, or a link. */
export function useAccent(): ChapterAccentRoles {
  return useContext(UiContext).accent;
}

/**
 * Draws `children` in another colour than the chapter's: a colour being
 * picked before it is saved, as the founder's colour step repaints the
 * house's mark at once (Cutover 4.4, #6562). Everything else the provider
 * hands down stays as it is.
 */
export function AccentPreview({
  accent,
  children,
}: {
  accent: ChapterAccentRoles;
  children: ReactNode;
}) {
  const ui = useUi();
  const value = useMemo<Ui>(() => ({ ...ui, accent }), [ui, accent]);
  return <UiContext value={value}>{children}</UiContext>;
}
