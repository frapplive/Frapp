"use client";

import { useState } from "react";
import {
  COUNCIL_FORM_WORDS as WORDS,
  councilFormLeftOff,
  councilFormStanding,
  type CouncilFormPlace,
} from "@repo/hooks/council-form";
import { COUNCIL_RECRUITMENT_WORDS } from "@repo/hooks/council-recruitment";
import { FORM_CODE_WORDS } from "@repo/hooks/form-code";
import {
  useCouncilFormPage,
  useNewCouncilCode,
} from "@repo/hooks/use-council-form";
import { useCouncilRecruitmentAccess } from "@repo/hooks/use-council-recruitment-page";
import { moreLabel } from "@repo/validation";
import { CodeNameDialog } from "../recruitment/code-name-dialog";
import { FormCodeCard, formUrl } from "../recruitment/form-code";
import { WarnStrip } from "@repo/ui/web/warn-strip";
import { ConfirmDelete } from "../settings/roles-parts";
import { ReadOnlyRow } from "../shell/read-only-row";
import { useShellAccess } from "../shell/use-shell-access";
import { Button } from "@repo/ui/web/button";
import { useFailureToast } from "@repo/ui/web/failure-toast";
import { MoreMenu, type MenuEntry } from "@repo/ui/web/menu";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { LinkButton } from "@repo/ui/web/link-button";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/web/skeleton";
import { tellAs } from "@repo/ui/web/toast";
import { copyText } from "@repo/ui/web/copy";

const copyLink = (path: string) =>
  copyText(
    formUrl(path),
    WORDS.copied,
    "Copy council form link",
    FORM_CODE_WORDS.copyFailed,
  );

/**
 * The council's own sign-up form for its officers (#8802; board rc-4), a page
 * by itself at `/recruitment?form=1`: its code to scan (`FormCodeCard`),
 * and how many people each place brought in. Picking a place shows
 * that place's code. Anyone who can open Recruitment can share it;
 * `council:recruitment_manage` adds and removes codes, stops sign-ups and
 * replaces the link. The phone's is `form-screen.tsx`.
 */
export function CouncilFormPage() {
  const { access } = useShellAccess();
  const { known, allowed, manage } = useCouncilRecruitmentAccess(access);
  const page = useCouncilFormPage({
    allowed,
    manage,
    tell: tellAs("council-form"),
  });
  const { settings, shown } = page;
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<CouncilFormPlace | null>(null);
  const [replacing, setReplacing] = useState(false);

  const more: MenuEntry[] =
    settings && manage
      ? [
          // Starting again is the strip's own button.
          ...(settings.form.is_open
            ? [
                {
                  label: WORDS.stop,
                  icon: "pause" as const,
                  onSelect: () => page.setOpen(false),
                },
              ]
            : []),
          {
            label: WORDS.replace,
            icon: "link",
            danger: true,
            onSelect: () => setReplacing(true),
          },
        ]
      : [];

  return (
    <Pane>
      <PaneHeader
        title={WORDS.title}
        more={more.length > 0 ? more : undefined}
      />
      <PaneBody keep="council-recruitment:form">
        <ReadOnlyRow />
        {known && !allowed ? (
          <EmptyLine line={COUNCIL_RECRUITMENT_WORDS.noAccess} />
        ) : settings && shown ? (
          <>
            <Standing page={page} settings={settings} />
            <div className="fr:flex fr:flex-wrap fr:items-start fr:gap-8 fr:pb-6">
              <div className="fr:mx-auto fr:w-side-pane fr:max-w-full">
                <FormCodeCard name={shown.name} path={shown.path} />
              </div>
              <section className="fr:flex fr:min-w-board-column fr:flex-1 fr:flex-col fr:gap-1">
                <SectionHeader
                  title={WORDS.places}
                  count={page.total ?? undefined}
                  action={
                    page.canAddCode ? (
                      <LinkButton
                        label={WORDS.newCode}
                        onClick={() => setAdding(true)}
                      />
                    ) : undefined
                  }
                />
                <Group>
                  {page.places.map((place) => (
                    <PlaceRow
                      key={place.key}
                      place={place}
                      counted={page.total !== null}
                      failed={page.notCounted}
                      current={place.key === page.shownKey}
                      onShow={() => page.show(place.key)}
                      onRemove={
                        manage && place.codeId
                          ? () => setRemoving(place)
                          : undefined
                      }
                    />
                  ))}
                </Group>
              </section>
            </div>
          </>
        ) : page.query.isError ? (
          <ErrorCard
            title={WORDS.cantLoad}
            error={page.query.error}
            retrying={page.query.isFetching}
            onRetry={() => void page.query.refetch()}
          />
        ) : (
          <Skeleton label={WORDS.loading}>
            <SkeletonRow lead="none" />
            <SkeletonRow lead="none" />
            <SkeletonRow lead="none" />
          </Skeleton>
        )}
      </PaneBody>
      {adding ? (
        <NewCode
          onClose={() => setAdding(false)}
          onAdded={(id) => {
            setAdding(false);
            if (id) page.show(id);
          }}
        />
      ) : null}
      <ConfirmDelete
        open={removing !== null}
        track="council-form: remove code"
        words={{
          title: removing ? WORDS.removeCodeTitle(removing.name) : "",
          action: WORDS.removeCode,
        }}
        onOpenChange={() => setRemoving(null)}
        onConfirm={() => {
          if (removing?.codeId) page.removeCode(removing.codeId);
          setRemoving(null);
        }}
      />
      <ConfirmDelete
        open={replacing}
        track="council-form: replace link"
        words={{
          title: WORDS.replaceTitle,
          body: WORDS.replaceLine,
          action: WORDS.replace,
        }}
        pending={page.replacing}
        onOpenChange={setReplacing}
        onConfirm={() => page.replaceLink(() => setReplacing(false))}
      />
    </Pane>
  );
}

