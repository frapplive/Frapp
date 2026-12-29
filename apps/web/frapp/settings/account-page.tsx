"use client";

import { useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { UserIdentity } from "@supabase/supabase-js";
import {
  ACCOUNT_PAGE_WORDS,
  SIGN_IN_LINK_COPY,
  isLinkableSignInMethod,
  linkedStatusLabel,
  loadSignInMethods,
  signInMethodLabel,
  signInMethodsQueryKey,
  type LinkableSignInMethodKey,
  type SignInMethod,
  type SignInMethodKey,
} from "@repo/hooks";
import { settingMark } from "@repo/hooks/settings-search";
import { onFirstTry } from "@repo/hooks/first-try";
import { useContactEmails } from "@repo/hooks/use-contact-email";
import { useCouncilEmailComing } from "@repo/hooks/use-council-officers";
import { describeIdentityLinkError } from "@repo/hooks/auth-error-copy";
import { CONTROL_WORDS, TERMS_PROMPT_COPY } from "@repo/validation";
import { startWebLink } from "@/lib/auth/link-identity";
import { desktopBridge } from "@/lib/desktop/bridge";
import { useSignInLinkReturn } from "@/lib/linked-apps/returns";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { useLeaveAccount } from "../gate/use-leave-account";
import { useConfirmDropUploads } from "../shell/confirm-drop-uploads";
import { BrandMark } from "@repo/ui/web/brand-mark";
import { Button } from "@repo/ui/web/button";
import { Dialog } from "@repo/ui/web/dialog";
import { MoreMenu } from "@repo/ui/web/menu";
import { Group } from "@repo/ui/web/group";
import { Row, RowValue } from "@repo/ui/web/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/web/skeleton";
import { StatusSymbol } from "@repo/ui/web/word-mark";
import { Symbol } from "@repo/ui/web/symbol";
import { errorToast, toast } from "@repo/ui/web/toast";
import { TwoColumns } from "../ui/two-columns";
import { ContactEmails } from "./contact-email";
import { CouncilEmailSwitch } from "./council-email";

/**
 * Settings › Account in the new Frapp (3F3, #7445; R15Settings): how you
 * sign in, each way with its mark, then the emails you share (#8944)
 * and the two ways out, Sign out and Delete account. (My invoices was taken out with dues, Paul 2026-12-14, #7928.)
 *
 * Google and Apple link and unlink here (#2223), as GitHub's sign-in
 * methods and Google's "Ways you sign in" do: Link on one you haven't added
 * goes through the provider and comes back here; Unlink sits behind the ⋯
 * and is offered only while another way in is left. Delete account keeps
 * today's words (`DELETE_ACCOUNT_WORDS`): the board's are a placeholder,
 * and words about deleting data are Paul's to set.
 *
 * The phone's page is `apps/mobile/frapp/settings/account-screen.tsx`.
 */
export function AccountPage() {
  // Each part waits for the ones over it, so nothing drawn moves.
  const methods = useSignInMethods();
  const methodsComing = onFirstTry(methods);
  const { coming: emailsComing } = useContactEmails();
  const switchComing = useCouncilEmailComing();
  return (
    <TwoColumns
      coming={methodsComing}
      first={
        <section
          {...settingMark("sign-in")}
          className="fr:flex fr:flex-col fr:gap-1"
        >
          <SectionHeader title={ACCOUNT_PAGE_WORDS.signIn} />
          <SignInMethods methods={methods} />
        </section>
      }
      side={
        <>
          <section
            {...settingMark("contact-emails")}
            className="fr:flex fr:flex-col fr:gap-1"
          >
            <ContactEmails />
            {emailsComing ? null : <CouncilEmailSwitch />}
          </section>
          {emailsComing || switchComing ? null : (
            <section className="fr:flex fr:flex-col fr:gap-1">
              <SectionHeader title={ACCOUNT_PAGE_WORDS.session} />
              <SessionRows />
            </section>
          )}
        </>
      }
    />
  );
}

const MARKS: Readonly<Record<SignInMethodKey, ReactNode>> = {
  email: <Symbol name="email" size="regular" className="fr:text-text" />,
  google: <BrandMark name="google" />,
  apple: <BrandMark name="apple" />,
};

const useSignInMethods = () =>
  useQuery({
    queryKey: signInMethodsQueryKey,
    queryFn: () =>
      loadSignInMethods<UserIdentity>(createSupabaseBrowserClient().auth),
    staleTime: 60_000,
  });

function SignInMethods({
  methods,
}: {
  methods: ReturnType<typeof useSignInMethods>;
}) {
  // How a Link round trip ended, said once (`lib/linked-apps/returns.ts`).
  useSignInLinkReturn(({ label, failure }) =>
    (failure ? errorToast : toast)({
      line: failure
        ? `${SIGN_IN_LINK_COPY.linkFailedTitle(label)}. ${describeIdentityLinkError({ code: failure }, label)}`
        : SIGN_IN_LINK_COPY.linked(label),
      track: "account-page: link failed title",
    }),
  );
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<LinkableSignInMethodKey | null>(null);
  const [asking, setAsking] = useState<SignInMethod<UserIdentity> | null>(null);
  const [open, setOpen] = useState(false);
  // The desktop app can't show Google's or Apple's page (both refuse
  // embedded windows), so Link is held there with the reason.
  const onDesktop = desktopBridge() !== null;

  async function link(provider: LinkableSignInMethodKey) {
    const label = signInMethodLabel(provider);
    setBusy(provider);
    let failure: unknown;
    try {
      const { error } = await startWebLink(
        createSupabaseBrowserClient(),
        provider,
        window.location.origin,
      );
      // Without an error the page is on its way to the provider.
      if (!error) return;
      failure = error;
    } catch (error) {
      failure = error;
    }
    setBusy(null);
    errorToast({
      line: `${SIGN_IN_LINK_COPY.linkFailedTitle(label)}. ${describeIdentityLinkError(failure, label)}`,
      track: "account-page: link failed title",
    });
  }

  async function unlink(method: SignInMethod<UserIdentity>) {
    if (!isLinkableSignInMethod(method.key) || !method.identity) return;
    setBusy(method.key);
    try {
      const { error } = await createSupabaseBrowserClient().auth.unlinkIdentity(
        method.identity,
      );
      if (error) throw error;
      toast({
        line: SIGN_IN_LINK_COPY.unlinked(method.label),
        track: "account-page: unlinked",
      });
    } catch (error) {
      errorToast({
        line: `${SIGN_IN_LINK_COPY.unlinkFailedTitle(method.label)}. ${describeIdentityLinkError(error, method.label)}`,
        track: "account-page: unlink failed title",
      });
    } finally {
      setBusy(null);
      // Either way the account's identities are what GoTrue says now.
      void queryClient.invalidateQueries({ queryKey: signInMethodsQueryKey });
    }
  }

  if (methods.isPending) {
    return (
      <Skeleton label={ACCOUNT_PAGE_WORDS.signIn}>
        <Group>
          <SkeletonRow lead="none" size="compact" />
          <SkeletonRow lead="none" size="compact" />
          <SkeletonRow lead="none" size="compact" />
        </Group>
      </Skeleton>
    );
  }
  if (methods.isError) {
    return (
      <ErrorCard
        title={ACCOUNT_PAGE_WORDS.signInLoadFailed}
        error={methods.error}
        onRetry={() => void methods.refetch()}
        retrying={methods.isFetching}
      />
    );
  }
  return (
    <>
      <Group>
        {methods.data.map((method) => (
          <Row
            key={method.key}
            size="compact"
            lead={MARKS[method.key]}
            title={method.label}
            trailingFolds
            trailing={
              <>
                {method.identity ? <RowValue>{method.detail}</RowValue> : null}
                {method.identity ? (
                  <StatusSymbol
                    status="done"
                    word={linkedStatusLabel(method.tone)}
                  />
                ) : null}
                {method.canLink && isLinkableSignInMethod(method.key) ? (
                  <Button
                    label={SIGN_IN_LINK_COPY.link}
                    size="small"
                    says={`${SIGN_IN_LINK_COPY.link} ${method.label}`}
                    unmet={
                      onDesktop ? SIGN_IN_LINK_COPY.desktopLinkReason : null
                    }
                    pending={busy === method.key}
                    disabled={busy !== null && busy !== method.key}
                    onClick={() => {
                      if (isLinkableSignInMethod(method.key)) {
                        void link(method.key);
                      }
                    }}
                  />
                ) : null}
                {method.canUnlink ? (
                  <MoreMenu
                    size="small"
                    label={ACCOUNT_PAGE_WORDS.more(method.label)}
                    entries={[
                      {
                        label: SIGN_IN_LINK_COPY.unlink,
                        icon: "unlink",
                        danger: true,
                        disabled: busy !== null,
                        onSelect: () => {
                          setAsking(method);
                          setOpen(true);
                        },
                      },
                    ]}
                  />
                ) : null}
              </>
            }
          />
        ))}
      </Group>
      <Dialog
        track="account-page: unlink title"
        open={open}
        onOpenChange={setOpen}
        title={SIGN_IN_LINK_COPY.unlinkTitle(asking?.label ?? "")}
        line={SIGN_IN_LINK_COPY.unlinkBody(asking?.label ?? "")}
        actions={
          <>
            <Button
              label={CONTROL_WORDS.cancel}
              size="small"
              onClick={() => setOpen(false)}
            />
            <Button
              label={SIGN_IN_LINK_COPY.unlink}
              size="small"
              variant="danger"
              onClick={() => {
                setOpen(false);
                if (asking) void unlink(asking);
              }}
            />
          </>
        }
      />
    </>
  );
}

/**
 * Sign out, and Delete account in red. Signing out asks first only where
 * a bulk upload would be lost (#3499), as your menu's does; deleting asks
 * with today's words and what Bulk upload would drop, then signs out
 * (`useLeaveAccount`).
 */
function SessionRows() {
  const { confirmDrop, dialog: dropDialog } = useConfirmDropUploads();
  const leave = useLeaveAccount({
    onFailed: (line, signOutFailed) =>
      errorToast({
        line: signOutFailed ? TERMS_PROMPT_COPY.signOutFailed : line,
        track: "account-page: sign out failed",
      }),
  });
  const busy = leave.leaving !== null;
  const signOut = () => {
    void confirmDrop("sign-out").then((agreed) => {
      if (agreed) void leave.signOut();
    });
  };

  return (
    <>
      <Group>
        <Row
          size="compact"
          setting="sign-out"
          title={ACCOUNT_PAGE_WORDS.signOut}
          onOpen={busy ? undefined : signOut}
        />
        <Row
          size="compact"
          setting="delete-account"
          title={ACCOUNT_PAGE_WORDS.deleteAccount}
          danger
          onOpen={busy ? undefined : leave.askToDelete}
        />
      </Group>
      {leave.confirmDialog}
      {dropDialog}
    </>
  );
}
