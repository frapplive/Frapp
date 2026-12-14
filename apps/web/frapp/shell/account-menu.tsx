"use client";

import { useState } from "react";
import {
  Circle,
  LogOut,
  Palette,
  Pencil,
  SlidersHorizontal,
  Sparkles,
  Undo2,
  User,
} from "lucide-react";
import { useCurrentUser, useMemberAvatarPaint } from "@repo/hooks";
import { MEMBER_STATUS_LABEL } from "@repo/hooks/member-status";
import { OWN_PROFILE_WORDS } from "@repo/hooks/own-profile";
import {
  PREVIEW_WORDS,
  SHELL_WORDS,
  TERMS_PROMPT_COPY,
} from "@repo/validation";
import { signOutCurrentSession } from "@/lib/auth/session";
import { useWhatsNewUnread } from "@/lib/whats-new";
import { StatusDialog } from "../profile/status-dialog";
import { SIGN_IN_PATH } from "../routes";
import { cn } from "../ui/cn";
import { Face } from "../ui/face";
import { FOCUS_CLASS } from "../ui/focus";
import { Menu, type MenuEntry } from "../ui/menu";
import { toast } from "../ui/toast";
import { useConfirmDropUploads } from "./confirm-drop-uploads";
import { UnreadDot } from "./count";
import { ownStatusEntries, useOwnStatus } from "./own-status";
import { PAGE_PATHS } from "./pages";
import { usePrefetchPages } from "./use-prefetch-pages";
import { useLeavePreview } from "./use-leave-preview";

export const ACCOUNT_MENU_WORDS = {
  /** Under What's new while an entry waits to be read. */
  whatsNewUnread: "New since you last looked",
} as const;

const ACCOUNT_BUTTON_CLASS =
  "fr:flex fr:w-full fr:min-w-0 fr:cursor-pointer fr:items-center fr:gap-2.5 fr:rounded-control fr:border-0 fr:bg-transparent fr:p-2 fr:text-left fr:text-text fr:hover:bg-fill-hover fr:data-[state=open]:bg-fill-active";

const ACCOUNT_RAIL_BUTTON_CLASS =
  "fr:cursor-pointer fr:rounded-full fr:border-0 fr:bg-transparent fr:p-0";

/**
 * Your own menu at the foot of the sidebar (R10MenuB, "yours only"): your
 * status, Set a custom status (#7898 row 8, in the words of the status
 * pill's menu on your Profile), your Profile, your Settings and Appearance, then What's new and
 * Sign out.
 * The chapter's things are not here: they open from the chapter's name
 * (Paul, 2026-11-30, 11:36 AM).
 *
 * The row shows who is signed in and their status in words. The menu is
 * headed by your name and sign-in address, never by a title. An account
 * previewing the new Frapp also has the way back to the current one here,
 * last; that row goes with the preview switch at the flip.
 */
