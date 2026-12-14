"use client";

import { ChevronLeft, ChevronRight, Mail, Unlink } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { UserIdentity } from "@supabase/supabase-js";
import {
  ACCOUNT_PAGE_WORDS,
  SIGN_IN_LINK_COPY,
  isLinkableSignInMethod,
  isSettingListed,
  linkedStatusLabel,
  loadSignInMethods,
  settingEntryById,
  settingsPageById,
  signInMethodLabel,
  signInMethodsQueryKey,
  type LinkableSignInMethodKey,
  type SettingsPageView,
  type SettingsPagesContext,
  type SignInMethod,
  type SignInMethodKey,
} from "@repo/hooks";
import { settingMark } from "@repo/hooks/settings-search";
import { describeIdentityLinkError } from "@repo/hooks/auth-error-copy";
import {
  CONTROL_WORDS,
  NEW_FRAPP_ROW_WORDS,
  TERMS_PROMPT_COPY,
} from "@repo/validation";
import { startWebLink } from "@/lib/auth/link-identity";
import { desktopBridge } from "@/lib/desktop/bridge";
import { useSignInLinkReturn } from "@/lib/linked-apps/returns";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { useLeaveAccount } from "../gate/use-leave-account";
import { useConfirmDropUploads } from "../shell/confirm-drop-uploads";
import { useLeavePreview } from "../shell/use-leave-preview";
import { BrandMark } from "../ui/brand-marks";
import { Button } from "../ui/button";
import { Chip } from "../ui/chip";
import { Dialog } from "../ui/dialog";
import { MoreMenu } from "../ui/menu";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { StatusSymbol } from "../ui/status-symbol";
import { Switch } from "../ui/switch";
import { toast } from "../ui/toast";
import { MyInvoices } from "./my-invoices";
import { RowValue } from "./notifications-page";

