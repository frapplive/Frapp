import { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import * as WebBrowser from "expo-web-browser";
import { Redirect } from "expo-router";
import {
  ACCOUNT_PAGE_WORDS,
  termsPromptErrorCopy,
  useAcceptLegalTerms,
} from "@repo/hooks";
import { LEGAL_ACCEPTANCE_LABEL, TERMS_PROMPT_COPY } from "@repo/validation";
import { useAuthSession } from "@/lib/auth-session";
import { PRIVACY_LINK, TERMS_LINK } from "@/lib/more/legal";
import { SIGN_IN_FLOW_PATH } from "../onboarding/join/join-paths";
import { useDeleteAccountDialog } from "../settings/delete-account-dialog";
import { color, radius, size, space, text } from "../theme";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { GateFrame } from "./gate-frame";
import {
  actionFailure,
  useFailureToast,
  type ActionFailure,
} from "../ui/failure-toast";

/**
 * The Terms, asked of a member who has not agreed to the current ones
 * (#2302), in the new look on the phone (Cutover 4.6, #6564): web's
 * `gate/terms-page.tsx`, in its words. It stands in place of the app:
 * nothing dismisses it but agreeing, signing out or deleting the account.
 * Agreeing updates the cached status, so the auth gate moves the member on
 * by itself. Sign out and Delete account stay on it, as on today's
 * `(auth)/terms.tsx`: while the gate pins a member here Settings is out of
 * reach, and Apple asks that an account can be deleted in the app
 * (5.1.1(v), #2295). The main action is greyed until the box is ticked.
 */
export function TermsScreen() {
  const { status, signOut } = useAuthSession();
  const acceptTerms = useAcceptLegalTerms();
  const [accepted, setAccepted] = useState(false);
  const [failure, setFailure] = useState<
    (ActionFailure & { of: "agree" | "sign-out" }) | null
  >(null);
  const [leaving, setLeaving] = useState(false);

  async function out() {
    setFailure(null);
    setLeaving(true);
    try {
      await signOut();
    } catch {
      setFailure({
        line: TERMS_PROMPT_COPY.signOutFailed,
        retry: true,
        of: "sign-out",
      });
      setLeaving(false);
    }
  }
  const deleting = useDeleteAccountDialog({ onDeleted: out });

  // Agreed and waiting for the gate counts as busy too: a second press
  // would only race it.
  const agreeing = acceptTerms.isPending || acceptTerms.isSuccess;
  const busy = agreeing || leaving;

  async function agree() {
    if (!accepted || busy) return;
    setFailure(null);
    try {
      await acceptTerms.mutateAsync();
    } catch (caught) {
      setFailure({
        ...actionFailure(caught, termsPromptErrorCopy(caught)),
        of: "agree",
      });
    }
  }
  useFailureToast(failure, {
    track: "terms-screen: failed",
    retry: () => void (failure?.of === "sign-out" ? out() : agree()),
  });

  if (status === "unauthenticated")
    return <Redirect href={SIGN_IN_FLOW_PATH} />;

  return (
    <GateFrame>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.title}>
            {TERMS_PROMPT_COPY.title}
          </Text>
          <Text style={styles.body}>{TERMS_PROMPT_COPY.body}</Text>
          <View style={styles.links}>
            <Text
              accessibilityRole="link"
              style={styles.link}
              onPress={() => void WebBrowser.openBrowserAsync(TERMS_LINK.url)}
            >
              {TERMS_LINK.label}
            </Text>
            <Text
              accessibilityRole="link"
              style={styles.link}
              onPress={() => void WebBrowser.openBrowserAsync(PRIVACY_LINK.url)}
            >
              {PRIVACY_LINK.label}
            </Text>
          </View>
          <Checkbox
            testID="terms-checkbox"
            checked={accepted}
            disabled={busy}
            onCheckedChange={(next) => {
              setAccepted(next);
              setFailure(null);
            }}
          >
            {LEGAL_ACCEPTANCE_LABEL}
          </Checkbox>
          <Button
            wide
            variant="main"
            label={TERMS_PROMPT_COPY.cta}
            pending={agreeing}
            unmet={accepted ? null : TERMS_PROMPT_COPY.untickedWord}
            onPress={() => void agree()}
          />
        </View>
        <View style={styles.leave}>
          <Button
            label={TERMS_PROMPT_COPY.signOut}
            pending={leaving}
            onPress={() => void out()}
          />
          <Button
            variant="quietDanger"
            label={ACCOUNT_PAGE_WORDS.deleteAccount}
            pending={busy}
            onPress={deleting.ask}
          />
        </View>
        {deleting.dialog}
      </ScrollView>
    </GateFrame>
  );
}

const styles = StyleSheet.create({
  content: { gap: space[4], paddingHorizontal: size.screenInset },
  card: {
    gap: space[4],
    padding: size.panePad,
    borderRadius: radius.pane,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.pane,
  },
  title: { ...text("heading"), color: color.text },
  body: { ...text("body"), color: color.textMuted },
  links: { flexDirection: "row", gap: space[4] },
  link: {
    ...text("label", "semibold"),
    color: color.textMuted,
    textDecorationLine: "underline",
  },
  leave: { flexDirection: "row", justifyContent: "center", gap: space[2] },
});
