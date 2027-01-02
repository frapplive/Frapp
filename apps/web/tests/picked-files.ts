import { file } from "@repo/chat-core/test/staged-file";
import { type FileOwn, stagedFiles } from "@/lib/chat/staged-files";

/** Picks files into a message box, each going up until the test settles it. */
export function pickInto(
  box: string,
  ...picked: [name: string, contentType: string][]
) {
  const files = picked.map(([name]) => file<FileOwn>(name));
  stagedFiles.stage(
    box,
    picked.map(([filename, contentType], index) => ({
      filename,
      contentType,
      byteSize: 2048,
      previewUrl: contentType.startsWith("application/")
        ? null
        : `blob:${filename}`,
      seconds: contentType.startsWith("video/") ? 42 : null,
      upload: files[index]!.upload,
      cancel: files[index]!.cancel,
    })),
  );
  return files;
}
