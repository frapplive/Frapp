import { ALBUM_AUDIENCE_LINES } from "@repo/validation";
import { describe, expect, it } from "vitest";
import { albumAudience } from "./album-audience";
import type { AlbumSourceChannel } from "./use-photo-albums";

const channel = (name: string, locked: boolean): AlbumSourceChannel => ({
  id: `id-${name}`,
  name,
  locked,
});
const EXEC = channel("exec-board", true);
const PLEDGES = channel("new-members", true);
const GENERAL = channel("general", false);

/** The member's own empty album, whose first photos decide who sees it. */
const EMPTY_OWN = { can_limit: true, limited_to: null };
/** An album the whole chapter sees. */
const EVERYONES = { can_limit: false, limited_to: null };
/** An album only exec-board sees. */
const EXECS = {
  can_limit: false,
  limited_to: { id: EXEC.id, name: EXEC.name },
};

const audience = (
  over: Partial<Parameters<typeof albumAudience>[0]>,
): ReturnType<typeof albumAudience> =>
  albumAudience({
    album: EVERYONES,
    picks: [],
    uploads: 0,
    showing: null,
    ...over,
  });

describe("albumAudience", () => {
  it("says nothing until the album is read", () => {
    expect(audience({ album: undefined, picks: [EXEC] })).toBeNull();
  });

  it("says nothing with no locked channel in it", () => {
    for (const album of [EMPTY_OWN, EVERYONES, EXECS]) {
      expect(audience({ album })).toBeNull();
      expect(audience({ album, showing: GENERAL })).toBeNull();
      expect(audience({ album, uploads: 2 })).toBeNull();
      expect(audience({ album, picks: [GENERAL], uploads: 1 })).toBeNull();
    }
  });

  describe("an empty album of the member's own", () => {
    it("says it will be the locked channel's before anything is picked, and limits nothing yet", () => {
      expect(audience({ album: EMPTY_OWN, showing: EXEC })).toEqual({
        line: ALBUM_AUDIENCE_LINES.album("exec-board"),
        limitToChannelId: null,
      });
    });

    it("is the locked channel's once a photo of it is picked, whatever is picked beside it", () => {
      const execs = {
        line: ALBUM_AUDIENCE_LINES.album("exec-board"),
        limitToChannelId: EXEC.id,
      };
      expect(audience({ album: EMPTY_OWN, picks: [EXEC] })).toEqual(execs);
      expect(
        audience({ album: EMPTY_OWN, picks: [GENERAL, EXEC], uploads: 3 }),
      ).toEqual(execs);
    });

    it("is the first locked channel's when photos come from two", () => {
      expect(
        audience({ album: EMPTY_OWN, picks: [EXEC, PLEDGES] }),
      ).toMatchObject({ limitToChannelId: EXEC.id });
      expect(
        audience({ album: EMPTY_OWN, picks: [PLEDGES, EXEC, EXEC] }),
      ).toEqual({
        line: ALBUM_AUDIENCE_LINES.album("new-members"),
        limitToChannelId: PLEDGES.id,
      });
    });
  });

  describe("an album more people see", () => {
    it("keeps a locked channel's photos to its people, and limits no album", () => {
      const these = {
        line: ALBUM_AUDIENCE_LINES.these("exec-board"),
        limitToChannelId: null,
      };
      expect(audience({ picks: [EXEC, EXEC] })).toEqual(these);
      expect(audience({ showing: EXEC })).toEqual(these);
    });

    it("says which photos when others are picked beside them", () => {
      const its = {
        line: ALBUM_AUDIENCE_LINES.its("exec-board"),
        limitToChannelId: null,
      };
      expect(audience({ picks: [EXEC, GENERAL] })).toEqual(its);
      expect(audience({ picks: [EXEC], uploads: 1 })).toEqual(its);
    });

    it("says it of each channel when photos come from more than one locked one", () => {
      expect(audience({ picks: [EXEC, PLEDGES, GENERAL] })).toEqual({
        line: ALBUM_AUDIENCE_LINES.each,
        limitToChannelId: null,
      });
    });
  });

  describe("an album that is a locked channel's already", () => {
    it("says nothing of that channel's own photos", () => {
      expect(audience({ album: EXECS, showing: EXEC })).toBeNull();
      expect(
        audience({ album: EXECS, picks: [EXEC, GENERAL], uploads: 1 }),
      ).toBeNull();
    });

    it("says who sees another locked channel's photos in it", () => {
      expect(audience({ album: EXECS, picks: [PLEDGES] })?.line).toBe(
        ALBUM_AUDIENCE_LINES.these("new-members"),
      );
      expect(audience({ album: EXECS, picks: [EXEC, PLEDGES] })?.line).toBe(
        ALBUM_AUDIENCE_LINES.its("new-members"),
      );
    });
  });

  it("goes by what is picked, not by the channel on screen, once something is", () => {
    for (const album of [EMPTY_OWN, EVERYONES]) {
      expect(audience({ album, picks: [GENERAL], showing: EXEC })).toBeNull();
      expect(audience({ album, uploads: 1, showing: EXEC })).toBeNull();
    }
    expect(audience({ picks: [EXEC], showing: PLEDGES })?.line).toBe(
      ALBUM_AUDIENCE_LINES.these("exec-board"),
    );
  });
});
