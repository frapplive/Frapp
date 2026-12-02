import { describe, expect, it } from "vitest";
import {
  activeTaskMentionQuery,
  draftWithTaskPick,
  extractTaskMentionIds,
  findTaskMentionSpans,
  plainTaskMentions,
  remindedTimesLabel,
  taskIdOfMentionHref,
  taskMentionSuggestions,
  taskMentionToken,
  taskPickLabel,
  TASK_MENTIONS_MAX,
  taskTokensAsLabels,
  withTaskPicksApplied,
} from "./task-mention";

const A = "0b8c7a52-1f0e-4c4a-9d55-1d2b3c4d5e6f";
const B = "1b8c7a52-1f0e-4c4a-9d55-1d2b3c4d5e6f";
const tokenA = taskMentionToken(A);

describe("taskMentionToken", () => {
  it("is the task's production address", () => {
    expect(tokenA).toBe(`https://app.frapp.live/activity?task=${A}`);
  });

  it("reads back from a link's own address, and nothing else", () => {
    expect(taskIdOfMentionHref(tokenA)).toBe(A);
    expect(taskIdOfMentionHref(`${tokenA}&view=all`)).toBeNull();
    expect(
      taskIdOfMentionHref(`https://staging.frapp.live/activity?task=${A}`),
    ).toBeNull();
    expect(
      taskIdOfMentionHref("https://app.frapp.live/activity?task=nope"),
    ).toBeNull();
  });
});

describe("findTaskMentionSpans", () => {
  it("finds a token at the start, after a space, and before punctuation", () => {
    const body = `${tokenA} and ${taskMentionToken(B)}.`;
    expect(findTaskMentionSpans(body).map((s) => s.taskId)).toEqual([A, B]);
    const [first] = findTaskMentionSpans(`hey ${tokenA}!`);
    expect(first).toMatchObject({ start: 4, end: 4 + tokenA.length });
  });

  it("leaves a task link inside a Markdown link, backticks, or with more after it", () => {
    expect(findTaskMentionSpans(`[x](${tokenA})`)).toEqual([]);
    expect(findTaskMentionSpans(`\`${tokenA}\``)).toEqual([]);
    expect(findTaskMentionSpans(`${tokenA}&view=all`)).toEqual([]);
    expect(findTaskMentionSpans(`${tokenA}abc`)).toEqual([]);
  });

  it("folds the id to lower case", () => {
    const upper = `https://app.frapp.live/activity?task=${A.toUpperCase()}`;
    expect(findTaskMentionSpans(upper)[0]?.taskId).toBe(A);
  });
});

