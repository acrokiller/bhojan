import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const site = new URL("../site/", import.meta.url).pathname;
const read = (f) => readFileSync(join(site, f), "utf8");
const html = read("index.html");

test("page ships a strict content security policy", () => {
  const m = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/);
  assert.ok(m, "CSP meta tag missing");
  const csp = m[1];
  assert.match(csp, /default-src 'none'/);
  assert.match(csp, /script-src 'self'(;|$)/);
  assert.match(csp, /style-src 'self'(;|$)/);
  assert.match(csp, /base-uri 'none'/);
  assert.match(csp, /object-src 'none'/);
  assert.match(csp, /form-action 'none'/);
  assert.ok(!/unsafe-inline|unsafe-eval|\*|https?:/.test(csp), "CSP must not loosen anything");
  assert.ok(html.indexOf("Content-Security-Policy") < html.indexOf("<link"), "CSP must come before any resource");
});

test("no inline script, inline style, inline handlers or external URLs in the page", () => {
  assert.ok(!/<script(?![^>]*\ssrc=)[^>]*>/i.test(html), "inline <script>");
  assert.ok(!/<style[\s>]/i.test(html), "inline <style>");
  assert.ok(!/\sstyle\s*=/i.test(html), "style attribute");
  assert.ok(!/\son[a-z]+\s*=/i.test(html), "inline event handler");
  assert.ok(!/(src|href)\s*=\s*["']?(https?:)?\/\//i.test(html), "external resource");
});

test("code makes no network calls and uses no dynamic code execution", () => {
  for (const f of ["app.js", "logic.js", "sw.js"]) {
    const src = read(f);
    for (const bad of [/\beval\s*\(/, /new\s+Function\b/, /document\.write/, /XMLHttpRequest/, /\bWebSocket\b/, /\bsendBeacon\b/, /\bimportScripts\b/, /https?:\/\//]) {
      assert.ok(!bad.test(src), `${f} matches ${bad}`);
    }
  }
  const app = read("app.js");
  assert.ok(!/\bfetch\s*\(/.test(app), "app.js must not call fetch");
  assert.ok(!/outerHTML|insertAdjacentHTML/.test(app));
});

test("css has no external urls and no imports", () => {
  const css = read("styles.css");
  assert.ok(!/@import/.test(css));
  assert.ok(!/url\(\s*["']?(https?:)?\/\//.test(css));
});

test("every precached file exists", () => {
  const sw = read("sw.js");
  const files = [...sw.matchAll(/"\.\/([^"]+)"/g)].map((m) => m[1]).filter((f) => f && !f.startsWith("sunday"));
  for (const f of files) assert.ok(statSync(join(site, f)).isFile(), `missing ${f}`);
  assert.ok(files.length > 10);
});

test("manifest icons exist and the page links the manifest", () => {
  const man = JSON.parse(read("manifest.webmanifest"));
  for (const i of man.icons) assert.ok(statSync(join(site, i.src)).isFile());
  assert.match(html, /rel="manifest"/);
});

test("site folder holds only expected file types", () => {
  const ok = /\.(html|css|js|svg|png|woff2|webmanifest|txt)$/;
  const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]);
  for (const f of walk(site)) assert.match(f, ok, `unexpected file ${f}`);
});
