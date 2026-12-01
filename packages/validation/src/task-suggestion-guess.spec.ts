import { describe, expect, it } from "vitest";
import {
  suggestDateOwner,
  suggestionContext,
  suggestTaskOwner,
} from "./task-suggestion-guess";

const members = [
  { user_id: "u-jake", display_name: "Jake Ross" },
  { user_id: "u-jake2", display_name: "Jake Moore" },
  { user_id: "u-sam", display_name: "sam lee" },
  { user_id: "u-mark", display_name: "Mark Diaz" },
  { user_id: "u-grant", display_name: "Grant Hall" },
];

describe("suggestTaskOwner", () => {
  it("names the one member a line names by first name, whatever case the roster uses", () => {
    expect(suggestTaskOwner("Sam to book the bus", members)).toBe("u-sam");
    expect(suggestTaskOwner("Sam: book the bus", members)).toBe("u-sam");
    expect(suggestTaskOwner("Book the bus (Sam)", members)).toBe("u-sam");
    expect(suggestTaskOwner("Book the bus (Sam Lee).", members)).toBe("u-sam");
  });

  it("leaves a first name two members share to the officer, unless the full name settles it", () => {
    expect(suggestTaskOwner("Jake to call the caterer", members)).toBeNull();
    expect(suggestTaskOwner("Jake Moore to call the caterer", members)).toBe(
      "u-jake2",
    );
  });

  it("names nobody when the line names two members, or only a lowercase word", () => {
    expect(suggestTaskOwner("Sam and Mark to sweep", members)).toBeNull();
    expect(
      suggestTaskOwner("mark the date on the calendar", members),
    ).toBeNull();
    expect(suggestTaskOwner("Order shirts", members)).toBeNull();
  });

  it("reads a verb that opens the line as a verb, not a name", () => {
    expect(
      suggestTaskOwner("Mark the formal on the calendar", members),
    ).toBeNull();
    expect(suggestTaskOwner("Grant access to the drive", members)).toBeNull();
    expect(suggestTaskOwner("Mark will reserve the hall", members)).toBe(
      "u-mark",
    );
    expect(
      suggestTaskOwner("Reserve the hall. Mark to confirm.", members),
    ).toBe("u-mark");
  });

  // Paul, 2026-12-01, on a Cabinet Meeting's minutes: the card gave "Send
  // both items to Mark Holloway" (the house corporation's treasurer, not a
  // member) to the chapter's one Mark.
  describe("never guesses someone the item is sent to or about", () => {
    const chapter = [
      { user_id: "u-mark", display_name: "Mark Reyes" },
      { user_id: "u-dylan", display_name: "Dylan Brooks" },
      { user_id: "u-owen", display_name: "Owen Price" },
      { user_id: "u-nate", display_name: "Nate Fuller" },
      { user_id: "u-ryan", display_name: "Ryan Ellis" },
      { user_id: "u-luke", display_name: "Luke Warren" },
      { user_id: "u-adam", display_name: "Adam Stone" },
      { user_id: "u-frapp", display_name: "Claude" },
    ];

    it.each([
      "Send both items to Mark Holloway, including the cash payment that has no invoice.",
      "Ask Dylan Brooks about the corresponding secretary transition and the position's fraternity email.",
      "Follow up with Dylan Brooks on the composite deposit form email.",
      "Tell Owen Price to learn housing from Nate Fuller and help organize work parties.",
      "Inform Adam Stone that the chapter needs to raise $1,000 in the spring.",
      "Ask Ryan Ellis whether he will take community service.",
      "Email Student Finance about the billing of Henry Lane and Nate Fuller.",
      "Resend Luke the information he needs to get on Frapp.",
      "Ask Claude to draft the newsletter.",
      "Send the invoice (Mark Holloway).",
      "Collect dues from Ryan Ellis. Ryan has not paid since October.",
      "Follow up: Ryan Ellis is behind on community service.",
      "Ryan Ellis's parents need a thank-you card.",
      "Collect dues from Ryan Ellis. Ryan Ellis owes $50.",
    ])("%s", (line) => {
      expect(suggestTaskOwner(line, chapter)).toBeNull();
    });

    it("reads a first name followed by another surname as someone else", () => {
      expect(
        suggestTaskOwner("Mark Holloway to send the invoice.", chapter),
      ).toBeNull();
      expect(suggestTaskOwner("Mark Reyes to send the invoice.", chapter)).toBe(
        "u-mark",
      );
    });

    it("names a doer who is doing it, labelled, or after a closing dash", () => {
      expect(suggestTaskOwner("Ryan is booking the bus.", chapter)).toBe(
        "u-ryan",
      );
      expect(suggestTaskOwner("Ryan has to book the bus.", chapter)).toBe(
        "u-ryan",
      );
      expect(suggestTaskOwner("Order shirts. Owner: Ryan", chapter)).toBe(
        "u-ryan",
      );
      expect(suggestTaskOwner("Book the bus - Ryan", chapter)).toBe("u-ryan");
      expect(
        suggestTaskOwner("Book the bus - Mark Holloway", chapter),
      ).toBeNull();
    });

    it("still names the doer the item opens with", () => {
      expect(
        suggestTaskOwner(
          "Luke will send both reimbursement items to Mark Holloway.",
          chapter,
        ),
      ).toBe("u-luke");
      expect(
        suggestTaskOwner("Nate to show Owen Price how housing works.", chapter),
      ).toBe("u-nate");
    });

    it("names nobody when two doers are named", () => {
      expect(
        suggestTaskOwner("Luke and Nate to email Student Finance.", chapter),
      ).toBeNull();
      expect(
        suggestTaskOwner(
          "Mark Reyes and Luke to email Student Finance.",
          chapter,
        ),
      ).toBeNull();
      expect(
        suggestTaskOwner(
          "Mark Reyes & Luke to email Student Finance.",
          chapter,
        ),
      ).toBeNull();
      expect(
        suggestTaskOwner("Mark Reyes or Ryan Ellis to book the bus.", chapter),
      ).toBeNull();
      expect(
        suggestTaskOwner(
          "Luke to email Student Finance. Nate to reply.",
          chapter,
        ),
      ).toBeNull();
    });
  });
});

