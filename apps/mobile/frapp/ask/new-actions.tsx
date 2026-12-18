import { StyleSheet, View } from "react-native";
import { NEW_ACTION_LABELS } from "@repo/validation";
import { newActionPath, useNewActionKeys } from "../shell/new-actions";
import { NEW_ACTION_SYMBOLS, type PlusSheetActionKey } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { space } from "../theme";
import { Button } from "../ui/button";

/**
 * The actions this member can start from the Ask page, in the shared order
 * and behind the one rule for who may use each: the plus sheet's own list
 * (`useNewActionKeys`) and addresses (`newActionPath`), so the two can't
 * drift. Search is left out, as web's New leaves it out: it is a place of
 * its own, not something new (`WEB_NEW_ACTIONS`).
 */
export function useAskNewActions(): PlusSheetActionKey[] {
  return useNewActionKeys().filter((key) => key !== "search");
}

/**
 * What New starts, as a row of quiet buttons under the field (R11Start), or
 * the page itself for a member without Frapp Intelligence (R15Ask). Web's
 * `frapp/ask/new-actions.tsx` mirrored. Each is led by its place's symbol.
 * A member whose role starts none of them gets nothing, not an empty row.
 */
export function NewActions() {
  // The shell's own navigation: a double tap opens one form, not two.
  const navigate = useShellNav();
  const actions = useAskNewActions();
  if (actions.length === 0) return null;
  return (
    <View accessibilityLabel="Start something new" style={styles.row}>
      {actions.map((key) => (
        <Button
          key={key}
          size="base"
          symbol={NEW_ACTION_SYMBOLS[key]}
          label={NEW_ACTION_LABELS[key]}
          onPress={() => navigate(newActionPath(key))}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: space[2],
  },
});
