"use client";

import { LOADING_WORDS, NOT_FOUND_WORDS } from "@repo/validation";
import { HOME_PATH } from "../routes";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { Group } from "@repo/ui/web/group";
import { LinkButton } from "@repo/ui/web/link-button";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { Skeleton, SkeletonLine, SkeletonRow } from "@repo/ui/web/skeleton";
import { PAGE_FRAMES } from "./page-frames";
import { shellPageFor } from "./pages";
import { landsAs, underWindow } from "./screen";
import { usePathname, useRouter } from "@repo/ui/web/page-move";

/**
 * The new Frapp's system pages inside the shell (3H, #7693; boards
 * P3HNotFound and P3HLoading, Paul's yes of 2026-12-11), each one state of
 * the kit and nothing else (R15Empty). A page that broke is `FrappError`
 * (`frapp/root/frapp-error.tsx`, board P3HError).
 */

/**
 * An address the app has no page for: the shell stays, and the pane says
 * so in one line with the one way on, to where the app opens. No picture
 * and no 404, as Linear and Notion keep their chrome around theirs. Today's
 * page offered Back to chat and Go back; the shell's sidebar is the way
 * anywhere else, so one link is enough.
 */
export function FrappNotFound() {
  const router = useRouter();
  return (
    <Pane>
      <PaneHeader title={NOT_FOUND_WORDS.title} />
      <PaneBody>
        <EmptyLine
          line={NOT_FOUND_WORDS.line}
          action={
            <LinkButton
              label={NOT_FOUND_WORDS.goHome}
              onClick={() => router.push(HOME_PATH)}
            />
          }
        />
      </PaneBody>
    </Pane>
  );
}

/**
 * A page loading: its header is drawn at once, named for the page the
 * address belongs to when the shell knows it, and its body is the still
 * shape of its rows, so nothing jumps when they land. A page with a loading shape of
 * its own is drawn in it (`PAGE_FRAMES`), so its code landing changes
 * nothing on screen. At an address of Settings it is the page behind the
 * window, which the window then opens over.
 */
export function FrappLoading() {
  const stands = underWindow(landsAs(usePathname() ?? ""));
  const page = shellPageFor(stands.address);
  const title = page?.title;
  const Own = page ? PAGE_FRAMES[page.path] : undefined;
  if (Own) return <Own />;
  return (
    <Pane>
      {title ? <PaneHeader title={title} /> : null}
      <PaneBody>
        <Skeleton
          label={title ? LOADING_WORDS.page(title) : LOADING_WORDS.label}
          className="fr:flex fr:flex-col fr:gap-3"
        >
          <SkeletonLine width="short" />
          <Group>
            <SkeletonRow lead="thing" width="long" />
            <SkeletonRow lead="thing" width="medium" />
            <SkeletonRow lead="thing" width="long" />
          </Group>
          <SkeletonLine width="short" />
          <Group>
            <SkeletonRow lead="thing" width="medium" />
            <SkeletonRow lead="thing" width="long" />
          </Group>
        </Skeleton>
      </PaneBody>
    </Pane>
  );
}
