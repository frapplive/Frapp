import { useState, type ReactNode } from "react";
import { router } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  BACKWORK_DETAIL_WORDS,
  BACKWORK_UPLOAD_WORDS as W,
  backworkViewer,
  useBackworkUpload,
  useFrappClient,
  useMyPermissions,
  type BackworkPill,
  type BackworkUploadRow,
} from "@repo/hooks";
import type { BackworkBatch } from "@repo/hooks/backwork-batch";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import type { MenuEntry } from "@repo/ui/phone/menu";
import { Picker, type PickerSize } from "@repo/ui/phone/picker";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";
import { tellNoticeAs } from "@repo/ui/phone/toast";
import { ask } from "@/lib/ask";
import { useAuthSession } from "@/lib/auth-session";
import type { PhoneFile } from "@/lib/backwork/device";
import { backworkSession } from "@/lib/backwork/session";
import { asRoute } from "@/lib/href";
import { backworkPath } from "../shell/places";
import { useShellAccess } from "../shell/use-shell-access";
import { Header } from "../ui/header";
import { Screen } from "../ui/screen";

/** What the upload's two screens share: who may, the upload, and its pills. */
export type UploadRow = BackworkUploadRow<PhoneFile>;
export type Upload = ReturnType<typeof useBackworkUpload<PhoneFile>>;

type Whose = { userId: string; chapterId: string };

/** Draws `children` for whoever may upload, and says why to anyone else. */
export function BackworkUploadGate({
  children,
}: {
  children: (whose: Whose) => ReactNode;
}) {
  const { userId, chapterId } = useAuthSession();
  const { access } = useShellAccess();
  const read = useMyPermissions();
  let instead: ReactNode;
  if (!chapterId) instead = <EmptyLine line={W.noChapter} />;
  else if (!access.permissions && read.isError) {
    instead = (
      <ErrorCard
        title={W.cantCheckRole}
        error={read.error}
        retrying={read.isFetching}
        onRetry={() => void read.refetch()}
      />
    );
  } else if (!access.permissions || !userId) instead = <UploadLoading />;
  else if (!backworkViewer(access.permissions).uploads) {
    instead = <EmptyLine line={W.noRole} />;
  } else {
    return children({ userId, chapterId });
  }
  return <Screen header={<Header title={W.title} />}>{instead}</Screen>;
}

export const UploadLoading = () => (
  <Skeleton label={W.title}>
    <SkeletonRow lead="thing" />
    <SkeletonRow lead="thing" />
  </Skeleton>
);

const tell = tellNoticeAs("backwork-upload");

/** This account and chapter's upload, as a screen draws it. */
export function useUpload(whose: Whose) {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const { access } = useShellAccess();
  const [session] = useState(() =>
    backworkSession({ ...whose, client, queryClient }),
  );
  const upload = useBackworkUpload({
    batch: session.batch,
    access,
    tell,
    onSeeThem: (classKey) =>
      router.dismissTo(asRoute(backworkPath(classKey ?? undefined))),
  });
  return { ...session, upload };
}

/** One detail of a file, or of a run of them. */
export function DetailPill({
  pill: { detail, onPick, ...pill },
  size = "small",
}: {
  pill: BackworkPill;
  size?: PickerSize;
}) {
  const { label, add, search } = BACKWORK_DETAIL_WORDS[detail];
  return (
    <Picker
      {...pill}
      label={label}
      placeholder={add}
      search={search}
      size={size}
      onChange={onPick}
    />
  );
}

/** A file's pill for a detail, with what its row asks of it. */
export const rowPill =
  (upload: Upload, row: UploadRow) =>
  (detail: BackworkPill["detail"]): BackworkPill =>
    upload.filePill(
      row.item,
      detail,
      row.doubts.find((doubt) => doubt.detail === detail)?.value ?? undefined,
    );

/**
 * Takes files off the page, and out of the drafts they were saved as. Asked
 * first, because nothing brings back what was covered and set on them.
 */
export const removal = (
  batch: BackworkBatch<PhoneFile>,
  ids: readonly string[],
  onRemoved?: () => void,
): MenuEntry => ({
  label: W.remove,
  icon: "delete",
  danger: true,
  onSelect: async () => {
    const yes = await ask({
      title: W.removeTitle(ids.length),
      body: W.removeLine,
      confirmLabel: W.remove,
      destructive: true,
    });
    if (!yes) return;
    onRemoved?.();
    for (const id of ids) batch.remove(id);
  },
});
