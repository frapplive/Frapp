import { Children } from "react";
import { View } from "react-native";
import { phoneLook } from "../look/phone";
import { faceStackLook } from "./face-stack.look";
import { type FaceStackProps, stackedPicks } from "./face-stack.model";

const ui = phoneLook(faceStackLook);

export function FaceStack({ ringed = false, children }: FaceStackProps) {
  return (
    <View {...ui("frame")}>
      {Children.toArray(children).map((face, at) => (
        <View key={at} {...ui("face", stackedPicks(at, ringed, "ground"))}>
          {face}
        </View>
      ))}
    </View>
  );
}
