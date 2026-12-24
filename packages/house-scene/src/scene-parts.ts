import type { Stage } from "./draw/stage";
import type { Photos } from "./room/photos";
import type { SceneState } from "./state";

/** What every part of the picture is handed to draw itself. */
export type Parts = {
  stage: Stage;
  state: SceneState;
  photos: Photos;
};
