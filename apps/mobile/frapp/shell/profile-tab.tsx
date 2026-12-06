import { PLACEHOLDER_LINE, PREVIEW_WORDS, SHELL_WORDS } from "@repo/validation";
import { useAuthSession } from "@/lib/auth-session";
import { color } from "../theme";
import { Header } from "../ui/header";
import type { MenuEntry } from "../ui/menu";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { EmptyLine } from "../ui/states";
import { Symbol } from "../ui/symbol";
import { SHELL_PATHS } from "./places";
import { useLeavePreview } from "./use-leave-preview";
import { useShellNav } from "./use-shell-nav";

/**
 * The Profile tab, as far as the shell draws it (R10Phones, "Profile": "the
 * tab is only you: your page, your tabs and your own Settings"). Your page
 * itself is Stage 3's; until then the tab says so and holds the one row
 * that is the shell's, Settings.
 *
 * Its "..." menu is the phone's form of web's menu at the foot of the
 * sidebar: What's new, Appearance and Sign out. While the new Frapp is a
 * preview it also holds the two preview-only screens and the way back to
 * the current Frapp, which go with the preview switch at the flip.
 */
export function ProfileTab() {
  const open = useShellNav();
  const { signOut } = useAuthSession();
  const { leave, leaving } = useLeavePreview();

  const more: MenuEntry[] = [
    {
      label: SHELL_WORDS.whatsNew,
      icon: "news",
      onSelect: () => open(SHELL_PATHS.whatsNew),
    },
    {
      label: PREVIEW_WORDS.gallery,
      icon: "photo",
      onSelect: () => open(SHELL_PATHS.gallery),
    },
    {
      label: PREVIEW_WORDS.glassTest,
      icon: "filter",
      onSelect: () => open(SHELL_PATHS.glassTest),
    },
    // The member's own corners and spacing (#6720). A row here until your
    // Settings are built and hold the page (#6456).
    {
      label: SHELL_WORDS.appearance,
      icon: "edit",
      onSelect: () => open(SHELL_PATHS.appearance),
    },
    "separator",
    {
      label: PREVIEW_WORDS.leave,
      icon: "back",
      disabled: leaving,
      onSelect: leave,
    },
    {
      label: SHELL_WORDS.signOut,
      icon: "leave",
      onSelect: () => void signOut(),
    },
  ];

  return (
    <Screen header={<Header title={SHELL_WORDS.profile} more={more} />}>
      <EmptyLine line={PLACEHOLDER_LINE} />
      <Group>
        <Row
          size="base"
          lead={<Symbol name="settings" tint={color.textMuted} />}
          title={SHELL_WORDS.settings}
          trailing={<Symbol name="open" size="small" tint={color.textFaint} />}
          onOpen={() => open(SHELL_PATHS.settings)}
        />
      </Group>
    </Screen>
  );
}
