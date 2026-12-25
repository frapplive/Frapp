import { failureLine } from "@repo/hooks/error-copy";
import { useState } from "react";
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
  type SignInMethod,
} from "@repo/hooks";
import { TERMS_PROMPT_COPY } from "@repo/validation";
import { useAuthSession } from "@/lib/auth-session";
import { useSignInMethodLinking } from "@/lib/settings/sign-in-link";
import { getSupabaseClient } from "@/lib/supabase";
import { color, space } from "@repo/theme/phone";
import { BrandMark } from "../ui/brand-marks";
import { Button } from "../ui/button";
import { Header } from "../ui/header";
import { MenuSheet } from "../ui/menu";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "../ui/section-header";
import { ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { StatusSymbol } from "../ui/status-symbol";
import { Symbol } from "../ui/symbol";
import { errorToast } from "../ui/toast";
import { ContactEmailsGroup } from "./contact-email";
import { CouncilEmailSwitch } from "./council-email";
import { useDeleteAccountDialog } from "./delete-account-dialog";
import { SETTINGS_LIST_TITLES } from "./settings-list";

type Method = SignInMethod<UserIdentity>;

/**
 * Settings › Account on the phone (3F3, #7445; R15Settings, "Account on the
 * phone"): the same rows in the same order and words as web's page. How
 * you sign in, each way with its mark: a green check where it is set up,
 * Link where it can be added, and a press on one that can be taken away
 * opens a sheet with Unlink, offered only while another way in is left
 * (`canUnlink`). Then the emails you share (#8944) and the two ways
 * out, Sign out and Delete account, which asks first.
 * (My invoices was taken out with dues, Paul 2026-12-14, #7928.)
 */
export function AccountScreen() {
  const { signOut } = useAuthSession();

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
      header={
        <Header
          lead="back"
          backTo={SETTINGS_LIST_TITLES.personal}
          title={settingsPageById("account").title}
        />
      }
    >
      <View style={styles.groups}>
        <SignInGroup />
        <View style={styles.emails}>
          <ContactEmailsGroup />
          <CouncilEmailSwitch />
        </View>
        <View>
          <SectionHeader title={ACCOUNT_PAGE_WORDS.session} />
          <Group>
            <Row
              size="compact"
              setting="sign-out"
              title={ACCOUNT_PAGE_WORDS.signOut}
              onOpen={() => void out()}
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
      </View>
      {deleting.dialog}
    </Screen>
  );
}

/**
 * Sign in: email and password, Apple and Google, as the account has them
 * (`loadSignInMethods`). Link and Unlink go through the system's sign-in
 * sheet (`useSignInMethodLinking`), which asks before an unlink.
 */
function SignInGroup() {
  const linking = useSignInMethodLinking();
  const [unlinking, setUnlinking] = useState<Method | null>(null);
  const signIn = useQuery({
    queryKey: signInMethodsQueryKey,
    queryFn: async () => {
      // No client is a build without Supabase settings: no account to read.
      const supabase = getSupabaseClient();
      return supabase ? loadSignInMethods<UserIdentity>(supabase.auth) : [];
    },
    staleTime: 60_000,
  });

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
              onOpen={
                linkable && method.canUnlink
                  ? () => setUnlinking(method)
                  : undefined
              }
              trailing={
                linkable && method.canLink ? (
                  <Button
                    size="small"
                    label={SIGN_IN_LINK_COPY.link}
                    accessibilityLabel={`${SIGN_IN_LINK_COPY.link} ${method.label}`}
                    pending={linking.busy === method.key}
                    onPress={() => {
                      if (isLinkableSignInMethod(method.key)) {
                        void linking.link(method.key);
                      }
                    }}
                  />
                ) : connected ? (
                  <StatusSymbol
                    status="done"
                    word={linkedStatusLabel(method.tone)}
                  />
                ) : undefined
              }
            />
          );
        })}
      </Group>
      <MenuSheet
        track="account-screen: unlinking label"
        open={unlinking !== null}
        onClose={() => setUnlinking(null)}
        title={unlinking?.label}
        label={unlinking?.label ?? ACCOUNT_PAGE_WORDS.signIn}
        entries={
          unlinking
            ? [
                {
                  label: SIGN_IN_LINK_COPY.unlink,
                  icon: "close",
                  danger: true,
                  disabled: linking.busy !== null,
                  onSelect: () => void linking.confirmUnlink(unlinking),
                },
              ]
            : []
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  emails: { gap: space[1] },
  groups: { gap: space[4] },
});
