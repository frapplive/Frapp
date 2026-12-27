import type { BrandMarkProps } from "./brand-mark.model";

export const brandMarkStates: Record<string, { props: BrandMarkProps }> = {
  "in its owner's colors": { props: { name: "google" } },
  "in the ink of its words": { props: { name: "apple" } },
  "in a line of words": { props: { name: "discord", size: "small" } },
};
