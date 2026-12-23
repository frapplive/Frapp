"use client";

import { useState, type ReactNode } from "react";
import { formatTimeOfDay } from "@repo/formatting";
import { useMemberDisplayNames, useViewerUserId } from "@repo/hooks";
import {
  COUNCIL_VISIT_WORDS as WORDS,
  NOT_HERE_SHOWN,
  visitHeadline,
  visitMine,
  visitNotHere,
  visitPhase,
  visitShowsGoing,
  type CouncilVisitDetail,
  type CouncilVisitGoing,
  type CouncilVisitPerson,
  type CouncilVisitRole,
} from "@repo/hooks/council-visits";
import {
  councilEventDay,
  councilEventOver,
  councilEventWhen,
  councilPersonLine,
} from "@repo/hooks/council-events";
import {
  councilVisitIsGone,
  useCouncilVisit,
  useCouncilVisitActions,
  useManagesCouncilVisits,
  useVisitAddPeople,
  useVisitPeople,
} from "@repo/hooks/use-council-visits";
import { useNowDate } from "@repo/hooks/use-now";
import {
  PANEL_MARK,
  usePanelBack,
  usePanelDayBack,
} from "../calendar/calendar-panel";
import { WhoFinder } from "../calendar/who-finder";
import { MemberMark } from "../council/recruitment-tables";
import { Button } from "../ui/button";
import { Face } from "../ui/face";
import { useFailureToast } from "../ui/failure-toast";
import { IconButton } from "../ui/icon-button";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { ProgressBar } from "../ui/progress";
import { RecordBars } from "../ui/record-bars";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { EmptyLine, ErrorCard } from "../ui/states";
import { S } from "../ui/symbol";
import { tellAs } from "../ui/toast";

type Actions = ReturnType<typeof useCouncilVisitActions>;

/**
 * A council's event in a chapter's own Frapp (#8909; boards he-1 to he-3),
 * beside Calendar's list as the chapter's own events open: how many of them
 * have to be there, who the chapter picked to go or who fills each role, and
 * who came. What a chapter plans here only the chapter sees; the council
 * reads who checked in.
 */
export function CouncilVisitPage({
  eventId,
  narrow,
}: {
  eventId: string;
  /** The page takes the list's place instead of sitting beside it. */
  narrow: boolean;
}) {
  const read = useCouncilVisit(eventId);
  const panelBack = usePanelBack();
  const dayBack = usePanelDayBack();
  const docked = !narrow;
  const visit = read.data;

  let body: ReactNode;
  if (visit) {
    body = <VisitBody visit={visit} />;
  } else if (councilVisitIsGone(read.error)) {
    body = <EmptyLine>{WORDS.gone}</EmptyLine>;
  } else if (read.isError) {
    body = (
      <ErrorCard
        title={WORDS.cantLoad}
        error={read.error}
        retrying={read.isFetching}
        onRetry={() => void read.refetch()}
      />
    );
  } else {
    body = <RecordBars label={WORDS.loading} />;
  }

  return (
    <Pane
      width={docked ? "side" : "fill"}
      aria-label={visit?.name ?? WORDS.eyebrow}
      {...{ [PANEL_MARK]: "" }}
    >
      <PaneHeader
        compact={docked}
        lead={visit ? <MemberMark chapter={visit.council} /> : undefined}
        title={visit?.council.name ?? WORDS.eyebrow}
        back={docked ? dayBack : (dayBack ?? panelBack)}
        onClose={docked ? panelBack.onBack : undefined}
      />
      <PaneBody>{body}</PaneBody>
    </Pane>
  );
}

