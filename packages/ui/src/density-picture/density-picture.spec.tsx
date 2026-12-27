import { SHAPE_SET_ORDER, shapeSets } from "@repo/theme/tokens";
import { describe, expect, it } from "vitest";
import {
  draw,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
  words,
} from "../../testing/parts";
import { densityPictureLook } from "./density-picture.look";
import { DensityPicture as PhoneDensityPicture } from "./density-picture.phone";
import {
  DENSITY_PICTURE_DRAWS,
  densityPictureStates,
} from "./density-picture.states";
import { DensityPicture as WebDensityPicture } from "./density-picture.web";

describe.each(Object.entries(densityPictureStates))("%s", (_, props) => {
  it("draws a page of rows, and says nothing, on both", () => {
    const web = draw(WebDensityPicture, props);
    const phone = draw(PhoneDensityPicture, props);
    expect(partsOnWeb(densityPictureLook, web)).toEqual(DENSITY_PICTURE_DRAWS);
    expect(partsOnPhone(densityPictureLook, phone)).toEqual(
      DENSITY_PICTURE_DRAWS,
    );
    expect(words(web)).toEqual([]);
    expect(words(phone)).toEqual([]);
  });
});

it("draws the room each density gives, from the theme's own sets", () => {
  for (const density of SHAPE_SET_ORDER) {
    const { size } = shapeSets[density];
    const web = draw(WebDensityPicture, { density });
    expect(
      web.find(({ type, props }) => typeof type === "string" && props.style)
        .props.style,
    ).toEqual({
      padding: size.windowInset,
      gap: size.paneGap,
    });
    expect(
      styleOnPhone(
        densityPictureLook,
        draw(PhoneDensityPicture, { density }),
        "page",
      ),
    ).toMatchObject({ padding: size.screenInset, gap: size.paneGap });
  }
});
