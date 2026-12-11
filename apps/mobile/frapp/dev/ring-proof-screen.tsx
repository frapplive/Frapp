import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import * as Updates from "expo-updates";
import { color, space, text } from "../theme";
import { Button } from "../ui/button";
import { CopyButton } from "../ui/copy-button";
import { Header } from "../ui/header";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { EmptyLine } from "../ui/states";
import {
  RING_PROOF_BASE_CHANNEL,
  RING_PROOF_CHANNEL,
  ringProofLines,
  ringProofText,
  switchRingChannel,
  useRingProofAllowed,
  type RingProofFacts,
} from "./ring-proof";

function launchFacts(): RingProofFacts {
  return {
    ring: process.env.EXPO_PUBLIC_FRAPP_RING ?? null,
    channel: Updates.channel ?? null,
    updateId: Updates.updateId ?? null,
    runtimeVersion: Updates.runtimeVersion ?? null,
    isEmbeddedLaunch: Updates.isEmbeddedLaunch,
    createdAt: Updates.createdAt ?? null,
  };
}

/**
 * The ring proof's screen (#7638): what this launch runs, and two presses,
 * one onto the `staging-beta` ring and one back. A temporary test screen,
 * deleted with `ring-proof.ts`.
 */
export function RingProofScreen() {
  const allowed = useRingProofAllowed();
  const [busy, setBusy] = useState(false);
  const [line, setLine] = useState<string | null>(null);
  const facts = launchFacts();

  const go = (channel: string | null) => {
    if (busy) return;
    setBusy(true);
    setLine(null);
    switchRingChannel(channel, Updates).then(
      (said) => {
        setLine(said);
        setBusy(false);
      },
      (error: unknown) => {
        setLine(
          error instanceof Error
            ? `${error.name}: ${error.message}`
            : String(error),
        );
        setBusy(false);
      },
    );
  };

  return (
    <Screen header={<Header lead="back" title="Ring switch test" />}>
      {!allowed ? (
        <EmptyLine line="This test is for one tester's account." />
      ) : (
        <View style={styles.body}>
          <Group>
            {ringProofLines(facts).map(([title, value]) => (
              <Row key={title} size="compact" title={title} meta={value} />
            ))}
          </Group>
          <CopyButton
            value={ringProofText(facts)}
            label="Copy these lines"
            failed="Couldn't copy. Take a screenshot instead."
          />
          {!Updates.isEnabled ? (
            <Text style={styles.line}>
              Updates are off in this build, so the switch can&apos;t run here.
            </Text>
          ) : (
            <View style={styles.buttons}>
              <Button
                variant="main"
                size="large"
                label={`Switch to ${RING_PROOF_CHANNEL}`}
                pending={busy}
                onPress={() => go(RING_PROOF_CHANNEL)}
              />
              <Button
                size="large"
                label={`Back to ${RING_PROOF_BASE_CHANNEL}`}
                pending={busy}
                onPress={() => go(null)}
              />
            </View>
          )}
          {line ? (
            <Text style={styles.line} selectable>
              {line}
            </Text>
          ) : null}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[4] },
  buttons: { gap: space[3] },
  line: { ...text("body"), color: color.textMuted },
});
