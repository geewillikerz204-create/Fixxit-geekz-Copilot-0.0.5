const assert = require("node:assert/strict");
const { test } = require("node:test");
const {
  assertSafeConfig,
  mergeWithoutOverwriting,
} = require("../scripts/prepare-release-data.cjs");

test("adds new AI-Core configuration without replacing existing JSON values", () => {
  const existing = {
    schemaVersion: 1,
    providers: [{ id: "ollama", enabled: false, models: ["local-model"] }],
    capabilities: ["chat"],
  };
  const incoming = {
    schemaVersion: 2,
    providers: [{ id: "ollama", enabled: true, endpoint: "http://127.0.0.1" }, { id: "gemini" }],
    capabilities: ["chat", "research"],
    newRegistry: true,
  };

  assert.deepEqual(mergeWithoutOverwriting(existing, incoming), {
    schemaVersion: 1,
    providers: [
      { id: "ollama", enabled: false, models: ["local-model"], endpoint: "http://127.0.0.1" },
      { id: "gemini" },
    ],
    capabilities: ["chat", "research"],
    newRegistry: true,
  });
});

test("rejects credential fields when preparing release AIData", () => {
  assert.throws(
    () => assertSafeConfig({ apiKey: "test-secret-value" }, "test.json"),
    /Refusing to package sensitive field/,
  );
});
