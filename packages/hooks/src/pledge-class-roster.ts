import type { FraternalOrderMember } from "./fraternal-order";

/*
 * The roster reads behind the pledge class tools (#6029): the new-look
 * Settings class page and the Directory's order view (#6529) count a class's
 * members the same way on both apps.
 */

/** A roster member as these pages read one. */
export type ClassMember = FraternalOrderMember & {
  id: string;
  pledge_class_id: string | null;
  order_number: number | null;
};

/** How many members each class holds, by class id. */
export function classMemberCounts(
  members: readonly { pledge_class_id?: string | null }[],
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const member of members) {
    const id = member.pledge_class_id;
    if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return counts;
}
