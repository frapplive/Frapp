import { useRef, useState, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { formatTimeOfDay } from "@repo/formatting";
import { useMemberDisplayNames, useViewerUserId } from "@repo/hooks";
import {
  councilEventDay,
  councilEventDone,
  councilEventWhen,
  councilPersonLine,
} from "@repo/hooks/council-events";
import {
  COUNCIL_VISIT_WORDS as WORDS,
  NOT_HERE_SHOWN,
  visitHeadline,
  visitMine,
  visitNotHere,
  visitPhase,
  visitShowsGoing,
  type CouncilVisitDetail,
  type CouncilVisitRole,
} from "@repo/hooks/council-visits";
import {
  councilVisitIsGone,
  useCouncilVisit,
  useCouncilVisitActions,
  useManagesCouncilVisits,
  useVisitAddPeople,
  useVisitPeople,
} from "@repo/hooks/use-council-visits";
import { useNowDate } from "@repo/hooks/use-now";
import { SHELL_PLACE_NAMES } from "@repo/validation";
import { WhoFinder } from "../calendar/who-finder";
import { Headline } from "../council/event-rows";
import { color, radius, size, space, text } from "@repo/theme/phone";
import { Popover, openBeside, type Box } from "@repo/ui/phone/popover";
import { Button } from "@repo/ui/phone/button";
import { IconButton } from "@repo/ui/phone/icon-button";
import { Face } from "@repo/ui/phone/face";
import { useFailureToast } from "@repo/ui/phone/failure-toast";
import { Header } from "../ui/header";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { LinkButton } from "@repo/ui/phone/link-button";
import { ChapterMark, markOf } from "@repo/ui/phone/chapter-mark";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { tellAs } from "@repo/ui/phone/toast";
import { SkeletonRecord } from "@repo/ui/phone/skeleton";

type Actions = ReturnType<typeof useCouncilVisitActions>;

/**
 * A council's event in a chapter's own Frapp, on the phone (#8909; boards
 * hp-2 to hp-4): how many of them have to be there, who the chapter picked to
 * go or who fills each role, and who came. Web's `CouncilVisitPage`.
 */
export function CouncilVisitScreen({ eventId }: { eventId: string }) {
  const read = useCouncilVisit(eventId);
  const visit = read.data;
  let body: ReactNode;
  if (visit) {
    body = <VisitBody visit={visit} />;
  } else if (councilVisitIsGone(read.error)) {
    body = <EmptyLine line={WORDS.gone} />;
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
    body = <SkeletonRecord label={WORDS.loading} />;
  }
  return (
    <Screen
      bar={{ backTo: SHELL_PLACE_NAMES.calendar }}

      refreshable
      header={<Header title={visit?.name} />}
    >
      {body}
    </Screen>
  );
}

function VisitBody({ visit }: { visit: CouncilVisitDetail }) {
  const now = useNowDate();
  const viewerId = useViewerUserId();
  const manages = useManagesCouncilVisits();
  const actions = useCouncilVisitActions(visit.id, tellAs("council-visit"));
  const { nameFor } = useMemberDisplayNames();
  const phase = visitPhase(visit, now);
  const over = councilEventDone(visit, now);
  const headline = visitHeadline(visit, now);
  const mine = visitMine(visit, viewerId, now, formatTimeOfDay);
  const answer = mine?.answer;

  return (
    <View style={styles.body}>
      <View style={styles.top}>
        <View style={[styles.council, styles.inset]}>
          <ChapterMark {...markOf(visit.council)} size="wide" />
          <Text style={styles.councilName}>{visit.council.name}</Text>
        </View>
        <View style={[styles.head, styles.inset]}>
          <Text style={styles.when}>
            {over
              ? councilEventDay(visit.starts_at, now)
              : councilEventWhen(visit.starts_at, now)}
          </Text>
          {visit.location?.trim() ? (
            <Text style={styles.facts}>{visit.location.trim()}</Text>
          ) : null}
        </View>
      </View>
      {mine ? (
        <Group>
          <Row
            size="base"
            lead={<Person id={viewerId} name={viewerId && nameFor(viewerId)} />}
            title={mine.title}
            meta={mine.detail ?? undefined}
            trailing={
              answer ? (
                <Button
                  size="small"
                  label={answer.label}
                  track="council visit: answer"
                  pending={actions.answering}
                  onPress={() => actions.setCant(answer.cant)}
                />
              ) : undefined
            }
          />
        </Group>
      ) : null}
      {visit.description?.trim() ? (
        <Text selectable style={[styles.words, styles.inset]}>
          {visit.description.trim()}
        </Text>
      ) : null}
      {headline ? (
        <Headline
          words={headline.words}
          share={headline.share}
          late={headline.short}
        />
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
            <View>
              <SectionHeader
                title={over ? WORDS.thereList : WORDS.hereList}
                count={visit.here_people.length}
              />
              <Group>
                {visit.here_people.map((person) => (
                  <Row
                    key={person.id}
                    size="base"
                    lead={<Person id={person.user_id} name={person.name} />}
                    title={person.name}
                    meta={councilPersonLine(person) ?? undefined}
                    trailing={
                      <Text style={styles.aside}>
                        {[
                          ...(person.typed ? [WORDS.typed] : []),
                          formatTimeOfDay(person.checked_in_at),
                        ].join(" · ")}
                      </Text>
                    }
                  />
                ))}
              </Group>
            </View>
          ) : null}
          <NotHere visit={visit} over={over} />
        </>
      )}
    </View>
  );
}

