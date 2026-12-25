import { afterEach, describe, expect, it, vi } from "vitest";
import type { components } from "@repo/api-sdk/types";
import { START_WORDS } from "@repo/validation";
import {
  fetchInvitePreview,
  isLinkPreviewer,
  joinPreviewMetadata,
  originFromHeaders,
} from "./invite-preview";

type InviteDetails = components["schemas"]["InviteDetailsResponseDto"];

const LIVE: InviteDetails = {
  chapter_name: "Kappa Tau Gamma",
  university: "Cyprus-Rhodes University",
  mark_text: null,
  accent_color: "#8B8CF6",
  invited_by: "Rebecca Logan",
  role: null,
  extra_roles: [],
  expires_at: "2027-01-01T00:00:00.000Z",
  sharer: {
    first_name: "Casey",
    last_initial: "C",
    role_title: "President",
    avatar_url: "https://example.test/casey.jpg",
  },
  house: {
    classes: [],
    members: [
      {
        id: "m-1",
        initials: "EB",
        avatar_url: "https://example.test/eb.jpg",
        pledge_class_id: null,
        joined_at: "2026-11-01T00:00:00.000Z",
      },
    ],
    invited_pending: 2,
  },
  state: "live",
  chapter_id: "00000000-0000-4000-8000-000000000001",
  member_count: 41,
  sent_at: "2026-12-01T00:00:00.000Z",
};

function answering(body: unknown, status = 200) {
  return vi.fn(
    async () =>
      new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
      }),
  ) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("fetchInvitePreview", () => {
  it("reads a live link's chapter, sharer and colour, and nothing else", async () => {
    const fetchImpl = answering(LIVE);
    const preview = await fetchInvitePreview("tok-1", { fetchImpl });
    expect(preview).toEqual({
      chapterName: "Kappa Tau Gamma",
      letters: null,
      sharer: "Casey",
      accent: "#8b8cf6",
      members: 41,
      live: true,
    });
    const [url, init] = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock
      .calls[0]!;
    expect(String(url)).toMatch(/\/v1\/invites\/details$/);
    expect(init).toMatchObject({
      method: "POST",
      body: JSON.stringify({ token: "tok-1" }),
    });
    // Never the officer's full name or anyone's photo.
    expect(JSON.stringify(preview)).not.toContain("Logan");
    expect(JSON.stringify(preview)).not.toContain(".jpg");
  });

  it("marks an expired link as not live", async () => {
    const preview = await fetchInvitePreview("tok-2", {
      fetchImpl: answering({ ...LIVE, state: "expired", house: null }),
    });
    expect(preview?.live).toBe(false);
  });

  it("keeps the letters the chapter goes by", async () => {
    const preview = await fetchInvitePreview("t", {
      fetchImpl: answering({ ...LIVE, mark_text: " ΚΤΓ " }),
    });
    expect(preview?.letters).toBe("ΚΤΓ");
  });

  it("drops a colour that isn't one", async () => {
    const preview = await fetchInvitePreview("t", {
      fetchImpl: answering({ ...LIVE, accent_color: "url(javascript:1)" }),
    });
    expect(preview?.accent).toBeNull();
  });

  it("is null for an unknown token", async () => {
    expect(
      await fetchInvitePreview("nope", {
        fetchImpl: answering({ message: "Not Found" }, 404),
      }),
    ).toBeNull();
  });

  it("is null when the API is down", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    expect(await fetchInvitePreview("tok", { fetchImpl })).toBeNull();
  });

  it("is null when the API doesn't answer in time", async () => {
    const fetchImpl = vi.fn(
      (_url: unknown, init?: RequestInit) =>
        new Promise<Response>((_, reject) => {
          init?.signal?.addEventListener("abort", () =>
            reject(init.signal!.reason),
          );
        }),
    ) as unknown as typeof fetch;
    expect(
      await fetchInvitePreview("tok", { fetchImpl, timeoutMs: 10 }),
    ).toBeNull();
  });
});

describe("joinPreviewMetadata", () => {
  const origin = async () => "https://app.frapp.test";

  it("gives an invite link its title, line and picture", async () => {
    vi.stubGlobal("fetch", answering(LIVE));
    const metadata = await joinPreviewMetadata(
      Promise.resolve({ token: "tok 1" }),
      origin,
      { title: "Join your chapter" },
    );
    expect(metadata.title).toBe("Join your chapter");
    expect(metadata.openGraph).toMatchObject({
      title: START_WORDS.invited("Casey", "Kappa Tau Gamma"),
      description: START_WORDS.inside(41),
      images: [
        {
          url: "https://app.frapp.test/join-card?token=tok%201",
          width: 1200,
          height: 630,
        },
      ],
    });
    expect(metadata.twitter).toMatchObject({
      card: "summary_large_image",
      title: START_WORDS.invited("Casey", "Kappa Tau Gamma"),
    });
  });

  it("gives a dead or unreadable link the plain title, with no chapter in it", async () => {
    for (const dead of [
      answering({}, 500),
      answering({ ...LIVE, state: "expired" }),
    ]) {
      vi.stubGlobal("fetch", dead);
      const metadata = await joinPreviewMetadata(
        Promise.resolve({ token: "tok" }),
        origin,
      );
      expect(metadata.openGraph).toMatchObject({
        title: START_WORDS.invitedToFrapp,
        description: START_WORDS.site,
      });
    }
  });

  it("leaves a visit with no invite as it was, without asking the API", async () => {
    const fetchImpl = answering(LIVE);
    vi.stubGlobal("fetch", fetchImpl);
    const base = { title: "Join your chapter" };
    expect(
      await joinPreviewMetadata(Promise.resolve({}), origin, base),
    ).toEqual(base);
    expect(await joinPreviewMetadata(Promise.resolve({}), origin)).toEqual({});
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("only a link previewer asks the API (#6562 review)", () => {
  const origin = async () => "https://app.frapp.test";

  it("draws the plain title for a person's visit, without asking", async () => {
    const fetchImpl = answering(LIVE);
    vi.stubGlobal("fetch", fetchImpl);
    const metadata = await joinPreviewMetadata(
      Promise.resolve({ token: "tok" }),
      origin,
      {},
      { fetchPreview: false },
    );
    expect(metadata.openGraph).toMatchObject({
      title: START_WORDS.invitedToFrapp,
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("tells a previewer from a person by the user agent", () => {
    const previewer = (ua: string) =>
      isLinkPreviewer(new Headers({ "user-agent": ua }));
    expect(previewer("facebookexternalhit/1.1")).toBe(true);
    expect(previewer("Slackbot-LinkExpanding 1.0")).toBe(true);
    expect(
      previewer(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
      ),
    ).toBe(false);
    expect(isLinkPreviewer(new Headers())).toBe(false);
  });
});

describe("originFromHeaders", () => {
  it("prefers the forwarded host and protocol", () => {
    const headers = new Headers({
      host: "internal:3000",
      "x-forwarded-host": "app.frapp.live",
      "x-forwarded-proto": "https",
    });
    expect(originFromHeaders(headers)).toBe("https://app.frapp.live");
  });

  it("is null with no host", () => {
    expect(originFromHeaders(new Headers())).toBeNull();
  });
});
