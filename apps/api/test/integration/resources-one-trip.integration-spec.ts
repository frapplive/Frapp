// One-trip Resources reads, today = Way A = Way B (#7606, PROOF ONLY).
//
// `GET /v1/documents` and `GET /v1/documents/folders` read through
// `ChapterDocumentService` three ways: today's (TypeScript decides who sees
// what, several PostgREST calls), Way A (one `.rpc()` to a SQL function that
// decides it) and Way B (the same statement over a direct Postgres
// connection, as a login that may read only what it names). This seeds two
// chapters, one of them with a limited member, and holds all three to the
// same answer, byte for byte as the API would send it, for each viewer and
// each query the screens send; and holds A and B to one database trip and no
// other call.
//
// Run: `npm run test:integration -w apps/api -- resources-one-trip` (needs a
// local Supabase stack with migration 20261211033614 applied; skips cleanly
// without a stack). CI runs it in the advisory `api-integration-tests` job (docs/guides/testing.md §6a).

import { randomBytes, randomUUID } from 'node:crypto';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { Client } from 'pg';
import { ChapterDocumentService } from '../../src/application/services/chapter-document.service';
import { ChapterDocumentModule } from '../../src/modules/chapter-document/chapter-document.module';
import { SupabaseModule } from '../../src/modules/supabase/supabase.module';
import { countTrips } from '../../src/infrastructure/observability/request-trips';
import { RESOURCES_DATABASE_URL_ENV } from '../../src/infrastructure/resources/pg-resources.reader';
import type { FrappSupabaseClient } from '../../src/infrastructure/supabase/database.types';
import { createServiceRoleClient, describeIntegration } from './stack';

/** The local stack's database, as `supabase status` prints it. */
const LOCAL_DATABASE_URL =
  process.env.SUPABASE_DB_URL ??
  'postgresql://postgres:postgres@127.0.0.1:54322/postgres';

type Path = 'today' | 'a' | 'b';
const PATHS: readonly Path[] = ['today', 'a', 'b'];

