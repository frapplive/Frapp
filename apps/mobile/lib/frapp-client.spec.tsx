/** @vitest-environment jsdom */
import React from "react";
import { act, render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockState = vi.hoisted(() => ({
  chapterId: null as string | null,
  userId: null as string | null,
  supabase: null as unknown,
}));

vi.mock("./auth-session", () => ({
  useAuthSession: () => ({
    chapterId: mockState.chapterId,
    userId: mockState.userId,
  }),
}));

// Forces the store-build path: the suite-wide `expo-constants` mock in
// `vitest.setup.ts` runs as Expo Go. The header value itself is
// `client-version.spec.ts`'s.
vi.mock("./supabase", () => ({
  getSupabaseClient: () => mockState.supabase,
}));
vi.mock("./expo-go", () => ({ isExpoGo: () => false }));

// The kept roster and events have their own spec (`launch/kept-shell.spec.tsx`).
vi.mock("./launch/kept-shell-provider", () => ({
  KeptShellProvider: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("./auth-token", () => ({
  AUTH_TOKEN_STORAGE_KEY: "frapp.auth.token",
  readAuthToken: vi.fn(async () => null),
}));

vi.mock("./use-is-api-authenticated", () => ({
  useIsApiAuthenticated: () => false,
}));

const middleware = vi.hoisted(() => ({
  use: vi.fn(),
}));
vi.mock("@repo/api-sdk", () => ({
  createFrappClient: vi.fn(() => ({ __client: true, use: middleware.use })),
}));

vi.mock("@repo/hooks", async () => ({
  // The paint context and its composer are the real ones: what this provider
  // mounts in it is under test below.
  ...(await vi.importActual<typeof import("@repo/hooks/member-avatar-paint")>(
    "@repo/hooks/member-avatar-paint",
  )),
  memberAvatarPaintByHue: (
    await vi.importActual<typeof import("@repo/hooks/member-avatar-color")>(
      "@repo/hooks/member-avatar-color",
    )
  ).memberAvatarPaintByHue,
  FrappClientProvider: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
  EventHueProvider: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
  PermissionPreviewProvider: ({
    permissions,
    children,
  }: {
    permissions: readonly string[] | null;
    children: React.ReactNode;
  }) => (
    <div
      data-testid="permission-preview"
      data-permissions={permissions === null ? "none" : permissions.join(",")}
    >
      {children}
    </div>
  ),
  // The Ask conversation it holds is `use-ask.spec.tsx`'s; here it has to
  // be over the whole app, and to be told whose it is.
  AskConversationProvider: ({
    scope,
    children,
  }: {
    scope: string;
    children: React.ReactNode;
  }) => (
    <div data-testid="ask-conversation" data-scope={scope}>
      {children}
    </div>
  ),
  // `query-client.ts` registers mark-read's retry default by this key (#3747).
  markChannelReadMutationKey: ["channels", "read"],
  markNotificationReadOnOpenMutationKey: ["notifications", "read", "on-open"],
}));

import { createFrappClient } from "@repo/api-sdk";
import { accessHoldFor } from "@repo/hooks/access-hold";
import {
  memberHashHue,
  type MemberAvatarPaint,
} from "@repo/hooks/member-avatar-color";
import { useMemberAvatarPaint } from "@repo/hooks/member-avatar-paint";
import { memberAvatarTint } from "@repo/theme/member-avatar-tint";
import { readAuthToken } from "./auth-token";
import {
  stagedPhotosEra,
  stagedPhotosIn,
  stagePhotos,
} from "./chat/staged-photos";
import { rolePreviewStore } from "./role-preview-store";
import { FrappProvider } from "./frapp-client";
import { queryClient } from "./query-client";

/**
 * A cache entry that carries no chapter id in its key — the shape this fix
 * exists for. `["members", chapterId]` would re-key itself out of the leak;
 * these are the ones that cannot.
 */
const UNSCOPED_KEY = ["channels"];

function seedCache() {
  queryClient.setQueryData(UNSCOPED_KEY, ["outgoing-chapter-row"]);
}

function cachedRows() {
  return queryClient.getQueryData(UNSCOPED_KEY);
}

function renderAt(chapterId: string | null) {
  mockState.chapterId = chapterId;
  return render(
    <FrappProvider>
      <div />
    </FrappProvider>,
  );
}

beforeEach(() => {
  queryClient.clear();
  mockState.chapterId = null;
  mockState.userId = null;
  mockState.supabase = null;
});

describe("FrappProvider holds the one Ask conversation (#4713)", () => {
  const app = () => (
    <FrappProvider>
      <div data-testid="screens" />
    </FrappProvider>
  );

  it("puts it over every screen, so the Ask sheet and a channel read the same one", () => {
    // Without it each reader would hold a conversation of its own: a
    // question asked with `@Frapp` would be missing from the Ask sheet.
    mockState.chapterId = "chapter-a";
    mockState.userId = "user-1";
    const view = render(app());
    expect(view.getAllByTestId("ask-conversation")).toHaveLength(1);
    expect(
      view
        .getByTestId("ask-conversation")
        .contains(view.getByTestId("screens")),
    ).toBe(true);
  });

  it("says whose it is, so another account or another chapter starts over", () => {
    mockState.chapterId = "chapter-a";
    mockState.userId = "user-1";
    const view = render(app());
    const scope = () =>
      view.getByTestId("ask-conversation").getAttribute("data-scope");
    const first = scope();
    mockState.chapterId = "chapter-b";
    view.rerender(app());
    const otherChapter = scope();
    mockState.userId = "user-2";
    view.rerender(app());
    const otherAccount = scope();
    expect(new Set([first, otherChapter, otherAccount]).size).toBe(3);
    // And the same member in the same chapter keeps theirs.
    view.rerender(app());
    expect(scope()).toBe(otherAccount);
  });
});

describe("FrappProvider mounts the legacy avatar paint (#6515)", () => {
  it("tints a member's initials as the legacy theme does: the hue at 14% over the card", () => {
    // `@repo/hooks` picks the hue and reads no theme, so without this mount
    // every initials avatar on the phone would draw on no fill.
    let paint: MemberAvatarPaint | null = null;
    function Probe() {
      paint = useMemberAvatarPaint();
      return null;
    }
    render(
      <FrappProvider>
        <Probe />
      </FrappProvider>,
    );
    // A role color paints the avatar as it paints the name (#3860).
    expect(paint!("user-1", "#F2994A")).toEqual({
      fill: "#3D2E2A",
      text: "#F2994A",
    });
    // No role color: the member's stable hashed hue, painted the same way.
    const hashed = memberHashHue("user-1");
    expect(paint!("user-1", null)).toEqual(memberAvatarTint(hashed));
  });
});

describe("FrappProvider — API token (#3907)", () => {
  it("refreshes a lapsed token before the SDK sends it", async () => {
    // The mirror still holds the token the OS let lapse in the background.
    const exp = Math.floor(Date.now() / 1000) - 3600;
    const lapsed = `e30.${btoa(JSON.stringify({ exp }))}.sig`;
    vi.mocked(readAuthToken).mockResolvedValue(lapsed);
    const getSession = vi.fn(async () => ({
      data: { session: { access_token: "fresh" } },
      error: null,
    }));
    mockState.supabase = { auth: { getSession } };

    renderAt("chapter-a");

    const [config] = vi.mocked(createFrappClient).mock.calls.at(-1)!;
    await expect(config.getAuthToken?.()).resolves.toBe("fresh");
    expect(getSession).toHaveBeenCalledTimes(1);
  });
});

describe("FrappProvider — the access hold (#8691)", () => {
  it("holds the client's requests while the access check is out", () => {
    renderAt("chapter-a");
    const [config] = vi.mocked(createFrappClient).mock.calls.at(-1)!;
    expect(config.holdFor).toBe(accessHoldFor);
  });
});

describe("FrappProvider — chapter-switch cache drop", () => {
  it("drops the cache when the active chapter changes", () => {
    const { rerender } = renderAt("chapter-a");
    seedCache();
    expect(cachedRows()).toEqual(["outgoing-chapter-row"]);

    mockState.chapterId = "chapter-b";
    rerender(
      <FrappProvider>
        <div />
      </FrappProvider>,
    );

    // The whole point: an unscoped key must not survive into the new chapter's
    // context, where it would render the outgoing chapter's rows.
    expect(cachedRows()).toBeUndefined();
  });

  it("does not drop the cache on first paint", () => {
    // Nothing chapter-scoped can be cached under a chapter yet, and clearing
    // here would only cancel in-flight bootstrap queries.
    renderAt("chapter-a");
    seedCache();
    expect(cachedRows()).toEqual(["outgoing-chapter-row"]);
  });

  it("does not drop the cache when the chapter id is unchanged", () => {
    // A token refresh re-reads the claim about once an hour and resolves the
    // same chapter. Clearing on that would empty the cache hourly for no reason.
    const { rerender } = renderAt("chapter-a");
    seedCache();

    rerender(
      <FrappProvider>
        <div />
      </FrappProvider>,
    );

    expect(cachedRows()).toEqual(["outgoing-chapter-row"]);
  });

  it("does not drop the cache when the first chapter resolves from null", () => {
    // `chapterId` is null until the `active_chapter_id` claim read settles, so
    // null -> chapter is a first resolution, not a switch. Treating it as one
    // would clear the bootstrap queries of every cold start.
    const { rerender } = renderAt(null);
    seedCache();

    mockState.chapterId = "chapter-a";
    rerender(
      <FrappProvider>
        <div />
      </FrappProvider>,
    );

    expect(cachedRows()).toEqual(["outgoing-chapter-row"]);
  });

  it("drops the cache when the chapter falls away to null", () => {
    // An in-app account switch re-keys the claim store, so `chapterId` derives
    // to null on the same render as the new session. The outgoing chapter's rows
    // must not outlive it.
    const { rerender } = renderAt("chapter-a");
    seedCache();

    mockState.chapterId = null;
    rerender(
      <FrappProvider>
        <div />
      </FrappProvider>,
    );

    expect(cachedRows()).toBeUndefined();
  });
});

describe("FrappProvider — chat photos waiting to send (#8182)", () => {
  const upload = vi.fn(() => new Promise<never>(() => {}));
  const app = () => (
    <FrappProvider>
      <div />
    </FrappProvider>
  );
  const signedIn = () => {
    mockState.chapterId = "chapter-a";
    mockState.userId = "member-a";
    const view = render(app());
    stagePhotos(
      "member-a|chan-1",
      [{ previewUri: "p", width: 1, height: 1, upload }],
      stagedPhotosEra(),
    );
    return view;
  };

  it.each([
    ["signing out", { chapterId: null, userId: null }],
    [
      "another account in the same chapter",
      { chapterId: "chapter-a", userId: "member-b" },
    ],
    ["a chapter switch", { chapterId: "chapter-b", userId: "member-a" }],
  ])("drops them on %s", (_when, next) => {
    const { rerender } = signedIn();
    rerender(app());
    expect(stagedPhotosIn("member-a|chan-1")).toHaveLength(1);
    Object.assign(mockState, next);
    rerender(app());
    expect(stagedPhotosIn("member-a|chan-1")).toEqual([]);
  });
});

describe("FrappProvider — View as a role on the phone (#7552)", () => {
  const PREVIEW = {
    chapterId: "c1",
    roleId: "r-rec",
    roleName: "Recruitment Chair",
    permissions: ["members:view"],
    returnTo: "/settings-page?page=roles&view=role&item=r-rec",
  };
  type Refuser = {
    onRequest: (options: { request: Request }) => Response | undefined;
  };
  const refuser = () => middleware.use.mock.calls.at(-1)![0] as Refuser;
  const API = "http://localhost:3001";

  beforeEach(() => {
    rolePreviewStore.stop();
    middleware.use.mockClear();
  });

  it("refuses a write while a preview runs, with web's bookkeeping let through", async () => {
    renderAt("c1");
    const write = () => new Request(`${API}/v1/events`, { method: "POST" });
    expect(refuser().onRequest({ request: write() })).toBeUndefined();

    rolePreviewStore.start(PREVIEW);
    const refused = refuser().onRequest({ request: write() });
    expect(refused?.status).toBe(403);
    expect(await refused?.json()).toMatchObject({
      code: "client.role_preview",
    });
    expect(
      refuser().onRequest({
        request: new Request(`${API}/v1/channels/a/read`, { method: "POST" }),
      }),
    ).toBeUndefined();
    expect(
      refuser().onRequest({ request: new Request(`${API}/v1/events`) }),
    ).toBeUndefined();
  });

  it("hands screens the role's permissions while it runs", () => {
    const view = renderAt("c1");
    const provided = () =>
      view.getByTestId("permission-preview").getAttribute("data-permissions");
    expect(provided()).toBe("none");
    act(() => rolePreviewStore.start(PREVIEW));
    expect(provided()).toBe("members:view");
  });

  it("ends the preview when the chapter changes", () => {
    const view = renderAt("c1");
    act(() => rolePreviewStore.start(PREVIEW));
    mockState.chapterId = "c2";
    view.rerender(
      <FrappProvider>
        <div />
      </FrappProvider>,
    );
    expect(rolePreviewStore.get()).toBeNull();
  });
});
