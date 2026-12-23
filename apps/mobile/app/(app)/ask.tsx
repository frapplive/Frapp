import { useLocalSearchParams } from "expo-router";
import { AskScreen } from "@/frapp/ask/ask-screen";
import type { ASK_THREAD_PARAM } from "@/frapp/shell/places";
import { firstParam } from "@/lib/route-params";

/**
 * Frapp Intelligence (3E5, #7366), on one thread (#8548): the chat list's
 * row and threads, the plus, Search and a screen's ⋯ push it with
 * `?thread=<key>`. A link with none starts a new thread.
 */
export default function NewFrappAsk() {
  const { thread } =
    useLocalSearchParams<
      Partial<Record<typeof ASK_THREAD_PARAM, string | string[]>>
    >();
  return <AskScreen threadKey={firstParam(thread)} />;
}
