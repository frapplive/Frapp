import { StyleSheet, View } from "react-native";
import { useHideSetup, useSetupRow, useSetupRowState } from "@repo/hooks";
import { SETUP_CHECKLIST_WORDS } from "@repo/validation";
import { HomePlace } from "../chat/home-place";
import { SHELL_PATHS } from "../shell/places";
import { color, size, space } from "@repo/theme/phone";
import { useInFront } from "../ui/in-front";
import type { MenuEntry } from "../ui/menu";
import { ProgressRing } from "../ui/progress";
import { useUi } from "../ui/provider";
import { Group, Row } from "../ui/row";
import { Symbol } from "../ui/symbol";
import { tellNoticeAs } from "../ui/toast";

const sayHide = tellNoticeAs("setup-row: line");

/** Hide first steps: the row's long press, and the page's dots. */
export function useHideSetupEntry(): MenuEntry {
  const hide = useHideSetup(sayHide);
  return { label: SETUP_CHECKLIST_WORDS.hide, icon: "hide", onSelect: hide };
}

/**
 * The officer setup checklist atop Chat (#6563, as drawn 12-21): one row
 * with how far along it is, which opens its page. When it shows is
 * `useSetupRow`'s, one rule with web.
 */
export function SetupRow({
  onOpenPath,
}: {
  onOpenPath: (path: string) => void;
}) {
  const row = useSetupRow({ inFront: useInFront() });
  const { accent } = useUi();
  const hide = useHideSetupEntry();
  const state = useSetupRowState();
  if (!row) {
    return (
      <HomePlace part="setup" state={state}>
        {null}
      </HomePlace>
    );
  }
  return (
    <HomePlace part="setup" state={state}>
      <View style={styles.row}>
        <Group>
          <Row
            track="Setup"
            lead={
              <ProgressRing
                share={row.list.done / row.list.total}
                size={size.face}
                line={space[0.5] * 1.5}
                track={color.lineStrong}
                fill={accent.primary}
              />
            }
            title={row.title}
            meta={row.list.progress}
            trailing={
              <Symbol name="open" size="small" tint={color.textFaint} />
            }
            menu={[hide]}
            onOpen={() => onOpenPath(SHELL_PATHS.setup)}
          />
        </Group>
      </View>
    </HomePlace>
  );
}

// The next section's heading belongs to the cards under it.
const styles = StyleSheet.create({ row: { paddingBottom: space[2] } });
