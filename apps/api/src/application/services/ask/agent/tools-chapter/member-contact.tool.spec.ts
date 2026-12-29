import {
  askerContext,
  CONTACT_DETAILS,
  profile,
} from '#test/helpers/agent-tool.fixture';
import { MemberContactAgentTool } from './member-contact.tool';

const context = askerContext();

const dana = profile();
const avery = profile({
  id: 'member-2',
  user_id: 'user-2',
  display_name: 'Avery Lin',
  email: 'avery@example.com',
  phone: null,
});
const averyTwo = profile({
  id: 'member-3',
  user_id: 'user-3',
  display_name: 'Avery Park',
  email: 'park@example.com',
});

const tool = (rows: unknown[], roster: unknown[] = []) =>
  new MemberContactAgentTool({
    findProfilesByChapter: jest.fn(async () => rows),
    findRosterByChapter: jest.fn(async () => roster),
  } as never);

/** What the model reads of a result: everything but the cards. */
function modelPart(result: Awaited<ReturnType<MemberContactAgentTool['run']>>) {
  const { contacts: _cards, ...rest } = result;
  return JSON.stringify(rest);
}

describe('member_contact', () => {
  it("puts one member's email and phone on a card the model never reads", async () => {
    const result = await tool([dana, avery]).run({ name: 'Dana' }, context);

    expect(result.contacts).toEqual([
      {
        userId: 'user-1',
        name: 'Dana Reyes',
        email: 'dana@example.com',
        phone: '518-555-0100',
      },
    ]);
    expect(result.sources).toEqual([]);
    expect(result.entities).toEqual([
      { type: 'member', id: 'user-1', name: 'Dana Reyes' },
    ]);
    const seen = modelPart(result);
    for (const detail of CONTACT_DETAILS) expect(seen).not.toContain(detail);
    expect(result.chapterId).toBe('chapter-a');
  });

  it('finds a member by nickname, and says so without the nickname', async () => {
    const result = await tool(
      [dana, avery],
      [{ user_id: 'user-2', nickname: 'Turbo' }],
    ).run({ name: 'Turbo' }, context);
    expect(result.contacts).toHaveLength(1);
    expect(result.note).toMatch(/^The contact card of Avery Lin/);
    expect(result.note).toMatch(/Matches a nickname, not the name\.$/);
    expect(modelPart(result)).not.toContain('Turbo');
  });

  it('says when a member has no phone number, and gives the email alone', async () => {
    const result = await tool([dana, avery]).run(
      { name: 'Avery Lin' },
      context,
    );
    expect(result.contacts?.[0]).toMatchObject({
      email: 'avery@example.com',
      phone: null,
    });
    expect(result.note).toMatch(/not added a phone number/);
  });

  it('leaves out an address nobody can write to, and says so (#8922)', async () => {
    const relay = 'x1y2@privaterelay.appleid.com';
    const phoneOnly = await tool([profile({ email: relay })]).run(
      { name: 'Dana' },
      context,
    );
    expect(phoneOnly.contacts?.[0]).toMatchObject({
      email: null,
      phone: '518-555-0100',
    });
    expect(phoneOnly.note).toMatch(/with their phone number,/);
    expect(phoneOnly.note).toMatch(/no email others can use/);

    const neither = await tool([profile({ email: relay, phone: null })]).run(
      { name: 'Dana' },
      context,
    );
    expect(neither.contacts).toBeUndefined();
    expect(neither.note).toMatch(/no contact card is shown/);
    expect(JSON.stringify([phoneOnly, neither])).not.toContain(relay);
  });

  it('gives no card when a name fits several, naming them so the model can ask', async () => {
    const result = await tool([dana, avery, averyTwo]).run(
      { name: 'Avery' },
      context,
    );
    expect(result.contacts).toBeUndefined();
    expect(result.entities.map((e) => e.id).sort()).toEqual([
      'user-2',
      'user-3',
    ]);
    expect(result.note).toMatch(/Ask the member which one/);
    for (const detail of CONTACT_DETAILS) {
      expect(modelPart(result)).not.toContain(detail);
    }
  });

  it('gives no card when nobody matches or no name is given', async () => {
    expect((await tool([dana]).run({ name: 'Zed' }, context)).contacts).toBe(
      undefined,
    );
    expect((await tool([dana]).run({ name: '  ' }, context)).note).toBe(
      'Give a name to look up.',
    );
  });
});
