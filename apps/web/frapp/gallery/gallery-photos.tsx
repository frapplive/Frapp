"use client";

import { AlbumTile } from "@repo/ui/web/album-tile";
import { albumTileStates } from "@repo/ui/states/album-tile";
import { AudienceLine } from "@repo/ui/web/audience-line";
import { audienceLineStates } from "@repo/ui/states/audience-line";
import { ChoiceMark } from "@repo/ui/web/choice-mark";
import { PhotoSquare } from "@repo/ui/web/photo-square";
import { photoSquareStates } from "@repo/ui/states/photo-square";
import { Sample, Samples } from "./gallery-kit";

const PHOTO = <span className="fr:absolute fr:inset-0 fr:bg-held" />;

/** What Photos is made of. */
export function Photos() {
  return (
    <Samples>
      {Object.entries(albumTileStates).map(([state, { covered, ...album }]) => (
        <Sample key={state} stack label={`an album: ${state}`}>
          <div className="fr:w-full fr:max-w-picker-list">
            <AlbumTile
              {...album}
              cover={covered ? PHOTO : null}
              onClick={() => {}}
            />
          </div>
        </Sample>
      ))}
      {Object.entries(photoSquareStates).map(([state, square]) => (
        <Sample key={state} label={`a photo: ${state}`}>
          <div className="fr:w-link-picture">
            <PhotoSquare {...square} picture={PHOTO} />
          </div>
        </Sample>
      ))}
      {[false, true].map((picked) => (
        <Sample
          key={String(picked)}
          label={picked ? "a photo, picked" : "a photo to pick"}
        >
          <div className="fr:w-link-picture">
            <PhotoSquare picture={PHOTO} picked={picked}>
              <span className="fr:absolute fr:top-1.5 fr:right-1.5">
                <ChoiceMark shape="round" on="photo" checked={picked} />
              </span>
            </PhotoSquare>
          </div>
        </Sample>
      ))}
      {Object.entries(audienceLineStates).map(([state, line]) => (
        <Sample key={state} label={`who will see them: ${state}`}>
          <AudienceLine {...line} />
        </Sample>
      ))}
    </Samples>
  );
}
