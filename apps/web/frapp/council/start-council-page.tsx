"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  councilStepErrorCopy,
  startFailureOf,
  useAccessibleChapters,
  useCreateCouncil,
  useMySchools,
  useStartFunnel,
  useStartStepFailed,
  useStartStepReached,
} from "@repo/hooks";
import {
  COUNCIL_CUSTOM_TITLE_KEY,
  COUNCIL_DRAFT_WORDS,
  COUNCIL_NAME_MAX,
  COUNCIL_REFERENCE_MAX,
  COUNCIL_PROFILES,
  COUNCIL_TITLE_MAX,
  COUNCIL_TYPES,
  EMPTY_COUNCIL_DRAFT,
  START_COUNCIL_COPY as COPY,
  councilDraftProblem,
  councilNameValue,
  pickableCouncilTitles,
  type CouncilDraft,
  type CouncilDraftField,
  type CouncilType,
} from "@repo/validation";
import { useSelectChapter } from "@/lib/auth/select-chapter";
import { useAuthUserId } from "@/lib/auth/use-auth-user-id";
import { useNetwork } from "@/lib/providers/network-provider";
import { AcceptanceLabel } from "../gate/terms-page";
import { SchoolVerify } from "../onboarding/school-verify";
import { HOME_PATH, JOIN_PATH } from "../routes";
import { useConfirmDropUploads } from "../shell/confirm-drop-uploads";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import {
  actionFailure,
  type ActionFailure,
  useFailureToast,
} from "../ui/failure-toast";
import { Field, TextField } from "../ui/field";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { Picker, type PickerOption } from "../ui/picker";
import { Group, Row } from "../ui/row";
import { ErrorCard, Skeleton, SkeletonLine } from "../ui/states";
import { Window } from "../ui/window";

/** Where the founder lands once the council is open: the app's first page. */
export const COUNCIL_LANDING_PATH = HOME_PATH;

const TYPE_OPTIONS: readonly PickerOption<CouncilType>[] = COUNCIL_TYPES.map(
  (type) => ({
    value: type,
    label: COUNCIL_PROFILES[type].label,
    detail: COUNCIL_PROFILES[type].description,
  }),
);

/**
 * Start a council in the new Frapp (3H step 3, #7695; board
 * P3HStartCouncil): one short form in a narrow pane in the middle of the
 * window, outside the shell, since a founder may have no chapter yet. The
 * way creating a Slack workspace or a Discord server is one short form:
 * the name (offered as "RPI IFC" and following the type until it is typed
 * over), the school (the founder's verified one, or a pick when they have
 * several), the type, the founder's own title (the type's titles, or
 * Something else and their own words), its website or Instagram, which the
 * Frapp team checks it by (#8756), and the Terms. Start council waits
 * on the first thing missing and says what it is (`councilDraftProblem`,
 * the rule today's page reads too).
 *
 * The rules are today's (`components/councils/start-council.tsx`;
 * `school-layer.md` § 5.3): a verified student starts their school's
 * council of a type it doesn't have yet, holding Council admin until the
 * real President takes it. On success the council becomes the open space
 * through the same helper as a chapter's, and the founder lands in it;
 * inviting delegates is the Chapters page's "...". A council made but not
 * opened is opened again by the same button rather than made twice.
 *
 * With no verified school the form can't start: it says so and asks for
 * the school email in the same pane (`SchoolVerify`, #8150), then the form
 * follows once the school is proved.
 *
 * It records the start funnel's council steps (#8874): the school, the
 * form, and asking for the council. The schools not loading fails the
 * first, because that read is the check. A council made is finished, opened
 * or not.
 */
