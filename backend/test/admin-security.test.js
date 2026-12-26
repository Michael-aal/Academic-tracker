"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { prisma } = require("../src/prisma");
const { requireAdmin } = require("../src/middleware/admin");
const { sanitizeAuditMetadata } = require("../src/audit");

function makeResponse() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; }
  };
}

test("allows only server-verified administrator roles", async () => {
  const original = prisma.user.findUnique;
  try {
    for (const role of ["ADMIN", "DEVELOPER", "DEV"]) {
      prisma.user.findUnique = async () => ({ role });
      const res = makeResponse();
      let nextCalled = false;
      await requireAdmin({ userId: "admin-1" }, res, () => { nextCalled = true; });
      assert.equal(nextCalled, true, role + " should be allowed");
      assert.equal(res.statusCode, 200);
    }
  } finally {
    prisma.user.findUnique = original;
  }
});

test("rejects ordinary users and missing administrator accounts", async () => {
  const original = prisma.user.findUnique;
  try {
    for (const user of [{ role: "USER" }, null]) {
      prisma.user.findUnique = async () => user;
      const res = makeResponse();
      let nextCalled = false;
      await requireAdmin({ userId: "user-1" }, res, () => { nextCalled = true; });
      assert.equal(nextCalled, false);
      assert.equal(res.statusCode, 403);
      assert.match(res.body.error, /administrator access/i);
    }
  } finally {
    prisma.user.findUnique = original;
  }
});

test("forwards database errors to Express error handling", async () => {
  const original = prisma.user.findUnique;
  const failure = new Error("database unavailable");
  prisma.user.findUnique = async () => { throw failure; };
  try {
    const res = makeResponse();
    let forwarded;
    await requireAdmin({ userId: "admin-1" }, res, error => { forwarded = error; });
    assert.equal(forwarded, failure);
  } finally {
    prisma.user.findUnique = original;
  }
});

test("audit metadata removes sensitive fields at every nesting level", () => {
  const safe = sanitizeAuditMetadata({
    action: "USER_UPDATED",
    password: "must-not-be-stored",
    nested: { accessToken: "must-not-be-stored", count: 3 },
    items: [{ api_key: "must-not-be-stored", ok: true }]
  });
  assert.deepEqual(safe, {
    action: "USER_UPDATED",
    nested: { count: 3 },
    items: [{ ok: true }]
  });
});