function VisitBody({ visit }: { visit: CouncilVisitDetail }) {
  const now = useNowDate();
  const viewerId = useViewerUserId();
  const manages = useManagesCouncilVisits();
  const actions = useCouncilVisitActions(visit.id, tellAs("council-visit"));
  const phase = visitPhase(visit, now);
  const over = councilEventOver(visit, now) && !visit.check_in_open;
  const headline = visitHeadline(visit, now);
  const mine = visitMine(visit, viewerId, now, formatTimeOfDay);
  const { avatarFor, avatarTintFor, nameFor } = useMemberDisplayNames();

  return (
    <>
      <div className="fr:flex fr:flex-col fr:gap-1">
        <h2 className="fr:m-0 fr:break-words fr:text-display fr:font-normal fr:text-text">
          {visit.name}
        </h2>
        <p className="fr:m-0 fr:text-body fr:font-semibold fr:text-text">
          {over
            ? councilEventDay(visit.starts_at, now)
            : councilEventWhen(visit.starts_at, now)}
        </p>
        {visit.location?.trim() ? (
          <p className="fr:m-0 fr:text-label fr:text-text-muted">
            {visit.location.trim()}
          </p>
        ) : null}
      </div>
      {mine ? (
        <Group>
          <Row
            size="compact"
            lead={
              <Face
                name={viewerId ? nameFor(viewerId) : null}
                src={viewerId ? avatarFor(viewerId) : null}
                tint={viewerId ? avatarTintFor(viewerId) : null}
              />
            }
            title={mine.title}
            meta={mine.detail ?? undefined}
            trailing={
              mine.answer ? (
                <Button
                  size="small"
                  track="council visit: answer"
                  pending={actions.answering}
                  onClick={() => actions.setCant(mine.answer!.cant)}
                >
                  {mine.answer.label}
                </Button>
              ) : undefined
            }
          />
        </Group>
      ) : null}
      {visit.description?.trim() ? (
        <p className="fr:m-0 fr:max-w-prose fr:text-body fr:break-words fr:whitespace-pre-wrap fr:text-text">
          {visit.description.trim()}
        </p>
      ) : null}
      {headline ? (
        <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-x-4 fr:gap-y-2">
          <p className="fr:m-0 fr:text-title fr:text-text fr:tabular-nums">
            {headline.words}
          </p>
          {headline.share === null ? null : (
            <ProgressBar
              share={headline.share}
              fillClass={headline.short ? "fr:bg-warn" : undefined}
              className="fr:min-w-time-column fr:max-w-popover fr:flex-1"
            />
          )}
        </div>
      ) : null}
      {visit.roles.length > 0 ? (
        <Roles visit={visit} edits={manages && !over} actions={actions} />
      ) : null}
      {phase === "ahead" ? (
        visitShowsGoing(visit, manages) ? (
          <Going visit={visit} edits={manages && !over} actions={actions} />
        ) : null
      ) : (
        <>
          {visit.here_people.length > 0 ? (
            <section className="fr:flex fr:flex-col fr:gap-2">
              <SectionHeader
                title={over ? WORDS.thereList : WORDS.hereList}
                count={visit.here_people.length}
              />
              <Group>
                {visit.here_people.map((person) => (
                  <HereRow key={person.id} person={person} />
                ))}
              </Group>
            </section>
          ) : null}
          <NotHere visit={visit} over={over} />
        </>
      )}
    </>
  );
}

/** Who the chapter picked to go, and the finder that picks them. */
function Going({
  visit,
  edits,
  actions,
}: {
  visit: CouncilVisitDetail;
  edits: boolean;
  actions: Actions;
}) {
  const add = useVisitAddPeople(visit, edits);
  useFailureToast(add.failure, {
    track: "council visit: add people failed",
    retry: add.tryAgain,
  });
  return (
    <section className="fr:flex fr:flex-col fr:gap-2">
      <SectionHeader
        title={WORDS.going}
        count={edits ? `${visit.going} · ${WORDS.onlyYou}` : visit.going}
        action={
          edits ? (
            <WhoFinder
              peopleOnly
              label={WORDS.addPeople}
              choices={add.choices}
              loading={add.loading}
              picked={add.picked}
              held={add.held}
              onToggle={add.toggle}
              submit={add.submit}
              onDismiss={add.dismiss}
              trigger={<LinkButton>{WORDS.addPeople}</LinkButton>}
            />
          ) : undefined
        }
      />
      {visit.going_people.length > 0 ? (
        <Group>
          {visit.going_people.map((person) => (
            <GoingRow
              key={person.user_id}
              person={person}
              removing={actions.takingOff === person.user_id}
              onRemove={
                edits ? () => actions.takeOff(person.user_id) : undefined
              }
            />
          ))}
        </Group>
      ) : (
        <EmptyLine>{WORDS.nobodyPicked}</EmptyLine>
      )}
    </section>
  );
}

function GoingRow({
  person,
  removing,
  onRemove,
}: {
  person: CouncilVisitGoing;
  removing: boolean;
  onRemove?: () => void;
}) {
  const { avatarFor, avatarTintFor } = useMemberDisplayNames();
  return (
    <Row
      size="compact"
      lead={
        <Face
          name={person.name}
          src={avatarFor(person.user_id)}
          tint={avatarTintFor(person.user_id)}
        />
      }
      title={person.name}
      meta={person.title ?? undefined}
      trailing={
        <>
          {person.cant ? (
            <span className="fr:text-label fr:whitespace-nowrap fr:text-warn">
              {WORDS.cant}
            </span>
          ) : null}
          {onRemove ? (
            <IconButton
              size="small"
              label={WORDS.remove(person.name)}
              word={WORDS.removeWord}
              track="council visit: take off"
              disabled={removing}
              onClick={onRemove}
            >
              <S.close />
            </IconButton>
          ) : null}
        </>
      }
    />
  );
}

