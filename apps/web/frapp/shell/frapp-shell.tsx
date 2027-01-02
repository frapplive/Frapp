"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { useChapterAccent } from "@repo/hooks";
import { useGateOpen } from "@repo/hooks/kept-gate";
import { chapterAccentVars } from "@repo/chapter-theme/accent-vars";
import { chatDeepLink } from "@/lib/chat/chat-links";
import { useFollowReleaseRing } from "@/lib/follow-release-ring";
import { AskHost } from "../ask/ask-host";
import { AskPanel } from "../ask/ask-panel";
import { Window } from "../ui/window";
import { Bell } from "./bell";
import { FindDialog } from "./find-dialog";
import { MoveTiming } from "./content-marker";
import {
  OpenChannelProvider,
  chatAddress,
  useGoToConversation,
  useOpenChannel,
} from "./open-channel";
import { NewVersionWhileAway } from "../new-version/new-version";
import { reloadFor } from "../new-version/reload-note";
import { useGoToPlace, useRememberPlace } from "./kept-places";
import { partsOf } from "./opens-as";
import { drawsBeforeCheck, shellPageFor } from "./pages";
import { rootOf, underWindow } from "./screen";
import { ScreenPanes, useScreen, useScreenName } from "./screen-panes";
import { AwayHostProvider } from "./away-host";
import { ShellLive } from "./shell-live";
import { ShellNotices } from "./shell-notices";
import {
  ShellPanelProvider,
  useShellPanel,
  useShellPanelView,
} from "./shell-panel";
import { FrappLoading } from "./system-pages";
import { ShellWideProvider, useShellWideState } from "./shell-wide";
import { Sidebar } from "./sidebar";
import { useWindowForm } from "./use-window-form";
import { KeepFrame } from "./keep-frame";
import { MAIN_ID, SkipLink } from "./skip-link";
import { WarmAhead } from "./warm-ahead";
import { WhatsNewLater } from "./whats-new-later";
import { useOpen, useRouter } from "@repo/ui/web/page-move";

const reloadForRing = () => reloadFor("ring");

/**
 * The new Frapp's web shell (Stage 1.4, #6447): the window, the glass
 * sidebar floating at its inset, and the room beside it where each page
 * draws its own pane or panes (R10ChapterWeb, R10MenuB, R15Shell).
 *
 * The `Window` carries the ground, the wash, the chapter's colour and the
 * host every floating layer mounts in, so a menu or the search dialog
 * draws in the chapter's colour too. The colour is read by role through
 * `useChapterAccent`, the hook the phone's provider reads.
 *
 * The shell follows the window's width (`useWindowForm`): under the second
 * fold the sidebar becomes its rail, as it does while a file has the whole
 * window (`shell-wide.tsx`). What a page does with its own columns
 * under the first fold is the page's to do; `useWindowForm` is exported
 * for it. Nothing in the shell ever slides over a page.
 *
 * `ShellLive` keeps it live on every page: the counts, the bell, presence
 * and chat's outbox (#6450). `AskHost` holds the member's threads with Frapp
 * Intelligence above every page, and `ShellPanelProvider` what the one panel
 * beside the page shows: a thread, or All threads (#8548).
 * `AwayHostProvider` holds While you were away above the sidebar, which
 * a narrow window draws only while it is open (#8298).
 *
 * A returning member gets the shell before the access check answers, drawn
 * from what this browser kept (`useGateOpen`, #8691). Until it does, only the
 * pages with a kept copy draw themselves; any other shows its loading shape,
 * and nothing that opens or records by itself runs.
 */
export function FrappShell({ children }: { children: ReactNode }) {
  const palette = useChapterAccent();
  const accent = palette ? chapterAccentVars(palette) : null;
  const checked = useGateOpen();
  useFollowReleaseRing(reloadForRing);
  return (
    <Window accent={accent ? (accent as CSSProperties) : undefined}>
      {checked ? <KeepFrame accent={accent} /> : null}
      {/* Click to content (#7604): every move in the shell is timed. */}
      <MoveTiming />
      <NewVersionWhileAway />
      <OpenChannelProvider>
        <ShellLive>
          <AskHost>
            <ShellPanelProvider>
              <AwayHostProvider>
                <ShellWideProvider>
                  <ShellBody>{children}</ShellBody>
                </ShellWideProvider>
              </AwayHostProvider>
            </ShellPanelProvider>
          </AskHost>
        </ShellLive>
      </OpenChannelProvider>
    </Window>
  );
}

