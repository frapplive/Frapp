import type { ReactTestInstance } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";
import { draw, drawnAlike, partsOnPhone } from "../../testing/parts";
import { ProgressRing as PhoneRing } from "../progress/progress.phone";
import { ProgressRing as WebRing } from "../progress/progress.web";
import { Symbol as PhoneSymbol } from "../symbol/symbol.phone";
import { Symbol as WebSymbol } from "../symbol/symbol.web";
import { uploadCoverLook } from "./upload-cover.look";
import { uploadCover } from "./upload-cover.model";
import {
  UploadCover as PhoneCover,
  UploadMark as PhoneMark,
} from "./upload-cover.phone";
import { uploadCoverStates } from "./upload-cover.states";
import {
  UploadCover as WebCover,
  UploadMark as WebMark,
} from "./upload-cover.web";

const symbols = (root: ReactTestInstance, of: unknown) =>
  root.findAll(({ type }) => type === of).map(({ props }) => props.name);

describe.each(Object.entries(uploadCoverStates))(
  "one %s",
  (_, { upload, shows, ...how }) => {
    const cover = uploadCover(upload, how);

    it("shows the same over its picture on both", () => {
      expect(cover.shows).toBe(shows);
      const onRetry = vi.fn();
      const web = draw(WebCover, { ...cover, retrySays: "Again", onRetry });
      const phone = draw(PhoneCover, cover);
      // Web's stays, so it can fade as the picture lands.
      expect(web.findByType("span").props.className).toContain(
        shows ? "fr:opacity-shown" : "fr:opacity-hidden",
      );
      expect(partsOnPhone(uploadCoverLook, phone)).toEqual(
        shows ? ["cover"] : [],
      );
      if (shows) {
        const { onWeb, onPhone } = drawnAlike(uploadCoverLook, web, phone);
        expect(onWeb).toEqual(onPhone);
      }
      const ring = shows === "ring" ? 1 : 0;
      expect(web.findAllByType(WebRing)).toHaveLength(ring);
      expect(phone.findAllByType(PhoneRing)).toHaveLength(ring);
      const retry = shows === "retry" ? ["retry"] : [];
      expect(symbols(web, WebSymbol)).toEqual(retry);
      expect(symbols(phone, PhoneSymbol)).toEqual(retry);
      const again = web.findAllByProps({ "aria-label": "Again" });
      expect(again).toHaveLength(retry.length);
      again[0]?.props.onClick();
      expect(onRetry).toHaveBeenCalledTimes(retry.length);
    });

    it("shows the same in a file's row on both", () => {
      const web = draw(WebMark, cover);
      const phone = draw(PhoneMark, cover);
      const drawn =
        shows === "ring" ? [] : [shows === "retry" ? "retry" : "attachment"];
      expect(symbols(web, WebSymbol)).toEqual(drawn);
      expect(symbols(phone, PhoneSymbol)).toEqual(drawn);
      const ring = shows === "ring" ? 1 : 0;
      expect(web.findAllByType(WebRing)).toHaveLength(ring);
      expect(phone.findAllByType(PhoneRing)).toHaveLength(ring);
    });
  },
);
