import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "expo-router";
import { DIRECTORY_WORDS as WORDS, useDirectory } from "@repo/hooks";
import { directoryModulesOn } from "@repo/hooks/directory-views";
import {
  memberLine,
  memberRoleLine,
  useMemberMessage,
  useMemberPage,
} from "@repo/hooks/member-page";
import { roleBand } from "@repo/theme/role-tint";
import { useChapterModules } from "../chat/chapter-modules";
import { channelPath, memberPath, personPath } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { color } from "../theme";
import { Sheet } from "../ui/sheet";
import { EmptyLine, Skeleton, SkeletonRow } from "../ui/states";
import { MEMBER_MENU_ICONS, MEMBER_SAY, MemberBody } from "./member-screen";

/**
 * A member's profile as a sheet over what was pressed (Paul, 2026-12-17:
 * "NOT ITS OWN SCREEN"), the phone's half of web's profile popout
 * (`apps/web/frapp/chat/member-popout.tsx`), as Discord's phone app opens a
 * member's profile from a name: a band in their title's colour, their face
 * over it, their name with their roles in their colours under it, Message,
 * Call and Text, a few facts, and Full profile at its foot, which opens
 * their page (`member-screen.tsx`) with everything an officer may do.
 *
 * One sheet for the whole app, so any name opens it: a chat's names, faces
 * and `@` chips (`row-people.ts`), a channel's members, who reacted. Your
 * own name opens your Profile tab, as a row naming you always has (#7546).
 */
type Opened = { userId: string; onClosed?: () => void };

type MemberSheetApi = {
  open: (userId: string, options?: { onClosed?: () => void }) => void;
};

const MemberSheetContext = createContext<MemberSheetApi | null>(null);

/**
 * Hosts the one profile sheet; `app/(app)`'s layout mounts it around the
 * stack, inside `FrappUi`, whose layer the sheet draws in.
 */
export function MemberSheetProvider({ children }: { children: ReactNode }) {
  const [opened, setOpened] = useState<Opened | null>(null);
  const api = useMemo<MemberSheetApi>(
    () => ({
      open: (userId, options) =>
        setOpened({ userId, onClosed: options?.onClosed }),
    }),
    [],
  );
  const close = useCallback(() => {
    setOpened(null);
    opened?.onClosed?.();
  }, [opened]);
  // Leaving for another screen closes the sheet without giving back what
  // opened it (who reacted): the member is going somewhere else.
  const leave = useCallback(() => setOpened(null), []);
  return (
    <MemberSheetContext.Provider value={api}>
      {children}
      {opened ? (
        <MemberSheet
          key={opened.userId}
          userId={opened.userId}
          onClose={close}
          onLeave={leave}
        />
      ) : null}
    </MemberSheetContext.Provider>
  );
}

/**
 * Opens a member's profile sheet. `onClosed` runs when it is put away
 * without going anywhere (a drag down, a tap outside), so a sheet it came
 * from can come back. Outside the provider, and for yourself, it opens the
 * page as before (`personPath`).
 */
export function useOpenMember(
  viewerId: string | null | undefined,
): (userId: string, options?: { onClosed?: () => void }) => void {
  const sheet = useContext(MemberSheetContext);
  const nav = useShellNav();
  return useCallback(
    (userId, options) => {
      if (!sheet || (viewerId && userId === viewerId)) {
        nav(personPath(userId, viewerId));
        return;
      }
      sheet.open(userId, options);
    },
    [sheet, nav, viewerId],
  );
}

function MemberSheet({
  userId,
  onClose,
  onLeave,
}: {
  userId: string;
  onClose: () => void;
  onLeave: () => void;
}) {
  const modules = useChapterModules();
  const dir = useDirectory({
    list: "actives",
    sort: null,
    ...directoryModulesOn(modules),
  });
  const router = useRouter();
  const go = (path: string) => {
    onLeave();
    router.push(path);
  };
  const page = useMemberPage(userId, dir, MEMBER_MENU_ICONS, {
    say: MEMBER_SAY,
  });
  const { member, name, read } = page;
  const messaging = useMemberMessage({
    userId,
    viewerId: dir.viewerId,
    name,
    openChannel: (channelId) => go(channelPath(channelId)),
    say: MEMBER_SAY,
  });
  // The handle wears the band's colour too: their title's, as the body's.
  const titleRole = member
    ? memberRoleLine(
        dir.heldRolesOf(member.role_ids ?? []),
        member.is_alumni === true ? null : memberLine(member, dir),
        false,
      ).titleRole
    : null;
  return (
    <Sheet
      open
      onClose={onClose}
      label={name || WORDS.title}
      band={roleBand(titleRole?.color ?? null, color.raised)}
    >
      {member ? (
        <MemberBody
          member={member}
          name={name}
          dir={dir}
          marks={page.marks}
          messaging={messaging}
          layout="sheet"
          onOpenFull={() => go(memberPath(userId))}
        />
      ) : read.isError ? (
        <EmptyLine line={WORDS.memberGone} />
      ) : (
        <Skeleton label={WORDS.memberLoading}>
          <SkeletonRow lead="person" />
          <SkeletonRow lead="none" />
        </Skeleton>
      )}
    </Sheet>
  );
}
