import type { InviteCardProps } from "./invite-card.model";

/** A clear picture, one by one. */
const CLEAR =
  "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";

export const inviteCardStates: Record<string, InviteCardProps> = {
  "from its founder": {
    house: {
      width: 88,
      height: 88,
      picture: CLEAR,
      paint: [
        {
          box: { left: 24, top: 24, width: 40, height: 28 },
          colour: "#7a1f2b",
        },
      ],
      letters: [
        {
          box: { left: 24, top: 30, width: 40, height: 14 },
          colour: "#ffffff",
          text: "ΩΤ",
        },
      ],
    },
    invited: "Sam Lee invited you to Omega Tau",
    site: "frapp.live",
  },
};
