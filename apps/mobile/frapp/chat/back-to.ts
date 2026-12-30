import { useShellLook } from "@repo/hooks/shell-look";
import { useChatTabCounts } from "@repo/hooks/tab-counts";
import {
  BETWEEN_WORDS,
  MESSAGES_PAGE_WORDS,
  REQUESTS_ALL,
  SHELL_WORDS,
  TAB_COUNT_WORDS,
} from "@repo/validation";
import type { WayBack } from "@repo/ui/phone/way-back";
import {
  screenBelowName,
  type StackRoute,
  useStackRoutes,
} from "@/lib/back-target";
import { REQUEST_PARAM, TAB_KEYS, tabLabel } from "../shell/places";

/** The list of requests is a request's own route, told apart by its address. */
function isRequestsList(below: StackRoute | undefined): boolean {
  const params = below?.params as Record<string, unknown> | undefined;
  return (
    below?.name === "message-request" &&
    params?.[REQUEST_PARAM] === REQUESTS_ALL
  );
}

/**
 * Whether the screen under this one is the list of requests, or the one under
 * that when `between` stands between them.
 */
export function useOverRequests(between = 0): boolean {
  const stack = useStackRoutes();
  if (!stack) return false;
  const at = stack.routes.findIndex(({ key }) => key === stack.key);
  return isRequestsList(stack.routes[at - 1 - between]);
}

/**
 * What a conversation's way back names: Messages, the requests, or the tab
 * under it, read off the stack. Any other screen under it is plain "Back". With
 * no stack to read, Chat.
 */
export function useBackTo(): string | undefined {
  const stack = useStackRoutes();
  const council = useShellLook().access.kind === "council";
  const overRequests = useOverRequests();
  if (!stack) return SHELL_WORDS.chat;
  if (overRequests) return BETWEEN_WORDS.requests;
  const below = screenBelowName(stack.routes, stack.key);
  if (below === "messages") return MESSAGES_PAGE_WORDS.title;
  // The tabs' route names are their keys in `places.ts`.
  const tab = TAB_KEYS.find((key) => key === below);
  return tab && tabLabel(tab, council);
}

/**
 * The other chats with something new, where Back goes to them. `channelId` is
 * the one that is open, `undefined` for a request, which isn't one of them.
 */
export function useElsewhere(
  channelId: string | undefined,
  backTo: string | undefined,
): WayBack["count"] {
  const { pings, conversations } = useChatTabCounts(channelId);
  const value = pings + conversations;
  return backTo === SHELL_WORDS.chat || backTo === MESSAGES_PAGE_WORDS.title
    ? { value, spoken: TAB_COUNT_WORDS.new(value) }
    : undefined;
}
