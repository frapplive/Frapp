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

const audience = ({
  picks = [],
  showing,
  ...over
}: Partial<Omit<Parameters<typeof albumAudience>[0], "picks" | "showing">> & {
  picks?: AlbumSourceChannel[];
  showing?: AlbumSourceChannel;
}): ReturnType<typeof albumAudience> =>
  albumAudience({
    album: EVERYONES,
    channels: [EXEC, PLEDGES, GENERAL],
    uploads: 0,
    ...over,
    picks: picks.map((each) => each.id),
    showing: showing?.id ?? null,
  });

/** No line, and an album the whole chapter sees. */
const NOTHING = { line: null, limitedToChannelId: null };
/** No line, in an album whose lock says it already. */
const EXECS_ONLY = { line: null, limitedToChannelId: EXEC.id };

describe("albumAudience", () => {
  it("says nothing until the album is read", () => {
    expect(audience({ album: undefined, picks: [EXEC] })).toEqual(NOTHING);
  });

  it("says nothing with no locked channel in it", () => {
    for (const [album, said] of [
      [EMPTY_OWN, NOTHING],
      [EVERYONES, NOTHING],
      [EXECS, EXECS_ONLY],
    ] as const) {
      expect(audience({ album })).toEqual(said);
      expect(audience({ album, showing: GENERAL })).toEqual(said);
      expect(audience({ album, uploads: 2 })).toEqual(said);
      expect(audience({ album, picks: [GENERAL], uploads: 1 })).toEqual(said);
    }
  });

  describe("an empty album of the member's own", () => {
    it("says it will be the locked channel's before anything is picked, and limits nothing yet", () => {
      expect(audience({ album: EMPTY_OWN, showing: EXEC })).toEqual({
        line: ALBUM_AUDIENCE_LINES.album("exec-board"),
        limitedToChannelId: null,
      });
    });

    it("is the locked channel's once a photo of it is picked, whatever is picked beside it", () => {
      const execs = {
        line: ALBUM_AUDIENCE_LINES.album("exec-board"),
        limitedToChannelId: EXEC.id,
      };
      expect(audience({ album: EMPTY_OWN, picks: [EXEC] })).toEqual(execs);
      expect(
        audience({ album: EMPTY_OWN, picks: [GENERAL, EXEC], uploads: 3 }),
      ).toEqual(execs);
    });

    it("is the first locked channel's when photos come from two", () => {
      expect(
        audience({ album: EMPTY_OWN, picks: [EXEC, PLEDGES] }),
      ).toMatchObject({ limitedToChannelId: EXEC.id });
      expect(
        audience({ album: EMPTY_OWN, picks: [PLEDGES, EXEC, EXEC] }),
      ).toEqual({
        line: ALBUM_AUDIENCE_LINES.album("new-members"),
        limitedToChannelId: PLEDGES.id,
      });
    });
  });

  describe("an album more people see", () => {
    it("keeps a locked channel's photos to its people, and limits no album", () => {
      const these = {
        line: ALBUM_AUDIENCE_LINES.these("exec-board"),
        limitedToChannelId: null,
      };
      expect(audience({ picks: [EXEC, EXEC] })).toEqual(these);
      expect(audience({ showing: EXEC })).toEqual(these);
    });

    it("says which photos when others are picked beside them", () => {
      const its = {
        line: ALBUM_AUDIENCE_LINES.its("exec-board"),
        limitedToChannelId: null,
      };
      expect(audience({ picks: [EXEC, GENERAL] })).toEqual(its);
      expect(audience({ picks: [EXEC], uploads: 1 })).toEqual(its);
    });

    it("says it of each channel when photos come from more than one locked one", () => {
      expect(audience({ picks: [EXEC, PLEDGES, GENERAL] })).toEqual({
        line: ALBUM_AUDIENCE_LINES.each,
        limitedToChannelId: null,
      });
    });
  });

  describe("an album that is a locked channel's already", () => {
    it("says nothing of that channel's own photos", () => {
      expect(audience({ album: EXECS, showing: EXEC })).toEqual(EXECS_ONLY);
      expect(
        audience({ album: EXECS, picks: [EXEC, GENERAL], uploads: 1 }),
      ).toEqual(EXECS_ONLY);
    });

    it("says who sees another locked channel's photos in it", () => {
      expect(audience({ album: EXECS, picks: [PLEDGES] })).toEqual({
        line: ALBUM_AUDIENCE_LINES.these("new-members"),
        limitedToChannelId: EXEC.id,
      });
      expect(audience({ album: EXECS, picks: [EXEC, PLEDGES] })).toEqual({
        line: ALBUM_AUDIENCE_LINES.its("new-members"),
        limitedToChannelId: EXEC.id,
      });
    });
  });

  it("goes by the channel as it is now, when it was locked or opened after a photo of it was picked", () => {
    const picked = { album: EMPTY_OWN, picks: [GENERAL] };
    expect(audience(picked)).toEqual(NOTHING);
    expect(
      audience({ ...picked, channels: [{ ...GENERAL, locked: true }] }),
    ).toEqual({
      line: ALBUM_AUDIENCE_LINES.album("general"),
      limitedToChannelId: GENERAL.id,
    });
    expect(
      audience({
        album: EMPTY_OWN,
        picks: [EXEC],
        channels: [{ ...EXEC, locked: false }],
      }),
    ).toEqual(NOTHING);
  });

  it("goes by what is picked, not by the channel on screen, once something is", () => {
    for (const album of [EMPTY_OWN, EVERYONES]) {
      expect(audience({ album, picks: [GENERAL], showing: EXEC })).toEqual(
        NOTHING,
      );
      expect(audience({ album, uploads: 1, showing: EXEC })).toEqual(NOTHING);
    }
    expect(audience({ picks: [EXEC], showing: PLEDGES }).line).toBe(
      ALBUM_AUDIENCE_LINES.these("exec-board"),
    );
  });
});
