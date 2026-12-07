/**
 * Who someone is, as a chip: their face and their name. A person is a
 * circle and an agent's account a rounded square, as everywhere in the
 * console. `extra` is a class string the caller adds, starting with a space.
 */

import { escapeHtml, face } from "./pages.js";

export const person = (name: string, extra = "") => `<span class="who${extra}">${face(name)}<span class="el">${escapeHtml(name)}</span></span>`;

export const account = (name: string, extra = "") => `<span class="who${extra}">${face(name, true, true)}<span class="el">${escapeHtml(name)}</span></span>`;
