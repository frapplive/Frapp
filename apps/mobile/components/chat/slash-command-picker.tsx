import { useMemo } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import {
  plusMenuShortcut,
  type PlusMenuCommand,
  type PlusMenuModel,
  type PlusMenuRow,
} from "@repo/chat-core/plus-menu";
import { SignetTokens } from "@repo/theme/signet";
import { typeRole, useFrappTheme } from "@/lib/theme";

const COMMAND_DESCRIPTIONS: Record<PlusMenuCommand, string> = {
  poll: "Create a quick chapter poll",
  event: "Schedule a chapter event",
  find_time: "Find a time that works",
  task: "Create or link a task",
  hours: "Log service hours",
  points: "Adjust chapter points",
};

/**
 * Returns the lowercase command filter when the draft starts with `/` and has
 * no whitespace yet (e.g. `"/"` -> `""`, `"/ev"` -> `"ev"`), else `null`.
 */
export function activeSlashQuery(draft: string): string | null {
  const match = /^\/([a-z_-]*)$/i.exec(draft);
  return match ? match[1]!.toLowerCase() : null;
}

export interface SlashCommandPickerProps {
  model: PlusMenuModel;
  query: string;
  onPick: (command: PlusMenuCommand) => void;
}

/**
 * Docked `/` slash-command picker above the mobile chat composer.
 * Shows every permitted action from `model.rows` and `model.moreRows`
 * filtered by the typed prefix.
 */
export function SlashCommandPicker({
  model,
  query,
  onPick,
}: SlashCommandPickerProps) {
  const { tokens } = useFrappTheme();
  const styles = useMemo(() => createStyles(tokens), [tokens]);

  const items = useMemo<PlusMenuRow<PlusMenuCommand>[]>(() => {
    const all: PlusMenuRow<PlusMenuCommand>[] = [
      ...model.rows,
      ...model.moreRows,
    ];
    if (!query) return all;
    return all.filter((row) => {
      const shortcut = (plusMenuShortcut(row.command) ?? `/${row.command}`)
        .replace(/^\//, "")
        .toLowerCase();
      return (
        shortcut.includes(query) ||
        row.command.toLowerCase().includes(query) ||
        row.label.toLowerCase().includes(query)
      );
    });
  }, [model.rows, model.moreRows, query]);

  if (items.length === 0) return null;

  return (
    <View
      style={styles.container}
      testID="slash-command-picker"
      accessibilityLabel="Slash commands"
    >
      <ScrollView
        keyboardShouldPersistTaps="always"
        style={styles.list}
        contentContainerStyle={styles.listContent}
      >
        {items.map((row) => {
          const shortcut = plusMenuShortcut(row.command) ?? `/${row.command}`;
          const disabled = row.disabledReason !== null;
          return (
            <Pressable
              key={row.command}
              accessibilityRole="button"
              accessibilityLabel={`${shortcut} ${row.label}`}
              accessibilityState={{ disabled }}
              disabled={disabled}
              onPress={() => onPick(row.command)}
              style={({ pressed }) => [
                styles.row,
                disabled && styles.rowDisabled,
                pressed && !disabled && styles.rowPressed,
              ]}
            >
              <View style={styles.rowText}>
                <Text style={styles.shortcut}>{shortcut}</Text>
                <Text style={styles.description} numberOfLines={1}>
                  {row.disabledReason ?? COMMAND_DESCRIPTIONS[row.command]}
                </Text>
              </View>
              <Text style={styles.label}>{row.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

function createStyles(tokens: SignetTokens) {
  return StyleSheet.create({
    container: {
      marginHorizontal: tokens.spacing.sm,
      marginBottom: tokens.spacing.xs,
      borderRadius: tokens.radius.card,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: tokens.color.border.control,
      backgroundColor: tokens.color.surface.card,
      maxHeight: 220,
      overflow: "hidden",
    },
    list: {
      flexGrow: 0,
    },
    listContent: {
      paddingVertical: tokens.spacing.xs,
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: tokens.spacing.sm,
      paddingHorizontal: tokens.spacing.md,
      paddingVertical: tokens.spacing.sm,
      minHeight: 44,
    },
    rowDisabled: {
      opacity: 0.45,
    },
    rowPressed: {
      backgroundColor: tokens.color.surface.surface1,
    },
    rowText: {
      flex: 1,
      minWidth: 0,
      gap: 2,
    },
    shortcut: {
      ...typeRole({
        ...tokens.typography.role.body,
        weight: tokens.typography.weight.semibold,
      }),
      color: tokens.color.gold.askText,
    },
    description: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.text.mutedForeground,
    },
    label: {
      ...typeRole({
        ...tokens.typography.role.caption,
        weight: tokens.typography.weight.semibold,
      }),
      color: tokens.color.text.foreground,
    },
  });
}
