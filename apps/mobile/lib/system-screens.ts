/* eslint-disable no-restricted-syntax -- the one place that opens them. */
import type { DocumentPickerAsset } from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";
import { motion } from "@repo/theme/tokens";
import { nextFrame } from "@/lib/next-frame";

const frame = () => new Promise<void>(nextFrame);

/**
 * Waits until what the tap changed is on the screen: the row or tile it added,
 * and the menu or sheet it closed, gone once its fade is over.
 *
 * Expo opens Android's own screens from a background thread, and Android then
 * walks every view in the app. A view taken away during that walk makes the
 * call fail, though the screen still opens: the member picks photos and none
 * of them arrive (#9010, expo/expo#53990, not fixed in SDK 57). iOS
 * has no such walk, so there it doesn't wait.
 */
async function tapSettled(): Promise<void> {
  if (Platform.OS !== "android" || Platform.OS === "android") return;
  await frame();
  await new Promise((resolve) => setTimeout(resolve, motion.standard.duration));
  // The views go in the frame after the fade, so the one after that is still.
  await frame();
  await frame();
}

let opening = false;

/**
 * Whether a picker may open, once the tap has settled. A second press while
 * the first waits opens nothing: Android takes one picker at a time.
 */
async function pickerMayOpen(): Promise<boolean> {
  if (opening) return false;
  opening = true;
  await tapSettled();
  opening = false;
  return true;
}

/** Opens the photo library. */
export async function openLibrary(
  options: ImagePicker.ImagePickerOptions,
): Promise<ImagePicker.ImagePickerResult> {
  if (!(await pickerMayOpen())) return { canceled: true, assets: null };
  return ImagePicker.launchImageLibraryAsync(options);
}

/** Opens the camera. */
export async function openCamera(
  options: ImagePicker.ImagePickerOptions,
): Promise<ImagePicker.ImagePickerResult> {
  if (!(await pickerMayOpen())) return { canceled: true, assets: null };
  return ImagePicker.launchCameraAsync(options);
}

/**
 * Opens the file picker for one file of `type`; null when the member backed
 * out. The file is a copy in the app's cache: a plain `file://` the app can
 * read, which Android's provider URIs and iOS's security-scoped ones aren't,
 * and one from Drive is already downloaded.
 */
export async function openFiles(
  type: string[],
): Promise<DocumentPickerAsset | null> {
  // Loaded at the press: a binary without the module throws at import.
  const DocumentPicker = await import("expo-document-picker");
  if (!(await pickerMayOpen())) return null;
  const picked = await DocumentPicker.getDocumentAsync({
    type,
    copyToCacheDirectory: true,
    multiple: false,
  });
  return picked.canceled ? null : (picked.assets[0] ?? null);
}

/**
 * Opens the share sheet for the file at `uri`, unless `stillWanted` says the
 * member has moved on.
 */
export async function openShareSheet(
  uri: string,
  options: Sharing.SharingOptions,
  stillWanted: () => boolean = () => true,
): Promise<void> {
  await tapSettled();
  if (stillWanted()) await Sharing.shareAsync(uri, options);
}
