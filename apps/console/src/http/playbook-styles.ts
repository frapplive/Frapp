/**
 * The playbook's own few rules, added to the console's one stylesheet
 * (styles.ts). Everything else on its pages is drawn with the classes the
 * other pages use.
 */
export const PLAYBOOK_STYLES = `
.pre{white-space:pre-wrap;overflow-wrap:anywhere}
.r.top{align-items:flex-start;padding-top:10px;padding-bottom:10px}
.r.top>.s{margin-top:2px}
.pb .x-ab{gap:6px;flex:none;max-width:40%;overflow:hidden}
.chip.mono{font-family:var(--mono);font-weight:500}
.seg .n{font-weight:400;color:var(--mut2);margin-left:5px}
.mv{display:flex;flex-direction:column;padding:10px 14px 12px;border-top:1px solid var(--line)}
.mv .fld{height:32px;border-radius:10px}
.pbf .three{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.pbf .ta{min-height:84px}
.pbf .lb,form.fg .lb,.mv .lb{margin-bottom:0}
.mv{gap:6px}
.kv .lk2{max-width:calc(100% - 64px)}
@media (max-width:820px){
  .pb .x-ab{display:none}
  .pbf .three{grid-template-columns:minmax(0,1fr)}
}
`;
