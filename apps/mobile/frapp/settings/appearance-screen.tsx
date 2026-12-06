import { useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useUpdateUserSettings, useUserSettings } from "@repo/hooks";
import {
  parseShape,
  SHAPE_SET_ORDER,
  shapeSets,
  type ShapeSetName,
} from "@repo/theme/tokens";
import { SHAPE_WORDS, SHELL_WORDS } from "@repo/validation";
import { selectionHaptic } from "@/lib/haptics";
import { chooseShape, readShape, SHAPE_IN_FORCE } from "../shape";
import { color, size, space, text } from "../theme";
import { Header } from "../ui/header";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "../ui/section-header";
import { Symbol } from "../ui/symbol";
import { toast } from "../ui/toast";

/**
 * A set, drawn: a pane holding a button and a field, in that set's own
 * corners and its own step of spacing, as web's page draws it. It reads the
 * set's numbers, never the theme (which holds only the set this run was
 * built with), so the three drawings differ whichever set is in force. For
 * the eye only: the row's name and line say the same to a screen reader.
 */
function ShapePreview({ set }: { set: ShapeSetName }) {
  const { radius, size: sizes } = shapeSets[set];
  return (
    // One height too, the tallest set's, so the three rows are one height.
    <View style={styles.previewRoom}>
      <View
        testID={`shape-preview-${set}`}
        style={[
          styles.preview,
          { borderRadius: radius.pane, padding: sizes.screenInset },
        ]}
      >
        <View style={[styles.button, { borderRadius: radius.button }]} />
        <View style={[styles.field, { borderRadius: radius.field }]} />
      </View>
    </View>
  );
}

/**
 * Appearance on the phone: the member's own corners and spacing (#6720),
 * the same group, drawings, names and check as web's page. Profile's "..."
 * opens it until your Settings are built and hold it (#6456).
 *
 * The pick is the member's own, saved on their account. The phone builds
 * its styles when it starts, so a pick here saves and then starts the app
 * again to draw it (`../shape`); the line under the group says so before
 * the press.
 */
export function AppearanceScreen() {
  const settings = useUserSettings();
  const { mutateAsync } = useUpdateUserSettings();
  // What the account holds; until the read answers, this phone's copy.
  const [kept] = useState(readShape);
  // Parsed, as web's is: a name from a newer build reads as Soft.
  const account = settings.data?.shape;
  const picked: ShapeSetName = parseShape(account ?? kept);
  // One pick at a time: the rows stay on screen while a save is in flight,
  // and a second press must not start a second save and a second restart.
  const choosing = useRef(false);

  const choose = (next: ShapeSetName) => {
    // Nothing to do only when the account is known to hold it and it is
    // drawn. A pick made elsewhere, or one the app never restarted for, is
    // drawn now; and while the settings read hasn't answered, this phone's
    // copy says nothing about the account, so the pick is saved.
    if (account === next && next === SHAPE_IN_FORCE) return;
    if (choosing.current) return;
    choosing.current = true;
    // The tick a picker's row gives (`../ui/picker`).
    selectionHaptic();
    void chooseShape(next, (shape) => mutateAsync({ shape }))
      .then((outcome) => {
        if (outcome === "notSaved") toast({ line: SHAPE_WORDS.notSaved });
        if (outcome === "saved") toast({ line: SHAPE_WORDS.restartYourself });
      })
      .finally(() => {
        choosing.current = false;
      });
  };

  return (
    <Screen header={<Header lead="back" title={SHELL_WORDS.appearance} />}>
      <SectionHeader title={SHAPE_WORDS.title} />
      <Group>
        {SHAPE_SET_ORDER.map((set) => (
          <Row
            key={set}
            lead={<ShapePreview set={set} />}
            title={SHAPE_WORDS.sets[set]}
            meta={SHAPE_WORDS.lines[set]}
            current={set === picked}
            trailing={
              set === picked ? (
                <View testID="shape-picked">
                  <Symbol name="check" tint={color.text} />
                </View>
              ) : null
            }
            onOpen={() => choose(set)}
          />
        ))}
      </Group>
      <Text style={styles.restarts}>{SHAPE_WORDS.restarts}</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  // One width for every set's drawing, so the three names start on one
  // edge whatever padding a set draws inside it. Worked out from the space
  // scale: no size token names a drawing this screen alone has.
  previewRoom: { height: space[14], justifyContent: "center" },
  preview: {
    width: space[12] + space[12],
    flexDirection: "row",
    alignItems: "center",
    gap: space[1.5],
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.raised,
  },
  button: {
    width: space[8],
    height: space[6],
    backgroundColor: color.mainButton,
  },
  field: {
    flex: 1,
    height: space[6],
    borderWidth: 1,
    borderColor: color.fieldEdge,
    backgroundColor: color.fillField,
  },
  // A hint line starts on the screen's one left edge (#6706).
  restarts: {
    ...text("meta"),
    color: color.textMuted,
    marginHorizontal: size.screenInset,
    marginTop: space[2],
  },
});
