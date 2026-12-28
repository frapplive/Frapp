export type CrestProps = {
  /** Beside a line of words; under an answer; over the greeting. */
  size?: "end" | "large";
  /** The light behind it, which breathes while Frapp thinks. */
  light?: boolean | "breathing";
};

/** The light, from the crest's middle out: how strong, and where it is gone. */
export const CREST_LIGHT = {
  line: { strength: 0.5, gone: 0.68 },
  large: { strength: 0.3, gone: 0.7 },
} as const;
