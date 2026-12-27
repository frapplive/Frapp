import { color } from "@repo/theme/tokens";
import { describe, expect, it } from "vitest";
import { draw, drawnAlike } from "../../testing/parts";
import { Face as PhoneFace } from "../face/face.phone";
import { Face as WebFace } from "../face/face.web";
import { faceStackLook } from "./face-stack.look";
import { FaceStack as PhoneStack } from "./face-stack.phone";
import { faceStackStates } from "./face-stack.states";
import { FaceStack as WebStack } from "./face-stack.web";

const names = ["Maya Kim", "Cole Hartman", "Jordan Ellis"];

describe.each(Object.entries(faceStackStates))("%s", (_, state) => {
  const { onWeb, onPhone } = drawnAlike(
    faceStackLook,
    draw(WebStack, {
      ...state,
      children: names.map((name) => <WebFace key={name} name={name} />),
    }),
    draw(PhoneStack, {
      ...state,
      children: names.map((name) => <PhoneFace key={name} name={name} />),
    }),
  );
  const faces = (drawn: typeof onWeb) =>
    drawn
      .filter(([part]) => part === "face")
      .map(([, style]) => style as Record<string, unknown>);

  it("laps each over the last alike on both, further when each has a ring", () => {
    const lap = state.ringed ? -8 : -4;
    for (const drawn of [onWeb, onPhone])
      expect(faces(drawn).map((face) => face.marginLeft)).toEqual([
        undefined,
        lap,
        lap,
      ]);
  });

  it("rings each in its page's own ground", () => {
    const ring = (ground: string) =>
      state.ringed ? { borderColor: ground, borderWidth: 2 } : {};
    for (const face of faces(onWeb))
      expect(face).toMatchObject(ring(color.pane));
    for (const face of faces(onPhone))
      expect(face).toMatchObject(ring(color.ground));
  });
});
