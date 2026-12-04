/**
 * The whole stylesheet: the console's own look, picked on the concept canvas
 * on 2026-12-02 (Frapp's dark ground and wash, glass for the sidebar only,
 * solid panes, a white main button, gold as the accent, a code face for ids).
 * The canvas drew a fixed 1440 by 900 window; here the same parts flow to the
 * browser's size. No page carries a `style` attribute, because the content
 * security policy allows styles from this file alone.
 */
export const STYLES = `
@font-face{font-family:Figtree;src:url(/assets/figtree.woff2) format("woff2");font-weight:300 900;font-display:swap}
:root{color-scheme:dark;--acc:#e7c86b;--acc-bg:rgba(221,184,68,.15);--acc-bd:rgba(221,184,68,.42);--acc-solid:#ddb844;--mut:rgba(255,255,255,.66);--mut2:rgba(255,255,255,.54);--line:rgba(255,255,255,.09);--line2:rgba(255,255,255,.16);--pane:#141317;--card:#1c1b21;--held:#2b2a31;--bad:#ff9c9c;--ok:#7fdc97;--warn:#f2c063;--mono:ui-monospace,"JetBrains Mono",Menlo,Consolas,monospace}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;background:#0b0a0d;color:#f5f5f5;font-family:Figtree,system-ui,-apple-system,"Segoe UI",sans-serif;font-size:14px;line-height:20px;-webkit-font-smoothing:antialiased}
h1,h2,p,dl,dd,dt,form{margin:0}
button{font:inherit;color:inherit;cursor:pointer}
a{color:var(--acc);text-decoration:none;font-weight:600}
a:hover{color:#f3dc92}
button:focus-visible,a:focus-visible{outline:3px solid rgba(255,255,255,.7);outline-offset:2px}
svg{flex:none;width:18px;height:18px;stroke:currentColor;fill:none;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.mid{display:flex;align-items:center}
.fx{flex:1;min-width:0}
.mono{font-family:var(--mono);font-size:12.5px;letter-spacing:-.01em}
.mu{color:var(--mut)}.fa{color:var(--mut2)}
.el{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.num{font-variant-numeric:tabular-nums}

.wash{position:fixed;left:0;right:0;top:0;height:520px;z-index:-1;overflow:hidden;background:linear-gradient(120deg,#1c3a45,#2a2f52 56%,#4a3a1c);-webkit-mask-image:linear-gradient(#000 10%,transparent);mask-image:linear-gradient(#000 10%,transparent)}
.wash i{position:absolute;border-radius:50%;filter:blur(70px)}
.wash i:nth-child(1){width:760px;height:760px;left:-240px;top:-460px;background:#1f6f73;opacity:.85}
.wash i:nth-child(2){width:520px;height:520px;left:540px;top:-380px;background:#3f3f96;opacity:.55}
.wash i:nth-child(3){width:560px;height:560px;right:-200px;top:-380px;background:#8a6a1e;opacity:.6}
.glass{background:linear-gradient(180deg,rgba(255,255,255,.07),rgba(255,255,255,0) 46%),rgba(21,20,25,.56);-webkit-backdrop-filter:blur(26px);backdrop-filter:blur(26px);border:1px solid rgba(255,255,255,.10)}

.sd{position:fixed;left:12px;top:12px;bottom:12px;width:268px;border-radius:20px;display:flex;flex-direction:column;padding:10px;overflow:auto}
.sd .top{height:48px;padding:0 4px 10px 8px;gap:10px;font-size:15px;font-weight:700;color:#f5f5f5}
.mk{width:30px;height:30px;border-radius:10px;background:var(--acc-solid);color:#0b0a0d;display:grid;place-items:center;flex:none}
.mk svg{stroke-width:2.4}
.rw{display:flex;align-items:center;gap:12px;height:40px;padding:0 12px;border-radius:12px;font-size:15px;font-weight:600;color:rgba(255,255,255,.74)}
.rw:hover{color:#f5f5f5}
.rw svg{width:20px;height:20px}
.rw.on{background:var(--acc-bg);color:var(--acc)}
.me{gap:10px;padding:10px 4px 2px 8px;border-top:1px solid rgba(255,255,255,.1)}

.pane{margin:12px 12px 12px 292px;min-height:calc(100vh - 24px);border-radius:20px;background:var(--pane);border:1px solid var(--line);display:flex;flex-direction:column}
.hd{display:flex;align-items:center;gap:10px;min-height:68px;padding:0 16px 0 28px;flex:none}
.hd h1{font-size:27px;font-weight:300;letter-spacing:-.02em;white-space:nowrap}
.col{padding:2px 28px 24px;display:flex;flex-direction:column;gap:18px;flex:1;min-width:0}
.g21{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,1fr);gap:16px;align-items:start}
.stack{display:flex;flex-direction:column;gap:18px;min-width:0}
.st{display:flex;flex-direction:column;gap:6px;min-width:0}
.sec{display:flex;align-items:center;gap:8px;font-size:13.5px;font-weight:600;color:var(--mut);min-height:28px;padding:0 4px}
.sec .n{color:var(--mut2);font-weight:400}
.sec a{margin-left:auto;font-size:13.5px}
.grp{background:var(--card);border:1px solid var(--line);border-radius:14px;overflow:hidden}
.grp.pad{padding:12px 14px}
.r{display:flex;align-items:center;gap:12px;padding:6px 14px;min-height:44px;border-top:1px solid var(--line)}
.r:first-child{border-top:0}
.r.t{min-height:52px}
.r.d{min-height:36px;padding:4px 14px}
.bx{flex:1;min-width:0}
.tt{font-size:14px;font-weight:600;line-height:20px}
.mt{font-size:13px;line-height:18px;color:var(--mut)}
.sm{font-size:12.5px}
.tb{display:grid;grid-template-columns:var(--cols);align-items:center;gap:14px;padding:4px 14px;min-height:40px;border-top:1px solid var(--line);font-size:13.5px;white-space:nowrap}
.grp .tb:first-child{border-top:0}
.tb.th{min-height:20px;border:0;padding:0 15px;margin-bottom:-8px;font-size:12px;color:var(--mut2);font-weight:600}
.tb>*{min-width:0}
a.tb,a.r{font-weight:400;color:inherit}
a.tb:hover,a.r:hover{background:var(--held);color:inherit}
.wk{--cols:16px 52px minmax(0,1fr) 150px 120px 86px 110px 96px}
.ttl{display:flex;align-items:center;gap:8px;min-width:0}
.who{display:flex;align-items:center;gap:6px;min-width:0}
.note{font-size:13px;color:var(--mut2);padding:0 4px}

.chip{display:inline-flex;align-items:center;height:22px;padding:0 8px;border-radius:6px;border:1px solid rgba(255,255,255,.18);font-size:12px;font-weight:600;white-space:nowrap;flex:none;color:var(--mut)}
.chip.bad{color:var(--bad);border-color:rgba(255,156,156,.4)}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:36px;padding:0 16px;border-radius:999px;border:1px solid transparent;background:#f5f5f5;color:#0b0a0d;font-size:14px;font-weight:700;white-space:nowrap;flex:none}
.btn.gh{background:transparent;color:#f5f5f5;border-color:rgba(255,255,255,.26)}
.btn.sm{height:32px;padding:0 14px;font-size:13.5px}
a.btn:hover{color:#0b0a0d}a.btn.gh:hover{color:#f5f5f5}

.s{width:16px;height:16px;border-radius:50%;flex:none;display:grid;place-items:center}
.s:after{content:"";display:block}
.s.ok{background:var(--ok)}
.s.ok:after{width:4px;height:8px;border:solid #0b0a0d;border-width:0 2px 2px 0;transform:translateY(-1px) rotate(45deg)}
.s.wt{border:2px solid var(--warn)}
.s.wt:after{width:4px;height:5px;border-left:2px solid var(--warn);border-bottom:2px solid var(--warn);transform:translate(1px,-1px)}
.s.bad{background:var(--bad)}
.s.bad:after{width:8px;height:2px;background:#0b0a0d}
.s.run{border:2px solid var(--acc);border-right-color:transparent;transform:rotate(30deg)}
.s.idle{border:2px solid rgba(255,255,255,.4)}
.s.dr{border:2px dashed rgba(255,255,255,.5)}

.av{width:28px;height:28px;border-radius:50%;flex:none;display:grid;place-items:center;font-size:11px;font-weight:700}
.av.s2{width:22px;height:22px;font-size:10px}
.c1{background:#3a2a22;color:#f2994a}.c2{background:#3a2330;color:#f47fa4}.c3{background:#1e3526;color:#7fdc97}.c4{background:#1c3340;color:#5cc8f0}.c5{background:#2f2a44;color:#b9a6ff}.c6{background:#3a3320;color:#e9c46a}

.kv{display:grid;grid-template-columns:160px minmax(0,1fr);gap:8px 12px;font-size:13.5px;align-items:center}
.kv dt{color:var(--mut)}

.door{min-height:100vh;display:grid;place-items:center;padding:24px}
.door .card{width:min(380px,100%);border-radius:20px;background:var(--pane);border:1px solid var(--line);padding:28px;display:flex;flex-direction:column;align-items:center;gap:16px;text-align:center}
.door h1{font-size:27px;font-weight:300;letter-spacing:-.02em}
.door .mk{width:44px;height:44px;border-radius:14px}
.door .mk svg{width:24px;height:24px}

@media (max-width:1180px){
  .wk{--cols:16px 52px minmax(0,1fr) 120px 96px}
  .wk .x-epic,.wk .x-pr,.wk .x-ask{display:none}
  .g21{grid-template-columns:minmax(0,1fr)}
}
@media (max-width:820px){
  .sd{position:static;width:auto;margin:12px 12px 0;flex-direction:row;flex-wrap:wrap;align-items:center;gap:4px}
  .sd .top{padding:0 8px 0 4px}
  .sd .top span:last-child{display:none}
  .sd .fx{display:none}
  .rw{height:36px;padding:0 10px;font-size:14px}
  .rw svg{display:none}
  .me{border-top:0;padding:0 0 0 4px;margin-left:auto}
  .me .bx{display:none}
  .pane{margin:12px;min-height:0}
  .hd{padding:0 16px}
  .col{padding:2px 12px 16px}
  .wk{--cols:16px 52px minmax(0,1fr)}
  .wk .x-on,.wk .x-when{display:none}
  .kv{grid-template-columns:minmax(0,1fr)}
}
`;
