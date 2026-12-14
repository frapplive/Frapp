/**
 * One of a chapter's pledge classes (`chapter_pledge_classes`, #3939).
 *
 * `position` orders the chapter's list, lowest first, which is oldest first.
 * The name is the chapter's own and carries no order (Greek letters don't sort
 * alphabetically). What a chapter calls a class is its `class` vocabulary
 * term; this row is the same thing under any name.
 */
export interface PledgeClass {
  id: string;
  chapter_id: string;
  name: string;
  position: number;
  created_at: string;
  updated_at: string;
}

/**
 * A `chapter_pledge_classes` row as the table holds it: the class and its own
 * channel (#6561), opened on its first join through a bid. Kept off
 * {@link PledgeClass}, which the class routes return.
 */
export type PledgeClassRow = PledgeClass & {
  channel_id: string | null;
};

/** One member's class and order number, as an officer sets them together. */
export type PledgeClassAssignment = {
  member_id: string;
  pledge_class_id: string | null;
  order_number: number | null;
};

/** One class's members in their new order, first place first (#6529). */
export type ClassMemberOrder = {
  class_id: string;
  member_ids: string[];
};
