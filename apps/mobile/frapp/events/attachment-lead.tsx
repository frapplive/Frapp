import type { FileKind } from "@repo/hooks/document-library";
import type { FrappLinkKind } from "@repo/validation";
import { FILE_KIND_SYMBOLS } from "../resources/resource-rows";
import { Face } from "../ui/face";
import type { SymbolName } from "../ui/symbol";

/** Each kind's symbol; web's `attachment-lead.tsx` draws the same. */
const KIND_SYMBOLS: Record<FrappLinkKind, SymbolName> = {
  link: "link",
  document: "document",
  minutes: "minutes",
  event: "event",
  message: "message",
};

/** What an attachment is, on a tile: a file by its own kind, as Resources. */
export function AttachmentLead({
  kind,
  file,
}: {
  kind: FrappLinkKind;
  file: FileKind | null;
}) {
  return (
    <Face
      name={null}
      shape="thing"
      size="medium"
      symbol={file ? FILE_KIND_SYMBOLS[file] : KIND_SYMBOLS[kind]}
    />
  );
}