describeIntegration('One-trip Resources reads: today = A = B (#7606)', () => {
  let supabase: FrappSupabaseClient;
  let admin: Client;
  const services = {} as Record<Path, ChapterDocumentService>;
  const closers: (() => Promise<void>)[] = [];
  const readerLogin = `resources_reader_test_${randomBytes(4).toString('hex')}`;

  const chapterId = randomUUID();
  const otherChapterId = randomUUID();
  const president = randomUUID();
  const limited = randomUUID();
  const secretary = randomUUID();
  const outsider = randomUUID(); // a member of the other chapter only
  const eventsOfficer = randomUUID(); // `events:update`, no `meetings:edit`
  const activeChair = randomUUID(); // the same role, and an Active
  const users = [
    president,
    limited,
    secretary,
    outsider,
    eventsOfficer,
    activeChair,
  ];

  const id = {
    execTier: randomUUID(),
    memberTier: randomUUID(),
    presidentRole: randomUUID(),
    memberRole: randomUUID(),
    secretaryRole: randomUUID(),
    eventsRole: randomUUID(),
    otherRole: randomUUID(),
    pledgeClass: randomUUID(),
  };
  let pledgeGroup = '';
  let classYearGroup = '';

  const ok = (label: string, error: { message: string } | null) => {
    if (error) throw new Error(`seed ${label}: ${error.message}`);
  };

  async function insert(table: string, rows: object | object[]) {
    ok(
      table,
      (await supabase.from(table as never).insert(rows as never)).error,
    );
  }

  async function folder(
    name: string,
    extra: Record<string, unknown> = {},
    chapter = chapterId,
  ): Promise<string> {
    const folderId = randomUUID();
    await insert('chapter_document_folders', {
      id: folderId,
      chapter_id: chapter,
      name,
      sort_order: 0,
      ...extra,
    });
    return folderId;
  }

  let seq = 0;
  async function file(
    title: string,
    folderName: string | null,
    uploadedBy: string,
    extra: Record<string, unknown> = {},
    chapter = chapterId,
  ): Promise<string> {
    const docId = randomUUID();
    seq += 1;
    await insert('chapter_documents', {
      id: docId,
      chapter_id: chapter,
      title,
      folder: folderName,
      storage_path: `${chapter}/${docId}/${title}.pdf`,
      uploaded_by: uploadedBy,
      content_type: 'application/pdf',
      byte_size: 1000 + seq,
      // Apart by a second each, so newest-first is not decided by id alone…
      created_at: new Date(Date.UTC(2026, 10, 1, 0, 0, seq)).toISOString(),
      ...extra,
    });
    return docId;
  }

  async function event(
    name: string,
    extra: Record<string, unknown> = {},
  ): Promise<string> {
    const eventId = randomUUID();
    await insert('events', {
      id: eventId,
      chapter_id: chapterId,
      name,
      start_time: '2026-11-02T00:00:00.000Z',
      end_time: '2026-11-02T01:00:00.000Z',
      point_value: 0,
      is_mandatory: false,
      ...extra,
    });
    return eventId;
  }

  async function minutes(
    eventId: string | null,
    name: string,
    status: 'posted' | 'draft',
    content: Record<string, unknown> = {},
  ): Promise<string> {
    const meetingId = randomUUID();
    await insert('meetings', {
      id: meetingId,
      chapter_id: chapterId,
      event_id: eventId,
      event_name: name,
      event_start_time: '2026-11-02T00:00:00.000Z',
      meeting_type: 'chapter',
      status,
      content,
      posted_at: status === 'posted' ? '2026-11-03T00:00:00.000Z' : null,
      posted_by: status === 'posted' ? secretary : null,
      created_by: secretary,
    });
    if (status === 'posted') {
      const { error } = await supabase.rpc('file_minutes_document', {
        p_chapter_id: chapterId,
        p_meeting_id: meetingId,
      });
      ok('file_minutes_document', error);
    }
    return meetingId;
  }

  async function serviceOn(path: Path): Promise<ChapterDocumentService> {
    process.env.RESOURCES_READ_PATH = path;
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        SupabaseModule,
        ChapterDocumentModule,
      ],
    }).compile();
    closers.push(() => moduleRef.close());
    return moduleRef.get(ChapterDocumentService);
  }

  beforeAll(async () => {
    supabase = createServiceRoleClient();

    // Way B's login: a member of `resources_reader`, made here as the real
    // one is made by hand (its password is a secret), and dropped after.
    admin = new Client({ connectionString: LOCAL_DATABASE_URL });
    await admin.connect();
    const password = randomBytes(16).toString('hex');
    await admin.query(
      `create role ${readerLogin} login password '${password}' in role resources_reader`,
    );
    const url = new URL(LOCAL_DATABASE_URL);
    url.username = readerLogin;
    url.password = password;
    process.env[RESOURCES_DATABASE_URL_ENV] = url.toString();

    await insert(
      'chapters',
      [chapterId, otherChapterId].map((chapter) => ({
        id: chapter,
        name: `one-trip-${chapter.slice(0, 8)}`,
        university: 'Integration Test University',
      })),
    );
    await insert(
      'users',
      users.map((user, index) => ({
        id: user,
        supabase_auth_id: randomUUID(),
        email: `one-trip-${user}@example.test`,
        display_name: `Reader ${index + 1}`,
        // A class year makes a group, which opens no list (only a pledge
        // class does, `groupKindOpensChannels`).
        graduation_year: user === limited ? 2027 : null,
      })),
    );
    await insert('role_tiers', [
      { id: id.execTier, chapter_id: chapterId, position: 1, name: 'Exec' },
      {
        id: id.memberTier,
        chapter_id: chapterId,
        position: 2,
        name: 'Members',
      },
    ]);
    await insert('roles', [
      {
        id: id.presidentRole,
        chapter_id: chapterId,
        name: 'President',
        permissions: ['*'],
        tier_id: id.execTier,
      },
      {
        id: id.memberRole,
        chapter_id: chapterId,
        name: 'Brother',
        permissions: ['members:view'],
        tier_id: id.memberTier,
        // The chapter's Actives: the Minutes folder is made closed to this
        // role and the top tier (`closed_document_list`, #7890), so without
        // it no Brother reads any minutes, whatever the event invites.
        system_key: 'MEMBER',
      },
      {
        id: id.secretaryRole,
        chapter_id: chapterId,
        name: 'Secretary',
        permissions: ['members:view', 'meetings:edit', 'chapter_docs:upload'],
        tier_id: id.execTier,
      },
      {
        id: id.eventsRole,
        chapter_id: chapterId,
        name: 'Events chair',
        permissions: ['members:view', 'events:update'],
        tier_id: id.memberTier,
      },
      {
        id: id.otherRole,
        chapter_id: otherChapterId,
        name: 'President',
        permissions: ['*'],
      },
    ]);
    await insert('chapter_pledge_classes', {
      id: id.pledgeClass,
      chapter_id: chapterId,
      name: 'Alpha',
      position: 0,
    });
    const { data: groups, error } = await supabase
      .from('chapter_groups')
      .select('id')
      .eq('chapter_id', chapterId)
      .eq('pledge_class_id', id.pledgeClass);
    ok('chapter_groups', error);
    pledgeGroup = (groups as { id: string }[])[0].id;

    await insert('members', [
      {
        user_id: president,
        chapter_id: chapterId,
        // Stored upper-case: `role_ids` is unchecked text, and today's
        // lookup matches a role id whatever its case.
        role_ids: [id.presidentRole.toUpperCase()],
      },
      {
        user_id: eventsOfficer,
        chapter_id: chapterId,
        // In the Members tier without the Actives role: no list that names
        // that role admits them, the Minutes folder's included.
        role_ids: [id.eventsRole],
      },
      {
        user_id: activeChair,
        chapter_id: chapterId,
        // `events:update` passes every invite, and the Minutes folder's
        // list still has to admit the reader (#7890). An Active's does.
        role_ids: [id.eventsRole, id.memberRole],
      },
      {
        user_id: limited,
        chapter_id: chapterId,
        // A role id from the other chapter adds nothing (re-scoped).
        role_ids: [id.memberRole, id.otherRole],
        pledge_class_id: id.pledgeClass,
      },
      {
        user_id: secretary,
        chapter_id: chapterId,
        role_ids: [id.secretaryRole],
      },
      {
        user_id: outsider,
        chapter_id: otherChapterId,
        role_ids: [id.otherRole],
      },
    ]);

    const { data: years, error: yearsError } = await supabase
      .from('chapter_groups')
      .select('id')
      .eq('chapter_id', chapterId)
      .eq('kind', 'class_year');
    ok('class year group', yearsError);
    classYearGroup = (years as { id: string }[])[0].id;

    const tier = (tierId: string) => `tier:${tierId}`;
    const role = (roleId: string) => `role:${roleId}`;

    // Folders: open, tier-only, group-only, hidden, one that gives Can edit,
    // one that gives Can manage to a tier.
    await folder('Open', { sort_order: 2 });
    const membersOnly = await folder('Members only', {
      who_can_see: [tier(id.memberTier)],
    });
    await folder('Alpha class', { who_can_see: [`group:${pledgeGroup}`] });
    const hidden = await folder('Exec only', {
      who_can_see: [tier(id.execTier)],
      sort_order: 1,
    });
    await folder('Shared work', { can_edit: [role(id.memberRole)] });
    await folder('Committee', {
      who_can_see: [tier(id.execTier), tier(id.memberTier)],
      can_manage: [tier(id.memberTier)],
    });
    // Can manage given to a role, Can edit given to a tier.
    await folder('Role managed', { can_manage: [role(id.memberRole)] });
    await folder('Tier edits', { can_edit: [tier(id.memberTier)] });
    // A class year opens no list, so this folder is the President's alone.
    await folder('Class of 2027', { who_can_see: [`group:${classYearGroup}`] });
    // The same names in the other chapter, with files.
    await folder('Open', {}, otherChapterId);
    await folder('Exec only', {}, otherChapterId);

    await file('Bylaws', 'Open', secretary);
    await file('Member guide', 'Members only', secretary);
    await file('Alpha study sheet', 'Alpha class', secretary);
    await file('Exec budget', 'Exec only', president);
    await file('My notes in exec', 'Exec only', limited);
    await file('Drive copy filed to me', 'Exec only', limited, {
      drive_file_id: 'drive-file-1',
      drive_url: 'https://drive.google.com/file/d/drive-file-1/view',
    });
    await file('Held in exec', 'Open', secretary, {
      drive_held_folder_id: hidden,
      drive_file_id: 'drive-file-2',
    });
    await file('Secretary only', 'Open', secretary, {
      who_can_see: [role(id.secretaryRole)],
    });
    await file('Budget 50%_q3', null, secretary);
    await file('Budget 50 q3', null, secretary);
    await file('Linked by me', 'Exec only', limited, {
      drive_file_id: 'drive-file-3',
      drive_link_status: 'active',
    });
    await file('Shared draft', 'Shared work', secretary);
    await file('Alpha handout', 'Open', secretary, {
      who_can_see: [`group:${pledgeGroup}`],
    });
    await file('Class year handout', 'Open', secretary, {
      who_can_see: [`group:${classYearGroup}`],
    });
    await file('Held in members', 'Open', secretary, {
      drive_held_folder_id: membersOnly,
      drive_file_id: 'drive-file-4',
    });
    await file('Other chapter file', 'Open', outsider, {}, otherChapterId);
    await file('Other chapter exec', 'Exec only', outsider, {}, otherChapterId);

    // Minutes: an open one-off, a repeating meeting everyone is invited to,
    // one limited to the Secretary role, one the limited member is named out
    // of, one with no event, and a draft.
    const open = await event('Chapter meeting');
    await minutes(open, 'Chapter meeting', 'posted', {
      tldr: '- Budget passed\nMore below',
      decisions: [{ text: 'Pass the budget' }],
      action_items: [{ text: 'Book the hall' }, { text: 'Send the notes' }],
    });
    const weekly = await event('Weekly exec', {
      recurrence_rule: 'FREQ=WEEKLY',
      required_role_ids: [id.secretaryRole],
      others_invited: false,
    });
    await minutes(weekly, 'Weekly exec', 'posted', { tldr: 'Exec only' });
    const series = await event('Weekly chapter', {
      recurrence_rule: 'FREQ=WEEKLY',
    });
    await minutes(series, 'Weekly chapter', 'posted');
    const namedOut = await event('Standards', {
      excluded_user_ids: [limited],
    });
    await minutes(namedOut, 'Standards', 'posted');
    await minutes(null, 'Loose minutes', 'posted');
    // Invited by role alone, to a role without `meetings:edit`.
    const brothers = await event('Brotherhood', {
      required_role_ids: [id.memberRole],
      others_invited: false,
    });
    await minutes(brothers, 'Brotherhood', 'posted');
    // Invited by name alone.
    const named = await event('Interview', {
      optional_user_ids: [limited],
      others_invited: false,
    });
    await minutes(named, 'Interview', 'posted');
    // Recorded: the row says so.
    const recorded = await event('Retro');
    const recordedMinutes = await minutes(recorded, 'Retro', 'posted');
    ok(
      'transcript',
      (
        await supabase
          .from('meetings')
          .update({ transcript: 'Transcript text' } as never)
          .eq('id', recordedMinutes)
      ).error,
    );
    await minutes(await event('Retreat'), 'Draft minutes', 'draft');

    for (const path of PATHS) services[path] = await serviceOn(path);
  });

  afterAll(async () => {
    for (const close of closers) await close();
    if (supabase) {
      const chapters = [chapterId, otherChapterId];
      await supabase
        .from('chapter_documents')
        .delete()
        .in('chapter_id', chapters);
      await supabase.from('meetings').delete().in('chapter_id', chapters);
      await supabase
        .from('chapter_document_folders')
        .delete()
        .in('chapter_id', chapters);
      await supabase.from('events').delete().in('chapter_id', chapters);
      await supabase.from('members').delete().in('chapter_id', chapters);
      await supabase.from('roles').delete().in('chapter_id', chapters);
      await supabase.from('role_tiers').delete().in('chapter_id', chapters);
      await supabase
        .from('chapter_pledge_classes')
        .delete()
        .in('chapter_id', chapters);
      await supabase.from('chapters').delete().in('id', chapters);
      await supabase.from('users').delete().in('id', users);
    }
    if (admin) {
      await admin.query(`drop role if exists ${readerLogin}`).catch(() => {});
      await admin.end();
    }
    delete process.env.RESOURCES_READ_PATH;
    delete process.env[RESOURCES_DATABASE_URL_ENV];
  });

  /** Each path's answer, as the API would send it, and the calls it made. */
  async function readAll<T>(
    read: (service: ChapterDocumentService) => Promise<T>,
  ) {
    const out = {} as Record<Path, { json: string; db: number; other: number }>;
    for (const path of PATHS) {
      const { result, trips } = await countTrips(() => read(services[path]));
      out[path] = {
        json: JSON.stringify(result),
        db: trips.db,
        other: trips.auth + trips.storage + trips.other,
      };
    }
    return out;
  }

  const viewers = (): [string, string][] => [
    ['the president', president],
    ['a limited member', limited],
    ['the secretary', secretary],
    ['the events chair', eventsOfficer],
    ['an events chair who is an Active', activeChair],
  ];

  const documentQueries: [
    string,
    Parameters<ChapterDocumentService['findByChapter']>[2],
    boolean,
  ][] = [
    ['every file, with minutes', undefined, true],
    ['every file, without minutes', undefined, false],
    ['one folder', { folder: 'Open' }, true],
    ['the top level', { folder: null }, true],
    ['a search holding % and _', { search: '50%_' }, true],
    ['a search holding *', { search: 'Budget*q3' }, true],
    ['a search in a folder', { folder: 'Exec only', search: 'notes' }, true],
  ];

  describe.each(viewers())('for %s', (_label, viewer) => {
    it.each(documentQueries)(
      'lists documents (%s) the same three ways, in one trip on A and B',
      async (_name, filter, withMinutes) => {
        const out = await readAll((service) =>
          service.findByChapter(chapterId, viewer, filter, {
            minutes: withMinutes,
          }),
        );
        expect(out.a.json).toBe(out.today.json);
        expect(out.b.json).toBe(out.today.json);
        expect(out.a.db).toBe(1);
        expect(out.b.db).toBe(1);
        expect(out.a.other).toBe(0);
        expect(out.b.other).toBe(0);
      },
    );

    it('lists folders the same three ways, in one trip on A and B', async () => {
      const out = await readAll((service) =>
        service.listFolders(chapterId, viewer),
      );
      expect(out.a.json).toBe(out.today.json);
      expect(out.b.json).toBe(out.today.json);
      expect(out.a.db).toBe(1);
      expect(out.b.db).toBe(1);
    });
  });

  it('exercises the rules: what the limited member sees, and nothing of the other chapter', async () => {
    const titles = (
      await services.b.findByChapter(chapterId, limited, undefined, {
        minutes: true,
      })
    ).map((doc) => doc.title);
    expect(titles).toEqual(
      expect.arrayContaining([
        'Bylaws',
        'Member guide',
        'Alpha study sheet',
        'My notes in exec',
        'Linked by me',
        'Held in exec',
        'Chapter meeting',
        'Weekly chapter',
        'Brotherhood',
        'Interview',
        'Retro',
        'Alpha handout',
        'Held in members',
      ]),
    );
    for (const hidden of [
      'Exec budget',
      'Drive copy filed to me',
      'Secretary only',
      'Weekly exec',
      'Standards',
      'Loose minutes',
      'Draft minutes',
      'Other chapter file',
      'Other chapter exec',
      'Class year handout',
    ]) {
      expect(titles).not.toContain(hidden);
    }
    const held = (
      await services.b.findByChapter(chapterId, limited, undefined, {})
    ).find((doc) => doc.title === 'Held in exec');
    expect(held?.drive_held_folder_id).toBeNull();

    const folders = await services.b.listFolders(chapterId, limited);
    const levels = Object.fromEntries(
      folders.map((f) => [f.name, `${f.my_level}/${f.my_can_add}`]),
    );
    expect(levels).toMatchObject({
      Open: 'view/false',
      'Members only': 'view/false',
      'Alpha class': 'view/false',
      'Shared work': 'edit/true',
      Committee: 'manage/true',
      'Role managed': 'manage/true',
      'Tier edits': 'edit/true',
    });
    expect(levels).not.toHaveProperty('Exec only');
    expect(levels).not.toHaveProperty('Class of 2027');
    const recordedRow = (
      await services.b.findByChapter(chapterId, limited, undefined, {
        minutes: true,
      })
    ).find((doc) => doc.title === 'Retro');
    expect(recordedRow?.minutes?.recorded).toBe(true);
    // The President's role id is stored upper-case and still counts.
    const presidentLevels = await services.b.listFolders(chapterId, president);
    expect(presidentLevels.every((f) => f.my_level === 'manage')).toBe(true);
    expect(presidentLevels.map((f) => f.name)).toContain('Class of 2027');
    expect(folders.every((f) => f.chapter_id === chapterId)).toBe(true);

    // The repeating exec meeting's folder shows only to whoever sees its minutes.
    const seriesFor = async (viewer: string) =>
      (await services.b.listFolders(chapterId, viewer))
        .map((f) => f.name)
        .filter((name) => name.startsWith('Minutes /'));
    expect(await seriesFor(limited)).toEqual(['Minutes / Weekly chapter']);
    expect((await seriesFor(secretary)).sort()).toEqual([
      'Minutes / Weekly chapter',
      'Minutes / Weekly exec',
    ]);
    // `events:update` sees every event, so every event's minutes, within
    // the folder's list: the Minutes folder admits Actives and the top tier
    // (#7890), so a chair who is an Active reads both series and one who is
    // not reads neither.
    expect((await seriesFor(activeChair)).sort()).toEqual([
      'Minutes / Weekly chapter',
      'Minutes / Weekly exec',
    ]);
    expect(await seriesFor(eventsOfficer)).toEqual([]);
  });

  it('shows no minutes anywhere while the chapter has Meetings off, the same three ways', async () => {
    const setMeetings = async (on: boolean) =>
      ok(
        'enabled_modules',
        (
          await supabase
            .from('chapters')
            .update({ enabled_modules: { meetings: on } } as never)
            .eq('id', chapterId)
        ).error,
      );
    await setMeetings(false);
    try {
      for (const viewer of [president, limited, eventsOfficer, activeChair]) {
        const docs = await readAll((service) =>
          service.findByChapter(chapterId, viewer, undefined, {
            minutes: true,
          }),
        );
        expect(docs.a.json).toBe(docs.today.json);
        expect(docs.b.json).toBe(docs.today.json);
        expect(docs.today.json).not.toContain('"minutes":{');
        const folders = await readAll((service) =>
          service.listFolders(chapterId, viewer),
        );
        expect(folders.a.json).toBe(folders.today.json);
        expect(folders.b.json).toBe(folders.today.json);
      }
    } finally {
      await setMeetings(true);
    }
  });

  it('answers a non-member nothing but what is open to everyone, the same three ways', async () => {
    const out = await readAll((service) =>
      service.findByChapter(chapterId, outsider, undefined, { minutes: true }),
    );
    expect(out.a.json).toBe(out.today.json);
    expect(out.b.json).toBe(out.today.json);
  });
});
