"use client";

import { useQueryClient } from "@tanstack/react-query";
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type DragEvent,
  type ReactNode,
} from "react";
import {
  BACKWORK_UPLOAD_WORDS as W,
  RESOURCES_WORDS,
  backworkCourseKey,
  backworkUploadCourse,
  backworkViewer,
  useBackworkUpload,
  useFrappClient,
  useMyPermissions,
  type BackworkCourseFields,
} from "@repo/hooks";
import {
  CONTROL_WORDS,
  WEB_ADDRESS_PARAMS,
  acceptAttribute,
} from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { Dialog } from "@repo/ui/web/dialog";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { IconButton } from "@repo/ui/web/icon-button";
import { Menu, type MenuEntry } from "@repo/ui/web/menu";
import { useRouter, useSearchParams } from "@repo/ui/web/page-move";
import { SectionHeader } from "@repo/ui/web/section-header";
import { Skeleton, SkeletonRow } from "@repo/ui/web/skeleton";
import { tellNoticeAs } from "@repo/ui/web/toast";
import { useAuthUserId } from "@/lib/auth/use-auth-user-id";
import { sortPicked } from "@/lib/backwork-upload/device";
import { backworkSession } from "@/lib/backwork-upload/session";
import {
  collectFromDrop,
  collectFromList,
  type CollectedFiles,
} from "@/lib/bulk-upload/collect-files";
import { useChapterStore } from "@/lib/stores/chapter-store";
import { usePaidWriteHold } from "../../chat/chapter-modules";
import { PLACE_PATHS, shellPage } from "../../shell/pages";
import { placeBefore } from "../../shell/screen-history";
import { useAddress } from "../../shell/use-address";
import { useShellAccess } from "../../shell/use-shell-access";
import { Pane, PaneBody } from "../../ui/pane";
import { useOwnPane, usePaneFrame } from "../../ui/pane-frame";
import { PaneHeader } from "../../ui/pane-header";
import {
  BACKWORK_UPLOAD_PATH,
  BACKWORK_VIEW_PATH,
  backworkClassPath,
} from "./backwork-paths";
import { UploadFile } from "./upload-file";
import { UploadList } from "./upload-list";

const FILE_PARAM = WEB_ADDRESS_PARAMS.backworkUpload.file;
const tell = tellNoticeAs("backwork-upload-page");

type Back = { to: string; onBack: () => void };

/** Who may upload, over the upload itself. */
export function BackworkUploadPage() {
  const chapterId = useChapterStore((s) => s.activeChapterId);
  const userId = useAuthUserId();
  const { access } = useShellAccess();
  const permissionsRead = useMyPermissions();
  const { closeTo } = useAddress();
  const params = useSearchParams();
  // The class it was opened from: filled in for what is added.
  const course = backworkUploadCourse((name) => params.get(name));
  const opener = useOpener(backworkCourseKey(course));
  const back = { to: opener.name, onBack: () => closeTo(opener.address) };

  let instead: ReactNode = null;
  if (!chapterId) instead = <EmptyLine line={W.noChapter} />;
  else if (!access.permissions && permissionsRead.isError) {
    // Offline or refused: say so with Try again, never an endless skeleton.
    instead = (
      <ErrorCard
        title={W.cantCheckRole}
        error={permissionsRead.error}
        retrying={permissionsRead.isFetching}
        onRetry={() => void permissionsRead.refetch()}
      />
    );
  } else if (!access.permissions || !userId) instead = <Loading />;
  else if (!backworkViewer(access.permissions).uploads) {
    instead = <EmptyLine line={W.noRole} />;
  }
  if (instead || !chapterId || !userId) {
    return (
      <Pane>
        <PaneHeader title={shellPage(BACKWORK_UPLOAD_PATH).title} back={back} />
        <PaneBody>{instead}</PaneBody>
      </Pane>
    );
  }
  return (
    <Workspace
      // A batch never carries over to another chapter, or to whoever signs in
      // next in this tab.
      key={`${userId}:${chapterId}`}
      userId={userId}
      chapterId={chapterId}
      course={course}
      back={back}
    />
  );
}

/**
 * Where it was opened from: a class, Resources' own page by the plus there,
 * or Backwork, which a link goes back to as well.
 */
function useOpener(classKey: string | null) {
  const [before] = useState(placeBefore);
  if (classKey) return { name: classKey, address: backworkClassPath(classKey) };
  return before === PLACE_PATHS.resources
    ? { name: RESOURCES_WORDS.resources, address: before }
    : { name: W.back, address: BACKWORK_VIEW_PATH };
}

const Loading = () => (
  <Skeleton label={W.title}>
    <SkeletonRow lead="thing" />
    <SkeletonRow lead="thing" />
  </Skeleton>
);

/** A press of an arrow in these moves their own cursor or choice. */
const OWNS_ARROWS =
  "input, textarea, [contenteditable], [role=listbox], [role=menu], [role=dialog]";

