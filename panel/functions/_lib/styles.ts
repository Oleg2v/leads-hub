// Panel CSS (Koranga brand: #fb8500 on near-black). No external assets; fonts are self-hosted under /assets.

// Below these widths the lists are shown as cards (they cannot fit without horizontal scrolling).
export const LEADS_TABLE_MIN = 1200;
export const CLICKS_TABLE_MIN = 900;

export const CSS = `
@font-face{font-family:"Rubik Panel";font-style:normal;font-weight:300 900;font-display:swap;src:url(/assets/rubik-hebrew.woff2) format("woff2");unicode-range:U+0307-0308,U+0590-05FF,U+200C-2010,U+20AA,U+25CC,U+FB1D-FB4F}
@font-face{font-family:"Rubik Panel";font-style:normal;font-weight:300 900;font-display:swap;src:url(/assets/rubik-latin.woff2) format("woff2");unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}
html{touch-action:manipulation;-webkit-text-size-adjust:100%;background:var(--bg)}
:root{--bg:#0b0b0b;--surface:#151515;--ink:#f5f5f5;--muted:#a3a3a3;--faint:#767676;--line:rgba(255,255,255,.08);--line-2:rgba(255,255,255,.14);
--field:rgba(255,255,255,.16);--field-bg:#0f0f0f;--brand:#fb8500;--brand-2:#ffb35c;--navy:#00027a;
--new-bg:rgba(251,133,0,.13);--new-ink:#ffb35c;--new-line:rgba(251,133,0,.42);--new-dot:#fb8500;
--talked-bg:rgba(96,165,250,.12);--talked-ink:#9cc8ff;--talked-line:rgba(96,165,250,.4);--talked-dot:#60a5fa;
--closed-bg:rgba(60,207,142,.12);--closed-ink:#7be3b4;--closed-line:rgba(60,207,142,.4);--closed-dot:#3ccf8e;
--wa:#5fe08f;--wa-bg:rgba(37,211,102,.1);--wa-line:rgba(37,211,102,.3);--danger:#ff8a80;--danger-bg:rgba(255,90,80,.12);
--radius:16px;--ctl:44px;
font-family:"Rubik Panel",system-ui,-apple-system,"Segoe UI",Roboto,Arial,"Noto Sans Hebrew",sans-serif;color-scheme:dark}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;background:var(--bg);color:var(--ink);font-size:15px;line-height:1.5;position:relative;overflow-x:hidden;-webkit-font-smoothing:antialiased}
body::before{content:"";position:absolute;inset:0 0 auto 0;height:560px;pointer-events:none;
background:radial-gradient(900px 420px at 88% -140px,rgba(251,133,0,.16),transparent 70%),radial-gradient(700px 360px at 0 -200px,rgba(0,2,122,.35),transparent 70%)}
body::after{content:"";position:absolute;inset:0 0 auto 0;height:380px;pointer-events:none;
background-image:linear-gradient(rgba(255,255,255,.035) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.035) 1px,transparent 1px);background-size:24px 24px;
-webkit-mask-image:linear-gradient(to bottom,#000,transparent);mask-image:linear-gradient(to bottom,#000,transparent)}
body>*{position:relative;z-index:1}
a{color:var(--brand-2);text-underline-offset:3px}
h1,h2,h3{margin:0;line-height:1.25;font-weight:600}
::selection{background:rgba(251,133,0,.35);color:#fff}
.wrap{max-width:1320px;margin:0 auto;padding:0 max(16px,env(safe-area-inset-right)) 0 max(16px,env(safe-area-inset-left))}
.ltr{direction:ltr;unicode-bidi:isolate}
.muted{color:var(--muted)}
.small{font-size:12.5px}
.klogo{display:block;height:30px;width:auto;color:#fff;flex:none}
.bar{position:sticky;top:0;z-index:5;background:rgba(11,11,11,.74);-webkit-backdrop-filter:blur(14px) saturate(140%);backdrop-filter:blur(14px) saturate(140%);border-bottom:1px solid var(--line);padding-top:env(safe-area-inset-top)}
.bar-in{display:flex;align-items:center;gap:12px;min-height:64px}
.brand{display:flex;align-items:center;gap:14px;margin-inline-end:auto;min-width:0}
.brand .sep{width:1px;height:28px;background:var(--line-2);flex:none}
.brand-t{display:grid;line-height:1.2;min-width:0}
.brand-t b{font-size:16px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.brand-t small{font-size:12px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.who{color:var(--muted);font-size:14px;min-width:0;display:flex;align-items:center;gap:10px;white-space:nowrap}
.who-t{display:flex;gap:.3em;min-width:0}
.who b{min-width:0;overflow:hidden;text-overflow:ellipsis;color:var(--ink);font-weight:500}
.av{display:grid;place-items:center;width:32px;height:32px;border-radius:50%;flex:none;background:linear-gradient(180deg,#ff9a1f,#fb8500);color:#111;font-weight:700;font-size:14px;text-transform:uppercase}
@media(max-width:699px){.who-t{display:none}}
@media(max-width:419px){.brand .sep,.brand-t small{display:none}.brand{gap:10px}.klogo{height:24px}}
.navl{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:var(--ctl);min-width:var(--ctl);padding:0 12px;border-radius:12px;font-size:14px;flex:none;color:var(--muted);text-decoration:none;border:1px solid var(--line-2);background:rgba(255,255,255,.03)}
.navl svg{width:18px;height:18px}
@media(max-width:559px){.navl span{display:none}}
main.wrap{display:grid;gap:20px;padding-top:24px;padding-bottom:32px}
main.wrap>*,.duo>*{min-width:0}
[id]{scroll-margin-top:84px}
.hello{display:flex;flex-wrap:wrap;align-items:flex-end;gap:6px 16px;padding-bottom:2px}
.hello h1{font-size:clamp(24px,4.2vw,34px);font-weight:600;letter-spacing:-.01em}
.hello h1 em{font-style:normal;background:linear-gradient(180deg,#ffb35c,#fb8500);-webkit-background-clip:text;background-clip:text;color:transparent}
.hello p{margin:0;color:var(--muted);font-size:14px}
.live{display:inline-flex;align-items:center;gap:8px;margin-inline-start:auto;font-size:13px;color:var(--muted);padding:6px 12px;border-radius:999px;border:1px solid var(--line);background:rgba(255,255,255,.03)}
.live i{width:8px;height:8px;border-radius:50%;background:var(--closed-dot);animation:pulse 2.4s infinite}
@keyframes pulse{0%{box-shadow:0 0 0 0 rgba(60,207,142,.55)}70%,100%{box-shadow:0 0 0 8px rgba(60,207,142,0)}}
.group-title{display:flex;align-items:center;gap:8px;font-size:13px;line-height:1.25;font-weight:500;color:var(--muted);margin:0 0 10px;letter-spacing:.01em}
.group-title::before{content:"";width:8px;height:8px;background:var(--brand);flex:none}
.stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.stats.six{grid-template-columns:repeat(2,minmax(0,1fr))}
@media(min-width:760px){.stats.six{grid-template-columns:repeat(6,minmax(0,1fr))}}
.stat{position:relative;overflow:hidden;background:linear-gradient(180deg,#191919,#131313);border:1px solid var(--line);border-radius:var(--radius);padding:12px 14px;display:grid;gap:6px;align-content:space-between;min-width:0;box-shadow:inset 0 1px 0 rgba(255,255,255,.04)}
.stat .k{font-size:13px;color:var(--muted);display:flex;align-items:center;gap:7px;line-height:1.3}
.stat .v{font-size:28px;font-weight:600;font-variant-numeric:tabular-nums;line-height:1.1;letter-spacing:-.02em}
.stat.hot{background:radial-gradient(140% 120% at 100% 0,rgba(251,133,0,.28),transparent 60%),linear-gradient(180deg,#1a1510,#131313);border-color:rgba(251,133,0,.38)}
.stat.hot .k{color:#e8c9a6}
.stat.hot-wa{background:radial-gradient(140% 120% at 100% 0,rgba(37,211,102,.2),transparent 60%),linear-gradient(180deg,#121a15,#131313);border-color:rgba(37,211,102,.3)}
.stat.hot-wa .k{color:#b5dcc3}
@media(min-width:640px){.stat{padding:16px 18px}.stat .v{font-size:34px}}
.dot{width:9px;height:9px;border-radius:50%;flex:none}
.dot-new{background:var(--new-dot)}.dot-talked{background:var(--talked-dot)}.dot-closed{background:var(--closed-dot)}.dot-wa{background:#25d366}
.duo{display:grid;gap:20px}
@media(min-width:1040px){.duo{grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:start}}
.card{background:rgba(20,20,20,.9);border:1px solid var(--line);border-radius:var(--radius);padding:16px;box-shadow:inset 0 1px 0 rgba(255,255,255,.04),0 24px 48px -28px rgba(0,0,0,.9)}
@media(min-width:640px){.card{padding:20px 22px}}
.card-head{display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px;margin-bottom:12px}
.card-head h2{font-size:18px}
.card-head .meta{color:var(--muted);font-size:13px;padding:3px 10px;border-radius:999px;background:rgba(255,255,255,.05);border:1px solid var(--line);font-variant-numeric:tabular-nums}
.card-head .actions{margin-inline-start:auto;display:flex;gap:8px;flex-wrap:wrap}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:var(--ctl);padding:8px 16px;border-radius:12px;border:1px solid var(--line-2);background:rgba(255,255,255,.04);color:var(--ink);font:inherit;font-weight:500;text-decoration:none;cursor:pointer;white-space:nowrap;transition:background-color .2s,border-color .2s,filter .2s}
.btn.primary{background:linear-gradient(180deg,#ff9a1f,#fb8500);border-color:transparent;color:#111;font-weight:600;box-shadow:0 10px 28px -12px rgba(251,133,0,.75)}
.btn.danger{color:var(--danger);border-color:rgba(255,90,80,.35)}
.btn.sm{min-height:36px;padding:4px 12px;font-size:13.5px}
.btn svg{width:18px;height:18px;flex:none}
:focus-visible{outline:2px solid var(--brand-2);outline-offset:2px}
.filters{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;align-items:end}
@media(max-width:419px){.filters{grid-template-columns:minmax(0,1fr)}}
@media(min-width:960px){.filters{grid-template-columns:repeat(var(--fcols,5),minmax(0,1fr))}}
.field{display:grid;gap:6px;min-width:0}
.field label,.field .lbl{font-size:13px;color:var(--muted)}
.field select,.field input,.field textarea{display:block;width:100%;min-width:0;max-width:100%;min-height:var(--ctl);padding:8px 12px;border:1px solid var(--field);border-radius:12px;background-color:var(--field-bg);font:inherit;font-size:16px;line-height:1.4;color:inherit;-webkit-appearance:none;appearance:none;transition:border-color .2s,box-shadow .2s}
.field textarea{resize:vertical;min-height:96px}
.field select:focus,.field input:focus,.field textarea:focus{border-color:var(--brand);box-shadow:0 0 0 3px rgba(251,133,0,.22);outline:none}
.field select option{background:#161616;color:var(--ink)}
.field input[dir=ltr]{text-align:right}
.field input:-webkit-autofill{-webkit-box-shadow:0 0 0 100px var(--field-bg) inset;-webkit-text-fill-color:var(--ink);caret-color:var(--ink)}
.field input[aria-invalid=true]{border-color:var(--danger);box-shadow:0 0 0 3px var(--danger-bg)}
.field .hint{font-size:12.5px;color:var(--faint)}
.field select,.field input[type=date]{padding-inline-end:40px;background-repeat:no-repeat;background-size:16px 16px;background-position:left 14px center;cursor:pointer}
.field select{background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='m6 9 6 6 6-6' fill='none' stroke='%23ffb35c' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E")}
.field input[type=date]{position:relative;text-align:right;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cg fill='none' stroke='%23ffb35c' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect x='3.5' y='5' width='17' height='15.5' rx='2.5'/%3E%3Cpath d='M3.5 10h17M8 3v4M16 3v4'/%3E%3C/g%3E%3C/svg%3E")}
.field input[type=date]::-webkit-date-and-time-value{text-align:right;margin:0;min-height:1.4em}
.field input[type=date]::-webkit-calendar-picker-indicator{position:absolute;inset-inline-end:0;top:0;width:44px;height:100%;margin:0;padding:0;opacity:0;cursor:pointer}
.check{display:flex;align-items:center;gap:10px;min-height:var(--ctl);font-size:14.5px;cursor:pointer}
.check input{width:20px;height:20px;accent-color:var(--brand);flex:none}
.filter-actions{grid-column:1/-1;display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.filter-actions .exports{margin-inline-start:auto;display:flex;gap:8px;flex-wrap:wrap}
@media(max-width:639px){
  .filter-actions>.btn{flex:1 1 0}
  .filter-actions .exports{flex:1 1 100%;margin:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr))}
}
.jump{display:flex;gap:8px;flex-wrap:wrap}
.jump a{display:inline-flex;align-items:center;gap:8px;min-height:var(--ctl);padding:6px 16px;border-radius:999px;background:rgba(255,255,255,.04);border:1px solid var(--line-2);color:var(--ink);text-decoration:none;font-weight:500}
.jump b{font-weight:600;color:var(--brand-2);font-variant-numeric:tabular-nums}
.scroll{overflow-x:auto;-webkit-overflow-scrolling:touch;padding:6px;margin:-6px;scrollbar-color:#333 transparent}
table.data{width:100%;border-collapse:collapse;font-size:14px}
table.data th{text-align:start;vertical-align:bottom;font-weight:500;color:var(--faint);font-size:12.5px;letter-spacing:.02em;padding:8px;border-bottom:1px solid var(--line-2);white-space:nowrap}
table.data td{padding:12px 8px;border-bottom:1px solid var(--line);vertical-align:top}
table.data th:first-child,table.data td:first-child{padding-inline-start:0}
table.data th:last-child,table.data td:last-child{padding-inline-end:0}
table.data>tbody:last-child>tr:last-child>td{border-bottom:0}
table.data .num{text-align:end;font-variant-numeric:tabular-nums;width:1%;white-space:nowrap}
.mini td.num{font-weight:600;font-size:15px}
.mini td:first-child{word-break:break-word}
table.data bdi{overflow-wrap:anywhere}
table.data td.c-page>bdi{overflow-wrap:break-word} /* campaign labels: wrap between words only */
.nw{white-space:nowrap}
.c-name b{font-weight:600}
.c-date{white-space:nowrap;font-variant-numeric:tabular-nums}
.sub{display:block;font-size:12.5px;color:var(--muted);margin-top:2px;overflow-wrap:anywhere}
.badge{display:inline-flex;align-items:center;padding:1px 8px;border-radius:999px;font-size:11.5px;font-weight:600;vertical-align:middle;margin-inline-start:6px;background:rgba(255,255,255,.08);color:var(--muted);border:1px solid var(--line-2)}
.badge.test{background:rgba(255,193,7,.12);color:#ffd166;border-color:rgba(255,193,7,.35)}
.badge.cl{background:rgba(0,2,122,.45);color:#c9cbff;border-color:rgba(120,124,255,.35)}
.contact{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.wa{display:inline-flex;align-items:center;gap:7px;min-height:var(--ctl);padding:6px 12px;border-radius:12px;background:var(--wa-bg);border:1px solid var(--wa-line);color:var(--wa);text-decoration:none;font-weight:500;white-space:nowrap;font-variant-numeric:tabular-nums}
.wa svg,.tel svg,.mail svg{width:17px;height:17px;flex:none}
.tel{display:inline-flex;align-items:center;justify-content:center;min-height:var(--ctl);min-width:var(--ctl);border-radius:12px;border:1px solid var(--line-2);background:rgba(255,255,255,.04);color:var(--ink)}
.mail{display:inline-flex;align-items:center;gap:7px;min-height:var(--ctl);max-width:100%;padding:6px 12px;border-radius:12px;border:1px solid var(--line-2);background:rgba(255,255,255,.04);color:var(--ink);text-decoration:none;font-size:14px}
.mail span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.st{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:var(--ctl);min-width:8.5em;padding:6px 14px;border-radius:999px;border:1px solid;font:inherit;font-weight:500;cursor:pointer;white-space:nowrap;-webkit-tap-highlight-color:transparent;transition:filter .2s,background-color .25s,color .25s,border-color .25s}
.st::before{content:"";width:7px;height:7px;border-radius:50%;background:currentColor;flex:none}
.st-new{background:var(--new-bg);color:var(--new-ink);border-color:var(--new-line)}
.st-new::before{background:var(--new-dot);box-shadow:0 0 10px var(--new-dot)}
.st-talked{background:var(--talked-bg);color:var(--talked-ink);border-color:var(--talked-line)}
.st-closed{background:var(--closed-bg);color:var(--closed-ink);border-color:var(--closed-line)}
.note{display:block;width:100%;min-height:var(--ctl);padding-block:10px;padding-inline:12px 36px;border:1px solid var(--field);border-radius:12px;font:inherit;font-size:16px;-webkit-appearance:none;appearance:none;line-height:1.4;resize:none;background:var(--field-bg) no-repeat left 12px bottom 13px/16px 16px;color:inherit;transition:border-color .2s,box-shadow .2s}
.note::placeholder{color:var(--faint)}
.note:focus{outline:none;border-color:var(--brand);box-shadow:0 0 0 3px rgba(251,133,0,.22)}
.note.saving{border-color:var(--brand);background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Ccircle cx='12' cy='12' r='9' fill='none' stroke='%23333333' stroke-width='3'/%3E%3Cpath d='M21 12a9 9 0 0 0-9-9' fill='none' stroke='%23fb8500' stroke-width='3' stroke-linecap='round'%3E%3CanimateTransform attributeName='transform' type='rotate' from='0 12 12' to='360 12 12' dur='.8s' repeatCount='indefinite'/%3E%3C/path%3E%3C/svg%3E")}
.note.saved{border-color:var(--closed-dot);box-shadow:0 0 0 3px var(--closed-bg);background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='m5 12.5 4.5 4.5L19 7.5' fill='none' stroke='%233ccf8e' stroke-width='2.6' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E")}
.note.err{border-color:var(--danger);box-shadow:0 0 0 3px var(--danger-bg)}
.more{display:inline-flex;align-items:center;gap:6px;margin-top:6px;padding:4px 0;border:0;background:none;color:var(--brand-2);font:inherit;font-size:13.5px;cursor:pointer;min-height:32px}
.more::after{content:"";width:8px;height:8px;border:solid currentColor;border-width:0 2px 2px 0;transform:rotate(45deg) translateY(-2px);transition:transform .2s}
.more[aria-expanded=true]::after{transform:rotate(-135deg) translateY(-2px)}
tr.x>td{padding-top:0}
.xbox{display:grid;gap:14px;padding:14px 16px;border-radius:12px;background:rgba(255,255,255,.03);border:1px solid var(--line)}
.kv{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px 18px;margin:0}
.kv div{min-width:0}
.kv dt{font-size:12px;color:var(--faint);margin:0}
.kv dd{margin:2px 0 0;overflow-wrap:anywhere;white-space:pre-wrap}
.xh{font-size:12.5px;color:var(--muted);font-weight:500;margin:0}
.xfoot{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center;font-size:12.5px;color:var(--faint)}
.xfoot .btn{margin-inline-start:auto}
.yes{color:var(--closed-dot);font-weight:700}
.empty{padding:32px 8px;text-align:center;color:var(--muted)}
.pager{display:flex;gap:8px;align-items:center;justify-content:center;flex-wrap:wrap;margin-top:14px}
.toast{position:fixed;left:max(16px,env(safe-area-inset-left));right:max(16px,env(safe-area-inset-right));bottom:calc(16px + env(safe-area-inset-bottom));margin:0 auto;max-width:420px;background:#1d1d1d;color:var(--ink);border:1px solid var(--line-2);border-inline-start:3px solid var(--brand);padding:12px 16px;border-radius:12px;text-align:center;box-shadow:0 18px 40px -12px rgba(0,0,0,.8);opacity:0;transform:translateY(8px);transition:opacity .2s,transform .2s;pointer-events:none;z-index:10}
.toast.show{opacity:1;transform:none}
.foot{display:flex;align-items:center;justify-content:center;gap:10px;padding-top:8px;padding-bottom:calc(28px + env(safe-area-inset-bottom));color:var(--faint);font-size:12.5px;letter-spacing:.02em}
.foot .klogo{height:22px;color:#cfcfcf}
.foot .sep{width:1px;height:16px;background:var(--line-2)}
.secret{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.secret code{flex:1 1 260px;min-width:0;padding:12px 14px;border-radius:12px;background:#0f0f0f;border:1px dashed rgba(251,133,0,.5);font-size:16px;overflow-wrap:anywhere;direction:ltr;text-align:left}
.notice{margin:0;padding:10px 12px;border-radius:12px;background:rgba(251,133,0,.1);border:1px solid rgba(251,133,0,.3);color:#ffd2a1;font-size:14px}
.alert{margin:0;padding:10px 12px;border-radius:12px;background:var(--danger-bg);border:1px solid rgba(255,90,80,.3);color:var(--danger);font-size:14px}
.grid2{display:grid;gap:12px}
@media(min-width:760px){.grid2{grid-template-columns:repeat(2,minmax(0,1fr))}.grid2 .full{grid-column:1/-1}}
details.cl{border:1px solid var(--line);border-radius:14px;background:rgba(255,255,255,.02)}
details.cl>summary{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:14px 16px;cursor:pointer;list-style:none;font-weight:600}
details.cl>summary::-webkit-details-marker{display:none}
details.cl>summary::after{content:"";margin-inline-start:auto;width:9px;height:9px;border:solid var(--brand-2);border-width:0 2px 2px 0;transform:rotate(45deg)}
details.cl[open]>summary::after{transform:rotate(-135deg)}
details.cl>.in{display:grid;gap:16px;padding:0 16px 16px}
.row-actions{display:flex;gap:8px;flex-wrap:wrap}
@media(hover:hover){
  .btn:hover,.tel:hover,.mail:hover,.jump a:hover,.navl:hover{border-color:rgba(255,255,255,.3);background-color:rgba(255,255,255,.07);color:var(--ink)}
  .btn.primary:hover{background-color:transparent;border-color:transparent;filter:brightness(1.07);color:#111}
  .wa:hover{background:rgba(37,211,102,.18)}
  .st:hover{filter:brightness(1.18)}
}
@media(prefers-reduced-motion:no-preference){
  main.wrap>*{animation:rise .55s cubic-bezier(.2,.7,.2,1) both}
  main.wrap>:nth-child(2){animation-delay:.05s}main.wrap>:nth-child(3){animation-delay:.1s}main.wrap>:nth-child(4){animation-delay:.15s}
  main.wrap>:nth-child(n+5){animation-delay:.2s}
  .login-card{animation:rise .55s cubic-bezier(.2,.7,.2,1) both}
}
@media(prefers-reduced-motion:reduce){.live i{animation:none}}
@keyframes rise{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}

/* ---- leads: one <tbody> per lead (main row + details row); cards below ${LEADS_TABLE_MIN}px */
@media(min-width:${LEADS_TABLE_MIN}px){
  table.leads td.c-name{min-width:11em}
  table.leads td.c-contact{min-width:15em}
  table.leads td.c-note{min-width:180px}
  table.leads tbody.lead>tr.main>td{border-bottom:0}
  table.leads tbody.lead>tr.x>td{border-bottom:0;padding-bottom:12px}
  table.leads tbody.lead{border-bottom:1px solid var(--line)}
  table.leads tbody.lead:last-child{border-bottom:0}
  table.leads tbody.lead[data-status=new]>tr.main>td.c-date{box-shadow:inset -3px 0 0 var(--new-dot);padding-inline-start:10px}
}
@media(max-width:${LEADS_TABLE_MIN - 1}px){
  table.leads,table.leads>tbody{display:block}
  table.leads thead{display:none}
  table.leads{display:grid;gap:10px}
  table.leads tbody.lead{display:block;padding:14px;border:1px solid var(--line);border-radius:14px;background:linear-gradient(180deg,rgba(255,255,255,.035),rgba(255,255,255,.015))}
  table.leads tbody.lead[data-status=new]{border-color:rgba(251,133,0,.3)}
  table.leads tr.main{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:12px 10px}
  table.leads tr.main>td{display:block;grid-column:span 3;padding:0;border:0;min-width:0;overflow-wrap:break-word;font-size:13.5px}
  table.leads tr.main>td::before{content:attr(data-label);display:block;font-size:12px;color:var(--faint);margin-bottom:2px}
  table.leads tr.main>td.bare::before{display:none}
  table.leads td.c-name{grid-column:1/-1;grid-row:1;padding-inline-end:calc(8.5 * 13.5px + 40px);font-size:17px;align-self:center}
  table.leads td.c-status{grid-column:1/-1;grid-row:1;justify-self:end;align-self:start}
  table.leads td.c-contact,table.leads td.c-note{grid-column:1/-1}
  table.leads td.c-camp{grid-column:1/-1}
  table.leads td.c-note{order:9}
  table.leads tr.x{display:block;margin-top:12px}
  table.leads tr.x[hidden]{display:none}
  table.leads tr.x>td{display:block;padding:0;border:0}
  table.leads .nw{white-space:normal}
  @media(min-width:760px){
    table.leads tr.main{grid-template-columns:repeat(12,minmax(0,1fr))}
    table.leads tr.main>td{grid-column:span 3}
    table.leads td.c-contact{grid-column:span 6}
    table.leads td.c-camp{grid-column:span 6}
    table.leads td.c-note{grid-column:span 6;order:0}
  }
}
/* ---- clicks: cards below ${CLICKS_TABLE_MIN}px */
@media(max-width:${CLICKS_TABLE_MIN - 1}px){
  table.clicks thead{display:none}
  table.clicks{display:block}
  table.clicks tbody{display:grid;gap:10px}
  table.clicks tr{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:10px;padding:14px;border:1px solid var(--line);border-radius:14px;background:linear-gradient(180deg,rgba(255,255,255,.035),rgba(255,255,255,.015))}
  table.clicks td{display:block;grid-column:span 3;padding:0;border:0;min-width:0;overflow-wrap:break-word;font-size:13.5px}
  table.clicks td::before{content:attr(data-label);display:block;font-size:12px;color:var(--faint);margin-bottom:2px}
  table.clicks td.c-camp{grid-column:1/-1}
  table.clicks .nw{white-space:normal}
}
.login{min-height:100vh;min-height:100svh;display:grid;place-items:center;align-content:center;gap:18px;padding:max(16px,env(safe-area-inset-top)) max(16px,env(safe-area-inset-right)) max(16px,env(safe-area-inset-bottom)) max(16px,env(safe-area-inset-left))}
.login::before{content:"";position:fixed;inset:0;pointer-events:none;background:radial-gradient(50% 40% at 50% 38%,rgba(251,133,0,.14),transparent 70%)}
.login-card{position:relative;width:100%;max-width:400px;display:grid;gap:16px;padding:28px 24px 24px;border-color:rgba(255,255,255,.1);background:linear-gradient(180deg,rgba(251,133,0,.07),transparent 40%),rgba(20,20,20,.94)}
.login-card .klogo{height:48px;margin-bottom:8px;justify-self:center}
.login-card h1,.login-card>.muted{text-align:center}
.login-card h1{font-size:24px}
.login-card .btn.primary{margin-top:4px}
.login-foot{position:relative;margin:0;color:var(--faint);font-size:12.5px;letter-spacing:.02em}
`;
