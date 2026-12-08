"use client";

import { FRAPP_ERROR_WORDS } from "../../root/frapp-error";
import { Pane, PaneBody } from "../../ui/pane";
import { PaneHeader } from "../../ui/pane-header";
import { LinkButton } from "../../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonLine, SkeletonRow } from "../../ui/states";
import { Group } from "../../ui/row";

/**
 * The system pages (proposed, #7423), each one state from the kit and
 * nothing else (R15Empty): a page that broke is the error card where the
 * page would be, an address that leads nowhere is one line with the one
 * way on, and a page on its way is the still shape of what is coming.
 */

/** A page that threw, inside the shell: the card `FrappError` already draws. */
export function ErrorSheet() {
  return (
    <Pane aria-label={FRAPP_ERROR_WORDS.label}>
      <PaneBody>
        <ErrorCard
          title={FRAPP_ERROR_WORDS.broke}
          body={FRAPP_ERROR_WORDS.brokeLine}
          onRetry={() => {}}
        />
      </PaneBody>
    </Pane>
  );
}

/**
 * An address the app has no page for: the shell stays, and the pane says so
 * in one line with the way back to where the app opens. No picture, no 404.
 */
export function NotFoundSheet() {
  return (
    <Pane>
      <PaneHeader title="Page not found" />
      <PaneBody>
        <EmptyLine action={<LinkButton>Go to Messages</LinkButton>}>
          This page doesn&apos;t exist, or it moved.
        </EmptyLine>
      </PaneBody>
    </Pane>
  );
}

/**
 * A page loading: its header is drawn at once (the shell knows its name),
 * and its body is the still shape of its rows, so nothing jumps when they
 * land (P4.3). Drawn here as Calendar's list would load.
 */
export function LoadingSheet() {
  return (
    <Pane>
      <PaneHeader title="Calendar" />
      <PaneBody>
        <Skeleton label="Loading Calendar" className="fr:flex fr:flex-col fr:gap-3">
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
