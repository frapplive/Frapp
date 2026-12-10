"use client";

import { ChevronRight, Hash, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import {
  CATEGORY_NAME_MAX,
  CHAPTER_CHANNELS_WORDS as WORDS,
  CHAPTER_CHAT_WORDS,
  categoryNameProblem,
  categoryRenameUnmet,
  useCategoryActions,
  useChannelTree,
  useMyPermissions,
  useNewChannelForm,
  type ChapterCategoryRow,
} from "@repo/hooks";
import { CONTROL_WORDS, canCreateChannel } from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Field, TextField } from "../ui/field";
import { Picker } from "../ui/picker";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { AddLine, Sortable } from "../ui/sortable";
import { ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { Switch } from "../ui/switch";
import { toast } from "../ui/toast";

/**
 * Settings › Chapter › Chat › Channels (3F7, #7449): New channel, the
 * chapter's categories (add, rename, delete, drag to arrange), then every
 * channel under its category, each opening its own settings where they are
 * today (R12 rule 3: a setting about one thing stays on that thing). It
 * replaces Chat admin's Channels group (`chat-admin-page.tsx`).
 *
 * The phone's view is `apps/mobile/frapp/settings/chapter-channels.tsx`:
 * the same sections, words and order; the model is `@repo/hooks`'
 * `chapter-channels.ts`.
 */
export function ChannelsView({
  channelHref,
}: {
  /** A channel's own settings, where they are today. */
  channelHref: (channelId: string) => string;
}) {
  const tree = useChannelTree();
  const granted = useMyPermissions().data?.permissions;
  const permissions = Array.isArray(granted) ? (granted as string[]) : [];
  const [creating, setCreating] = useState(false);

  if (!tree.loaded && tree.failed) {
    return (
      <ErrorCard
        title={CHAPTER_CHAT_WORDS.channelsFailed}
        onRetry={tree.retry}
      />
    );
  }
  if (!tree.loaded) {
    return (
      <Skeleton label={CHAPTER_CHAT_WORDS.channels}>
        <Group>
          <SkeletonRow lead="none" size="compact" />
          <SkeletonRow lead="none" size="compact" />
        </Group>
      </Skeleton>
    );
  }
  return (
    <div className="fr:flex fr:flex-col fr:gap-4">
      {canCreateChannel(permissions) ? (
        <Group>
          <Row
            title={WORDS.newChannel}
            lead={
              <Plus
                aria-hidden="true"
                className="fr:size-icon-small fr:text-text-muted"
              />
            }
            onOpen={() => setCreating(true)}
          />
        </Group>
      ) : null}
      <Categories categories={tree.categories} />
      {tree.sections.length === 0 ? (
        <p className="fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted">
          {CHAPTER_CHAT_WORDS.noChannels}
        </p>
      ) : (
        tree.sections.map((section) => (
          <section key={section.key} className="fr:flex fr:flex-col fr:gap-1">
            <SectionHeader
              title={section.title}
              count={section.channels.length}
            />
            {section.channels.length === 0 ? (
              <p className="fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted">
                {CHAPTER_CHAT_WORDS.noChannels}
              </p>
            ) : (
              <Group>
                {section.channels.map((channel) => (
                  <Row
                    key={channel.id}
                    size="compact"
                    lead={
                      <Hash
                        aria-hidden="true"
                        className="fr:size-icon-small fr:text-text-faint"
                      />
                    }
                    title={channel.name}
                    href={channelHref(channel.id)}
                    trailing={
                      <ChevronRight
                        aria-hidden="true"
                        className="fr:size-icon-small fr:text-text-faint"
                      />
                    }
                  />
                ))}
              </Group>
            )}
          </section>
        ))
      )}
      <p className="fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted">
        {CHAPTER_CHAT_WORDS.channelsLine}
      </p>
      <Dialog
        open={creating}
        onOpenChange={setCreating}
        title={WORDS.newChannel}
        line={WORDS.newChannelLine}
      >
        {creating ? (
          <NewChannelForm
            categories={tree.categories}
            onClose={() => setCreating(false)}
          />
        ) : null}
      </Dialog>
    </div>
  );
}

function tell(line: string) {
  toast({ line });
}

/** The categories, in the order Chat shows them: drag to arrange. */
function Categories({
  categories,
}: {
  categories: readonly ChapterCategoryRow[];
}) {
  const { isOffline } = useNetwork();
  const actions = useCategoryActions(categories, tell);
  const [renaming, setRenaming] = useState<ChapterCategoryRow | null>(null);
  const [deleting, setDeleting] = useState<ChapterCategoryRow | null>(null);
  return (
    <section className="fr:flex fr:flex-col fr:gap-1">
      <SectionHeader title={WORDS.categories} count={categories.length} />
      <Sortable
        label={WORDS.categories}
        movable={!isOffline}
        waiting={actions.waiting}
        rows={categories.map((category) => ({
          key: category.id,
          label: category.name,
          title: category.name,
          menu: [
            {
              label: WORDS.rename,
              icon: <Pencil aria-hidden="true" />,
              onSelect: () => setRenaming(category),
              disabled: isOffline,
            },
            {
              label: WORDS.delete,
              icon: <Trash2 aria-hidden="true" />,
              onSelect: () => setDeleting(category),
              danger: true,
              disabled: isOffline,
            },
          ],
        }))}
        onMove={actions.move}
      >
        <AddLine
          label={WORDS.newCategoryLabel}
          placeholder={WORDS.newCategory}
          maxLength={CATEGORY_NAME_MAX}
          disabled={isOffline}
          gripSpace={!isOffline}
          onAdd={actions.create}
        />
      </Sortable>
      <p className="fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted">
        {WORDS.categoriesLine}
      </p>
      <Dialog
        open={renaming !== null}
        onOpenChange={(open) => (open ? undefined : setRenaming(null))}
        title={WORDS.renameTitle}
      >
        {renaming ? (
          <RenameForm
            category={renaming}
            onRename={actions.rename}
            onClose={() => setRenaming(null)}
          />
        ) : null}
      </Dialog>
      <Dialog
        open={deleting !== null}
        onOpenChange={(open) => (open ? undefined : setDeleting(null))}
        title={WORDS.deleteTitle(deleting?.name ?? "")}
        line={WORDS.deleteLine}
        actions={
          <>
            <Button variant="quiet" onClick={() => setDeleting(null)}>
              {CONTROL_WORDS.cancel}
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                const category = deleting;
                setDeleting(null);
                if (category) void actions.remove(category);
              }}
            >
              {WORDS.deleteConfirm}
            </Button>
          </>
        }
      />
    </section>
  );
}

