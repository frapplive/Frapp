import { BETWEEN_WORDS } from "@repo/validation";
import { findableWords, type Findable, type FindableSwitch } from "./findable";

type Said = Parameters<typeof findableWords>[0];

const state = (
  said: Said,
  setting: Partial<FindableSwitch["setting"]> = {},
): FindableSwitch => ({
  ...findableWords(said),
  setting: {
    enabled: false,
    ready: true,
    loading: false,
    setEnabled: () => undefined,
    pending: false,
    ...setting,
  },
});

const MEMBER: Said = { schools: ["Westfield"], officer: false };
const OFFICER: Said = { schools: ["Westfield"], officer: true };

/** Every way the switch itself reads. */
export const findableSwitches: Record<string, FindableSwitch> = {
  "Off, for a member with no job": state(MEMBER),
  "On, for an officer": state(OFFICER, { enabled: true }),
  "While it saves": state(MEMBER, { enabled: true, pending: true }),
  "On, while nobody can find them": state(
    { schools: [], officer: false },
    { enabled: true },
  ),
  "At two schools": state({
    schools: ["Northgate Tech", "Westfield State"],
    officer: false,
  }),
};

/** Every way Settings' switch to be found is drawn, for both galleries. */
export const findableStates: Record<string, Findable> = {
  ...findableSwitches,
  "When it couldn't be read": {
    failed: {
      title: BETWEEN_WORDS.findableLoadFailed,
      error: new TypeError("Failed to fetch"),
      retry: () => undefined,
      retrying: false,
    },
  },
};
