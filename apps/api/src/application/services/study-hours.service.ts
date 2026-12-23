import { Inject, Injectable, Logger } from '@nestjs/common';
import { addIsoDays } from '@repo/formatting';
import { isStudyRequirementMinutes } from '@repo/validation';
import type { Member } from '#domain/entities/member.entity';
import type {
  StudyHourRequirement,
  StudyHoursEntry,
  StudyRequirementKind,
} from '#domain/entities/study-hour-requirement.entity';
import { InvalidInputError, NotFoundError } from '#domain/errors/domain-error';
import {
  MEMBER_REPOSITORY,
  type IMemberRepository,
} from '#domain/repositories/member.repository.interface';
import {
  SEMESTER_ARCHIVE_REPOSITORY,
  type ISemesterArchiveRepository,
} from '#domain/repositories/semester-archive.repository.interface';
import {
  STUDY_HOURS_REPOSITORY,
  STUDY_SESSION_REPOSITORY,
  type IStudyHoursRepository,
  type IStudySessionRepository,
  type StudyWindow,
} from '#domain/repositories/study.repository.interface';
import {
  USER_REPOSITORY,
  type IUserRepository,
} from '#domain/repositories/user.repository.interface';
import {
  resolveArchiveRange,
  resolveWindowSince,
} from '#domain/utils/points-window';
import { dayStartIn, isWeekStart, weekStartAt } from '#domain/utils/study-week';
import { durationWords } from '#domain/utils/duration-words';
import { localDateIn, parseLocalDate } from '#domain/utils/zoned-time';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { NotificationService } from './notification.service';
import { RbacService } from './rbac.service';
import { isLapsed } from './study-timer.service';

/** One stretch of study as a list shows it. */
export interface StudySessionLine {
  kind: 'hosted' | 'alone';
  id: string;
  event_id: string | null;
  name: string | null;
  location: string | null;
  starts_at: string;
  ends_at: string | null;
  minutes: number;
  marked_by_name: string | null;
  /** Whether it can be taken off. */
  removable: boolean;
}

/** What a member owes, and how much of it is done. */
export interface StudyOwed {
  kind: StudyRequirementKind;
  minutes: number;
  due_on: string | null;
  done_minutes: number;
}

/** A member's own study hours. */
export interface MemberStudyHours {
  /** The Sunday of this week where they are. */
  week_start: string;
  week_minutes: number;
  semester_minutes: number;
  owed: StudyOwed | null;
}

export interface MyStudyHours extends MemberStudyHours {
  /** Whether they can start the timer: alumni keep no study hours. */
  can_start: boolean;
  /** Their timer, while it runs. */
  running: { id: string; started_at: string } | null;
  /** This semester's, newest first. */
  sessions: StudySessionLine[];
}

interface Person {
  user_id: string;
  display_name: string;
  avatar_url: string | null;
}

export interface StudyWeekMember extends Person {
  owed: StudyOwed;
  /** What counted toward it in the week shown, newest first. */
  sessions: StudySessionLine[];
}

export interface StudyWeek {
  week_start: string;
  members: StudyWeekMember[];
}

export interface StudySemesterMember extends Person {
  sessions: number;
  minutes: number;
}

export interface StudySemester {
  /** The archive's id, or null for the semester running now. */
  id: string | null;
  label: string | null;
  hosted_sessions: number;
  /** Members with any study time. */
  people: number;
  minutes: number;
  /** Every member, most time first, then by name. */
  members: StudySemesterMember[];
  /** Past semesters, newest first, to step back through. */
  past: { id: string; label: string }[];
}

export interface StudyPersonWeek {
  week_start: string;
  minutes: number;
  owed: StudyOwed | null;
  sessions: StudySessionLine[];
}

export interface StudyPerson extends Person {
  /** Whether hours can be set for them: a member, and not an alumnus. */
  can_owe: boolean;
  /** What they owe now. */
  owed: StudyOwed | null;
  /** The semester's weeks with study in them or owed, newest first. */
  weeks: StudyPersonWeek[];
}

