import type { StringLightsProps } from "./string-lights.model";

export const stringLightsStates: Record<string, { props: StringLightsProps }> =
  {
    "not connected": { props: { lit: false } },
    connected: { props: { lit: true } },
  };
