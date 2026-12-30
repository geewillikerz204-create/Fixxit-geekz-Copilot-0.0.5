const fs = require("node:fs/promises");
const path = require("node:path");
const { resolveInside, validateRelativePath } = require("./paths.cjs");

const HISTORY_FILE = "schema-migrations.json";
const MAX_JSON_BYTES = 10 * 1024 * 1024;
const FORBIDDEN_KEYS = new Set(["__proto__", "prototype", "constructor"]);

function parseKeyPath(value) {
  if (typeof value !== "string" || !value || value.length > 500) {
    throw new Error("Migration key path is invalid.");
  }
  const segments = value.split(".");
  if (segments.some((segment) => !segment || FORBIDDEN_KEYS.has(segment))) {
    throw new Error("Migration key path contains a forbidden segment.");
  }
  return segments;
}

function parentFor(root, segments, create) {
  let current = root;
  for (const segment of segments.slice(0, -1)) {
    if (!current[segment] || typeof current[segment] !== "object" || Array.isArray(current[segment])) {
      if (!create) return null;
      current[segment] = {};
    }
    current = current[segment];
  }
  return { object: current, key: segments[segments.length - 1] };
}

async function applyJsonMigrations(migrations, userDataRoot, backupRoot) {
  await fs.mkdir(userDataRoot, { recursive: true });
  const historyPath = path.join(userDataRoot, HISTORY_FILE);
  let history;
  try {
    history = JSON.parse(await fs.readFile(historyPath, "utf8"));
    if (!Array.isArray(history)) throw new Error("Migration history is not an array.");
  } catch (error) {
    if (error.code === "ENOENT") history = [];
    else throw error;
  }
  const applied = new Set(history.map((item) => item.id));
  let count = 0;

  for (const migration of migrations) {
    if (applied.has(migration.id)) continue;
    const relativeFile = validateRelativePath(migration.file);
    if (!relativeFile.toLowerCase().endsWith(".json")) {
      throw new Error(`Unsupported migration file: ${relativeFile}`);
    }
    const target = resolveInside(userDataRoot, relativeFile);
    let data;
    try {
      const stat = await fs.stat(target);
      if (!stat.isFile() || stat.size > MAX_JSON_BYTES) throw new Error(`Migration source is not a valid JSON data file: ${relativeFile}`);
      data = JSON.parse(await fs.readFile(target, "utf8"));
      if (!data || typeof data !== "object" || Array.isArray(data)) {
        throw new Error(`Migration source must contain a JSON object: ${relativeFile}`);
      }
    } catch (error) {
      if (error.code === "ENOENT") continue;
      throw new Error(`Could not read migration source ${relativeFile}: ${error.message}`);
    }

    await fs.mkdir(path.dirname(path.join(backupRoot, relativeFile)), { recursive: true });
    await fs.copyFile(target, path.join(backupRoot, relativeFile));

    if (migration.type === "json-set") {
      const segments = parseKeyPath(migration.key);
      const parent = parentFor(data, segments, true);
      parent.object[parent.key] = migration.value;
    } else if (migration.type === "json-delete-key") {
      const segments = parseKeyPath(migration.key);
      const parent = parentFor(data, segments, false);
      if (parent) delete parent.object[parent.key];
    } else if (migration.type === "json-rename-key") {
      const from = parseKeyPath(migration.from);
      const to = parseKeyPath(migration.to);
      const source = parentFor(data, from, false);
      const destination = parentFor(data, to, true);
      if (source && Object.hasOwn(source.object, source.key)) {
        if (Object.hasOwn(destination.object, destination.key)) {
          throw new Error(`Migration ${migration.id} cannot overwrite an existing setting.`);
        }
        destination.object[destination.key] = source.object[source.key];
        delete source.object[source.key];
      }
    } else {
      throw new Error(`Unsupported migration type: ${migration.type}`);
    }

    const serialized = `${JSON.stringify(data, null, 2)}\n`;
    if (Buffer.byteLength(serialized, "utf8") > MAX_JSON_BYTES) {
      throw new Error(`Migration output exceeds the supported size for ${relativeFile}.`);
    }
    const temporary = `${target}.${process.pid}.migration`;
    await fs.writeFile(temporary, serialized, "utf8");
    await fs.rename(temporary, target);
    history.unshift({ id: migration.id, appliedAt: new Date().toISOString(), file: relativeFile });
    applied.add(migration.id);
    count += 1;
    await fs.writeFile(historyPath, `${JSON.stringify(history.slice(0, 1000), null, 2)}\n`, "utf8");
  }
  return { applied: count };
}

module.exports = { applyJsonMigrations, parseKeyPath };
