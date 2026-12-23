import type { ReactNode } from "react";
import { useGateOpen } from "@repo/hooks/kept-gate";
import { EVENT_PAGE_WORDS } from "@repo/hooks/event-page";
import { POSTING_PAGE_WORDS } from "@repo/hooks/posting-page";
import { TASK_PAGE_WORDS } from "@repo/hooks/use-task-page";
import { SHELL_PLACE_NAMES } from "@repo/validation";
import { DirectoryPageBars } from "../directory/directory-bars";
import { ProfileBars } from "../profile/profile-bars";
import { ResourcesBars } from "../resources/resources-bars";
import { LoadingScreen } from "../shell/loading-screen";
import { RecordBars } from "../ui/record-bars";
import { SkeletonControl } from "../ui/states";

/**
 * The routes that draw themselves from what the phone kept while the access
 * check is still out (#8691): the Chat and Calendar tabs and a channel, whose
 * rows are kept (web's `drawsBeforeCheck`), and the tabs' own route, which
 * holds two of them.
 */
const DRAWS_BEFORE_CHECK: ReadonlySet<string> = new Set([
  "(tabs)",
  "chat",
  "calendar",
  "channel",
]);

/**
 * The screens a link or a notification opens straight onto, each in its own
 * loading shape under its own title, so the check passing moves nothing. Any
 * other screen is the still shape of rows.
 */
const SCREEN_BARS: Partial<
  Record<
    string,
    {
      title?: string;
      views?: ReactNode;
      headerFloats?: boolean;
      bars: ReactNode;
    }
  >
> = {
  event: { bars: <RecordBars label={EVENT_PAGE_WORDS.loading} /> },
  task: { bars: <RecordBars label={TASK_PAGE_WORDS.loading} /> },
  posting: { bars: <RecordBars label={POSTING_PAGE_WORDS.loading} /> },
  profile: { headerFloats: true, bars: <ProfileBars /> },
  directory: {
    title: SHELL_PLACE_NAMES.directory,
    views: <SkeletonControl />,
    bars: <DirectoryPageBars />,
  },
  resources: { title: SHELL_PLACE_NAMES.resources, bars: <ResourcesBars /> },
};

/**
 * One screen of the app, or the still shape of one while the gate is drawing
 * from the kept copy and this screen has none. Asked per screen, not at the
 * gate: until the gate draws the stack, the router can't say which screen the
 * launch is opening (`usePathname` reads "/").
 */
export function UntilChecked({
  route,
  pushed,
  children,
}: {
  route: string;
  /** Over another screen, so what stands in for it draws the way back. */
  pushed: boolean;
  children: ReactNode;
}) {
  if (useGateOpen() || DRAWS_BEFORE_CHECK.has(route)) return children;
  const own = SCREEN_BARS[route];
  return (
    <LoadingScreen
      title={own?.title}
      back={pushed}
      views={own?.views}
      headerFloats={own?.headerFloats}
    >
      {own?.bars}
    </LoadingScreen>
  );
}
