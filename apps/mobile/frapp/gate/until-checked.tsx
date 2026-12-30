import type { PictureName } from "@repo/theme/pictures";
import type { ReactNode } from "react";
import { useStillPlaceName } from "@repo/hooks";
import { useGateOpen } from "@repo/hooks/kept-gate";
import { EVENT_PAGE_WORDS } from "@repo/hooks/event-page";
import { POSTING_PAGE_WORDS } from "@repo/hooks/posting-page";
import { TASK_PAGE_WORDS } from "@repo/hooks/use-task-page";
import { SHELL_PLACE_NAMES } from "@repo/validation";
import { DirectoryBars } from "../directory/directory-bars";
import { MemberBars } from "../directory/member-bars";
import { ProfileBars } from "../profile/profile-bars";
import { ResourcesBars } from "../resources/resources-bars";
import { LoadingScreen } from "../shell/loading-screen";
import { ViewWordComing } from "@repo/ui/phone/view-word";
import { SkeletonRecord } from "@repo/ui/phone/skeleton";

/**
 * The routes that draw themselves from what the phone kept while the access
 * check is still out (#8691): the Chat and Calendar tabs and a channel, whose
 * rows are kept, Chapter settings, whose list comes from the kept permissions
 * (web's `drawsBeforeCheck`), and the tabs' own route, which holds two of
 * them. A page of Settings holds its own shape, under the name of the row
 * that opened it (`SettingsPageScreen`).
 */
const DRAWS_BEFORE_CHECK: ReadonlySet<string> = new Set([
  "(tabs)",
  "chat",
  "calendar",
  "channel",
  "chapter-settings",
  "settings-page",
]);

/**
 * The routes whose first page draws from names the phone kept (web's
 * `drawsBeforeCheck`). One with anything named in its address (a folder, a
 * class) waits.
 */
const FIRST_PAGES: ReadonlySet<string> = new Set(["resources", "photos"]);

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
      picture?: PictureName;
      view?: ReactNode;
      bars: ReactNode;
    }
  >
> = {
  event: { bars: <SkeletonRecord label={EVENT_PAGE_WORDS.loading} /> },
  task: { bars: <SkeletonRecord label={TASK_PAGE_WORDS.loading} /> },
  posting: { bars: <SkeletonRecord label={POSTING_PAGE_WORDS.loading} /> },
  profile: { bars: <ProfileBars /> },
  member: { bars: <MemberBars /> },
  directory: {
    title: SHELL_PLACE_NAMES.directory,
    view: <ViewWordComing />,
    bars: <DirectoryBars led />,
  },
};

/** A place in Resources, under the name of the row that opened it. */
function ResourcesComing({ params }: { params?: { folder?: unknown } }) {
  const { folder } = params ?? {};
  const name = useStillPlaceName(typeof folder === "string" ? folder : null);
  return (
    <LoadingScreen
      title={name ?? SHELL_PLACE_NAMES.resources}
      picture={name ? undefined : "library"}
    >
      <ResourcesBars folder={name !== undefined} />
    </LoadingScreen>
  );
}

/**
 * One screen of the app, or the still shape of one while the gate is drawing
 * from the kept copy and this screen has none. Asked per screen, not at the
 * gate: until the gate draws the stack, the router can't say which screen the
 * launch is opening (`usePathname` reads "/").
 */
export function UntilChecked({
  route,
  params,
  children,
}: {
  route: string;
  params?: object;
  children: ReactNode;
}) {
  const bare = Object.values(params ?? {}).every((param) => param == null);
  if (
    useGateOpen() ||
    DRAWS_BEFORE_CHECK.has(route) ||
    (bare && FIRST_PAGES.has(route))
  )
    return children;
  if (route === "resources") return <ResourcesComing params={params} />;
  const own = SCREEN_BARS[route];
  return (
    <LoadingScreen title={own?.title} picture={own?.picture} view={own?.view}>
      {own?.bars}
    </LoadingScreen>
  );
}
