import { describe, expect, it } from "vitest";
import { otherEmails, preferredEmail } from "./contact-email";

const all = (user: Parameters<typeof preferredEmail>[0]) => [
  preferredEmail(user),
  ...otherEmails(user),
];

describe("preferredEmail and otherEmails (#8944)", () => {
  it("prefers the one picked, else the sign-in email, and lists the rest", () => {
    const contact_emails = ["b@home.test", "c@work.test"];
    expect(all({ email: "a@school.test", contact_emails })).toEqual([
      "a@school.test",
      "b@home.test",
      "c@work.test",
    ]);
    expect(
      all({
        email: "a@school.test",
        contact_email: "c@work.test",
        contact_emails,
      }),
    ).toEqual(["c@work.test", "a@school.test", "b@home.test"]);
    expect(all({ email: "a@school.test" })).toEqual(["a@school.test"]);
  });

  it("never lists an address nobody can write to, or one twice", () => {
    const relay = "k7q2@privaterelay.appleid.com";
    expect(all({ email: relay, contact_emails: ["b@home.test"] })).toEqual([
      "b@home.test",
    ]);
    // With nothing else, who asks still learns it is hidden (`emailReach`).
    expect(all({ email: relay })).toEqual([relay]);
    expect(
      all({ email: "B@home.test", contact_emails: ["b@home.test"] }),
    ).toEqual(["B@home.test"]);
  });
});
