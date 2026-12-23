import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useCurrentUser } from "@repo/hooks";
import { useShellLook } from "@repo/hooks/shell-look";
import { NEW_ACTION_LABELS, PLUS_SHEET_WORDS } from "@repo/validation";
import { useAuthSession } from "@/lib/auth-session";
import {
  readSavedQuickActions,
  resolveQuickActions,
} from "@/lib/quick-actions";
import { color, opacity, radius, size, space, text } from "../theme";
import { QuickActions, Sheet } from "../ui/sheet";
import { Symbol } from "../ui/symbol";
import { useMayAsk } from "../ask/ask-access";
import { newActionPath, useNewActionKeys } from "./new-actions";
import {
  NEW_ACTION_SYMBOLS,
  SHELL_PATHS,
  type PlusSheetActionKey,
} from "./places";

/**
 * The plus (R10Phones, "The plus"): a sheet over the tab bar holding the
 * line that opens Frapp Intelligence and the things this member starts
 * most. "What it holds is unchanged; it is redrawn as a sheet": the actions,
 * their order, their words and who may use each are the app's one New list
 * (`availableNewActions`) less Host check-in (`useNewActionKeys`, which
 * the Ask page's buttons read too), and the set shown is the one the member
 * arranged in the current app (`lib/quick-actions`), or its first six.
 *
 * The ask line is a door, not a field: it opens Frapp Intelligence's page
 * (`/ask`, 3E5), which takes the words, so nothing is typed here. It is drawn
 * only for someone who has Frapp Intelligence, by the Ask page's own answer
 * (`useMayAsk`: the server has AI, the chapter has it on, the role may use it),
 * so with AI off it never opens a page that has no field.
 *
 * Where each tile opens is `newActionPath`. Not built: arranging the set
 * (press and hold in the current app), which is the plus's own piece of a
 * later stage.
 */
export function PlusSheet({
  open,
  onClose,
  onOpen,
}: {
  open: boolean;
  onClose: () => void;
  /** Opens a path, by the shell's rule (`useShellNav`). */
  onOpen: (path: string) => void;
}) {
  const council = useShellLook().access.kind === "council";
  const askAccess = useMayAsk();
  const { chapterId } = useAuthSession();
  const userId = (useCurrentUser().data as { id?: string } | undefined)?.id;

  const [saved, setSaved] = useState<string[] | null>(null);
  useEffect(() => {
    if (!open || !userId) return;
    let live = true;
    void readSavedQuickActions(userId, chapterId).then((keys) => {
      if (live) setSaved(keys);
    });
    return () => {
      live = false;
    };
  }, [open, userId, chapterId]);

  const available = useNewActionKeys();
  const shown = resolveQuickActions(saved, available);
  const mayAsk = !council && askAccess === "yes";

  const go = (path: string) => {
    onClose();
    onOpen(path);
  };
  const openAction = (key: PlusSheetActionKey) => go(newActionPath(key));

  return (
    // The grid pads itself to the sheet's edge, so the sheet adds none; the
    // ask line carries the same inset.
    <Sheet
      open={open}
      onClose={onClose}
      label={PLUS_SHEET_WORDS.title}
      edge="flush"
    >
      <View style={styles.body}>
        {mayAsk ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={PLUS_SHEET_WORDS.ask}
            onPress={() => go(SHELL_PATHS.ask)}
            style={({ pressed }) => [styles.ask, pressed && styles.askPressed]}
          >
            <Symbol name="ask" tint={color.textMuted} />
            <Text style={styles.askWords} numberOfLines={1}>
              {PLUS_SHEET_WORDS.ask}
            </Text>
          </Pressable>
        ) : null}
        <QuickActions
          actions={shown.map((key) => ({
            key,
            label: NEW_ACTION_LABELS[key],
            symbol: NEW_ACTION_SYMBOLS[key],
            onPress: () => openAction(key),
          }))}
        />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[5] },
  ask: {
    marginHorizontal: size.screenInset,
    flexDirection: "row",
    alignItems: "center",
    gap: space[2.5],
    minHeight: size.controlLarge,
    paddingHorizontal: size.controlInset,
    borderRadius: radius.field,
    // Drawn as a search field is (#8315): the one fill, no outline.
    borderWidth: 1,
    borderColor: color.clear,
    backgroundColor: color.fillControl,
  },
  askPressed: { opacity: opacity.pressed },
  askWords: { flex: 1, ...text("body"), color: color.textFaint },
});
