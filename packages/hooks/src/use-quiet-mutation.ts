import { useQueryClient, type MutationOptions } from "@tanstack/react-query";
import { useCallback, useEffect, useRef } from "react";

/**
 * A write whose progress nothing on screen shows. `useMutation` draws its
 * component again as the write starts and again as it ends; the open
 * conversation marks itself read as it opens and as it is left, so each
 * switch drew the whole conversation twice more for nothing (#7607).
 *
 * The same options as `useMutation`, and the same `mutate` and `mutateAsync`,
 * which keep one identity. There is no `isPending` or `error` to read: a
 * screen that shows either wants `useMutation`.
 */
export function useQuietMutation<TData, TError, TVariables, TContext>(
  options: MutationOptions<TData, TError, TVariables, TContext>,
) {
  const queryClient = useQueryClient();
  const latest = useRef(options);
  useEffect(() => {
    latest.current = options;
  });
  const mutateAsync = useCallback(
    (variables: TVariables) =>
      queryClient
        .getMutationCache()
        .build(queryClient, latest.current)
        .execute(variables),
    [queryClient],
  );
  const mutate = useCallback(
    (variables: TVariables) => {
      // Its failure is the options' and the mutation cache's to report.
      mutateAsync(variables).catch(() => undefined);
    },
    [mutateAsync],
  );
  return { mutate, mutateAsync };
}
