import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("react-native", async () => {
  const actual =
    await vi.importActual<Record<string, unknown>>("react-native-web");
  return { ...actual };
});
vi.mock("./open-link", () => ({ openBodyLink: vi.fn() }));
// The provider mounts the app's dialog host, whose icons need the native stub.
vi.mock("../ui/ask-host", () => ({ AskHost: () => null }));

import { recordMentionToken } from "@repo/validation";
import { parseMessageBody } from "./message-body";

const ID = "11111111-2222-4333-8444-555555555555";
const STAGING = "https://app.staging.frapp.live";
const noChips = () => false;

afterEach(() => {
  delete process.env.EXPO_PUBLIC_APP_URL;
});

/** A record's address on the build's own dashboard draws as its pill (#7609). */
describe("parseMessageBody on the build's own origin", () => {
  it("reads a staging document address as the document's pill on a staging build", () => {
    process.env.EXPO_PUBLIC_APP_URL = STAGING;
    const parsed = parseMessageBody(
      `see ${STAGING}/documents?document=${ID}`,
      noChips,
    );
    expect(parsed.links.map((link) => link.href)).toEqual([
      recordMentionToken("document", ID),
    ]);
  });

  it("leaves it a plain link on a build of another origin", () => {
    const href = `${STAGING}/documents?document=${ID}`;
    const parsed = parseMessageBody(`see ${href}`, noChips);
    expect(parsed.links.map((link) => link.href)).toEqual([href]);
  });
});