/** Someone's face: a member's own photo or tint, initials for a typed name. */
function Person({
  id,
  name,
}: {
  id: string | null | undefined;
  name: string | null | undefined;
}) {
  const { avatarFor, avatarTintFor } = useMemberDisplayNames();
  return (
    <Face
      size="small"
      name={name}
      src={id ? avatarFor(id) : null}
      tint={id ? avatarTintFor(id) : null}
    />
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
  const header = useRef<View>(null);
  const [at, setAt] = useState<Box | null>(null);
  const add = useVisitAddPeople(visit, edits);
  useFailureToast(add.failure, {
    track: "council visit: add people failed",
    retry: add.tryAgain,
  });
  return (
    <View>
      <View ref={header} collapsable={false}>
        <SectionHeader
          title={WORDS.going}
          count={visit.going}
          action={
            edits ? (
              <LinkButton
                label={WORDS.addPeople}
                onPress={() => openBeside(header.current, setAt)}
              />
            ) : undefined
          }
        />
      </View>
      <Popover
        wide
        at={at}
        label={WORDS.addPeople}
        onClose={() => {
          setAt(null);
          add.dismiss();
        }}
      >
        <WhoFinder
          peopleOnly
          label={WORDS.addPeople}
          choices={add.choices}
          loading={add.loading}
          picked={add.picked}
          held={add.held}
          onToggle={add.toggle}
          submit={{
            ...add.submit,
            onPress: async () => {
              const added = await add.submit.onPress();
              if (added) setAt(null);
              return added;
            },
          }}
        />
      </Popover>
      {visit.going_people.length > 0 ? (
        <Group>
          {visit.going_people.map((person) => (
            <Row
              key={person.user_id}
              size="base"
              lead={<Person id={person.user_id} name={person.name} />}
              title={person.name}
              meta={person.title ?? undefined}
              trailing={
                person.cant || edits ? (
                  <View style={styles.actions}>
                    {person.cant ? (
                      <Text style={styles.cant}>{WORDS.cant}</Text>
                    ) : null}
                    {edits ? (
                      <IconButton
                        size="small"
                        symbol="close"
                        label={WORDS.remove(person.name)}
                        track="council visit: take off"
                        busy={actions.takingOff === person.user_id}
                        onPress={() => actions.takeOff(person.user_id)}
                      />
                    ) : null}
                  </View>
                ) : undefined
              }
            />
          ))}
        </Group>
      ) : (
        <EmptyLine line={WORDS.nobodyPicked} />
      )}
    </View>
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
    <View>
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
    </View>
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
  const row = useRef<View>(null);
  const [at, setAt] = useState<Box | null>(null);
  const [first] = role.people;
  const label = first
    ? WORDS.changeFor(role.label)
    : WORDS.chooseFor(role.label);
  return (
    <View ref={row} collapsable={false}>
      <Row
        size="base"
        lead={
          first ? (
            <Person id={first.user_id} name={first.name} />
          ) : (
            <View style={styles.nobody} />
          )
        }
        title={role.label}
        meta={
          role.people.map((person) => person.name).join(", ") || WORDS.nobodyYet
        }
        trailing={
          onChoose ? (
            <Button
              size="small"
              label={first ? WORDS.change : WORDS.choose}
              says={label}
              track="council visit: choose role"
              pending={pending}
              onPress={() => openBeside(row.current, setAt)}
            />
          ) : undefined
        }
      />
      <Popover wide at={at} label={label} onClose={() => setAt(null)}>
        <WhoFinder
          peopleOnly
          label={label}
          choices={who.people}
          loading={who.loading}
          picked={(choice) => choice.id === first?.user_id}
          onToggle={(choice, on) => {
            setAt(null);
            onChoose?.(on ? choice.id : null);
          }}
        />
      </Popover>
    </View>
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
  const missing = visitNotHere(visit, people);
  if (missing.length === 0) return null;
  return (
    <View>
      <SectionHeader
        title={over ? WORDS.notThere : WORDS.notHere}
        count={missing.length}
        action={
          missing.length > NOT_HERE_SHOWN ? (
            <LinkButton
              label={all ? WORDS.showLess : WORDS.showAll}
              onPress={() => setAll(!all)}
            />
          ) : undefined
        }
      />
      <Group>
        {(all ? missing : missing.slice(0, NOT_HERE_SHOWN)).map((person) => (
          <Row
            key={person.id}
            size="base"
            lead={<Person id={person.id} name={person.name} />}
            title={person.name}
          />
        ))}
      </Group>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { gap: space[1] },
  when: { ...text("body", "semibold"), color: color.text },
  facts: { ...text("label"), color: color.textMuted },
  body: { gap: space[5] },
  top: { gap: space[3] },
  inset: { paddingHorizontal: size.screenInset },
  council: { flexDirection: "row", alignItems: "center", gap: space[2] },
  councilName: {
    ...text("label", "semibold"),
    color: color.textMuted,
    flexShrink: 1,
  },
  words: { ...text("body"), color: color.text },
  aside: {
    ...text("label"),
    color: color.textMuted,
    fontVariant: ["tabular-nums"],
  },
  actions: { flexDirection: "row", alignItems: "center", gap: space[2] },
  cant: { ...text("label"), color: color.warn },
  nobody: {
    width: size.faceSmall,
    height: size.faceSmall,
    borderRadius: radius.full,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: color.warn,
  },
});
