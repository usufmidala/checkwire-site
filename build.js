// Checkwire static site builder.
// Reads content/ and static/, writes a complete website to dist/.
// Run: npm run build
const fs = require("fs");
const path = require("path");
const matter = require("gray-matter");
const { marked } = require("marked");

const ROOT = __dirname;
const OUT = process.env.OUT_DIR || path.join(ROOT, "dist");
const STORIES_DIR = process.env.STORIES_DIR || path.join(ROOT, "content", "stories");
const site = JSON.parse(fs.readFileSync(path.join(ROOT, "site.config.json"), "utf8"));
const BASE = site.url.replace(/\/$/, "");

// ---------- helpers ----------
const esc = (s = "") =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const slugify = (s) =>
  String(s).toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/[\s_]+/g, "-").replace(/-+/g, "-");
const toDate = (d) => (d instanceof Date ? d : new Date(d));
const fmtDate = (d) =>
  toDate(d).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/London" });
const fmtDateTime = (d) =>
  toDate(d).toLocaleString("en-GB", {
    day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London", timeZoneName: "short",
  });
const iso = (d) => toDate(d).toISOString();
const write = (rel, content) => {
  const file = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
};
const copyDir = (src, dest) => {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const f of fs.readdirSync(src)) {
    const s = path.join(src, f), d = path.join(dest, f);
    fs.statSync(s).isDirectory() ? copyDir(s, d) : fs.copyFileSync(s, d);
  }
};
marked.setOptions({ mangle: false, headerIds: false });

// Verification labels. Keep in sync with content/pages/standards.md
const LABELS = {
  "confirmed":       { text: "Confirmed",       cls: "l-confirmed",  help: "Backed by primary documents or at least two independent sources." },
  "developing":      { text: "Developing",      cls: "l-developing", help: "Facts are still emerging. We will update this story." },
  "unverified":      { text: "Unverified",      cls: "l-unverified", help: "Reported or claimed, but we have not been able to confirm it yet." },
  "false":           { text: "False",           cls: "l-false",      help: "The evidence shows this claim is not true." },
  "misleading":      { text: "Misleading",      cls: "l-misleading", help: "Contains some truth but leaves a wrong impression." },
  "missing context": { text: "Missing context", cls: "l-context",    help: "Accurate in part, but important context is left out." },
};
const labelOf = (s) => (s && LABELS[String(s).toLowerCase()]) || null;
const badge = (s, big = false) => {
  const l = labelOf(s);
  return l ? `<span class="label ${l.cls}${big ? " label-big" : ""}" title="${esc(l.help)}">${esc(l.text)}</span>` : "";
};
const sectionOf = (slug) => site.sections.find((s) => s.slug === slug);

// ---------- load content ----------
function loadStories() {
  const dir = STORIES_DIR;
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith(".md") || f.startsWith("_")) continue;
    const { data, content } = matter(fs.readFileSync(path.join(dir, f), "utf8"));
    if (data.draft) continue;
    // YAML reads an unquoted False/True as a yes/no value; treat it as the label text.
    if (data.label === false) data.label = "False";
    if (data.label === true) data.label = "Confirmed";
    const problems = [];
    if (!data.title) problems.push("title");
    if (!data.date) problems.push("date");
    if (!data.section || !sectionOf(data.section)) problems.push(`section (one of: ${site.sections.map((s) => s.slug).join(", ")})`);
    if (data.label && !labelOf(data.label)) problems.push(`label (one of: ${Object.values(LABELS).map((l) => l.text).join(", ")})`);
    if (problems.length) {
      console.error(`✖ ${f}: missing or invalid ${problems.join(", ")}. Skipped.`);
      continue;
    }
    const slug = data.slug ? slugify(data.slug) : slugify(f.replace(/\.md$/, ""));
    out.push({
      ...data,
      slug,
      url: `/stories/${slug}/`,
      date: toDate(data.date),
      updated: data.updated ? toDate(data.updated) : null,
      sources: data.sources || [],
      known: data.known || [],
      unknown: data.unknown || [],
      corrections: data.corrections || [],
      html: marked.parse(content || ""),
    });
  }
  return out.sort((a, b) => (b.updated || b.date) - (a.updated || a.date));
}
function loadPages() {
  const dir = path.join(ROOT, "content", "pages");
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => f.endsWith(".md")).map((f) => {
    const { data, content } = matter(fs.readFileSync(path.join(dir, f), "utf8"));
    const slug = f.replace(/\.md$/, "");
    const body = content
      .replace(/\{\{contactEmail\}\}/g, site.contactEmail)
      .replace(/\{\{correctionsEmail\}\}/g, site.correctionsEmail)
      .replace(/\{\{name\}\}/g, site.name);
    return { ...data, slug, url: `/${slug}/`, html: marked.parse(body) };
  });
}

