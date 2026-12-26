import assert from "node:assert/strict";
import test from "node:test";
import { randomBase32, totpCode, totpMatches } from "./totp.server.ts";

test("a fresh authenticator secret verifies its own code", () => {
  const secret = randomBase32();
  const now = Date.UTC(2026, 11, 26, 12, 0, 0);
  assert.equal(totpMatches(secret, totpCode(secret, now), now), true);
  assert.equal(totpMatches(secret, "000000", now), false);
});
