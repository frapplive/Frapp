import { useState, type ReactNode } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import * as WebBrowser from "expo-web-browser";
import { errorCopy, useFrappAiChoice } from "@repo/hooks";
import { useAiConsentPrompt } from "@repo/hooks/ai-consent-prompt";
import { FRAPP_AI_COPY, joinNames } from "@repo/validation";
import { PRIVACY_LINK } from "@/lib/more/legal";
import { color, font, size, space, text } from "../theme";
import { Button } from "../ui/button";
import { useAccent } from "../ui/provider";
import { Sheet } from "../ui/sheet";
import { Symbol } from "../ui/symbol";

/**
 * Meet Frapp Intelligence on the phone's new Ask page (R15Ask, "The first
 * time"; 3E5, #7366): the one place a member turns it on
 * (`spec/behavior/ai.md` § Consent). Web's `frapp/ask/meet-dialog.tsx` as a
 * sheet, as the phone has always shown it over a feature. Its words are the
 * app's legal copy (`FRAPP_AI_COPY`), never the board's: what it does in
 * three lines, one line naming the companies and saying Continue confirms
 * you're 18 or older and turns it on, and the privacy policy. Continue is
 * the main button; Not now is quiet. Closing it is not an answer: the next
 * question asks again.
 */
function MeetSheet({
  open,
  onAnswered,
  onDismiss,
}: {
  open: boolean;
  /** The server has the answer: true for Continue. */
  onAnswered: (on: boolean) => void;
  /** Closed without answering: a drag down, a tap outside, back. */
  onDismiss: () => void;
}) {
  const accent = useAccent();
  const choice = useFrappAiChoice();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<"on" | "off" | null>(null);
  // Each opening starts clean: a save that failed last time isn't news now.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setError(null);
  }

  async function submit(on: boolean) {
    if (pending !== null) return;
    setError(null);
    setPending(on ? "on" : "off");
    try {
      if (on) await choice.turnOn();
      else await choice.notNow();
      onAnswered(on);
    } catch (failure) {
      setError(errorCopy(failure, FRAPP_AI_COPY.saveFailed));
    } finally {
      setPending(null);
    }
  }

  return (
    <Sheet
      scrolls={false}
      open={open}
      onClose={() => {
        if (pending === null) onDismiss();
      }}
      label={FRAPP_AI_COPY.title}
    >
      <ScrollView contentContainerStyle={styles.body}>
        <Text style={styles.title} accessibilityRole="header">
          {FRAPP_AI_COPY.title}
        </Text>
        <View style={styles.points}>
          {FRAPP_AI_COPY.points.map((point) => (
            <View key={point.key} style={styles.point}>
              <Symbol name="ask" size="small" tint={accent.text} />
              <Text style={styles.pointWords}>{point.text}</Text>
            </View>
          ))}
        </View>
        <Text style={styles.disclosure}>
          {FRAPP_AI_COPY.disclosure(joinNames(choice.providers))}{" "}
          <Text
            accessibilityRole="link"
            onPress={() => void WebBrowser.openBrowserAsync(PRIVACY_LINK.url)}
            style={styles.link}
          >
            {FRAPP_AI_COPY.privacyLink}
          </Text>
        </Text>
        {/* Ask's own page keeps its chats (#7369), so it says so here. */}
        <Text style={styles.disclosure}>{FRAPP_AI_COPY.history}</Text>
        {error ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {error}
          </Text>
        ) : null}
        <View style={styles.actions}>
          <Button
            size="base"
            label={FRAPP_AI_COPY.notNow}
            pending={pending === "off"}
            onPress={() => void submit(false)}
          />
          <Button
            size="base"
            variant="main"
            label={FRAPP_AI_COPY.continue}
            pending={pending === "on"}
            onPress={() => void submit(true)}
          />
        </View>
      </ScrollView>
    </Sheet>
  );
}

/**
 * For Ask's field: `await ensureConsent()` before a question is sent, and
 * render `consentSheet` once (`useAiConsentPrompt` holds the promise). Web's
 * `useMeetGate` mirrored. The question is already in the thread, so the
 * sheet opens over the words it is about (R15Ask). The server checks again
 * on every question.
 */
export function useMeetGate(): {
  ensureConsent: () => Promise<boolean>;
  consentSheet: ReactNode;
  /** The question is on the screen now, so another sheet can step aside. */
  asking: boolean;
} {
  const choice = useFrappAiChoice();
  const { ensureConsent, asking, answer } = useAiConsentPrompt(
    choice.readConsent,
  );
  const consentSheet = choice.consent ? (
    <MeetSheet
      open={asking}
      onAnswered={answer}
      onDismiss={() => answer(false)}
    />
  ) : null;
  return { ensureConsent, consentSheet, asking: asking && !!choice.consent };
}

const styles = StyleSheet.create({
  body: {
    gap: space[3.5],
    paddingHorizontal: size.screenInset,
    paddingBottom: space[2],
  },
  title: { ...text("heading"), color: color.text },
  points: { gap: space[2.5] },
  point: { flexDirection: "row", alignItems: "flex-start", gap: space[2.5] },
  pointWords: { flex: 1, ...text("label"), color: color.text },
  disclosure: { ...text("meta"), color: color.textMuted },
  link: {
    fontFamily: font.semibold,
    color: color.text,
    textDecorationLine: "underline",
  },
  error: { ...text("meta"), color: color.bad },
  actions: { flexDirection: "row", justifyContent: "flex-end", gap: space[2] },
});
