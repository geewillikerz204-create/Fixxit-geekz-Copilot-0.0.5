const $ = (selector) => document.querySelector(selector);
const state = {
  packagePath: null,
  installed: null,
  operation: false,
  toastTimer: null,
};

const elements = {
  path: $("#install-path"),
  status: $("#status"),
  progress: $("#progress-bar"),
  log: $("#log"),
  review: $("#review-dialog"),
  modify: $("#modify-dialog"),
  uninstall: $("#uninstall-dialog"),
  generic: $("#generic-dialog"),
  toast: $("#toast"),
};

function toast(message, error = false) {
  clearTimeout(state.toastTimer);
  elements.toast.textContent = message;
  elements.toast.classList.toggle("error", error);
  elements.toast.classList.add("visible");
  state.toastTimer = setTimeout(() => elements.toast.classList.remove("visible"), 3500);
}

function addLog(text, kind = "") {
  const row = document.createElement("div");
  row.className = `log-line ${kind}`;
  const time = document.createElement("span");
  time.className = "log-time";
  time.textContent = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const message = document.createElement("span");
  message.textContent = String(text);
  row.append(time, message);
  elements.log.append(row);
  elements.log.scrollTop = elements.log.scrollHeight;
}

function setStatus(status, progress, message) {
  elements.status.textContent = status;
  elements.progress.style.width = `${Math.max(0, Math.min(100, progress))}%`;
  const dot = $("#status-dot");
  dot.classList.toggle("busy", !["Ready", "Complete", "Failed"].includes(status));
  dot.classList.toggle("failed", status === "Failed");
  if (message) addLog(message, status === "Failed" ? "failed" : status === "Complete" ? "success" : "");
}

function setBusy(busy) {
  state.operation = busy;
  document.querySelectorAll("button").forEach((button) => {
    if (!["cancel-uninstall", "cancel-modify"].includes(button.id)) button.disabled = busy;
  });
  updateUninstallConfirm();
}

async function refreshState() {
  const result = await window.installer.getState(elements.path.value);
  state.installed = result;
  $("#installed-info").hidden = !result.installed;
  $("#installed-info").textContent = result.installed
    ? `Installed version ${result.version} · ${result.components.join(", ") || "no components"}`
    : "No existing installation detected at this location.";
  $("#status").textContent = "Ready";
  $("#status-dot").classList.remove("busy", "failed");
  return result;
}

async function runOperation(action, options = {}, extra = {}) {
  if (state.operation) return null;
  setBusy(true);
  setStatus(action === "uninstall" ? "Removing" : action === "update" ? "Updating" : action === "repair" ? "Repairing" : action === "install" ? "Installing" : "Working", 0, `${action} operation started.`);
  try {
    const result = await window.installer.execute({
      action,
      installPath: elements.path.value,
      options,
      ...extra,
    });
    if (action !== "uninstall") await refreshState();
    return result;
  } catch (error) {
    setStatus("Failed", 0, error.message);
    toast(error.message, true);
    return null;
  } finally {
    setBusy(false);
  }
}

