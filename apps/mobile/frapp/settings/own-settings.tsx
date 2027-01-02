import { View } from "react-native";
import { useAuthSession } from "@/lib/auth-session";
import { confirmDropUploads } from "@/lib/backwork/session";
import { useSettingsPages, useWarmSettingsPages } from "@repo/hooks";
import type { SettingsPage } from "@repo/hooks/settings-pages";
import { OWN_PROFILE_WORDS } from "@repo/hooks/own-profile";
import { PREVIEW_WORDS, SHELL_WORDS, SUGGESTION_WORDS } from "@repo/validation";
import { SHELL_PATHS, settingsPageRoute } from "../shell/places";
import { useShellAccess } from "../shell/use-shell-access";
import { useShellNav } from "../shell/use-shell-nav";
import { Group } from "@repo/ui/phone/group";
import { SectionHeader } from "@repo/ui/phone/section-header";
import type { SymbolName } from "@repo/ui/phone/symbol";
import { SettingsRow, phoneLinks, settingsLinkPress } from "./settings-rows";
import { VersionLine } from "./version-line";

/** Opened from the notifications themselves (`OwnNotifications`), not from here. */
const NOTIFIED: SettingsPage["id"] = "notifications";

/** Your own settings, on your Profile under your card (#9149): web's User pages, in web's order. */
export function OwnSettings() {
  const open = useShellNav();
  // The list as this phone last had it until the live answers land (#9459).
  // Whole, not `still`: Sign out stands under it, and a row that comes late
  // would push it down.
  const { list, context } = useSettingsPages("phone");
  // Each page's reads start as a finger lands on its row, as on web (#7605).
  const warm = useWarmSettingsPages(context);
  return (
    <View>
      <SectionHeader title={SHELL_WORDS.settings} />
      <Group>
        {list.pages
          .filter(({ area, id }) => area === "personal" && id !== NOTIFIED)
          .map((page) => (
            <SettingsRow
              key={page.id}
              symbol={page.symbol}
              title={page.title}
              onPressIn={() => warm([page.id])}
              onOpen={() => open(settingsPageRoute(page))}
            />
          ))}
      </Group>
    </View>
  );
}

/** The foot of your Profile: what is about Frapp itself, then Sign out. */
export function ProfileFoot({
  onPickRoles,
}: {
  /** Absent while there is no role to pick. */
  onPickRoles?: () => void;
}) {
  const open = useShellNav();
  const { council } = useShellAccess();
  const { signOut } = useAuthSession();
  return (
    <>
      <Group>
        {onPickRoles ? (
          <SettingsRow
            symbol="roles"
            title={OWN_PROFILE_WORDS.pickRoles}
            track="own-settings: pick roles"
            onOpen={onPickRoles}
          />
        ) : null}
        {/* A council's space has no board: the API serves it to chapters (#8869). */}
        {council ? null : (
          <SettingsRow
            symbol="suggestions"
            title={SUGGESTION_WORDS.door}
            track="own-settings: suggestions"
            onOpen={() => open(SHELL_PATHS.suggestions)}
          />
        )}
        {phoneLinks().map((link) => (
          <SettingsRow
            key={link.id}
            symbol={link.symbol}
            title={link.title}
            {...settingsLinkPress(link, open)}
          />
        ))}
        {testScreens(__DEV__).map(({ symbol, title, path }) => (
          <SettingsRow
            key={path}
            symbol={symbol}
            title={title}
            onOpen={() => open(path)}
          />
        ))}
        <SettingsRow
          symbol="leave"
          title={SHELL_WORDS.signOut}
          track="own-settings: sign out"
          opens={false}
          onOpen={async () => {
            if (await confirmDropUploads("sign-out")) await signOut();
          }}
        />
      </Group>
      <VersionLine />
    </>
  );
}

/** The preview's own test screens, on a build for development only (#7898 row 9). */
export function testScreens(
  shown: boolean,
): { symbol: SymbolName; title: string; path: string }[] {
  if (!shown) return [];
  return [
    {
      symbol: "photo",
      title: PREVIEW_WORDS.gallery,
      path: SHELL_PATHS.gallery,
    },
    {
      symbol: "filter",
      title: PREVIEW_WORDS.glassTest,
      path: SHELL_PATHS.glassTest,
    },
  ];
}