/** The roles the council asked for, and who fills each. */
function Roles({
  visit,
  edits,
  actions,
}: {
  visit: CouncilVisitDetail;
  edits: boolean;
  actions: Actions;
}) {
  const who = useVisitPeople(edits);
  return (
    <section className="fr:flex fr:flex-col fr:gap-2">
      <SectionHeader title={WORDS.roles} count={visit.roles.length} />
      <Group>
        {visit.roles.map((role) => (
          <RoleRow
            key={role.label}
            role={role}
            who={who}
            pending={actions.choosing === role.label}
            onChoose={
              edits ? (userId) => actions.choose(role.label, userId) : undefined
            }
          />
        ))}
      </Group>
    </section>
  );
}

function RoleRow({
  role,
  who,
  pending,
  onChoose,
}: {
  role: CouncilVisitRole;
  who: ReturnType<typeof useVisitPeople>;
  pending: boolean;
  onChoose?: (userId: string | null) => void;
}) {
  const { avatarFor, avatarTintFor } = useMemberDisplayNames();
  const [first] = role.people;
  const label = first
    ? WORDS.changeFor(role.label)
    : WORDS.chooseFor(role.label);
  return (
    <Row
      size="compact"
      lead={
        first ? (
          <Face
            name={first.name}
            src={avatarFor(first.user_id)}
            tint={avatarTintFor(first.user_id)}
          />
        ) : (
          <span
            aria-hidden="true"
            className="fr:size-face fr:shrink-0 fr:rounded-full fr:border fr:border-dashed fr:border-warn"
          />
        )
      }
      title={role.label}
      meta={
        role.people.map((person) => person.name).join(", ") || WORDS.nobodyYet
      }
      trailing={
        // Whoever holds the chapter's own role of that name needs no choosing.
        onChoose && (!first || role.chosen) ? (
          <WhoFinder
            peopleOnly
            once
            label={label}
            choices={who.people}
            loading={who.loading}
            picked={(choice) => choice.id === first?.user_id}
            onToggle={(choice, on) => onChoose(on ? choice.id : null)}
            trigger={
              <Button
                size="small"
                track="council visit: choose role"
                aria-label={label}
                pending={pending}
              >
                {first ? WORDS.change : WORDS.choose}
              </Button>
            }
          />
        ) : undefined
      }
    />
  );
}

function HereRow({ person }: { person: CouncilVisitPerson }) {
  const { avatarFor, avatarTintFor } = useMemberDisplayNames();
  return (
    <Row
      size="compact"
      lead={
        <Face
          name={person.name}
          src={person.user_id ? avatarFor(person.user_id) : null}
          tint={person.user_id ? avatarTintFor(person.user_id) : null}
        />
      }
      title={person.name}
      meta={councilPersonLine(person) ?? undefined}
      trailing={
        <span className="fr:flex fr:items-center fr:gap-3 fr:text-label fr:whitespace-nowrap fr:text-text-muted fr:tabular-nums">
          {person.typed ? <span>{WORDS.typed}</span> : null}
          <time dateTime={person.checked_in_at}>
            {formatTimeOfDay(person.checked_in_at)}
          </time>
        </span>
      }
    />
  );
}

/** Who was expected and isn't here, the first few until Show all. */
function NotHere({
  visit,
  over,
}: {
  visit: CouncilVisitDetail;
  over: boolean;
}) {
  const [all, setAll] = useState(false);
  const { people } = useVisitPeople(visit.need_kind === "percent");
  const { avatarFor, avatarTintFor } = useMemberDisplayNames();
  const missing = visitNotHere(visit, people);
  if (missing.length === 0) return null;
  const more = missing.length > NOT_HERE_SHOWN;
  return (
    <section className="fr:flex fr:flex-col fr:gap-2">
      <SectionHeader
        title={over ? WORDS.notThere : WORDS.notHere}
        count={missing.length}
        action={
          more ? (
            <LinkButton aria-expanded={all} onClick={() => setAll(!all)}>
              {all ? WORDS.showLess : WORDS.showAll}
            </LinkButton>
          ) : undefined
        }
      />
      <Group>
        {(all ? missing : missing.slice(0, NOT_HERE_SHOWN)).map((person) => (
          <Row
            key={person.id}
            size="compact"
            lead={
              <Face
                name={person.name}
                src={avatarFor(person.id)}
                tint={avatarTintFor(person.id)}
              />
            }
            title={person.name}
          />
        ))}
      </Group>
    </section>
  );
}