export function AccountMenu({
  form,
  onOpen,
}: {
  form: "full" | "rail";
  /** Opens one of your pages, by its address. */
  onOpen: (path: string) => void;
}) {
  const { confirmDrop, dialog: dropDialog } = useConfirmDropUploads();
  const whatsNewUnread = useWhatsNewUnread();
  const user = useCurrentUser().data as
    | {
        id?: string;
        display_name?: string | null;
        email?: string | null;
        avatar_url?: string | null;
      }
    | undefined;
  const { status, away, line: statusLine, setStatus } = useOwnStatus();
  const paint = useMemberAvatarPaint();
  const preview = useLeavePreview();
  const prefetch = usePrefetchPages();
  const [editingLine, setEditingLine] = useState(false);

  const name = user?.display_name ?? "";

  const signOut = () => {
    // Bulk upload's batch ends with the account: ask first (#3499).
    void confirmDrop("sign-out").then((agreed) => {
      if (!agreed) return;
      void signOutCurrentSession().then(
        () => window.location.assign(SIGN_IN_PATH),
        () => toast({ line: TERMS_PROMPT_COPY.signOutFailed }),
      );
    });
  };

  const entries: MenuEntry[] = [
    ...(status
      ? [
          {
            label: MEMBER_STATUS_LABEL[status],
            icon: <Circle aria-hidden="true" />,
            onSelect: () => undefined,
            submenu: ownStatusEntries(status, setStatus),
          } satisfies MenuEntry,
          {
            label: OWN_PROFILE_WORDS.customStatus,
            icon: <Pencil aria-hidden="true" />,
            onSelect: () => setEditingLine(true),
          } satisfies MenuEntry,
        ]
      : []),
    {
      label: SHELL_WORDS.profile,
      icon: <User aria-hidden="true" />,
      onSelect: () => onOpen(PAGE_PATHS.profile),
    },
    {
      label: SHELL_WORDS.settings,
      icon: <SlidersHorizontal aria-hidden="true" />,
      onSelect: () => onOpen(PAGE_PATHS.settings),
    },
    // Your corners and spacing (#6720). A row of its own until Settings'
    // window is built and holds the page (#6456).
    {
      label: SHELL_WORDS.appearance,
      icon: <Palette aria-hidden="true" />,
      onSelect: () => onOpen(PAGE_PATHS.appearance),
    },
    "separator",
    {
      label: SHELL_WORDS.whatsNew,
      icon: <Sparkles aria-hidden="true" />,
      // Entries this browser stood down from showing (`WhatsNewHost`).
      detail: whatsNewUnread ? ACCOUNT_MENU_WORDS.whatsNewUnread : undefined,
      trailing: whatsNewUnread ? <UnreadDot /> : undefined,
      onSelect: () => onOpen(PAGE_PATHS.whatsNew),
    },
    {
      label: SHELL_WORDS.signOut,
      icon: <LogOut aria-hidden="true" />,
      onSelect: signOut,
    },
    ...(preview.on
      ? [
          "separator" as const,
          {
            label: PREVIEW_WORDS.leave,
            icon: <Undo2 aria-hidden="true" />,
            disabled: preview.leaving,
            onSelect: preview.leave,
          } satisfies MenuEntry,
        ]
      : []),
  ];

  // The full row draws your face at full strength with your status in a
  // word under your name (R10MenuB, R9bStatus). The rail has no room for
  // the word, so there the face dims (#6680).
  const face = (dim: boolean) => (
    <Face
      name={name || null}
      src={user?.avatar_url}
      tint={user?.id ? paint(user.id, null) : null}
      size="medium"
      away={dim ? away : null}
    />
  );
  const label = name ? `${name}, your menu` : "Your menu";
  // A button's name replaces what is inside it, so both forms carry the
  // word themselves: "Jordan Hale, Idle, your menu".
  const buttonLabel = away
    ? name
      ? `${name}, ${away}, your menu`
      : `Your menu, ${away}`
    : label;

  return (
    <>
      {dropDialog}
      <StatusDialog open={editingLine} onOpenChange={setEditingLine} />
      <Menu
        label={label}
        align="start"
        side="top"
        entries={entries}
        // Settings and Appearance are fetched as the menu opens, so the row
        // opens them without waiting on the web server (#7605).
        onOpenChange={(opened) => {
          if (opened) prefetch([PAGE_PATHS.settings, PAGE_PATHS.appearance]);
        }}
        head={
          <div className="fr:min-w-0">
            <p className="fr:truncate fr:text-label fr:font-semibold">{name}</p>
            {user?.email ? (
              <p className="fr:truncate fr:text-small fr:text-text-faint">
                {user.email}
              </p>
            ) : null}
          </div>
        }
        trigger={
          form === "rail" ? (
            <button
              type="button"
              aria-label={buttonLabel}
              className={cn(ACCOUNT_RAIL_BUTTON_CLASS, FOCUS_CLASS)}
            >
              {face(true)}
            </button>
          ) : (
            <button
              type="button"
              aria-label={buttonLabel}
              className={cn(ACCOUNT_BUTTON_CLASS, FOCUS_CLASS)}
            >
              {face(false)}
              <span className="fr:min-w-0 fr:flex-1">
                <span className="fr:block fr:truncate fr:text-body fr:font-semibold">
                  {name}
                </span>
                <span className="fr:block fr:truncate fr:text-meta fr:text-text-muted">
                  {statusLine}
                </span>
              </span>
            </button>
          )
        }
      />
    </>
  );
}
