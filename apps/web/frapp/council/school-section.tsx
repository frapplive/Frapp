"use client";

import { useState } from "react";
import { useChatOnly } from "@repo/hooks";
import { schoolPiecesLine } from "@repo/validation";
import {
  COUNCIL_SCHOOL_WORDS as WORDS,
  schoolShareName,
  schoolSharePlaceholder,
  schoolShareStanding,
  type CouncilSchool,
  type SchoolShare,
} from "@repo/hooks/council-school";
import {
  canShareWithSchool,
  useSchoolPageView,
  useSchoolShareForm,
  useSchoolShares,
  useStopSharing,
} from "@repo/hooks/use-council-school";
import { useShellAccess } from "../shell/use-shell-access";
import { useWindowForm } from "../shell/use-window-form";
import { Button } from "@repo/ui/web/button";
import { Checkbox } from "@repo/ui/web/checkbox";
import { cn } from "../ui/cn";
import { Dialog, DialogCancel } from "@repo/ui/web/dialog";
import { EmptyPlace } from "@repo/ui/web/empty-place";
import { useFailureToast } from "@repo/ui/web/failure-toast";
import { Field, TextField } from "@repo/ui/web/field";
import { MoreMenu, type MenuEntry } from "@repo/ui/web/menu";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { LinkButton } from "@repo/ui/web/link-button";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonHeading, SkeletonRow } from "@repo/ui/web/skeleton";
import { Symbol } from "@repo/ui/web/symbol";
import { tellAs } from "@repo/ui/web/toast";
import { SchoolPageBody } from "./school-page-body";

/**
 * "The school" on a council's People (#8827, boards sc-1 and sc-2): the
 * school addresses the council shares with, under its own members, for an
 * officer who runs recruitment. Someone here is no member of the council:
 * their row says what they see and whether they have opened it.
 */
export function SchoolSection() {
  const { access } = useShellAccess();
  const allowed = canShareWithSchool(access);
  // A council that isn't paying can stop sharing, and nothing else here.
  const readOnly = useChatOnly();
  const school = useSchoolShares({ enabled: allowed });
  const stop = useStopSharing(tellAs("School section"));
  /** The one being changed, `"new"`, or closed. */
  const [editing, setEditing] = useState<SchoolShare | "new" | null>(null);
  if (!allowed) return null;
  if (!school.data) {
    return school.isError ? (
      <ErrorCard
        title={WORDS.cantLoad}
        error={school.error}
        retrying={school.isFetching}
        onRetry={() => void school.refetch()}
      />
    ) : (
      <Skeleton label={WORDS.loading} className="fr:flex fr:flex-col fr:gap-2">
        <SkeletonHeading />
        <Group>
          <SkeletonRow lead="person" />
        </Group>
      </Skeleton>
    );
  }
  const { shares } = school.data;
  const entriesOf = (share: SchoolShare): MenuEntry[] => [
    ...(readOnly
      ? []
      : [
          {
            label: WORDS.change,
            icon: "edit" as const,
            onSelect: () => setEditing(share),
          },
        ]),
    {
      label: WORDS.stop,
      icon: "close",
      danger: true,
      onSelect: () => stop.ask(share),
    },
  ];
  return (
    <section className="fr:flex fr:flex-col fr:gap-2">
      <SectionHeader
        title={WORDS.section}
        count={shares.length > 0 ? shares.length : undefined}
        action={
          readOnly || shares.length === 0 ? undefined : (
            <LinkButton label={WORDS.add} onClick={() => setEditing("new")} />
          )
        }
      />
      {shares.length === 0 ? (
        <Group>
          <EmptyPlace
            place="schoolShares"
            onAdd={readOnly ? undefined : () => setEditing("new")}
          />
        </Group>
      ) : (
        <Group aria-label={WORDS.section}>
          {shares.map((share) => {
            const name = schoolShareName(share);
            const entries = entriesOf(share);
            return (
              <Row
                key={share.id}
                lead={
                  <span
                    aria-hidden="true"
                    className="fr:grid fr:size-face-medium fr:place-items-center fr:rounded-full fr:bg-fill-active fr:text-text"
                  >
                    <Symbol name="school" size="regular" />
                  </span>
                }
                title={name}
                meta={schoolPiecesLine(share.pieces)}
                detail={schoolShareStanding(share)}
                track="Open school address"
                onOpen={() => setEditing(share)}
                menu={entries}
                menuLabel={WORDS.actions(name)}
                trailing={
                  <MoreMenu
                    size="small"
                    label={WORDS.actions(name)}
                    entries={entries}
                  />
                }
              />
            );
          })}
        </Group>
      )}
      {editing ? (
        <ShareDialog
          key={editing === "new" ? "new" : editing.id}
          share={editing === "new" ? null : editing}
          school={school.data}
          onClose={() => setEditing(null)}
        />
      ) : null}
      <Dialog
        track="Stop sharing with a school address"
        open={stop.asking}
        onOpenChange={(open) => !open && stop.cancel()}
        title={stop.title}
        busy={stop.pending}
        actions={
          <>
            <DialogCancel />
            <Button
              label={WORDS.stop}
              variant="danger"
              pending={stop.pending}
              onClick={stop.confirm}
            />
          </>
        }
      />
    </section>
  );
}

