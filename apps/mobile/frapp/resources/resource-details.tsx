import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import {
  RESOURCES_WORDS,
  useResourceFile,
  useResourcesData,
  type ResourceDocumentRow,
  type ResourcesIndex,
} from "@repo/hooks";
import { space } from "@repo/theme/phone";
import { Sheet } from "@repo/ui/phone/sheet";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonLine } from "@repo/ui/phone/skeleton";
import { FileFacts } from "./file-facts";

/**
 * A file's Details (R4Menus' row; no board draws it): web's
 * `resources/resource-details.tsx` as a short sheet, its facts one to a
 * line, as Google Drive's and Dropbox's phone apps list them.
 */
export function ResourceDetails({
  doc,
  index,
  onClose,
}: {
  doc: ResourceDocumentRow | null;
  index: ResourcesIndex | null;
  onClose: () => void;
}) {
  return (
    <DetailsSheet
      open={doc !== null}
      title={doc?.title ?? RESOURCES_WORDS.details}
      onClose={onClose}
    >
      {doc && index ? (
        <FileFacts doc={doc} index={index} onLeave={onClose} />
      ) : null}
    </DetailsSheet>
  );
}

/**
 * The same Details for a file named somewhere else (an event's attachment):
 * Resources is read once it is open, never with the screen.
 */
export function FileDetails({
  id,
  title,
  onClose,
}: {
  id: string;
  title: string;
  onClose: () => void;
}) {
  const data = useResourcesData();
  const { doc, waiting, failed: unread } = useResourceFile(id, data.index);
  const failed = data.failed ? data : unread;
  return (
    <DetailsSheet open title={doc?.title ?? title} onClose={onClose}>
      {failed ? (
        <ErrorCard
          title={
            data.failed
              ? RESOURCES_WORDS.cantLoad
              : RESOURCES_WORDS.cantShowFile
          }
          error={failed.error}
          retrying={failed.retrying}
          onRetry={failed.retry}
        />
      ) : !data.index || waiting ? (
        <Skeleton label={RESOURCES_WORDS.loadingDetails}>
          <View style={styles.waiting}>
            <SkeletonLine />
            <SkeletonLine />
            <SkeletonLine />
          </View>
        </Skeleton>
      ) : doc ? (
        <FileFacts doc={doc} index={data.index} onLeave={onClose} />
      ) : (
        <EmptyLine line={RESOURCES_WORDS.noSuchFile} />
      )}
    </DetailsSheet>
  );
}

function DetailsSheet({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Sheet
      track="resource-details: doc title"
      open={open}
      onClose={onClose}
      title={title}
      height="fit"
    >
      <View style={styles.body}>{children}</View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { paddingBottom: space[4] },
  waiting: { gap: space[4] },
});
