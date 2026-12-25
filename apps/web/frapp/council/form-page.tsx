"use client";

import { useState } from "react";
import {
  COUNCIL_FORM_WORDS as WORDS,
  councilFormLeftOff,
  councilFormStanding,
  type CouncilFormPlace,
} from "@repo/hooks/council-form";
import {
  useCouncilFormPage,
  useNewCouncilCode,
} from "@repo/hooks/use-council-form";
import { moreLabel } from "@repo/validation";
import { CodeNameDialog } from "../recruitment/code-name-dialog";
import {
  downloadQr,
  formUrl,
  QrFullScreen,
  QrPicture,
  shownUrl,
  useQr,
} from "../recruitment/qr-code";
import { WarnStrip } from "../recruitment/warn-strip";
import { ConfirmDelete } from "../settings/roles-parts";
import { ReadOnlyRow } from "../shell/read-only-row";
import { Button } from "../ui/button";
import { copyText } from "../ui/copy";
import { CopyButton } from "../ui/copy-button";
import { useFailureToast } from "../ui/failure-toast";
import { Menu, MoreMenu, type MenuEntry } from "../ui/menu";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { S } from "../ui/symbol";
import { tellAs } from "../ui/toast";

const copyLink = (path: string) =>
  copyText(
    formUrl(path),
    WORDS.copied,
    "Copy council form link",
    WORDS.copyFailed,
  );

/**
 * The council's own sign-up form for its officers (#8802; board rc-4), in the
 * list's place at `/recruitment?form=1`: the QR code big enough to hold up,
 * its link, and how many people each place brought in. Picking a place shows
 * that place's code. Anyone who can open Recruitment can share it;
 * `council:recruitment_manage` adds and removes codes, stops sign-ups and
 * replaces the link. The phone's is `form-screen.tsx`.
 */
export function CouncilFormPage({
  manage,
  back,
  onClose,
}: {
  manage: boolean;
  back: { to: string; onBack: () => void };
  onClose?: () => void;
}) {
  const page = useCouncilFormPage({
    allowed: true,
    manage,
    tell: tellAs("council-form"),
  });
  const { settings, shown } = page;
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<CouncilFormPlace | null>(null);
  const [replacing, setReplacing] = useState(false);
  const [full, setFull] = useState(false);
  const url = shown ? formUrl(shown.path) : null;
  const qr = useQr(url);
  const label = shown ? WORDS.qrFor(shown.name) : "";

  const share: MenuEntry[] = shown
    ? [
        {
          label: WORDS.copyLink,
          icon: <S.link />,
          onSelect: () => copyLink(shown.path),
        },
        {
          label: WORDS.fullScreen,
          icon: <S.qrCode />,
          disabled: !qr.data,
          onSelect: () => setFull(true),
        },
        {
          label: WORDS.download,
          icon: <S.download />,
          disabled: !qr.data,
          onSelect: () => {
            if (qr.data) downloadQr(qr.data, shown.name);
          },
        },
      ]
    : [];
  const more: MenuEntry[] =
    settings && manage
      ? [
          // Starting again is the strip's own button.
          ...(settings.form.is_open
            ? [
                {
                  label: WORDS.stop,
                  icon: <S.pause />,
                  onSelect: () => page.setOpen(false),
                },
              ]
            : []),
          {
            label: WORDS.replace,
            icon: <S.link />,
            danger: true,
            onSelect: () => setReplacing(true),
          },
        ]
      : [];

  return (
    <Pane width="fill">
      <PaneHeader
        title={WORDS.title}
        path={{ from: back.to, onBack: back.onBack }}
        action={
          shown ? (
            <Menu
              label={WORDS.share}
              entries={share}
              trigger={
                <Button variant="main" glyph={<S.share aria-hidden="true" />}>
                  {WORDS.share}
                </Button>
              }
            />
          ) : undefined
        }
        more={more.length > 0 ? more : undefined}
        onClose={onClose}
      />
      <PaneBody keep="council-recruitment:form">
        <ReadOnlyRow />
        {settings && shown && url ? (
          <>
            <Standing page={page} settings={settings} />
            <div className="fr:flex fr:flex-wrap fr:items-start fr:gap-8 fr:pb-6">
              <div className="fr:mx-auto fr:flex fr:w-qr-code fr:max-w-full fr:flex-col fr:items-center fr:gap-3">
                <QrPicture data={qr.data} label={label} />
                <div className="fr:flex fr:max-w-full fr:items-center fr:gap-1">
                  <p className="fr:m-0 fr:min-w-0 fr:text-center fr:text-meta fr:break-all fr:text-text-muted">
                    {shownUrl(url)}
                  </p>
                  <CopyButton
                    value={url}
                    label={WORDS.copyLink}
                    failed={WORDS.copyFailed}
                  />
                </div>
              </div>
              <section className="fr:flex fr:min-w-board-column fr:flex-1 fr:flex-col fr:gap-1">
                <SectionHeader
                  title={WORDS.places}
                  count={page.total ?? undefined}
                  action={
                    page.canAddCode ? (
                      <LinkButton onClick={() => setAdding(true)}>
                        {WORDS.newCode}
                      </LinkButton>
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
      {url ? (
        <QrFullScreen
          open={full}
          onClose={() => setFull(false)}
          data={qr.data}
          label={label}
          url={url}
        />
      ) : null}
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
          symbol={stopped ? <S.pause /> : <S.calendar />}
          lead={standing}
          action={
            stopped && page.manage ? (
              <Button
                size="small"
                pending={page.changing}
                onClick={() => page.setOpen(true)}
              >
                {WORDS.start}
              </Button>
            ) : undefined
          }
        />
      ) : null}
      {leftOff ? <WarnStrip symbol={<S.home />} lead={leftOff} /> : null}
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
      label: WORDS.copyLink,
      icon: <S.link />,
      onSelect: () => copyLink(path),
    });
  }
  if (onRemove) {
    entries.push({
      label: WORDS.removeCode,
      icon: <S.delete />,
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
