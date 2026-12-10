import { StyleSheet, Text, View } from "react-native";
import { featurePage } from "@repo/hooks/settings-feature-page";
import {
  FEATURE_PAGE_WORDS,
  MEETING_SECTIONS_WORDS as WORDS,
  useMeetingSectionsSettings,
} from "@repo/hooks";
import { useConnection } from "@/lib/connection/use-connection";
import { settingsPageRoute } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { color, space, text } from "../theme";
import { Header } from "../ui/header";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { ErrorCard } from "../ui/states";
import { Switch } from "../ui/switch";
import { Symbol } from "../ui/symbol";
import { toast } from "../ui/toast";
import { FeaturePageScreen, Footnote } from "./feature-page-screen";

/**
 * Settings › Chapter › Meetings on the phone (3F8, #7450; R12Phones): the
 * same sections, words and order as web's
 * `apps/web/frapp/settings/meetings-page.tsx`. Its switch, then Rules: the
 * sections in the minutes, a row that opens them as their own screen
 * (`&view=sections`).
 */
export function MeetingsScreen({
  can,
  straight,
}: {
  can?: string;
  straight?: boolean;
}) {
  return (
    <FeaturePageScreen
      id="meetings"
      can={can}
      straight={straight}
      parts={() => ({ rules: <SectionsRow /> })}
    />
  );
}

const MEETINGS_TITLE = featurePage("meetings").title;

function tell(line: string) {
  toast({ line });
}

function SectionsRow() {
  const open = useShellNav();
  const sections = useMeetingSectionsSettings({ tell });
  if (!sections.access.reads) return null;
  return (
    <Group>
      <Row
        size="base"
        title={WORDS.title}
        meta={sections.count ?? undefined}
        trailing={<Symbol name="open" size="small" tint={color.textFaint} />}
        onOpen={() =>
          open(settingsPageRoute({ id: "meetings" }, { view: "sections" }))
        }
      />
    </Group>
  );
}

/** The sections in the minutes, each a switch that saves when it flips. */
export function MeetingSectionsScreen() {
  const { isOffline } = useConnection();
  const sections = useMeetingSectionsSettings({ tell });
  let body = null;
  if (sections.query.isError) {
    body = (
      <ErrorCard
        title={WORDS.loadFailed}
        error={sections.query.error}
        onRetry={() => void sections.query.refetch()}
      />
    );
  } else if (sections.query.data) {
    body = (
      <View style={styles.stack}>
        <Group>
          {sections.rows.map((row) => (
            <Row
              key={row.key}
              size="base"
              title={row.label}
              meta={row.hint}
              trailing={
                row.always ? (
                  <Text style={styles.value}>
                    {FEATURE_PAGE_WORDS.alwaysOn}
                  </Text>
                ) : (
                  <Switch
                    label={row.label}
                    checked={row.on}
                    disabled={
                      !sections.access.manages || sections.pending || isOffline
                    }
                    onCheckedChange={(next) =>
                      void sections.flip(row.key, next)
                    }
                  />
                )
              }
            />
          ))}
        </Group>
        <Footnote>
          {sections.access.manages
            ? WORDS.footnote
            : `${WORDS.footnote} ${WORDS.cantChange}`}
        </Footnote>
      </View>
    );
  }
  return (
    <Screen
      header={
        <Header lead="back" backTo={MEETINGS_TITLE} title={WORDS.title} />
      }
    >
      {body}
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space[2] },
  value: { ...text("label"), color: color.textMuted },
});
