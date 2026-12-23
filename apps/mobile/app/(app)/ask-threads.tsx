import { useLocalSearchParams } from "expo-router";
import { AskThreadsScreen } from "@/frapp/ask/ask-threads-screen";
import type { ASK_THREAD_PARAM } from "@/frapp/shell/places";
import { firstParam } from "@/lib/route-params";

/**
 * Every thread the member has with Frapp Intelligence (#7369, #8548), pushed
 * over the one named by `?thread=<key>`.
 */
export default function NewFrappAskThreads() {
  const { thread } =
    useLocalSearchParams<
      Partial<Record<typeof ASK_THREAD_PARAM, string | string[]>>
    >();
  return <AskThreadsScreen showing={firstParam(thread)} />;
}
