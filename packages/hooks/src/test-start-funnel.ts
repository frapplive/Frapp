import type { FrappClient } from "./use-frapp-client";

/** An event body as the start funnel posts it. */
type StartEvent = {
  name: string;
  properties: Record<string, string | boolean>;
};

/**
 * An API client for a screen's spec that keeps what the start funnel posts
 * through the real hook, so the spec reads the bodies that would leave the
 * device. Give `client` to a `FrappClientProvider` around the screen.
 */
export function fakeStartFunnel() {
  const bodies: StartEvent[] = [];
  const POST = async (path: string, { body }: { body: StartEvent }) => {
    if (path === "/v1/analytics/events") bodies.push(body);
    return {};
  };
  return {
    client: { POST } as unknown as FrappClient,
    /** Each event as its name and properties, in the order sent. */
    events: () => bodies.map(({ name, properties }) => [name, properties]),
    /** Everything sent, as text, to look for words nobody may send. */
    sent: () => JSON.stringify(bodies),
  };
}