type Page = ReturnType<typeof useCouncilFormPage>;

/** Why it isn't taking sign-ups, and who it can't list. */
function Standing({
  page,
  settings,
}: {
  page: Page;
  settings: NonNullable<Page["settings"]>;
}) {
  const standing = councilFormStanding(settings);
  const leftOff = councilFormLeftOff(settings);
  if (!standing && !leftOff) return null;
  const stopped = !settings.form.is_open;
  return (
    <div className="fr:mb-5 fr:flex fr:flex-col fr:gap-2">
      {standing ? (
        <WarnStrip
          symbol={stopped ? "pause" : "calendar"}
          lead={standing}
          action={
            stopped && page.manage ? (
              <Button
                label={WORDS.start}
                size="small"
                pending={page.changing}
                onClick={() => page.setOpen(true)}
              />
            ) : undefined
          }
        />
      ) : null}
      {leftOff ? <WarnStrip symbol="home" lead={leftOff} /> : null}
    </div>
  );
}

function PlaceRow({
  place,
  counted,
  failed,
  current,
  onShow,
  onRemove,
}: {
  place: CouncilFormPlace;
  counted: boolean;
  /** The count couldn't be read, which isn't a place nobody used. */
  failed: boolean;
  current: boolean;
  onShow: () => void;
  onRemove?: () => void;
}) {
  const { path } = place;
  const entries: MenuEntry[] = [];
  if (path) {
    entries.push({
      label: FORM_CODE_WORDS.copyLink,
      icon: "link",
      onSelect: () => copyLink(path),
    });
  }
  if (onRemove) {
    entries.push({
      label: WORDS.removeCode,
      icon: "delete",
      danger: true,
      onSelect: onRemove,
    });
  }
  return (
    <Row
      title={place.name}
      current={current}
      track="council-form: place"
      onOpen={path ? onShow : undefined}
      menu={entries}
      menuLabel={moreLabel(place.name)}
      trailing={
        <span className="fr:flex fr:items-center fr:gap-2">
          <span className="fr:text-meta fr:text-text-muted fr:tabular-nums">
            {counted ? (
              place.count.toLocaleString("en-US")
            ) : failed ? (
              <span role="img" aria-label={WORDS.notCounted}>
                –
              </span>
            ) : null}
          </span>
          {/* The counts stay in one column beside a row with no menu. */}
          {entries.length > 0 ? (
            <MoreMenu
              label={moreLabel(place.name)}
              entries={entries}
              size="small"
            />
          ) : (
            <span aria-hidden="true" className="fr:size-control-small" />
          )}
        </span>
      }
    />
  );
}

function NewCode({
  onClose,
  onAdded,
}: {
  onClose: () => void;
  onAdded: (id: string | null) => void;
}) {
  const code = useNewCouncilCode(onAdded);
  useFailureToast(code.failure, {
    track: "council-form: add code failed",
    retry: code.save,
  });
  return (
    <CodeNameDialog
      open
      onClose={onClose}
      title={WORDS.newCode}
      field={WORDS.newCodeField}
      placeholder={WORDS.newCodePlaceholder}
      action={WORDS.addCode}
      value={code.place}
      onChange={code.set}
      problem={code.problem}
      pending={code.pending}
      onSave={code.save}
    />
  );
}
