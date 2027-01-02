// The Resources lists read in one call, with the answers they had (#7606).
//
// `GET /v1/documents` and `GET /v1/documents/folders` start `read_resources`
// beside the session check and judge its rows by the same rules as rows read
// one table at a time. This seeds two chapters, one with a limited member, and
// holds the two ways to the same answer, byte for byte as the API would send
// it, for each viewer; and holds the early one to that one call.
//
// Run: `npm run test:integration -w apps/api -- resources-early` (needs a local
// Supabase stack; skips cleanly without one).

import { randomUUID } from 'node:crypto';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import {
  ChapterDocumentService,
  type CountedFolder,
  type LeveledFolder,
  type ListedDocument,
} from '../../src/application/services/chapter-document.service';
import { ChapterDocumentModule } from '../../src/modules/chapter-document/chapter-document.module';
import { SupabaseModule } from '../../src/modules/supabase/supabase.module';
import { countTrips } from '../../src/infrastructure/observability/request-trips';
import {
  startEarlyRead,
  type EarlyRead,
} from '../../src/infrastructure/supabase/early-reads';
import {
  readDocumentFoldersEarly,
  readDocumentsEarly,
  readDocumentsSummaryEarly,
} from '../../src/infrastructure/supabase/resources-early-read';
import {
  runWithEarlyReads,
  runWithRequestReads,
} from '../../src/infrastructure/supabase/request-reads';
import type { FrappSupabaseClient } from '../../src/infrastructure/supabase/database.types';
import { createServiceRoleClient, describeIntegration } from './stack';

