"use client";

import { useEffect } from "react";
import {
  settingsPageById,
  settingsPagePath,
  useSetupChecklist,
  type SetupRow,
} from "@repo/hooks";
import {
  SETUP_CHECKLIST_WORDS,
  WEB_ADDRESS_PARAMS,
  type SetupLineKey,
} from "@repo/validation";
import { DoneMark } from "@repo/ui/web/done-mark";
import { EmojiText } from "@repo/ui/web/emoji";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { ProgressSteps } from "@repo/ui/web/progress";
import { Group } from "@repo/ui/web/group";
import { Row, RowArrow } from "@repo/ui/web/row";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/web/skeleton";
import { CHAT_PATH, newIntentPath, PAGE_PATHS, PLACE_PATHS } from "./pages";
import { uploadPath } from "../resources/resource-paths";
import { useHideSetupEntry } from "./setup-row";
import { useRouter } from "@repo/ui/web/page-move";

/** What each line opens: the page or the form its work is done in. */
const OPENS: Readonly<Record<SetupLineKey, string>> = {
  members: newIntentPath(PLACE_PATHS.directory),
  roles: settingsPagePath(settingsPageById("roles")),
  event: newIntentPath(PLACE_PATHS.calendar),
  document: uploadPath(null),
  "council-chapters": PAGE_PATHS.chapters,
  "council-officers": newIntentPath(PLACE_PATHS.directory),
  "council-season": PAGE_PATHS.councilRecruitment,
  "council-form": `${PAGE_PATHS.councilRecruitment}?${WEB_ADDRESS_PARAMS.councilRecruitment.form}=1`,
  "council-school": PLACE_PATHS.directory,
};

/**
 * First steps (#6563, as drawn 12-21), opened from its row over the
 * channels: how far along the chapter is, and a line for each thing this
 * officer can do. Nothing is set up here: a line opens what does it, over
 * this page where it can, and ticks from the chapter's own data. The phone's is
 * `setup/setup-screen.tsx`.
 */
export function SetupPage() {
  const router = useRouter();
  const setup = useSetupChecklist();
  const hide = useHideSetupEntry();
  // Hidden just now, or a link into a chapter it was never for.
  const gone = setup.offered === false;
  useEffect(() => {
    if (gone) router.replace(CHAT_PATH);
  }, [gone, router]);
  return (
    <Pane>
      <PaneHeader title={setup.title} titleHidden more={[hide]} />
      <PaneBody>
        <div className="fr:mx-auto fr:flex fr:w-full fr:max-w-pane-narrow fr:flex-col fr:gap-4">
          <div className="fr:flex fr:flex-col fr:gap-1">
            {/* The header names the page to a screen reader. */}
            <p
              aria-hidden="true"
              className="fr:m-0 fr:text-display fr:text-text"
            >
              <EmojiText text={setup.title} />
            </p>
            {setup.list ? (
              <>
                <p className="fr:m-0 fr:mb-2 fr:text-meta fr:text-text-muted">
                  {setup.list.progress}
                </p>
                <ProgressSteps
                  done={setup.list.done}
                  total={setup.list.total}
                />
              </>
            ) : null}
          </div>
          {setup.list ? (
            <Group>
              {setup.list.rows.map((row) => (
                <SetupLine key={row.key} row={row} />
              ))}
            </Group>
          ) : setup.failed ? (
            <ErrorCard
              title={SETUP_CHECKLIST_WORDS.failed}
              onRetry={setup.retry}
              retrying={setup.retrying}
            />
          ) : (
            <Skeleton label={setup.title}>
              <SkeletonRow />
              <SkeletonRow />
              <SkeletonRow />
            </Skeleton>
          )}
        </div>
      </PaneBody>
    </Pane>
  );
}

function SetupLine({ row }: { row: SetupRow }) {
  const words = SETUP_CHECKLIST_WORDS;
  return (
    <Row
      track={`Setup ${row.key}`}
      lead={<DoneMark done={row.done} />}
      emphasis={row.done ? "read" : "normal"}
      title={row.title}
      meta={row.meta}
      label={[
        row.title,
        row.done ? words.lineDone : words.lineNotDone,
        row.meta,
      ].join(", ")}
      trailing={<RowArrow />}
      href={OPENS[row.key]}
    />
  );
}
