"use strict";

const permissionGuard = require("./security/permission-guard");

module.exports = {
  security: {
    ...permissionGuard
  }
};
