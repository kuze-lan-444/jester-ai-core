"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { requestedPanel, loginDestination } = require("../panel-navigation");
test("premium sign-in keeps an owner on the premium panel", () => {
  assert.equal(loginDestination(requestedPanel("premium"), true), "/premium");
  assert.equal(loginDestination(requestedPanel(undefined), true), "/");
  assert.equal(loginDestination(requestedPanel(undefined), false), "/premium");
});
test("panel destination only accepts fixed routes", () => {
  for (const input of ["https://example.org", "//example.org", ["premium"], undefined]) {
    assert.equal(requestedPanel(input), "owner");
    assert.equal(loginDestination(input, true), "/");
    assert.equal(loginDestination(input, false), "/premium");
  }
});
test("both panels link to each other and premium login carries the panel intent", () => {
  const read = name => fs.readFileSync(path.join(__dirname,"../public",name),"utf8");
  assert.match(read("index.html"), /href="\/premium">Sunucu AI Paneli/);
  assert.match(read("premium.html"), /id="owner-console"[^>]*href="\/"/);
  assert.match(read("premium.html"), /href="\/auth\/discord\?panel=premium"/);
  assert.match(read("premium.js"), /show\("owner-console",me\.isOwner===true\)/);
});
