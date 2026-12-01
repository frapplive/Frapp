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
import { FacePaint } from "../face-paint";
import { accent as houseAccent } from "../theme";
import { LayerHost } from "./layer";

/**
 * What the new Frapp's components read at runtime, beside the fixed tokens
 * in `../theme` (#6446).
 *
 * - `accent`: the chapter's colour by role. The active chapter's stored
 *   palette, or the tokens' default (the house gold run through the same
 *   engine) while none is loaded or stored. A component reads a role from
 *   here, never from the token module, or it would draw gold in a chapter
 *   that picked its own colour (P2.6).
 * - `reduceTransparency`, `reduceMotion`: what the member asked their phone
 *   for. Glass goes solid under the first; movement becomes a fade or a cut
 *   under the second.
 */
export type Ui = {
  accent: ChapterAccentRoles;
  reduceTransparency: boolean;
  reduceMotion: boolean;
};

const UiContext = createContext<Ui>({
  accent: houseAccent,
  reduceTransparency: false,
  reduceMotion: false,
});

/** A system accessibility setting, read once and then followed live. */
function useSystemSetting(
  read: (() => Promise<boolean>) | undefined,
  changed: "reduceTransparencyChanged" | "reduceMotionChanged",
): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let live = true;
    void read?.()
      .then((value) => {
        if (live) setOn(value);
      })
      .catch(() => undefined);
    const subscription = AccessibilityInfo.addEventListener?.(
      changed,
      (value: boolean) => setOn(value),
    );
    return () => {
      live = false;
      subscription?.remove();
    };
  }, [read, changed]);
  return on;
}

/**
 * The new Frapp's provider on the phone: mounted once, over every new
 * route (`app/(app)/(frapp)/x/_layout.tsx`). It hands the components the
 * chapter's colour and the member's accessibility settings, mounts the new
 * tree's own face paint (#6515), and holds the layer every sheet, menu and
 * dialog draws in.
 *
 * The chapter's palette comes through `useChapterAccent` in `@repo/hooks`,
 * so the phone parses nothing itself and needs no dependency of its own on
 * the accent engine's package.
 */
export function FrappUi({ children }: { children: ReactNode }) {
  const stored = useChapterAccent();
  const reduceTransparency = useSystemSetting(
    AccessibilityInfo.isReduceTransparencyEnabled,
    "reduceTransparencyChanged",
  );
  const reduceMotion = useSystemSetting(
    AccessibilityInfo.isReduceMotionEnabled,
    "reduceMotionChanged",
  );
  const ui = useMemo<Ui>(
    () => ({
      accent: stored ?? houseAccent,
      reduceTransparency,
      reduceMotion,
    }),
    [stored, reduceTransparency, reduceMotion],
  );
  return (
    <UiContext value={ui}>
      <FacePaint>
        <LayerHost>{children}</LayerHost>
      </FacePaint>
    </UiContext>
  );
}

/** The provider's values. Outside a provider: the house gold, nothing reduced. */
export function useUi(): Ui {
  return useContext(UiContext);
}

/** The chapter's colour by role: `useAccent().text` marks selected, on, or a link. */
export function useAccent(): ChapterAccentRoles {
  return useContext(UiContext).accent;
}
