import { look } from "../look/look";

/** What lies over a picture until it is in: grey, with its ring or its retry. */
export const uploadCoverLook = look({
  name: "upload-cover",
  variants: {},
  parts: {
    cover: {
      base: {
        position: "absolute",
        top: 0,
        bottom: 0,
        left: 0,
        right: 0,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "scrim",
      },
    },
  },
});
export type UploadCoverLook = typeof uploadCoverLook;
