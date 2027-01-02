import { failureLine } from "@repo/hooks/error-copy";
import { StyleSheet, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import type { UserIdentity } from "@supabase/supabase-js";
import {
  ACCOUNT_PAGE_WORDS,
  SIGN_IN_LINK_COPY,
  isLinkableSignInMethod,
  linkedStatusLabel,
  loadSignInMethods,
  settingsPageById,
  signInMethodsQueryKey,
} from "@repo/hooks";
import { TERMS_PROMPT_COPY } from "@repo/validation";
import { useAuthSession } from "@/lib/auth-session";
import { confirmDropUploads } from "@/lib/backwork/session";
import { useSignInMethodLinking } from "@/lib/settings/sign-in-link";
import { getSupabaseClient } from "@/lib/supabase";
import { color, space } from "@repo/theme/phone";
import { BrandMark } from "@repo/ui/phone/brand-mark";
import { Button } from "@repo/ui/phone/button";
import { Header } from "../ui/header";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";
import { StatusSymbol } from "@repo/ui/phone/word-mark";
import { Symbol } from "@repo/ui/phone/symbol";
import { errorToast } from "@repo/ui/phone/toast";
import { onFirstTry } from "@repo/hooks/first-try";
import { useContactEmails } from "@repo/hooks/use-contact-email";
import { useCouncilEmailComing } from "@repo/hooks/use-council-officers";
import { ContactEmailsGroup } from "./contact-email";
import { CouncilEmailSwitch } from "./council-email";
import { useDeleteAccountDialog } from "./delete-account-dialog";
import { SETTINGS_LIST_TITLES } from "./settings-list";

/**
 * Settings › Account on the phone (3F3, #7445; R15Settings, "Account on the
 * phone"): the same rows in the same order and words as web's page. How
 * you sign in, each way with its mark: a green check where it is set up,
 * Link where it can be added, and Unlink on one that can be taken away, only while another way in is left
 * (`canUnlink`). Then the emails you share (#8944) and the two ways
 * out, Sign out and Delete account, which asks first.
 * (My invoices was taken out with dues, Paul 2026-12-14, #7928.)
 */
export function AccountScreen() {
  const { signOut } = useAuthSession();
  // Each part waits for the ones over it, so nothing drawn moves.
  const signIn = useSignInMethods();
  const signInComing = onFirstTry(signIn);
  const { coming: emailsComing } = useContactEmails();
  const switchComing = useCouncilEmailComing();

  const out = () =>
    signOut().catch((error: unknown) =>
      errorToast({
        line: failureLine(error, TERMS_PROMPT_COPY.signOutFailed),
        track: "account-screen: sign out failed",
      }),
    );

  const deleting = useDeleteAccountDialog({ onDeleted: out });

  return (
    <Screen
      bar={{ backTo: SETTINGS_LIST_TITLES.personal }}

      header={<Header title={settingsPageById("account").title} />}
    >
      <View style={styles.groups}>
        <SignInGroup signIn={signIn} />
        {signInComing ? null : (
          <View style={styles.emails}>
            <ContactEmailsGroup />
            {emailsComing ? null : <CouncilEmailSwitch />}
          </View>
        )}
        {signInComing || emailsComing || switchComing ? null : (
          <View>
            <SectionHeader title={ACCOUNT_PAGE_WORDS.session} />
            <Group>
              <Row
                size="compact"
                setting="sign-out"
                title={ACCOUNT_PAGE_WORDS.signOut}
                onOpen={async () => {
                  if (await confirmDropUploads("sign-out")) await out();
                }}
              />
              <Row
                size="compact"
                danger
                setting="delete-account"
                title={ACCOUNT_PAGE_WORDS.deleteAccount}
                onOpen={deleting.ask}
              />
            </Group>
          </View>
        )}
      </View>
      {deleting.dialog}
    </Screen>
  );
}

const useSignInMethods = () =>
  useQuery({
    queryKey: signInMethodsQueryKey,
    queryFn: async () => {
      // No client is a build without Supabase settings: no account to read.
      const supabase = getSupabaseClient();
      return supabase ? loadSignInMethods<UserIdentity>(supabase.auth) : [];
    },
    staleTime: 60_000,
  });

/**
 * Sign in: email and password, Apple and Google, as the account has them
 * (`loadSignInMethods`). Link and Unlink go through the system's sign-in
 * sheet (`useSignInMethodLinking`), which asks before an unlink.
 */
function SignInGroup({
  signIn,
}: {
  signIn: ReturnType<typeof useSignInMethods>;
}) {
  const linking = useSignInMethodLinking();
  if (!signIn.data) {
    return signIn.isError ? (
      <ErrorCard
        title={ACCOUNT_PAGE_WORDS.signInLoadFailed}
        error={signIn.error}
        retrying={signIn.isFetching}
        onRetry={() => void signIn.refetch()}
      />
    ) : (
      <View>
        <SectionHeader title={ACCOUNT_PAGE_WORDS.signIn} />
        <Skeleton label={ACCOUNT_PAGE_WORDS.signIn}>
          <Group>
            <SkeletonRow lead="none" size="compact" />
            <SkeletonRow lead="none" size="compact" />
            <SkeletonRow lead="none" size="compact" />
          </Group>
        </Skeleton>
      </View>
    );
  }
  if (signIn.data.length === 0) return null;
  return (
    <View>
      <SectionHeader title={ACCOUNT_PAGE_WORDS.signIn} />
      <Group setting="sign-in">
        {signIn.data.map((method) => {
          const connected = method.tone === "connected";
          const linkable = isLinkableSignInMethod(method.key);
          return (
            <Row
              key={method.key}
              size={connected ? "large" : "base"}
              lead={
                method.key === "email" ? (
                  <Symbol name="email" tint={color.textMuted} />
                ) : (
                  <BrandMark name={method.key} />
                )
              }
              title={method.label}
              meta={connected ? method.detail : undefined}
              label={`${method.label}, ${linkedStatusLabel(method.tone)}${
                connected && method.detail ? `, ${method.detail}` : ""
              }`}
              trailing={
                linkable && method.canLink ? (
                  <Button
                    size="small"
                    label={SIGN_IN_LINK_COPY.link}
                    says={`${SIGN_IN_LINK_COPY.link} ${method.label}`}
                    pending={linking.busy !== null}
                    onPress={() => {
                      if (isLinkableSignInMethod(method.key)) {
                        void linking.link(method.key);
                      }
                    }}
                  />
                ) : connected ? (
                  <View style={styles.connected}>
                    <StatusSymbol
                      status="done"
                      word={linkedStatusLabel(method.tone)}
                    />
                    {linkable && method.canUnlink ? (
                      <Button
                        size="small"
                        label={SIGN_IN_LINK_COPY.unlink}
                        says={`${SIGN_IN_LINK_COPY.unlink} ${method.label}`}
                        pending={linking.busy !== null}
                        onPress={() => void linking.confirmUnlink(method)}
                      />
                    ) : null}
                  </View>
                ) : undefined
              }
            />
          );
        })}
      </Group>
    </View>
  );
}

const styles = StyleSheet.create({
  emails: { gap: space[1] },
  groups: { gap: space[4] },
  connected: { flexDirection: "row", alignItems: "center", gap: space[3] },
});
