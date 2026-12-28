import { settingTestId } from "@repo/hooks/settings-search";
import { size } from "@repo/theme/phone";
import {
  Children,
  createContext,
  Fragment,
  isValidElement,
  type ReactNode,
  useContext,
} from "react";
import { Text, View } from "react-native";
import { EdgeTaken, useOwnInset } from "../edge/edge.phone";
import { phoneLook } from "../look/phone";
import { groupLook } from "./group.look";

const ui = phoneLook(groupLook);

/** Which group a row sits in: a bare one rounds its own fills. */
type Stands = "pane" | "bare" | "ground";
const GroupStands = createContext<Stands>("pane");
export const useGroupStands = () => useContext(GroupStands);

/**
 * A group: rows on one edged surface, ruled apart by a line. A list is rows
 * in a group, never a card around every row. It stands inside the screen's
 * inset.
 *
 * `bare` drops the surface: the rows sit on the screen's own background,
 * unruled, each pressed or current row filling a rounded patch of its own
 * (R6Phones' `.ch`, #7834). The rows keep the inset a pane gives them, so
 * their words line up with the section headings either way.
 *
 * `ground` is `bare` with no inset of its own: each row starts on the screen's
 * edge, under its heading (Chat's channels, #9142).
 */
export function Group({
  children,
  look: stands = "pane",
  setting,
}: {
  children: ReactNode;
  look?: Stands;
  /** The Settings entry the group draws (`settingTestId`, #7900). */
  setting?: string;
}) {
  const rows = Children.toArray(children);
  const own = useOwnInset(size.screenInset);
  // With no rows, the surface's two edges would show as a line of their own.
  if (rows.length === 0) return null;
  const paned = stands === "pane";
  const surface = paned ? ui("group", { by: "touch" }) : undefined;
  return (
    <GroupStands.Provider value={stands}>
      <View
        testID={setting ? settingTestId(setting) : surface?.testID}
        style={[
          surface?.style,
          { marginHorizontal: stands === "ground" ? 0 : own },
        ]}
        accessibilityRole="list"
      >
        {/* Inside it a line keeps the inset the rows have, wherever the group
            itself stands. */}
        <EdgeTaken.Provider value={false}>
          {rows.map((row, index) => (
            // The row's own key, so what a row holds (an open menu) stays with
            // its item when the list reorders.
            <Fragment key={isValidElement(row) && row.key ? row.key : index}>
              {index > 0 && paned ? <View {...ui("rule")} /> : null}
              {row}
            </Fragment>
          ))}
        </EdgeTaken.Provider>
      </View>
    </GroupStands.Provider>
  );
}

/**
 * A short line under a group (or over a screen that can't change), on the
 * group's own edge, as iOS Settings sets a section's footer: what a setting
 * does, why it can't be changed, what failed.
 */
export function GroupNote({
  children,
  tone = "muted",
  role = "meta",
  alert = false,
}: {
  children: ReactNode;
  /** `bad` for what failed, in red. */
  tone?: "muted" | "bad";
  /** `label` for a line that must be read before the group (a plan's banner). */
  role?: "meta" | "label";
  /** Said at once by a screen reader as it appears. */
  alert?: boolean;
}) {
  const paddingHorizontal = useOwnInset(size.screenInset);
  const note = ui("note", {
    as: role === "label" ? role : undefined,
    tone: tone === "bad" ? tone : undefined,
  });
  return (
    <Text
      accessibilityRole={alert ? "alert" : undefined}
      testID={note.testID}
      style={[note.style, { paddingHorizontal }]}
    >
      {children}
    </Text>
  );
}
