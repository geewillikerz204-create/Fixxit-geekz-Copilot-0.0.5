const fs = require("node:fs/promises");
const path = require("node:path");

async function loadProviderRegistry(projectRoot) {
  const registryPath = path.join(projectRoot, "AIData", "providers.json");
  const registry = JSON.parse(await fs.readFile(registryPath, "utf8"));
  if (registry.schemaVersion !== 1 || !Array.isArray(registry.providers)) {
    throw new Error("Provider registry is invalid.");
  }
  return registry.providers;
}

async function loadPreferredModelRegistry(projectRoot) {
  const registryPath = path.join(projectRoot, "AIData", "preferred-models.json");
  const registry = JSON.parse(await fs.readFile(registryPath, "utf8"));
  if (registry.schemaVersion !== 1) throw new Error("Preferred model registry is invalid.");
  return registry;
}

function classifyJob(text) {
  const value = String(text || "").toLowerCase();
  if (/\b(code|coding|debug|refactor|typescript|javascript|python|c\+\+|json|architecture|function|api)\b/i.test(value)) return "coding";
  if (/\b(research|current|latest|compare|sources|documentation|look up)\b/i.test(value)) return "research";
  if (/\b(embed|embedding|index|semantic search)\b/i.test(value)) return "embeddings";
  if (/\b(review|plan|reason|teach|explain|troubleshoot)\b/i.test(value)) return "reasoning";
  return "chat";
}

async function probeOllama(settings) {
  const ollamaUrl = settings.ollamaUrl || "http://127.0.0.1:11434";
  try {
    const response = await fetch(`${ollamaUrl.replace(/\/$/, "")}/api/tags`, {
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) return { provider: "ollama", available: false };
    const payload = await response.json();
    const models = Array.isArray(payload?.models)
      ? payload.models.map((model) => model.name).filter(Boolean)
      : [];
    return { provider: "ollama", available: models.length > 0, models };
  } catch {
    return { provider: "ollama", available: false, models: [] };
  }
}

function providerAvailable(providerId, settings, apiKey, ollamaHealth) {
  if (providerId === "ollama") return ollamaHealth.available;
  if (providerId === "openai") return settings.provider === "openai" && Boolean(apiKey);
  if (providerId === "gemini") return settings.provider === "gemini" && Boolean(apiKey);
  return false;
}

function selectModel(job, ollamaHealth, settings) {
  const preferCoding = job === "coding";
  if (preferCoding) {
    const codingModel = ollamaHealth.models.find((model) =>
      /coder|deepseek-coder|codellama/i.test(model),
    );
    if (codingModel) return { provider: "ollama", model: codingModel };
  }
  if (ollamaHealth.available) {
    const preferred = ollamaHealth.models.find((model) =>
      preferCoding
        ? /coder|deepseek/i.test(model)
        : job === "research"
          ? /qwen|deepseek|llama|mistral/i.test(model)
          : /qwen|llama|mistral|gemma/i.test(model),
    );
    if (preferred) return { provider: "ollama", model: preferred };
  }
  if (settings.provider === "openai") return { provider: "openai", model: settings.model || "gpt-4.1-mini" };
  if (settings.provider === "gemini") return { provider: "gemini", model: settings.model || "gemini-2.5-flash" };
  if (settings.provider === "ollama") return { provider: "ollama", model: settings.model };
  return null;
}

async function selectChatProvider(projectRoot, settings, apiKey, text) {
  const job = classifyJob(text);
  const ollamaHealth = await probeOllama(settings);
  const providers = await loadProviderRegistry(projectRoot);
  const selection = selectModel(job, ollamaHealth, settings);
  if (selection) {
    return {
      job,
      provider: selection.provider,
      model: selection.model,
      fallbackProvider: providerAvailable("openai", settings, apiKey, ollamaHealth) ? "openai"
        : providerAvailable("gemini", settings, apiKey, ollamaHealth) ? "gemini"
        : null,
      registryCount: providers.length,
    };
  }
  return {
    job,
    provider: null,
    model: null,
    fallbackProvider: null,
    registryCount: providers.length,
  };
}

module.exports = {
  classifyJob,
  loadProviderRegistry,
  loadPreferredModelRegistry,
  probeOllama,
  selectChatProvider,
  selectModel,
};
