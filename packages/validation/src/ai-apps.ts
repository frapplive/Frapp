/**
 * The AI apps a member can connect to Frapp (#8039; `spec/behavior/ai.md`
 * § Connected AI apps). An app is known by where Frapp sends the member back
 * to, never by the name it gives itself: anyone can register a client called
 * "Claude". One that isn't `offered` is known, so its members are sent back to
 * it, but nobody can connect it: Claude opens first (#9371).
 */
export const AI_APPS = {
  claude: {
    name: "Claude",
    offered: true,
    site: "claude.ai",
    terms: "https://www.anthropic.com/legal/consumer-terms",
    privacy: "https://www.anthropic.com/legal/privacy",
  },
  chatgpt: {
    name: "ChatGPT",
    offered: false,
    site: "chatgpt.com",
    terms: "https://openai.com/policies/terms-of-use/",
    privacy: "https://openai.com/policies/privacy-policy/",
  },
} as const;

export type AiApp = keyof typeof AI_APPS;

/** Claude's own page for adding a connector, with Frapp's already typed in. */
export function claudeAddUrl(address: string): string {
  const typed = new URLSearchParams({
    modal: "add-custom-connector",
    connectorName: "Frapp",
    connectorUrl: address,
  });
  return `https://claude.ai/customize/connectors?${typed}`;
}

/** A new chat in Claude, with `question` already typed. */
export function claudeChatUrl(question?: string): string {
  const typed = question ? `?${new URLSearchParams({ q: question })}` : "";
  return `https://claude.ai/new${typed}`;
}

export const AI_APP_KEYS = Object.keys(AI_APPS) as [AiApp, ...AiApp[]];

const CALLBACKS: readonly { app: AiApp; hosts: string[]; path: RegExp }[] = [
  {
    app: "claude",
    hosts: ["claude.ai", "claude.com"],
    path: /^\/api\/mcp\/auth_callback$/,
  },
  {
    app: "chatgpt",
    hosts: ["chatgpt.com"],
    path: /^\/(connector_platform_oauth_redirect|connector\/oauth\/[A-Za-z0-9_-]+)$/,
  },
];

/** The app a sign-in returns to, or null for one Frapp doesn't connect. */
export function aiAppForCallback(callback: string): AiApp | null {
  let url: URL;
  try {
    url = new URL(callback);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.port || url.username || url.password) {
    return null;
  }
  return (
    CALLBACKS.find(
      ({ hosts, path }) =>
        hosts.includes(url.hostname) && path.test(url.pathname),
    )?.app ?? null
  );
}

/**
 * Where a request to connect stands when its page opens:
 * - `ask`: waiting for this member's answer.
 * - `not_allowed`: their roles can't connect one, or Frapp doesn't offer it.
 * - `unknown_app`: it returns somewhere Frapp doesn't connect.
 * - `answered`: already connected; go to `redirect_url`.
 */
export const AI_CONNECT_STATUSES = [
  "ask",
  "not_allowed",
  "unknown_app",
  "answered",
] as const;
export type AiConnectStatus = (typeof AI_CONNECT_STATUSES)[number];