/** How many people or chapters the preview draws of each list. */
const PREVIEW_ROWS = 6;

/**
 * The ticks, and beside them the page they make, drawn by what draws the
 * school's own page. In a phone's window the page goes under the ticks.
 */
function ShareDialog({
  share,
  school,
  onClose,
}: {
  share: SchoolShare | null;
  school: CouncilSchool;
  onClose: () => void;
}) {
  const stacked = useWindowForm() === "rail";
  const form = useSchoolShareForm({
    share,
    school,
    previewing: true,
    onSaved: onClose,
  });
  useFailureToast(form.failure, {
    track: "school-section: not saved",
    retry: form.save,
  });
  const { page, failed, error, retry } = form.preview;
  const shown = useSchoolPageView(page);
  return (
    <Dialog
      open
      track={share ? WORDS.change : WORDS.addTitle}
      onOpenChange={(open) => !open && onClose()}
      title={share ? schoolShareName(share) : WORDS.addTitle}
      size="split"
      changed={form.changed}
      busy={form.pending}
      actions={
        <>
          <DialogCancel />
          <Button
            label={share ? WORDS.save : WORDS.add}
            type="submit"
            form="school-share"
            variant="main"
            pending={form.pending}
            unmet={form.unmet}
          />
        </>
      }
    >
      <div className={cn("fr:flex fr:gap-6", stacked && "fr:flex-col")}>
        <form
          id="school-share"
          className="fr:flex fr:min-w-0 fr:flex-1 fr:flex-col fr:gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            form.save();
          }}
        >
          {share ? null : (
            // Room for the line that refuses it: one that pushed the ticks
            // down as the field is left would move them from under the press.
            <div className={cn("fr:-mb-2", !form.problem && "fr:pb-6")}>
              <Field label={WORDS.address} error={form.problem}>
                <TextField
                  size="base"
                  type="email"
                  value={form.email}
                  autoFocus
                  autoComplete="off"
                  maxLength={320}
                  placeholder={schoolSharePlaceholder(school.domains)}
                  onChange={(event) => form.setEmail(event.target.value)}
                  onBlur={form.checkAddress}
                />
              </Field>
            </div>
          )}
          {form.groups.map((group) => (
            <fieldset
              key={group.title}
              className="fr:m-0 fr:flex fr:min-w-0 fr:flex-col fr:border-0 fr:p-0"
            >
              <legend className="fr:mb-2 fr:p-0 fr:text-meta fr:text-text-muted">
                {group.title}
              </legend>
              <Group>
                {group.pieces.map(({ piece, label, column }) => (
                  <div
                    key={piece}
                    className={cn(
                      "fr:border-t fr:border-line fr:py-2.5 fr:pr-control-inset fr:first:border-t-0",
                      column ? "fr:pl-10" : "fr:pl-control-inset",
                    )}
                  >
                    <Checkbox
                      track={`Share with school: ${piece}`}
                      checked={form.isTicked(piece)}
                      onCheckedChange={(on) => form.toggle(piece, on)}
                    >
                      {label}
                    </Checkbox>
                  </div>
                ))}
              </Group>
            </fieldset>
          ))}
          {share && form.problem ? (
            <p role="alert" className="fr:m-0 fr:text-meta fr:text-bad">
              {form.problem}
            </p>
          ) : null}
        </form>
        <section
          aria-label={WORDS.preview}
          className={cn(
            "fr:min-w-0",
            !stacked && "fr:relative fr:min-h-picker-list fr:flex-1",
          )}
        >
          {/* As tall as the ticks, whatever they make: the window holds still. */}
          <div
            className={cn(
              "fr:flex fr:flex-col fr:gap-2",
              !stacked && "fr:absolute fr:inset-0",
            )}
          >
            <h3 className="fr:m-0 fr:text-meta fr:font-regular fr:text-text-muted">
              {WORDS.preview}
            </h3>
            <div className="fr:min-h-0 fr:flex-1 fr:overflow-y-auto fr:rounded-group fr:border fr:border-line fr:bg-ground fr:p-4">
              {page ? (
                <SchoolPageBody page={page} shown={shown} most={PREVIEW_ROWS} />
              ) : failed ? (
                <ErrorCard
                  title={WORDS.previewFailed}
                  error={error}
                  onRetry={retry}
                />
              ) : (
                <Skeleton
                  label={WORDS.preview}
                  className="fr:flex fr:flex-col fr:gap-2"
                >
                  <SkeletonRow lead="person" />
                  <SkeletonRow lead="person" />
                  <SkeletonRow lead="person" />
                </Skeleton>
              )}
            </div>
          </div>
        </section>
      </div>
    </Dialog>
  );
}
