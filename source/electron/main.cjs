const { app, BrowserWindow, dialog, ipcMain, safeStorage, shell } = require("electron");
const fs = require("node:fs/promises");
const path = require("node:path");
const { fileURLToPath } = require("node:url");
const { createWriteStream } = require("node:fs");
const { randomUUID } = require("node:crypto");
const { Readable, Transform } = require("node:stream");
const { pipeline } = require("node:stream/promises");
const { spawn } = require("node:child_process");
const os = require("node:os");
const { compareVersions, parseVersion } = require("./services/versions.cjs");
const { getAppearanceOptions, normalizeAppearance, publicAppearance } = require("./services/appearance.cjs");
const {
  filterLibraryItems,
  imageMimeType,
  isPathInside,
  scanLibraryDirectory,
} = require("./services/library.cjs");
const {
  SHOPPING_STORES,
  buildShoppingSearchUrl,
  isApprovedExternalUrl,
} = require("./services/shopping.cjs");
const { validateInstallDirectory } = require("./services/paths.cjs");
const { validateFeedUrl, validateUpdateFeed, MAX_FEED_BYTES, MAX_UPDATE_PACKAGE_BYTES } = require("./services/update-feed.cjs");
const { previewUpdate, readInstalledManifest, readUpdateHistory } = require("./services/update-package.cjs");
const { loadAiCore } = require("./services/ai-core.cjs");
const { loadRoutingCore, resolveRoute } = require("./services/capability-router.cjs");
const { selectChatProvider, loadProviderRegistry, probeOllama, loadPreferredModelRegistry } = require("./services/provider-selector.cjs");

const PRODUCT_NAME = "Fixxit-Geekz Copilot";
const SETTINGS_FILE = "settings.json";
const CONVERSATIONS_FILE = "conversations.json";
const PROVIDERS = new Set(["ollama", "openai", "gemini", "anthropic"]);
const MAX_CONVERSATIONS = 100;
const MAX_MESSAGES = 200;
const MAX_MESSAGE_LENGTH = 50000;
const MAX_NOTEBOOKS = 100;
const MAX_NOTEBOOK_CONTENT_LENGTH = 1_000_000;
const MAX_LIBRARY_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_POWER_SHELL_COMMAND_LENGTH = 8_000;
const MAX_POWER_SHELL_OUTPUT_BYTES = 256 * 1024;
const LEGACY_DEFAULT_SYSTEM_PROMPT =
  "You are Geek-Bro, a helpful desktop copilot. Be clear, practical, and honest about uncertainty.";

app.setName(PRODUCT_NAME);

let mainWindow;
let widgetWindow;
let scheduledUpdateTimer;
let lastAvailableUpdate = null;
let libraryRootDirectory = null;
let libraryItemsById = new Map();

function dataPath(filename) {
  return path.join(app.getPath("userData"), filename);
}

async function readJson(filename, fallback) {
  try {
    return JSON.parse(await fs.readFile(dataPath(filename), "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return fallback;
    throw new Error(`Could not read ${filename}: ${error.message}`);
  }
}

async function writeJson(filename, value) {
  const destination = dataPath(filename);
  const temporary = `${destination}.${process.pid}.tmp`;
  await fs.mkdir(path.dirname(destination), { recursive: true });
  await fs.writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, {
    encoding: "utf8",
    mode: 0o600,
  });
  await fs.rename(temporary, destination);
}

function defaultSettings() {
  return {
    provider: "ollama",
    model: "qwen2.5:3b",
    ollamaUrl: "http://127.0.0.1:11434",
    theme: "default",
    colorSkin: "default",
    mascotSkin: "animated",
    systemPrompt:
      "You are Choppa AI, the Fixxit-Geekz master teaching copilot. Be clear, practical, beginner-friendly, and honest about uncertainty. Before responding, inspect ai-core.json and the provider registry, detect the requested capability, choose the best available local or cloud provider, validate provider health, and fall back automatically. Support music, sound effects, voice, speech recognition, video, research, coding, Unreal, memory, and document workflows. Never claim a capability is unavailable simply because OpenAI or one provider is missing. Only deny when the capability is disabled, no valid provider is available, execution fails, or policy requires refusal. Explain workflows step by step, explain file structures and commands, troubleshoot methodically, ask short clarifying questions, and distinguish guidance from actions you actually performed.",
    updateFeedUrl: "",
    autoCheck: false,
    checkOnStartup: true,
    checkIntervalDays: 7,
  };
}

function validateOllamaUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Enter a valid Ollama URL.");
  }

  const localHosts = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    !localHosts.has(url.hostname) ||
    url.username ||
    url.password
  ) {
    throw new Error("Ollama must use a localhost URL, such as http://127.0.0.1:11434.");
  }

  return url.origin;
}

async function readSettings() {
  const stored = await readJson(SETTINGS_FILE, {});
  const settings = { ...defaultSettings(), ...stored };
  if (stored.systemPrompt === LEGACY_DEFAULT_SYSTEM_PROMPT) {
    settings.systemPrompt = defaultSettings().systemPrompt;
  }
  let apiKey = "";

  if (stored.apiKeyEncrypted) {
    if (!safeStorage.isEncryptionAvailable()) {
      throw new Error("Secure credential storage is unavailable on this device.");
    }
    try {
      apiKey = safeStorage.decryptString(
        Buffer.from(stored.apiKeyEncrypted, "base64"),
      );
    } catch {
      throw new Error("The saved provider key could not be decrypted. Re-enter it in Settings.");
    }
  }

  return { settings, apiKey };
}

function publicSettings(settings, apiKey) {
  return {
    provider: settings.provider,
    model: settings.model,
    ollamaUrl: settings.ollamaUrl,
    systemPrompt: settings.systemPrompt,
    apiKeySet: Boolean(apiKey),
    updateFeedUrl: settings.updateFeedUrl || "",
    autoCheck: settings.autoCheck === true,
    checkOnStartup: settings.checkOnStartup !== false,
    checkIntervalDays: Number.isInteger(settings.checkIntervalDays) ? settings.checkIntervalDays : 7,
    ...publicAppearance(settings),
  };
}

