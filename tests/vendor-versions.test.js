const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

// The browser loads a vendored copy of DOMPurify, but `npm audit` only checks
// the npm package. Past upgrades bumped package.json while the served file
// stayed on 3.4.13. This test keeps the two in lockstep.
const root = path.join(__dirname, "..");
const vendorDir = path.join(root, "core/assets/js/vendor");
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));

test("vendored DOMPurify matches the audited npm version", () => {
  const expected = pkg.dependencies.dompurify;
  const files = fs.readdirSync(vendorDir).filter((f) => /^dompurify-.*\.min\.js$/.test(f));
  assert.deepEqual(files, [`dompurify-${expected}.min.js`]);

  const banner = fs.readFileSync(path.join(vendorDir, files[0]), "utf8").slice(0, 200);
  assert.ok(banner.includes(`DOMPurify ${expected} `), `vendored banner must declare DOMPurify ${expected}`);

  const layout = fs.readFileSync(path.join(root, "core/layouts/partials/custom/head-end.html"), "utf8");
  assert.ok(layout.includes(`js/vendor/dompurify-${expected}.min.js`), "head-end.html must load the vendored version");
});

test("vendored Supabase client matches the npm version", () => {
  const expected = pkg.dependencies["@supabase/supabase-js"];
  assert.ok(fs.existsSync(path.join(vendorDir, `supabase-${expected}.js`)));
  const layout = fs.readFileSync(path.join(root, "core/layouts/partials/custom/head-end.html"), "utf8");
  assert.ok(layout.includes(`js/vendor/supabase-${expected}.js`));
});
