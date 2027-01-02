"use client";

import { useGoneAfterRecheck } from "@repo/hooks/gone-after-recheck";
import {
  RUSH_SIGNUPS_WORDS as WORDS,
  rushSignupCodes,
} from "@repo/hooks/rush-signups";
import { useInterestFormSettings } from "@repo/hooks/use-interest-form";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { SkeletonRecord } from "@repo/ui/web/skeleton";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { FormCodeCard } from "./form-code";
import { useRecruitmentAccess } from "./use-recruitment-reads";

/** One of the sign-up form's codes, named for the place it is for. */
export function CodePage({
  codeId,
}: {
  /** `null`: the link with no code. */
  codeId: string | null;
}) {
  const { opens, trouble } = useRecruitmentAccess();
  const settings = useInterestFormSettings({ enabled: opens });
  const code = (settings.data ? rushSignupCodes(settings.data) : []).find(
    ({ id }) => id === codeId,
  );
  // Every form has its link with no code.
  const gone = useGoneAfterRecheck(codeId, settings, (read, id) =>
    read.labels.some((label) => label.id === id),
  );
  const name = code?.name ?? WORDS.code;
  return (
    <Pane aria-label={name}>
      <PaneHeader title={name} />
      <PaneBody>
        {trouble ? (
          trouble
        ) : code ? (
          <div className="fr:mx-auto fr:w-full fr:max-w-side-pane fr:pt-1 fr:pb-6">
            <FormCodeCard name={code.name} path={code.path} labelId={code.id} />
          </div>
        ) : settings.data && !settings.data.form ? (
          <EmptyLine line={WORDS.notOffered} />
        ) : gone ? (
          <EmptyLine line={WORDS.codeGone} />
        ) : settings.isError ? (
          <ErrorCard
            title={WORDS.cantLoad}
            error={settings.error}
            retrying={settings.isFetching}
            onRetry={() => void settings.refetch()}
          />
        ) : (
          <SkeletonRecord label={WORDS.code} />
        )}
      </PaneBody>
    </Pane>
  );
}
