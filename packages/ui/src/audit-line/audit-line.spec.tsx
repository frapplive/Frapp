import { describe, expect, it } from "vitest";
import { draw, drawnAlike, said } from "../../testing/parts";
import { auditLineLook } from "./audit-line.look";
import { AuditLine as PhoneLine } from "./audit-line.phone";
import { auditLineStates } from "./audit-line.states";
import { AuditLine as WebLine } from "./audit-line.web";

describe.each(Object.entries(auditLineStates))("%s", (_, state) => {
  it("looks and reads alike on both", () => {
    const web = draw(WebLine, state);
    const phone = draw(PhoneLine, state);
    const { onWeb, onPhone } = drawnAlike(auditLineLook, web, phone);
    expect(onWeb).toEqual(onPhone);
    expect(said(web)).toBe(said(phone).replace(/ {2}/g, ""));
  });
});

// It stands on a conversation's wash, where faint words measure under 4.5:1.
it("says nothing faintly", () => {
  expect(JSON.stringify(auditLineLook.parts)).not.toContain("textFaint");
});
