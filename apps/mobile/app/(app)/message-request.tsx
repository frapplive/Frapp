import { useLocalSearchParams } from "expo-router";
import { BETWEEN_WORDS, REQUESTS_ALL } from "@repo/validation";
import { RequestScreen } from "@/frapp/chat/request-screen";
import { RequestsScreen } from "@/frapp/chat/requests-screen";
import { GoneScreen } from "@/frapp/shell/gone-screen";
import { REQUEST_PARAM } from "@/frapp/shell/places";
import { firstParam } from "@/lib/route-params";

/** A request between chapters, or every one waiting, pushed over what named it. */
export default function NewFrappMessageRequest() {
  const params = useLocalSearchParams<{
    [REQUEST_PARAM]?: string | string[];
  }>();
  const id = firstParam(params[REQUEST_PARAM]);
  if (!id) return <GoneScreen line={BETWEEN_WORDS.requestGone} />;
  if (id === REQUESTS_ALL) return <RequestsScreen />;
  return <RequestScreen key={id} requestId={id} />;
}
