import type { ChatFindableSetting } from '#domain/entities/shared-conversation.entity';

/**
 * Whether people at other chapters can find someone, as that person reads it
 * (`spec/behavior/chat/between-chapters.md`).
 */
export interface FindableView {
  on: boolean;
  /** Empty while nobody can find them, whatever `on` says. */
  schools: string[];
  /** Officers can find them either way. */
  officer: boolean;
}

/** Null when they aren't offered it. */
export function findableView(
  setting: ChatFindableSetting | null,
): FindableView | null {
  if (!setting?.offered) return null;
  return {
    on: setting.findable,
    schools: setting.schools,
    officer: setting.officer,
  };
}
