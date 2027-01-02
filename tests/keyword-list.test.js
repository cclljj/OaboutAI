const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");

const assets = path.join(__dirname, "../core/assets/js");
const version = require("../package.json").dependencies["@supabase/supabase-js"];
const sdk = fs.readFileSync(path.join(assets, `vendor/supabase-${version}.js`), "utf8");
const app = fs.readFileSync(path.join(assets, "oa-app.js"), "utf8");

function openPage(t, lang, url, rootAttributes, fetchArticles) {
  const dom = new JSDOM(`
    <html lang="${lang}">
    <meta name="oa-supabase-url" content="https://api.example.test">
    <meta name="oa-supabase-anon-key" content="test-key">
    <div ${rootAttributes}></div>
    </html>`, { url, runScripts: "outside-only" });
  const { window } = dom;
  t.after(() => window.close());
  Object.assign(window, { Headers, Request, Response, TextEncoder, TextDecoder });
  window.eval(sdk);
  const rest = window.supabase.createClient("https://api.example.test", "test-key", {
    accessToken: async () => "test-session",
    global: {
      fetch: async (url) => {
        const { pathname, searchParams } = new URL(url);
        if (pathname.endsWith("/favorites")) return Response.json([]);
        assert.equal(pathname, "/rest/v1/articles");
        assert.equal(searchParams.get("language"), `eq.${lang}`);
        return fetchArticles(searchParams);
      }
    }
  });
  window.supabase.createClient = () => ({
    from: (table) => rest.from(table),
    rpc: async () => ({ data: { isApproved: true } }),
    auth: { onAuthStateChange: (notify) => notify("INITIAL_SESSION", { user: { id: "reader" } }) }
  });
  window.eval(app);
  return window.document;
}

for (const lang of ["en", "zh-tw"]) {
  test(`keyword count across batches matches the linked ${lang} article list`, async (t) => {
    const prefix = lang === "en" ? "" : "/zh-tw";
    const keyword = "ai-education-tools";
    const articles = Array.from({ length: 1007 }, (_, index) => ({
      slug: `sample-${String(index).padStart(4, "0")}`,
      title: `Article ${index}`,
      language: lang,
      keywords: index < 8 || index >= 1000 ? [keyword, keyword] : ["audit"]
    }));
    const catalog = openPage(t, lang, `https://example.test${prefix}/keywords/`,
      'data-oa-protected-view="terms_catalog" data-oa-term-type="keywords"', (query) => {
        assert.equal(query.get("select"), "slug,keywords");
        assert.equal(query.get("order"), "slug.asc");
        const after = query.get("slug");
        if (after) assert.match(after, /^gt\./);
        const rows = after ? articles.filter((row) => row.slug > after.slice(3)) : articles;
        return Response.json(rows.slice(0, 1000).map(({ slug, keywords }) => ({ slug, keywords })));
      });
    const selector = `.oa-term-card[href*="term_value=${keyword}"]`;
    await t.waitFor(() => assert.ok(catalog.querySelector(selector)));
    const link = catalog.querySelector(selector);
    assert.equal(link.pathname, `${prefix}/items/`);
    const count = Number(link.querySelector(".oa-term-count").textContent);
    assert.equal(count, 15);

    const list = openPage(t, lang, link.href, 'data-oa-protected-view="items_list"', (query) => {
      assert.equal(query.get("keywords"), `cs.${JSON.stringify([keyword])}`);
      const rows = articles.filter((row) => row.keywords.includes(keyword));
      return Response.json(rows, { headers: { "Content-Range": `0-${rows.length - 1}/${rows.length}` } });
    });
    await t.waitFor(() => assert.equal(list.querySelectorAll(".oa-entry-title").length, count));
    assert.equal(list.querySelector(".oa-entry-title").pathname, `${prefix}/entry/sample-0000/`);
  });
}
