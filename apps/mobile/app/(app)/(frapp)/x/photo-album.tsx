import { useLocalSearchParams } from "expo-router";
import { PHOTOS_COPY } from "@repo/validation";
import { AlbumScreen } from "@/frapp/photos/album-screen";
import { ALBUM_ADD_PARAM, ALBUM_PARAM } from "@/frapp/shell/places";
import { EmptyLine } from "@/frapp/ui/states";
import { firstParam } from "@/lib/route-params";

/**
 * One album (#7694): `/x/photo-album?id=<id>`, pushed from Photos; a new
 * album arrives with `add=1` and opens into Add photos.
 */
export default function NewFrappPhotoAlbum() {
  const params = useLocalSearchParams<{
    [ALBUM_PARAM]?: string | string[];
    [ALBUM_ADD_PARAM]?: string | string[];
  }>();
  const albumId = firstParam(params[ALBUM_PARAM]);
  if (!albumId) return <EmptyLine line={PHOTOS_COPY.albumGone} />;
  return (
    <AlbumScreen
      key={albumId}
      albumId={albumId}
      addOnArrival={firstParam(params[ALBUM_ADD_PARAM]) === "1"}
    />
  );
}
