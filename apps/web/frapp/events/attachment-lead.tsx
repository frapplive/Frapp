import { LINK_KIND_SYMBOLS } from "@repo/hooks";
import type { FileKind } from "@repo/hooks/document-library";
import type { FrappLinkKind } from "@repo/validation";
import { FileLead } from "../resources/resource-rows";
import { Face } from "@repo/ui/web/face";

/** What an attachment is, on a tile: a file by its own kind, as Resources. */
export function AttachmentLead({
  kind,
  file,
  size = "base",
}: {
  kind: FrappLinkKind;
  file: FileKind | null;
  /** `small` in a line of controls, where a file is its symbol. */
  size?: "small" | "base";
}) {
  return file && size === "base" ? (
    <FileLead kind={file} />
  ) : (
    <span aria-hidden="true" className="fr:flex fr:shrink-0">
      <Face
        name={null}
        shape="thing"
        size={size}
        symbol={LINK_KIND_SYMBOLS[kind]}
      />
    </span>
  );
}
