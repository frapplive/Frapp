import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { checkMoves, moveKey, recordMoves } from "../request-budgets.mjs";

const move = (over = {}) => ({
  app: "web",
  from: "chat",
  to: "events",
  visit: "first",
  pageRequests: 0,
  apiReads: 2,
  ...over,
});

describe("request budgets (#7604)", () => {
  const file = { moves: { [moveKey(move())]: { pageRequests: 0, apiReads: 2 } } };

  it("passes a move at its recorded counts", () => {
    assert.deepEqual(checkMoves(file, [move()]), { problems: [], lower: [] });
  });

  it("fails a move that asks more than the file holds", () => {
    const [problem] = checkMoves(file, [move({ apiReads: 3 })]).problems;
    assert.match(problem, /apiReads went up from 2 to 3/);
  });

  it("passes a move that asks less, and names it so a recording run lowers the file", () => {
    const { problems, lower } = checkMoves(file, [move({ apiReads: 1 })]);
    assert.deepEqual(problems, []);
    assert.match(lower[0], /apiReads was 1, the file holds 2/);
  });

  it("fails a move the file doesn't hold", () => {
    const [problem] = checkMoves(file, [move({ to: "members" })]).problems;
    assert.match(problem, /not in the budget file/);
  });

  it("fails an entry over budget with no issue named", () => {
    const over = { moves: { [moveKey(move())]: { pageRequests: 1, apiReads: 2 } } };
    assert.match(checkMoves(over, [move({ pageRequests: 1 })]).problems[0], /no issue named/);
    over.moves[moveKey(move())].issue = 7607;
    assert.deepEqual(checkMoves(over, [move({ pageRequests: 1 })]).problems, []);
  });

  it("records counts, keeps an issue, and names one for a new move over budget", () => {
    const recorded = recordMoves(
      { moves: { [moveKey(move())]: { pageRequests: 1, apiReads: 9, issue: 7606 } } },
      [
        move({ apiReads: 5 }),
        move({ to: "members", apiReads: 6 }),
        move({ to: "chat", pageRequests: 1, apiReads: 6 }),
      ],
    );
    assert.deepEqual(recorded.moves[moveKey(move())], { pageRequests: 0, apiReads: 5, issue: 7606 });
    assert.equal(recorded.moves[moveKey(move({ to: "members" }))].issue, 7606);
    assert.equal(recorded.moves[moveKey(move({ to: "chat" }))].issue, 7607);
  });

  it("the committed file passes its own rules", () => {
    const committed = JSON.parse(
      readFileSync(join(import.meta.dirname, "..", "..", "request-budgets.json"), "utf8"),
    );
    const measured = Object.entries(committed.moves).map(([key, held]) => {
      const [, app, from, to, visit] = key.match(/^(\S+) (\S+) -> (\S+) \((\w+)\)$/);
      return { app, from, to, visit, ...held };
    });
    assert.deepEqual(checkMoves(committed, measured), { problems: [], lower: [] });
  });
});
