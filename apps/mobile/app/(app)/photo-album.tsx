import { useLocalSearchParams } from "expo-router";
import { PHOTOS_COPY } from "@repo/validation";
import { AlbumScreen } from "@/frapp/photos/album-screen";
import { GoneScreen } from "@/frapp/shell/gone-screen";
import { ALBUM_ADD_PARAM, ALBUM_PARAM } from "@/frapp/shell/places";
import { firstParam } from "@/lib/route-params";

/**
 * One album (#7694): `/photo-album?id=<id>`, pushed from Photos; a new
 * album arrives with `add=1` and opens into Add photos.
 */
export default function NewFrappPhotoAlbum() {
  const params = useLocalSearchParams<{
    [ALBUM_PARAM]?: string | string[];
    [ALBUM_ADD_PARAM]?: string | string[];
  }>();
  const albumId = firstParam(params[ALBUM_PARAM]);
  if (!albumId) return <GoneScreen line={PHOTOS_COPY.albumGone} />;
  return (
    <AlbumScreen
      key={albumId}
      albumId={albumId}
      addOnArrival={firstParam(params[ALBUM_ADD_PARAM]) === "1"}
    />
  );
}
