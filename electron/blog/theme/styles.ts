// ============================================================
// Blog 固定主题 CSS（Butterfly 风格子集）
// ============================================================

export const BLOG_CSS = String.raw`
:root{
  --accent:#49b1f5;
  --accent-soft:color-mix(in srgb,var(--accent) 12%,transparent);
  --accent-border:color-mix(in srgb,var(--accent) 40%,transparent);
  --bg:#f7f9fc;
  --bg-soft:#eef3f8;
  --card:#ffffff;
  --text:#1f2d3d;
  --text-strong:#15202b;
  --muted:#6b7a8c;
  --border:rgba(31,45,61,.09);
  --shadow:0 10px 30px rgba(31,45,61,.07);
  --shadow-hover:0 18px 42px rgba(31,45,61,.14);
  --nav-bg:rgba(255,255,255,.86);
  --code-bg:#f6f8fa;
  --code-bar:#eef2f6;
  --hl-text:#24292f;
  --hl-comment:#6e7781;
  --hl-keyword:#cf222e;
  --hl-string:#0a3069;
  --hl-number:#0550ae;
  --hl-title:#8250df;
  --hl-attr:#116329;
  --hl-built:#953800;
  --hl-deleted:#82071e;
  --hl-added:#116329;
  color-scheme:light;
}
[data-theme="dark"]{
  --accent-soft:color-mix(in srgb,var(--accent) 16%,transparent);
  --accent-border:color-mix(in srgb,var(--accent) 45%,transparent);
  --bg:#121619;
  --bg-soft:#1a2025;
  --card:#1b2126;
  --text:#c9d3dd;
  --text-strong:#eef4fa;
  --muted:#8b9aab;
  --border:rgba(255,255,255,.08);
  --shadow:0 12px 34px rgba(0,0,0,.35);
  --shadow-hover:0 20px 46px rgba(0,0,0,.5);
  --nav-bg:rgba(18,22,25,.88);
  --code-bg:#161b22;
  --code-bar:#1d242c;
  --hl-text:#c9d1d9;
  --hl-comment:#8b949e;
  --hl-keyword:#ff7b72;
  --hl-string:#a5d6ff;
  --hl-number:#79c0ff;
  --hl-title:#d2a8ff;
  --hl-attr:#7ee787;
  --hl-built:#ffa657;
  --hl-deleted:#ffa198;
  --hl-added:#7ee787;
  color-scheme:dark;
}
@media (prefers-color-scheme: dark){
  :root:not([data-theme="light"]){
    --accent-soft:color-mix(in srgb,var(--accent) 16%,transparent);
    --accent-border:color-mix(in srgb,var(--accent) 45%,transparent);
    --bg:#121619;
    --bg-soft:#1a2025;
    --card:#1b2126;
    --text:#c9d3dd;
    --text-strong:#eef4fa;
    --muted:#8b9aab;
    --border:rgba(255,255,255,.08);
    --shadow:0 12px 34px rgba(0,0,0,.35);
    --shadow-hover:0 20px 46px rgba(0,0,0,.5);
    --nav-bg:rgba(18,22,25,.88);
    --code-bg:#161b22;
    --code-bar:#1d242c;
    --hl-text:#c9d1d9;
    --hl-comment:#8b949e;
    --hl-keyword:#ff7b72;
    --hl-string:#a5d6ff;
    --hl-number:#79c0ff;
    --hl-title:#d2a8ff;
    --hl-attr:#7ee787;
    --hl-built:#ffa657;
    --hl-deleted:#ffa198;
    --hl-added:#7ee787;
    color-scheme:dark;
  }
}
*,*::before,*::after{box-sizing:border-box}
html{scroll-behavior:smooth;-webkit-text-size-adjust:100%}
body{
  margin:0;
  font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif;
  background:var(--bg);
  color:var(--text);
  font-size:15px;
  line-height:1.7;
  -webkit-font-smoothing:antialiased;
  transition:background-color .25s ease,color .25s ease;
}
a{color:var(--accent);text-decoration:none;transition:color .18s ease}
a:hover{color:color-mix(in srgb,var(--accent) 78%,#000)}
img{max-width:100%}
button{font:inherit;color:inherit}
.container{width:min(1200px,calc(100% - 40px));margin:0 auto}
.skip-link{position:absolute;left:-999px;top:0;background:var(--accent);color:#fff;padding:8px 14px;border-radius:0 0 8px 0;z-index:100}
.skip-link:focus{left:0}

/* ---------- 顶部导航 ---------- */
.site-header{
  position:sticky;top:0;z-index:40;
  background:var(--nav-bg);
  backdrop-filter:blur(16px) saturate(160%);
  border-bottom:1px solid var(--border);
}
.nav-inner{display:flex;align-items:center;gap:20px;height:66px}
.brand{display:flex;align-items:center;gap:11px;font-weight:700;font-size:17px;color:var(--text-strong);min-width:0}
.brand-mark{
  width:34px;height:34px;flex:none;border-radius:11px;
  display:grid;place-items:center;font-size:16px;font-weight:800;color:#fff;
  background:linear-gradient(135deg,var(--accent),#7cc7ff);
  box-shadow:0 6px 18px color-mix(in srgb,var(--accent) 38%,transparent);
}
.brand-text{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.nav-links{display:flex;align-items:center;gap:4px;margin-left:auto}
.nav-link{padding:8px 15px;border-radius:999px;font-size:14px;font-weight:500;color:var(--muted);white-space:nowrap}
.nav-link:hover{color:var(--accent);background:var(--accent-soft)}
.nav-link.active{color:var(--accent);background:var(--accent-soft);font-weight:600}
.nav-actions{display:flex;align-items:center;gap:6px}
.icon-button{
  width:38px;height:38px;flex:none;display:inline-flex;align-items:center;justify-content:center;
  background:transparent;border:1px solid transparent;border-radius:11px;color:var(--muted);
  cursor:pointer;transition:color .18s ease,background .18s ease,border-color .18s ease;
}
.icon-button:hover{color:var(--accent);background:var(--accent-soft);border-color:var(--accent-border)}
.icon-button svg{width:18px;height:18px;display:block}
.nav-toggle{display:none}
.theme-toggle .icon-moon{display:none}
[data-theme="dark"] .theme-toggle .icon-sun{display:none}
[data-theme="dark"] .theme-toggle .icon-moon{display:block}
@media (prefers-color-scheme: dark){
  :root:not([data-theme="light"]) .theme-toggle .icon-sun{display:none}
  :root:not([data-theme="light"]) .theme-toggle .icon-moon{display:block}
}

/* ---------- Hero ---------- */
.hero{
  position:relative;overflow:hidden;display:grid;place-items:center;text-align:center;color:#fff;
  background:linear-gradient(135deg,#16263c,#22384f 45%,#2d5875);
}
.hero::before{
  content:"";position:absolute;inset:0;
  background:
    radial-gradient(circle at 18% 18%,rgba(73,177,245,.42),transparent 44%),
    radial-gradient(circle at 82% 24%,rgba(124,199,255,.32),transparent 42%),
    radial-gradient(circle at 50% 120%,rgba(0,0,0,.5),transparent 62%);
}
.hero::after{
  content:"";position:absolute;inset:0;opacity:.16;
  background-image:radial-gradient(rgba(255,255,255,.8) 1px,transparent 1px);
  background-size:22px 22px;
  mask-image:linear-gradient(to bottom,rgba(0,0,0,.7),transparent 78%);
}
.hero-inner{position:relative;z-index:1;padding:86px 20px 96px;max-width:820px}
.hero-title{margin:0 0 14px;font-size:clamp(30px,5vw,48px);line-height:1.25;letter-spacing:.015em;text-shadow:0 4px 24px rgba(0,0,0,.35)}
.hero-subtitle{margin:0 auto;max-width:640px;font-size:clamp(14px,2vw,17px);color:rgba(255,255,255,.82)}
.hero-wave{position:absolute;left:0;right:0;bottom:-1px;z-index:1;line-height:0}
.hero-wave svg{width:100%;height:60px;display:block}
.hero-wave path{fill:var(--bg)}
.hero--compact .hero-inner{padding:56px 20px 64px}
.hero--compact .hero-title{font-size:clamp(26px,4vw,38px)}
.hero-cover{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:.5;z-index:0}
.hero::before{z-index:0}

/* ---------- 布局 ---------- */
.page-body{padding:34px 0 66px}
.layout{display:grid;grid-template-columns:minmax(0,1fr) 320px;gap:28px;align-items:start}
.layout--post{grid-template-columns:minmax(0,1fr) 300px}
.layout--post.no-aside{grid-template-columns:minmax(0,1fr)}
.layout--plain{grid-template-columns:minmax(0,1fr)}
.sidebar{display:flex;flex-direction:column;gap:20px;position:sticky;top:90px}
.card{background:var(--card);border:1px solid var(--border);border-radius:16px;box-shadow:var(--shadow);overflow:hidden}
.card-head{
  display:flex;align-items:center;gap:8px;padding:13px 18px;
  font-size:13px;font-weight:600;letter-spacing:.04em;color:var(--muted);
  border-bottom:1px solid var(--border);background:color-mix(in srgb,var(--bg-soft) 55%,transparent);
}
.card-head svg{width:15px;height:15px;color:var(--accent)}
.card-body{padding:16px 18px}
.card-body--tight{padding:10px 10px}

/* ---------- 作者 / 侧栏 ---------- */
.author-card{text-align:center;padding:28px 18px 24px}
.author-avatar{
  width:82px;height:82px;margin:0 auto 16px;border-radius:50%;
  display:grid;place-items:center;font-size:34px;font-weight:800;color:#fff;
  background:linear-gradient(135deg,var(--accent),#7cc7ff);
  box-shadow:0 10px 28px color-mix(in srgb,var(--accent) 42%,transparent);
}
.author-name{margin:0 0 4px;font-size:18px;font-weight:700;color:var(--text-strong)}
.author-desc{margin:0 0 16px;font-size:13px;color:var(--muted)}
.author-stats{display:flex;justify-content:center;gap:28px}
.author-stats span{font-size:12px;color:var(--muted)}
.author-stats strong{display:block;font-size:19px;line-height:1.4;color:var(--text-strong)}
.side-list{list-style:none;margin:0;padding:0}
.side-list li{display:flex;gap:8px;align-items:baseline;padding:7px 8px;border-radius:8px;font-size:13.5px}
.side-list li:hover{background:var(--accent-soft)}
.side-list a{color:var(--text);display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;min-width:0}
.side-list a:hover{color:var(--accent)}
.side-list .side-date{font-size:12px;color:var(--muted);font-variant-numeric:tabular-nums}
.side-taxonomy{display:flex;flex-wrap:wrap;gap:8px}
.side-taxonomy a{display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;background:var(--bg-soft);border:1px solid var(--border);font-size:12.5px;color:var(--muted)}
.side-taxonomy a:hover{color:var(--accent);border-color:var(--accent-border);background:var(--accent-soft)}
.side-taxonomy .count{font-size:11px;color:var(--accent)}
.site-info{display:grid;grid-template-columns:1fr 1fr;gap:10px;font-size:12.5px;color:var(--muted)}
.site-info strong{display:block;font-size:17px;color:var(--text-strong)}
.announcement{font-size:13.5px;color:var(--muted);line-height:1.75}

/* ---------- 文章卡片 ---------- */
.post-list{display:flex;flex-direction:column;gap:22px}
.post-card{
  display:grid;grid-template-columns:250px minmax(0,1fr);
  background:var(--card);border:1px solid var(--border);border-radius:16px;
  box-shadow:var(--shadow);overflow:hidden;
  transition:transform .22s ease,box-shadow .22s ease,border-color .22s ease;
}
.post-card:hover{transform:translateY(-3px);box-shadow:var(--shadow-hover);border-color:var(--accent-border)}
.post-card--nocover{grid-template-columns:minmax(0,1fr)}
.post-cover{position:relative;display:block;overflow:hidden;min-height:200px;background:linear-gradient(135deg,#243b55,#2f5d7c)}
.post-cover img{width:100%;height:100%;object-fit:cover;display:block;transition:transform .5s ease}
.post-card:hover .post-cover img{transform:scale(1.06)}
.post-cover--empty{display:none}
.post-card-body{padding:22px 26px;display:flex;flex-direction:column;gap:10px;min-width:0}
.post-meta{display:flex;flex-wrap:wrap;align-items:center;gap:8px;font-size:12.5px;color:var(--muted)}
.post-meta svg{width:13px;height:13px;vertical-align:-2px;margin-right:3px}
.meta-chip{padding:2px 9px;border-radius:999px;background:var(--accent-soft);color:var(--accent);font-size:12px;font-weight:500}
.post-card-title{margin:0;font-size:21px;line-height:1.45}
.post-card-title a{color:var(--text-strong)}
.post-card-title a:hover{color:var(--accent)}
.post-excerpt{
  margin:0;font-size:14px;color:var(--muted);
  display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;
}
.tag-list{display:flex;flex-wrap:wrap;gap:7px}
.tag-chip{
  display:inline-block;padding:3px 10px;border-radius:999px;
  background:var(--bg-soft);border:1px solid var(--border);
  color:var(--muted);font-size:12px;line-height:1.6;
}
a.tag-chip:hover{color:var(--accent);border-color:var(--accent-border);background:var(--accent-soft)}
.read-more{display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:600;margin-top:auto}
.read-more svg{width:14px;height:14px;transition:transform .2s ease}
.read-more:hover svg{transform:translateX(4px)}
.empty-state{padding:60px 24px;text-align:center;color:var(--muted);background:var(--card);border:1px dashed var(--border);border-radius:16px}

/* ---------- 分页 ---------- */
.pagination{display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:8px;margin-top:34px}
.page-link{
  min-width:38px;height:38px;padding:0 12px;display:inline-flex;align-items:center;justify-content:center;
  border-radius:10px;background:var(--card);border:1px solid var(--border);
  color:var(--muted);font-size:13.5px;font-variant-numeric:tabular-nums;
}
.page-link:hover{color:var(--accent);border-color:var(--accent-border);background:var(--accent-soft)}
.page-link.active{background:var(--accent);border-color:var(--accent);color:#fff;font-weight:600}
.page-link.disabled{opacity:.42;pointer-events:none}

/* ---------- 页面标题 ---------- */
.page-head{padding:6px 0 22px;display:flex;align-items:flex-end;justify-content:space-between;gap:16px;flex-wrap:wrap}
.page-head h1{margin:0;font-size:28px;line-height:1.3;color:var(--text-strong)}
.page-head p{margin:6px 0 0;color:var(--muted);font-size:14px}
.page-head .page-count{font-size:13px;color:var(--muted)}

/* ---------- 归档 ---------- */
.archive-list{list-style:none;margin:0;padding:0}
.archive-year{margin-bottom:26px}
.archive-year:last-child{margin-bottom:0}
.archive-year-title{display:flex;align-items:center;gap:10px;margin:0 0 8px;font-size:19px;color:var(--text-strong)}
.archive-year-title .year-count{font-size:12px;font-weight:500;padding:1px 9px;border-radius:999px;background:var(--accent-soft);color:var(--accent)}
.archive-item{display:flex;align-items:baseline;gap:14px;padding:10px 12px;border-radius:9px;border-bottom:1px dashed var(--border)}
.archive-item:last-child{border-bottom:none}
.archive-item:hover{background:var(--accent-soft)}
.archive-date{flex:none;width:88px;font-size:13px;color:var(--muted);font-variant-numeric:tabular-nums}
.archive-title{color:var(--text);flex:1;min-width:0}
.archive-item:hover .archive-title{color:var(--accent)}
.archive-cats{font-size:12px;color:var(--muted);flex:none}

/* ---------- 分类 / 标签 ---------- */
.taxonomy-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:12px}
.taxonomy-item{
  display:flex;align-items:center;justify-content:space-between;gap:10px;
  padding:13px 16px;border-radius:12px;background:var(--card);
  border:1px solid var(--border);color:var(--text);box-shadow:var(--shadow);
  transition:transform .18s ease,border-color .18s ease,box-shadow .18s ease;
}
.taxonomy-item:hover{transform:translateY(-2px);border-color:var(--accent-border);box-shadow:var(--shadow-hover);color:var(--accent)}
.taxonomy-item .name{font-size:14px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.taxonomy-item .count{flex:none;font-size:12px;color:var(--accent);background:var(--accent-soft);padding:1px 9px;border-radius:999px}
.tag-cloud{display:flex;flex-wrap:wrap;gap:10px;align-items:center}
.tag-cloud a{
  display:inline-block;padding:6px 14px;border-radius:999px;
  background:var(--card);border:1px solid var(--border);color:var(--muted);
  font-size:13px;box-shadow:var(--shadow);
}
.tag-cloud a:hover{color:var(--accent);border-color:var(--accent-border);background:var(--accent-soft);transform:translateY(-1px)}
.tag-cloud .cloud-count{font-size:11px;color:var(--accent);margin-left:4px}

/* ---------- 文章页 ---------- */
.post-hero{
  position:relative;overflow:hidden;color:#fff;text-align:center;
  background:linear-gradient(135deg,#16263c,#22384f 45%,#2d5875);
}
.post-hero::before{
  content:"";position:absolute;inset:0;z-index:1;
  background:
    linear-gradient(180deg,rgba(10,20,34,.48),rgba(10,20,34,.72)),
    radial-gradient(circle at 25% 15%,rgba(73,177,245,.4),transparent 45%),
    radial-gradient(circle at 78% 70%,rgba(124,199,255,.25),transparent 40%);
}
.post-hero-inner{position:relative;z-index:2;max-width:860px;margin:0 auto;padding:64px 24px 70px}
.post-hero .post-title{margin:12px 0 14px;font-size:clamp(26px,4vw,38px);line-height:1.35;text-shadow:0 4px 22px rgba(0,0,0,.35)}
.post-hero .post-meta{justify-content:center;color:rgba(255,255,255,.78)}
.post-hero .meta-chip{background:rgba(255,255,255,.16);color:#fff;backdrop-filter:blur(6px)}
.post-hero .tag-chip{background:rgba(255,255,255,.12);border-color:rgba(255,255,255,.22);color:rgba(255,255,255,.86)}
.post-hero .tag-chip:hover{color:#fff;background:rgba(255,255,255,.22)}
.post-hero .hero-cover{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:.34;z-index:0}
.post-hero::after{
  content:"";position:absolute;left:0;right:0;bottom:-1px;height:60px;
  background:linear-gradient(to top,var(--bg),transparent);z-index:3;
}
.post-shell{
  position:relative;z-index:2;background:var(--card);border:1px solid var(--border);
  border-radius:18px;box-shadow:var(--shadow);padding:clamp(22px,4vw,48px);
  margin-top:-30px;
}
.post-content{font-size:16px;line-height:1.9;word-wrap:break-word}
.post-content>:first-child{margin-top:0}
.post-content h1,.post-content h2,.post-content h3,.post-content h4{color:var(--text-strong);line-height:1.45;margin:1.7em 0 .7em;scroll-margin-top:88px}
.post-content h1{font-size:28px}
.post-content h2{font-size:23px;padding-bottom:.35em;border-bottom:1px solid var(--border)}
.post-content h2::before{
  content:"";display:inline-block;width:4px;height:18px;margin-right:10px;
  border-radius:2px;background:var(--accent);vertical-align:-2px;
}
.post-content h3{font-size:19px}
.post-content h4{font-size:17px}
.post-content p{margin:0 0 1.15em}
.post-content a{border-bottom:1px solid var(--accent-border)}
.post-content a:hover{border-bottom-color:var(--accent)}
.post-content ul,.post-content ol{padding-left:1.6em;margin:0 0 1.15em}
.post-content li{margin:.3em 0}
.post-content li>ul,.post-content li>ol{margin:.25em 0}
.post-content blockquote{
  margin:1.3em 0;padding:12px 18px;color:var(--muted);
  border-left:3px solid var(--accent);border-radius:0 10px 10px 0;background:var(--accent-soft);
}
.post-content blockquote p:last-child{margin-bottom:0}
.post-content hr{border:none;border-top:1px solid var(--border);margin:2em 0}
.post-content img{border-radius:10px;box-shadow:var(--shadow);cursor:zoom-in;display:block;margin:1.2em auto}
.post-content table{width:100%;border-collapse:collapse;margin:1.3em 0;font-size:14px;display:block;overflow-x:auto}
.post-content th,.post-content td{border:1px solid var(--border);padding:9px 13px;text-align:left}
.post-content thead{background:var(--bg-soft)}
.post-content tbody tr:nth-child(even){background:color-mix(in srgb,var(--bg-soft) 45%,transparent)}
.post-content code{
  font-family:"JetBrains Mono","Fira Code",Consolas,"Courier New",monospace;
  font-size:.88em;background:var(--bg-soft);padding:2px 6px;border-radius:6px;
  color:color-mix(in srgb,var(--accent) 70%,var(--text));
}
.post-content pre{
  position:relative;margin:1.3em 0;padding:44px 18px 16px;overflow:auto;
  background:var(--code-bg);border:1px solid var(--border);border-radius:12px;
  font-size:13.5px;line-height:1.65;tab-size:4;
}
.post-content pre code{
  display:block;background:none;padding:0;border-radius:0;font-size:inherit;
  color:var(--hl-text);white-space:pre;
}
.code-toolbar{
  position:absolute;top:0;left:0;right:0;height:34px;display:flex;align-items:center;justify-content:space-between;
  padding:0 12px 0 14px;background:var(--code-bar);border-bottom:1px solid var(--border);
  font-size:11.5px;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);
}
.code-copy{
  background:transparent;border:1px solid var(--border);border-radius:7px;
  padding:2px 9px;font-size:11.5px;color:var(--muted);cursor:pointer;
}
.code-copy:hover{color:var(--accent);border-color:var(--accent-border);background:var(--accent-soft)}
.hljs-comment,.hljs-quote{color:var(--hl-comment);font-style:italic}
.hljs-keyword,.hljs-selector-tag,.hljs-literal,.hljs-type,.hljs-doctag{color:var(--hl-keyword)}
.hljs-string,.hljs-regexp,.hljs-addition,.hljs-meta .hljs-string{color:var(--hl-string)}
.hljs-number,.hljs-symbol,.hljs-bullet,.hljs-link,.hljs-selector-attr,.hljs-selector-pseudo{color:var(--hl-number)}
.hljs-title,.hljs-section,.hljs-selector-id,.hljs-selector-class{color:var(--hl-title)}
.hljs-attr,.hljs-attribute,.hljs-variable,.hljs-template-variable,.hljs-property{color:var(--hl-attr)}
.hljs-built_in,.hljs-class .hljs-title,.hljs-name,.hljs-tag{color:var(--hl-built)}
.hljs-deletion{color:var(--hl-deleted)}
.hljs-meta{color:var(--muted)}
.hljs-emphasis{font-style:italic}
.hljs-strong{font-weight:700}
.post-footer{margin-top:36px;padding-top:22px;border-top:1px solid var(--border);display:flex;flex-wrap:wrap;gap:10px;align-items:center}
.post-footer .post-tags{display:flex;flex-wrap:wrap;gap:7px}
.post-footer .footer-note{margin-left:auto;font-size:12.5px;color:var(--muted)}
.post-nav{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-top:26px}
.post-nav a{
  display:flex;flex-direction:column;gap:4px;padding:14px 16px;border-radius:12px;
  background:var(--card);border:1px solid var(--border);box-shadow:var(--shadow);color:var(--text);
}
.post-nav a:hover{border-color:var(--accent-border);color:var(--accent);box-shadow:var(--shadow-hover)}
.post-nav .label{font-size:11.5px;letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}
.post-nav .title{font-size:13.5px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.post-nav .next{text-align:right;align-items:flex-end}

/* ---------- 目录 ---------- */
.toc-card{position:sticky;top:90px}
.toc-list{list-style:none;margin:0;padding:6px 0;max-height:calc(100vh - 230px);overflow:auto}
.toc-list a{
  display:block;padding:5px 12px 5px 14px;margin-right:6px;
  border-left:2px solid transparent;color:var(--muted);font-size:13px;line-height:1.55;
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
}
.toc-list a:hover{color:var(--accent);background:var(--accent-soft)}
.toc-list a.active{color:var(--accent);border-left-color:var(--accent);background:var(--accent-soft);font-weight:600}
.toc-list .toc-depth-3{padding-left:30px;font-size:12.5px}

/* ---------- 页脚 / 浮动按钮 ---------- */
.site-footer{margin-top:20px;padding:30px 0 36px;border-top:1px solid var(--border);background:color-mix(in srgb,var(--bg-soft) 55%,var(--bg));font-size:13px;color:var(--muted);text-align:center}
.site-footer .footer-inner{display:flex;flex-direction:column;gap:6px}
.site-footer a{color:var(--muted)}
.site-footer a:hover{color:var(--accent)}
.site-footer svg{width:13px;height:13px;vertical-align:-2px}
.back-to-top{
  position:fixed;right:24px;bottom:28px;z-index:35;
  width:44px;height:44px;border-radius:50%;display:none;place-items:center;
  background:var(--card);border:1px solid var(--border);box-shadow:var(--shadow);
  color:var(--accent);cursor:pointer;
}
.back-to-top.show{display:grid}
.back-to-top:hover{background:var(--accent);color:#fff;border-color:var(--accent)}
.back-to-top svg{width:18px;height:18px}

/* ---------- Lightbox ---------- */
.lightbox{
  position:fixed;inset:0;z-index:80;display:none;place-items:center;
  background:rgba(8,12,17,.88);backdrop-filter:blur(4px);cursor:zoom-out;padding:32px;
}
.lightbox.open{display:grid}
.lightbox img{max-width:94vw;max-height:90vh;border-radius:10px;box-shadow:0 24px 80px rgba(0,0,0,.6)}
.lightbox-hint{position:absolute;bottom:18px;left:0;right:0;text-align:center;color:rgba(255,255,255,.55);font-size:12px}

/* ---------- 响应式 ---------- */
@media (max-width:1024px){
  .layout,.layout--post{grid-template-columns:minmax(0,1fr)}
  .sidebar{position:static;order:2}
  .toc-card{position:static}
  .toc-list{max-height:none}
}
@media (max-width:820px){
  .post-card{grid-template-columns:1fr}
  .post-cover{min-height:210px}
  .post-card--nocover{grid-template-columns:1fr}
}
@media (max-width:760px){
  .container{width:calc(100% - 28px)}
  .nav-inner{height:58px;gap:10px}
  .nav-toggle{display:inline-flex;margin-left:auto}
  .nav-links{
    position:absolute;top:58px;left:0;right:0;margin:0;
    flex-direction:column;align-items:stretch;gap:2px;
    padding:10px 14px 14px;background:var(--card);
    border-bottom:1px solid var(--border);box-shadow:var(--shadow);display:none;
  }
  .site-header.menu-open .nav-links{display:flex}
  .nav-link{padding:10px 14px;border-radius:9px}
  .nav-actions{margin-left:auto}
  .hero-inner{padding:64px 18px 72px}
  .page-body{padding:22px 0 48px}
  .post-hero-inner{padding:48px 18px 58px}
  .post-shell{margin-top:-18px;border-radius:14px}
  .post-nav{grid-template-columns:1fr}
  .archive-date{width:74px}
  .post-footer .footer-note{margin-left:0}
  .taxonomy-grid{grid-template-columns:repeat(auto-fill,minmax(130px,1fr))}
}
@media (max-width:420px){
  .brand-text{max-width:150px}
  .author-stats{gap:20px}
}
@media (prefers-reduced-motion: reduce){
  *,*::before,*::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}
}
@media print{
  .site-header,.sidebar,.site-footer,.back-to-top,.lightbox,.post-nav{display:none!important}
  body{background:#fff;color:#000}
  .post-shell{box-shadow:none;border:none;margin:0;padding:0}
  .layout,.layout--post{display:block}
}
`
