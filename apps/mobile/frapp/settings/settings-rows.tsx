import { type ReactNode, useState } from "react";
import * as WebBrowser from "expo-web-browser";
import {
  SETTINGS_SEARCH_COPY,
  SETTINGS_WINDOW_WORDS,
  type SettingsLink,
} from "@repo/hooks";
import { color } from "@repo/theme/phone";
import { LEGAL_LINKS } from "@/lib/more/legal";
import { SHELL_PATHS } from "../shell/places";
import { MenuSheet } from "../ui/menu";
import { Row } from "../ui/row";
import { Symbol, type SymbolName } from "../ui/symbol";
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
  onOpen,
  onPressIn,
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
  onOpen: () => void;
  onPressIn?: () => void;
}) {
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
      onOpen={onOpen}
      onPressIn={onPressIn}
    />
  );
}

/**
 * What's new, and Terms and privacy, whose two pages open from a sheet
 * (`node`). `go` is the shell's push (`useShellNav`).
 */
export function useSettingsLinks(go: (path: string) => void): {
  open: (link: SettingsLink) => void;
  node: ReactNode;
} {
  const [legal, setLegal] = useState(false);
  return {
    open: (link) => {
      if (link.id === "whats-new") go(SHELL_PATHS.whatsNew);
      else setLegal(true);
    },
    node: (
      <MenuSheet
        open={legal}
        onClose={() => setLegal(false)}
        title={SETTINGS_WINDOW_WORDS.legal}
        label={SETTINGS_WINDOW_WORDS.legal}
        entries={LEGAL_LINKS.map((link) => ({
          label: link.label,
          track: "settings-list: link label",
          icon: "link" as const,
          opens: true,
          onSelect: () => {
            WebBrowser.openBrowserAsync(link.url).catch(() =>
              errorToast({ line: SETTINGS_SEARCH_COPY.browserFailed }),
            );
          },
        }))}
      />
    ),
  };
}