function RenameForm({
  category,
  onRename,
  onClose,
}: {
  category: ChapterCategoryRow;
  onRename: (id: string, name: string) => Promise<boolean>;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(category.name);
  const [sending, setSending] = useState(false);
  const problem = categoryNameProblem(draft);
  const unmet = categoryRenameUnmet(draft, category.name);
  return (
    <form
      className="fr:flex fr:flex-col fr:gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (unmet || sending) return;
        setSending(true);
        void onRename(category.id, draft).then((done) => {
          setSending(false);
          if (done) onClose();
        });
      }}
    >
      <Field label={WORDS.nameField} error={problem}>
        <TextField
          size="base"
          value={draft}
          autoFocus
          onChange={(event) => setDraft(event.target.value)}
        />
      </Field>
      <div className="fr:flex fr:items-center fr:justify-end fr:gap-2">
        <Button variant="quiet" onClick={onClose}>
          {CONTROL_WORDS.cancel}
        </Button>
        <Button type="submit" variant="main" unmet={unmet} pending={sending}>
          {WORDS.save}
        </Button>
      </div>
    </form>
  );
}

function NewChannelForm({
  categories,
  onClose,
}: {
  categories: readonly ChapterCategoryRow[];
  onClose: () => void;
}) {
  const { isOffline } = useNetwork();
  const form = useNewChannelForm({ categories, tell, onDone: onClose });
  return (
    <form
      className="fr:flex fr:flex-col fr:gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        form.save();
      }}
    >
      <Field label={WORDS.channelName} error={form.problem}>
        <TextField
          size="base"
          value={form.name}
          placeholder={WORDS.channelNamePlaceholder}
          autoFocus
          onChange={(event) => form.setName(event.target.value)}
        />
      </Field>
      <Group>
        <Row
          size="compact"
          title={WORDS.category}
          trailing={
            <Picker<string>
              size="chip"
              align="end"
              label={WORDS.category}
              value={form.categoryId}
              options={form.categoryOptions}
              onChange={form.setCategoryId}
            />
          }
        />
        <Row
          size="compact"
          title={WORDS.private}
          meta={WORDS.privateLine}
          trailing={
            <Switch
              label={WORDS.private}
              checked={form.isPrivate}
              onCheckedChange={form.setPrivate}
            />
          }
        />
      </Group>
      <div className="fr:flex fr:items-center fr:justify-end fr:gap-2">
        <Button variant="quiet" onClick={onClose}>
          {CONTROL_WORDS.cancel}
        </Button>
        <Button
          type="submit"
          variant="main"
          unmet={form.unmet ?? (isOffline ? WORDS.offline : null)}
          pending={form.sending}
        >
          {WORDS.create}
        </Button>
      </div>
    </form>
  );
}
