// The last look before an engine article goes live: every link it gives into this site is opened. One that answers
// 404/410 loses its <a> and keeps its words, so Google never follows it into an error. The engine checks too, but
// hourly, and an article can become ready, or a page can go, after its last round (task 64292).
// No answer, 403, 429 and 5xx prove nothing about an address: that link stays, and all of them do when the home page
// does not open.
//
// Run: node scripts/open-links.mjs   (after seo-engine-approve.mjs, before the build)
import fs from "node:fs";
import path from "node:path";

const FILE = path.join(path.resolve(import.meta.dirname, ".."), "data", "engine-articles.json");
const SITE = (process.env.SITE_BASE || "https://www.dr-hod.info").replace(/\/$/, "");
const ANCHOR = /<a\b[^>]*?\shref=(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a>/gi;
const bare = (host) => host.replace(/^www\./, "");

const own = (href) => {
  try {
    const u = new URL(href.replaceAll("&amp;", "&"), SITE + "/");
    u.hash = "";
    return /^https?:$/.test(u.protocol) && bare(u.hostname) === bare(new URL(SITE).hostname) ? u.href : "";
  } catch {
    return "";
  }
};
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
const going = (data.articles || []).filter((a) => a.approved && !a.published_at);
const urls = [...new Set(going.flatMap((a) => [...(a.body_html || "").matchAll(ANCHOR)].map((m) => own(m[2]))))].filter(Boolean);

if (urls.length && (await status(SITE + "/")) !== 200) {
  console.log("links not checked: the home page does not open");
  process.exit(0);
}
const dead = new Set();
for (let i = 0; i < urls.length; i += 5) {
  await Promise.all(urls.slice(i, i + 5).map(async (u) => [404, 410].includes(await status(u)) && dead.add(u)));
}
for (const a of dead.size ? going : []) {
  a.body_html = a.body_html.replace(ANCHOR, (whole, _q, href, words) => {
    if (!dead.has(own(href))) return whole;
    console.log(`link taken off, words stay: ${href} in /blog/${a.slug}/`);
    return words;
  });
}
if (dead.size) fs.writeFileSync(FILE, JSON.stringify(data, null, 2) + "\n", "utf8");
console.log(`links opened before publishing: ${urls.length} in ${going.length} article(s), ${dead.size} dead`);