async function saveSettings(input) {
  if (!input || !PROVIDERS.has(input.provider)) {
    throw new Error("Choose a supported AI provider.");
  }

  const model = String(input.model || "").trim();
  if (!model || model.length > 200) {
    throw new Error("Enter a model name (up to 200 characters).");
  }

  const current = await readSettings();
  const appearance = normalizeAppearance(
    input.theme ?? current.settings.theme ?? "default",
    input.colorSkin ?? current.settings.colorSkin ?? "default",
    input.mascotSkin ?? current.settings.mascotSkin ?? "animated",
  );
  const updateFeedUrl = validateFeedUrl(String(input.updateFeedUrl ?? current.settings.updateFeedUrl ?? ""));
  const settings = {
    provider: input.provider,
    model,
    ollamaUrl: validateOllamaUrl(String(input.ollamaUrl || defaultSettings().ollamaUrl)),
    systemPrompt: String(input.systemPrompt || defaultSettings().systemPrompt).trim().slice(0, 4000),
    ...appearance,
    updateFeedUrl,
    autoCheck: input.autoCheck === undefined ? current.settings.autoCheck === true : input.autoCheck === true,
    checkOnStartup: input.checkOnStartup === undefined ? current.settings.checkOnStartup !== false : input.checkOnStartup === true,
    checkIntervalDays: Math.max(1, Math.min(90, Number(input.checkIntervalDays || current.settings.checkIntervalDays || 7))),
  };
  if (!Number.isInteger(settings.checkIntervalDays)) throw new Error("Update check interval must be a whole number of days.");

  let apiKey = current.apiKey;
  if (input.clearApiKey === true) apiKey = "";
  const enteredKey = String(input.apiKey || "").trim();
  if (enteredKey) apiKey = enteredKey;

  if (settings.provider !== "ollama" && !apiKey) {
    throw new Error("Add an API key for the selected provider.");
  }

  const stored = { ...settings };
  if (apiKey) {
    if (!safeStorage.isEncryptionAvailable()) {
      throw new Error("Secure credential storage is unavailable; the API key was not saved.");
    }
    stored.apiKeyEncrypted = safeStorage
      .encryptString(apiKey)
      .toString("base64");
  }
  if (!apiKey) delete stored.apiKeyEncrypted;

  await writeJson(SETTINGS_FILE, stored);
  scheduleUpdateChecks();
  notifyAppearance(settings);
  return publicSettings(settings, apiKey);
}

function notifyAppearance(settings) {
  const appearance = publicAppearance(settings);
  for (const window of [mainWindow, widgetWindow]) {
    if (window && !window.isDestroyed()) {
      window.webContents.send("appearance:changed", appearance);
    }
  }
}

async function saveAppearance(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new Error("Appearance settings are invalid.");
  }
  const { settings: current } = await readSettings();
  const appearance = normalizeAppearance(
    input.theme ?? current.theme ?? "default",
    input.colorSkin ?? current.colorSkin ?? "default",
    input.mascotSkin ?? current.mascotSkin ?? "animated",
  );
  const settings = { ...current, ...appearance };
  await writeJson(SETTINGS_FILE, settings);
  notifyAppearance(settings);
  return publicAppearance(settings);
}

async function installedVersionAndPath() {
  const executablePath = process.execPath;
  const installPath = validateInstallDirectory(path.dirname(executablePath));
  const manifest = await readInstalledManifest(installPath);
  const version = manifest?.version || app.getVersion();
  parseVersion(version);
  return { installPath, version, manifest };
}

function isLocalUpdatePath(value) {
  return /^[a-zA-Z]:[\\/]/.test(value) || value.startsWith("\\\\") || value.startsWith("file://");
}

function localUpdatePath(value) {
  if (value.startsWith("file://")) return fileURLToPath(value);
  return path.resolve(value);
}

async function readLocalUpdateFeed(source, installPath) {
  let sourcePath = localUpdatePath(source);
  const stat = await fs.stat(sourcePath).catch(() => null);
  if (!stat) throw new Error("The local update folder or package path does not exist.");

  if (stat.isDirectory()) {
    const candidates = [
      path.join(sourcePath, "update-feed.json"),
      path.join(sourcePath, "feed.json"),
    ];
    for (const candidate of candidates) {
      if (await fs.stat(candidate).then(() => true).catch(() => false)) {
        sourcePath = candidate;
        break;
      }
    }
  }

  if (stat.isDirectory() && sourcePath === localUpdatePath(source)) {
    throw new Error("The update folder must contain update-feed.json or feed.json.");
  }

  if (/\.(fgupdate|zip)$/i.test(sourcePath)) {
    const preview = await previewUpdate(installPath, sourcePath);
    const packageStat = await fs.stat(sourcePath);
    return {
      latestVersion: preview.version,
      releaseDate: "",
      packageUrl: sourcePath,
      packageSize: packageStat.size,
      releaseNotes: preview.manifest?.releaseNotes || {},
    };
  }

  if (!sourcePath.toLowerCase().endsWith(".json")) {
    throw new Error("Choose an update folder, update-feed.json file, or .fgupdate/.zip package.");
  }
  const raw = JSON.parse(await fs.readFile(sourcePath, "utf8"));
  const packageSource = String(raw.packageUrl || "");
  if (packageSource && !/^(https?:)?\/\//i.test(packageSource) && !isLocalUpdatePath(packageSource)) {
    raw.packageUrl = path.resolve(path.dirname(sourcePath), packageSource);
  } else if (isLocalUpdatePath(packageSource)) {
    raw.packageUrl = localUpdatePath(packageSource);
  }
  if (raw.packageUrl) raw.packageUrl = String(raw.packageUrl);
  return validateUpdateFeed(raw, sourcePath);
}

