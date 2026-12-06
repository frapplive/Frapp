import { afterEach, describe, expect, it } from "vitest";

import { accountMarks, markOf, plainMark, setAccountMarks } from "./marks.js";

/** The letters in an account's mark (#6880). Every name here is made up. */

afterEach(() => setAccountMarks([]));

describe("an account's mark by itself", () => {
  it("is the initials of its name's first two words", () => {
    expect(plainMark("Burner Account")).toBe("BA");
    expect(plainMark("Frapp Devs Admin")).toBe("FD");
    expect(plainMark("account a")).toBe("AA");
  });

  it("is the first two letters of a one-word name", () => {
    expect(plainMark("Laptop")).toBe("LA");
    expect(plainMark("x")).toBe("X");
  });

  it("looks past spaces and what is not a letter or a digit", () => {
    expect(plainMark("  burner   account ")).toBe("BA");
    expect(plainMark("(Burner) -account-")).toBe("BA");
    expect(plainMark("Burner - Account")).toBe("BA");
    expect(plainMark("Account 2")).toBe("A2");
    expect(plainMark("Élan Ökonomie")).toBe("ÉÖ");
    expect(plainMark("")).toBe("?");
    expect(plainMark(" -- ")).toBe("?");
  });
});

describe("the marks of the connected accounts", () => {
  const marks = (...names: string[]) => Object.fromEntries(accountMarks(names));

  it("tells apart two names that end in a word with the same initial", () => {
    expect(marks("Burner Account", "Frapp Devs Admin")).toEqual({ "Burner Account": "BA", "Frapp Devs Admin": "FD" });
  });

  it("gives the later of two alike its first letter and the next letter of its name that is free", () => {
    expect(marks("Burner Account", "Beta Access")).toEqual({ "Burner Account": "BA", "Beta Access": "BE" });
    // BE and BT are taken by then, and BA was from the start.
    expect(marks("Burner Account", "Beta Access", "Bat Account", "Bet Area")["Bet Area"]).toBe("BR");
    expect(marks("Burner Account", "Beta Access", "Bat Account")["Bat Account"]).toBe("BT");
  });

  it("never changes a mark already handed out when another account connects", () => {
    const before = marks("Beta Access", "Burner Account");
    const after = marks("Beta Access", "Burner Account", "Big Apple", "Blue Anchor");
    expect(after["Beta Access"]).toBe(before["Beta Access"]);
    expect(after["Burner Account"]).toBe(before["Burner Account"]);
    expect(new Set(Object.values(after)).size).toBe(4);
  });

  it("goes by the order the accounts connected in, oldest first", () => {
    expect(marks("Beta Access", "Burner Account")).toEqual({ "Beta Access": "BA", "Burner Account": "BU" });
  });

  it("gives one name one mark however many times it is connected", () => {
    expect(marks("Account A", "Account A", "Account B")).toEqual({ "Account A": "AA", "Account B": "AB" });
  });

  it("falls back to a digit, then to the plain mark, when a name has no free letter left", () => {
    expect(marks("A A", "AA")).toEqual({ "A A": "AA", AA: "A2" });
    const many = ["A A", ...Array.from({ length: 9 }, (_, index) => `${"A".repeat(index + 2)}`)];
    expect([...accountMarks(many).values()]).toEqual(["AA", "A2", "A3", "A4", "A5", "A6", "A7", "A8", "A9", "AA"]);
  });
});

describe("the mark a page draws", () => {
  it("is the connected account's, and the plain one for a name no longer connected", () => {
    setAccountMarks(["Burner Account", "Beta Access"]);
    expect(markOf("Beta Access")).toBe("BE");
    expect(markOf("Burner Account")).toBe("BA");
    // A name on an old note or call.
    expect(markOf("Blue Anchor")).toBe("BA");
    setAccountMarks([]);
    expect(markOf("Beta Access")).toBe("BA");
  });
});
