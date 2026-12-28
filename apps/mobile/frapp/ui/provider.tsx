import { type ReactNode, useEffect, useMemo, useState } from "react";
import { AccessibilityInfo } from "react-native";
import { useChapterAccent } from "@repo/hooks";
import { webAppOrigin } from "@/lib/onboarding/chapter-wizard/invite-link";
import { KeyboardAvoidingArea, useKeyboardRoom } from "@/lib/keyboard";
import { useReduceMotion } from "@/lib/use-reduce-motion";
import { FacePaint } from "../face-paint";
import { TouchTiming } from "./touch-timing";
import { accent as houseAccent } from "@repo/theme/phone";
import { type Ui, UiContext } from "@repo/ui/phone/around";
import { type Keyboard, KeyboardContext } from "@repo/ui/phone/keyboard";
import { LayerHost } from "@repo/ui/phone/layer";
import { oneAtATime, OnePressContext } from "@repo/ui/phone/one-press";

const KEYBOARD: Keyboard = {
  useRoom: useKeyboardRoom,
  Area: KeyboardAvoidingArea,
};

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
 * the accent engine's package. What it hands down is read with `useUi` and
 * `useAccent` (`@repo/ui/phone/around`).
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
      webOrigin: webAppOrigin(),
    }),
    [stored, reduceTransparency, reduceMotion, screenReader],
  );
  return (
    <UiContext value={ui}>
      <OnePressContext value={once}>
        <KeyboardContext value={KEYBOARD}>
          <FacePaint>
            <TouchTiming>
              <LayerHost over={over} plainDim={reduceTransparency}>
                {children}
              </LayerHost>
            </TouchTiming>
          </FacePaint>
        </KeyboardContext>
      </OnePressContext>
    </UiContext>
  );
}