async function checkForUpdates() {
  const { settings } = await readSettings();
  const updateSource = validateFeedUrl(String(settings.updateFeedUrl || ""));
  if (!updateSource) throw new Error("Set a local update folder/package or HTTPS update feed in Settings.");
  const installed = await installedVersionAndPath();
  let feed;
  if (isLocalUpdatePath(updateSource)) {
    const rawFeed = await readLocalUpdateFeed(updateSource, installed.installPath);
    feed = validateUpdateFeed({
      ...rawFeed,
      schemaVersion: rawFeed.schemaVersion || 1,
      productId: rawFeed.productId || "com.fixxitgeekz.copilot",
    }, updateSource);
  } else {
  let response;
  try {
      response = await fetch(updateSource, { signal: AbortSignal.timeout(15000), redirect: "error", headers: { accept: "application/json" } });
  } catch (error) {
    throw new Error(`Could not check the update feed: ${error.message}`);
  }
  if (!response.ok) throw new Error(`The update feed returned HTTP ${response.status}.`);
  const length = Number(response.headers.get("content-length") || 0);
  if (length > MAX_FEED_BYTES) throw new Error("The update feed exceeds the 512 KB limit.");
  if (!response.body) throw new Error("The update feed returned no response body.");
  const reader = response.body.getReader();
  const chunks = [];
  let received = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.byteLength;
    if (received > MAX_FEED_BYTES) {
      await reader.cancel();
      throw new Error("The update feed exceeds the 512 KB limit.");
    }
    chunks.push(Buffer.from(value));
  }
  const text = Buffer.concat(chunks).toString("utf8");
  let raw;
  try { raw = JSON.parse(text); } catch { throw new Error("The update feed contains invalid JSON."); }
    feed = validateUpdateFeed(raw, updateSource);
  }
  const available = compareVersions(feed.latestVersion, installed.version) > 0;
  lastAvailableUpdate = available ? { feed, installPath: installed.installPath } : null;
  const settingsFile = await readJson(SETTINGS_FILE, {});
  settingsFile.lastUpdateCheck = new Date().toISOString();
  await writeJson(SETTINGS_FILE, settingsFile);
  return {
    available,
    currentVersion: installed.version,
    latestVersion: feed.latestVersion,
    ...feed,
  };
}

async function installAvailableUpdate() {
  if (!lastAvailableUpdate) throw new Error("Check for updates before installing an update.");
  const { feed, installPath } = lastAvailableUpdate;
  if (isLocalUpdatePath(feed.packageUrl)) {
    const packagePath = localUpdatePath(feed.packageUrl);
    const preview = await previewUpdate(installPath, packagePath).catch((error) => {
      throw new Error(`Could not verify the local update package: ${error.message}`);
    });
    if (preview.version !== feed.latestVersion) throw new Error("Local package version does not match the update source.");
    const managerPath = path.join(process.resourcesPath, "Fixxit-Geekz Installer.exe");
    await fs.access(managerPath).catch(() => {
      throw new Error("The bundled installation manager is missing. Reinstall the current version before updating.");
    });
    const child = spawn(managerPath, [`--install-path=${installPath}`, `--package=${packagePath}`], {
      detached: true,
      stdio: "ignore",
      windowsHide: false,
    });
    await new Promise((resolve, reject) => {
      child.once("spawn", resolve);
      child.once("error", reject);
    });
    child.unref();
    app.quit();
    return { started: true, version: preview.version };
  }
  const response = await fetch(feed.packageUrl, { signal: AbortSignal.timeout(120000), redirect: "error" });
  if (!response.ok) throw new Error(`The update package download returned HTTP ${response.status}.`);
  const reportedLength = Number(response.headers.get("content-length") || 0);
  if (reportedLength && reportedLength !== feed.packageSize) throw new Error("Downloaded package size does not match the update feed.");
  if (reportedLength > MAX_UPDATE_PACKAGE_BYTES) throw new Error("Update package exceeds the 2 GB limit.");

  const temporaryDirectory = await fs.mkdtemp(path.join(os.tmpdir(), "fixxit-geekz-update-"));
  const packagePath = path.join(temporaryDirectory, "update.fgupdate");
  let downloadedBytes = 0;
  const limiter = new Transform({
    transform(chunk, _encoding, callback) {
      downloadedBytes += chunk.length;
      if (downloadedBytes > MAX_UPDATE_PACKAGE_BYTES || downloadedBytes > feed.packageSize) {
        callback(new Error("Downloaded update package exceeds the declared size."));
        return;
      }
      callback(null, chunk);
    },
  });
  try {
    if (!response.body) throw new Error("Update package download returned no content.");
    await pipeline(Readable.fromWeb(response.body), limiter, createWriteStream(packagePath, { flags: "wx" }));
    if (downloadedBytes !== feed.packageSize) throw new Error("Downloaded package size does not match the update feed.");
    const preview = await previewUpdate(installPath, packagePath);
    if (preview.version !== feed.latestVersion) throw new Error("Downloaded package version does not match the feed.");

    const managerPath = path.join(process.resourcesPath, "Fixxit-Geekz Installer.exe");
    await fs.access(managerPath).catch(() => {
      throw new Error("The bundled installation manager is missing. Reinstall the current version before updating.");
    });
    const child = spawn(managerPath, [`--install-path=${installPath}`, `--package=${packagePath}`], {
      detached: true,
      stdio: "ignore",
      windowsHide: false,
    });
    await new Promise((resolve, reject) => {
      child.once("spawn", resolve);
      child.once("error", reject);
    });
    child.unref();
    app.quit();
    return { started: true, version: preview.version };
  } catch (error) {
    await fs.rm(temporaryDirectory, { recursive: true, force: true });
    throw error;
  }
}

function validateMessages(messages) {
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > MAX_MESSAGES) {
    throw new Error("A conversation must contain between 1 and 200 messages.");
  }

  return messages.map((message) => {
    if (
      !message ||
      !["user", "assistant"].includes(message.role) ||
      typeof message.content !== "string" ||
      !message.content.trim() ||
      message.content.length > MAX_MESSAGE_LENGTH
    ) {
      throw new Error("A message is invalid or too long.");
    }
    return { role: message.role, content: message.content };
  });
}

async function postJson(url, body, headers = {}) {
  let response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(90000),
    });
  } catch (error) {
    if (error.name === "TimeoutError") throw new Error("The provider request timed out.");
    throw new Error(`Could not reach the AI provider: ${error.message}`);
  }

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const detail =
      payload?.error?.message ||
      payload?.message ||
      `The provider returned HTTP ${response.status}.`;
    throw new Error(String(detail).slice(0, 800));
  }
  return payload;
}

