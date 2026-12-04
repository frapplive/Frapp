/**
 * The console's mark as pictures made of dots, for the places that cannot
 * draw the SVG (`TAB_ICON` in http/pages.ts): a browser or a crawler asking for
 * `/favicon.ico`, and an MCP client showing the server in a list. They are
 * that same SVG drawn at 48 and 192 dots, kept here as text so the server
 * needs no file beside it. When the mark changes, draw them again.
 */

const PNG_48 =
  "iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAYAAABXAvmHAAAD6ElEQVR42tWZX2xTZRjGn+dbt5NtjKGjf5Zpsm5swuRCE2Km6AWjsm6GBO8MWfiTaEIMmSLK" +
  "BeNCjUO9UzFRo1FClnApCbFryTpJgBgJRhPjRraObVGzljKFua1rV87rxdigrPQPsJ5znrue0zbP73zP+37n+z4iB/3pb300LsltJF4UYRMh1QDtIMrwMCSY" +
  "BeWqCMOE/EHyTDGK+h73Bv7J9lNmuhk9v7liarr0fYHsJ2hDASWQJIHPdH36vYb2n6fyAhABR/wtu0l+BNAJIyUSJuWQu7W/h4TkBBDq9bxDyscACVNIBMCB" +
  "em/w04wAIlAjAc93BHbBnPqkrrXvIAl98YK68+6VgKfTxOYB4M0rAU9n2hEY8W/1QBgAU6FMJ4HOIr2tblv/mSWAYV+bplRi3PCCzV0TSkvWubecnVMAoDh/" +
  "wELmAaBaj9v23VED8gasp0MAwFGfp1lX+MmCAFA6nlW6kh2wqHQlO5QIm60KIMJmRYjLqgCEuBTIvAB0XTA8PgsRMQEBXTYAlbl+fyaWxO6uAQyNxbDeXYZj" +
  "hxvhrNKMRKjMa9btOR3G0FgMAHB5dBa7Dg8gMhk3thM90HQYTRgOkRdAx3YXahzaMoi9RwYNg8gLoLzUhuPdG1BtL0m5/lckbthI5B0hZ5WGE0eblkEYFaf7" +
  "qgEzQdx3ES9C3KsmZmJJ83chZ5V2z5o46YuYH2BxuV25ypZmmi/MfsAD7fVEJuPYe2QQf19NzXyNQ8Mr7Q5zA0QmF1rnRDSRulSyl+B49waUl9rMG6FM5k8c" +
  "bSro+5Gysvm8IzQTS2JP1+Ay8zWOhW6UzvyH34zBf/4a/p26mfG/tRLiuacq8e7rdXhkdfHKjEDP6fCygl3MfDrzQ6MzOOmLZDUPAPGE4MeL1xG4MFm4NroS" +
  "sZGVrIGO7S484V44EljvLstqvtFdjp3tTqypyJ5UrYRoeWYNvJur8luUhXo9cyRyfoS6LgiNz6Khtgw0fvP6hiIknNeQKaLRXW4G84BIWIEMw6ISMKwg8puF" +
  "t1UuK0WcsiqAIk6p2scm+gHcsFx8BFO1a68HFTcOJAD50nLxoXzBTb/MKwBYvWquWwRRCz39aIV284Olicz+/IX/VJHeAbl9eGbi1qOTstOx5ex0ykx868yp" +
  "ywKt52C9N9h3++NdCvm3fk3wVZNm56v6tuC+jO9C67zB1wh5+9bhsmmcE7L/bvNpR2BpJHpbXgZ4jGSNwebHROStdW3936dPVBaFelv2AOwk+XRhn7n8SsXP" +
  "61v7vs1cEjlq2PeCnSx+ieQmEW4E5EmSax+S2WskBgD8LiKXROZ/aGg/l1Nb/x8O0ZQqKlLH9AAAAABJRU5ErkJggg==";

const PNG_192 =
  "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";

/** How wide and tall `MARK_PNG` is, in dots. */
export const MARK_PNG_SIZE = 192;
export const MARK_PNG = Buffer.from(PNG_192, "base64");

/** An `.ico` holding one picture: the six-byte header, one sixteen-byte entry, then the PNG as it is. */
function icoOf(png: Buffer, size: number): Buffer {
  const head = Buffer.alloc(22);
  head.writeUInt16LE(1, 2); // an icon, not a cursor
  head.writeUInt16LE(1, 4); // one picture
  head.writeUInt8(size, 6);
  head.writeUInt8(size, 7);
  head.writeUInt16LE(1, 10); // colour planes
  head.writeUInt16LE(32, 12); // bits a dot
  head.writeUInt32LE(png.length, 14);
  head.writeUInt32LE(head.length, 18); // where the picture starts
  return Buffer.concat([head, png]);
}

export const MARK_ICO = icoOf(Buffer.from(PNG_48, "base64"), 48);
