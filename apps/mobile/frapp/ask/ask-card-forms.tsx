import {
  createContext,
  type ReactNode,
  useContext,
  useMemo,
  useState,
} from "react";
import { StyleSheet, View } from "react-native";
import { color } from "@repo/theme/phone";

/** Where a card's Edit opens its form. */
interface AskCardForms {
  open: (form: ReactNode) => void;
  close: () => void;
}

const FormsContext = createContext<AskCardForms | null>(null);

export function useAskCardForms(): AskCardForms {
  const forms = useContext(FormsContext);
  if (!forms) throw new Error("An Ask card is outside AskCardForms");
  return forms;
}

/**
 * A screen with Frapp Intelligence's cards in it: New event's or New task's
 * form opens over all of it, and the screen stays mounted under the form, so
 * the card keeps what was typed and Cancel comes back to it as it was.
 */
export function AskCardForms({ children }: { children: ReactNode }) {
  const [form, setForm] = useState<ReactNode>(null);
  const forms = useMemo(
    () => ({ open: setForm, close: () => setForm(null) }),
    [],
  );
  return (
    <FormsContext.Provider value={forms}>
      {form ? <View style={styles.screen}>{form}</View> : null}
      <View
        collapsable={false}
        style={[styles.screen, form ? styles.hidden : null]}
      >
        {children}
      </View>
    </FormsContext.Provider>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ground },
  hidden: { display: "none" },
});
