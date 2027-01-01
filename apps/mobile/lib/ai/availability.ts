import {
  useActActions as useSharedActActions,
  useAiSurfaces as useSharedAiSurfaces,
  useMayAct as useSharedMayAct,
  type AiSurfaces,
} from "@repo/hooks";
import { useIsCouncil } from "@repo/hooks/tenant-kind";

export type { AiSurfaces };

/**
 * Which AI features this member can reach right now, on the phone: the
 * shared answer in `@repo/hooks` (`use-ai-surfaces.ts`, the same on web),
 * with the phone's own read of whether the open tenant is a council.
 */
export function useAiSurfaces(): AiSurfaces {
  return useSharedAiSurfaces({ council: useIsCouncil() });
}

/** Whether the Ask sheet asks for proposal cards (#718): `useMayAct`. */
export function useMayAct(): boolean {
  return useSharedMayAct({ council: useIsCouncil() });
}

/** What this member can ask Frapp to do (#718): `useActActions`. */
export function useActActions(options?: {
  enabled?: boolean;
}): readonly string[] {
  return useSharedActActions({ council: useIsCouncil(), ...options });
}
