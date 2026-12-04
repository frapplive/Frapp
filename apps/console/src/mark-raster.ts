/**
 * The console's mark as pictures made of dots, for the places that cannot
 * draw the SVG (`TAB_ICON` in http/pages.ts): a browser or a crawler asking for
 * `/favicon.ico`, a phone's home screen, and an MCP client showing the server
 * in a list. Kept here as text so the server needs no file beside it.
 *
 * Written by `node apps/console/scripts/draw-mark.mjs`. Do not edit it by
 * hand: when the mark changes, run that again.
 */

/** The sha256 of the `TAB_ICON` these were drawn from. A test compares it with today's. */
export const MARK_DRAWN_FROM = "620021d0f2a2eb0871678af4a48fec1a86d232a5d06cf7c7eb7ed635ac1a6d4d";

const PNG_48 =
  "iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAYAAABXAvmHAAAACXBIWXMAABCcAAAQnAEmzTo0AAACgUlEQVRo3u2aTU8TQRjHR7loCzdNPGJIiB48SoxQajvT" +
  "E1yMQuLRz2Bp5IQhGl8QPgMxMbRN4MChsz0RCCImJoRzd5eANVE+AXhwfJ6hbGraTndZys6QbjJp2nRm/7/u8zzz8i8hPi5RnOhxy5lR22LztkW/Opz+djj7" +
  "41hMnEvDsWBMHNvm9KPD0wm8Jwl7HRQfXIcbvHQsenhuYn1DARBP51DDmcS7nE3CQNULF94IcuCU0099CxeCXIFOr2zO/kYuvtakFk7fiZmZq2rx8AWIw4Iu" +
  "wpvkSl4JAV94q61472nQ16qYF/oDYGjTJ43VBpPFAIBaq/5cHY/VhQ6dNkh87Umkc94kFUmdDx9Kv+Rk55ZY0jTxXiuxEQIkC6YCQEWaAwC6bewT4OwLMTH+" +
  "6/MAAY6DdtxdSWkCQY9IkA7fi0lx/94tEY/1ydetz6ORQwQCyD6/K8WftjsDNyOHCAWgA0TgEELBOkGQoB1QaDOIwf4bYuNTQn8A3SDIWTvqAkHCdG4FgZ9h" +
  "vmgPoILAitUF6IbQZU1io8uoKmxazcY7y4/E+mJC2b7lk/otJSqcimdjt0VvvK+hT7OGK9ygudPRxVxhfsiX8DDVq6PLae0Agm5oLiiEOr+l7FwSyy2l4Zt6" +
  "aRkZe6xCN4n0pEwFsNh7goaaqQAVK/Xw5HAXXUcTD3dP3Ro8qjbwCbzw/IG9teQ1OGfcN0j8jwb7Fa1MnZxJlcVklzKPm/pkUFLfGPDrzyptVrQyNT5OX2rv" +
  "FZtsdP+XE2BlauFcQnFpGfPtLqxOMFNPYc2Nos67FsuihtD/WpG5AYYaelJo65wABV/FKlaVx3JMGBvef7DLmWG/4fIP9rjRDg3akFMAAAAASUVORK5CYII=";

const PNG_192 =
  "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";

const PNG_TOUCH =
  "iVBORw0KGgoAAAANSUhEUgAAALQAAAC0CAIAAACyr5FlAAAACXBIWXMAAD5JAAA+SQE1IK/ZAAAEY0lEQVR42u3d74sUZQDAcV977a57u3Gn59356/TsMOFO" +
  "zzO87W7vXhRGRK9UTEEKUrNUEHuTqJUaJPaqooSSMyppsR+KvpUseiEYZUSp/0uPrETEYOfN3s0084Hv24PZmc/t7DzPzDPz7l6dlCKbZxcIDsEhOASH4BAc" +
  "gkNwCA7BIcEhOASH4BAcgkNwCA7BITgkOASH4BAcgkNwCA7BITgEhwSH4BAcgkNwCA7BITgEh+AQHBIcgkNwCA7BITgEh+AQHIJDgkNwKGM4fvu2/uNntV+/" +
  "rjs8cNwvaDiyZ2BooKPQVmybXwitXFLdvaXv+lTNcco1jsZ7I8t7qk0T/6paLp06+LhDlVMcF04Pty8oRcr4u4M7+x2t3OG42RjrWdT+YBl85BTH/hf6pyOD" +
  "jzziWLq4Mn0cfOQIx7Vzow8lg48c4QgXKTPAwUcucFz+YOPMcIRe2bbS8csyjjDwVSoW+YAjusmNXTPG4fyScRxTp9bHwcFHxkdIt25eygcc0f3+XT3myYWP" +
  "LE+8BR9Pj3bH9OH3aWan7PmAgw84+ICDDzj4gIMP/V8eTeADDj7g4AMOPuDgAw4+4OBDWXjKPjxmHX9+//CLqx37bC7BEN/HI22Fs8eHHP5srs8R38eK3sof" +
  "lyYIyObiLfF9fHRskIDMruwT08eu51cQkOVln+L4eGpTNwFZxhHn4jb8IQFOK04rfpA+7A/So36QupSNKixB5lLWIFj0INjHxwyCGT6P6tAuj8eZeItq71YT" +
  "b6bsyXCzDxluEyQDDjLgIAMOMuAgAw4y4CBD2V28hQzLPpGRGxwtmVE7sKM1M2q3vqmHuz1e275q53PL56Cw2WffHAr/G3CkWsaflyfe2D2w8NFyzI2ZQV0d" +
  "5bf2rbl9ZQKOFi9S2xIZYaH++FsSs2fGelLyFZIKHNs2L0vJ2eTZ8d5kZTQL633Dca/z7wynRMaHRwbTIKNZeF8AHHFfqdEqGaGRtZ3pwTExstjLeGK9jKeF" +
  "V603LjwZbixND45ioZj4C9sTxnHp/SdSMp7xxbvD6ZHRLOwcLwBM+GzS7NyJ9WnD0TizwatDk5dxN96rCGepa5+OeulwJXEZzbGvjuqC9MhY0lW5cyX3Vyth" +
  "iDpxGc3Co7PpwfHq9lUuZSdvNsZ6FrUnLiP00+e1lHx5dC9sD7sFjnt9eXq4XColK6PZJ2+vC9eQycoIuyLsECOk/7hsObMhPNkcubOq5dLJA2vmcsS2d3rf" +
  "ZLPRsu7KV0lfpKRxyv7WxXqYDh0a6Cy03f/f7eutvLyl7/up2hxvyc+N8ddfWr22v2POhsXCRx58rDN8/LATTNn/x70UP5wf/eXieOJbEsYoA81wSTmrXZ+q" +
  "hY/sZh+5E0xwCA7BIcEhOASH4BAcgkNwCA7BITgkOASH4BAcgkNwCA7BITgEh+CwFwSH4BAcgkNwCA7BITgEh+CQ4BAcgkNwCA7BITgEh+AQHBIcgkNwCA7B" +
  "ITgEh+AQHMpLfwHVIRd6/sQVugAAAABJRU5ErkJggg==";

/** How wide and tall `MARK_PNG` is, in dots. */
export const MARK_PNG_SIZE = 192;
export const MARK_PNG = Buffer.from(PNG_192, "base64");

/** The mark with square corners and nothing see-through, 180 dots: what a phone's home screen wants. */
export const MARK_TOUCH_PNG = Buffer.from(PNG_TOUCH, "base64");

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
