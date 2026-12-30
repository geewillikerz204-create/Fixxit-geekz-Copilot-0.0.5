const fs = require("node:fs/promises");
const path = require("node:path");

async function loadAiCore(projectRoot) {
  const corePath = path.join(projectRoot, "AIData", "ai-core.json");
  let core;
  try {
    core = JSON.parse(await fs.readFile(corePath, "utf8"));
  } catch (error) {
    throw new Error(`Could not load the Fixxit-Geekz AI core: ${error.message}`);
  }
  if (core.name !== "Fixxit-Geekz AI" || core.version !== "1.0.0") {
    throw new Error("The Fixxit-Geekz AI core identity or version is invalid.");
  }
  if (!core.bootstrap || !core.capabilities || !core.agents || !core.providers || !core.modules || !core.dataFiles) {
    throw new Error("The Fixxit-Geekz AI core is missing a required registry.");
  }
  for (const [ownership, fileName] of Object.entries(core.dataFiles)) {
    if (typeof fileName !== "string" || fileName.includes("\\") || fileName.includes("/") ||
        fileName.includes("..")) {
      throw new Error(`AI core contains an invalid data-file reference for ${ownership}.`);
    }
    await fs.access(path.join(projectRoot, "AIData", fileName));
  }
  for (const [agentName, agent] of Object.entries(core.agents || {})) {
    if (!agent.agentFile) continue;
    if (agent.agentFile.includes("\\") || agent.agentFile.includes("..") ||
        !agent.agentFile.startsWith("agents/")) {
      throw new Error(`AI core contains an invalid agent-file reference for ${agentName}.`);
    }
    const agentData = JSON.parse(await fs.readFile(path.join(projectRoot, "AIData", agent.agentFile), "utf8"));
    if (agentData.agent !== agent.agent || agentData.enabled !== agent.enabled) {
      throw new Error(`AI core agent registry mismatch for ${agentName}.`);
    }
  }
  return core;
}

module.exports = { loadAiCore };
