import { useLocalSearchParams } from "expo-router";
import { DirectoryScreen } from "@/frapp/directory/directory-screen";

/**
 * The Directory (3D2, #7434), pushed from the chapter's page; `?list=invited`
 * opens it on Invited (`directoryPath`).
 */
export default function NewFrappDirectory() {
  const { list } = useLocalSearchParams<{ list?: string }>();
  return (
    <DirectoryScreen opensOn={list === "invited" ? "invited" : "actives"} />
  );
}
