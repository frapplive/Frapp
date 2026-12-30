import type { Tell } from "./use-failure-line";
import { useUserSettingSwitch, useUserSettings } from "./use-notifications";

/**
 * The Play GIFs automatically switch (Winston, 2026-11-30), the same on the
 * phone's Settings › Chat and web's Settings → Chat. Discord keeps its
 * "Automatically play GIFs" apart from its Reduced Motion setting, and Slack
 * its "Show animated images and emoji", so a member whose device asks for
 * less motion still sees GIFs move unless they say otherwise here
 * (`spec/behavior/chat/README.md` § GIFs → Reduced motion).
 */
export const AUTOPLAY_GIFS_COPY = {
  label: "Play GIFs automatically",
  description: "GIFs play as soon as you see them.",
  saveFailed: "Couldn't change Play GIFs automatically.",
} as const;

/**
 * Whether GIFs play on their own for this member: their account's switch,
 * `true` until the settings read answers, which is the server's default. A
 * GIF in a thread or the picker reads this rather than the device's
 * reduced-motion setting.
 */
export function useAutoplayGifs(): boolean {
  const settings = useUserSettings();
  return settings.data?.autoplay_gifs ?? true;
}

/** The switch and how to flip it, for Settings (`useUserSettingSwitch`). */
export function useAutoplayGifsSetting(tell: Tell) {
  return useUserSettingSwitch("autoplay_gifs", {
    saveFailed: AUTOPLAY_GIFS_COPY.saveFailed,
    tell,
  });
}
