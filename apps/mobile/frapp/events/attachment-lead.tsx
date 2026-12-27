import { LINK_KIND_SYMBOLS } from "@repo/hooks";
import type { FileKind } from "@repo/hooks/document-library";
import type { FrappLinkKind } from "@repo/validation";
import { FileLead } from "../resources/resource-rows";
import { Face } from "@repo/ui/phone/face";

/** What an attachment is, on a tile: a file by its own kind, as Resources. */
export function AttachmentLead({
  kind,
  file,
}: {
  kind: FrappLinkKind;
  file: FileKind | null;
}) {
  return file ? (
    <FileLead kind={file} />
  ) : (
    <Face
      name={null}
      shape="thing"
      size="medium"
      symbol={LINK_KIND_SYMBOLS[kind]}
    />
  );
}
