"use client";

import {
  Circle,
  LogOut,
  SlidersHorizontal,
  Sparkles,
  SquareRoundCorner,
  Undo2,
  User,
} from "lucide-react";
import { usePathname } from "next/navigation";
import {
  newFrappFailureCopy,
  useCurrentUser,
  useMemberAvatarPaint,
  useNewFrappPreview,
  useOwnStatusAt,
  useSetNewFrappPreview,
  useUpdateUserSettings,
  useUserSettings,
} from "@repo/hooks";
import {
  MEMBER_STATUS_HINT,
  MEMBER_STATUS_LABEL,
  type MemberStatus,
} from "@repo/hooks/member-status";
import { SHAPE_SET_ORDER, shapeSets } from "@repo/theme/tokens";
import {
  SHAPE_SWITCH_WORDS,
  SHELL_WORDS,
  shapeSetDetail,
  TERMS_PROMPT_COPY,
} from "@repo/validation";
import { awayWordFor } from "@repo/hooks/presence-status";
import { signOutCurrentSession } from "@/lib/auth/session";
import { useWhatsNewUnread } from "@/lib/whats-new";
import { currentAppPathFor, writeNewFrappCookie } from "../preview.js";
import { SIGN_IN_PATH } from "../routes";
import { useShapeChoice } from "../shape-preview";
import { cn } from "../ui/cn";
import { Face } from "../ui/face";
import { FOCUS_CLASS } from "../ui/focus";
import { Menu, type MenuEntry } from "../ui/menu";
import { toast } from "../ui/toast";
import { UnreadDot } from "./count";

export const ACCOUNT_MENU_WORDS = {
  /** Leaves the preview. Goes with the preview switch, at the flip. */
  leavePreview: "Back to the current Frapp",
  statusFailed: "Your status didn't change. Check your connection.",
  /** Under What's new while an entry waits to be read. */
  whatsNewUnread: "New since you last looked",
} as const;

/** The statuses a member sets, in the order the current app lists them. */
const STATUSES: readonly MemberStatus[] = [
  "online",
  "idle",
  "dnd",
  "invisible",
];

const ACCOUNT_BUTTON_CLASS =
  "fr:flex fr:w-full fr:min-w-0 fr:cursor-pointer fr:items-center fr:gap-2.5 fr:rounded-control fr:border-0 fr:bg-transparent fr:p-2 fr:text-left fr:text-text fr:hover:bg-fill-hover fr:data-[state=open]:bg-fill-active";

const ACCOUNT_RAIL_BUTTON_CLASS =
  "fr:cursor-pointer fr:rounded-full fr:border-0 fr:bg-transparent fr:p-0";