describe("extractTaskMentionIds", () => {
  it("reads a token in emphasis and an autolink, as the renderers chip them", () => {
    expect(extractTaskMentionIds(`**${tokenA}**`)).toEqual([A]);
    expect(extractTaskMentionIds(`see <${tokenA}>`)).toEqual([A]);
  });

  it("skips every code shape and a Markdown link, which the renderers don't chip", () => {
    for (const body of [
      `\` ${tokenA} \``,
      `\`\`x ${tokenA}\`\``,
      `~~~\n${tokenA}\n~~~`,
      "```\n" + tokenA,
      `para\n\n    ${tokenA}`,
      `[see ${tokenA}](https://x.test)`,
      `[x](${tokenA})`,
    ]) {
      expect(extractTaskMentionIds(body)).toEqual([]);
    }
    expect(extractTaskMentionIds(`\`code\` then ${tokenA}`)).toEqual([A]);
  });

  it("names each task once, in order", () => {
    expect(
      extractTaskMentionIds(`${tokenA} ${taskMentionToken(B)} ${tokenA}`),
    ).toEqual([A, B]);
  });

  it("skips a fenced code block", () => {
    expect(extractTaskMentionIds("```\n" + tokenA + "\n```")).toEqual([]);
  });

  it("stops at the cap", () => {
    const ids = Array.from(
      { length: TASK_MENTIONS_MAX + 3 },
      (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
    );
    expect(
      extractTaskMentionIds(ids.map(taskMentionToken).join(" ")),
    ).toHaveLength(TASK_MENTIONS_MAX);
  });
});

describe("plainTaskMentions", () => {
  it("reads every token as 'a task' and never a title", () => {
    expect(plainTaskMentions(`please do ${tokenA} today`)).toBe(
      "please do a task today",
    );
    expect(plainTaskMentions("no tokens")).toBe("no tokens");
  });
});

describe("activeTaskMentionQuery", () => {
  const at = (text: string) => activeTaskMentionQuery(text, text.length);

  it("opens on a bare + and on + then a letter, spaces after included", () => {
    expect(at("+")).toEqual({ start: 0, query: "", end: 1 });
    expect(at("hey +book the")).toEqual({
      start: 4,
      query: "book the",
      end: 13,
    });
  });

  it("never opens on +1, math, C++, or a + after a letter", () => {
    expect(at("+1")).toBeNull();
    expect(at("that's +1 from me")).toBeNull();
    expect(at("a+b")).toBeNull();
    expect(at("C++")).toBeNull();
    expect(at("2 + 2")).toBeNull();
    expect(at("+$5")).toBeNull();
  });

  it("never reopens on a label a pick already wrote", () => {
    const text = "see +Book the venue p";
    expect(
      activeTaskMentionQuery(text, text.length, ["+Book the venue"]),
    ).toBeNull();
    expect(activeTaskMentionQuery(text, text.length)).not.toBeNull();
  });

  it("closes on a new line, and on a run longer than a search", () => {
    expect(at("+book\n")).toBeNull();
    expect(at(`+${"a".repeat(41)}`)).toBeNull();
  });
});

describe("taskMentionSuggestions", () => {
  const tasks = [
    { id: "1", title: "Book the venue", done: true, due_date: "2026-12-01" },
    { id: "2", title: "Venue deposit", done: false, due_date: null },
    { id: "3", title: "Call the venue", done: false, due_date: "2026-12-03" },
    { id: "4", title: "Buy cups", done: false, due_date: "2026-12-02" },
  ];

  it("lists open tasks first, then by due date", () => {
    expect(taskMentionSuggestions(tasks, "").map((t) => t.id)).toEqual([
      "4",
      "3",
      "2",
      "1",
    ]);
  });

  it("searches every word, title starts first", () => {
    expect(taskMentionSuggestions(tasks, "venue").map((t) => t.id)).toEqual([
      "2",
      "3",
      "1",
    ]);
    expect(taskMentionSuggestions(tasks, "the ven").map((t) => t.id)).toEqual([
      "3",
      "1",
    ]);
  });
});

describe("a plain-text draft's picks", () => {
  it("writes the label, then sends the token in its place", () => {
    const text = "hey +bo";
    const active = activeTaskMentionQuery(text, text.length)!;
    const pick = { task_id: A, label: taskPickLabel("Book the venue") };
    const drafted = draftWithTaskPick(text, active, pick);
    expect(drafted.text).toBe("hey +Book the venue ");
    expect(drafted.caret).toBe(drafted.text.length);
    expect(withTaskPicksApplied(`${drafted.text}please`, [pick])).toBe(
      `hey ${tokenA} please`,
    );
  });

  it("leaves a label the member edited as plain text", () => {
    const pick = { task_id: A, label: "+Book the venue" };
    expect(withTaskPicksApplied("hey +Book the venues", [pick])).toBe(
      "hey +Book the venues",
    );
    expect(withTaskPicksApplied("hey +Book the", [pick])).toBe("hey +Book the");
  });

  it("sends one token per pick when two tasks share a title", () => {
    const first = { task_id: A, label: "+Clean kitchen" };
    const second = { task_id: B, label: "+Clean kitchen" };
    expect(
      withTaskPicksApplied("+Clean kitchen and +Clean kitchen", [
        first,
        second,
      ]),
    ).toBe(`${tokenA} and ${taskMentionToken(B)}`);
  });

  it("never lets a shorter label take the front of a longer one", () => {
    const venue = { task_id: A, label: "+Book venue" };
    const deposit = { task_id: B, label: "+Book venue deposit" };
    expect(
      withTaskPicksApplied("+Book venue deposit, then +Book venue", [
        deposit,
        venue,
      ]),
    ).toBe(`${taskMentionToken(B)}, then ${tokenA}`);
  });

  it("cuts a long title", () => {
    expect(taskPickLabel("x".repeat(80))).toHaveLength(61);
  });
});

describe("taskTokensAsLabels (#6509)", () => {
  const A = "4b6f1c2e-8a1d-4f3b-9c2a-1e2d3c4b5a69";
  const B = "9c1d2e3f-4a5b-4c6d-8e7f-0a1b2c3d4e5f";
  const label = (id: string) =>
    id === A ? "+Book venue" : "+Book venue deposit";

  it("turns each chipped token into its label, with a pick that writes it back", () => {
    const body = `${taskMentionToken(A)} then ${taskMentionToken(B)}.`;
    const shown = taskTokensAsLabels(body, label);
    expect(shown.text).toBe("+Book venue then +Book venue deposit.");
    expect(withTaskPicksApplied(shown.text, shown.picks)).toBe(body);
  });

  it("labels only the first of two copies of one title", () => {
    const body = `${taskMentionToken(A)} and ${taskMentionToken(B)}`;
    const shown = taskTokensAsLabels(body, () => "+Clean kitchen");
    expect(shown.text).toBe(`+Clean kitchen and ${taskMentionToken(B)}`);
    expect(withTaskPicksApplied(shown.text, shown.picks)).toBe(body);
    // Deleting the label leaves B's token as B's, never A's.
    expect(
      withTaskPicksApplied(`and ${taskMentionToken(B)}`, shown.picks),
    ).toBe(`and ${taskMentionToken(B)}`);
  });

  it("leaves a token no chip draws, or whose label can't come back, as written", () => {
    const token = taskMentionToken(A);
    for (const body of [
      `\`${token}\``,
      `[x](${token})`,
      `<${token}>`,
      `**${token}**`,
      `+Book venue ${token}`,
    ]) {
      expect(taskTokensAsLabels(body, label)).toEqual({
        text: body,
        picks: [],
      });
    }
  });

  it("still labels the tokens around one it leaves", () => {
    const body = `<${taskMentionToken(A)}> and ${taskMentionToken(B)}`;
    const shown = taskTokensAsLabels(body, label);
    expect(shown.text).toBe(`<${taskMentionToken(A)}> and +Book venue deposit`);
    expect(withTaskPicksApplied(shown.text, shown.picks)).toBe(body);
  });
});

describe("remindedTimesLabel", () => {
  it("hides at zero and counts after", () => {
    expect(remindedTimesLabel(0)).toBeNull();
    expect(remindedTimesLabel(null)).toBeNull();
    expect(remindedTimesLabel(1)).toBe("Reminded 1 time");
    expect(remindedTimesLabel(4)).toBe("Reminded 4 times");
  });
});
