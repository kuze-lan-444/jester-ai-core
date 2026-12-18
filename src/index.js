"use strict";

const permissionGuard = require("./security/permission-guard");
const provider = require("./providers/openai-compatible");
const capabilities = require("./capabilities/registry");

module.exports = {
  security: { ...permissionGuard },
  providers: { ...provider },
  capabilities: { ...capabilities }
};