/**
 * The open file's pages in the middle, and every file beside them
 * (`spec/behavior/backwork.md` § Sorting an upload). In a narrow window the
 * list comes first, and a file opens over it.
 *
 * Borrowed: Air's and Dropbox's upload review (details set for the whole
 * upload, then the files that need one), and Copilot Money's guesses (a
 * dashed pill, and a check to agree).
 */
function Workspace({
  userId,
  chapterId,
  course,
  back,
}: {
  userId: string;
  chapterId: string;
  /** The class it was opened from, or null. */
  course: BackworkCourseFields | null;
  back: Back;
}) {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const [session] = useState(() =>
    backworkSession({ userId, chapterId, client, queryClient }),
  );
  const { batch, device, setOnScreen } = session;
  const frame = usePaneFrame();
  const onScreen = frame?.spot !== "hidden";
  useEffect(() => {
    if (!onScreen) return;
    setOnScreen(true);
    return () => setOnScreen(false);
  }, [onScreen, setOnScreen]);

  const router = useRouter();
  const address = useAddress();
  const { access } = useShellAccess();
  const { hold } = usePaidWriteHold();
  const upload = useBackworkUpload({
    batch,
    access,
    tell,
    onSeeThem: (classKey) =>
      router.push(classKey ? backworkClassPath(classKey) : BACKWORK_VIEW_PATH),
  });
  const { view, drafts } = upload;
  const { order, total } = view;
  const listed = total > 0 || view.notAdded.length > 0;
  // The files are this page's own pane. Something opened from the page takes
  // their place, and with no room a file opens over them.
  const place = useOwnPane(listed || drafts.isPending ? "files" : null);
  const wide = place !== "over";

  const asked = useSearchParams().get(FILE_PARAM);
  // Beside the list something is always open. It stays open as sorting moves
  // the files around it, so it is held here as well as in the address.
  const [kept, setKept] = useState<string | null>(null);
  const named = order.find(
    ({ id, draftId }) => asked !== null && (id === asked || draftId === asked),
  );
  const open =
    named ??
    (wide ? (order.find(({ id }) => id === kept) ?? order[0]) : undefined);
  if (open && open.id !== kept) setKept(open.id);
  const at = open ? order.indexOf(open) : -1;
  const row = open
    ? [
        ...view.check,
        ...view.groups.flatMap(({ sections }) =>
          sections.flatMap(({ rows }) => rows),
        ),
      ].find(({ item }) => item === open)
    : undefined;

  const show = (id: string) => {
    const item = order.find((one) => one.id === id);
    // A draft's own id, which a reload still finds.
    const file = item?.draftId ?? id;
    if (wide || named) address.replace({ [FILE_PARAM]: file });
    else address.push({ [FILE_PARAM]: file });
  };
  const closeFile = () => address.close([FILE_PARAM]);
  const step = (by: number) => {
    if (at === -1 || total < 2) return;
    show(order[(at + by + total) % total]!.id);
  };
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    // What was opened over this page has the keys.
    if (frame && !frame.top) return;
    if (event.defaultPrevented || event.metaKey || event.ctrlKey) return;
    if (event.altKey || event.shiftKey) return;
    if (event.target instanceof Element && event.target.closest(OWNS_ARROWS)) {
      return;
    }
    if (event.key === "ArrowLeft") step(-1);
    else if (event.key === "ArrowRight") step(1);
    else return;
    event.preventDefault();
  });
  useEffect(() => {
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const looked = (id: string) => {
    const from = view.check.findIndex(({ item }) => item.id === id);
    const next =
      view.check[from + 1] ?? view.check.find(({ item }) => item.id !== id);
    batch.looked(id);
    if (next) show(next.item.id);
  };
  // Asked first, because nothing brings back what was covered and set on them.
  const [leavingIds, setLeavingIds] = useState<readonly string[]>([]);
  const [askingRemove, setAskingRemove] = useState(false);
  const removal = (ids: readonly string[]): MenuEntry => ({
    label: W.remove,
    icon: "delete",
    danger: true,
    onSelect: () => {
      setLeavingIds(ids);
      setAskingRemove(true);
    },
  });
  const removeAsked = () => {
    setAskingRemove(false);
    upload.pick(leavingIds, false);
    if (!wide && named && leavingIds.includes(named.id)) closeFile();
    for (const id of leavingIds) batch.remove(id);
  };
  const removeDialog = (
    <Dialog
      open={askingRemove}
      onOpenChange={setAskingRemove}
      title={W.removeTitle(leavingIds.length)}
      track="Backwork upload: remove files"
      line={W.removeLine}
      actions={
        <>
          <Button
            label={CONTROL_WORDS.cancel}
            size="small"
            onClick={() => setAskingRemove(false)}
          />
          <Button
            label={W.remove}
            size="small"
            variant="danger"
            onClick={removeAsked}
          />
        </>
      }
    />
  );

  const pickFiles = useRef<HTMLInputElement>(null);
  const pickFolder = useRef<HTMLInputElement>(null);
  const add = (collected: CollectedFiles) => {
    const { files, turnedAway } = sortPicked(collected);
    batch.add(files, course, turnedAway);
  };
  const addPicked = (input: HTMLInputElement) => {
    if (input.files) add(collectFromList(Array.from(input.files)));
    input.value = "";
  };
  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    if (hold) return;
    // It takes the entries before its first await, while the browser still
    // holds them.
    void collectFromDrop(event.dataTransfer.items).then(add);
  };
  const drops = {
    onDragOver: (event: DragEvent) => event.preventDefault(),
    onDrop,
  };

  const inputs = (
    <>
      <input
        ref={pickFiles}
        type="file"
        accept={acceptAttribute("backwork")}
        multiple
        hidden
        data-testid="backwork-file-input"
        onChange={(event) => addPicked(event.currentTarget)}
      />
      <input
        ref={(input) => {
          pickFolder.current = input;
          // Not one of React's attributes.
          input?.setAttribute("webkitdirectory", "");
        }}
        type="file"
        multiple
        hidden
        data-testid="backwork-folder-input"
        onChange={(event) => addPicked(event.currentTarget)}
      />
    </>
  );
  const plus = (
    <Menu
      label={W.addFiles}
      disabled={Boolean(hold)}
      trigger={
        <IconButton symbol="plus" label={W.addFiles} disabled={Boolean(hold)} />
      }
      entries={[
        {
          label: W.addFiles,
          icon: "document",
          onSelect: () => pickFiles.current?.click(),
        },
        {
          label: W.addFolder,
          icon: "folder",
          onSelect: () => pickFolder.current?.click(),
        },
      ]}
    />
  );
  const publish = (
    <Button
      label={W.publish(view.ready.length)}
      track="Publish backwork"
      variant="main"
      pending={upload.publishing}
      unmet={hold ?? upload.unmet}
      onClick={upload.publish}
    />
  );
  const list = (
    <UploadList
      upload={upload}
      batch={batch}
      openId={wide ? (open?.id ?? null) : null}
      onOpen={show}
      removal={removal}
    />
  );
  const empty = drafts.isPending ? (
    <Loading />
  ) : (
    <>
      {drafts.isError ? (
        <ErrorCard
          title={W.cantLoadDrafts}
          error={drafts.error}
          retrying={drafts.isFetching}
          onRetry={() => void drafts.refetch()}
        />
      ) : null}
      <div className="fr:flex fr:flex-col fr:items-center fr:gap-4 fr:pt-16 fr:text-center">
        <h2 className="fr:m-0 fr:text-display">{W.dropHere}</h2>
        <div className="fr:flex fr:gap-2">
          <Button
            label={W.chooseFiles}
            unmet={hold}
            onClick={() => pickFiles.current?.click()}
          />
          <Button
            label={W.addFolder}
            unmet={hold}
            onClick={() => pickFolder.current?.click()}
          />
        </div>
      </div>
    </>
  );
  const arrows =
    open && total > 1 ? (
      <div className="fr:flex fr:items-center fr:gap-1">
        <IconButton
          symbol="back"
          label={W.previousFile}
          onClick={() => step(-1)}
        />
        <span className="fr:text-label fr:whitespace-nowrap fr:text-text-muted">
          {W.place(at + 1, total)}
        </span>
        <IconButton symbol="open" label={W.nextFile} onClick={() => step(1)} />
      </div>
    ) : undefined;
  const file = row ? (
    <UploadFile
      row={row}
      upload={upload}
      batch={batch}
      device={device}
      beside={wide}
      onLooked={() => looked(row.item.id)}
      removal={removal([row.item.id])}
    />
  ) : null;

  if (!wide) {
    return (
      <Pane {...drops}>
        {file ? (
          <PaneHeader
            title={row!.title}
            back={{ to: W.files(total), onBack: closeFile }}
            panes={arrows}
          />
        ) : (
          <PaneHeader
            title={W.title}
            back={back}
            action={total > 0 ? publish : undefined}
          />
        )}
        {file ?? (
          <PaneBody>
            {total === 0 ? (
              empty
            ) : (
              <SectionHeader
                title={W.files(total)}
                size="title"
                action={plus}
              />
            )}
            {list}
          </PaneBody>
        )}
        {inputs}
        {removeDialog}
      </Pane>
    );
  }
  return (
    <>
      <Pane {...drops}>
        <PaneHeader
          title={W.title}
          back={back}
          panes={arrows}
          action={total > 0 ? publish : undefined}
        />
        {file ?? <PaneBody>{empty}</PaneBody>}
        {inputs}
        {removeDialog}
      </Pane>
      {listed && place === "beside" ? (
        <Pane width="side" aria-label={W.files(total)} {...drops}>
          <PaneHeader compact title={W.files(total)} panes={plus} />
          <PaneBody>{list}</PaneBody>
        </Pane>
      ) : null}
    </>
  );
}
