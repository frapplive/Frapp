import { describe, expect, it } from "vitest";
import { aiAppForCallback } from "./ai-apps";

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
