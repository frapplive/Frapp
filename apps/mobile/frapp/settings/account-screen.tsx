import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import type { UserIdentity } from "@supabase/supabase-js";
import {
  ACCOUNT_PAGE_WORDS,
  SETTINGS_SEARCH_COPY,
  SIGN_IN_LINK_COPY,
  isLinkableSignInMethod,
  isSettingListed,
  linkedStatusLabel,
  loadSignInMethods,
  settingEntryById,
  settingsPageById,
  signInMethodsQueryKey,
  useDeleteAccount,
  useSettingsPages,
  type SignInMethod,
} from "@repo/hooks";
import {
  DELETE_ACCOUNT_WORDS,
  NEW_FRAPP_ROW_WORDS,
  TERMS_PROMPT_COPY,
} from "@repo/validation";
import { useAuthSession } from "@/lib/auth-session";
import { openSetting } from "@/lib/settings/settings-search";
import { useSignInMethodLinking } from "@/lib/settings/sign-in-link";
import { getSupabaseClient } from "@/lib/supabase";
import { useIsCouncil } from "@/lib/tenant-kind";
import { useLeavePreview } from "../shell/use-leave-preview";
import { color, space } from "../theme";
import { BrandMark } from "../ui/brand-marks";
import { Button } from "../ui/button";
import { Chip } from "../ui/chip";
import { Dialog } from "../ui/dialog";
import { Header } from "../ui/header";
import { MenuSheet } from "../ui/menu";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "../ui/section-header";
import { ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { StatusSymbol } from "../ui/status-symbol";
import { Switch } from "../ui/switch";
import { Symbol } from "../ui/symbol";
import { toast } from "../ui/toast";
import { SETTINGS_LIST_TITLES } from "./settings-list";

type Method = SignInMethod<UserIdentity>;

/**
 * Settings › Account on the phone (3F3, #7445; R15Settings, "Account on the
 * phone"): the same rows in the same order and words as web's page. How
 * you sign in, each way with its mark: a green check where it is set up,
 * Link where it can be added, and a press on one that can be taken away
 * opens a sheet with Unlink, offered only while another way in is left
 * (`canUnlink`). Then the two ways out, Sign out and Delete account, which
 * asks first. Then the New Frapp switch, while the new Frapp is a preview,
 * and My invoices where dues are on.
 */
export function AccountScreen() {
  const router = useRouter();
  const { signOut } = useAuthSession();
  const deleteAccount = useDeleteAccount();
  const { leave, leaving } = useLeavePreview();
  const { context } = useSettingsPages("phone");
  const chapterFeatures = !useIsCouncil();
  const [deleting, setDeleting] = useState(false);
  const invoices = settingEntryById("my-invoices");
  const showInvoices = !!invoices && isSettingListed(invoices, context);

  const out = () =>
    signOut().catch(() => toast({ line: TERMS_PROMPT_COPY.signOutFailed }));

  async function confirmDelete() {
    try {
      // `mutateAsync`: the sign-out after it runs even if this screen has
      // gone (`lib/account/delete-account-prompt.ts` says why).
      await deleteAccount.mutateAsync();
      setDeleting(false);
      await out();
    } catch {
      toast({
        line: `${DELETE_ACCOUNT_WORDS.failedTitle}. ${DELETE_ACCOUNT_WORDS.failedLine}`,
      });
    }
  }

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
        <View>
          <SectionHeader title={ACCOUNT_PAGE_WORDS.session} />
          <Group>
            <Row
              size="compact"
              title={ACCOUNT_PAGE_WORDS.signOut}
              onOpen={() => void out()}
            />
            <Row
              size="compact"
              danger
              title={ACCOUNT_PAGE_WORDS.deleteAccount}
              onOpen={() => setDeleting(true)}
            />
          </Group>
        </View>
        <Group>
          <Row
            size="compact"
            title={NEW_FRAPP_ROW_WORDS.label}
            trailing={
              <View style={styles.trailing}>
                <Chip label={NEW_FRAPP_ROW_WORDS.beta} />
                <Switch
                  label={NEW_FRAPP_ROW_WORDS.label}
                  checked
                  disabled={leaving}
                  onCheckedChange={(on) => {
                    if (!on) leave();
                  }}
                />
              </View>
            }
          />
          {showInvoices && invoices ? (
            <Row
              size="compact"
              title={ACCOUNT_PAGE_WORDS.invoices}
              trailing={
                <Symbol name="open" size="small" tint={color.textFaint} />
              }
              // Where it lives today: My invoices has no page of its own in
              // the new Settings, so it opens there, never back here.
              onOpen={() =>
                openSetting(router, invoices, {
                  chapterFeatures,
                  onBrowserFailed: () =>
                    toast({ line: SETTINGS_SEARCH_COPY.browserFailed }),
                })
              }
            />
          ) : null}
        </Group>
      </View>
      <Dialog
        open={deleting}
        title={DELETE_ACCOUNT_WORDS.title}
        line={DELETE_ACCOUNT_WORDS.line}
        onClose={() => setDeleting(false)}
        actions={
          <>
            <Button
              size="base"
              label={DELETE_ACCOUNT_WORDS.cancel}
              onPress={() => setDeleting(false)}
            />
            <Button
              size="base"
              variant="danger"
              label={DELETE_ACCOUNT_WORDS.confirm}
              pending={deleteAccount.isPending}
              onPress={() => void confirmDelete()}
            />
          </>
        }
      />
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
      <Group>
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
                    size="base"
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
  groups: { gap: space[4] },
  trailing: { flexDirection: "row", alignItems: "center", gap: space[2] },
});