// ---------- templates ----------
function layout({ title, description, urlPath, body, type = "website", jsonld = [], extraHead = "", robots = "" }) {
  const fullTitle = title ? `${title} | ${site.name}` : `${site.name}: ${site.tagline}`;
  const canonical = BASE + urlPath;
  const desc = description || site.description;
  const nav = site.sections.map((s) => `<a href="/${s.slug}/">${esc(s.name)}</a>`).join("");
  const socials = Object.entries(site.social).filter(([, v]) => v)
    .map(([k, v]) => `<a href="${esc(v)}" rel="me noopener" target="_blank">${esc(k === "x" ? "X" : k[0].toUpperCase() + k.slice(1))}</a>`).join("");
  return `<!doctype html>
<html lang="${site.language}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(fullTitle)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${canonical}">
${robots ? `<meta name="robots" content="${robots}">` : `<meta name="robots" content="index, follow, max-image-preview:large">`}
<meta property="og:site_name" content="${esc(site.name)}">
<meta property="og:type" content="${type}">
<meta property="og:title" content="${esc(title || site.name)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${canonical}">
<meta property="og:image" content="${BASE}/og-image.png">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#0f1720">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="alternate" type="application/rss+xml" title="${esc(site.name)}" href="/feed.xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Source+Serif+4:opsz,wght@8..60,600;8..60,700&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/styles.css">
${extraHead}
${jsonld.map((j) => `<script type="application/ld+json">${JSON.stringify(j)}</script>`).join("\n")}
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="site-header">
  <div class="wrap header-row">
    <a class="brand" href="/" aria-label="${esc(site.name)} home">
      <svg class="brand-mark" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="7"/><path d="M8 16.5l5 5L24 10.5" fill="none" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
      <span class="brand-name">${esc(site.name)}</span>
    </a>
    <span class="brand-tag">${esc(site.tagline)}</span>
  </div>
  <nav class="wrap site-nav" aria-label="Sections">${nav}<a href="/standards/" class="nav-muted">How we check</a></nav>
</header>
<main id="main">
${body}
</main>
<footer class="site-footer">
  <div class="wrap footer-grid">
    <div>
      <a class="brand brand-footer" href="/"><span class="brand-name">${esc(site.name)}</span></a>
      <p class="footer-about">${esc(site.description)}</p>
    </div>
    <div class="footer-links">
      <a href="/about/">About</a>
      <a href="/standards/">Our standards</a>
      <a href="/corrections/">Corrections</a>
      <a href="/contact/">Contact &amp; tips</a>
      <a href="/feed.xml">RSS</a>
      ${socials}
    </div>
  </div>
  <div class="wrap footer-base">© ${new Date().getFullYear()} ${esc(site.name)}. Spotted an error? <a href="/corrections/">Tell us</a>.</div>
</footer>
</body>
</html>`;
}

