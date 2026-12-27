import { accent as houseAccent } from "@repo/theme/phone";
import type { AccentRole } from "@repo/theme/tokens";
import { PRODUCTION_APP_ORIGIN } from "@repo/validation";
import { createContext, type ReactNode, useContext, useMemo } from "react";

export type Accent = Readonly<Record<AccentRole, string>>;

/**
 * What is around a part on the phone and changes while the app runs, beside
 * the fixed tokens. Web's are CSS: the chapter's color is a variable, and what
 * a reader asked their browser for is a media query.
 *
 * - `accent`: the chapter's color by role: its stored palette, or the house
 *   gold while none is loaded or stored. A screen reads it here, never from
 *   the tokens, or it would draw gold in a chapter that picked its own.
 * - `reduceTransparency`, `reduceMotion`: what someone asked their phone for.
 *   Glass goes solid under the first; movement becomes a fade or a cut under
 *   the second.
 * - `screenReader`: VoiceOver or TalkBack is on. Something that would leave by
 *   itself while offering an action (a toast's Undo) waits instead.
 * - `webOrigin`: where the web app is, which serves the emoji pictures.
 */
export type Ui = {
  accent: Accent;
  reduceTransparency: boolean;
  reduceMotion: boolean;
  screenReader: boolean;
  webOrigin: string;
};

/** Handed down by the app's `FrappUi`. Outside it: the house gold, nothing reduced. */
export const UiContext = createContext<Ui>({
  accent: houseAccent,
  reduceTransparency: false,
  reduceMotion: false,
  screenReader: false,
  webOrigin: PRODUCTION_APP_ORIGIN,
});

export const useUi = (): Ui => useContext(UiContext);

/** The chapter's color by role: `useAccent().text` marks selected, on, or a link. */
export const useAccent = (): Accent => useUi().accent;

/**
 * Draws `children` in another color than the chapter's: one being picked
 * before it is saved, as the founder's color step repaints the house's mark at
 * once. Everything else around them stays as it is.
 */
export function AccentPreview({
  accent,
  children,
}: {
  accent: Accent;
  children: ReactNode;
}) {
  const ui = useUi();
  const value = useMemo<Ui>(() => ({ ...ui, accent }), [ui, accent]);
  return <UiContext value={value}>{children}</UiContext>;
}
