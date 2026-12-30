import { useRouter } from "expo-router";
import { REQUESTS_ALL } from "@repo/validation";
import { asRoute } from "@/lib/href";
import { PLACE_PATHS, requestPath } from "../shell/places";
import { useOverRequests } from "./back-to";

/**
 * Leaves a request once it is answered: to the others that wait, or Messages.
 * Nothing of it stays in the stack, where Back and the swipe would only find it
 * gone. From its sender's card (`card`), which stands over it, that goes first.
 */
export function useLeaveRequest({ card = false } = {}): (
  to: "requests" | "messages",
) => void {
  const router = useRouter();
  const overRequests = useOverRequests(card ? 1 : 0);
  return (to) => {
    if (card) router.back();
    if (overRequests) router.back();
    if (to === "messages") router.dismissTo(asRoute(PLACE_PATHS.messages));
    else if (!overRequests) router.replace(requestPath(REQUESTS_ALL));
  };
}
