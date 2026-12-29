import type { ComponentProps } from "react";
import { Platform } from "react-native";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import {
  SETTINGS_PHONE_LINKS,
  SETTINGS_SEARCH_COPY,
  type SettingsLink,
} from "@repo/hooks";
import { STORE_LISTING_URLS, STORE_REVIEW_URLS } from "@repo/validation";
import { color } from "@repo/theme/phone";
import { LEGAL_LINKS } from "@/lib/more/legal";
import { SHELL_PATHS } from "../shell/places";
import { Row, RowArrow } from "@repo/ui/phone/row";
import { Symbol, type SymbolName } from "@repo/ui/phone/symbol";
import { errorToast } from "@repo/ui/phone/toast";

/**
 * A row of settings: its page's symbol, its name and the way in. Your Profile,
 * Chapter settings and their search all list theirs with it.
 */
export function SettingsRow({
  symbol,
  title,
  lit,
  meta,
  track,
  opens = true,
  ...press
}: {
  symbol: SymbolName;
  title: string;
  /** The searched words, lit where they appear in its name. */
  lit?: readonly string[];
  /** Where a setting a search found lives. */
  meta?: string;
  track?: string;
  /** Off for one that does its thing on the press: Sign out. */
  opens?: boolean;
} & Pick<
  ComponentProps<typeof Row>,
  "onOpen" | "onPressIn" | "menu" | "tapsMenu"
>) {
  return (
    <Row
      size="base"
      lead={<Symbol name={symbol} tint={color.textMuted} />}
      title={title}
      lit={lit}
      meta={meta}
      track={track}
      trailing={opens ? <RowArrow /> : undefined}
      {...press}
    />
  );
}

const phone = () => (Platform.OS === "android" ? "android" : "ios");

/** The rows this phone has beside your pages of settings. */
export const phoneLinks = () => SETTINGS_PHONE_LINKS[phone()];

/**
 * What a press on one of `phoneLinks` does. What's new opens its page (`go`
 * is the shell's push, `useShellNav`), Rate Frapp the store's review page,
 * and Terms and privacy its two pages' names beside the row. Spread on the
 * link's row.
 */
export function settingsLinkPress(
  link: SettingsLink,
  go: (path: string) => void,
): Pick<ComponentProps<typeof Row>, "onOpen" | "menu" | "tapsMenu" | "track"> {
  if (link.id === "whats-new") {
    return {
      track: "settings-link: whats new",
      onOpen: () => go(SHELL_PATHS.whatsNew),
    };
  }
  if (link.id === "rate") {
    // With the OS, not an in-app browser, so the store's own app opens.
    return {
      track: "settings-link: rate",
      onOpen: () =>
        void Linking.openURL(
          STORE_REVIEW_URLS[phone()] ?? STORE_LISTING_URLS[phone()],
        ).catch(() => errorToast({ line: SETTINGS_SEARCH_COPY.storeFailed })),
    };
  }
  return {
    track: "settings-link: legal",
    tapsMenu: true,
    menu: LEGAL_LINKS.map((page) => ({
      label: page.label,
      track: "settings-list: link label",
      icon: "link" as const,
      opens: true,
      onSelect: () => {
        WebBrowser.openBrowserAsync(page.url).catch(() =>
          errorToast({ line: SETTINGS_SEARCH_COPY.browserFailed }),
        );
      },
    })),
  };
}