describeIntegration('Resources lists in one call (#7606)', () => {
  let supabase: FrappSupabaseClient;
  let service: ChapterDocumentService;
  let close: () => Promise<void>;

  const chapterId = randomUUID();
  const otherChapterId = randomUUID();
  const president = randomUUID();
  const limited = randomUUID();
  const secretary = randomUUID();
  const outsider = randomUUID(); // a member of the other chapter only
  const eventsOfficer = randomUUID(); // `events:update`, no `meetings:edit`
  const activeChair = randomUUID(); // the same role, and an Active
  const authIdOf = new Map<string, string>();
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

  beforeAll(async () => {
    supabase = createServiceRoleClient();
    for (const user of users) authIdOf.set(user, randomUUID());

    await insert(
      'chapters',
      [chapterId, otherChapterId].map((chapter) => ({
        id: chapter,
        name: `resources-${chapter.slice(0, 8)}`,
        university: 'Integration Test University',
      })),
    );
    await insert(
      'users',
      users.map((user, index) => ({
        id: user,
        supabase_auth_id: authIdOf.get(user),
        email: `resources-${user}@example.test`,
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
    // A folder tree with more files than its first level shows, one branch of
    // it hidden from the limited member while what is inside it is not.
    await folder('Deep');
    await folder('Deep / Set');
    await folder('Deep / Set / 2024');
    for (let n = 1; n <= 5; n += 1) {
      await file(`Deep ${n}`, 'Deep / Set / 2024', secretary);
    }
    await folder('Shut', { who_can_see: [tier(id.execTier)] });
    await folder('Shut / In', { who_can_see: [tier(id.execTier)] });
    for (const year of ['2023', '2024']) {
      await folder(`Shut / In / ${year}`);
      for (let n = 1; n <= 4; n += 1) {
        await file(`Shut ${year} ${n}`, `Shut / In / ${year}`, secretary);
      }
    }
    // The other way round: the newest files are the ones fewer people see.
    await folder('Wide');
    await folder('Wide / Set');
    await folder('Wide / Set / Closed', { who_can_see: [tier(id.execTier)] });
    for (const at of ['Wide / Set', 'Wide / Set / Closed']) {
      for (let n = 1; n <= 4; n += 1) {
        await file(`${at} ${n}`, at, secretary);
      }
    }
    // The same in a connected Drive, whose long paths are shortened to "…".
    await folder('Team files', { drive_folder_id: `team-${chapterId}` });
    for (const [at, lists] of [
      ['Team files / … / Fall', {}],
      ['Team files / … / Closed', { who_can_see: [tier(id.execTier)] }],
    ] as const) {
      await folder(at, lists);
      for (let n = 1; n <= 4; n += 1) await file(`${at} ${n}`, at, secretary);
    }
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

    // Read by someone its folder leaves out, through its added readers, which
    // is also what shows them that folder (#7890).
    await file('Exec file for Brothers', 'Exec only', president, {
      also_seen_by: [role(id.memberRole)],
    });
    // Uploaded to an event: whoever the event invites reads them (#7974).
    await folder('Event files', { who_can_see: [tier(id.execTier)] });
    const formal = await event('Formal');
    await file('Formal flyer', 'Event files', president, { event_id: formal });
    // A deleted event's files stay, and keep the id that leads nowhere.
    await file('Old flyer', 'Event files', president, {
      event_id: randomUUID(),
    });
    const board = await event('Board retreat', {
      required_role_ids: [id.secretaryRole],
      others_invited: false,
    });
    await file('Retreat plan', 'Event files', president, { event_id: board });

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

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        SupabaseModule,
        ChapterDocumentModule,
      ],
    }).compile();
    close = () => moduleRef.close();
    service = moduleRef.get(ChapterDocumentService);
  });

  afterAll(async () => {
    await close?.();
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
  });

  /**
   * One request's read by `viewer`, with `early` started as the guard starts
   * it, or not. The answer is as the API would send it.
   */
  function request<T>(
    viewer: string,
    early: EarlyRead | null,
    read: () => Promise<T>,
  ) {
    return runWithRequestReads('GET', async () => {
      const { result, trips } = await countTrips(async () => {
        if (early) {
          startEarlyRead(early, supabase, {
            authUserId: authIdOf.get(viewer)!,
            chapterId,
            params: {},
            query: {},
          });
        }
        return runWithEarlyReads(read);
      });
      return { json: JSON.stringify(result), trips };
    });
  }

  type Listed = Parameters<ChapterDocumentService['findByChapter']>[2];
  const listDocuments = (
    viewer: string,
    early: boolean,
    withMinutes = true,
    filter?: Listed,
  ) =>
    request(viewer, early ? readDocumentsEarly : null, () =>
      service.findByChapter(chapterId, viewer, filter, {
        minutes: withMinutes,
      }),
    );
  const listFolders = (viewer: string, early: boolean) =>
    request(viewer, early ? readDocumentFoldersEarly : null, () =>
      service.listFolders(chapterId, viewer),
    );

  const summary = (viewer: string, early: boolean) =>
    request(viewer, early ? readDocumentsSummaryEarly : null, () =>
      service.summary(chapterId, viewer),
    );

  const viewers = (): [string, string][] => [
    ['the president', president],
    ['a limited member', limited],
    ['the secretary', secretary],
    ['the events chair', eventsOfficer],
    ['an events chair who is an Active', activeChair],
  ];

  // `ChapterGuard` reads the caller's membership and roles and keeps them for
  // the request, which this spec leaves out, so each list makes those itself.
  const GUARDS_OWN = 2;

  describe.each(viewers())('for %s', (_label, viewer) => {
    it.each([
      ['with minutes', true],
      ['without minutes', false],
    ])('lists every file %s the same in one call', async (_name, minutes) => {
      const separate = await listDocuments(viewer, false, minutes);
      const early = await listDocuments(viewer, true, minutes);
      expect(early.json).toBe(separate.json);
      expect(early.trips.db).toBeLessThanOrEqual(1 + GUARDS_OWN);
      expect(separate.trips.db).toBeGreaterThan(early.trips.db);
    });

    it('lists the folders the same in one call', async () => {
      const separate = await listFolders(viewer, false);
      const early = await listFolders(viewer, true);
      expect(early.json).toBe(separate.json);
      expect(early.trips.db).toBeLessThanOrEqual(1 + GUARDS_OWN);
    });

    // The whole list is the measure (#7680): Resources drew itself from it.
    it('opens Resources in one call with what the whole list says', async () => {
      const every = JSON.parse(
        (await listDocuments(viewer, true)).json,
      ) as ListedDocument[];
      const folders = JSON.parse(
        (await listFolders(viewer, true)).json,
      ) as LeveledFolder[];
      const changed = (doc: ListedDocument) =>
        Date.parse(doc.drive_modified_at ?? doc.created_at);

      for (const early of [true, false]) {
        const answer = await summary(viewer, early);
        if (early) {
          // Whether Google Drive follows Frapp is read beside the call.
          expect(answer.trips.db).toBeLessThanOrEqual(2 + GUARDS_OWN);
        }
        const got = JSON.parse(answer.json) as {
          folders: CountedFolder[];
          documents: ListedDocument[];
        };
        expect(
          got.folders.map(({ files, changed_at, ...folder }) => ({
            folder,
            files,
            changed: changed_at === null ? null : Date.parse(changed_at),
          })),
        ).toEqual(
          folders.map((folder) => {
            const inside = every.filter((doc) => doc.folder === folder.name);
            return {
              folder,
              files: inside.length,
              changed: inside.length ? Math.max(...inside.map(changed)) : null,
            };
          }),
        );

        // Each row is the list's own, in its order, and none is missing that
        // the page finds nowhere else.
        const sent = new Set(got.documents.map((doc) => doc.id));
        expect(got.documents).toEqual(every.filter(({ id }) => sent.has(id)));
        const listed = new Set(folders.map((folder) => folder.name));
        for (const doc of every) {
          if (
            doc.folder === null ||
            !listed.has(doc.folder) ||
            doc.meeting_id !== null ||
            doc.pinned_at !== null ||
            doc.who_can_see !== null
          ) {
            expect(sent).toContain(doc.id);
          }
        }
        // The last three to change under each folder, however deep they are.
        const names = [...folders.map(({ name }) => name), 'Team files / …'];
        for (const name of names) {
          const under = every
            .filter(
              (doc) =>
                doc.pinned_at === null &&
                (doc.folder === name || doc.folder?.startsWith(`${name} / `)),
            )
            .sort((a, b) => changed(b) - changed(a))
            .slice(0, 3);
          // The page skips the Drive's own folder, so what is in it is first.
          const isTop = !names.some(
            (other) => other !== 'Team files' && name.startsWith(`${other} / `),
          );
          if (isTop) {
            for (const doc of under) expect(sent).toContain(doc.id);
          }
        }
      }
    });
  });

  it('leaves files out of the summary, and counts them', async () => {
    const got = JSON.parse((await summary(president, true)).json) as {
      folders: CountedFolder[];
      documents: ListedDocument[];
    };
    const deep = got.folders.find((f) => f.name === 'Deep / Set / 2024');
    expect(deep?.files).toBe(5);
    expect(
      got.documents.filter((doc) => doc.folder?.startsWith('Deep')).length,
    ).toBe(3);
  });

  it.each<[string, Listed & object]>([
    ['one folder', { folder: 'Open' }],
    ['the top level', { folder: null }],
    ['a search', { search: '50%_' }],
  ])('never answers %s with every file', async (_name, filter) => {
    const separate = await listDocuments(limited, false, true, filter);
    const early = await listDocuments(limited, true, true, filter);
    expect(early.json).toBe(separate.json);
  });

  it('reads no early rows for a folder or a search, nor for a caller outside the chapter', async () => {
    const ask = (user: string, query: Record<string, unknown>) => ({
      authUserId: authIdOf.get(user)!,
      chapterId,
      params: {},
      query,
    });
    for (const query of [{ folder: '' }, { search: 'x' }]) {
      const rows = await readDocumentsEarly(supabase, ask(president, query));
      expect(rows.size).toBe(0);
    }
    for (const read of [readDocumentsEarly, readDocumentFoldersEarly]) {
      expect((await read(supabase, ask(outsider, {}))).size).toBe(0);
      expect((await read(supabase, ask(president, {}))).size).toBeGreaterThan(
        0,
      );
    }
  });

  const filesFor = async (viewer: string) =>
    JSON.parse((await listDocuments(viewer, true)).json) as ListedDocument[];
  const foldersFor = async (viewer: string) =>
    JSON.parse((await listFolders(viewer, true)).json) as LeveledFolder[];

  it('exercises the rules: what the limited member sees, and nothing of the other chapter', async () => {
    const titles = (await filesFor(limited)).map((doc) => doc.title);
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
        'Exec file for Brothers',
        'Formal flyer',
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
      'Retreat plan',
    ]) {
      expect(titles).not.toContain(hidden);
    }
    const held = (await filesFor(limited)).find(
      (doc) => doc.title === 'Held in exec',
    );
    expect(held?.drive_held_folder_id).toBeNull();

    const folders = await foldersFor(limited);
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
    // Shown only to find the files inside it they were given.
    expect(levels).toMatchObject({
      'Exec only': 'view/false',
      'Event files': 'view/false',
    });
    expect(levels).not.toHaveProperty('Class of 2027');
    const recordedRow = (await filesFor(limited)).find(
      (doc) => doc.title === 'Retro',
    );
    expect(recordedRow?.minutes?.recorded).toBe(true);
    // The President's role id is stored upper-case and still counts.
    const presidentLevels = await foldersFor(president);
    expect(presidentLevels.every((f) => f.my_level === 'manage')).toBe(true);
    expect(presidentLevels.map((f) => f.name)).toContain('Class of 2027');
    expect(folders.every((f) => f.chapter_id === chapterId)).toBe(true);

    // The repeating exec meeting's folder shows only to whoever sees its minutes.
    const seriesFor = async (viewer: string) =>
      (await foldersFor(viewer))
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

  it('shows no minutes anywhere while the chapter has Meetings off', async () => {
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
        const separate = await listDocuments(viewer, false);
        expect(separate.json).not.toContain('"minutes":{');
        expect((await listDocuments(viewer, true)).json).toBe(separate.json);
        expect((await listFolders(viewer, true)).json).toBe(
          (await listFolders(viewer, false)).json,
        );
      }
    } finally {
      await setMeetings(true);
    }
  });
});
