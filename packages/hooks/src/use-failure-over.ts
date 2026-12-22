import { useContext, useEffect, useRef } from "react";
import { QueryClientContext, type Mutation } from "@tanstack/react-query";

/** How close a save's failure and the toast that says it come together. */
const TOGETHER_MS = 1000;

/**
 * Takes an error toast down once the save it was about goes through (#8544).
 * Most saves say nothing when they work (the switch or the row shows it), so
 * without this "Couldn't save" would stay over a save that has since landed.
 *
 * The save is known by who made it: the `useMutation` whose failure came
 * with the toast. Its next success is the same control used again. That may
 * have been for another row, so the toast still gets `readMs`, the time any
 * toast has to be read.
 *
 * `shown` is the error toast showing, by id, when nothing else takes it
 * down; `null` otherwise. Shared by both apps' `Toaster`.
 */
export function useFailureOver(
  shown: number | null,
  onOver: (shown: number) => void,
  readMs: number,
): void {
  const client = useContext(QueryClientContext);
  const makers = useRef(new WeakMap<Mutation, object>());
  const failed = useRef<{ maker: object; at: number } | null>(null);
  const watched = useRef<{
    id: number;
    at: number;
    maker: object | null;
    leaving?: ReturnType<typeof setTimeout>;
  } | null>(null);

  useEffect(() => {
    if (shown === null) return;
    const at = Date.now();
    const last = failed.current;
    watched.current = {
      id: shown,
      at,
      maker: last && at - last.at < TOGETHER_MS ? last.maker : null,
    };
    return () => {
      clearTimeout(watched.current?.leaving);
      watched.current = null;
    };
  }, [shown]);

  useEffect(() => {
    if (!client) return;
    return client.getMutationCache().subscribe((event) => {
      if (event.type === "observerAdded") {
        makers.current.set(event.mutation, event.observer);
        return;
      }
      if (event.type !== "updated") return;
      const maker = makers.current.get(event.mutation);
      if (!maker) return;
      const watch = watched.current;
      if (event.action.type === "error") {
        const at = Date.now();
        failed.current = { maker, at };
        // A hook's own `onError` says it just before the save reads failed.
        if (watch && !watch.maker && at - watch.at < TOGETHER_MS) {
          watch.maker = maker;
        }
        return;
      }
      if (event.action.type !== "success" || watch?.maker !== maker) return;
      clearTimeout(watch.leaving);
      watch.leaving = setTimeout(
        () => onOver(watch.id),
        Math.max(0, watch.at + readMs - Date.now()),
      );
    });
  }, [client, onOver, readMs]);
}
