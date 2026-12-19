"use strict";
// Only fixed internal routes; never accept arbitrary redirect URLs.
function requestedPanel(value) {
  return value === "premium" ? "premium" : "owner";
}
function loginDestination(panel, isOwner) {
  return isOwner === true && requestedPanel(panel) === "owner" ? "/" : "/premium";
}
module.exports = { requestedPanel, loginDestination };