function card(s, { lead = false } = {}) {
  const sec = sectionOf(s.section);
  return `<article class="card${lead ? " card-lead" : ""}">
  <div class="card-meta">${badge(s.label)}<a class="kicker" href="/${sec.slug}/">${esc(sec.name)}</a>${s.type ? `<span class="type">${esc(s.type)}</span>` : ""}</div>
  <h${lead ? 2 : 3} class="card-title"><a href="${s.url}">${esc(s.title)}</a></h${lead ? 2 : 3}>
  ${s.summary ? `<p class="card-summary">${esc(s.summary)}</p>` : ""}
  <div class="card-foot"><time datetime="${iso(s.updated || s.date)}">${s.updated ? "Updated " : ""}${fmtDate(s.updated || s.date)}</time>${s.sources.length ? `<span>· ${s.sources.length} source${s.sources.length > 1 ? "s" : ""}</span>` : ""}</div>
</article>`;
}

const emptyState = (what) => `<div class="empty">
  <p class="empty-title">No ${esc(what)} published yet.</p>
  <p>Every Checkwire story is checked before it goes up. The first ones are on their way. <a href="/standards/">See how we check</a>.</p>
</div>`;

function homePage(stories) {
  const [lead, ...rest] = stories;
  const sectionBlocks = site.sections.map((sec) => {
    const items = stories.filter((s) => s.section === sec.slug && s !== lead).slice(0, 4);
    if (!items.length) return "";
    return `<section class="sec-block">
  <div class="sec-head"><h2><a href="/${sec.slug}/">${esc(sec.name)}</a></h2><a class="more" href="/${sec.slug}/">More ${esc(sec.name)} →</a></div>
  <div class="grid">${items.map((s) => card(s)).join("")}</div>
</section>`;
  }).join("");
  const body = `<div class="wrap">
  <section class="promise">
    <p><strong>Every story shows its working.</strong> We label what is confirmed and what is not, and list the sources so you can check them yourself.</p>
    <a href="/standards/">How we check →</a>
  </section>
  ${lead ? `<section class="top">${card(lead, { lead: true })}<div class="latest"><h2 class="latest-h">Latest</h2>${rest.slice(0, 5).map((s) => card(s)).join("") || `<p class="muted">More checked stories coming soon.</p>`}</div></section>` : emptyState("stories")}
  ${sectionBlocks}
</div>`;
  return layout({
    title: "",
    urlPath: "/",
    body,
    jsonld: [
      { "@context": "https://schema.org", "@type": "NewsMediaOrganization", name: site.name, url: BASE + "/", logo: BASE + "/logo.png",
        publishingPrinciples: BASE + "/standards/", correctionsPolicy: BASE + "/corrections/", verificationFactCheckingPolicy: BASE + "/standards/",
        sameAs: Object.values(site.social).filter(Boolean) },
      { "@context": "https://schema.org", "@type": "WebSite", name: site.name, url: BASE + "/" },
    ],
  });
}

function sectionPage(sec, stories) {
  const items = stories.filter((s) => s.section === sec.slug);
  const body = `<div class="wrap">
  <header class="page-head"><h1>${esc(sec.name)}</h1><p class="lede">${esc(sec.blurb)}</p></header>
  ${items.length ? `<div class="grid grid-list">${items.map((s) => card(s)).join("")}</div>` : emptyState(`${sec.name} stories`)}
</div>`;
  return layout({ title: sec.name, description: sec.blurb, urlPath: `/${sec.slug}/`, body });
}