function renderReview(update) {
  $("#review-title").textContent = `Version ${update.version}`;
  $("#review-summary").textContent = update.releaseNotes.summary || "Review package details before applying.";
  const details = $("#review-details");
  details.replaceChildren();
  const versions = document.createElement("div");
  versions.className = "review-version";
  versions.innerHTML = `<span><small>INSTALLED</small><br><strong>${escapeHtml(update.installedVersion)}</strong></span><span>→</span><span><small>UPDATE</small><br><strong>${escapeHtml(update.version)}</strong></span>`;
  details.append(versions);

  const releaseDate = document.createElement("div");
  releaseDate.className = "review-section";
  const date = update.releaseDate ? new Date(update.releaseDate).toLocaleDateString() : "Not provided";
  const size = update.files.reduce((sum, file) => sum + (file.size || 0), 0);
  releaseDate.innerHTML = `<h3>Package details</h3><p>${escapeHtml(date)} · ${formatBytes(size)} · ${update.files.length} changed files</p>`;
  details.append(releaseDate);
  for (const [heading, values] of [
    ["New features", update.releaseNotes.added],
    ["Removed features", update.releaseNotes.removed],
    ["Bug fixes", update.releaseNotes.bugFixes],
    ["Security fixes", update.releaseNotes.securityFixes],
  ]) {
    if (values?.length) {
      const section = document.createElement("section");
      section.className = "review-section";
      section.append(document.createElement("h3"));
      section.lastChild.textContent = heading;
      const list = document.createElement("ul");
      for (const value of values) {
        const item = document.createElement("li");
        item.textContent = value;
        list.append(item);
      }
      section.append(list);
      details.append(section);
    }
  }
  const files = document.createElement("section");
  files.className = "review-section changed-files";
  const header = document.createElement("h3");
  header.textContent = "Changed files";
  const list = document.createElement("ul");
  for (const file of update.changedFiles.slice(0, 100)) {
    const item = document.createElement("li");
    item.textContent = `${file.action.toUpperCase()} · ${file.path}`;
    list.append(item);
  }
  files.append(header, list);
  details.append(files);
  $("#approve-update").textContent = `Approve ${update.version}`;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} bytes`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function chooseAndPreviewUpdate() {
  const packagePath = await window.installer.choosePackage();
  if (!packagePath) return;
  setBusy(true);
  setStatus("Verifying", 0, `Checking update package: ${packagePath}`);
  try {
    const update = await window.installer.previewUpdate(packagePath, elements.path.value);
    state.packagePath = packagePath;
    renderReview(update);
    elements.review.showModal();
  } catch (error) {
    setStatus("Failed", 0, error.message);
    toast(error.message, true);
  } finally {
    setBusy(false);
  }
}

function openModifyDialog() {
  const installed = state.installed;
  if (!installed?.installed) {
    toast("No installation found at this location.", true);
    return;
  }
  const selected = new Set(installed.components || ["core"]);
  const names = {
    core: ["Copilot core", "Desktop application and essential runtime files."],
    "local-ai": ["Local AI connector", "Ollama provider settings and local model integration."],
    "remote-providers": ["Remote AI providers", "OpenAI and Gemini provider integration."],
    "chat-history": ["Chat history", "Local conversation storage."],
  };
  const list = $("#component-list");
  list.replaceChildren();
  for (const component of ["core", "local-ai", "remote-providers", "chat-history"]) {
    const label = document.createElement("label");
    label.className = "check-row";
    const check = document.createElement("input");
    check.type = "checkbox";
    check.dataset.component = component;
    check.checked = selected.has(component);
    check.disabled = component === "core";
    const copy = document.createElement("span");
    const title = document.createElement("b");
    const description = document.createElement("small");
    title.textContent = names[component][0];
    description.textContent = names[component][1];
    copy.append(title, description);
    label.append(check, copy);
    list.append(label);
  }
  $("#repair-check").checked = false;
  $("#new-path").value = "";
  elements.modify.showModal();
}

function openUninstallDialog() {
  if (!state.installed?.installed) {
    toast("No installation found at this location.", true);
    return;
  }
  $("#uninstall-info").textContent = `Installed version ${state.installed.version} at ${state.installed.installPath}. App data is preserved unless you explicitly select it below.`;
  $("#confirm-uninstall").checked = false;
  updateUninstallConfirm();
  elements.uninstall.showModal();
}

function updateUninstallConfirm() {
  $("#confirm-remove").disabled = !$("#confirm-uninstall").checked || state.operation;
}

function showGeneric(title, description, content, kicker = "FIXXIT-GEEKZ") {
  $("#generic-title").textContent = title;
  $("#generic-description").textContent = description;
  $("#generic-kicker").textContent = kicker;
  const container = $("#generic-content");
  container.replaceChildren();
  if (typeof content === "string") {
    container.textContent = content;
  } else if (content instanceof Node) {
    container.append(content);
  }
  elements.generic.showModal();
}

async function showHistory() {
  try {
    const history = await window.installer.execute({ action: "history", installPath: elements.path.value });
    if (!history.length) {
      showGeneric("Update history", "No updates have been recorded for this installation.", "Installed version history will appear here after the first update.", "VERSION HISTORY");
      return;
    }
    const list = document.createElement("div");
    for (const entry of history) {
      const section = document.createElement("section");
      section.className = "review-section";
      const title = document.createElement("h3");
      title.textContent = `${entry.fromVersion} → ${entry.toVersion} · ${new Date(entry.installedAt).toLocaleString()}`;
      const summary = document.createElement("p");
      summary.textContent = entry.summary || "No summary provided.";
      section.append(title, summary);
      for (const field of ["added", "removed", "bugFixes", "securityFixes"]) {
        if (entry[field]?.length) {
          const line = document.createElement("p");
          line.textContent = `${field}: ${entry[field].join("; ")}`;
          section.append(line);
        }
      }
      list.append(section);
    }
    showGeneric("Update history", "Release history recorded for this installation.", list, "VERSION HISTORY");
  } catch (error) {
    toast(error.message, true);
  }
}

async function showVerification() {
  const result = await runOperation("verify");
  if (!result) return;
  const failed = result.results.filter((item) => item.status !== "ok");
  const summary = failed.length
    ? `${failed.length} of ${result.results.length} files are missing or changed:\n${failed.map((item) => `${item.status.toUpperCase()} · ${item.path}`).join("\n")}`
    : `All ${result.results.length} installed files match their recorded SHA-256 checksums.`;
  showGeneric("File verification", `Version ${result.manifest.version}`, summary, "INTEGRITY CHECK");
}

async function showRollbackPoints() {
  const points = await window.installer.getState(elements.path.value);
  if (!points.installed) {
    toast("No installation found at this location.", true);
    return;
  }
  const backups = points.backups;
  if (!backups.length) {
    showGeneric("Rollback points", "No rollback points are available.", "Create a backup before updating to prepare a rollback.", "ROLLBACK");
    return;
  }
  const content = document.createElement("div");
  for (const point of backups) {
    const row = document.createElement("div");
    row.className = "review-section";
    const label = document.createElement("p");
    label.textContent = `${point.version} · ${new Date(point.createdAt).toLocaleString()} · ${point.reason}`;
    const button = document.createElement("button");
    button.className = "outline-button";
    button.type = "button";
    button.textContent = "Restore this version";
    button.addEventListener("click", async () => {
      const fullPath = `${elements.path.value}\\${point.path.replaceAll("/", "\\")}`;
      const result = await runOperation("rollback", { backupPath: fullPath });
      if (result) {
        elements.generic.close();
        toast(`Rolled back to ${result.version}.`);
      }
    });
    row.append(label, button);
    content.append(row);
  }
  showGeneric("Choose a rollback point", "Restoring a point replaces current application files. A backup is retained separately.", content, "ROLLBACK");
}

async function initialize() {
  window.installer.onProgress((event) => {
    setStatus(event.status, event.progress, event.text);
  });
  window.installer.onAutoUpdate((request) => {
    elements.path.value = request.installPath;
    state.packagePath = request.packagePath;
    void window.installer.previewUpdate(request.packagePath, request.installPath)
      .then((update) => {
        renderReview(update);
        elements.review.showModal();
      })
      .catch((error) => toast(error.message, true));
  });
  const data = await window.installer.initialState();
  $("#version").textContent = data.version;
  $("#footer-version").textContent = data.version;
  $("#build").textContent = data.build;
  elements.path.value = data.defaultPath;
  if (!data.payloadAvailable) {
    addLog("Installer payload is not available. Rebuild the desktop package with npm run dist:all.", "failed");
  } else {
    addLog("Installer payload validated.");
  }
  await refreshState();
  bindEvents();
}

function bindEvents() {
  $("#browse").addEventListener("click", async () => {
    try {
      const path = await window.installer.choosePath(elements.path.value);
      if (path) {
        elements.path.value = path;
        await refreshState();
      }
    } catch (error) { toast(error.message, true); }
  });
  elements.path.addEventListener("change", () => void refreshState().catch((error) => toast(error.message, true)));
  document.querySelectorAll(".action-card").forEach((button) => {
    button.addEventListener("click", async () => {
      const action = button.dataset.action;
      if (action === "install") {
        let existing;
        try { existing = await window.installer.getState(elements.path.value); }
        catch (error) { toast(error.message, true); return; }
        const confirmOverwrite = existing.installed && window.confirm(`Version ${existing.version} is already installed here. Create a backup and overwrite this version?`);
        if (existing.installed && !confirmOverwrite) return;
        const result = await runOperation("install", { confirmOverwrite });
        if (result) toast(`Fixxit-Geekz ${result.version} installed.`);
      } else if (action === "update") {
        await chooseAndPreviewUpdate();
      } else if (action === "modify") {
        openModifyDialog();
      } else if (action === "uninstall") {
        openUninstallDialog();
      }
    });
  });
  $("#verify").addEventListener("click", () => void showVerification());
  $("#backup").addEventListener("click", async () => {
    const result = await runOperation("backup");
    if (result) toast(`Rollback backup created at ${result.backupPath}`);
  });
  $("#rollback").addEventListener("click", () => void showRollbackPoints());
  $("#history").addEventListener("click", () => void showHistory());
  $("#approve-update").addEventListener("click", async (event) => {
    event.preventDefault();
    if (!state.packagePath) return;
    elements.review.close();
    const result = await runOperation("update", { approved: true }, { packagePath: state.packagePath });
    state.packagePath = null;
    if (result) toast(`Updated to version ${result.version}. Backup created.`);
  });
  $("#cancel-modify").addEventListener("click", () => elements.modify.close());
  $("#browse-new").addEventListener("click", async () => {
    try {
      const path = await window.installer.choosePath($("#new-path").value || elements.path.value);
      if (path) $("#new-path").value = path;
    } catch (error) { toast(error.message, true); }
  });
  $("#modify-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const components = [...document.querySelectorAll("[data-component]:checked")].map((item) => item.dataset.component);
    const newInstallPath = $("#new-path").value.trim();
    elements.modify.close();
    const result = await runOperation("modify", {
      components,
      repair: $("#repair-check").checked,
      ...(newInstallPath ? { newInstallPath } : {}),
    });
    if (result) {
      if (newInstallPath) elements.path.value = newInstallPath;
      await refreshState();
      toast("Installation changes applied.");
    }
  });
  $("#confirm-uninstall").addEventListener("change", updateUninstallConfirm);
  $("#cancel-uninstall").addEventListener("click", () => elements.uninstall.close());
  $("#uninstall-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!$("#confirm-uninstall").checked) return;
    const options = {
      confirm: true,
      removeUserSettings: $("#remove-settings").checked,
      removeCachedFiles: $("#remove-cache").checked,
      removeLogs: $("#remove-logs").checked,
      removeBackups: $("#remove-backups").checked,
      removeDatabases: $("#remove-databases").checked,
    };
    elements.uninstall.close();
    const result = await runOperation("uninstall", options);
    if (result) {
      $("#installed-info").hidden = true;
      showGeneric("Uninstall complete", "A report has been written to a temporary file.", `Version: ${result.version}\nLocation: ${result.installLocation}\nReport: ${result.reportPath}\nBackups preserved: ${result.options.removeBackups ? "No" : "Yes"}`, "REMOVAL REPORT");
    }
  });
}

void initialize().catch((error) => {
  setStatus("Failed", 0, error.message);
  toast(error.message, true);
});