/** Where a reader is, and when. */
export interface StudyReader {
  now: Date;
  timeZone: string;
}

/** The furthest off a one-time amount can be due. */
const DUE_WITHIN_DAYS = 366;

const sum = (entries: readonly StudyHoursEntry[]): number =>
  entries.reduce((total, entry) => total + entry.minutes, 0);

/**
 * Study hours (#8758; `spec/behavior/study-hours.md`): what each member has
 * done and what they owe.
 *
 * An hour comes from a host's mark at an event whose type counts, or from the
 * member's own timer; `study_hours_counted` in the database is the one
 * definition, and nothing here adds to it. Who owes hours is private to the
 * member and whoever manages study hours (Paul, 2026-12-22): the reads that
 * name other people carry that permission at the route, and
 * {@link mine} answers only about the caller.
 */
@Injectable()
export class StudyHoursService {
  private readonly logger = new Logger(StudyHoursService.name);

  constructor(
    @Inject(STUDY_HOURS_REPOSITORY)
    private readonly hoursRepo: IStudyHoursRepository,
    @Inject(STUDY_SESSION_REPOSITORY)
    private readonly sessionRepo: IStudySessionRepository,
    @Inject(SEMESTER_ARCHIVE_REPOSITORY)
    private readonly semesterRepo: ISemesterArchiveRepository,
    @Inject(MEMBER_REPOSITORY)
    private readonly memberRepo: IMemberRepository,
    @Inject(USER_REPOSITORY)
    private readonly userRepo: IUserRepository,
    private readonly notifications: NotificationService,
    private readonly rbac: RbacService,
  ) {}

  /** The caller's own page: what they owe, what they did, and their timer. */
  async mine(
    chapterId: string,
    userId: string,
    reader: StudyReader,
  ): Promise<MyStudyHours> {
    const [read, active] = await Promise.all([
      this.readMember(chapterId, userId, reader),
      this.sessionRepo.findActiveByUserAndChapter(userId, chapterId),
    ]);
    return {
      ...read.summary,
      can_start: read.canOwe,
      running:
        active && !isLapsed(active, reader.now)
          ? { id: active.id, started_at: active.start_time }
          : null,
      sessions: await this.lines(read.semester),
    };
  }

  /** {@link mine} without the list, for the standing and Ask. */
  async summary(
    chapterId: string,
    userId: string,
    reader: StudyReader,
  ): Promise<MemberStudyHours> {
    return (await this.readMember(chapterId, userId, reader)).summary;
  }

  /** The member's minutes in one stretch, for the week's recap. */
  async minutesIn(
    chapterId: string,
    userId: string,
    window: StudyWindow,
  ): Promise<number> {
    return sum(await this.hoursRepo.entries(chapterId, window, [userId]));
  }

  /** Everyone who owes hours in the week that starts on `week`. */
  async week(
    chapterId: string,
    week: string | undefined,
    reader: StudyReader,
  ): Promise<StudyWeek> {
    const shown = week ?? weekStartAt(reader.now, reader.timeZone);
    if (!isWeekStart(shown)) {
      throw new InvalidInputError('A week starts on a Sunday.');
    }
    const [requirements, members, alumni] = await Promise.all([
      this.hoursRepo.requirements(chapterId, { week: shown }),
      this.memberRepo.findByChapter(chapterId),
      this.alumniIn(chapterId),
    ]);
    // What someone owes is kept when they leave the chapter or become an
    // alumnus, and not shown.
    const owes = new Set(
      members.filter((m) => !alumni(m)).map(({ user_id }) => user_id),
    );
    const owing = requirements.filter(({ user_id }) => owes.has(user_id));
    if (owing.length === 0) return { week_start: shown, members: [] };

    const userIds = owing.map(({ user_id }) => user_id);
    const first = owing.reduce(
      (min, row) =>
        row.kind === 'once' && row.starts_on < min ? row.starts_on : min,
      shown,
    );
    const [entries, people] = await Promise.all([
      this.hoursRepo.entries(
        chapterId,
        {
          from: dayStartIn(first, reader.timeZone),
          to: dayStartIn(addIsoDays(shown, 7), reader.timeZone),
          timeZone: reader.timeZone,
        },
        userIds,
      ),
      this.people(userIds),
    ]);
    const names = await this.markers(entries);
    return {
      week_start: shown,
      members: owing
        .map((row) => {
          const own = entries.filter(({ user_id }) => user_id === row.user_id);
          const counted = countedFor(row, own, shown, reader.timeZone);
          return {
            ...person(row.user_id, people),
            owed: owedOf(row, counted),
            sessions: counted.map((entry) => line(entry, names)),
          };
        })
        .sort(byName),
    };
  }

