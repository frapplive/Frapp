"use client";

import { NodeViewWrapper, type ReactNodeViewProps } from "@tiptap/react";
import { TaskMentionChip } from "./task-mention-chip";

/**
 * The task node as the composer and the inline editor draw it (#6485): the
 * timeline's chip (`TaskMentionChip`) without its facts or link, so a task
 * reads the same while it is written and once it is sent, as an `@` chip does
 * (`components.md` §11).
 */
export function TaskMentionNodeView({ node }: ReactNodeViewProps) {
  const id: unknown = node.attrs.id;
  const label: unknown = node.attrs.label;
  return (
    <NodeViewWrapper as="span" contentEditable={false}>
      {typeof id === "string" && id ? (
        <TaskMentionChip
          taskId={id}
          interactive={false}
          pickedTitle={typeof label === "string" ? label : null}
        />
      ) : null}
    </NodeViewWrapper>
  );
}
