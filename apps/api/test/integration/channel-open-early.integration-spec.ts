// A channel open answered from its early read, against the real SQL (#7465).
//
// `read_channel_open` fetches the rows beside the session check, and the
// handler takes them up under the keys its repositories read. This holds the
// two ways to one answer: each row set equals the read it stands in for, and
// each viewer gets the same response, refusals included, with it as without.
//
// Run: `npm run test:integration -w apps/api -- channel-open-early` (needs a
// local Supabase stack; skips cleanly without one). CI runs it on every API change
// (docs/guides/testing.md §6a).

// The app validates these at import. Nothing here reaches Stripe.
process.env.STRIPE_SECRET_KEY ||= 'sk_test_dummy';
process.env.STRIPE_WEBHOOK_SECRET ||= 'whsec_test_dummy';

import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { ChatChannelOpenService } from '../../src/application/services/chat-channel-open.service';
import {
  IMPORTANT_PAGE_SIZE,
  IMPORTANT_WINDOW_DAYS,
  importantSince,
} from '../../src/domain/constants/chat';
import { configureApp } from '../../src/bootstrap';
import {
  CHANNEL_OPEN_PAGE_LIMIT,
  readChannelOpenEarly,
} from '../../src/infrastructure/supabase/channel-open-early-read';
import type { FrappSupabaseClient } from '../../src/infrastructure/supabase/database.types';
import type { CoveredRows } from '../../src/infrastructure/supabase/request-reads';
import { SupabaseChapterGroupRepository } from '../../src/infrastructure/supabase/repositories/supabase-chapter-group.repository';
import { SupabaseChapterRepository } from '../../src/infrastructure/supabase/repositories/supabase-chapter.repository';
import { SupabaseChatChannelRepository } from '../../src/infrastructure/supabase/repositories/supabase-chat-channel.repository';
import { SupabaseChatImportantSeenRepository } from '../../src/infrastructure/supabase/repositories/supabase-chat-important-seen.repository';
import { SupabaseChatLinkPreviewRepository } from '../../src/infrastructure/supabase/repositories/supabase-chat-link-preview.repository';
import { SupabaseChatMemberBlockRepository } from '../../src/infrastructure/supabase/repositories/supabase-chat-member-block.repository';
import { SupabaseChatMessageActionRepository } from '../../src/infrastructure/supabase/repositories/supabase-chat-message-action.repository';
import { SupabaseChatMessageAttachmentRepository } from '../../src/infrastructure/supabase/repositories/supabase-chat-message-attachment.repository';
import { SupabaseChatMessageRepository } from '../../src/infrastructure/supabase/repositories/supabase-chat-message.repository';
import { SupabaseMemberRepository } from '../../src/infrastructure/supabase/repositories/supabase-member.repository';
import { SupabaseRoleTierRepository } from '../../src/infrastructure/supabase/repositories/supabase-role-tier.repository';
import { SupabaseRoleRepository } from '../../src/infrastructure/supabase/repositories/supabase-role.repository';
import { SupabaseUserRepository } from '../../src/infrastructure/supabase/repositories/supabase-user.repository';
import { sharedReadKeys } from '../../src/infrastructure/supabase/shared-read-keys';
import {
  closeApp,
  createServiceRoleClient,
  describeIntegration,
  type Person,
  seedRows,
  signUp,
  withoutTokens,
} from './stack';
import { listenForTests } from '../helpers/listen-app';

