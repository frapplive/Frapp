/** A page's size in points, across and down. */
export const PORTRAIT = [612, 792] as const;
export const LANDSCAPE = [792, 612] as const;

/**
 * A PDF of `pages` pages, with `bytes` of filling between them as a scan has
 * its pictures, whose list of pages ends in `count`.
 */
export function pdfFile({
  pages,
  bytes,
  count = `/Count ${pages}`,
  size = () => PORTRAIT,
  misplaced,
}: {
  pages: number;
  bytes: number;
  count?: string;
  size?: (page: number) => readonly [number, number];
  /** A page the file says is somewhere it isn't. */
  misplaced?: number;
}): Buffer {
  const objects = ["<</Type/Catalog/Pages 2 0 R>>", ""];
  const kids: string[] = [];
  const filling = `%${"x".repeat(Math.floor(bytes / pages))}\n`;
  for (let page = 1; page <= pages; page += 1) {
    const box = size(page).join(" ");
    objects.push(
      `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${box}]/Contents ${objects.length + 2} 0 R>>`,
      `<</Length ${filling.length}>>stream\n${filling}\nendstream`,
    );
    kids.push(`${objects.length - 1} 0 R`);
  }
  objects[1] = `<</Type/Pages/Kids[${kids.join(" ")}]${count}>>`;
  let text = "%PDF-1.4\n";
  const places = objects.map((object, at) => {
    const place = text.length + (misplaced && at === 2 * misplaced ? 37 : 0);
    text += `${at + 1} 0 obj\n${object}\nendobj\n`;
    return `${String(place).padStart(10, "0")} 00000 n \n`;
  });
  const table = text.length;
  const all = objects.length + 1;
  text += `xref\n0 ${all}\n0000000000 65535 f \n${places.join("")}`;
  text += `trailer<</Size ${all}/Root 1 0 R>>\nstartxref\n${table}\n%%EOF`;
  return Buffer.from(text, "latin1");
}
