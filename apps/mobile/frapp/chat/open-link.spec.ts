import * as WebBrowser from "expo-web-browser";
import { router } from "expo-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const route = vi.hoisted(() => ({ pathname: undefined as string | undefined }));
vi.mock("@/lib/current-pathname", () => ({
  currentPathname: () => route.pathname,
  currentReplaceablePathname: () => route.pathname,
}));

import {
  CHAT_LINK_CHANNEL_PARAM,
  CHAT_LINK_MESSAGE_PARAM,
  recordMentionToken,
} from "@repo/validation";
import { SHELL_PATHS, threadPath } from "../shell/places";
import { chatFilePath } from "../shell/places";
import { frappLinkPath, openBodyLink, openLinkedPath } from "./open-link";

const CHANNEL = `${SHELL_PATHS.channel}?${CHAT_LINK_CHANNEL_PARAM}=c1`;
const AT_MESSAGE = `${CHANNEL}&${CHAT_LINK_MESSAGE_PARAM}=m1`;

beforeEach(() => {
  route.pathname = undefined;
  vi.mocked(router.push).mockClear();
  vi.mocked(router.replace).mockClear();
  vi.mocked(WebBrowser.openBrowserAsync).mockClear();
});

/**
 * A link tapped in a message's words, in the new look (#6851): a chat link
 * opens the channel's own new screen, and every other link the browser.
 */
