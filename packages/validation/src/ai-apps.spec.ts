import { describe, expect, it } from "vitest";
import { aiAppForCallback, claudeAddUrl, claudeChatUrl } from "./ai-apps";

describe("aiAppForCallback", () => {
  it.each([
    ["https://claude.ai/api/mcp/auth_callback", "claude"],
    ["https://claude.com/api/mcp/auth_callback?code=1", "claude"],
    ["https://chatgpt.com/connector_platform_oauth_redirect", "chatgpt"],
    ["https://chatgpt.com/connector/oauth/Ab_1-x", "chatgpt"],
  ])("%s is %s", (callback, app) => {
    expect(aiAppForCallback(callback)).toBe(app);
  });

  it.each([
    "http://claude.ai/api/mcp/auth_callback",
    "https://claude.ai.evil.example/api/mcp/auth_callback",
    "https://evil.example/https://claude.ai/api/mcp/auth_callback",
    "https://claude.ai@evil.example/api/mcp/auth_callback",
    "https://user@claude.ai/api/mcp/auth_callback",
    "https://claude.ai:8443/api/mcp/auth_callback",
    "https://claude.ai/other",
    "https://claude.ai/api/mcp/auth_callback/../../x",
    "https://chatgpt.com/connector/oauth/a/b",
    "claude://callback",
    "not a url",
    "",
  ])("%s is nobody Frapp connects", (callback) => {
    expect(aiAppForCallback(callback)).toBeNull();
  });
});

describe("Claude's own pages", () => {
  it("opens adding a connector with Frapp's address typed in", () => {
    const url = new URL(claudeAddUrl("https://api.frapp.live/mcp"));
    expect(url.origin + url.pathname).toBe(
      "https://claude.ai/customize/connectors",
    );
    expect(Object.fromEntries(url.searchParams)).toEqual({
      modal: "add-custom-connector",
      connectorName: "Frapp",
      connectorUrl: "https://api.frapp.live/mcp",
    });
  });

  it("opens a new chat, with the question typed when there is one", () => {
    expect(claudeChatUrl()).toBe("https://claude.ai/new");
    expect(
      new URL(claudeChatUrl("What's on this week?")).searchParams.get("q"),
    ).toBe("What's on this week?");
  });
});