/**
 * Your own menu at the foot of the sidebar (R10MenuB, "yours only"): your
 * status, your Profile and your Settings, then What's new and Sign out.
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
  const pathname = usePathname();
  const whatsNewUnread = useWhatsNewUnread();
  const user = useCurrentUser().data as
    | {
        id?: string;
        display_name?: string | null;
        email?: string | null;
        avatar_url?: string | null;
      }
    | undefined;
  const settings = useUserSettings();
  const own = useOwnStatusAt(settings.data ?? null);
  const updateSettings = useUpdateUserSettings();
  const paint = useMemberAvatarPaint();
  const preview = useNewFrappPreview();
  const setPreview = useSetNewFrappPreview();
  const [shape, setShape] = useShapeChoice();

  const name = user?.display_name ?? "";
  const status = own?.status ?? null;
  // Not Online: the word your face says, and the row and the buttons too.
  const away = awayWordFor(status);
  // Your own line if you wrote one, else your status in a word. Away, the
  // word comes first, so your line never hides it (#6680).
  const statusLine = own?.line
    ? away
      ? `${away} · ${own.line}`
      : own.line
    : status
      ? MEMBER_STATUS_LABEL[status]
      : "";

  const setStatus = (next: MemberStatus) => {
    updateSettings.mutate(
      { status: next, status_expires_at: null },
      { onError: () => toast({ line: ACCOUNT_MENU_WORDS.statusFailed }) },
    );
  };

  const leavePreview = () => {
    setPreview.mutate(false, {
      onSuccess: () => {
        writeNewFrappCookie(false);
        window.location.replace(
          `${currentAppPathFor(pathname)}${window.location.search}`,
        );
      },
      onError: (error) => {
        const { title, body } = newFrappFailureCopy("leave", error);
        toast({ line: `${title}. ${body}` });
      },
    });
  };

  const signOut = () => {
    void signOutCurrentSession().then(
      () => window.location.assign(SIGN_IN_PATH),
      () => toast({ line: TERMS_PROMPT_COPY.signOutFailed }),
    );
  };

  const entries: MenuEntry[] = [
    ...(status
      ? [
          {
            label: MEMBER_STATUS_LABEL[status],
            icon: <Circle aria-hidden="true" />,
            onSelect: () => undefined,
            submenu: STATUSES.map((option) => ({
              label: MEMBER_STATUS_LABEL[option],
              detail: MEMBER_STATUS_HINT[option],
              icon: <Circle aria-hidden="true" />,
              checked: option === status,
              onSelect: () => setStatus(option),
            })),
          } satisfies MenuEntry,
        ]
      : []),
    {
      label: SHELL_WORDS.profile,
      icon: <User aria-hidden="true" />,
      onSelect: () => onOpen("/profile"),
    },
    {
      label: SHELL_WORDS.settings,
      icon: <SlidersHorizontal aria-hidden="true" />,
      onSelect: () => onOpen("/settings"),
    },
    "separator",
    {
      label: SHELL_WORDS.whatsNew,
      icon: <Sparkles aria-hidden="true" />,
      // Entries this browser stood down from showing (`WhatsNewHost`).
      detail: whatsNewUnread ? ACCOUNT_MENU_WORDS.whatsNewUnread : undefined,
      trailing: whatsNewUnread ? <UnreadDot /> : undefined,
      onSelect: () => onOpen("/whats-new"),
    },
    {
      label: SHELL_WORDS.signOut,
      icon: <LogOut aria-hidden="true" />,
      onSelect: signOut,
    },
    ...(preview.data?.on
      ? [
          "separator" as const,
          // Preview only, until Paul picks a set (#6720).
          {
            label: SHAPE_SWITCH_WORDS.title,
            detail: SHAPE_SWITCH_WORDS.sets[shape.set],
            icon: <SquareRoundCorner aria-hidden="true" />,
            onSelect: () => undefined,
            submenu: [
              ...SHAPE_SET_ORDER.map((set) => ({
                label: SHAPE_SWITCH_WORDS.sets[set],
                detail: shapeSetDetail(
                  shapeSets[set].radius.pane,
                  shapeSets[set].radius.control,
                ),
                icon: <SquareRoundCorner aria-hidden="true" />,
                checked: shape.set === set,
                onSelect: () => setShape({ ...shape, set }),
              })),
              "separator" as const,
              ...([true, false] as const).map((round) => ({
                label: round
                  ? SHAPE_SWITCH_WORDS.round
                  : SHAPE_SWITCH_WORDS.cornered,
                detail: SHAPE_SWITCH_WORDS.controls,
                icon: <SquareRoundCorner aria-hidden="true" />,
                checked: shape.roundControls === round,
                onSelect: () => setShape({ ...shape, roundControls: round }),
              })),
            ],
          } satisfies MenuEntry,
          {
            label: ACCOUNT_MENU_WORDS.leavePreview,
            icon: <Undo2 aria-hidden="true" />,
            disabled: setPreview.isPending,
            onSelect: leavePreview,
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
    <Menu
      label={label}
      align="start"
      side="top"
      entries={entries}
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
  );
}
