import { describe, expect, it } from "vitest";
import { councilEventTicket } from "./council-event-ticket";
import {
  councilChapterFigure,
  type CouncilEventChapter,
  type CouncilEventDetail,
} from "./council-events";

const NOW = new Date(2027, 1, 2, 19, 30);
const at = (day: number, hour: number) =>
  new Date(2027, 1, day, hour).toISOString();
const chapter = (name: string, here: number, needed = 6) =>
  ({
    id: name,
    name,
    mark_text: null,
    color: "#3E7BD6",
    needed,
    here,
    people: here,
  }) as CouncilEventChapter;
const event = (over: Partial<CouncilEventDetail> = {}): CouncilEventDetail => {
  const chapters = over.chapters ?? [chapter("Chi", 4), chapter("Beta", 8)];
  return {
    id: "e1",
    name: "Risk management training",
    description: " Required. ",
    location: "Harlan 110",
    starts_at: at(2, 19),
    ends_at: at(2, 21),
    chapter_ids: null,
    need_kind: "number",
    need_value: 6,
    need_roles: [],
    check_in_open: true,
    check_in_used: true,
    chapters,
    people: chapters.reduce((sum, each) => sum + each.people, 0),
    ...over,
  } as CouncilEventDetail;
};
/** The day before, with check-in long closed. */
const PAST = {
  starts_at: at(1, 19),
  ends_at: at(1, 21),
  check_in_open: false,
} as const;
const anyone = (here: number): Partial<CouncilEventDetail> => ({
  need_kind: "anyone",
  need_value: null,
  chapters: [chapter("Chi", here, 0)],
});

describe("a council event's ticket", () => {
  it("says who is here of the ones asked for while it is on", () => {
    const { over, ticket } = councilEventTicket(event(), NOW);
    expect(over).toBe(false);
    expect(ticket).toMatchObject({
      color: "amber",
      picture: "star",
      day: "Now, until 9:00 PM",
      time: null,
      place: "Harlan 110",
      count: { words: "10 of 12 here", share: 10 / 12 },
      labels: [{ word: "6 from each chapter", ink: "plain" }],
      about: "Required.",
    });
  });

  it("counts people alone, with nothing to fill, where anyone may come", () => {
    const { ticket } = councilEventTicket(event(anyone(9)), NOW);
    expect(ticket).toMatchObject({
      count: { words: "9 here", share: null },
      labels: [],
    });
  });

  it("has its day and hours, and no count, before it starts", () => {
    const { ticket } = councilEventTicket(
      event({
        starts_at: at(3, 17),
        ends_at: at(3, 20),
        check_in_open: false,
        check_in_used: false,
      }),
      NOW,
    );
    expect(ticket).toMatchObject({
      day: "Tomorrow, Wednesday, February 3",
      time: "5:00 – 8:00 PM",
      count: null,
    });
  });

  it("is its day's ticket once it is over, with how many sent enough", () => {
    const { over, ticket } = councilEventTicket(event(PAST), NOW);
    expect(over).toBe(true);
    expect(ticket).toMatchObject({
      day: { month: "Feb", date: "1" },
      when: "Monday, February 1, 7:00 PM",
      count: "12 came · 1 of 2 chapters sent enough",
    });
  });

  it("says only how many came where nobody in particular was asked", () => {
    expect(
      councilEventTicket(event({ ...PAST, ...anyone(9) }), NOW).ticket.count,
    ).toBe("9 came");
  });

  it("speaks of one chapter as one", () => {
    const { ticket } = councilEventTicket(
      event({ ...PAST, chapters: [chapter("Chi", 6)] }),
      NOW,
    );
    expect(ticket.count).toBe("6 came · 1 of 1 chapter sent enough");
  });

  it("counts nobody when check-in never opened, or it was the council's own", () => {
    expect(
      councilEventTicket(event({ ...PAST, check_in_used: false }), NOW).ticket
        .count,
    ).toBeNull();
    expect(
      councilEventTicket(event({ chapter_ids: [], chapters: [] }), NOW).ticket,
    ).toMatchObject({
      count: null,
      labels: [{ word: "Council only", ink: "plain" }],
    });
  });

  it("isn't over while check-in is still open", () => {
    expect(
      councilEventTicket(event({ ...PAST, check_in_open: true }), NOW).over,
    ).toBe(false);
  });
});

describe("one chapter's figure", () => {
  it("fills until it has sent enough, then is only a count", () => {
    const [short, full] = event().chapters as [
      CouncilEventChapter,
      CouncilEventChapter,
    ];
    expect(councilChapterFigure(short, event(), NOW)).toEqual({
      words: "4 of 6 here",
      share: 4 / 6,
    });
    expect(councilChapterFigure(full, event(), NOW)).toEqual({
      words: "8 of 6 here",
      share: null,
    });
    expect(councilChapterFigure(short, event(PAST), NOW)).toEqual({
      words: "4 of 6 came",
      share: null,
    });
    expect(
      councilChapterFigure(
        short,
        event({ ...PAST, check_in_used: false }),
        NOW,
      ),
    ).toBeNull();
  });
});
