import { describe, expect, it } from "vitest";
import { errorCopy } from "./error-copy";
import {
  activePreview,
  isPreviewBlockedWrite,
  ROLE_PREVIEW_REFUSAL_CODE,
  type RolePreview,
  refuseWritesWhilePreviewing,
} from "./role-preview";

const API = "https://api.frapp.live";

describe("writes during View as a role (#4072)", () => {
  it("lets reads through", () => {
    expect(isPreviewBlockedWrite("GET", `${API}/v1/events`)).toBe(false);
    // A read with a body: what an event card or a mention in chat names.
    expect(isPreviewBlockedWrite("POST", `${API}/v1/frapp-links/resolve`)).toBe(
      false,
    );
  });

  it("refuses what the officer does", () => {
    expect(isPreviewBlockedWrite("POST", `${API}/v1/events`)).toBe(true);
    expect(
      isPreviewBlockedWrite("POST", `${API}/v1/channels/abc/messages`),
    ).toBe(true);
    expect(isPreviewBlockedWrite("PATCH", `${API}/v1/roles/r1`)).toBe(true);
    expect(isPreviewBlockedWrite("DELETE", `${API}/v1/tasks/t1`)).toBe(true);
  });

  it("lets the app's own read markers through", () => {
    for (const path of [
      "/v1/channels/abc/read",
      "/v1/activity/reads",
      "/v1/activity/unread-since",
      "/v1/notifications/read",
      "/v1/notifications/n1/read",
      "/v1/push-tokens",
      "/v1/users/me/whats-new",
      "/v1/channels/abc/threads/m1/read",
      "/v1/activity/card/seen",
      "/v1/nudges/n1/seen",
      "/v1/analytics/events",
      "/v1/rows",
    ]) {
      expect(isPreviewBlockedWrite("POST", `${API}${path}`)).toBe(false);
    }
    // The officer's own running work and the preview switch, on the verbs they use.
    expect(
      isPreviewBlockedWrite("PUT", `${API}/v1/meetings/m1/live-recording`),
    ).toBe(false);
    expect(
      isPreviewBlockedWrite("DELETE", `${API}/v1/meetings/m1/live-recording`),
    ).toBe(false);
    expect(isPreviewBlockedWrite("PUT", `${API}/v1/users/me/new-frapp`)).toBe(
      false,
    );
    // Starting or stopping a study session is the officer's own act: still refused.
    expect(
      isPreviewBlockedWrite("POST", `${API}/v1/study-sessions/start`),
    ).toBe(true);
  });

  it("words the refusal for the officer", () => {
    expect(
      errorCopy({ statusCode: 403, code: ROLE_PREVIEW_REFUSAL_CODE }),
    ).toBe("You're viewing as a role. Exit the preview to make changes.");
  });

  it("belongs to the chapter it started in", () => {
    const preview: RolePreview = {
      chapterId: "c1",
      roleId: "r",
      roleName: "Brothers",
      permissions: [],
      returnTo: "/settings",
    };
    expect(activePreview(preview, "c1")).toBe(preview);
    expect(activePreview(preview, "c2")).toBeNull();
  });

  it("answers a refused write in the client, and lets the rest go on", async () => {
    let running = true;
    const middleware = refuseWritesWhilePreviewing(() => running);
    const write = new Request(`${API}/v1/events`, { method: "POST" });
    const refused = middleware.onRequest({ request: write });
    expect(refused?.status).toBe(403);
    expect(await refused?.json()).toMatchObject({
      code: ROLE_PREVIEW_REFUSAL_CODE,
    });
    expect(
      middleware.onRequest({
        request: new Request(`${API}/v1/channels/a/read`, { method: "POST" }),
      }),
    ).toBeUndefined();
    expect(
      middleware.onRequest({ request: new Request(`${API}/v1/events`) }),
    ).toBeUndefined();
    running = false;
    expect(middleware.onRequest({ request: write })).toBeUndefined();
  });
});
