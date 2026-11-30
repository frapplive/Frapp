"use client";

import { AUTOPLAY_GIFS_COPY, useAutoplayGifsSetting } from "@repo/hooks";
import { PERSONAL_SETTINGS_COPY } from "@repo/validation";
import { SettingSwitchSection } from "@/components/personal-settings/setting-switch-section";

/**
 * Play GIFs automatically (Winston, 2026-11-30), under Settings › Chat › GIFs
 * on both apps, as Discord keeps its "Automatically play GIFs" in its chat
 * settings. On by default and kept on the account, so it follows the member
 * to every device; the copy and the write are `useAutoplayGifsSetting`'s,
 * shared with the phone.
 */
export function AutoplayGifsSection() {
  return (
    <SettingSwitchSection
      id="autoplay-gifs"
      heading={PERSONAL_SETTINGS_COPY.gifs}
      copy={AUTOPLAY_GIFS_COPY}
      setting={useAutoplayGifsSetting()}
    />
  );
}