  /** The whole chapter's study in a semester, the one running now by default. */
  async semester(
    chapterId: string,
    semesterId: string | undefined,
    reader: StudyReader,
  ): Promise<StudySemester> {
    const archives = await this.semesterRepo.findByChapter(chapterId);
    const archive = semesterId
      ? archives.find(({ id }) => id === semesterId)
      : undefined;
    if (semesterId && !archive) throw new NotFoundError('Semester not found');
    const window = archive
      ? archiveWindow(archive, reader.timeZone)
      : await this.currentSemester(chapterId, reader);
    const [totals, members, alumni] = await Promise.all([
      this.hoursRepo.totals(chapterId, window),
      this.memberRepo.findByChapter(chapterId),
      this.alumniIn(chapterId),
    ]);
    const totalOf = new Map(totals.members.map((row) => [row.user_id, row]));
    // Everyone who keeps study hours, at nothing if need be, and anyone who
    // has left or become an alumnus but studied that semester.
    const ids = [
      ...new Set([
        ...members.filter((m) => !alumni(m)).map(({ user_id }) => user_id),
        ...totalOf.keys(),
      ]),
    ];
    const people = await this.people(ids);
    return {
      id: archive?.id ?? null,
      label: archive?.label ?? null,
      hosted_sessions: totals.hosted_sessions,
      people: totals.members.length,
      minutes: totals.members.reduce((all, row) => all + row.minutes, 0),
      members: ids
        .map((id) => ({
          ...person(id, people),
          sessions: totalOf.get(id)?.sessions ?? 0,
          minutes: totalOf.get(id)?.minutes ?? 0,
        }))
        .sort((a, b) => b.minutes - a.minutes || byName(a, b)),
      past: [...archives]
        .sort((a, b) => b.end_date.localeCompare(a.end_date))
        .map(({ id, label }) => ({ id, label })),
    };
  }

  /**
   * One person's semester, week by week: the one running now by default. Anyone
   * {@link semester} lists opens, so someone who has left is found while the
   * semester holds study of theirs.
   */
  async person(
    chapterId: string,
    userId: string,
    semesterId: string | undefined,
    reader: StudyReader,
  ): Promise<StudyPerson> {
    const archive = semesterId
      ? (await this.semesterRepo.findByChapter(chapterId)).find(
          ({ id }) => id === semesterId,
        )
      : undefined;
    if (semesterId && !archive) throw new NotFoundError('Semester not found');
    const [read, people] = await Promise.all([
      this.readMember(
        chapterId,
        userId,
        reader,
        archive && archiveWindow(archive, reader.timeZone),
      ),
      this.people([userId]),
    ]);
    if (!read.member && read.semester.length === 0) {
      throw new NotFoundError('Member not found');
    }
    const names = await this.markers(read.entries);
    const thisWeek = read.summary.week_start;
    const lastWeek = read.window.to
      ? weekStartAt(new Date(read.window.to.getTime() - 1), reader.timeZone)
      : thisWeek;
    const weekOf = (entry: StudyHoursEntry) =>
      weekStartAt(new Date(entry.starts_at), reader.timeZone);

    const weeks = new Set(read.semester.map(weekOf));
    const firstWeek = read.window.from
      ? weekStartAt(read.window.from, reader.timeZone)
      : null;
    for (const row of read.requirements) {
      const last = row.ends_on ? addIsoDays(row.ends_on, -7) : lastWeek;
      let at =
        firstWeek && firstWeek > row.starts_on ? firstWeek : row.starts_on;
      for (; at <= last && at <= lastWeek; at = addIsoDays(at, 7)) {
        if (standsIn(row, at)) weeks.add(at);
      }
    }
    return {
      ...person(userId, people),
      can_owe: read.canOwe,
      owed: read.summary.owed,
      weeks: [...weeks]
        .sort((a, b) => b.localeCompare(a))
        .map((week) => {
          const sessions = read.entries.filter(
            (entry) => weekOf(entry) === week,
          );
          const row = read.requirements.find((r) => standsIn(r, week));
          return {
            week_start: week,
            minutes: sum(sessions),
            owed: row
              ? owedOf(
                  row,
                  countedFor(row, read.entries, week, reader.timeZone),
                )
              : null,
            sessions: sessions.map((entry) => line(entry, names)),
          };
        }),
    };
  }

