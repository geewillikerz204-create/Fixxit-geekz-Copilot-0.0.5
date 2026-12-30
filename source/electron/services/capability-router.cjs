const fs = require("node:fs/promises");
const path = require("node:path");

const INTENT_PATTERNS = {
  music_generation: /\b(create|generate|make|compose|produce)\b.{0,40}\b(music|main menu music|theme song|ambient track|background music|combat music|horror music|cinematic music)\b|\b(depressing|epic|calm|horror|ambient)\b.{0,20}\b(music|theme|soundtrack)\b/i,
  sound_effect_generation: /\b(generate|create|make|produce)\b.{0,40}\b(sound effect|sfx|footsteps|environmental sound|ambience|ui sound|weather sound|vehicle sound|combat effect)\b/i,
  voice_synthesis: /\b(generate|create|make|synthesize)\b.{0,40}\b(voice|narration|audiobook|npc voice|assistant voice)\b|\b(read .* aloud)\b/i,
  speech_recognition: /\b(transcribe|dictate|speech to text|voice command|meeting notes|audio transcription)\b/i,
  video_generation: /\b(generate|create|make|render)\b.{0,40}\b(video|trailer|tutorial|cinematic|cutscene|animation|marketing video)\b/i,
  unreal_level_design: /\b(unreal|ue5)?.{0,40}\b(map|level|dungeon|city|town|biome|environment|world layout)\b.{0,40}\b(design|layout|concept|plan|create|build)\b|\b(map design|level design|top-down map|town map|dungeon layout)\b/i,
  world_building: /\b(world building|build a world|world concept|unreal world|environment design|faction|terrain|progression routes)\b/i,
  game_design: /\b(quest design|npc|encounter|gameplay system|save system|inventory system|economy|base building|survival system|dialogue system|multiplayer|blueprint)\b/i,
  unreal_engine_assistance: /\b(unreal|unreal engine|ue5|unreal assistance|cpp architecture|c\+\+)\b/i,
  image_generation: /\b(generate|create|draw|make|render|paint|sketch)\b.{0,80}\b(image|picture|photo|illustration|art|artwork|skull|portrait|dragon|character|scene)\b|\b(image|picture|photo)\s+of\b|\b(draw|paint|sketch)\s+(me\s+)?(a|an|the)\b/i,
  audio_generation: /\b(generate|create|make|synthesize|produce)\b.{0,40}\b(audio|sound|music|song|voiceover|voice over)\b/i,
  voice_assistant: /\b(voice assistant|speak to me|talk to me|read (this|it) aloud|text to speech)\b/i,
  web_research: /\b(search the web|look up|research|find current|latest news|browse)\b/i,
  code_generation: /\b(write|generate|create|build|implement)\b.{0,40}\b(code|function|script|component|api|application)\b/i,
  project_review: /\b(review|audit|analyze)\b.{0,30}\b(project|repository|codebase|architecture)\b/i,
  repair_assistance: /\b(repair|troubleshoot|diagnose|fix)\b.{0,40}\b(device|computer|pc|phone|error|problem|issue)\b/i,
  document_analysis: /\b(analyze|summarize|review)\b.{0,30}\b(document|pdf|file|text)\b/i,
  market_place_analysis: /\b(marketplace|market analysis|compare prices|shopping|buy)\b/i,
};

async function loadRoutingCore(projectRoot) {
  const corePath = path.join(projectRoot, "AIData", "ai-core.json");
  const core = JSON.parse(await fs.readFile(corePath, "utf8"));
  if (core.name !== "Fixxit-Geekz AI" || core.version !== "1.0.0") {
    throw new Error("The AI capability registry is invalid.");
  }
  return core;
}

function resolveIntent(text) {
  const value = String(text || "").trim();
  for (const [capability, pattern] of Object.entries(INTENT_PATTERNS)) {
    if (pattern.test(value)) return capability;
  }
  return "chat";
}

function resolveRoute(text, core) {
  const capability = resolveIntent(text);
  if (capability === "chat") {
    return { capability, agent: "master-agent", tool: "chat-provider", enabled: true };
  }
  if (!core.capabilities?.[capability]) {
    return { capability, agent: null, tool: null, enabled: false, reason: "Capability is disabled in ai-core.json." };
  }
  const agentEntry = Object.values(core.agents || {}).find((entry) =>
    Array.isArray(entry.routes) && entry.routes.includes(capability),
  );
  if (!agentEntry?.enabled) {
    return { capability, agent: null, tool: null, enabled: false, reason: "No enabled agent routes this capability." };
  }
  return {
    capability,
    agent: agentEntry.agent,
    tool: capability,
    enabled: true,
  };
}

module.exports = {
  INTENT_PATTERNS,
  loadRoutingCore,
  resolveIntent,
  resolveRoute,
};
