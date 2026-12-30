const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { after, test } = require("node:test");
const { installFromPayload, verifyInstallation } = require("../electron/services/install-manager.cjs");

const temporaryDirectories = [];
const platformDescriptor = Object.getOwnPropertyDescriptor(process, "platform");

after(async () => {
  Object.defineProperty(process, "platform", platformDescriptor);
  await Promise.all(temporaryDirectories.map((directory) =>
    fs.rm(directory, { recursive: true, force: true }),
  ));
});

test("installer records the installed app and manager hashes in the work manifest", async () => {
  const temporaryDirectory = await fs.mkdtemp(path.join(os.tmpdir(), "fixxit-geekz-install-test-"));
  temporaryDirectories.push(temporaryDirectory);
  const payload = path.join(temporaryDirectory, "payload");
  const installPath = path.join(temporaryDirectory, "installed-app");
  const managerExecutable = path.join(temporaryDirectory, "installer.exe");
  await fs.mkdir(path.join(payload, "resources"), { recursive: true });
  await fs.writeFile(path.join(payload, "Fixxit-Geekz Copilot.exe"), "app-executable");
  await fs.writeFile(path.join(payload, "resources", "app.asar"), "app-payload");
  await fs.writeFile(managerExecutable, "installer-executable");

  Object.defineProperty(process, "platform", { ...platformDescriptor, value: "linux" });
  const manifest = await installFromPayload(installPath, payload, {
    version: "0.0.5",
    managerExecutable,
  });
  const verification = await verifyInstallation(installPath);
  const managerPath = path.join(installPath, "resources", "Fixxit-Geekz Installer.exe");

  assert.equal(manifest.version, "0.0.5");
  assert.equal(manifest.installLocation, installPath);
  assert.ok(manifest.files.some((file) => file.path === "resources/Fixxit-Geekz Installer.exe"));
  assert.equal(await fs.readFile(managerPath, "utf8"), "installer-executable");
  assert.ok(verification.results.every((file) => file.status === "ok"));
});