describeIntegration('Opening a channel from its early read', () => {
  let app: INestApplication;
  let supabase: FrappSupabaseClient;
  let viewer: Person;
  let officer: Person;
  let outsider: Person;
  let blocked: Person;

  const chapterId = randomUUID();
  const otherChapterId = randomUUID();
  const memberRole = randomUUID();
  const officerRole = randomUUID();
  const pledgeClass = randomUUID();
  let groupId: string;
  const open = randomUUID();
  const gated = randomUUID();
  const groupOnly = randomUUID();
  const elsewhere = randomUUID();
  const empty = randomUUID();
  const invited = randomUUID();
  const dm = randomUUID();
  const channelLine = randomUUID();
  const chapterLine = randomUUID();

  const seed = (table: string, rows: object[]) =>
    seedRows(supabase, table, rows);

  const at = (seconds: number) =>
    new Date(Date.UTC(2026, 0, 1) + seconds * 1000).toISOString();

  /** The one Important message the viewer's strip counts, past the page. */
  const unseenImportant = randomUUID();

  const seedMessages = async () => {
    const flagged = (daysAgo: number, extra: object = {}) => ({
      flag: 'important',
      flagged_by: officer.id,
      flagged_at: new Date(Date.now() - daysAgo * 86_400_000).toISOString(),
      ...extra,
    });
    const message = (n: number, extra: object = {}) => ({
      id: randomUUID(),
      channel_id: open,
      sender_id: officer.id,
      content: `message ${n}`,
      type: 'TEXT',
      metadata: {},
      link_preview: null,
      thread_root_id: null,
      is_deleted: false,
      created_at: at(n),
      ...extra,
    });
    // Two more than a page, so the page has to be the newest of them.
    const plain = Array.from({ length: CHANNEL_OPEN_PAGE_LIMIT + 2 }, (_, n) =>
      message(n),
    );
    const files = message(100, { metadata: { attachment_count: 2 } });
    const link = message(101, {
      link_preview: { url: 'https://example.test', has_image: true },
    });
    const fromBlocked = message(102, {
      sender_id: blocked.id,
      metadata: { attachment_count: 1 },
    });
    const deleted = message(103, {
      is_deleted: true,
      metadata: { attachment_count: 1 },
    });
    const imported = message(104, { sender_id: null, author_name: 'Someone' });
    const reply = message(105, { thread_root_id: files.id });
    // The lines behind a photo background: the channel's own, and the
    // chapter's, which an officer has since removed.
    const lines = [
      message(-2, { id: channelLine }),
      message(-1, { id: chapterLine, is_deleted: true }),
    ];
    // Older than the page, so only the strip's own read finds them.
    const seen = message(-3, flagged(2));
    const important = [
      message(-4, { id: unseenImportant, ...flagged(1) }),
      seen,
      message(-5, { sender_id: blocked.id, ...flagged(3) }),
      message(-6, { sender_id: viewer.id, ...flagged(4) }),
      message(-7, flagged(5, { flagged_by: viewer.id })),
      message(-8, flagged(IMPORTANT_WINDOW_DAYS + 1)),
      message(-9, flagged(1, { is_deleted: true })),
      message(-10, flagged(1, { thread_root_id: files.id })),
      message(-11, flagged(1, { flag: 'fyi' })),
    ];
    await seed('chat_messages', [
      ...plain,
      files,
      link,
      fromBlocked,
      deleted,
      imported,
      reply,
      ...lines,
      ...important,
    ]);
    await seed('chat_message_important_seen', [
      { user_id: viewer.id, message_id: seen.id, chapter_id: chapterId },
      {
        user_id: officer.id,
        message_id: unseenImportant,
        chapter_id: chapterId,
      },
    ]);
    const file = (messageId: string, n: number) => ({
      message_id: messageId,
      channel_id: open,
      bucket: 'chat-uploads',
      storage_path: `chapters/${chapterId}/chat/${open}/${randomUUID()}/${n}.png`,
      filename: `${n}.png`,
      content_type: 'image/png',
      byte_size: 10,
      created_at: at(200 + n),
    });
    await seed('chat_message_attachments', [
      file(files.id, 1),
      file(files.id, 2),
      file(fromBlocked.id, 3),
      file(deleted.id, 4),
      file(plain[0].id, 5),
    ]);
    await seed('chat_link_previews', [
      {
        message_id: link.id,
        chapter_id: chapterId,
        channel_id: open,
        url: 'https://example.test',
        state: 'done',
        image_path: `chapters/${chapterId}/link-previews/${link.id}.png`,
      },
    ]);
    await seed('chat_message_actions', [
      ...[officer, blocked, viewer].map((person) => ({
        message_id: files.id,
        user_id: person.id,
        action_type: 'reaction:👍',
      })),
      {
        message_id: link.id,
        user_id: blocked.id,
        action_type: 'vote',
        payload: { option: 1 },
      },
      // On a message past the page.
      {
        message_id: plain[0].id,
        user_id: officer.id,
        action_type: 'reaction:👍',
      },
    ]);
  };

  beforeAll(async () => {
    supabase = createServiceRoleClient();
    [viewer, officer, outsider, blocked] = await Promise.all(
      ['Viewer', 'Officer', 'Outsider', 'Blocked'].map((name) =>
        signUp(supabase, name),
      ),
    );
    await seed(
      'chapters',
      [chapterId, otherChapterId].map((id) => ({
        id,
        name: `open-${id.slice(0, 8)}`,
        university: 'Integration Test University',
        subscription_status: 'active',
      })),
    );
    await seed('roles', [
      {
        id: memberRole,
        chapter_id: chapterId,
        name: 'Brother',
        permissions: ['members:view'],
        display_order: 2,
      },
      {
        id: officerRole,
        chapter_id: chapterId,
        name: 'President',
        permissions: ['*'],
        display_order: 1,
      },
    ]);
    await seed('role_tiers', [
      { chapter_id: chapterId, position: 1, name: 'Actives' },
    ]);
    // The database makes the group that goes with a pledge class.
    await seed('chapter_pledge_classes', [
      { id: pledgeClass, chapter_id: chapterId, name: 'Alpha', position: 0 },
    ]);
    const { data: group } = await supabase
      .from('chapter_groups')
      .select('id')
      .eq('pledge_class_id', pledgeClass)
      .single();
    groupId = (group as { id: string }).id;
    await seed('members', [
      {
        user_id: viewer.id,
        chapter_id: chapterId,
        role_ids: [memberRole],
        pledge_class_id: pledgeClass,
      },
      {
        user_id: blocked.id,
        chapter_id: chapterId,
        role_ids: [memberRole],
        pledge_class_id: null,
      },
      {
        user_id: officer.id,
        chapter_id: chapterId,
        role_ids: [officerRole],
        pledge_class_id: null,
      },
      {
        user_id: outsider.id,
        chapter_id: otherChapterId,
        role_ids: [],
        pledge_class_id: null,
      },
    ]);
    const channel = (id: string, name: string, extra: object = {}) => ({
      id,
      chapter_id: chapterId,
      name,
      type: 'PUBLIC',
      who_can_see: null,
      member_ids: null,
      ...extra,
    });
    await seed('chat_channels', [
      channel(open, 'general'),
      channel(empty, 'quiet'),
      channel(gated, 'officers', {
        type: 'ROLE_GATED',
        who_can_see: [`role:${officerRole}`],
      }),
      channel(groupOnly, 'house', {
        type: 'ROLE_GATED',
        who_can_see: [`group:${groupId}`],
      }),
      channel(elsewhere, 'theirs', { chapter_id: otherChapterId }),
      channel(invited, 'planning', {
        type: 'PRIVATE',
        member_ids: [viewer.id, officer.id],
      }),
      channel(dm, 'dm', {
        type: 'DM',
        member_ids: [viewer.id, officer.id],
      }),
    ]);
    await seed('chat_member_blocks', [
      {
        chapter_id: chapterId,
        blocker_user_id: viewer.id,
        blocked_user_id: blocked.id,
      },
    ]);
    await seedMessages();
    const photo = (name: string) =>
      `chapters/${chapterId}/chat-backgrounds/${name}.png`;
    const backgrounds = await Promise.all([
      supabase
        .from('chat_channels')
        .update({
          background: 'photo',
          background_photo_path: photo('channel'),
          background_message_id: channelLine,
        })
        .eq('id', open),
      supabase
        .from('chapters')
        .update({
          chat_background: 'photo',
          chat_background_photo_path: photo('chapter'),
          chat_background_message_id: chapterLine,
        })
        .eq('id', chapterId),
    ]);
    for (const { error } of backgrounds) if (error) throw error;

    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    configureApp(app);
    await listenForTests(app);
  }, 60_000);

  afterAll(async () => {
    await closeApp(app);
    if (!supabase) return;
    await supabase
      .from('chapters')
      .delete()
      .in('id', [chapterId, otherChapterId]);
    for (const person of [viewer, officer, outsider, blocked]) {
      if (!person) continue;
      await supabase.from('users').delete().eq('id', person.id);
      await supabase.auth.admin.deleteUser(person.authId);
    }
  });

  const earlyRows = (person: Person, channelId: string) =>
    readChannelOpenEarly(supabase, {
      authUserId: person.authId,
      chapterId,
      params: { id: channelId },
      query: {},
    });

  it('brings exactly the rows each repository reads', async () => {
    const early = await earlyRows(viewer, open);
    const messages = new SupabaseChatMessageRepository(supabase);
    const page = await messages.findByChannel(open, {
      limit: CHANNEL_OPEN_PAGE_LIMIT,
    });
    const ids = page.map((message) => message.id);
    const onPage = (rows: CoveredRows['rows']) => ({ ids, rows });
    const members = new SupabaseMemberRepository(supabase);
    const groups = new SupabaseChapterGroupRepository(supabase);
    const roster = await members.findByChapter(chapterId);
    const rosterIds = roster.map((member) => member.user_id);
    const identities = await new SupabaseUserRepository(
      supabase,
    ).findDisplayIdentitiesByIds(rosterIds);

    const important = await messages.findImportantInChannel(
      open,
      importantSince(new Date()),
      { offset: 0, limit: IMPORTANT_PAGE_SIZE },
    );
    const importantIds = important.map((message) => message.id);

    const separately: [string, unknown][] = [
      [
        sharedReadKeys.channel(chapterId, open),
        await new SupabaseChatChannelRepository(supabase).findById(
          open,
          chapterId,
        ),
      ],
      [
        sharedReadKeys.chapter(chapterId),
        await new SupabaseChapterRepository(supabase).findById(chapterId),
      ],
      [sharedReadKeys.roster(chapterId), roster],
      [
        sharedReadKeys.chapterRoles(chapterId),
        await new SupabaseRoleRepository(supabase).findByChapter(chapterId),
      ],
      [
        sharedReadKeys.chapterTiers(chapterId),
        await new SupabaseRoleTierRepository(supabase).findByChapter(chapterId),
      ],
      [
        sharedReadKeys.chapterGroups(chapterId),
        await groups.findByChapter(chapterId),
      ],
      [
        sharedReadKeys.groupMemberships(chapterId),
        await groups.findMemberships(chapterId),
      ],
      [
        sharedReadKeys.blockedUserIds(chapterId, viewer.id),
        await new SupabaseChatMemberBlockRepository(
          supabase,
        ).findBlockedUserIds(chapterId, viewer.id),
      ],
      [sharedReadKeys.newestMessages(open, CHANNEL_OPEN_PAGE_LIMIT), page],
      [
        sharedReadKeys.message(channelLine),
        await messages.findById(channelLine),
      ],
      [
        sharedReadKeys.message(chapterLine),
        await messages.findById(chapterLine),
      ],
      [sharedReadKeys.importantMessages(open, IMPORTANT_PAGE_SIZE), important],
      [
        sharedReadKeys.importantSeen(chapterId, viewer.id),
        {
          ids: importantIds,
          rows: [
            ...(await new SupabaseChatImportantSeenRepository(
              supabase,
            ).findSeenMessageIds(chapterId, viewer.id, importantIds)),
          ].map((message_id) => ({ message_id })),
        },
      ],
      [
        sharedReadKeys.messageActions,
        onPage(
          await new SupabaseChatMessageActionRepository(
            supabase,
          ).findEveryActionOnMessages(ids),
        ),
      ],
      [
        sharedReadKeys.messageAttachments(open),
        onPage(
          await new SupabaseChatMessageAttachmentRepository(
            supabase,
          ).findByMessages(open, ids, chapterId),
        ),
      ],
      [
        sharedReadKeys.messageLinkImages(open),
        onPage(
          await new SupabaseChatLinkPreviewRepository(supabase).findImages(
            chapterId,
            open,
            ids,
          ),
        ),
      ],
    ];
    for (const [key, rows] of separately) {
      expect([key, early.get(key)]).toEqual([key, rows]);
    }
    const identityKey = sharedReadKeys.displayIdentities(rosterIds);
    // Names carry no order of their own.
    const byId = (rows: { id: string }[]) =>
      [...rows].sort((a, b) => a.id.localeCompare(b.id));
    expect(byId(early.get(identityKey) as { id: string }[])).toEqual(
      byId(identities),
    );
    expect([...early.keys()].sort()).toEqual(
      [...separately.map(([key]) => key), identityKey].sort(),
    );
    // The seeds reach every part, so none of these agreed on nothing.
    expect(page).toHaveLength(CHANNEL_OPEN_PAGE_LIMIT);
    for (const [key, rows] of separately) {
      const found = Array.isArray(rows)
        ? rows
        : ((rows as Partial<CoveredRows>).rows ?? [rows]);
      expect([key, found.length]).not.toEqual([key, 0]);
    }
  });

  it('answers a message’s files in the order they were sent (#8717)', async () => {
    const messageId = randomUUID();
    await seed('chat_messages', [
      {
        id: messageId,
        channel_id: groupOnly,
        sender_id: officer.id,
        content: '',
        type: 'TEXT',
        metadata: { attachment_count: 8 },
      },
    ]);
    const files = new SupabaseChatMessageAttachmentRepository(supabase);
    const sent = Array.from({ length: 8 }, (_, n) => `photo-${n}.png`);
    await files.createMany(
      sent.map((filename) => ({
        message_id: messageId,
        channel_id: groupOnly,
        bucket: 'chat-uploads',
        storage_path: `chapters/${chapterId}/chat/${groupOnly}/${messageId}/${filename}`,
        filename,
        content_type: 'image/png',
        byte_size: 10,
      })),
    );
    // A row filled in later moves behind the others in the table.
    for (const filename of ['photo-0.png', 'photo-3.png']) {
      const { error } = await supabase
        .from('chat_message_attachments')
        .update({ thumbhash: 'aGFzaA==' })
        .eq('message_id', messageId)
        .eq('filename', filename);
      if (error) throw error;
    }
    const early = (await earlyRows(viewer, groupOnly)).get(
      sharedReadKeys.messageAttachments(groupOnly),
    ) as CoveredRows;
    const reads = [
      await files.findByMessage(messageId, chapterId),
      await files.findByMessages(groupOnly, [messageId], chapterId),
      early.rows as { id: string; filename: string }[],
    ];
    for (const rows of reads) {
      expect(rows.map((row) => row.filename)).toEqual(sent);
    }

    // So do the albums, which date a photo by its file.
    const { data: albumId, error } = await supabase.rpc(
      'set_channel_photo_album',
      {
        p_chapter_id: chapterId,
        p_channel_id: groupOnly,
        p_follow: true,
        p_title: 'house',
        p_user_id: officer.id,
      },
    );
    if (error) throw error;
    const { data: photos } = await supabase
      .from('photo_album_photos')
      .select('chat_attachment_id')
      .eq('album_id', albumId as string)
      .order('created_at')
      .order('id');
    const byId = new Map(reads[0].map((row) => [row.id, row.filename]));
    expect(
      photos?.map((photo) => byId.get(photo.chat_attachment_id as string)),
    ).toEqual(sent);
  });

  it('answers the Important strip as its own route does (#8804)', async () => {
    const get = async (part: 'open' | 'important') => {
      const response = await request(app.getHttpServer())
        .get(`/v1/channels/${open}/${part}`)
        .set('Authorization', `Bearer ${viewer.token}`)
        .set('x-chapter-id', chapterId);
      expect(response.status).toBe(200);
      return response.body as Record<string, unknown>;
    };
    const strip = await get('important');
    expect(strip).toMatchObject({
      messages: [{ id: unseenImportant }],
      total: 1,
    });
    expect((await get('open')).important).toEqual(strip);
  });

  it('answers the API from before the strip, which names four arguments', async () => {
    const { data, error } = await supabase.rpc('read_channel_open', {
      p_auth_id: viewer.authId,
      p_chapter_id: chapterId,
      p_channel_id: open,
      p_limit: CHANNEL_OPEN_PAGE_LIMIT,
    } as never);
    if (error) throw error;
    expect(data).toMatchObject({ important: [], important_seen: [] });
    expect((data as { messages: object[] }).messages).toHaveLength(
      CHANNEL_OPEN_PAGE_LIMIT,
    );
  });

  it('brings nothing for a caller outside the chapter, or a bad id', async () => {
    expect((await earlyRows(outsider, open)).size).toBe(0);
    expect((await earlyRows(viewer, 'not-an-id')).size).toBe(0);
  });

  it('brings only the miss for another chapter’s channel', async () => {
    const early = await earlyRows(viewer, elsewhere);
    expect([...early]).toEqual([
      [sharedReadKeys.channel(chapterId, elsewhere), null],
    ]);
  });

  it.each([
    ['a member', () => viewer, open, 200],
    ['an officer', () => officer, open, 200],
    ['a member, an empty channel', () => viewer, empty, 200],
    ['a member, a channel for their group', () => viewer, groupOnly, 200],
    ['a member outside that group', () => blocked, groupOnly, 403],
    ['a member, an officers’ channel', () => viewer, gated, 403],
    ['an officer, that channel', () => officer, gated, 200],
    ['a member, another chapter’s channel', () => viewer, elsewhere, 404],
    ['a member, a private channel they are in', () => viewer, invited, 200],
    ['a member, a private channel they aren’t in', () => blocked, invited, 403],
    ['a member, their own direct message', () => viewer, dm, 200],
    ['a member, someone else’s direct message', () => blocked, dm, 403],
    ['a member, an id in capitals', () => viewer, open.toUpperCase(), 200],
  ])(
    'answers %s as the separate reads do',
    async (_, person, channelId, status) => {
      const { id, token } = person();
      const response = await request(app.getHttpServer())
        .get(`/v1/channels/${channelId}/open`)
        .set('Authorization', `Bearer ${token}`)
        .set('x-chapter-id', chapterId);
      expect(response.status).toBe(status);

      // Outside a request nothing was read early, so this makes every read.
      const separately = app
        .get(ChatChannelOpenService)
        .open(channelId, chapterId, id);
      if (status === 200) {
        expect(withoutTokens(response.body)).toEqual(
          withoutTokens(await separately),
        );
      } else {
        const refusal = (await separately.catch((error: unknown) => error)) as {
          message: string;
        };
        expect((response.body as { message: string }).message).toBe(
          refusal.message,
        );
      }
    },
  );

  it('answers a HEAD, and a request that names no chapter', async () => {
    const send = (method: 'get' | 'head') =>
      request(app.getHttpServer())
        [method](`/v1/channels/${open}/open`)
        .set('Authorization', `Bearer ${viewer.token}`);
    expect((await send('head').set('x-chapter-id', chapterId)).status).toBe(
      200,
    );
    const unnamed = await send('get');
    expect(unnamed.status).toBe(200);
    const named = await send('get').set('x-chapter-id', chapterId);
    expect(withoutTokens(unnamed.body)).toEqual(withoutTokens(named.body));
  });

  it('brings nothing for a member removed from the chapter', async () => {
    const { error } = await supabase
      .from('members')
      .delete()
      .eq('chapter_id', chapterId)
      .eq('user_id', blocked.id);
    if (error) throw error;
    expect((await earlyRows(blocked, open)).size).toBe(0);
  });

  it('refuses a caller outside the chapter', async () => {
    const response = await request(app.getHttpServer())
      .get(`/v1/channels/${open}/open`)
      .set('Authorization', `Bearer ${outsider.token}`)
      .set('x-chapter-id', chapterId);
    expect(response.status).toBe(403);
  });
});