function storyPage(s, stories) {
  const sec = sectionOf(s.section);
  const l = labelOf(s.label);
  const shareUrl = encodeURIComponent(BASE + s.url);
  const shareText = encodeURIComponent(s.title);
  const related = stories.filter((x) => x.section === s.section && x.slug !== s.slug).slice(0, 3);
  const list = (arr) => `<ul>${arr.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`;
  const body = `<article class="wrap story">
  <header class="story-head">
    <div class="card-meta"><a class="kicker" href="/${sec.slug}/">${esc(sec.name)}</a>${s.type ? `<span class="type">${esc(s.type)}</span>` : ""}</div>
    <h1>${esc(s.title)}</h1>
    ${s.summary ? `<p class="lede">${esc(s.summary)}</p>` : ""}
    <div class="byline">
      <span>By ${esc(s.author || "Checkwire Desk")}</span>
      <span>Published <time datetime="${iso(s.date)}">${fmtDateTime(s.date)}</time></span>
      ${s.updated ? `<span>Updated <time datetime="${iso(s.updated)}">${fmtDateTime(s.updated)}</time></span>` : ""}
    </div>
  </header>
  ${l ? `<aside class="verdict ${l.cls}-box" aria-label="Checkwire label">
    <div class="verdict-top"><span class="verdict-k">Checkwire label</span>${badge(s.label, true)}</div>
    <p>${esc(s.verdict || l.help)}</p>
  </aside>` : ""}
  ${s.claim ? `<div class="claim"><span class="claim-k">The claim</span><p>${esc(s.claim)}</p></div>` : ""}
  <div class="prose">${s.html}</div>
  ${(s.known.length || s.unknown.length) ? `<section class="kn">
    ${s.known.length ? `<div class="kn-col kn-yes"><h2>What we know</h2>${list(s.known)}</div>` : ""}
    ${s.unknown.length ? `<div class="kn-col kn-no"><h2>What we don't know yet</h2>${list(s.unknown)}</div>` : ""}
  </section>` : ""}
  ${s.sources.length ? `<section class="sources">
    <h2>Sources</h2>
    <ol>${s.sources.map((src) => `<li>${src.url ? `<a href="${esc(src.url)}" rel="noopener nofollow" target="_blank">${esc(src.name)}</a>` : `<span>${esc(src.name)}</span>`}${src.kind ? ` <span class="src-kind">${esc(src.kind)}</span>` : ""}${src.note ? `<p>${esc(src.note)}</p>` : ""}</li>`).join("")}</ol>
  </section>` : ""}
  ${s.corrections.length ? `<section class="corrections-box"><h2>Corrections</h2><ul>${s.corrections.map((c) => `<li>${c.date ? `<strong>${fmtDate(c.date)}:</strong> ` : ""}${esc(c.text || c)}</li>`).join("")}</ul></section>` : ""}
  <div class="share">
    <span>Share</span>
    <a href="https://wa.me/?text=${shareText}%20${shareUrl}" target="_blank" rel="noopener">WhatsApp</a>
    <a href="https://x.com/intent/post?text=${shareText}&url=${shareUrl}" target="_blank" rel="noopener">X</a>
    <a href="https://www.facebook.com/sharer/sharer.php?u=${shareUrl}" target="_blank" rel="noopener">Facebook</a>
    <button type="button" class="copy" data-url="${BASE + s.url}">Copy link</button>
  </div>
  <p class="report">Seen something wrong in this story? <a href="/corrections/">Request a correction</a>.</p>
</article>
${related.length ? `<section class="wrap related"><h2>More from ${esc(sec.name)}</h2><div class="grid">${related.map((r) => card(r)).join("")}</div></section>` : ""}
<script>document.querySelectorAll(".copy").forEach(b=>b.addEventListener("click",()=>{navigator.clipboard&&navigator.clipboard.writeText(b.dataset.url).then(()=>{b.textContent="Copied";setTimeout(()=>b.textContent="Copy link",1500)})}))</script>`;

  const jsonld = [{
    "@context": "https://schema.org", "@type": "NewsArticle",
    headline: s.title.slice(0, 110), description: s.summary || "", datePublished: iso(s.date), dateModified: iso(s.updated || s.date),
    mainEntityOfPage: BASE + s.url, articleSection: sec.name, image: [BASE + "/og-image.png"],
    author: { "@type": "Organization", name: s.author || "Checkwire Desk", url: BASE + "/about/" },
    publisher: { "@type": "NewsMediaOrganization", name: site.name, logo: { "@type": "ImageObject", url: BASE + "/logo.png" } },
  }];
  // Fact-check markup for Google, only when a claim and a rating exist.
  if (s.claim && l && ["false", "misleading", "missing context", "confirmed"].includes(String(s.label).toLowerCase())) {
    jsonld.push({
      "@context": "https://schema.org", "@type": "ClaimReview", url: BASE + s.url, datePublished: iso(s.date),
      claimReviewed: s.claim, author: { "@type": "Organization", name: site.name, url: BASE + "/" },
      reviewRating: { "@type": "Rating", alternateName: l.text },
    });
  }
  return layout({ title: s.title, description: s.summary, urlPath: s.url, body, type: "article", jsonld,
    extraHead: `<meta property="article:published_time" content="${iso(s.date)}"><meta property="article:modified_time" content="${iso(s.updated || s.date)}">` });
}