function ShellBody({ children }: { children: ReactNode }) {
  const main = useRef<HTMLElement>(null);
  const screen = useScreen();
  const name = useScreenName();
  useRememberPlace();
  const goToPlace = useGoToPlace();
  const router = useRouter();
  const go = useGoToConversation();
  const open = useOpen();
  const form = useWindowForm();
  // What has the whole window (R4FileWide) folds the sidebar to its rail.
  const wide = useShellWideState() || underWindow(screen).size === "full";
  const page = shellPageFor(partsOf(screen.address).pathname);
  const checked = useGateOpen();
  const [finding, setFinding] = useState(false);
  // Frapp Intelligence, beside the page (#7997, #8548).
  const panel = useShellPanel();
  const view = useShellPanelView();
  const closePanel = panel?.close;
  // Too narrow for both, the panel takes the page's room; the page stays
  // mounted under it, as a conversation does under its thread.
  const over = view !== null && form !== "wide";
  const back = useMemo(
    () => (over && closePanel ? { to: name, onBack: closePanel } : null),
    [over, closePanel, name],
  );
  // The sidebar's own, each kept the same from one move to the next: it is
  // drawn again only when something in it changes (#7607).
  // A page picked while the panel is over it shows, even the one already
  // open, which changes no address for `OnMove` to see.
  const uncover = over ? closePanel : undefined;
  const openPage = useCallback(
    (path: string) => {
      uncover?.();
      router.push(path);
    },
    [router, uncover],
  );
  const openPlace = useCallback(
    (path: string) => {
      uncover?.();
      goToPlace(path);
    },
    [goToPlace, uncover],
  );
  const openChat = useCallback(
    (channelId: string) => go(chatAddress(channelId)),
    [go],
  );
  // One picked by name is gone to, and one a message was found in is opened
  // in the middle to be read, with the page at its side.
  const openFound = useCallback(
    (channelId: string, messageId?: string) => {
      uncover?.();
      if (messageId) open(chatDeepLink({ channelId, messageId }), "middle");
      else go(chatAddress(channelId));
    },
    [go, open, uncover],
  );
  const openSearch = useCallback(() => setFinding(true), [setFinding]);
  const bell = useMemo(() => <Bell onNavigate={openPage} />, [openPage]);

  // Control or Command and K opens search from anywhere, as today.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k") return;
      if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
      event.preventDefault();
      setFinding((showing) => !showing);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <>
      <SkipLink to={main} />
      <Sidebar
        form={form === "rail" || wide ? "rail" : "full"}
        // Only a place lights its row: what opens over one leaves it lit.
        currentRow={
          shellPageFor(partsOf(rootOf(screen).address).pathname)?.row ?? null
        }
        onOpenChannel={openChat}
        onNavigate={openPage}
        onOpenPlace={openPlace}
        onSearch={openSearch}
        bell={bell}
      />
      {/* The shell's notices (Get the desktop app, Role preview, Get the
          app) sit over the page, beside the sidebar (3H, #7693). */}
      <div className="fr:flex fr:min-w-0 fr:flex-1 fr:flex-col fr:gap-pane-gap">
        {checked ? <ShellNotices /> : null}
        <main
          ref={main}
          id={MAIN_ID}
          className="fr:flex fr:min-h-0 fr:min-w-0 fr:flex-1 fr:gap-pane-gap fr:outline-none"
        >
          {/* Always this wrapper, so opening the panel never remounts the page. */}
          <div className={over ? "fr:hidden" : "fr:contents"}>
            {checked || drawsBeforeCheck(page) ? (
              <ScreenPanes panel={view && (over ? "over" : "beside")}>
                {children}
              </ScreenPanes>
            ) : (
              <FrappLoading />
            )}
          </div>
          {over && closePanel ? (
            // Over the page, a move to another page or record (a sidebar
            // row, a source in an answer, New event) shows it: the panel
            // closes rather than leave the move behind it.
            <OnMove onMove={closePanel} />
          ) : null}
          {view && panel ? (
            <AskPanel view={view} panel={panel} back={back} />
          ) : null}
        </main>
      </div>
      {finding ? (
        <FindDialog
          open
          onOpenChange={setFinding}
          onNavigate={openPage}
          onOpenChannel={openFound}
        />
      ) : null}
      {checked ? <WhatsNewLater /> : null}
      {checked ? <WarmAhead /> : null}
    </>
  );
}

/**
 * Calls `onMove` when what is open changes, and when the page already open
 * is picked again: that changes nothing, and the member still means to see it.
 */
function OnMove({ onMove }: { onMove: () => void }) {
  const { channelId } = useOpenChannel();
  const where = `${useScreen().address}#${channelId ?? ""}`;
  const first = useRef(where);
  const move = useRef(onMove);
  useEffect(() => {
    move.current = onMove;
  });
  useEffect(() => {
    if (where !== first.current) move.current();
  }, [where]);
  useEffect(() => {
    const onClick = ({ target }: MouseEvent) => {
      if (target instanceof Element && target.closest('[aria-current="page"]'))
        move.current();
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);
  return null;
}