/**
 * Settings › Account in the new Frapp (3F3, #7445; R15Settings): how you
 * sign in, each way with its mark, then the two ways out, Sign out and
 * Delete account; the New Frapp switch while the preview runs; and My
 * invoices where a chapter's dues are on (hidden for the beta).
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
export function AccountPage({
  context,
  view,
}: {
  context: SettingsPagesContext;
  view?: SettingsPageView;
  item?: string;
}) {
  const invoices = settingEntryById("my-invoices");
  const showInvoices =
    !!invoices && isSettingListed(invoices, { ...context, platform: "web" });
  const [openList, setOpenList] = useState(
    view === "my-invoices" && showInvoices,
  );
  if (openList && showInvoices) {
    return (
      <section className="fr:flex fr:flex-col fr:gap-4">
        <div>
          <LinkButton
            onClick={() => setOpenList(false)}
            className="fr:inline-flex fr:items-center"
          >
            <ChevronLeft aria-hidden="true" className="fr:size-icon-small" />
            {settingsPageById("account").title}
          </LinkButton>
        </div>
        <MyInvoices />
      </section>
    );
  }
  return (
    <div className="fr:flex fr:flex-col fr:gap-6">
      <section
        {...settingMark("sign-in")}
        className="fr:flex fr:flex-col fr:gap-1"
      >
        <SectionHeader title={ACCOUNT_PAGE_WORDS.signIn} />
        <SignInMethods />
      </section>
      <section className="fr:flex fr:flex-col fr:gap-1">
        <SectionHeader title={ACCOUNT_PAGE_WORDS.session} />
        <SessionRows />
      </section>
      <NewFrappRow />
      {showInvoices ? (
        <Group>
          <Row
            size="compact"
            setting="my-invoices"
            title={ACCOUNT_PAGE_WORDS.invoices}
            onOpen={() => setOpenList(true)}
            trailing={
              <ChevronRight
                aria-hidden="true"
                className="fr:size-icon-small fr:text-text-faint"
              />
            }
          />
        </Group>
      ) : null}
    </div>
  );
}

const MARKS: Readonly<Record<SignInMethodKey, ReactNode>> = {
  email: (
    <Mail
      aria-hidden="true"
      className="fr:size-icon fr:shrink-0 fr:text-text"
    />
  ),
  google: <BrandMark name="google" />,
  apple: <BrandMark name="apple" />,
};

function SignInMethods() {
  // How a Link round trip ended, said once (`lib/linked-apps/returns.ts`).
  useSignInLinkReturn(({ label, failure }) =>
    toast({
      line: failure
        ? `${SIGN_IN_LINK_COPY.linkFailedTitle(label)}. ${describeIdentityLinkError({ code: failure }, label)}`
        : SIGN_IN_LINK_COPY.linked(label),
    }),
  );
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<LinkableSignInMethodKey | null>(null);
  const [asking, setAsking] = useState<SignInMethod<UserIdentity> | null>(null);
  const [open, setOpen] = useState(false);
  const methods = useQuery({
    queryKey: signInMethodsQueryKey,
    queryFn: () =>
      loadSignInMethods<UserIdentity>(createSupabaseBrowserClient().auth),
    staleTime: 60_000,
  });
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
    toast({
      line: `${SIGN_IN_LINK_COPY.linkFailedTitle(label)}. ${describeIdentityLinkError(failure, label)}`,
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
      toast({ line: SIGN_IN_LINK_COPY.unlinked(method.label) });
    } catch (error) {
      toast({
        line: `${SIGN_IN_LINK_COPY.unlinkFailedTitle(method.label)}. ${describeIdentityLinkError(error, method.label)}`,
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
                    size="small"
                    aria-label={`${SIGN_IN_LINK_COPY.link} ${method.label}`}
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
                  >
                    {SIGN_IN_LINK_COPY.link}
                  </Button>
                ) : null}
                {method.canUnlink ? (
                  <MoreMenu
                    size="small"
                    label={ACCOUNT_PAGE_WORDS.more(method.label)}
                    entries={[
                      {
                        label: SIGN_IN_LINK_COPY.unlink,
                        icon: <Unlink aria-hidden="true" />,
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
        open={open}
        onOpenChange={setOpen}
        title={SIGN_IN_LINK_COPY.unlinkTitle(asking?.label ?? "")}
        line={SIGN_IN_LINK_COPY.unlinkBody(asking?.label ?? "")}
        actions={
          <>
            <Button size="small" onClick={() => setOpen(false)}>
              {CONTROL_WORDS.cancel}
            </Button>
            <Button
              size="small"
              variant="danger"
              onClick={() => {
                setOpen(false);
                if (asking) void unlink(asking);
              }}
            >
              {SIGN_IN_LINK_COPY.unlink}
            </Button>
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
      toast({ line: signOutFailed ? TERMS_PROMPT_COPY.signOutFailed : line }),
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
          title={
            <span className="fr:text-bad">
              {ACCOUNT_PAGE_WORDS.deleteAccount}
            </span>
          }
          onOpen={busy ? undefined : leave.askToDelete}
        />
      </Group>
      {leave.confirmDialog}
      {dropDialog}
    </>
  );
}

/**
 * New Frapp (Beta): on, since this page is only seen in it. Turning it off
 * leaves the preview the way your menu's "Back to the current Frapp" does.
 * Goes with the preview switch at the flip.
 */
function NewFrappRow() {
  const preview = useLeavePreview();
  if (!preview.on) return null;
  return (
    <Group>
      <Row
        size="compact"
        title={
          <span className="fr:inline-flex fr:items-center fr:gap-2">
            {NEW_FRAPP_ROW_WORDS.label}
            <Chip>{NEW_FRAPP_ROW_WORDS.beta}</Chip>
          </span>
        }
        trailing={
          <Switch
            label={NEW_FRAPP_ROW_WORDS.label}
            checked
            disabled={preview.leaving}
            onCheckedChange={(next) => {
              if (!next) preview.leave();
            }}
          />
        }
      />
    </Group>
  );
}
