import { roleColorOrNull } from "@repo/validation";

export type RoleDotProps = {
  /** The role's color as it is saved; one that can't be read here is none. */
  color: string | null | undefined;
};

export const roleDotDrawn = ({ color }: RoleDotProps) => {
  const paint = roleColorOrNull(color);
  return {
    picks: { paint: paint ? undefined : "none" },
    style: paint ? { backgroundColor: paint } : undefined,
  } as const;
};
