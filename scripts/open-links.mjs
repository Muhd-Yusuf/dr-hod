// The last look before an engine article goes live: every link it gives into this site is opened, and every picture.
// A link that answers 404/410 loses its <a> and keeps its words; a picture without an address, with a made-up name
// ("after-section-3-placeholder") or that is not there goes with its frame and caption. The engine checks too, but
// hourly, and an article can become ready, or a page can go, after its last round (task 64292).
// No answer, 403, 429 and 5xx prove nothing about an address of ours: it stays, and all of them do when the home page
// does not open. The real hero picture is not in the text: optimize-images.mjs brings it.
//
// Run: node scripts/open-links.mjs   (after seo-engine-approve.mjs, before the build)
import fs from "node:fs";
import path from "node:path";

const FILE = path.join(path.resolve(import.meta.dirname, ".."), "data", "engine-articles.json");
const SITE = (process.env.SITE_BASE || "https://www.dr-hod.info").replace(/\/$/, "");
const ANCHOR = /<a\b[^>]*?\shref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))[^>]*>([\s\S]*?)<\/a>/gi;
const IMG = /<img\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi;
const SRC = /\ssrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i;
const FIGURE = /<figure\b[^>]*>[\s\S]*?<\/figure>/gi;
const LEFT_EMPTY = /<picture\b[^>]*>(?:\s|<source\b[^>]*>)*<\/picture>|<a\b[^>]*\shref[^>]*>\s*<\/a>|<p\b[^>]*>\s*<\/p>/gi;
const bare = (host) => host.replace(/^www\./, "");
const plain = (s) => s.replaceAll("&amp;", "&").trim();
const src = (tag) => { const m = SRC.exec(tag); return m ? plain(m[1] ?? m[2] ?? m[3] ?? "") : ""; };
const madeUp = (s) => !s || /placeholder/i.test(s) || !(s.startsWith("/") || /^[a-z][a-z0-9+.-]*:/i.test(s));

const full = (href) => {
  try {
    const u = new URL(plain(href), SITE + "/");
    u.hash = "";
    return /^https?:$/.test(u.protocol) ? u.href : "";
  } catch {
    return "";
  }
};
const ours = (url) => Boolean(url) && bare(new URL(url).hostname) === bare(new URL(SITE).hostname);
const own = (href) => { const u = full(href); return ours(u) ? u : ""; };
const status = async (url) => {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
    await res.body?.cancel();
    return res.status;
  } catch {
    return 0;
  }
};

const data = JSON.parse(fs.readFileSync(FILE, "utf8"));
const before = JSON.stringify(data);
const going = (data.articles || []).filter((a) => a.approved && !a.published_at);

function takeOff(a, bad) {
  const off = (tag) => { console.log(`picture taken off: ${src(tag) || "no address"} in /blog/${a.slug}/`); return ""; };
  const old = a.body_html || "";
  let html = old.replace(FIGURE, (whole) => {
    const tags = whole.match(IMG) || [];
    if (!tags.length || /<(table|video|audio|iframe|svg|pre|blockquote)\b/i.test(whole) || !tags.every((t) => bad(src(t)))) return whole;
    tags.forEach(off);
    return "";
  }).replace(IMG, (tag) => (bad(src(tag)) ? off(tag) : tag));
  if (html === old) return;
  for (let last = ""; last !== html; ) { last = html; html = html.replace(LEFT_EMPTY, ""); }
  a.body_html = html;
}

for (const a of going) takeOff(a, madeUp);
const links = going.flatMap((a) => [...(a.body_html || "").matchAll(ANCHOR)].map((m) => own(m[1] ?? m[2] ?? m[3])));
const pictures = going.flatMap((a) => ((a.body_html || "").match(IMG) || []).map((t) => full(src(t))));
const urls = [...new Set([...links, ...pictures])].filter(Boolean);
const dead = new Set();
if (urls.length && (await status(SITE + "/")) !== 200) {
  console.log("links not checked: the home page does not open");
} else {
  for (let i = 0; i < urls.length; i += 5) {
    await Promise.all(urls.slice(i, i + 5).map(async (u) => {
      const code = await status(u);
      if ([404, 410].includes(code) || (code === 0 && !ours(u))) dead.add(u);
    }));
  }
  for (const a of dead.size ? going : []) {
    takeOff(a, (s) => dead.has(full(s)));
    a.body_html = a.body_html.replace(ANCHOR, (whole, d, s, u, words) => {
      const href = d ?? s ?? u;
      if (!dead.has(own(href))) return whole;
      console.log(`link taken off, words stay: ${href} in /blog/${a.slug}/`);
      return words;
    });
  }
  console.log(`links opened before publishing: ${urls.length} in ${going.length} article(s), ${dead.size} dead`);
}
if (JSON.stringify(data) !== before) fs.writeFileSync(FILE, JSON.stringify(data, null, 2) + "\n", "utf8");
