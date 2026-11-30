// Checks the bench network profiles without a browser.
// Usage: node tests/verify/site-bench-net.mjs
import assert from "node:assert/strict";
import { netConditions } from "../../scripts/bench-net.mjs";

assert.deepEqual(netConditions("slow4g"), {
  offline: false,
  latency: 562.5,
  downloadThroughput: 188743.68,
  uploadThroughput: 86400,
});
assert.equal(netConditions("none"), null);
assert.equal(netConditions(), null);
assert.throws(() => netConditions("dialup"), /unknown NET profile/);
console.log("ok: slow4g and none profiles match the spec");
