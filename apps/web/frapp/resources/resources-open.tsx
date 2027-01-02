"use client";

import {
  RESOURCES_WORDS,
  resourcesViews,
  type ResourcesData,
} from "@repo/hooks";
import { useGateOpen } from "@repo/hooks/kept-gate";
import { useShellLook } from "@repo/hooks/shell-look";
import { ErrorCard } from "@repo/ui/web/error-card";
import { OpeningForm, useLeaveUnopened } from "../shell/opening-form";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";

/**
 * Whether something that opens over Resources may: the access check is in,
 * and the viewer has files at all. Someone who hasn't leaves it.
 */
export function useDocumentsOpen(): boolean {
  const checked = useGateOpen();
  const has = resourcesViews(useShellLook().access).includes("documents");
  useLeaveUnopened(checked && !has);
  return checked && has;
}

/** What a form over Resources shows until the library that fills it is read. */
export function WaitingForLibrary({
  heading,
  data,
}: {
  heading: string;
  data: ResourcesData;
}) {
  if (!data.failed) return <OpeningForm heading={heading} />;
  return (
    <Pane aria-label={heading}>
      <PaneHeader title={heading} compact />
      <PaneBody>
        <ErrorCard
          title={RESOURCES_WORDS.cantLoad}
          error={data.error}
          retrying={data.retrying}
          onRetry={data.retry}
        />
      </PaneBody>
    </Pane>
  );
}
