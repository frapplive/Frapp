import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { StyleSheet, View } from "react-native";
import {
  PHONE_DOWNLOAD_LABEL,
  RESOURCES_WORDS,
  useFreshMessageAttachments,
  useMessageAttachments,
} from "@repo/hooks";
import { failureLine } from "@repo/hooks/error-copy";
import { useHeldLink } from "@repo/hooks/held-link";
import { size } from "@repo/theme/phone";
import { BarTeller, useWayBack } from "@repo/ui/phone/bar-host";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { errorToast } from "@repo/ui/phone/toast";
import { shareNamedFile } from "@/lib/more/document-file";
import { FILE_NAME_LINES, FileFrame } from "../resources/file-frame";
import { useLinkRecord } from "../resources/opening-record";
import { FileSkeleton, PdfFile } from "../resources/pdf-file";
import { Header } from "../ui/header";

/**
 * A message's PDF, read on the phone in the viewer Documents uses: its name on
 * top, and in the bar the page being read and Save or share. A PDF never opens
 * in the in-app browser, whose bar would show the storage service's address.
 * `openChatFile` decides which files come here.
 */
export function ChatFileScreen({
  channelId,
  messageId,
  fileId,
}: {
  channelId: string;
  messageId: string;
  fileId: string;
}) {
  const query = useMessageAttachments(channelId, messageId, true);
  const file = query.data?.find(({ id }) => id === fileId) ?? null;
  const { url, attempt, retry } = useHeldLink(
    query,
    file?.download_url ?? null,
  );
  const failed = query.isError && !query.data;
  const gone = query.data !== undefined && !file;
  useLinkRecord(url ? "here" : failed || gone ? "failed" : "coming", {
    from: "chat",
    type: "pdf",
  });
  const back = useWayBack({});
  const [reading, setReading] = useState<{
    page: number;
    pages: number;
  } | null>(null);

  // A share that lands after the file is closed presents nothing.
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);
  const [sharing, setSharing] = useState(false);
  const { mutateAsync: readAgain } = useFreshMessageAttachments(
    channelId,
    messageId,
  );
  const freshUrl = useCallback(
    async () =>
      (await readAgain()).find(({ id }) => id === fileId)?.download_url ?? null,
    [readAgain, fileId],
  );
  const share = useCallback(async () => {
    setSharing(true);
    let failed: string | null = RESOURCES_WORDS.cantDownload;
    try {
      // A fresh link: the one it opened with lasts an hour.
      const now = (await readAgain()).find(({ id }) => id === fileId);
      const shared =
        now !== undefined &&
        (await shareNamedFile(
          {
            key: now.id,
            url: now.download_url,
            fileName: now.filename,
            contentType: now.content_type ?? "",
          },
          () => open.current,
        ));
      if (shared) failed = null;
    } catch (error) {
      failed = failureLine(error, RESOURCES_WORDS.cantDownload);
    }
    if (!open.current) return;
    setSharing(false);
    if (failed) {
      errorToast({ line: failed, track: "chat-file: cant download" });
    }
  }, [readAgain, fileId]);

  let body: ReactNode;
  if (url) {
    body = (
      <PdfFile
        key={attempt}
        docId={fileId}
        from="chat"
        url={url}
        freshUrl={freshUrl}
        onPage={setReading}
        onRetry={retry}
      />
    );
  } else if (failed) {
    body = (
      <View style={styles.failed}>
        <ErrorCard
          title={RESOURCES_WORDS.cantShowFile}
          error={query.error}
          retrying={query.isFetching}
          onRetry={retry}
        />
      </View>
    );
  } else if (gone) {
    body = <EmptyLine line={RESOURCES_WORDS.noSuchFile} />;
  } else {
    body = <FileSkeleton />;
  }

  return (
    <FileFrame
      back={back}
      header={<Header title={file?.filename} titleLines={FILE_NAME_LINES} />}
    >
      {body}
      <BarTeller
        bar={{
          fact: reading
            ? { title: RESOURCES_WORDS.pageOf(reading.page, reading.pages) }
            : null,
          main: file
            ? {
                label: PHONE_DOWNLOAD_LABEL,
                symbol: "share",
                pending: sharing,
                onPress: () => void share(),
              }
            : null,
        }}
      />
    </FileFrame>
  );
}

const styles = StyleSheet.create({
  failed: { paddingTop: size.screenInset },
});