  /**
   * Sets the same hours for each member named, from this week on, and tells
   * those whose hours changed. Returns how many changed.
   */
  async setRequirements(
    chapterId: string,
    input: {
      user_ids: readonly string[];
      minutes: number;
      kind: StudyRequirementKind;
      due_on?: string | null;
    },
    setBy: string,
    reader: StudyReader,
  ): Promise<{ changed: number }> {
    if (!isStudyRequirementMinutes(input.minutes)) {
      throw new InvalidInputError('Set between 1 minute and 500 hours.');
    }
    const today = localDateIn(reader.now, reader.timeZone);
    const dueOn = input.kind === 'once' ? (input.due_on ?? null) : null;
    if (input.kind === 'once') {
      if (!dueOn || !parseLocalDate(dueOn)) {
        throw new InvalidInputError('Pick the day the hours are due.');
      }
      if (dueOn < today || dueOn > addIsoDays(today, DUE_WITHIN_DAYS)) {
        throw new InvalidInputError(
          'Pick a day from today to a year from now.',
        );
      }
    }
    const userIds = [...new Set(input.user_ids)];
    const [members, alumni] = await Promise.all([
      this.memberRepo.findByChapter(chapterId, userIds),
      this.alumniIn(chapterId),
    ]);
    if (members.length !== userIds.length) {
      throw new InvalidInputError(
        'Someone picked is no longer in the chapter.',
      );
    }
    if (members.some(alumni)) {
      throw new InvalidInputError('Alumni owe no study hours.');
    }
    const changed = await this.hoursRepo.setRequirements(chapterId, {
      userIds,
      minutes: input.minutes,
      kind: input.kind,
      dueOn,
      week: weekStartAt(reader.now, reader.timeZone),
      today,
      setBy,
    });
    await Promise.all(
      changed
        // Someone who sets their own hours knows.
        .filter((userId) => userId !== setBy)
        .map((userId) =>
          this.tell(chapterId, userId, {
            minutes: input.minutes,
            kind: input.kind,
            due_on: dueOn,
          }),
        ),
    );
    return { changed: changed.length };
  }

  /** Takes a member off the list. What they owed in past weeks stays. */
  async endRequirement(
    chapterId: string,
    userId: string,
    reader: StudyReader,
  ): Promise<void> {
    const ended = await this.hoursRepo.endRequirement(
      chapterId,
      userId,
      weekStartAt(reader.now, reader.timeZone),
    );
    if (!ended) throw new NotFoundError('They owe no study hours.');
  }

