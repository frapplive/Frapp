import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { leaveOutNames } from "./leave-out-names";
import { openingWords } from "./office-words";

const zip = (files: Record<string, string>) =>
  zipSync(
    Object.fromEntries(
      Object.entries(files).map(([name, text]) => [name, strToU8(text)]),
    ),
  );

describe("openingWords", () => {
  it("reads the first slides in order, not the order they are stored in", () => {
    const deck = zip({
      "ppt/slides/slide10.xml": "<a:p><a:t>Ten</a:t></a:p>",
      "ppt/slides/slide2.xml": "<a:p><a:t>Agenda &amp; goals</a:t></a:p>",
      "ppt/slides/slide1.xml":
        "<a:p><a:r><a:t>Lecture 7</a:t></a:r><a:r><a:t>: Equilibrium</a:t></a:r></a:p>",
    });
    expect(openingWords(deck, "pptx", 200)).toBe(
      "Lecture 7: Equilibrium\nAgenda & goals",
    );
  });

  it("reads a Word file and a spreadsheet's sheets and cells", () => {
    const word = zip({
      "word/document.xml":
        "<w:p><w:t>CHEM 1010</w:t></w:p><w:p><w:t>Lab 3</w:t></w:p>",
      "word/styles.xml": "<w:t>never</w:t>",
    });
    expect(openingWords(word, "docx", 200)).toBe("CHEM 1010\nLab 3");
    const sheet = zip({
      "xl/workbook.xml": '<sheet name="Grades" sheetId="1"/>',
      "xl/sharedStrings.xml": "<si><t>Week</t></si><si><t>Topic</t></si>",
    });
    expect(openingWords(sheet, "xlsx", 200)).toBe("Week\nTopic\nGrades");
  });

  it("reads text as it is, and says nothing for what it can't read", () => {
    const text = new TextEncoder().encode("# Lecture 2\n\n\nValue");
    expect(openingWords(text, "MD", 200)).toBe("# Lecture 2\nValue");
    expect(openingWords(text, "md", 6)).toBe("# Lect");
    expect(openingWords(text, "pptx", 200)).toBe("");
    expect(openingWords(text, "doc", 200)).toBe("");
  });
});

describe("leaveOutNames", () => {
  const names = ["Jordan Ellis", "Cher"];

  it("takes a member's name out of a file name however it is joined", () => {
    expect(leaveOutNames("Exams/Jordan_Ellis_exam2.pdf", names)).toBe(
      "Exams/ _exam2.pdf",
    );
    expect(leaveOutNames("ellis-jordan quiz 1.pdf", names)).toBe("quiz 1.pdf");
  });

  it("takes out an email and a student number, and leaves a course alone", () => {
    expect(leaveOutNames("CHEM 1010 jordan@example.edu 660123456", names)).toBe(
      "CHEM 1010",
    );
    expect(
      leaveOutNames("Exams/Ellis_Jordan_661234567_Midterm.pdf", names),
    ).toBe("Exams/ _ _Midterm.pdf");
  });

  it("never looks for a name of one word", () => {
    expect(leaveOutNames("Cher amie, lesson 2", names)).toBe(
      "Cher amie, lesson 2",
    );
  });
});
