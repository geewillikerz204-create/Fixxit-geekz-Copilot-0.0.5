const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const ignoredDirectories = new Set(["node_modules", "release", "installer-release", ".git"]);
const sourceExtensions = new Set([".js", ".cjs"]);
const jsonFiles = [];
const sourceFiles = [];

function visit(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!ignoredDirectories.has(entry.name)) visit(path.join(directory, entry.name));
      continue;
    }

    const file = path.join(directory, entry.name);
    if (sourceExtensions.has(path.extname(entry.name)) && !file.includes(`${path.sep}test${path.sep}`)) {
      sourceFiles.push(file);
    }
    if (path.extname(entry.name) === ".json" && !file.includes(`${path.sep}node_modules${path.sep}`)) {
      jsonFiles.push(file);
    }
  }
}

visit(root);
for (const file of sourceFiles) {
  const result = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
  if (result.status !== 0) {
    process.stderr.write(result.stderr || `JavaScript syntax check failed: ${file}\n`);
    process.exitCode = 1;
  }
}

for (const file of jsonFiles) {
  try {
    JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    process.stderr.write(`Invalid JSON in ${path.relative(root, file)}: ${error.message}\n`);
    process.exitCode = 1;
  }
}

if (process.exitCode === 1) process.exit(1);
console.log(`Checked ${sourceFiles.length} JavaScript files and ${jsonFiles.length} JSON files.`);