  /**
   * One member's requirements and every session that could count toward them
   * or toward the semester (the one running now, unless `past` is another), in
   * one window, so each figure is cut from the same rows. Alumni and people who
   * have left owe nothing, whatever was set before.
   */
  private async readMember(
    chapterId: string,
    userId: string,
    reader: StudyReader,
    past?: StudyWindow,
  ) {
    const { now, timeZone } = reader;
    const week = weekStartAt(now, timeZone);
    const [member, alumni, set, semester] = await Promise.all([
      this.memberRepo.findByUserAndChapter(userId, chapterId),
      this.alumniIn(chapterId),
      this.hoursRepo.requirements(chapterId, { userId }),
      past ?? this.currentSemester(chapterId, reader),
    ]);
    const canOwe = member !== null && !alumni(member);
    const requirements = canOwe ? set : [];
    const current = requirements.find((row) => standsIn(row, week)) ?? null;
    const from = semester.from
      ? dayStartIn(
          firstDayRead(
            requirements,
            week,
            weekStartAt(semester.from, timeZone),
          ),
          timeZone,
        )
      : null;
    const entries = await this.hoursRepo.entries(
      chapterId,
      { from, to: null, timeZone },
      [userId],
    );
    const semesterStart = semester.from?.getTime() ?? -Infinity;
    const semesterEnd = semester.to?.getTime() ?? Infinity;
    const inSemester = entries.filter((entry) => {
      const at = Date.parse(entry.starts_at);
      return at >= semesterStart && at < semesterEnd;
    });
    const summary: MemberStudyHours = {
      week_start: week,
      week_minutes: sum(within(entries, week, addIsoDays(week, 7), timeZone)),
      semester_minutes: sum(inSemester),
      owed: current
        ? owedOf(current, countedFor(current, entries, week, timeZone))
        : null,
    };
    return {
      member,
      canOwe,
      summary,
      requirements,
      entries,
      semester: inSemester,
      window: semester,
    };
  }

  /** Tells who in the chapter is an alumnus: they keep no study hours. */
  private async alumniIn(
    chapterId: string,
  ): Promise<(member: Pick<Member, 'role_ids'>) => boolean> {
    const roleId = await this.rbac.getAlumniRoleId(chapterId);
    return ({ role_ids }) => roleId !== null && role_ids.includes(roleId);
  }

  /** The semester points count too: from the day after the last archive ends. */
  private async currentSemester(
    chapterId: string,
    { now, timeZone }: StudyReader,
  ): Promise<StudyWindow> {
    const latest = await this.semesterRepo.findLatestByChapter(chapterId);
    const since = resolveWindowSince('semester', {
      now,
      latestArchiveEndDate: latest?.end_date,
    });
    return {
      from: since ? new Date(since.getTime() + 1) : null,
      to: null,
      timeZone,
    };
  }

  private async people(
    ids: readonly string[],
  ): Promise<Map<string, { display_name: string; avatar_url: string | null }>> {
    if (ids.length === 0) return new Map();
    const users = await this.userRepo.findDisplayIdentitiesByIds([...ids]);
    return new Map(
      users.map((user) => [
        user.id,
        { display_name: user.display_name, avatar_url: user.avatar_url },
      ]),
    );
  }

  /** The names of whoever marked these, by id. */
  private async markers(
    entries: readonly StudyHoursEntry[],
  ): Promise<Map<string, string>> {
    const ids = [
      ...new Set(entries.flatMap((e) => (e.marked_by ? [e.marked_by] : []))),
    ];
    const people = await this.people(ids);
    return new Map([...people].map(([id, who]) => [id, who.display_name]));
  }

  private async lines(
    entries: readonly StudyHoursEntry[],
  ): Promise<StudySessionLine[]> {
    const names = await this.markers(entries);
    return entries.map((entry) => line(entry, names));
  }

  private async tell(
    chapterId: string,
    userId: string,
    owed: Pick<StudyOwed, 'minutes' | 'kind' | 'due_on'>,
  ): Promise<void> {
    try {
      await this.notifications.notifyUser(userId, chapterId, {
        title: 'Study hours',
        body: owedWords(owed),
        priority: 'NORMAL',
        category: 'service',
        data: { target: { screen: 'service', view: 'study' } },
      });
    } catch (error) {
      // Best effort (#4096): the hours are set whatever the push does.
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'study-hours-set-notify',
        message: `Could not tell member ${userId} their study hours were set`,
        error,
      });
    }
  }
}

/** Whether `row` holds in the week that starts on `week`. */
export function standsIn(row: StudyHourRequirement, week: string): boolean {
  return (
    row.starts_on <= week &&
    (row.ends_on === null || row.ends_on > week) &&
    (row.due_on === null || row.due_on >= week)
  );
}

