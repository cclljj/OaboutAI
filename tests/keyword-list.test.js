const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");

const assets = path.join(__dirname, "../core/assets/js");
const version = require("../package.json").dependencies["@supabase/supabase-js"];
const sdk = fs.readFileSync(path.join(assets, `vendor/supabase-${version}.js`), "utf8");
const app = fs.readFileSync(path.join(assets, "oa-app.js"), "utf8");

for (const lang of ["en", "zh-tw"]) {
  test(`keyword list requests JSONB containment and renders the matching ${lang} article`, async (t) => {
    const prefix = lang === "en" ? "" : "/zh-tw";
    const dom = new JSDOM(`
      <html lang="${lang}">
      <meta name="oa-supabase-url" content="https://api.example.test">
      <meta name="oa-supabase-anon-key" content="test-key">
      <div data-oa-protected-view="items_list"></div>
      </html>`, {
      url: `https://example.test${prefix}/items/?term_type=keywords&term_value=risk-management`,
      runScripts: "outside-only"
    });
    const { window } = dom;
    t.after(() => window.close());
    Object.assign(window, { Headers, Request, Response, TextEncoder, TextDecoder });
    window.eval(sdk);
    const article = { slug: "sample", title: "Matching article", keywords: ["risk-management"], language: lang };
    let query;
    const rest = window.supabase.createClient("https://api.example.test", "test-key", {
      accessToken: async () => "test-session",
      global: {
        fetch: async (url) => {
          const { pathname, searchParams } = new URL(url);
          if (pathname.endsWith("/favorites")) return Response.json([]);
          assert.equal(pathname, "/rest/v1/articles");
          query = searchParams;
          const operand = query.get("keywords").slice("cs.".length);
          const matches = JSON.parse(operand).every((keyword) => article.keywords.includes(keyword));
          return Response.json(matches ? [article] : [], {
            headers: { "Content-Range": matches ? "0-0/1" : "*/0" }
          });
        }
      }
    });
    window.supabase.createClient = () => ({
      from: (table) => rest.from(table),
      rpc: async () => ({ data: { isApproved: true } }),
      auth: { onAuthStateChange: (notify) => notify("INITIAL_SESSION", { user: { id: "reader" } }) }
    });
    window.eval(app);
    await t.waitFor(() => assert.ok(window.document.querySelector("[data-oa-list-content] > *")));
    assert.equal(query.get("keywords"), 'cs.["risk-management"]');
    assert.equal(query.get("language"), `eq.${lang}`);
    const link = window.document.querySelector(".oa-entry-title");
    assert.equal(link.textContent, article.title);
    assert.equal(link.pathname, `${prefix}/entry/sample/`);
  });
}
