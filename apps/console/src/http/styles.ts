/**
 * The whole stylesheet. Plain on purpose: this is the empty console, and its
 * own look (the concept canvas picked on 2026-12-02) arrives with the pages.
 */
export const STYLES = `
:root { color-scheme: light dark; --bg: #f6f6f4; --panel: #ffffff; --text: #1b1b1a; --muted: #6a6a66; --line: #dcdcd7; --accent: #1b1b1a; --accent-text: #ffffff; }
@media (prefers-color-scheme: dark) { :root { --bg: #131312; --panel: #1c1c1b; --text: #ececea; --muted: #9a9a94; --line: #30302e; --accent: #ececea; --accent-text: #131312; } }
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--text); font: 15px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; }
header { display: flex; align-items: center; gap: 24px; padding: 12px 24px; border-bottom: 1px solid var(--line); background: var(--panel); }
header .name { font-weight: 600; }
nav { display: flex; gap: 4px; flex: 1; }
nav a { padding: 6px 10px; border-radius: 6px; color: var(--muted); text-decoration: none; }
nav a[aria-current="page"] { color: var(--text); background: var(--bg); }
nav a:hover { color: var(--text); }
header form { margin: 0; }
main { max-width: 960px; margin: 0 auto; padding: 32px 24px; }
h1 { font-size: 20px; margin: 0 0 16px; }
.panel { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 20px; }
.panel + .panel { margin-top: 16px; }
.panel h2 { font-size: 15px; margin: 0 0 8px; }
.muted, .synced { color: var(--muted); }
.synced { font-size: 13px; margin: 12px 0 0; }
dl { display: grid; grid-template-columns: max-content 1fr; gap: 6px 20px; margin: 0; }
dt { color: var(--muted); }
dd { margin: 0; }
.center { max-width: 380px; margin: 14vh auto 0; text-align: center; }
.button, button { display: inline-block; font: inherit; padding: 7px 14px; border-radius: 6px; border: 1px solid var(--line); background: transparent; color: var(--text); text-decoration: none; cursor: pointer; }
.button.primary { background: var(--accent); color: var(--accent-text); border-color: var(--accent); }
`;