describe("suggestDateOwner", () => {
  const roster = [
    { user_id: "u-jake", display_name: "Jake Smith" },
    { user_id: "u-sam", display_name: "Sam Lee" },
    { user_id: "u-mark", display_name: "Mark Reyes" },
  ];

  it("names the one member a date's words name, wherever the name stands", () => {
    expect(suggestDateOwner("Presentation by Jake", roster)).toBe("u-jake");
    expect(suggestDateOwner("Dues to Sam", roster)).toBe("u-sam");
    expect(suggestDateOwner("Rush event with Jake Smith", roster)).toBe(
      "u-jake",
    );
  });

  it("names nobody for two members, another surname, or an opening verb", () => {
    expect(suggestDateOwner("Rush event with Jake and Sam", roster)).toBeNull();
    expect(suggestDateOwner("Invoice from Mark Holloway", roster)).toBeNull();
    expect(
      suggestDateOwner("Mark the formal on the calendar", roster),
    ).toBeNull();
  });
});

describe("suggestionContext", () => {
  it("shows the description, less the cut line the card already quotes", () => {
    expect(suggestionContext("Mark Holloway is the treasurer.", null)).toBe(
      "Mark Holloway is the treasurer.",
    );
    expect(
      suggestionContext(
        "Send the long line\n\nMark Holloway is the treasurer.",
        "Send the long line",
      ),
    ).toBe("Mark Holloway is the treasurer.");
    expect(
      suggestionContext("Send the long line", "Send the long line"),
    ).toBeNull();
    expect(suggestionContext(null, "Book the bus")).toBeNull();
  });
});