/**
 * The first day whose sessions a member's semester needs: the start of the
 * week the semester began in, or of this week when that is earlier, or the day
 * a one-time amount that was still owed then had begun, since what was done
 * toward it before the semester still counts.
 */
function firstDayRead(
  requirements: readonly StudyHourRequirement[],
  week: string,
  semesterWeek: string,
): string {
  const firstWeek = semesterWeek < week ? semesterWeek : week;
  const stillOwed = requirements.filter(
    (row) =>
      row.kind === 'once' &&
      (row.due_on === null || row.due_on >= firstWeek) &&
      (row.ends_on === null || row.ends_on > firstWeek),
  );
  return [firstWeek, ...stillOwed.map((row) => row.starts_on)].reduce(
    (first, day) => (day < first ? day : first),
  );
}

function within(
  entries: readonly StudyHoursEntry[],
  fromDay: string,
  toDay: string,
  timeZone: string,
): StudyHoursEntry[] {
  const from = dayStartIn(fromDay, timeZone).getTime();
  const to = dayStartIn(toDay, timeZone).getTime();
  return entries.filter((entry) => {
    const at = Date.parse(entry.starts_at);
    return at >= from && at < to;
  });
}

/**
 * The sessions that count toward `row` as of the week that starts on `week`.
 * Weekly hours count that week alone; a one-time amount counts from the week
 * it was set, through its last day or that week's end, whichever is first.
 */
function countedFor(
  row: StudyHourRequirement,
  entries: readonly StudyHoursEntry[],
  week: string,
  timeZone: string,
): StudyHoursEntry[] {
  const weekEnd = addIsoDays(week, 7);
  if (row.kind === 'weekly') return within(entries, week, weekEnd, timeZone);
  const afterDue = row.due_on ? addIsoDays(row.due_on, 1) : weekEnd;
  return within(
    entries,
    row.starts_on,
    afterDue < weekEnd ? afterDue : weekEnd,
    timeZone,
  );
}

function owedOf(
  row: StudyHourRequirement,
  counted: readonly StudyHoursEntry[],
): StudyOwed {
  return {
    kind: row.kind,
    minutes: row.minutes,
    due_on: row.due_on,
    done_minutes: sum(counted),
  };
}

function line(
  entry: StudyHoursEntry,
  names: ReadonlyMap<string, string>,
): StudySessionLine {
  return {
    kind: entry.kind,
    id: entry.id,
    event_id: entry.event_id,
    name: entry.name,
    location: entry.location,
    starts_at: entry.starts_at,
    ends_at: entry.ends_at,
    minutes: entry.minutes,
    marked_by_name: entry.marked_by
      ? (names.get(entry.marked_by) ?? null)
      : null,
    removable: entry.removable,
  };
}

function person(
  userId: string,
  people: ReadonlyMap<
    string,
    { display_name: string; avatar_url: string | null }
  >,
): Person {
  const who = people.get(userId);
  return {
    user_id: userId,
    display_name: who?.display_name ?? '',
    avatar_url: who?.avatar_url ?? null,
  };
}

const byName = (a: Person, b: Person): number =>
  a.display_name.localeCompare(b.display_name) ||
  a.user_id.localeCompare(b.user_id);

function archiveWindow(
  archive: { start_date: string; end_date: string },
  timeZone: string,
): StudyWindow {
  const range = resolveArchiveRange(archive);
  if (!range) throw new NotFoundError('Semester not found');
  return {
    from: new Date(range.since.getTime() + 1),
    to: new Date(range.until.getTime() + 1),
    timeZone,
  };
}

/** "3 hours every week", "5 hours by Sunday, January 31". */
export function owedWords(
  owed: Pick<StudyOwed, 'minutes' | 'kind' | 'due_on'>,
): string {
  const amount = durationWords(owed.minutes);
  if (owed.kind === 'weekly' || !owed.due_on) return `${amount} every week`;
  const day = new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${owed.due_on}T00:00:00Z`));
  return `${amount} by ${day}`;
}
