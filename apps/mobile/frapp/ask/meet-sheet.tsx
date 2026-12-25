import { useCallback, useState, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import * as WebBrowser from "expo-web-browser";
import { useFrappAiChoice, failureLine } from "@repo/hooks";
import { useAiConsentPrompt } from "@repo/hooks/ai-consent-prompt";
import { FRAPP_AI_COPY, joinNames } from "@repo/validation";
import { PRIVACY_LINK } from "@/lib/more/legal";
import { color, font, space, text } from "@repo/theme/phone";
import { Button } from "../ui/button";
import {
  actionFailure,
  useFailureToast,
  type ActionFailure,
} from "../ui/failure-toast";
import { useAccent } from "../ui/provider";
import { Sheet } from "../ui/sheet";
import { Symbol } from "../ui/symbol";

/**
 * Meet Frapp Intelligence on the phone's new Ask page (R15Ask, "The first
 * time"; 3E5, #7366): the one place a member turns it on
 * (`spec/behavior/ai.md` § Consent). Web's `frapp/ask/meet-dialog.tsx` as a
 * sheet, as the phone has always shown it over a feature. Its words are the
 * app's legal copy (`FRAPP_AI_COPY`), never the board's: what it does in
 * two lines, one line naming the companies and saying Continue confirms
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
  const [failure, setFailure] = useState<
    (ActionFailure & { on: boolean }) | null
  >(null);
  const [pending, setPending] = useState<"on" | "off" | null>(null);

  async function submit(on: boolean) {
    if (pending !== null) return;
    setFailure(null);
    setPending(on ? "on" : "off");
    try {
      if (on) await choice.turnOn();
      else await choice.notNow();
      onAnswered(on);
    } catch (error) {
      setFailure({
        ...actionFailure(error, failureLine(error, FRAPP_AI_COPY.saveFailed)),
        on,
      });
    } finally {
      setPending(null);
    }
  }
  useFailureToast(failure, {
    track: "Meet Frapp Intelligence: save failed",
    retry: () => {
      if (failure) void submit(failure.on);
    },
  });

  return (
    <Sheet
      open={open}
      onClose={() => {
        if (pending === null) onDismiss();
      }}
      title={FRAPP_AI_COPY.title}
      // Not now is this sheet's way out, and it saves the answer.
      cancel={false}
      commit={{
        label: FRAPP_AI_COPY.continue,
        pending: pending === "on",
        onPress: () => void submit(true),
      }}
      options={
        <Button
          label={FRAPP_AI_COPY.notNow}
          pending={pending === "off"}
          onPress={() => void submit(false)}
        />
      }
    >
      <View style={styles.body}>
        <View style={styles.points}>
          {FRAPP_AI_COPY.points.map((point) => (
            <View key={point.key} style={styles.point}>
              <Symbol name="check" size="small" tint={accent.text} />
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
      </View>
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
  // Each ask is a sheet of its own, over the page it was asked on: the last
  // one may be waiting on a page another covers (#9064), and a save that
  // failed there isn't news here.
  const [ask, setAsk] = useState(0);
  const askAgain = useCallback(() => {
    setAsk((count) => count + 1);
    return ensureConsent();
  }, [ensureConsent]);
  const consentSheet = choice.consent ? (
    <MeetSheet
      key={ask}
      open={asking}
      onAnswered={answer}
      onDismiss={() => answer(false)}
    />
  ) : null;
  return {
    ensureConsent: askAgain,
    consentSheet,
    asking: asking && !!choice.consent,
  };
}

const styles = StyleSheet.create({
  body: { gap: space[3.5], paddingBottom: space[2] },
  points: { gap: space[2.5] },
  point: { flexDirection: "row", alignItems: "flex-start", gap: space[2.5] },
  pointWords: { flex: 1, ...text("label"), color: color.text },
  disclosure: { ...text("meta"), color: color.textMuted },
  link: {
    fontFamily: font.semibold,
    color: color.text,
    textDecorationLine: "underline",
  },
});