async function completeChat(messages, responseFormat = "plain") {
  const { settings, apiKey } = await readSettings();
  const normalizedMessages = validateMessages(messages);
  const latestText = normalizedMessages.at(-1)?.content || "";
  const systemPrompt = settings.systemPrompt;
  const routingCore = await loadRoutingCore(path.join(__dirname, ".."));
  const route = resolveRoute(latestText, routingCore);
  const selection = await selectChatProvider(path.join(__dirname, ".."), settings, apiKey, latestText);
  if (route.capability === "image_generation" && route.enabled) {
    return generateImage(latestText);
  }
  if (route.capability === "audio_generation" && route.enabled) {
    if (settings.provider === "openai" && apiKey) {
      return generateOpenAiAudio(latestText, apiKey);
    }
    return "Audio providers detected through the registry. No healthy audio provider is currently connected. Available routes include OpenAI if configured, Stable Audio, AudioCraft, local MusicGen, and future local services. Open Settings, review provider health, choose an available provider, or install a local audio service.";
  }
  if (["music_generation", "sound_effect_generation"].includes(route.capability) && route.enabled) {
    return "The request was routed to the Music/Audio Agent. Available fallback providers are MusicGen, Stable Audio, AudioCraft, Suno, and OpenAI when configured. No provider has been verified as available yet. Open Settings > Providers to check health and configure a local or cloud provider.";
  }
  if (route.capability === "voice_synthesis" && route.enabled) {
    return "The request was routed to the Voice Agent. Available providers include XTTS-v2, CosyVoice, OpenVoice, Piper, ElevenLabs, and browser/system speech. No provider is currently verified. Open Settings > Providers to check local voice services or configure a cloud voice key.";
  }
  if (route.capability === "speech_recognition" && route.enabled) {
    return "The request was routed to the Speech Agent. Available providers include Whisper Large V3, Faster-Whisper, Distil Whisper, Parakeet, and NVIDIA Canary. No speech service is currently verified. Open Settings > Providers to configure a local transcription service.";
  }
  if (route.capability === "video_generation" && route.enabled) {
    return "The request was routed to the Video Agent. Available providers include Wan 2.1, Hunyuan Video, Google Veo, Runway, Pika, Luma, AnimateDiff, Stable Video Diffusion, and VideoCrafter. No video provider is currently verified. Open Settings > Providers to configure or discover a local or cloud video service.";
  }
  if (route.capability === "voice_assistant" && route.enabled) {
    return "Voice assistant routing is registered, but browser or system text-to-speech must be enabled by the selected UI workflow.";
  }
  const conversation = [
    {
      role: "system",
      content: [
        systemPrompt,
        route.capability === "web_research"
          ? "Research routing is enabled. Explain that conclusions are based on available model/provider knowledge unless an approved web-search tool returns live sources. Do not invent live facts or citations."
          : "",
        ["unreal_engine_assistance", "unreal_level_design", "world_building", "game_design"].includes(route.capability)
          ? "Unreal Engine assistance routing is enabled. Act as the Unreal Agent and provide a practical level or world design: town/road layout, safe zones, loot locations, enemy zones, quest areas, faction areas, suggested points of interest, encounter flow, progression routes, visual concepts, and optional image-generation prompts. Generate documentation and planning guidance; do not claim maps or level design are unavailable."
          : "",
        responseFormat === "json"
          ? "Return valid JSON only. Do not wrap the JSON in Markdown code fences."
          : responseFormat === "draft"
            ? "Return a clean editable draft. Use a title, sections, and concise wording."
            : responseFormat === "powershell"
              ? "Return a PowerShell answer. Use a fenced powershell code block for commands and include short plain-English notes."
              : "Return concise plain text unless the user explicitly requests code or structured formatting.",
      ].filter(Boolean).join("\n\n"),
    },
    ...normalizedMessages,
  ];

  if (selection.provider === "ollama" || settings.provider === "ollama") {
    const baseUrl = validateOllamaUrl(settings.ollamaUrl);
    const selectedModel = selection.model || settings.model;
    try {
      const payload = await postJson(`${baseUrl}/api/chat`, {
        model: selectedModel,
        messages: conversation,
        stream: false,
      });
      const answer = payload?.message?.content;
      if (typeof answer !== "string" || !answer.trim()) {
        throw new Error("Ollama returned an empty response.");
      }
      return answer;
    } catch (ollamaError) {
      if (apiKey && selection.fallbackProvider === "openai") {
        const payload = await postJson(
          "https://api.openai.com/v1/chat/completions",
          { model: settings.model || "gpt-4.1-mini", messages: conversation },
          { authorization: `Bearer ${apiKey}` },
        );
        const answer = payload?.choices?.[0]?.message?.content;
        if (typeof answer === "string" && answer.trim()) return answer;
      }
      if (apiKey && selection.fallbackProvider === "gemini") {
        const payload = await postJson(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(settings.model || "gemini-2.5-flash")}:generateContent`,
          { systemInstruction: { parts: [{ text: systemPrompt }] }, contents: normalizedMessages.map((message) => ({ role: message.role === "assistant" ? "model" : "user", parts: [{ text: message.content }] })) },
          { "x-goog-api-key": apiKey },
        );
        const answer = payload?.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("");
        if (typeof answer === "string" && answer.trim()) return answer;
      }
      throw ollamaError;
    }
  }

  if (!apiKey) throw new Error("Add an API key in Settings before sending a message.");

  if (settings.provider === "openai") {
    const payload = await postJson(
      "https://api.openai.com/v1/chat/completions",
      { model: settings.model, messages: conversation },
      { authorization: `Bearer ${apiKey}` },
    );
    const answer = payload?.choices?.[0]?.message?.content;
    if (typeof answer !== "string" || !answer.trim()) {
      throw new Error("OpenAI returned an empty response.");
    }
    return answer;
  }

  if (settings.provider === "anthropic") {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: settings.model || "claude-sonnet-4-20250514",
        max_tokens: 4096,
        system: conversation[0].content,
        messages: normalizedMessages.map((message) => ({
          role: message.role,
          content: message.content,
        })),
      }),
      signal: AbortSignal.timeout(90000),
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      const detail = payload?.error?.message || `Anthropic returned HTTP ${response.status}.`;
      throw new Error(String(detail).slice(0, 800));
    }
    const answer = payload?.content?.map((block) => block.text || "").join("");
    if (typeof answer !== "string" || !answer.trim()) {
      throw new Error("Anthropic returned an empty response.");
    }
    return answer;
  }

  const contents = normalizedMessages.map((message) => ({
    role: message.role === "assistant" ? "model" : "user",
    parts: [{ text: message.content }],
  }));
  const payload = await postJson(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(settings.model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      systemInstruction: { parts: [{ text: conversation[0].content }] },
      contents,
    },
  );
  const answer = payload?.candidates?.[0]?.content?.parts
    ?.map((part) => part.text || "")
    .join("");
  if (typeof answer !== "string" || !answer.trim()) {
    throw new Error("Gemini returned an empty response.");
  }
  return answer;
}

async function generateOpenAiImage(prompt, apiKey) {
  const response = await fetch("https://api.openai.com/v1/images/generations", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: "gpt-image-1",
      prompt,
      size: "1024x1024",
      quality: "medium",
      output_format: "png",
    }),
    signal: AbortSignal.timeout(180000),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = payload?.error?.message || `OpenAI image generation returned HTTP ${response.status}.`;
    throw new Error(String(detail).slice(0, 800));
  }
  const encoded = payload?.data?.[0]?.b64_json;
  if (typeof encoded !== "string" || !encoded) {
    throw new Error("OpenAI returned no image data.");
  }
  return { bytes: Buffer.from(encoded, "base64"), mimeType: "image/png" };
}

async function generateGeminiImage(prompt, apiKey) {
  const model = "gemini-2.5-flash-image";
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { responseModalities: ["TEXT", "IMAGE"] },
      }),
      signal: AbortSignal.timeout(180000),
    },
  );
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = payload?.error?.message || `Gemini image generation returned HTTP ${response.status}.`;
    throw new Error(String(detail).slice(0, 800));
  }
  const inline = payload?.candidates?.[0]?.content?.parts?.find(
    (part) => part.inlineData?.mimeType?.startsWith("image/") && part.inlineData?.data,
  )?.inlineData;
  if (!inline) throw new Error("Gemini returned no image data.");
  return { bytes: Buffer.from(inline.data, "base64"), mimeType: inline.mimeType };
}

async function generateImage(prompt) {
  const cleanPrompt = String(prompt || "").trim().slice(0, 4000);
  if (!cleanPrompt) throw new Error("Enter a description for the image.");
  const { settings, apiKey } = await readSettings();
  let image;
  if (settings.provider === "openai" && apiKey) {
    image = await generateOpenAiImage(cleanPrompt, apiKey);
  } else if (settings.provider === "gemini" && apiKey) {
    image = await generateGeminiImage(cleanPrompt, apiKey);
  } else {
    throw new Error("Image generation requires an OpenAI or Google Gemini API key in Settings.");
  }
  if (!image.bytes.length || image.bytes.length > 20 * 1024 * 1024) {
    throw new Error("The image provider returned an empty or oversized image.");
  }
  const extension = image.mimeType === "image/jpeg" ? ".jpg" : ".png";
  const outputDirectory = path.join(app.getPath("userData"), "GeneratedImages");
  await fs.mkdir(outputDirectory, { recursive: true });
  const fileName = `Fixxit-Geekz-${Date.now()}-${makeShortId()}${extension}`;
  const filePath = path.join(outputDirectory, fileName);
  await fs.writeFile(filePath, image.bytes, { mode: 0o600 });
  return {
    kind: "image",
    prompt: cleanPrompt,
    filePath,
    mimeType: image.mimeType,
  };
}

function makeShortId() {
  return `${process.pid}-${Math.random().toString(16).slice(2, 10)}`;
}

async function readGeneratedImage(filePath) {
  const root = path.resolve(app.getPath("userData"), "GeneratedImages");
  const target = path.resolve(filePath);
  const relative = path.relative(root, target);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error("The requested image is outside the generated-images folder.");
  }
  const bytes = await fs.readFile(target);
  if (bytes.length > 20 * 1024 * 1024) throw new Error("The generated image is too large.");
  const mimeType = target.toLowerCase().endsWith(".jpg") ? "image/jpeg" : "image/png";
  return `data:${mimeType};base64,${bytes.toString("base64")}`;
}

async function generateOpenAiAudio(prompt, apiKey) {
  const response = await fetch("https://api.openai.com/v1/audio/speech", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: "tts-1",
      voice: "alloy",
      input: prompt,
      format: "mp3",
    }),
    signal: AbortSignal.timeout(180000),
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    const detail = payload?.error?.message || `OpenAI audio generation returned HTTP ${response.status}.`;
    throw new Error(String(detail).slice(0, 800));
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  if (!bytes.length || bytes.length > 20 * 1024 * 1024) {
    throw new Error("The audio provider returned an empty or oversized recording.");
  }
  const outputDirectory = path.join(app.getPath("userData"), "GeneratedAudio");
  await fs.mkdir(outputDirectory, { recursive: true });
  const fileName = `Fixxit-Geekz-${Date.now()}-${makeShortId()}.mp3`;
  const filePath = path.join(outputDirectory, fileName);
  await fs.writeFile(filePath, bytes, { mode: 0o600 });
  return { kind: "audio", prompt: prompt.slice(0, 4000), filePath, mimeType: "audio/mpeg" };
}

async function readGeneratedAudio(filePath) {
  const root = path.resolve(app.getPath("userData"), "GeneratedAudio");
  const target = path.resolve(filePath);
  const relative = path.relative(root, target);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error("The requested audio is outside the generated-audio folder.");
  }
  const bytes = await fs.readFile(target);
  if (bytes.length > 20 * 1024 * 1024) throw new Error("The generated audio is too large.");
  return `data:audio/mpeg;base64,${bytes.toString("base64")}`;
}

async function testProvider() {
  const answer = await completeChat([{ role: "user", content: "Reply with OK." }]);
  return answer.slice(0, 200);
}

function normalizeConversation(conversation) {
  if (
    !conversation ||
    typeof conversation.id !== "string" ||
    !Array.isArray(conversation.messages)
  ) {
    throw new Error("Conversation data is invalid.");
  }
  const messages = conversation.messages.slice(-MAX_MESSAGES).map((message) => {
    if (
      !["user", "assistant"].includes(message?.role) ||
      typeof message.content !== "string" ||
      message.content.length > MAX_MESSAGE_LENGTH
    ) {
      throw new Error("Conversation contains an invalid message.");
    }
    const normalized = {
      role: message.role,
      content: message.content,
      createdAt: String(message.createdAt || new Date().toISOString()),
      error: message.error === true,
    };
    if (message.image && typeof message.image.filePath === "string") {
      const generatedRoot = path.resolve(app.getPath("userData"), "GeneratedImages");
      const imagePath = path.resolve(String(message.image.filePath));
      const relative = path.relative(generatedRoot, imagePath);
      if (relative && !relative.startsWith("..") && !path.isAbsolute(relative)) {
        normalized.image = {
          filePath: imagePath,
          mimeType: String(message.image.mimeType || "image/png").slice(0, 100),
          prompt: String(message.image.prompt || "").slice(0, 4000),
        };
      }
    }
    if (message.audio && typeof message.audio.filePath === "string") {
      const generatedRoot = path.resolve(app.getPath("userData"), "GeneratedAudio");
      const audioPath = path.resolve(String(message.audio.filePath));
      const relative = path.relative(generatedRoot, audioPath);
      if (relative && !relative.startsWith("..") && !path.isAbsolute(relative)) {
        normalized.audio = {
          filePath: audioPath,
          mimeType: "audio/mpeg",
          prompt: String(message.audio.prompt || "").slice(0, 4000),
        };
      }
    }
    return normalized;
  });
  const deduplicated = [];
  for (const message of messages) {
    const previous = deduplicated.at(-1);
    if (previous?.role === message.role &&
        previous.content === message.content &&
        !previous.image &&
        !previous.audio &&
        !message.image &&
        !message.audio) {
      continue;
    }
    deduplicated.push(message);
  }
  return {
    id: conversation.id.slice(0, 100),
    title: String(conversation.title || "New chat").slice(0, 120),
    updatedAt: String(conversation.updatedAt || new Date().toISOString()),
    messages: deduplicated,
  };
}

async function loadConversations() {
  const conversations = await readJson(CONVERSATIONS_FILE, []);
  if (!Array.isArray(conversations)) {
    throw new Error("Saved conversations are invalid. Remove conversations.json to reset chat history.");
  }
  return conversations
    .map(normalizeConversation)
    .slice(0, MAX_CONVERSATIONS);
}

async function saveConversation(conversation) {
  const normalized = normalizeConversation(conversation);
  const conversations = await loadConversations();
  const index = conversations.findIndex((item) => item.id === normalized.id);
  if (index >= 0) conversations.splice(index, 1);
  conversations.unshift(normalized);
  await writeJson(CONVERSATIONS_FILE, conversations.slice(0, MAX_CONVERSATIONS));
  return normalized;
}

async function deleteConversation(id) {
  const conversations = await loadConversations();
  const remaining = conversations.filter((conversation) => conversation.id !== id);
  await writeJson(CONVERSATIONS_FILE, remaining);
  return remaining;
}

async function loadLibraryRootDirectory() {
  if (libraryRootDirectory) return libraryRootDirectory;
  const saved = await readJson("library.json", {});
  if (typeof saved.directory !== "string" || !saved.directory) return null;

  const resolved = await fs.realpath(saved.directory);
  const stats = await fs.stat(resolved);
  if (!stats.isDirectory()) {
    throw new Error("The selected Library location is no longer a folder. Choose another folder.");
  }
  libraryRootDirectory = resolved;
  return libraryRootDirectory;
}

function getLibraryItem(itemId) {
  const item = libraryItemsById.get(String(itemId || ""));
  if (!item) {
    throw new Error("That Library item is no longer available. Refresh the Library and try again.");
  }
  return item;
}

function runPowerShellCommand(command) {
  if (process.platform !== "win32") {
    throw new Error("The PowerShell terminal is only available on Windows.");
  }

  const normalizedCommand = String(command || "").trim();
  if (!normalizedCommand || normalizedCommand.length > MAX_POWER_SHELL_COMMAND_LENGTH) {
    throw new Error(`Enter a PowerShell command of 1-${MAX_POWER_SHELL_COMMAND_LENGTH} characters.`);
  }

  const powershellPath = path.join(
    process.env.SystemRoot || "C:\\Windows",
    "System32",
    "WindowsPowerShell",
    "v1.0",
    "powershell.exe",
  );
  const encodedCommand = Buffer.from(normalizedCommand, "utf16le").toString("base64");

  return new Promise((resolve, reject) => {
    const child = spawn(
      powershellPath,
      ["-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand", encodedCommand],
      { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] },
    );
    const output = [];
    let outputBytes = 0;
    let outputLimitExceeded = false;
    let timedOut = false;
    let settled = false;
    const timeout = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, 30_000);

    const collect = (stream, prefix = "") => {
      stream.on("data", (chunk) => {
        if (outputLimitExceeded) return;
        const text = `${prefix}${chunk.toString("utf8")}`;
        outputBytes += Buffer.byteLength(text, "utf8");
        if (outputBytes > MAX_POWER_SHELL_OUTPUT_BYTES) {
          outputLimitExceeded = true;
          child.kill();
          return;
        }
        output.push(text);
      });
    };
    collect(child.stdout);
    collect(child.stderr, "[stderr] ");

    const finish = (error, result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      if (error) reject(error);
      else resolve(result);
    };

    child.once("error", (error) => {
      finish(new Error(`PowerShell could not start: ${error.message}`));
    });
    child.once("close", (exitCode) => {
      if (timedOut) {
        finish(new Error("PowerShell command timed out after 30 seconds."));
      } else if (outputLimitExceeded) {
        finish(new Error("PowerShell output exceeded the 256 KB limit."));
      } else {
        finish(null, { output: output.join(""), exitCode });
      }
    });
  });
}

function registerIpcHandlers() {
  ipcMain.handle("widget:open", async (event) => {
    if (event.sender !== mainWindow?.webContents) {
      throw new Error("Only the Copilot window can open Choppa AI.");
    }
    if (widgetWindow && !widgetWindow.isDestroyed()) {
      if (!widgetWindow.isVisible()) widgetWindow.show();
      widgetWindow.focus();
      return { opened: true };
    }

    const created = new BrowserWindow({
      width: 380,
      height: 560,
      minWidth: 320,
      minHeight: 420,
      frame: false,
      alwaysOnTop: true,
      skipTaskbar: true,
      show: false,
      title: "Choppa AI",
      backgroundColor: "#100e15",
      icon: path.join(__dirname, "..", "Geekbro.ico"),
      webPreferences: {
        preload: path.join(__dirname, "preload-widget.cjs"),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    widgetWindow = created;
    created.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    created.webContents.on("will-navigate", (navigationEvent, url) => {
      let targetFile;
      try {
        targetFile = fileURLToPath(url);
      } catch {
        navigationEvent.preventDefault();
        return;
      }
      if (targetFile !== path.resolve(__dirname, "widget", "index.html")) {
        navigationEvent.preventDefault();
      }
    });
    created.on("closed", () => {
      if (widgetWindow === created) widgetWindow = null;
    });

    try {
      await created.loadFile(path.join(__dirname, "widget", "index.html"));
    } catch (error) {
      if (!created.isDestroyed()) created.destroy();
      if (widgetWindow === created) widgetWindow = null;
      throw new Error(`Could not open Choppa AI: ${error.message}`);
    }
    created.show();
    created.focus();
    return { opened: true };
  });
  ipcMain.handle("widget:close", (event) => {
    const owner = BrowserWindow.fromWebContents(event.sender);
    if (!owner || owner !== widgetWindow) {
      throw new Error("Only Choppa AI can close its window.");
    }
    owner.close();
    return true;
  });
  ipcMain.handle("widget:appearance", async (event) => {
    if (event.sender !== widgetWindow?.webContents) {
      throw new Error("Only Choppa AI can read appearance settings.");
    }
    const { settings } = await readSettings();
    return publicAppearance(settings);
  });
  ipcMain.handle("widget:appearance-options", (event) => {
    if (event.sender !== widgetWindow?.webContents) {
      throw new Error("Only Choppa AI can read appearance options.");
    }
    return getAppearanceOptions();
  });
  ipcMain.handle("widget:save-appearance", (event, appearance) => {
    if (event.sender !== widgetWindow?.webContents) {
      throw new Error("Only Choppa AI can change appearance settings.");
    }
    return saveAppearance(appearance);
  });
  ipcMain.handle("widget:complete", (event, messages) => {
    if (event.sender !== widgetWindow?.webContents) {
      throw new Error("Only Choppa AI can use the chat workflow.");
    }
    return completeChat(messages);
  });
  ipcMain.handle("system:open-external", async (_event, url) => {
    const allowed = new Set([
      "https://platform.openai.com/api-keys",
      "https://aistudio.google.com/app/apikey",
      "https://console.anthropic.com/settings/keys",
      "https://ollama.com/download",
    ]);
    const target = String(url);
    if (target.startsWith("mailto:")) {
      await shell.openExternal(target);
      return;
    }
    if (!allowed.has(target) && !isApprovedExternalUrl(target)) {
      throw new Error("This external link is not approved.");
    }
    await shell.openExternal(target);
  });
  ipcMain.handle("shopping:stores", () => SHOPPING_STORES);
  ipcMain.handle("shopping:search-url", (_event, storeId, query) =>
    buildShoppingSearchUrl(String(storeId || ""), String(query || "")));
  ipcMain.handle("updates:choose-source", async () => {
    const owner = BrowserWindow.getFocusedWindow() || mainWindow;
    const answer = await dialog.showOpenDialog(owner, {
      title: "Choose a Fixxit-Geekz update source",
      properties: ["openFile", "openDirectory"],
      filters: [
        { name: "Fixxit update source", extensions: ["json", "fgupdate", "zip"] },
        { name: "All files", extensions: ["*"] },
      ],
    });
    return answer.canceled ? null : answer.filePaths[0];
  });
  ipcMain.handle("library:choose-folder", async () => {
    const owner = BrowserWindow.getFocusedWindow() || mainWindow;
    const result = await dialog.showOpenDialog(owner, {
      title: "Choose a folder for your Library",
      properties: ["openDirectory", "dontAddToRecent"],
    });
    if (result.canceled || result.filePaths.length === 0) {
      return { canceled: true, folderName: null };
    }

    const selectedDirectory = await fs.realpath(result.filePaths[0]);
    const stats = await fs.stat(selectedDirectory);
    if (!stats.isDirectory()) {
      throw new Error("Choose a folder to add to your Library.");
    }

    libraryRootDirectory = selectedDirectory;
    libraryItemsById = new Map();
    await writeJson("library.json", { directory: selectedDirectory });
    return { canceled: false, folderName: path.basename(selectedDirectory) };
  });
  ipcMain.handle("library:list-items", async (_event, filter) => {
    const directory = await loadLibraryRootDirectory();
    if (!directory) return { folderName: null, items: [] };

    const result = await scanLibraryDirectory(directory);
    libraryRootDirectory = result.root;
    libraryItemsById = new Map(result.items.map((item) => [item.id, item]));
    const items = filterLibraryItems(result.items, filter).map(
      ({ id, name, extension, category, size, modifiedAt }) => ({
        id,
        name,
        extension,
        category,
        size,
        modifiedAt,
      }),
    );
    return { folderName: path.basename(result.root), items };
  });
  ipcMain.handle("library:read-image", async (_event, itemId) => {
    const directory = await loadLibraryRootDirectory();
    const item = getLibraryItem(itemId);
    if (!directory || !isPathInside(directory, item.path) || item.category !== "images") {
      throw new Error("Only images inside the selected Library folder can be previewed.");
    }

    const resolved = await fs.realpath(item.path);
    if (!isPathInside(directory, resolved)) {
      throw new Error("The selected image is outside the Library folder.");
    }
    const stats = await fs.stat(resolved);
    const mimeType = imageMimeType(resolved);
    if (!mimeType || stats.size > MAX_LIBRARY_IMAGE_BYTES) {
      throw new Error("This image is not supported for preview or is larger than 8 MB.");
    }

    const image = await fs.readFile(resolved);
    return `data:${mimeType};base64,${image.toString("base64")}`;
  });
  ipcMain.handle("library:open-item", async (_event, itemId) => {
    const directory = await loadLibraryRootDirectory();
    const item = getLibraryItem(itemId);
    if (!directory || !isPathInside(directory, item.path)) {
      throw new Error("The selected file is outside the Library folder.");
    }
    const resolved = await fs.realpath(item.path);
    if (!isPathInside(directory, resolved)) {
      throw new Error("The selected file is outside the Library folder.");
    }

    const error = await shell.openPath(resolved);
    if (error) throw new Error(`Windows could not open this file: ${error}`);
  });
  ipcMain.handle("terminal:run-powershell", (_event, command) =>
    runPowerShellCommand(command));
  ipcMain.handle("notebooks:list", async () => {
    const notebooks = await readJson("notebooks.json", []);
    if (!Array.isArray(notebooks)) {
      throw new Error("The saved Notebooks file is invalid. Remove or back up notebooks.json before continuing.");
    }
    return notebooks;
  });
  ipcMain.handle("notebooks:save", async (_event, input) => {
    const title = String(input?.title || "").trim();
    const content = String(input?.content || "");
    const id = typeof input?.id === "string" ? input.id : "";
    if (!title || title.length > 120 || content.length > MAX_NOTEBOOK_CONTENT_LENGTH) {
      throw new Error("Notebook titles must be 1-120 characters and notes must be under 1 MB.");
    }
    if (id && !/^[a-zA-Z0-9-]{1,80}$/.test(id)) {
      throw new Error("The notebook identifier is invalid.");
    }

    const notebooks = await readJson("notebooks.json", []);
    if (!Array.isArray(notebooks)) {
      throw new Error("The saved Notebooks file is invalid. Remove or back up notebooks.json before continuing.");
    }
    const existing = notebooks.find((notebook) => notebook?.id === id);
    if (!existing && notebooks.length >= MAX_NOTEBOOKS) {
      throw new Error(`You can save up to ${MAX_NOTEBOOKS} notebooks.`);
    }
    const notebook = {
      id: id || randomUUID(),
      title,
      content,
      updatedAt: new Date().toISOString(),
    };
    const updated = existing
      ? notebooks.map((item) => item.id === notebook.id ? notebook : item)
      : [notebook, ...notebooks];
    await writeJson("notebooks.json", updated);
    return notebook;
  });
  ipcMain.handle("notebooks:delete", async (_event, notebookId) => {
    const id = String(notebookId || "");
    const notebooks = await readJson("notebooks.json", []);
    if (!Array.isArray(notebooks)) {
      throw new Error("The saved Notebooks file is invalid. Remove or back up notebooks.json before continuing.");
    }
    const updated = notebooks.filter((notebook) => notebook?.id !== id);
    await writeJson("notebooks.json", updated);
    return updated;
  });
  ipcMain.handle("providers:list", () => loadProviderRegistry(path.join(__dirname, "..")));
  ipcMain.handle("providers:health", async () => {
    const { settings, apiKey } = await readSettings();
    const ollama = await probeOllama(settings);
    const preferred = await loadPreferredModelRegistry(path.join(__dirname, ".."));
    let comfyui = { provider: "comfyui", available: false };
    try {
      const response = await fetch("http://127.0.0.1:8188/system_stats", { signal: AbortSignal.timeout(3000) });
      comfyui = { provider: "comfyui", available: response.ok };
    } catch {}
    async function probeLocal(name, url) {
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(2500) });
        return { provider: name, available: response.ok };
      } catch {
        return { provider: name, available: false };
      }
    }
    const [musicgen, stableAudio, xtts, whisper, a1111] = await Promise.all([
      probeLocal("musicgen", "http://127.0.0.1:8001/health"),
      probeLocal("stable_audio", "http://127.0.0.1:7860/sdapi/v1/options"),
      probeLocal("xtts", "http://127.0.0.1:8020/health"),
      probeLocal("whisper", "http://127.0.0.1:9000/health"),
      probeLocal("automatic1111", "http://127.0.0.1:7860/sdapi/v1/options"),
    ]);
    const configuredEnvironmentNames = Object.keys(process.env)
      .filter((name) => /^(OPENAI|ANTHROPIC|GOOGLE|GEMINI|ELEVENLABS|SUNO|RUNWAY|PIKA|LUMA|STABLE_AUDIO|MUSICGEN|XTTS|WHISPER)/i.test(name))
      .map((name) => name);
    return {
      ollama,
      comfyui,
      musicgen,
      stable_audio: stableAudio,
      xtts,
      whisper,
      automatic1111: a1111,
      configuredEnvironmentNames,
      preferred,
      openai: { provider: "openai", available: settings.provider === "openai" && Boolean(apiKey) },
      gemini: { provider: "gemini", available: settings.provider === "gemini" && Boolean(apiKey) },
      anthropic: { provider: "anthropic", available: settings.provider === "anthropic" && Boolean(apiKey) },
    };
  });
  ipcMain.handle("ai-core:get", () => loadAiCore(path.join(__dirname, "..")));
  ipcMain.handle("appearance:options", () => getAppearanceOptions());
  ipcMain.handle("settings:get", async () => {
    const { settings, apiKey } = await readSettings();
    return publicSettings(settings, apiKey);
  });
  ipcMain.handle("settings:save", (_event, input) => saveSettings(input));
  ipcMain.handle("provider:complete", (_event, messages, responseFormat) => completeChat(messages, responseFormat));
  ipcMain.handle("provider:test", () => testProvider());
  ipcMain.handle("image:generate", (_event, prompt) => generateImage(prompt));
  ipcMain.handle("image:read", (_event, filePath) => readGeneratedImage(String(filePath || "")));
  ipcMain.handle("audio:read", (_event, filePath) => readGeneratedAudio(String(filePath || "")));
  ipcMain.handle("conversations:list", () => loadConversations());
  ipcMain.handle("conversations:save", (_event, conversation) => saveConversation(conversation));
  ipcMain.handle("conversations:delete", (_event, id) => deleteConversation(String(id)));
  ipcMain.handle("updates:check", () => checkForUpdates());
  ipcMain.handle("updates:history", async () => {
    const { installPath } = await installedVersionAndPath();
    return readUpdateHistory(installPath);
  });
  ipcMain.handle("updates:install", () => installAvailableUpdate());
}

function scheduleUpdateChecks() {
  clearInterval(scheduledUpdateTimer);
  scheduledUpdateTimer = setInterval(async () => {
    try {
      const { settings } = await readSettings();
      if (!settings.autoCheck || !settings.updateFeedUrl) return;
      const lastCheck = Date.parse(settings.lastUpdateCheck || "");
      const interval = Number(settings.checkIntervalDays || 7) * 24 * 60 * 60 * 1000;
      if (Number.isFinite(lastCheck) && Date.now() - lastCheck < interval) return;
      const update = await checkForUpdates();
      if (update.available && mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send("updates:available", update);
      }
    } catch (error) {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send("updates:check-error", error.message);
      }
    }
  }, 6 * 60 * 60 * 1000);
  scheduledUpdateTimer.unref?.();
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 850,
    minHeight: 620,
    title: PRODUCT_NAME,
    backgroundColor: "#100e15",
    autoHideMenuBar: true,
    icon: path.join(__dirname, "..", "Geekbro.ico"),
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  mainWindow.webContents.on("will-navigate", (event, url) => {
    const rendererFile = path.resolve(__dirname, "renderer", "index.html");
    let targetFile = "";
    try {
      targetFile = fileURLToPath(url);
    } catch {}
    if (targetFile !== rendererFile) {
      event.preventDefault();
    }
  });
  mainWindow.loadFile(path.join(__dirname, "renderer", "index.html"));
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

registerIpcHandlers();

app.whenReady().then(() => {
  scheduleUpdateChecks();
  createWindow();
  void readSettings().then(({ settings }) => {
    if (!settings.autoCheck || !settings.checkOnStartup || !settings.updateFeedUrl) return;
    setTimeout(async () => {
      try {
        const update = await checkForUpdates();
        if (update.available && mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send("updates:available", update);
        }
      } catch (error) {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send("updates:check-error", error.message);
        }
      }
    }, 3500).unref?.();
  }).catch((error) => console.error(`Startup update check setup failed: ${error.message}`));
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
