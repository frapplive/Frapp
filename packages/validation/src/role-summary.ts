/** "1 person", "4 people", "No one". */
export function peopleCountLabel(count: number): string {
  if (count <= 0) return "No one";
  return count === 1 ? "1 person" : `${count} people`;
}
