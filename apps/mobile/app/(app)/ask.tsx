import { useLocalSearchParams } from "expo-router";
import { AskScreen } from "@/frapp/ask/ask-screen";
import { ASK_FROM_PARAMS, type AskFromKind } from "@/frapp/shell/places";
import { firstParam } from "@/lib/route-params";

/**
 * Frapp Intelligence (3E5, #7366): the plus's ask line and Search's "Ask
 * about…" push it. An event's, task's or channel's ⋯ pushes it with that
 * record attached (#7997): `?event=<id>`, `?task=<id>` or `?channel=<id>`.
 */
export default function NewFrappAsk() {
  const params =
    useLocalSearchParams<
      Partial<Record<(typeof ASK_FROM_PARAMS)[AskFromKind], string | string[]>>
    >();
  const kind = (Object.keys(ASK_FROM_PARAMS) as AskFromKind[]).find(
    (key) => !!firstParam(params[ASK_FROM_PARAMS[key]]),
  );
  const id = kind ? firstParam(params[ASK_FROM_PARAMS[kind]]) : null;
  return <AskScreen opened={kind && id ? { kind, id } : null} />;
}
