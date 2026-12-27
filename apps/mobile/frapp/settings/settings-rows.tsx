import type { ComponentProps } from "react";
import * as WebBrowser from "expo-web-browser";
import { SETTINGS_SEARCH_COPY, type SettingsLink } from "@repo/hooks";
import { color } from "@repo/theme/phone";
import { LEGAL_LINKS } from "@/lib/more/legal";
import { SHELL_PATHS } from "../shell/places";
import { Row } from "../ui/row";
import { Symbol, type SymbolName } from "@repo/ui/phone/symbol";
import { errorToast } from "../ui/toast";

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
      trailing={
        opens ? (
          <Symbol name="open" size="small" tint={color.textFaint} />
        ) : undefined
      }
      {...press}
    />
  );
}

/**
 * What a press on What's new, or on Terms and privacy, does: the first opens
 * its page (`go` is the shell's push, `useShellNav`), the second its two
 * pages' names beside the row. Spread on the link's row.
 */
export function settingsLinkPress(
  link: SettingsLink,
  go: (path: string) => void,
): Pick<ComponentProps<typeof Row>, "onOpen" | "menu" | "tapsMenu"> {
  if (link.id === "whats-new") {
    return { onOpen: () => go(SHELL_PATHS.whatsNew) };
  }
  return {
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
