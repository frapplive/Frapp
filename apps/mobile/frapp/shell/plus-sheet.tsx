import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useCurrentUser } from "@repo/hooks";
import {
  NEW_ACTION_LABELS,
  PLUS_SHEET_WORDS,
  availableNewActions,
  can,
  type NewActionKey,
} from "@repo/validation";
import { useAuthSession } from "@/lib/auth-session";
import {
  readSavedQuickActions,
  resolveQuickActions,
} from "@/lib/quick-actions";
import { color, opacity, radius, size, space, text } from "../theme";
import { QuickActions, Sheet } from "../ui/sheet";
import { Symbol } from "../ui/symbol";
import { NEW_ACTION_SYMBOLS, SHELL_PATHS, plusSheetActions } from "./places";
import { useShellAccess } from "./use-shell-access";

/**
 * The plus (R10Phones, "The plus"): a sheet over the tab bar holding the
 * line that opens Frapp Intelligence and the things this member starts
 * most. "What it holds is unchanged; it is redrawn as a sheet": the actions,
 * their order, their words and who may use each are the app's one New list
 * (`availableNewActions`) less Host check-in ({@link plusSheetActions}),
 * and the set shown is the one the member arranged
 * in the current app (`lib/quick-actions`), or its first six.
 *
 * The ask line is a door, not a field: it opens Frapp Intelligence, whose
 * own stage builds the page that takes the words. Until then typing
 * here would lose them, so nothing is typed here (principle 21). It is
 * drawn only for someone who may ask.
 *
 * Every tile but Search and Message (which opens New message, #6989)
 * opens the placeholder its family replaces. Not
 * built, and named in the PR: arranging the set (press and hold in the
 * current app), which is the plus's own piece of a later stage.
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
  const { chapter, permissions, council } = useShellAccess();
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

  const available = plusSheetActions(
    availableNewActions({
      permissions,
      enabledModules: chapter?.enabled_modules,
      council,
    }),
  );
  const shown = resolveQuickActions(saved, available);
  const mayAsk = !council && can("ai:use", permissions);

  const go = (path: string) => {
    onClose();
    onOpen(path);
  };
  const openAction = (key: NewActionKey) =>
    go(
      key === "search"
        ? SHELL_PATHS.search
        : key === "message"
          ? SHELL_PATHS.newMessage
          : // Calendar's own forms (3A9, #7008), as web's New opens them.
            key === "newEvent"
            ? SHELL_PATHS.eventNew
            : key === "newTask"
              ? SHELL_PATHS.taskNew
              : `${SHELL_PATHS.newThing}?action=${key}`,
    );

  return (
    <Sheet open={open} onClose={onClose} label={PLUS_SHEET_WORDS.title}>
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
  body: { gap: space[5], paddingHorizontal: size.screenInset },
  ask: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2.5],
    minHeight: size.controlLarge,
    paddingHorizontal: size.controlInset,
    borderRadius: radius.field,
    borderWidth: 1,
    borderColor: color.fieldEdge,
    backgroundColor: color.fillField,
  },
  askPressed: { opacity: opacity.pressed },
  askWords: { flex: 1, ...text("body"), color: color.textFaint },
});