export function StartCouncilPage() {
  const router = useRouter();
  const schools = useMySchools();
  const memberships = useAccessibleChapters();
  const createCouncil = useCreateCouncil();
  const selectChapter = useSelectChapter();
  const { confirmDrop, dialog: dropDialog } = useConfirmDropUploads();
  const [draft, setDraft] = useState<CouncilDraft>(EMPTY_COUNCIL_DRAFT);
  const [checked, setChecked] = useState(false);
  const [failure, setFailure] = useState<ActionFailure | null>(null);
  const [unopened, setUnopened] = useState<{ id: string; name: string } | null>(
    null,
  );
  const [opening, setOpening] = useState(false);
  const { isOffline } = useNetwork();
  const record = useStartFunnel({
    app: "web",
    enabled: useAuthUserId() !== null,
  });
  useStartStepReached(
    record,
    schools.data
      ? { step: schools.data.length > 0 ? "describe-council" : "verify-school" }
      : null,
  );
  useStartStepFailed(
    record,
    "verify-school",
    schools.isError && !schools.data ? schools.error : null,
    isOffline,
  );

  useFailureToast(failure, {
    track: "start-council-page: failed",
    retry: () => void submit(),
  });

  const hasSpace =
    Array.isArray(memberships.data) && memberships.data.length > 0;
  // Close goes back where the founder came from: their space, or joining.
  const onClose = () => router.push(hasSpace ? HOME_PATH : JOIN_PATH);

  const frame = (body: React.ReactNode, action?: React.ReactNode) => (
    <Window className="fr:items-center fr:justify-center">
      <Pane
        width="narrow"
        aria-label={COPY.title}
        className="fr:max-h-full fr:flex-none"
      >
        <PaneHeader title={COPY.title} action={action} onClose={onClose} />
        <PaneBody>{body}</PaneBody>
      </Pane>
      {dropDialog}
    </Window>
  );

  if (schools.isPending) {
    return frame(
      <Skeleton label={COPY.title}>
        <div className="fr:flex fr:flex-col fr:gap-4">
          <SkeletonLine width="long" />
          <SkeletonLine width="long" />
          <SkeletonLine width="long" />
        </div>
      </Skeleton>,
    );
  }
  if (schools.isError && !schools.data) {
    return frame(
      <ErrorCard
        error={schools.error}
        onRetry={() => void schools.refetch()}
        retrying={schools.isFetching}
      />,
    );
  }

  const mine = schools.data ?? [];
  // No verified school: the school email step, in this pane (#8150). Its
  // confirm refreshes `useMySchools`, so the form follows by itself.
  if (mine.length === 0) {
    return frame(
      <div className="fr:flex fr:flex-col fr:gap-4">
        <p className="fr:m-0 fr:text-body fr:text-text-muted">
          {COPY.noSchool}
        </p>
        <SchoolVerify record={record} onDone={() => void schools.refetch()} />
      </div>,
    );
  }

  // One school is the school; several are a pick.
  const schoolId =
    draft.schoolId ?? (mine.length === 1 ? mine[0]!.school.id : null);
  const school = mine.find((row) => row.school.id === schoolId)?.school;
  const effective: CouncilDraft = { ...draft, schoolId };
  const name = councilNameValue(effective, school);
  const found = councilDraftProblem(effective, name);
  // With a verified school or several, a missing school is one to pick.
  const problem =
    found?.field === "school" ? { ...found, message: COPY.pickSchool } : found;
  const titleOptions: PickerOption<string>[] = [
    ...(effective.type ? pickableCouncilTitles(effective.type) : []).map(
      (title) => ({ value: title.key, label: title.name }),
    ),
    { value: COUNCIL_CUSTOM_TITLE_KEY, label: COPY.somethingElse },
  ];
  const busy = createCouncil.isPending || opening;
  const errorFor = (field: CouncilDraftField) =>
    checked && problem?.field === field && field !== "terms"
      ? problem.message
      : null;

  function update(patch: Partial<CouncilDraft>) {
    setDraft((current) => ({ ...current, ...patch }));
    setFailure(null);
  }

  async function openCouncil(council: { id: string; name: string }) {
    setOpening(true);
    // `useSelectChapter` answers false rather than throwing; going on would
    // leave the founder in the space they came from.
    if (await selectChapter(council.id)) {
      setUnopened(null);
      // A full load: every read on screen belongs to the space left.
      window.location.assign(COUNCIL_LANDING_PATH);
      return;
    }
    setOpening(false);
    setUnopened(council);
    setFailure({ line: COPY.openFailed(council.name), retry: true });
  }

  async function submit(event?: FormEvent) {
    event?.preventDefault();
    if (busy) return;
    if (unopened) {
      setFailure(null);
      await openCouncil(unopened);
      return;
    }
    setChecked(true);
    setFailure(null);
    if (problem) return;
    // Bulk upload's batch ends with the space: ask first (#3499).
    if (!(await confirmDrop("switch"))) return;
    // A failure still standing means the same form is asked for again.
    if (!failure) record({ step: "describe-council", outcome: "finished" });
    record({ step: "open-council", outcome: "reached" });
    const custom = effective.titleKey === COUNCIL_CUSTOM_TITLE_KEY;
    const reference = effective.reference.trim();
    let made = false;
    try {
      const council = await createCouncil.mutateAsync({
        school_id: effective.schoolId!,
        council_type: effective.type!,
        name: name.trim(),
        title_key: effective.titleKey!,
        ...(custom ? { custom_title: effective.customTitle.trim() } : {}),
        ...(reference ? { reference } : {}),
        accept_terms_privacy: true,
      });
      made = true;
      record({ step: "open-council", outcome: "finished" });
      await openCouncil({ id: council.id, name: council.name });
    } catch (error) {
      if (!made) {
        record({
          step: "open-council",
          outcome: "failed",
          reason: startFailureOf(error, isOffline),
        });
      }
      setFailure(
        actionFailure(error, councilStepErrorCopy(error, COPY.createFailed)),
      );
    }
  }

  const action = (
    <Button
      track="start-council-page: open"
      variant="main"
      pending={busy}
      // Greyed with what it waits on; once only the Terms are left, that.
      unmet={unopened || !problem ? null : COUNCIL_DRAFT_WORDS[problem.field]}
      onClick={() => void submit()}
    >
      {unopened ? COPY.open(unopened.name) : COPY.submit}
    </Button>
  );

  return frame(
    <form
      noValidate
      className="fr:flex fr:flex-col fr:gap-5"
      onSubmit={(event) => void submit(event)}
    >
      {/* Start sits in the header, outside the form. With two fields, Enter
          sends a form only when it holds a submit of its own. */}
      <input type="submit" hidden />
      <Field label={COPY.nameLabel} error={errorFor("name")}>
        <TextField
          value={name}
          maxLength={COUNCIL_NAME_MAX}
          autoComplete="off"
          disabled={busy}
          onChange={(event) => update({ name: event.target.value })}
        />
      </Field>
      <Group>
        <Row
          title={COPY.schoolLabel}
          meta={errorFor("school") ?? undefined}
          trailing={
            mine.length === 1 && school ? (
              <span className="fr:text-label fr:text-text-muted">
                {school.name}
              </span>
            ) : (
              <Picker
                label={COPY.schoolLabel}
                value={schoolId}
                placeholder={COPY.schoolLabel}
                align="end"
                disabled={busy}
                onChange={(next) => update({ schoolId: next })}
                options={mine.map((row) => ({
                  value: row.school.id,
                  label: row.school.name,
                }))}
              />
            )
          }
        />
        <Row
          title={COPY.typeLabel}
          meta={errorFor("type") ?? undefined}
          trailing={
            <Picker
              label={COPY.typeLabel}
              value={effective.type}
              placeholder={COPY.typePlaceholder}
              align="end"
              disabled={busy}
              // A title picked for another type isn't one this type seeds.
              onChange={(next) => update({ type: next, titleKey: null })}
              options={TYPE_OPTIONS}
            />
          }
        />
        <Row
          title={COPY.titleLabel}
          meta={errorFor("title") ?? undefined}
          trailing={
            <Picker
              label={COPY.titleLabel}
              value={effective.titleKey}
              placeholder={COPY.titlePlaceholder}
              align="end"
              disabled={busy || !effective.type}
              onChange={(next) => update({ titleKey: next })}
              options={titleOptions}
            />
          }
        />
      </Group>
      {effective.titleKey === COUNCIL_CUSTOM_TITLE_KEY ? (
        <Field label={COPY.customTitleLabel} error={errorFor("customTitle")}>
          <TextField
            value={effective.customTitle}
            placeholder={COPY.customTitlePlaceholder}
            maxLength={COUNCIL_TITLE_MAX}
            autoComplete="off"
            autoFocus
            disabled={busy}
            onChange={(event) => update({ customTitle: event.target.value })}
          />
        </Field>
      ) : null}
      <Field label={COPY.referenceLabel}>
        <TextField
          value={effective.reference}
          placeholder={COPY.referencePlaceholder}
          maxLength={COUNCIL_REFERENCE_MAX}
          autoComplete="off"
          disabled={busy}
          onChange={(event) => update({ reference: event.target.value })}
        />
      </Field>
      <Checkbox
        checked={effective.accepted}
        disabled={busy}
        onCheckedChange={(accepted) => update({ accepted })}
      >
        <AcceptanceLabel />
      </Checkbox>
    </form>,
    action,
  );
}
