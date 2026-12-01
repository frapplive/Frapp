import { keepAgendaServerFields, normalizeAgenda } from './event-input';

const FROM = {
  meeting_id: '0a000000-0000-4000-8000-0000000005a1',
  start_time: '2026-11-11T23:00:00+00:00',
  times: 1,
};

/**
 * An agenda item's `tabled_from` (#5534) is the server's: a save keeps it
 * by the item's id and never takes it from the client.
 */
describe('keepAgendaServerFields', () => {
  it('keeps the stored origin for the same id, whatever is sent', () => {
    const sent = normalizeAgenda([
      // A shipped phone build sends no key at all.
      { id: 'a1', text: 'Formal budget', done: true },
      // A client can't point an item at other minutes.
      {
        id: 'a2',
        text: 'Dues',
        done: false,
        tabled_from: { ...FROM, meeting_id: 'someone-elses' },
      },
    ]);
    expect(
      keepAgendaServerFields(
        sent ?? [],
        [
          { id: 'a1', text: 'Formal budget', done: false, tabled_from: FROM },
          { id: 'a2', text: 'Dues', done: false },
        ],
        true,
      ),
    ).toEqual([
      { id: 'a1', text: 'Formal budget', done: true, tabled_from: FROM },
      { id: 'a2', text: 'Dues', done: false },
    ]);
  });

  it('drops a stored origin that is not one', () => {
    expect(
      keepAgendaServerFields(
        [{ id: 'a1', text: 'Formal budget', done: false }],
        [
          {
            id: 'a1',
            text: 'Formal budget',
            done: false,
            tabled_from: { ...FROM, times: 0 },
          },
        ],
        true,
      ),
    ).toEqual([{ id: 'a1', text: 'Formal budget', done: false }]);
  });
});

/**
 * The outline (#6478) is the sender's when it says it sends one
 * (`agenda_outline`), and otherwise kept by id: a phone build from before
 * it drops `indented`, `tabled` and `section` on every save.
 */
describe('the agenda outline on a save (#6478)', () => {
  const stored = [
    { id: 'a', text: 'Budget', done: false },
    { id: 'a1', text: 'Line items', done: false, indented: true },
    { id: 'b', text: 'Rush', done: false, tabled: true },
    { id: 'n', text: 'Formal', done: false, section: 'new_business' as const },
  ];

  it('keeps the stored outline for an old build, which sends lines only', () => {
    const sent = normalizeAgenda([
      { id: 'n', text: 'Formal', done: false },
      { id: 'a', text: 'Budget', done: true },
      { id: 'a1', text: 'Line items', done: true },
      { id: 'b', text: 'Rush', done: false },
      { id: 'c', text: 'Brand new', done: false },
    ]);
    expect(keepAgendaServerFields(sent ?? [], stored, false)).toEqual([
      { id: 'a', text: 'Budget', done: true },
      { id: 'a1', text: 'Line items', done: true, indented: true },
      { id: 'b', text: 'Rush', done: false, tabled: true },
      { id: 'c', text: 'Brand new', done: false },
      { id: 'n', text: 'Formal', done: false, section: 'new_business' },
    ]);
  });

  it('takes the outline a new build sends, un-marking included', () => {
    const sent = normalizeAgenda([
      { id: 'a', text: 'Budget', done: false },
      { id: 'a1', text: 'Line items', done: false },
      { id: 'b', text: 'Rush', done: false, indented: true },
      { id: 'n', text: 'Formal', done: false, section: 'new_business' },
    ]);
    expect(keepAgendaServerFields(sent ?? [], stored, true)).toEqual([
      { id: 'a', text: 'Budget', done: false },
      { id: 'a1', text: 'Line items', done: false },
      { id: 'b', text: 'Rush', done: false, indented: true },
      { id: 'n', text: 'Formal', done: false, section: 'new_business' },
    ]);
  });

  it('stores New business last and never indents the first item of a part', () => {
    expect(
      normalizeAgenda([
        {
          id: 'n',
          text: 'Late',
          done: false,
          section: 'new_business',
          indented: true,
        },
        { id: 'a', text: 'First', done: false, indented: true },
      ]),
    ).toEqual([
      { id: 'a', text: 'First', done: false },
      { id: 'n', text: 'Late', done: false, section: 'new_business' },
    ]);
  });
});
