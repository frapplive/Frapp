import { StyleSheet, Text, View } from "react-native";
import type { CouncilFlow } from "@repo/hooks/use-council-flow";
import { COUNCIL_TITLE_MAX, START_WORDS } from "@repo/validation";
import { color, space, text } from "../../theme";
import { AnswerPills } from "../../ui/answer-pills";
import { Field, TextField } from "../../ui/field";
import { Aside } from "../stage";

/** What the founder is on this council: one of its titles, or their own. */
export function TitlePick({ flow }: { flow: CouncilFlow }) {
  return (
    <>
      <Aside>
        <View style={styles.titles}>
          <Text style={styles.label}>{START_WORDS.title}</Text>
          <AnswerPills
            options={flow.titles.map(({ key, name }) => ({
              answer: key,
              label: name,
              picked: flow.titleKey === key,
            }))}
            onPick={flow.pickTitle}
            label={START_WORDS.title}
            track="start-council: pick a title"
          />
        </View>
      </Aside>
      {flow.ownTitle !== null ? (
        <Field label={START_WORDS.ownTitle}>
          <TextField
            value={flow.ownTitle}
            autoFocus
            autoCapitalize="words"
            autoCorrect={false}
            autoComplete="organization-title"
            textContentType="jobTitle"
            maxLength={COUNCIL_TITLE_MAX}
            placeholder={START_WORDS.ownTitleHint}
            returnKeyType="done"
            onChangeText={flow.typeTitle}
          />
        </Field>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  titles: { gap: space[1.5] },
  label: { ...text("meta"), color: color.textMuted },
});