describe("a link in a message, on the phone's new chat", () => {
  it("reads a chat link as the channel's new screen, on its message", () => {
    expect(
      frappLinkPath("https://app.frapp.live/chat?channel=c1&message=m1"),
    ).toBe(AT_MESSAGE);
    expect(frappLinkPath("https://app.frapp.live/chat?channel=c1")).toBe(
      CHANNEL,
    );
  });

  it("opens a screen once for a double tap, and again for a later one", () => {
    vi.useFakeTimers();
    try {
      const file = chatFilePath({
        channelId: "c1",
        messageId: "m1",
        fileId: "f1",
      });
      openLinkedPath(file);
      openLinkedPath(file);
      expect(router.push).toHaveBeenCalledTimes(1);
      openLinkedPath(threadPath("c1", "m9"));
      expect(router.push).toHaveBeenCalledTimes(2);
      openLinkedPath(file);
      vi.advanceTimersByTime(1000);
      openLinkedPath(file);
      expect(router.push).toHaveBeenCalledTimes(4);
    } finally {
      vi.useRealTimers();
    }
  });

  it("opens a thread's link on the thread's own screen, pushed over the conversation (#6979)", () => {
    const href = "https://app.frapp.live/chat?channel=c1&thread=m1&message=r9";
    expect(frappLinkPath(href)).toBe(threadPath("c1", "m1"));
    route.pathname = SHELL_PATHS.channel;
    openBodyLink(href);
    expect(router.push).toHaveBeenCalledWith(threadPath("c1", "m1"));
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("reads a direct conversation's link as the same new screen (#6981)", () => {
    expect(frappLinkPath("https://app.frapp.live/messages?channel=c1")).toBe(
      CHANNEL,
    );
    expect(
      frappLinkPath("https://app.frapp.live/messages?channel=c1&message=m1"),
    ).toBe(AT_MESSAGE);
    route.pathname = "/messages";
    openBodyLink("https://app.frapp.live/messages?channel=c1");
    expect(router.push).toHaveBeenCalledWith(CHANNEL);
    expect(WebBrowser.openBrowserAsync).not.toHaveBeenCalled();
  });

  it("leaves the Messages page itself to the browser: it names no conversation", () => {
    const href = "https://app.frapp.live/messages";
    expect(frappLinkPath(href)).toBeNull();
  });

  it("is no chat link for another site, or a link with no channel", () => {
    for (const href of [
      "https://app.frapp.live/chat?message=m1",
      "https://example.com/chat?channel=c1",
      "not a link",
    ]) {
      expect(frappLinkPath(href)).toBeNull();
    }
  });

  it("pushes the channel over whatever is in front", () => {
    route.pathname = "/directory";
    openBodyLink("https://app.frapp.live/chat?channel=c1&message=m1");
    expect(router.push).toHaveBeenCalledWith(AT_MESSAGE);
    expect(router.replace).not.toHaveBeenCalled();
    expect(WebBrowser.openBrowserAsync).not.toHaveBeenCalled();
  });

  it("replaces the conversation in front, so a second isn't stacked on it", () => {
    route.pathname = SHELL_PATHS.channel;
    openBodyLink("https://app.frapp.live/chat?channel=c1&message=m1");
    expect(router.replace).toHaveBeenCalledWith(AT_MESSAGE);
    expect(router.push).not.toHaveBeenCalled();
  });

  // Events are the first dashboard page the new look has a screen for.
  it("pushes an event's screen for a link to it or a mention of it (#7005)", () => {
    openBodyLink("https://app.frapp.live/events?event=e1");
    expect(router.push).toHaveBeenLastCalledWith("/event?id=e1");
    openBodyLink("https://app.frapp.live/events?event=e1&excuse=1");
    expect(router.push).toHaveBeenLastCalledWith("/event?id=e1&excuse=1");
    // The chat card's Open event and a record pill: a mention of the event.
    openBodyLink(recordMentionToken("event", "e2"));
    expect(router.push).toHaveBeenLastCalledWith("/event?id=e2");
    expect(WebBrowser.openBrowserAsync).not.toHaveBeenCalled();
  });

  it("pushes a task's screen for a link to it or a mention of it (#7007)", () => {
    for (const href of [
      "https://app.frapp.live/activity?task=t1",
      "https://app.frapp.live/activity?review=t1",
      "https://app.frapp.live/activity?extension=t1",
      "https://app.frapp.live/events?task=t1",
      recordMentionToken("task", "t1"),
    ]) {
      openBodyLink(href);
      expect(router.push).toHaveBeenLastCalledWith("/task?id=t1");
    }
    expect(WebBrowser.openBrowserAsync).not.toHaveBeenCalled();
  });

  // The new screen has no editor, day or hours yet, so those stay on the
  // dashboard page, as web keeps them on today's.
  it("opens an event's editor, day or hours link in the browser", () => {
    for (const href of [
      "https://app.frapp.live/events?event=e1&edit=1",
      "https://app.frapp.live/events?event=e1&hours=1",
    ]) {
      openBodyLink(href);
      expect(WebBrowser.openBrowserAsync).toHaveBeenLastCalledWith(href);
    }
    expect(router.push).not.toHaveBeenCalled();
  });

  it("opens every other link in the in-app browser, a page with no screen included", () => {
    for (const href of [
      "https://example.com/a",
      "https://app.frapp.live/meetings/m1",
      "https://app.frapp.live/events?event=e1&edit=1",
    ]) {
      openBodyLink(href);
      expect(WebBrowser.openBrowserAsync).toHaveBeenLastCalledWith(href);
    }
    expect(router.push).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("opens nothing for an address that isn't safe to hand to the OS", () => {
    openBodyLink("javascript:alert(1)");
    expect(WebBrowser.openBrowserAsync).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
  });
});

/**
 * A Frapp link with a screen in the app stays in the app (#7609): pushed over
 * the chat, so Back returns to the conversation, never a signed-out browser.
 */
describe("a record's link, on the phone's new chat (#7609)", () => {
  const ID = "11111111-2222-4333-8444-555555555555";
  const STAGING = "https://app.staging.frapp.live";

  afterEach(() => {
    delete process.env.EXPO_PUBLIC_APP_URL;
  });

  it.each([
    [`/documents?document=${ID}`, `/resource-file?id=${ID}`],
    [`/documents?folder=${ID}`, `/resources?folder=${ID}`],
    [`/events?minutes=${ID}`, `/minutes?id=${ID}`],
    [`/members?member=${ID}`, `/member?member=${ID}`],
    [`/rush?prospect=${ID}`, `/prospect?prospect=${ID}`],
    [`/photos?album=${ID}`, `/photo-album?id=${ID}`],
    [`/events?event=${ID}`, `/event?id=${ID}`],
    [`/activity?task=${ID}`, `/task?id=${ID}`],
  ])("pushes %s's screen over the chat", (address, path) => {
    process.env.EXPO_PUBLIC_APP_URL = STAGING;
    route.pathname = SHELL_PATHS.channel;
    openBodyLink(`${STAGING}${address}`);
    expect(router.push).toHaveBeenCalledWith(path);
    expect(router.replace).not.toHaveBeenCalled();
    expect(WebBrowser.openBrowserAsync).not.toHaveBeenCalled();
  });

  it("goes down to your Profile tab on the tab a link names, never pushing it (3D7)", () => {
    process.env.EXPO_PUBLIC_APP_URL = STAGING;
    route.pathname = SHELL_PATHS.channel;
    vi.mocked(router.dismissTo).mockClear();
    openBodyLink(`${STAGING}/profile?open=points`);
    expect(router.dismissTo).toHaveBeenCalledWith("/profile?open=points");
    expect(router.push).not.toHaveBeenCalled();
  });

  it("opens a document's mention on its file screen, on production's origin or the build's own", () => {
    process.env.EXPO_PUBLIC_APP_URL = STAGING;
    expect(frappLinkPath(recordMentionToken("document", ID))).toBe(
      `/resource-file?id=${ID}`,
    );
    expect(frappLinkPath(`${STAGING}/documents?document=${ID}`)).toBe(
      `/resource-file?id=${ID}`,
    );
  });

  it("leaves another build's dashboard link to the browser", () => {
    process.env.EXPO_PUBLIC_APP_URL = STAGING;
    const href = `https://app.frapp.live/members?member=${ID}`;
    openBodyLink(href);
    expect(router.push).not.toHaveBeenCalled();
    expect(WebBrowser.openBrowserAsync).toHaveBeenLastCalledWith(href);
  });
});

it("keeps a copied link in the app when something added a parameter the page doesn't own", () => {
  expect(
    frappLinkPath(
      "https://app.frapp.live/chat?channel=c1&message=m1&utm_source=slack",
    ),
  ).toBe(AT_MESSAGE);
});