function basicPage(p) {
  const body = `<div class="wrap narrow"><header class="page-head"><h1>${esc(p.title)}</h1>${p.lede ? `<p class="lede">${esc(p.lede)}</p>` : ""}</header><div class="prose">${p.html}</div></div>`;
  return layout({ title: p.title, description: p.description || p.lede, urlPath: p.url, body });
}

// ---------- feeds ----------
const xmlEsc = (s = "") => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
function sitemap(stories, pages) {
  const urls = [
    { loc: "/", lastmod: stories[0] ? iso(stories[0].updated || stories[0].date) : iso(new Date()) },
    ...site.sections.map((s) => ({ loc: `/${s.slug}/` })),
    ...pages.map((p) => ({ loc: p.url })),
    ...stories.map((s) => ({ loc: s.url, lastmod: iso(s.updated || s.date) })),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${BASE}${u.loc}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ""}</url>`).join("\n")}
</urlset>`;
}
function newsSitemap(stories) {
  const cutoff = Date.now() - 2 * 24 * 3600 * 1000; // Google News: last 2 days only
  const recent = stories.filter((s) => s.date.getTime() >= cutoff);
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">
${recent.map((s) => `  <url><loc>${BASE}${s.url}</loc><news:news><news:publication><news:name>${xmlEsc(site.name)}</news:name><news:language>en</news:language></news:publication><news:publication_date>${iso(s.date)}</news:publication_date><news:title>${xmlEsc(s.title)}</news:title></news:news></url>`).join("\n")}
</urlset>`;
}
function rss(stories) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
<title>${xmlEsc(site.name)}</title><link>${BASE}/</link><description>${xmlEsc(site.description)}</description><language>${site.language}</language>
<atom:link href="${BASE}/feed.xml" rel="self" type="application/rss+xml"/>
${stories.slice(0, 50).map((s) => `<item><title>${xmlEsc(s.title)}</title><link>${BASE}${s.url}</link><guid isPermaLink="true">${BASE}${s.url}</guid><pubDate>${s.date.toUTCString()}</pubDate><category>${xmlEsc(sectionOf(s.section).name)}</category><description>${xmlEsc(s.summary || "")}</description></item>`).join("\n")}
</channel>
</rss>`;
}

// ---------- build ----------
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
copyDir(path.join(ROOT, "static"), OUT);

const stories = loadStories();
const pages = loadPages();

write("index.html", homePage(stories));
for (const sec of site.sections) write(`${sec.slug}/index.html`, sectionPage(sec, stories));
for (const s of stories) write(`stories/${s.slug}/index.html`, storyPage(s, stories));
for (const p of pages) write(`${p.slug}/index.html`, basicPage(p));
write("404.html", layout({ title: "Page not found", urlPath: "/404.html", robots: "noindex",
  body: `<div class="wrap narrow"><header class="page-head"><h1>Page not found</h1><p class="lede">This page doesn't exist or has moved. <a href="/">Go to the homepage</a>.</p></header></div>` }));
write("sitemap.xml", sitemap(stories, pages));
write("news-sitemap.xml", newsSitemap(stories));
write("feed.xml", rss(stories));
write("robots.txt", `User-agent: *\nAllow: /\n\nSitemap: ${BASE}/sitemap.xml\nSitemap: ${BASE}/news-sitemap.xml\n`);

console.log(`✔ Built ${stories.length} stories, ${pages.length} pages, ${site.sections.length} sections → dist/`);
