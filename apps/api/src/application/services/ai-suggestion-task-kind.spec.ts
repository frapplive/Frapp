import { TASK_PEOPLE_MAX } from '@repo/validation';
import {
  TASK_SUGGESTION_DESCRIPTION_MAX_LENGTH,
  TaskSuggestionKind,
  readTaskPayload,
  savedEventDay,
  taskChangeView,
  taskWithGuess,
} from './ai-suggestion-task-kind';
import {
  InvalidInputError,
  NotAllowedError,
  NotFoundError,
} from '#domain/errors/domain-error';

const MEMBER = '44444444-4444-4444-8444-444444444444';

describe('TaskSuggestionKind (#4309)', () => {
  const kind = new TaskSuggestionKind(
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
  );

  it('normalizes a proposal: trims, caps, and keeps an owner only when it is a member id', () => {
    const payload = kind.normalizeProposal({
      title: '  Book the venue  ',
      description: 'x'.repeat(TASK_SUGGESTION_DESCRIPTION_MAX_LENGTH + 10),
      assignee_id: 'Jake',
      due_date: '2026-11-14',
      due_at: '2026-11-14T17:00:00.000Z',
      subtasks: ['Call', '', 'Pay deposit', 7],
      point_reward: 50,
    });
    expect(payload).toEqual({
      title: 'Book the venue',
      description: 'x'.repeat(TASK_SUGGESTION_DESCRIPTION_MAX_LENGTH),
      assignee_id: null,
      assignee_ids: null,
      audience: null,
      audience_role_id: null,
      audience_group_id: null,
      due_date: '2026-11-14',
      due_at: '2026-11-14T17:00:00.000Z',
      subtasks: ['Call', 'Pay deposit'],
    });
  });

  it('keeps a task for everyone, and never a person beside it (#4295)', () => {
    expect(
      kind.normalizeProposal({
        title: 'Fill out the form',
        audience: 'everyone',
        assignee_id: MEMBER,
      }),
    ).toEqual(
      expect.objectContaining({ audience: 'everyone', assignee_id: null }),
    );
    expect(
      kind.normalizeProposal({ title: 'A', audience: 'the brothers' }),
    ).toEqual(expect.objectContaining({ audience: null }));
  });

  it('holds one answer to Who: a person clears everyone, and back (#4295)', () => {
    const forEveryone = kind.normalizeProposal({
      title: 'A',
      audience: 'everyone',
    })!;
    const forOne = kind.applyEdits(forEveryone, { assignee_id: MEMBER });
    expect(forOne).toEqual(
      expect.objectContaining({ assignee_id: MEMBER, audience: null }),
    );
    expect(kind.applyEdits(forOne, { audience: 'everyone' })).toEqual(
      expect.objectContaining({ assignee_id: null, audience: 'everyone' }),
    );
  });

  it('accepts one for everyone as the group task (#4295)', async () => {
    const create = jest.fn().mockResolvedValue({ id: 'copy-1' });
    const groupKind = new TaskSuggestionKind(
      { create } as never,
      { create } as never,
      { create } as never,
      {} as never,
      {} as never,
      {} as never,
    );
    const payload = groupKind.normalizeProposal({
      title: 'Fill out the form',
      audience: 'everyone',
      due_date: '2026-11-20',
    })!;

    expect(() => groupKind.assertAcceptable(payload)).not.toThrow();
    await groupKind.commit({ chapterId: 'ch-1', userId: 'admin-1', payload });

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        audience: 'everyone',
        assignee_id: null,
        created_by: 'admin-1',
        point_reward: null,
      }),
    );
  });

  it('drops a time with no day, and a day that is not a real date', () => {
    expect(
      kind.normalizeProposal({ title: 'A', due_at: '2026-11-14T17:00:00Z' }),
    ).toMatchObject({ due_date: null, due_at: null });
    expect(
      kind.normalizeProposal({ title: 'A', due_date: '2026-02-30' }),
    ).toMatchObject({
      due_date: null,
    });
  });

  it('refuses a proposal with no title, or that is not an object', () => {
    expect(kind.normalizeProposal({ title: ' ' })).toBeNull();
    expect(kind.normalizeProposal(['title'])).toBeNull();
    expect(kind.normalizeProposal(null)).toBeNull();
  });

  it('applies only the edits sent, and a new day without a time clears the old time', () => {
    const base = kind.normalizeProposal({
      title: 'Book the venue',
      assignee_id: MEMBER,
      due_date: '2026-11-14',
      due_at: '2026-11-14T17:00:00.000Z',
    })!;
    const edited = readTaskPayload(
      kind.applyEdits(base, {
        title: undefined,
        due_date: '2026-11-15',
        description: null,
      }),
    );
    expect(edited).toMatchObject({
      title: 'Book the venue',
      assignee_id: MEMBER,
      due_date: '2026-11-15',
      due_at: null,
      description: null,
    });
    expect(() => kind.applyEdits(base, { title: '  ' })).toThrow(
      InvalidInputError,
    );
  });

  it('asks for an owner before it can be accepted, and takes no due date (#5761)', () => {
    expect(() =>
      kind.assertAcceptable(kind.normalizeProposal({ title: 'A' })!),
    ).toThrow('Pick who this task is for.');
    expect(() =>
      kind.assertAcceptable(
        kind.normalizeProposal({ title: 'A', assignee_id: MEMBER })!,
      ),
    ).not.toThrow();
  });

  it('asks a task up for grabs for a due date (#5761)', () => {
    expect(() =>
      kind.assertAcceptable(
        kind.normalizeProposal({
          title: 'A',
          audience: 'someone',
          audience_role_id: '66666666-6666-4666-8666-666666666666',
        })!,
      ),
    ).toThrow('A task up for grabs needs a due date.');
  });

  describe('several people, a role or group, and someone (2026-11-18)', () => {
    const OTHER = '55555555-5555-4555-8555-555555555555';
    const ROLE = '66666666-6666-4666-8666-666666666666';
    const GROUP = '77777777-7777-4777-8777-777777777777';

    it('reads each form, and a list of one as that person', () => {
      expect(
        kind.normalizeProposal({
          title: 'A',
          assignee_ids: [MEMBER, OTHER, MEMBER],
        }),
      ).toMatchObject({ assignee_id: null, assignee_ids: [MEMBER, OTHER] });
      expect(
        kind.normalizeProposal({ title: 'A', assignee_ids: [MEMBER, 'Jake'] }),
      ).toMatchObject({ assignee_id: MEMBER, assignee_ids: null });
      expect(
        kind.normalizeProposal({
          title: 'A',
          audience: 'everyone',
          audience_role_id: ROLE,
          audience_group_id: GROUP,
        }),
      ).toMatchObject({
        audience: 'everyone',
        audience_role_id: ROLE,
        // A role wins over a group: one answer.
        audience_group_id: null,
      });
      expect(
        kind.normalizeProposal({
          title: 'A',
          audience: 'someone',
          assignee_ids: [MEMBER, OTHER],
        }),
      ).toMatchObject({ audience: 'someone', assignee_ids: [MEMBER, OTHER] });
      expect(
        kind.normalizeProposal({
          title: 'A',
          audience: 'someone',
          assignee_ids: [MEMBER],
        }),
      ).toMatchObject({ audience: null, assignee_id: MEMBER });
    });

    it('keeps a payload written before these fields readable', () => {
      expect(
        readTaskPayload({ title: 'A', assignee_id: MEMBER, audience: null }),
      ).toMatchObject({
        assignee_id: MEMBER,
        assignee_ids: null,
        audience: null,
        audience_role_id: null,
        audience_group_id: null,
      });
    });

    it('replaces the whole answer to Who on an edit', () => {
      const forRole = kind.normalizeProposal({
        title: 'A',
        audience: 'someone',
        audience_role_id: ROLE,
      })!;
      expect(
        kind.applyEdits(forRole, { assignee_ids: [MEMBER, OTHER] }),
      ).toMatchObject({
        audience: null,
        audience_role_id: null,
        assignee_ids: [MEMBER, OTHER],
      });
      expect(kind.applyEdits(forRole, { title: 'B' })).toMatchObject({
        audience: 'someone',
        audience_role_id: ROLE,
      });
    });

    const accepted = async (
      proposal: Record<string, unknown>,
      source?: { type: string; id: string },
    ) => {
      const create = jest.fn().mockResolvedValue({ id: 'task-1' });
      const post = jest.fn().mockResolvedValue({ id: 'posting-1' });
      const accepting = new TaskSuggestionKind(
        { create } as never,
        { create } as never,
        { create } as never,
        { create: post } as never,
        {} as never,
        {} as never,
      );
      const payload = accepting.normalizeProposal({
        title: 'Table at the fair',
        due_date: '2026-11-20',
        ...proposal,
      })!;
      accepting.assertAcceptable(payload);
      const { resultId } = await accepting.commit({
        chapterId: 'ch-1',
        userId: 'admin-1',
        payload,
        source,
      });
      return { create, post, resultId };
    };

    it('accepts several people as a copy each', async () => {
      const { create, post } = await accepted({
        assignee_ids: [MEMBER, OTHER],
      });
      expect(post).not.toHaveBeenCalled();
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({
          assignee_id: null,
          assignee_ids: [MEMBER, OTHER],
          audience: null,
        }),
      );
    });

    it('accepts everyone in a role as a copy for each holder', async () => {
      const { create } = await accepted({
        audience: 'everyone',
        audience_role_id: ROLE,
      });
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({
          audience: 'everyone',
          audience_role_id: ROLE,
          audience_group_id: null,
          assignee_id: null,
        }),
      );
    });

    it.each([
      [{}, { kind: 'chapter' }],
      [{ audience_role_id: ROLE }, { kind: 'role', id: ROLE }],
      [{ audience_group_id: GROUP }, { kind: 'group', id: GROUP }],
      [
        { assignee_ids: [MEMBER, OTHER] },
        { kind: 'people', userIds: [MEMBER, OTHER] },
      ],
    ])(
      'accepts "someone" as one task up for grabs (%j)',
      async (scope, target) => {
        const { create, post, resultId } = await accepted({
          audience: 'someone',
          ...scope,
        });
        expect(create).not.toHaveBeenCalled();
        expect(post).toHaveBeenCalledWith(
          expect.objectContaining({
            chapter_id: 'ch-1',
            created_by: 'admin-1',
            title: 'Table at the fair',
            due_date: '2026-11-20',
            point_reward: null,
            target,
          }),
        );
        expect(resultId).toBe('posting-1');
      },
    );

    it('links a task from minutes to them by id, a posting too (#5562)', async () => {
      const minutes = { type: 'meeting', id: 'meeting-1' };
      const person = await accepted({ assignee_id: MEMBER }, minutes);
      expect(person.create).toHaveBeenCalledWith(
        expect.objectContaining({ meeting_id: 'meeting-1' }),
      );
      const someone = await accepted({ audience: 'someone' }, minutes);
      expect(someone.post).toHaveBeenCalledWith(
        expect.objectContaining({ meeting_id: 'meeting-1' }),
      );
      const other = await accepted(
        { assignee_id: MEMBER },
        { type: 'event', id: 'event-1' },
      );
      expect(other.create).toHaveBeenCalledWith(
        expect.not.objectContaining({ meeting_id: expect.anything() }),
      );
    });
  });

  describe('everyone the meeting invites (#6631)', () => {
    const OTHER = '55555555-5555-4555-8555-555555555555';
    const ALUM = '66666666-6666-4666-8666-666666666666';
    const MEETING = { type: 'meeting', id: 'meeting-1' };
    const fromMinutes = (raw: Record<string, unknown>) =>
      kind.normalizeProposal(
        { title: 'Bring a canned good', ...raw },
        { sourceType: 'meeting' },
      )!;

    it('is kept only on a suggestion from minutes, and only with no other who', () => {
      expect(fromMinutes({ meeting_invited: true })).toMatchObject({
        meeting_invited: true,
        assignee_id: null,
        assignee_ids: null,
        audience: null,
      });
      expect(fromMinutes({})).not.toHaveProperty('meeting_invited');
      expect(
        fromMinutes({ meeting_invited: true, assignee_id: MEMBER }),
      ).not.toHaveProperty('meeting_invited');
      // A model's own proposal can't ask for a meeting it doesn't have.
      for (const sourceType of ['request', 'channel', undefined]) {
        expect(
          kind.normalizeProposal(
            { title: 'Bring a canned good', meeting_invited: true },
            { sourceType },
          ),
        ).not.toHaveProperty('meeting_invited');
      }
    });

    it('names someone, so it can be accepted as shown', () => {
      expect(() =>
        kind.assertAcceptable(fromMinutes({ meeting_invited: true })),
      ).not.toThrow();
    });

    it('is replaced by any pick the officer makes, and never set by an edit', () => {
      const invited = fromMinutes({ meeting_invited: true });
      const picked = kind.applyEdits(invited, { assignee_id: MEMBER });
      expect(picked).toMatchObject({ assignee_id: MEMBER });
      expect(picked).not.toHaveProperty('meeting_invited');
      // Cleared to nobody, as a card from before the field sends it.
      const cleared = kind.applyEdits(invited, { assignee_id: null });
      expect(cleared).not.toHaveProperty('meeting_invited');
      expect(() => kind.assertAcceptable(cleared)).toThrow(/Pick who/);
      // An edit to anything else leaves who alone.
      expect(kind.applyEdits(invited, { title: 'Bring two' })).toMatchObject({
        meeting_invited: true,
      });
      const named = fromMinutes({ assignee_id: MEMBER });
      expect(
        kind.applyEdits(named, { meeting_invited: true, assignee_id: null }),
      ).not.toHaveProperty('meeting_invited');
    });

    /**
     * `memberIds` are in the chapter now; "everyone" includes them all but
     * the alum, whom the minutes can still give a task by name (#8816).
     */
    const accepting = (invitedIds: string[], memberIds: string[]) => {
      const create = jest.fn().mockResolvedValue({ id: 'task-1' });
      const membersAmong = jest.fn(async (_chapter: string, ids: string[]) =>
        ids.filter((id) => memberIds.includes(id)),
      );
      const includedAmong = jest.fn(async (chapter: string, ids: string[]) =>
        (await membersAmong(chapter, ids)).filter((id) => id !== ALUM),
      );
      const audiences = { create, membersAmong, includedAmong };
      const invitedMemberIdsOf = jest.fn().mockResolvedValue(invitedIds);
      const handler = new TaskSuggestionKind(
        audiences as never,
        audiences as never,
        audiences as never,
        {} as never,
        { invitedMemberIdsOf } as never,
        {} as never,
      );
      return { handler, create, invitedMemberIdsOf };
    };

    it('gives each invited member who can be given a task a copy, read at the accept', async () => {
      const { handler, create, invitedMemberIdsOf } = accepting(
        [MEMBER, OTHER, ALUM],
        [MEMBER, OTHER, ALUM],
      );
      await handler.commit({
        chapterId: 'ch-1',
        userId: 'admin-1',
        payload: fromMinutes({ meeting_invited: true }),
        source: MEETING,
      });
      expect(invitedMemberIdsOf).toHaveBeenCalledWith('ch-1', 'meeting-1');
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({
          assignee_id: null,
          assignee_ids: [MEMBER, OTHER],
          audience: null,
          meeting_id: 'meeting-1',
        }),
      );
    });

    it('asks for a pick when the meeting invites nobody who can be given a task', async () => {
      const { handler, create } = accepting([ALUM], [ALUM]);
      await expect(
        handler.commit({
          chapterId: 'ch-1',
          userId: 'admin-1',
          payload: fromMinutes({ meeting_invited: true }),
          source: MEETING,
        }),
      ).rejects.toMatchObject({
        body: { code: 'ai.suggestion.incomplete' },
      });
      expect(create).not.toHaveBeenCalled();
    });

    it('asks for a pick when the meeting invites more than one task takes', async () => {
      const many = Array.from(
        { length: TASK_PEOPLE_MAX + 1 },
        (_, index) => `member-${index}`,
      );
      const { handler, create } = accepting(many, many);
      await expect(
        handler.commit({
          chapterId: 'ch-1',
          userId: 'admin-1',
          payload: fromMinutes({ meeting_invited: true }),
          source: MEETING,
        }),
      ).rejects.toMatchObject({
        body: { code: 'ai.suggestion.incomplete' },
      });
      expect(create).not.toHaveBeenCalled();
    });

    it('gives an alum the minutes name a copy, whatever their switches say', async () => {
      const { handler, create } = accepting([], [MEMBER, ALUM]);
      await handler.commit({
        chapterId: 'ch-1',
        userId: 'admin-1',
        payload: fromMinutes({ assignee_ids: [MEMBER, ALUM] }),
        source: MEETING,
      });
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({ assignee_ids: [MEMBER, ALUM] }),
      );
    });

    it('leaves out a named member who has left since the minutes, and asks for a pick when all have', async () => {
      const several = fromMinutes({ assignee_ids: [MEMBER, OTHER] });
      const { handler, create } = accepting([], [MEMBER]);
      await handler.commit({
        chapterId: 'ch-1',
        userId: 'admin-1',
        payload: several,
        source: MEETING,
      });
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({ assignee_id: null, assignee_ids: [MEMBER] }),
      );
      const nobody = accepting([], []);
      await expect(
        nobody.handler.commit({
          chapterId: 'ch-1',
          userId: 'admin-1',
          payload: several,
          source: MEETING,
        }),
      ).rejects.toMatchObject({
        body: { code: 'ai.suggestion.incomplete' },
      });
      expect(nobody.create).not.toHaveBeenCalled();
    });

    it('reads as an audience of its own in the change log, and a guess a card from before the field sends is still a guess', () => {
      const view = taskChangeView(fromMinutes({ meeting_invited: true }));
      expect(view.audience).toBe('invited');
      expect(taskWithGuess(view, { assignee_id: MEMBER })).toMatchObject({
        guessed: ['assignee_ids'],
        view: { audience: 'invited', assignee_ids: [MEMBER] },
      });
      // A suggestion for a real audience is never guessed beside.
      const everyone = taskChangeView(
        kind.normalizeProposal({ title: 'Dues', audience: 'everyone' })!,
      );
      expect(taskWithGuess(everyone, { assignee_id: MEMBER }).guessed).toEqual(
        [],
      );
    });
  });

  describe('the rest of the task form, from an Ask card (2026-11-22)', () => {
    const TIER = '55555555-5555-4555-8555-555555555555';
    const ROLE = '66666666-6666-4666-8666-666666666666';
    const FOLLOWER = `role:${ROLE}`;
    const ask = { sourceType: 'request' };

    it('keeps points only on a card the member asked Ask for', () => {
      const raw = { title: 'A', point_reward: 20 };
      expect(kind.normalizeProposal(raw, ask)).toEqual(
        expect.objectContaining({ point_reward: 20 }),
      );
      expect(
        kind.normalizeProposal(raw, { sourceType: 'meeting' }),
      ).not.toHaveProperty('point_reward');
      expect(kind.normalizeProposal(raw)).not.toHaveProperty('point_reward');
      expect(
        kind.normalizeProposal({ title: 'A', point_reward: -5 }, ask),
      ).not.toHaveProperty('point_reward');
    });

    it('keeps a tier, proof and From, and leaves unset ones off', () => {
      expect(
        kind.normalizeProposal(
          {
            title: 'A',
            audience: 'everyone',
            audience_tier_id: TIER,
            proof_kind: 'photo',
            followed_by: FOLLOWER,
          },
          ask,
        ),
      ).toEqual(
        expect.objectContaining({
          audience: 'everyone',
          audience_tier_id: TIER,
          proof_kind: 'photo',
          followed_by: FOLLOWER,
        }),
      );
      const plain = kind.normalizeProposal({ title: 'A' }, ask)!;
      for (const key of [
        'audience_tier_id',
        'point_reward',
        'proof_kind',
        'followed_by',
      ]) {
        expect(plain).not.toHaveProperty(key);
      }
      expect(
        kind.normalizeProposal({ title: 'A', followed_by: 'exec board' }, ask),
      ).not.toHaveProperty('followed_by');
    });

    it('never says a task up for grabs is from anyone', () => {
      const posting = kind.normalizeProposal(
        { title: 'A', audience: 'someone', followed_by: FOLLOWER },
        ask,
      )!;
      expect(posting).not.toHaveProperty('followed_by');
      const followed = kind.normalizeProposal(
        { title: 'A', assignee_id: MEMBER, followed_by: FOLLOWER },
        ask,
      )!;
      expect(
        kind.applyEdits(followed, { assignee_id: null, audience: 'someone' }),
      ).not.toHaveProperty('followed_by');
    });

    it('sets and clears points, proof and From by edit', () => {
      const base = kind.normalizeProposal(
        {
          title: 'A',
          assignee_id: MEMBER,
          point_reward: 10,
          proof_kind: 'link',
          followed_by: FOLLOWER,
        },
        ask,
      )!;
      const changed = kind.applyEdits(base, {
        point_reward: 25,
        proof_kind: 'photo',
      });
      expect(changed).toEqual(
        expect.objectContaining({
          point_reward: 25,
          proof_kind: 'photo',
          followed_by: FOLLOWER,
        }),
      );
      const cleared = kind.applyEdits(base, {
        point_reward: null,
        proof_kind: null,
        followed_by: null,
      });
      for (const key of ['point_reward', 'proof_kind', 'followed_by']) {
        expect(cleared).not.toHaveProperty(key);
      }
    });

    it('makes the task with its tier, points, proof and From', async () => {
      const create = jest.fn().mockResolvedValue({ id: 'task-1' });
      const making = new TaskSuggestionKind(
        { create } as never,
        { create } as never,
        { create } as never,
        {} as never,
        {} as never,
        {} as never,
      );
      const payload = making.normalizeProposal(
        {
          title: 'Table at the fair',
          audience: 'everyone',
          audience_tier_id: TIER,
          due_date: '2026-11-20',
          point_reward: 15,
          proof_kind: 'photo',
          followed_by: FOLLOWER,
        },
        ask,
      )!;
      making.assertAcceptable(payload);
      await making.commit({ chapterId: 'ch-1', userId: 'admin-1', payload });
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({
          audience: 'everyone',
          audience_tier_id: TIER,
          point_reward: 15,
          proof_kind: 'photo',
          followed_by: FOLLOWER,
        }),
      );
    });

    it('posts a tier task up for grabs with its points and proof', async () => {
      const post = jest.fn().mockResolvedValue({ id: 'posting-1' });
      const posting = new TaskSuggestionKind(
        {} as never,
        {} as never,
        {} as never,
        { create: post } as never,
        {} as never,
        {} as never,
      );
      const payload = posting.normalizeProposal(
        {
          title: 'Table at the fair',
          audience: 'someone',
          audience_tier_id: TIER,
          due_date: '2026-11-20',
          point_reward: 15,
          proof_kind: 'link',
        },
        ask,
      )!;
      await posting.commit({ chapterId: 'ch-1', userId: 'admin-1', payload });
      expect(post).toHaveBeenCalledWith(
        expect.objectContaining({ point_reward: 15, proof_kind: 'link' }),
      );
    });
  });

  describe('a repeat, from an Ask card (#6666)', () => {
    const ask = { sourceType: 'request' };
    const RULE = 'FREQ=WEEKLY;INTERVAL=1;BYDAY=WE;TZID=America/New_York';
    const OTHER = '55555555-5555-4555-8555-555555555555';
    const FOLLOWER = 'role:66666666-6666-4666-8666-666666666666';
    const weekly = {
      title: 'Clean the laundry room',
      assignee_id: MEMBER,
      due_date: '2026-12-09',
      recurrence_rule: RULE,
    };

    it('keeps the rule only on an Ask card for one member on a day', () => {
      expect(kind.normalizeProposal(weekly, ask)).toMatchObject({
        recurrence_rule: RULE,
      });
      expect(kind.normalizeProposal(weekly)).not.toHaveProperty(
        'recurrence_rule',
      );
      expect(
        kind.normalizeProposal({ ...weekly, due_date: null }, ask),
      ).not.toHaveProperty('recurrence_rule');
      expect(
        kind.normalizeProposal({ ...weekly, recurrence_rule: 'weekly' }, ask),
      ).not.toHaveProperty('recurrence_rule');
      // Several people or a group: a card Confirm would refuse.
      expect(
        kind.normalizeProposal(
          { ...weekly, assignee_id: null, assignee_ids: [MEMBER, OTHER] },
          ask,
        ),
      ).not.toHaveProperty('recurrence_rule');
      expect(
        kind.normalizeProposal(
          { ...weekly, assignee_id: null, audience: 'everyone' },
          ask,
        ),
      ).not.toHaveProperty('recurrence_rule');
    });

    it('is from nobody: a From with a repeat is dropped as proposed', () => {
      const made = kind.normalizeProposal(
        { ...weekly, followed_by: FOLLOWER },
        ask,
      );
      expect(made).toMatchObject({ recurrence_rule: RULE });
      expect(made).not.toHaveProperty('followed_by');
    });

    it('moves a rule left as proposed to a new due day', () => {
      const base = kind.normalizeProposal(weekly, ask)!;
      expect(
        kind.applyEdits(base, { due_date: '2026-12-11', due_at: null }),
      ).toMatchObject({
        recurrence_rule:
          'FREQ=WEEKLY;INTERVAL=1;BYDAY=FR;TZID=America/New_York',
      });
      // A rule the officer sent with the day is theirs.
      expect(
        kind.applyEdits(base, {
          due_date: '2026-12-11',
          recurrence_rule: RULE,
        }),
      ).toMatchObject({ recurrence_rule: RULE });
    });

    it('logs a change to the repeat', () => {
      const base = kind.normalizeProposal(weekly, ask)!;
      expect(taskChangeView(base)).toMatchObject({ recurrence_rule: RULE });
      expect(
        taskChangeView(kind.applyEdits(base, { recurrence_rule: null })),
      ).toMatchObject({ recurrence_rule: null });
    });

    it('lets the officer change or clear it, and refuses one it cannot read', () => {
      const base = kind.normalizeProposal(weekly, ask)!;
      const monthly =
        'FREQ=MONTHLY;INTERVAL=1;BYMONTHDAY=9;TZID=America/New_York';
      expect(kind.applyEdits(base, { recurrence_rule: monthly })).toMatchObject(
        { recurrence_rule: monthly },
      );
      expect(
        kind.applyEdits(base, { recurrence_rule: null }),
      ).not.toHaveProperty('recurrence_rule');
      expect(() =>
        kind.applyEdits(base, { recurrence_rule: 'every week' }),
      ).toThrow(InvalidInputError);
    });

    it('refuses to accept a repeat for several people, with no day, or from a tier', () => {
      const base = kind.normalizeProposal(weekly, ask)!;
      expect(() =>
        kind.assertAcceptable(
          kind.applyEdits(base, { assignee_ids: [MEMBER, OTHER] }),
        ),
      ).toThrow(/for one member/);
      expect(() =>
        kind.assertAcceptable(kind.applyEdits(base, { due_date: null })),
      ).toThrow(/due date/);
      expect(() =>
        kind.assertAcceptable(kind.applyEdits(base, { followed_by: FOLLOWER })),
      ).toThrow(/repeating task can't be from/);
    });

    it('makes the task with its rule', async () => {
      const create = jest.fn().mockResolvedValue({ id: 'task-1' });
      const making = new TaskSuggestionKind(
        { create } as never,
        { create } as never,
        { create } as never,
        {} as never,
        {} as never,
        {} as never,
      );
      const payload = making.normalizeProposal(weekly, ask)!;
      making.assertAcceptable(payload);
      await making.commit({ chapterId: 'ch-1', userId: 'admin-1', payload });
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({
          assignee_id: MEMBER,
          due_date: '2026-12-09',
          recurrence_rule: RULE,
        }),
      );
    });
  });

  describe('a task the chapter already has (#5562, "Already a task")', () => {
    const EXISTING = '55555555-5555-4555-8555-555555555555';

    it('records the existing task and makes nothing, even with who and when missing', async () => {
      const findById = jest.fn().mockResolvedValue({ id: EXISTING });
      const create = jest.fn();
      const post = jest.fn();
      const linking = new TaskSuggestionKind(
        { findById, create } as never,
        { findById, create } as never,
        { findById, create } as never,
        { create: post } as never,
        {} as never,
        {} as never,
      );
      const before = linking.normalizeProposal({ title: 'Book the hall' })!;
      const payload = linking.applyEdits(before, {
        existing_task_id: EXISTING,
        title: 'Ignored',
      });
      expect(() => linking.assertAcceptable(payload)).not.toThrow();
      // Naming the task it already is changes nothing about the suggestion.
      expect(linking.countsAsEdited(before, payload)).toBe(false);
      await expect(
        linking.commit({
          chapterId: 'chapter-1',
          userId: 'officer-1',
          payload,
          source: { type: 'meeting', id: 'meeting-1' },
        }),
      ).resolves.toEqual({ resultId: EXISTING });
      expect(findById).toHaveBeenCalledWith(EXISTING, 'chapter-1');
      expect(create).not.toHaveBeenCalled();
      expect(post).not.toHaveBeenCalled();
    });

    it('refuses an existing task that is not an id', () => {
      expect(() =>
        kind.applyEdits(kind.normalizeProposal({ title: 'A' })!, {
          existing_task_id: 'not-an-id',
        }),
      ).toThrow(InvalidInputError);
    });

    it('still counts a changed title as an edit', () => {
      const before = kind.normalizeProposal({ title: 'A' })!;
      expect(
        kind.countsAsEdited(before, kind.applyEdits(before, { title: 'B' })),
      ).toBe(true);
      expect(kind.countsAsEdited(before, before)).toBe(false);
    });
  });

  describe('an event it became (#8159, Create event and Same event)', () => {
    const EVENT = '66666666-6666-4666-8666-666666666666';

    it('records the event and makes nothing', async () => {
      const findEvent = jest
        .fn()
        .mockResolvedValue({ id: EVENT, name: 'Rush postering night' });
      const assertMayCreate = jest.fn().mockResolvedValue(undefined);
      const create = jest.fn();
      const linking = new TaskSuggestionKind(
        { create } as never,
        { create } as never,
        { create } as never,
        {} as never,
        {} as never,
        { findById: findEvent, assertMayCreate } as never,
      );
      const before = linking.normalizeProposal(
        { title: 'Create the event for the rush postering night' },
        { sourceType: 'meeting' },
      )!;
      const payload = linking.applyEdits(before, { existing_event_id: EVENT });
      expect(payload.existing_event_id).toBe(EVENT);
      expect(() => linking.assertAcceptable(payload)).not.toThrow();
      expect(linking.countsAsEdited(before, payload)).toBe(false);
      expect(linking.changeLog.linksExisting!(payload)).toBe(true);
      await expect(
        linking.commit({
          chapterId: 'chapter-1',
          userId: 'officer-1',
          payload,
          source: { type: 'meeting', id: 'meeting-1' },
          enabledModules: { events: true },
        }),
      ).resolves.toEqual({ resultId: EVENT });
      // Held to making events, whatever the card offered.
      expect(assertMayCreate).toHaveBeenCalledWith('chapter-1', 'officer-1', {
        events: true,
      });
      // Read as the officer, so one they can't see is not found.
      expect(findEvent).toHaveBeenCalledWith(EVENT, 'chapter-1', 'officer-1');
      expect(create).not.toHaveBeenCalled();
    });

    it("answers not found for an event the officer can't see or another chapter's", async () => {
      const linking = new TaskSuggestionKind(
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        {
          findById: jest
            .fn()
            .mockRejectedValue(new NotFoundError('Event not found')),
          assertMayCreate: jest.fn().mockResolvedValue(undefined),
        } as never,
      );
      const payload = linking.applyEdits(
        linking.normalizeProposal({ title: 'A' })!,
        { existing_event_id: EVENT },
      );
      await expect(
        linking.commit({
          chapterId: 'chapter-1',
          userId: 'officer-1',
          payload,
        }),
      ).rejects.toBeInstanceOf(NotFoundError);
    });

    it('refuses an officer who may not make events, and makes nothing', async () => {
      const findById = jest.fn();
      const linking = new TaskSuggestionKind(
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        {
          findById,
          assertMayCreate: jest
            .fn()
            .mockRejectedValue(new NotAllowedError('No events')),
        } as never,
      );
      const payload = linking.applyEdits(
        linking.normalizeProposal({ title: 'A' })!,
        { existing_event_id: EVENT },
      );
      await expect(
        linking.commit({
          chapterId: 'chapter-1',
          userId: 'officer-1',
          payload,
          enabledModules: { events: false },
        }),
      ).rejects.toBeInstanceOf(NotAllowedError);
      expect(findById).not.toHaveBeenCalled();
    });

    it("takes a timed event's day as the suggestion's when it starts within a day of it", () => {
      expect(
        savedEventDay(
          { start_date: null, start_time: '2026-12-05T01:00:00.000Z' },
          '2026-12-04',
        ),
      ).toBe('2026-12-04');
      expect(
        savedEventDay(
          { start_date: null, start_time: '2026-12-09T01:00:00.000Z' },
          '2026-12-04',
        ),
      ).toBe('2026-12-09');
      expect(
        savedEventDay(
          { start_date: '2026-12-06', start_time: '2026-12-06T05:00:00.000Z' },
          '2026-12-04',
        ),
      ).toBe('2026-12-06');
    });

    it('refuses an event that is not an id, or a task and an event at once', () => {
      const base = kind.normalizeProposal({ title: 'A' })!;
      expect(() =>
        kind.applyEdits(base, { existing_event_id: 'nope' }),
      ).toThrow(InvalidInputError);
      expect(() =>
        kind.applyEdits(base, {
          existing_event_id: EVENT,
          existing_task_id: EVENT,
        }),
      ).toThrow(InvalidInputError);
    });

    it("reads the event's name, description and day for the change log", async () => {
      const linking = new TaskSuggestionKind(
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        {
          findById: jest.fn().mockResolvedValue({
            id: EVENT,
            name: 'Rush postering night',
            description: 'From the minutes',
            start_date: null,
            start_time: '2026-12-12T23:00:00.000Z',
          }),
        } as never,
      );
      await expect(
        linking.changeLog.readSaved!({
          chapterId: 'chapter-1',
          payload: { existing_event_id: EVENT, due_date: '2026-12-12' },
          resultId: EVENT,
        }),
      ).resolves.toEqual({
        title: 'Rush postering night',
        description: 'From the minutes',
        due_date: '2026-12-12',
      });
    });
  });

  describe("an action item's event hint (#8159)", () => {
    it('keeps it from minutes only, cleaned', () => {
      const raw = {
        title: 'Create the event for the rush postering night',
        event: { name: '  Rush postering night ', date: '2026-12-12' },
      };
      expect(
        kind.normalizeProposal(raw, { sourceType: 'meeting' })!.event,
      ).toEqual({
        name: 'Rush postering night',
        date: '2026-12-12',
      });
      expect(
        kind.normalizeProposal(raw, { sourceType: 'request' })!.event,
      ).toBeUndefined();
      expect(
        kind.normalizeProposal(
          { ...raw, event: { name: '', date: null } },
          { sourceType: 'meeting' },
        )!.event,
      ).toBeUndefined();
      expect(
        kind.normalizeProposal(
          { ...raw, event: { name: 'Formal', date: 'soon' } },
          { sourceType: 'meeting' },
        )!.event,
      ).toEqual({ name: 'Formal', date: null });
    });

    it('survives an edit, and reads as it was stored', () => {
      const before = kind.normalizeProposal(
        { title: 'Plan formal', event: { name: 'Formal', date: null } },
        { sourceType: 'meeting' },
      )!;
      expect(
        kind.applyEdits(before, { title: 'Plan the formal' }).event,
      ).toEqual({
        name: 'Formal',
        date: null,
      });
      expect(readTaskPayload(before).event).toEqual({
        name: 'Formal',
        date: null,
      });
      expect(readTaskPayload({ title: 'Old' }).event).toBeUndefined();
    });
  });

  describe('taskWithGuess (2026-12-01)', () => {
    const empty = {
      assignee_ids: null,
      audience: null,
      audience_role_id: null,
      audience_group_id: null,
      audience_tier_id: null,
      due_date: null,
      due_at: null,
    };
    const guess = { assignee_id: MEMBER, due_date: '2026-12-12' };

    it('puts the guess where the suggestion said nothing', () => {
      expect(taskWithGuess(empty, guess)).toEqual({
        view: { ...empty, assignee_ids: [MEMBER], due_date: '2026-12-12' },
        guessed: ['assignee_ids', 'due_date'],
      });
    });

    it.each([
      ['audience', { audience: 'everyone' }],
      ['audience_role_id', { audience_role_id: 'role' }],
      ['audience_group_id', { audience_group_id: 'group' }],
      ['audience_tier_id', { audience_tier_id: 'tier' }],
    ])('ignores a guessed person when the suggestion names a %s', (_, said) => {
      expect(taskWithGuess({ ...empty, ...said }, guess).guessed).toEqual([
        'due_date',
      ]);
    });

    it('ignores a guessed day when the suggestion has a due time', () => {
      expect(
        taskWithGuess({ ...empty, due_at: '2026-12-10T17:00:00Z' }, guess)
          .guessed,
      ).toEqual(['assignee_ids']);
    });
  });
});
