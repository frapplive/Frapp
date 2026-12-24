import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { personPath } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { MemberCard } from "./member-card";

/**
 * A member's card as a sheet over what was pressed (Paul, 2026-12-17:
 * "NOT ITS OWN SCREEN", then "one card, no full profile"), the phone's half
 * of web's card (`apps/web/frapp/chat/member-popout.tsx`), as Discord's
 * phone app opens a member from a name. What it holds is `member-card.tsx`.
 *
 * One sheet for the whole app, so any name opens it: a chat's names, faces
 * and `@` chips (`row-people.ts`), a channel's members, who reacted, a
 * Directory row, and a link, the bell or Search (`memberPath`, which opens
 * the Directory with it). Your own name opens your Profile tab, as a row
 * naming you always has (#7546).
 */
type Opened = {
  /** Counts the opens: each is a card of its own, over the page in front. */
  id: number;
  userId: string;
  onClosed?: () => void;
};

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
        setOpened((before) => ({
          id: (before?.id ?? 0) + 1,
          userId,
          onClosed: options?.onClosed,
        })),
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
        <MemberCard
          // Not by the person: their card may be waiting on a page another one
          // covers, and opening them there has to show it (#9064).
          key={opened.id}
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
 * from can come back. For yourself it opens your Profile tab
 * (`personPath`), as it does outside the provider.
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
