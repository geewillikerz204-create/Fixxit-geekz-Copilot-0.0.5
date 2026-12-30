const fs = require("node:fs/promises");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const sourceData = path.join(root, "AIData");
const targetData = path.join(root, "release", "0.0.5", "ai-data");
const releaseConfigFiles = new Set(["ai-core.json", "providers.json", "preferred-models.json"]);
const safeCredentialMetadata = new Set([
  "external-secret-store",
  "Credentials must remain in provider settings or OS-secured storage.",
]);

function assertSafeConfig(value, filename) {
  if (Array.isArray(value)) {
    for (const item of value) assertSafeConfig(item, filename);
    return;
  }
  if (!value || typeof value !== "object") {
    if (typeof value === "string" && /(sk-[A-Za-z0-9]{16,}|AIza[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY-----)/.test(value)) {
      throw new Error(`Refusing to package a credential-like value from ${filename}.`);
    }
    return;
  }

  for (const [key, entry] of Object.entries(value)) {
    if (/^(api[-_]?key|access[-_]?token|refresh[-_]?token|password|secret|credentials?)$/i.test(key)) {
      const safeMetadata = key.toLowerCase() === "credentials"
        && safeCredentialMetadata.has(entry);
      if (!safeMetadata && entry !== "" && entry !== null && entry !== false) {
        throw new Error(`Refusing to package sensitive field "${key}" from ${filename}.`);
      }
    }
    assertSafeConfig(entry, filename);
  }
}

function mergeWithoutOverwriting(existing, incoming) {
  if (Array.isArray(existing) && Array.isArray(incoming)) {
    const merged = [...existing];
    for (const item of incoming) {
      if (item && typeof item === "object" && !Array.isArray(item)) {
        const identityKey = ["id", "agent", "name", "owner"]
          .find((key) => Object.hasOwn(item, key) && merged.some((current) => current?.[key] === item[key]));
        if (identityKey) {
          const index = merged.findIndex((current) => current?.[identityKey] === item[identityKey]);
          merged[index] = mergeWithoutOverwriting(merged[index], item);
          continue;
        }
      }
      if (!merged.some((current) => JSON.stringify(current) === JSON.stringify(item))) {
        merged.push(item);
      }
    }
    return merged;
  }
  if (
    existing && incoming
    && typeof existing === "object" && typeof incoming === "object"
    && !Array.isArray(existing) && !Array.isArray(incoming)
  ) {
    const merged = { ...existing };
    for (const [key, value] of Object.entries(incoming)) {
      merged[key] = Object.hasOwn(existing, key)
        ? mergeWithoutOverwriting(existing[key], value)
        : value;
    }
    return merged;
  }
  return existing;
}

async function readExistingJson(target) {
  try {
    return { exists: true, value: JSON.parse(await fs.readFile(target, "utf8")) };
  } catch (error) {
    if (error.code === "ENOENT") return { exists: false };
    throw new Error(`Could not read existing AIData file ${path.basename(target)}: ${error.message}`);
  }
}

async function copyJson(source, target) {
  const incoming = JSON.parse(await fs.readFile(source, "utf8"));
  const sourceName = path.relative(sourceData, source);
  assertSafeConfig(incoming, sourceName);
  await fs.mkdir(path.dirname(target), { recursive: true });
  const existing = await readExistingJson(target);
  if (!existing.exists) {
    await fs.writeFile(target, `${JSON.stringify(incoming, null, 2)}\n`, { encoding: "utf8", flag: "wx" });
    return;
  }

  assertSafeConfig(existing.value, `existing ${path.basename(target)}`);
  const merged = mergeWithoutOverwriting(existing.value, incoming);
  if (JSON.stringify(merged) === JSON.stringify(existing.value)) return;
  await fs.writeFile(target, `${JSON.stringify(merged, null, 2)}\n`, "utf8");
}

async function main() {
  const core = JSON.parse(await fs.readFile(path.join(sourceData, "ai-core.json"), "utf8"));
  if (!core.dataFiles || !core.agents) {
    throw new Error("AI-Core must define its data-file and agent registries.");
  }

  await fs.mkdir(path.join(targetData, "agents"), { recursive: true });
  await copyJson(path.join(sourceData, "ai-core.json"), path.join(targetData, "ai-core.json"));
  await copyJson(path.join(sourceData, "providers.json"), path.join(targetData, "providers.json"));
  await copyJson(path.join(sourceData, "preferred-models.json"), path.join(targetData, "preferred-models.json"));

  for (const agent of Object.values(core.agents)) {
    if (!agent.agentFile) continue;
    const relative = String(agent.agentFile);
    if (!relative.startsWith("agents/") || relative.includes("..") || relative.includes("\\")) {
      throw new Error(`Unsafe AI-Core agent path: ${relative}`);
    }
    await copyJson(path.join(sourceData, relative), path.join(targetData, relative));
  }

  for (const [owner, fileName] of Object.entries(core.dataFiles)) {
    if (typeof fileName !== "string" || path.basename(fileName) !== fileName || fileName.includes("..")) {
      throw new Error(`Unsafe AI-Core data-file path for ${owner}.`);
    }
    if (releaseConfigFiles.has(fileName)) continue;
    const output = path.join(targetData, fileName);
    const existing = await readExistingJson(output);
    if (!existing.exists) {
      await fs.writeFile(output, "{}\n", { encoding: "utf8", flag: "wx" });
      continue;
    }
    assertSafeConfig(existing.value, `existing ${fileName}`);
    if (
      !existing.value
      || typeof existing.value !== "object"
      || Array.isArray(existing.value)
      || Object.keys(existing.value).length > 0
    ) {
      throw new Error(`Refusing to package populated AIData file ${fileName}; preserve it locally.`);
    }
  }

  console.log(`Prepared sanitized AI-Core release data at ${path.relative(root, targetData)}.`);
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`Could not prepare release data: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { assertSafeConfig, mergeWithoutOverwriting };
