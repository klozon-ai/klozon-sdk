export const WIDGET_STYLE = `
:host{
  --accent: var(--chat-accent, #1145bd);
  --accent-soft: var(--chat-accent-soft, #eff4fa);
  --accent-ink: var(--chat-accent-text, #ffffff);
  --ink: var(--chat-text, #101828);
  --muted: var(--chat-muted, #526072);
  --line: var(--chat-border, #e2e8f0);
  --paper: var(--chat-bg, #ffffff);
  --tint: var(--chat-surface, #f5f7fa);
  --bubble: var(--chat-user-bg, #f1f5f9);
  --radius: var(--chat-radius, 20px);
  --font: var(--chat-font, system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif);
  --font-mono: var(--chat-font-mono, "SFMono-Regular", Consolas, monospace);
  --offset-x: var(--chat-offset-x, 22px);
  --offset-y: var(--chat-offset-y, 20px);
  --panel-w: var(--chat-width, 408px);
  --panel-w-wide: var(--chat-width-expanded, 680px);
  --panel-h: var(--chat-height, 660px);
  --shadow: var(--chat-shadow, 0 18px 48px rgba(15, 23, 42, .16), 0 2px 10px rgba(15, 23, 42, .06));
  --z-index: var(--chat-z-index, 1000);
  --online: var(--chat-online, #16a34a);
  --badge-bg: var(--chat-badge-bg, #ef4444);
  color-scheme: light;
  position: fixed;
  right: var(--offset-x);
  bottom: max(var(--offset-y), env(safe-area-inset-bottom));
  z-index: var(--z-index);
  font: 14px/1.6 var(--font);
  color: var(--ink);
  text-align: left;
}
:host([position=bottom-left]){
  right: auto;
  left: var(--offset-x);
}
:host([layout=inline]){
  position: relative;
  right: auto;
  bottom: auto;
  left: auto;
  display: block;
  width: 100%;
  height: 100%;
  min-height: 460px;
  z-index: auto;
}
*{box-sizing:border-box}
[hidden]{display:none!important}
button,textarea{font:inherit;color:inherit}
button{background:none;border:0;cursor:pointer;padding:0}
button:disabled{cursor:default;opacity:.45}
button:focus-visible,a:focus-visible,summary:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
svg{display:block;flex-shrink:0}
.launcher-wrap{position:relative;float:right}
:host([position=bottom-left]) .launcher-wrap{float:left}
:host([layout=inline]) .launcher-wrap{display:none}
.launch{position:relative;display:flex;align-items:center;justify-content:center;gap:8px;color:var(--accent-ink);background:var(--accent);box-shadow:0 8px 24px rgba(17,69,189,.28);border-radius:999px;height:52px;min-width:52px;padding:0 18px;font-weight:600;transition:transform .16s ease,filter .16s ease}
.launch:hover{filter:brightness(.95);transform:translateY(-1px)}
.launch:active{transform:translateY(0)}
.launch[aria-expanded=true]{width:52px;padding:0}
.badge{position:absolute;top:-4px;right:-4px;min-width:20px;height:20px;padding:0 5px;border-radius:999px;background:var(--badge-bg);color:#fff;font-size:11px;font-weight:700;line-height:20px;text-align:center;box-shadow:0 0 0 2px var(--paper);pointer-events:none}
section{position:absolute;bottom:64px;right:0;display:flex;flex-direction:column;width:min(var(--panel-w),calc(100vw - 32px));height:min(var(--panel-h),calc(100dvh - 110px));background:var(--paper);border-radius:var(--radius);box-shadow:var(--shadow);overflow:hidden;border:1px solid var(--line);transform-origin:bottom right;transition:width .22s ease,height .22s ease;animation:klozon-pop .18s cubic-bezier(.16,1,.3,1)}
:host([position=bottom-left]) section{right:auto;left:0;transform-origin:bottom left}
section[data-expanded=true]{width:min(var(--panel-w-wide),calc(100vw - 32px));height:min(calc(100dvh - 110px),820px)}
:host([layout=inline]) section{position:relative;bottom:auto;right:auto;left:auto;width:100%;height:100%;max-height:none;border-radius:var(--chat-inline-radius,16px);box-shadow:var(--chat-inline-shadow,none);animation:none}
@keyframes klozon-pop{from{opacity:0;transform:translateY(8px) scale(.97)}to{opacity:1;transform:translateY(0) scale(1)}}
header{display:flex;align-items:center;gap:10px;padding:13px 14px 13px 16px;background:var(--chat-header-bg,var(--paper));color:var(--chat-header-color,var(--ink));border-bottom:1px solid var(--line)}
.logo{width:32px;height:32px;border-radius:10px;background:#fff;border:1px solid var(--line);display:grid;place-items:center;flex-shrink:0;overflow:hidden}
.logo img{width:22px;height:22px;object-fit:contain}
.title-wrap{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}
.title-row{display:flex;align-items:center;gap:6px;min-width:0}
header strong{font-size:15px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.online-dot{width:8px;height:8px;border-radius:999px;background:var(--online);flex-shrink:0;box-shadow:0 0 0 2px color-mix(in srgb,var(--online) 25%,transparent)}
.subtitle{font-size:11.5px;line-height:1.3;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.header-tools{display:flex;align-items:center;gap:2px;flex-shrink:0}
header button{width:30px;height:30px;display:grid;place-items:center;border-radius:8px;color:var(--muted);transition:background .14s ease,color .14s ease}
header button:hover{background:var(--tint);color:var(--ink)}
.slot-banner{font-size:12.5px}
.slot-banner:empty{display:none}
:host([variant=branded]) header{background:var(--chat-header-bg,var(--accent));color:var(--chat-header-color,var(--accent-ink));border-bottom-color:transparent}
:host([variant=branded]) .subtitle{color:color-mix(in srgb,var(--accent-ink) 78%,transparent)}
:host([variant=branded]) header button{color:color-mix(in srgb,var(--accent-ink) 85%,transparent)}
:host([variant=branded]) header button:hover{background:rgba(255,255,255,.16);color:var(--accent-ink)}
:host([variant=branded]) .logo{border-color:rgba(255,255,255,.25)}
:host([variant=soft]) section{border-color:transparent;box-shadow:0 20px 56px rgba(15,23,42,.12),0 2px 12px rgba(15,23,42,.05)}
:host([variant=soft]) header{border-bottom-color:color-mix(in srgb,var(--line) 65%,transparent);background:var(--tint)}
main{overflow:auto;overscroll-behavior:contain;flex:1;padding:18px 20px;overflow-wrap:anywhere;scrollbar-width:thin;scrollbar-color:var(--line) transparent}
main::-webkit-scrollbar{width:6px}
main::-webkit-scrollbar-thumb{background:var(--line);border-radius:999px}
.intro{padding:8px 0 18px}
.intro h2{font-size:21px;line-height:1.35;margin:0 0 8px;font-weight:600;letter-spacing:-.01em}
.intro p{margin:0;color:var(--muted);line-height:1.6}
.suggestions{margin-bottom:12px}
.suggest{display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;text-align:left;padding:10px 14px;margin-top:8px;border:1px solid var(--line);border-radius:12px;background:var(--paper);transition:background .15s ease,border-color .15s ease}
.suggest:hover{background:var(--tint);border-color:color-mix(in srgb,var(--accent) 40%,var(--line))}
.thread{display:flex;flex-direction:column;gap:20px}
.turn{display:flex;flex-direction:column}
.prompt-wrap{display:flex;flex-direction:column;align-items:flex-end;margin-bottom:14px}
.user{background:var(--bubble);color:var(--chat-user-color,var(--ink));border-radius:18px 18px 6px 18px;width:fit-content;max-width:86%;padding:9px 14px;font-size:15px;line-height:1.6;white-space:pre-wrap}
:host([variant=branded]) .user{background:var(--chat-user-bg,var(--accent));color:var(--chat-user-color,var(--accent-ink))}
.prompt-actions{display:flex;align-items:center;gap:10px;margin-top:4px;opacity:0;transition:opacity .15s ease}
.prompt-wrap:hover .prompt-actions,.prompt-wrap:focus-within .prompt-actions{opacity:1}
.edit-box{width:100%;border:1px solid var(--accent);border-radius:14px;padding:10px;background:var(--paper)}
.edit-box textarea{width:100%;font-size:14px;line-height:1.6;min-height:48px;max-height:160px}
.edit-controls{display:flex;justify-content:flex-end;gap:8px;margin-top:8px}
.btn-ghost,.btn-primary{font-size:12px;line-height:1;padding:6px 12px;border-radius:8px;font-weight:500}
.btn-ghost{border:1px solid var(--line);color:var(--muted)}
.btn-ghost:hover{background:var(--tint);color:var(--ink)}
.btn-primary{background:var(--accent);color:var(--accent-ink)}
.btn-primary:hover{filter:brightness(.94)}
article{display:flex;flex-direction:column}
.author-row{display:flex;align-items:center;gap:8px;margin-bottom:4px}
.author{font-size:12px;font-weight:600;color:var(--muted)}
.sender-tag{font-size:10.5px;line-height:1;padding:2px 6px;border-radius:999px;background:var(--accent-soft);color:var(--accent);font-weight:600}
.system-notice{align-self:center;max-width:90%;padding:4px 12px;border-radius:999px;background:var(--tint);color:var(--muted);font-size:12px;line-height:1.5;text-align:center}
.timestamp{font-size:11px;color:var(--muted);opacity:.75}
.typing{display:inline-flex;align-items:center;gap:8px;color:var(--muted);font-size:14px;padding:2px 0}
.dots{display:inline-flex;align-items:center;gap:4px}
.dots i{display:block;width:5px;height:5px;border-radius:999px;background:var(--accent);opacity:.45;animation:klozon-dot 1.2s infinite ease-in-out}
.dots i:nth-child(2){animation-delay:.18s}
.dots i:nth-child(3){animation-delay:.36s}
@keyframes klozon-dot{0%,80%,100%{transform:scale(.8);opacity:.35}40%{transform:scale(1.15);opacity:1}}
.md{font-size:15px;line-height:1.7;color:var(--ink);display:flex;flex-direction:column;gap:10px}
.md p,.md ul,.md ol,.md blockquote,.md h3,.md h4,.md pre,.md hr{margin:0}
.md h3{font-size:16px;font-weight:600;line-height:1.4;padding-top:4px}
.md h4{font-size:15px;font-weight:600;line-height:1.4;padding-top:2px}
.md ul,.md ol{padding-left:20px;display:flex;flex-direction:column;gap:4px}
.md li{padding-left:2px}
.md code{background:var(--tint);padding:2px 6px;border-radius:5px;font-family:var(--font-mono);font-size:13px}
.md .md-code{border:1px solid var(--line);border-radius:12px;background:var(--tint);overflow:hidden}
.md .md-code-bar{display:flex;align-items:center;justify-content:space-between;padding:5px 10px 5px 12px;border-bottom:1px solid var(--line)}
.md .md-code-lang{font-family:var(--font-mono);font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted)}
.md .md-code-copy{font-size:11px;color:var(--muted);padding:2px 6px;border-radius:5px}
.md .md-code-copy:hover{background:var(--paper);color:var(--accent)}
.md .md-code pre{overflow-x:auto;padding:10px 12px;font-family:var(--font-mono);font-size:12.5px;line-height:1.6}
.md .md-code pre code{background:none;padding:0;border-radius:0;font-size:inherit}
.md blockquote{border-left:2px solid var(--accent);padding-left:12px;color:var(--muted);font-size:14px}
.md hr{border:0;border-top:1px solid var(--line)}
.md a{color:var(--accent);text-decoration:underline;text-underline-offset:2px}
.md a.md-cite{display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;padding:0 5px;margin:0 2px;border-radius:999px;background:var(--accent-soft);color:var(--accent);font-size:11px;font-weight:600;line-height:1;text-decoration:none;vertical-align:1px;transition:background .14s ease,color .14s ease}
.md a.md-cite:hover{background:var(--accent);color:var(--accent-ink)}
.md .md-table{overflow-x:auto;border:1px solid var(--line);border-radius:8px}
.md table{width:100%;border-collapse:collapse;font-size:13px;text-align:left}
.md th,.md td{padding:6px 10px;border-bottom:1px solid var(--line);vertical-align:top}
.md thead th{background:var(--tint);font-weight:600}
.md tbody tr:last-child td{border-bottom:0}
.caret{display:inline-block;width:6px;height:14px;background:var(--accent);vertical-align:middle;animation:klozon-pulse 1s infinite}
@keyframes klozon-pulse{0%,100%{opacity:1}50%{opacity:.25}}
.links{display:flex;gap:6px;flex-wrap:wrap;margin-top:10px}
.links:empty{display:none}
.links a{display:inline-flex;align-items:center;gap:5px;font-size:12px;color:var(--muted);text-decoration:none;padding:3px 9px;border-radius:7px;background:var(--tint);transition:color .14s ease}
.links a:hover{color:var(--accent)}
.links .link-idx{display:inline-flex;align-items:center;justify-content:center;min-width:15px;height:15px;padding:0 4px;border-radius:999px;background:var(--accent-soft);color:var(--accent);font-size:10px;font-weight:600;line-height:1}
.meta-bar{display:flex;flex-wrap:wrap;align-items:flex-start;gap:14px;margin-top:10px;font-size:12px;color:var(--muted)}
.meta-bar:empty{display:none}
.action-btn,.meta-bar summary{display:inline-flex;align-items:center;gap:4px;height:20px;line-height:1;font-size:12px;color:var(--muted);cursor:pointer;list-style:none}
.meta-bar summary::-webkit-details-marker{display:none}
.action-btn:hover,.meta-bar summary:hover{color:var(--accent)}
.action-btn[aria-pressed=true]{color:var(--accent);font-weight:600}
.receipt-id{display:block;margin-top:2px;font-family:var(--font-mono);font-size:11px;color:var(--muted)}
.slot-toolbar{padding:6px 14px 0}
.slot-toolbar:empty{display:none}
.quick-bar{display:flex;flex-wrap:wrap;gap:8px;padding:8px 14px 4px}
.quick-bar:empty{display:none}
.quick-chip{border:1px solid var(--line);background:var(--paper);color:var(--ink);border-radius:999px;padding:4px 12px;font-size:13px;transition:background .15s ease,border-color .15s ease,color .15s ease}
.quick-chip:hover{background:var(--tint);border-color:var(--accent);color:var(--accent)}
.composer-wrap{margin:6px 14px 10px;border:1px solid var(--line);border-radius:15px;padding:8px 10px;background:var(--paper);transition:border-color .15s ease}
.composer-wrap:focus-within{border-color:var(--muted)}
.composer-extra{display:block}
form{display:flex;align-items:flex-end;gap:8px;margin:0}
.composer-prefix{display:flex;align-items:center;flex-shrink:0}
textarea{flex:1;min-width:0;resize:none;outline:0;background:none;line-height:22px;padding:4px 2px;border:none;max-height:106px}
.send{background:var(--accent);color:var(--accent-ink);width:34px;height:34px;flex-shrink:0;border-radius:11px;display:grid;place-items:center;transition:opacity .15s ease}
.send:hover{opacity:.9}
footer{padding:0 12px 10px;font-size:11px;text-align:center;color:var(--muted)}
@media(max-width:520px){
  :host(:not([layout=inline])){right:12px;bottom:max(12px,env(safe-area-inset-bottom))}
  :host([position=bottom-left]:not([layout=inline])){right:auto;left:12px}
  :host(:not([layout=inline])) section{position:fixed;inset:0;width:100vw;height:100dvh;border-radius:0;border:none;padding-bottom:env(safe-area-inset-bottom)}
  :host(:not([layout=inline])) header{padding-top:max(14px,env(safe-area-inset-top))}
  .expand{display:none!important}
  textarea{font-size:16px}
  .launch[aria-expanded=true]{display:none}
  .prompt-actions{opacity:1}
}
:host([theme=dark]),:host-context([data-theme=dark]){
  color-scheme:dark;
  --paper:var(--chat-bg,#16181d);
  --ink:var(--chat-text,#f1f5f9);
  --muted:var(--chat-muted,#94a3b8);
  --tint:var(--chat-surface,#22262f);
  --line:var(--chat-border,#303643);
  --bubble:var(--chat-user-bg,#292e3a);
  --accent:var(--chat-accent-dark,var(--chat-accent,#60a5fa));
  --accent-ink:var(--chat-accent-text-dark,#0b1120);
  --accent-soft:var(--chat-accent-soft-dark,#1e2a3f);
  --shadow:0 20px 56px rgba(0,0,0,.48),0 2px 10px rgba(0,0,0,.28);
}
`;
