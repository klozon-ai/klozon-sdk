export const WIDGET_STYLE = `
:host{
  --accent: var(--chat-accent, #1548be);
  --ink: var(--chat-text, #202124);
  --muted: var(--chat-muted, #646970);
  --line: var(--chat-border, #e4e5e8);
  --paper: var(--chat-bg, #ffffff);
  --tint: var(--chat-surface, #f6f6f7);
  --bubble: var(--chat-user-bg, #f0f0f1);
  --radius: var(--chat-radius, 20px);
  --font: var(--chat-font, system-ui, -apple-system, sans-serif);
  --offset-x: var(--chat-offset-x, 22px);
  --offset-y: var(--chat-offset-y, 20px);
  --panel-w: var(--chat-width, 402px);
  --panel-h: var(--chat-height, 640px);
  color-scheme: light;
  position: fixed;
  right: var(--offset-x);
  bottom: max(var(--offset-y), env(safe-area-inset-bottom));
  z-index: 1000;
  font: 14px/1.6 var(--font);
  color: var(--ink);
  text-align: left;
}
*{box-sizing:border-box}
[hidden]{display:none!important}
button,textarea{font:inherit;color:inherit}
button{background:none;border:0;cursor:pointer;padding:0}
button:disabled{cursor:default;opacity:.45}
button:focus-visible,a:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.launch{float:right;display:flex;align-items:center;justify-content:center;gap:8px;color:#fff;background:var(--accent);box-shadow:0 5px 20px #08235830;border-radius:28px;height:52px;min-width:52px;padding:0 18px;font-weight:600}
.launch[aria-expanded=true]{padding:0}
section{position:absolute;bottom:64px;right:0;display:flex;flex-direction:column;width:min(var(--panel-w),calc(100vw - 32px));height:min(var(--panel-h),calc(100dvh - 110px));background:var(--paper);border-radius:var(--radius);box-shadow:0 12px 48px #0000001f,0 2px 8px #0000000a;overflow:hidden;border:1px solid var(--line)}
header{display:flex;align-items:center;gap:8px;padding:13px 14px 13px 18px;background:var(--chat-header-bg,var(--paper));color:var(--chat-header-color,var(--ink));border-bottom:1px solid var(--line)}
header strong{font-size:15px;font-weight:600;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
header button{padding:6px 8px;border-radius:10px;opacity:.75}
header button:hover{background:var(--tint);opacity:1}
main{overflow:auto;overscroll-behavior:contain;flex:1;padding:18px;overflow-wrap:anywhere}
.intro{padding:8px 0 20px}
.intro h2{font-size:20px;line-height:1.4;margin:0 0 8px}
.intro p{margin:0;color:var(--muted)}
.suggest{display:block;width:100%;text-align:left;padding:10px 14px;margin-top:8px;border:1px solid var(--line);border-radius:12px}
.suggest:hover{background:var(--tint)}
.user{margin:0 0 18px auto;background:var(--bubble);color:var(--chat-user-color,var(--ink));border-radius:16px 16px 4px 16px;width:fit-content;max-width:86%;padding:9px 14px;white-space:pre-wrap}
article{margin-bottom:20px}
article strong{display:block;font-size:12px;font-weight:600;color:var(--muted);margin-bottom:4px}
article p{margin:0;white-space:pre-wrap;line-height:1.7}
.links{display:flex;gap:6px;flex-wrap:wrap;margin-top:10px}
.links:empty{display:none}
.links a{font-size:12px;color:var(--muted);text-decoration:none;padding:3px 9px;border-radius:7px;background:var(--tint)}
.links a:hover{color:var(--accent)}
form{margin:0 14px 12px;border:1px solid var(--line);border-radius:14px;padding:8px 10px;background:var(--paper);display:flex;align-items:flex-end;gap:6px}
textarea{flex:1;min-width:0;resize:none;outline:0;background:none;line-height:22px;padding:4px 2px;border:none;max-height:104px}
.send{background:var(--accent);color:#fff;min-width:34px;height:34px;border-radius:10px;display:grid;place-items:center;font-weight:600}
footer{padding:0 10px 10px;font-size:11px;text-align:center;color:var(--muted)}
@media(max-width:520px){
  :host{right:12px;bottom:max(12px,env(safe-area-inset-bottom))}
  section{position:fixed;inset:0;width:100vw;height:100dvh;border-radius:0;border:none;padding-bottom:env(safe-area-inset-bottom)}
  header{padding-top:max(14px,env(safe-area-inset-top))}
  textarea{font-size:16px}
  .launch[aria-expanded=true]{display:none}
}
:host([theme=dark]),:host-context([data-theme=dark]){
  color-scheme:dark;
  --paper:var(--chat-bg,#1c1d20);
  --ink:var(--chat-text,#f1f1f2);
  --muted:var(--chat-muted,#b3b5ba);
  --tint:var(--chat-surface,#292a2e);
  --line:var(--chat-border,#3c3d42);
  --bubble:var(--chat-user-bg,#35363a);
  --accent:var(--chat-accent-dark,var(--chat-accent,#7ea6ff));
}
`;
