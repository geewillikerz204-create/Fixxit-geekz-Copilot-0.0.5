const messagesElement = document.querySelector("#messages");
const form = document.querySelector("#chat-form");
const input = document.querySelector("#message-input");
const sendButton = document.querySelector("#send-button");
const statusElement = document.querySelector("#status");
const mascot = document.querySelector("#widget-mascot");
const skinButton = document.querySelector("#skin-button");
const skinMenu = document.querySelector("#skin-menu");
const modeSelect = document.querySelector("#widget-mode");
const skinSelect = document.querySelector("#widget-skin");
const broskiCheck = document.querySelector("#broski-check");
const conversation = [];
const MASCOT_SOURCES = {
  animated: "../../animations/broski/base/base 2.transparent.gif",
  "broski-smiley": "../../PCG-Assets/geekz-theme/skins/broski-ai-assistant.png",
  "purple-outline": "../../PCG-Assets/geekz-theme/skins/purple-outline/widget-outline.png",
};
let appearanceOptions;
let currentAppearance;
let busy = false;

function populateSkins(mode, selectedSkin) {
  const skins = appearanceOptions?.skins?.[mode] || [];
  skinSelect.replaceChildren();
  for (const skin of skins) {
    const option = document.createElement("option");
    option.value = skin.id;
    option.textContent = skin.label;
    skinSelect.append(option);
  }
  skinSelect.value = skins.some((skin) => skin.id === selectedSkin)
    ? selectedSkin
    : skins[0]?.id || "";
}

function applyAppearance(appearance) {
  currentAppearance = appearance;
  const root = document.documentElement;
  root.dataset.appearanceMode = appearance.theme || "default";
  root.dataset.colorSkin = appearance.colorSkin || "default";
  root.dataset.mascotSkin = appearance.mascotSkin || "animated";
  root.style.setProperty("--skin-accent", appearance.accent || "#c3a5ff");
  root.style.setProperty("--skin-font", appearance.font || "#f0edf5");
  root.style.setProperty("--skin-muted", appearance.muted || "#918c9e");
  root.style.setProperty("--skin-border", appearance.border || "rgba(215,198,246,.1)");
  root.style.setProperty("--skin-contrast", appearance.contrast || "#18121f");
  const mascotSkin = appearance.mascotSkin || "animated";
  mascot.src = MASCOT_SOURCES[mascotSkin] || MASCOT_SOURCES.animated;
  mascot.alt = mascotSkin === "broski-smiley"
    ? "Broski AI smiley mascot"
    : mascotSkin === "purple-outline"
      ? "Broski purple outline mascot"
      : "Animated Choppa mascot";
  broskiCheck.checked = mascotSkin === "broski-smiley";
  if (appearanceOptions) {
    modeSelect.value = appearance.theme || "default";
    populateSkins(modeSelect.value, appearance.colorSkin);
  }
}

function toggleSkinMenu() {
  skinMenu.hidden = !skinMenu.hidden;
  skinButton.setAttribute("aria-expanded", String(!skinMenu.hidden));
}

async function saveAppearance(values) {
  try {
    const appearance = await window.choppaWidget.saveAppearance(values);
    applyAppearance(appearance);
    return true;
  } catch (error) {
    statusElement.textContent = error.message || "Could not save appearance settings.";
    return false;
  }
}

void Promise.all([
  window.choppaWidget.getAppearance(),
  window.choppaWidget.getAppearanceOptions(),
]).then(([appearance, options]) => {
  appearanceOptions = options;
  modeSelect.replaceChildren();
  for (const mode of options.modes) {
    const option = document.createElement("option");
    option.value = mode.id;
    option.textContent = mode.label;
    modeSelect.append(option);
  }
  applyAppearance(appearance);
  skinButton.disabled = false;
  broskiCheck.disabled = false;
}).catch((error) => {
  statusElement.textContent = error.message || "Could not load appearance settings.";
});

window.choppaWidget.onAppearanceChanged(applyAppearance);

function addMessage(role, content, isError = false) {
  const article = document.createElement("article");
  article.className = `message ${role}${isError ? " error" : ""}`;
  const label = document.createElement("span");
  label.className = "speaker";
  label.textContent = role === "user" ? "YOU" : "CHOPPA AI";
  const text = document.createElement("p");
  text.textContent = String(content);
  article.append(label, text);
  messagesElement.append(article);
  messagesElement.scrollTop = messagesElement.scrollHeight;
}

async function sendMessage() {
  const content = input.value.trim();
  if (!content || busy) return;

  busy = true;
  sendButton.disabled = true;
  input.value = "";
  statusElement.textContent = "Choppa AI is thinking…";
  conversation.push({ role: "user", content });
  if (conversation.length > 40) conversation.splice(0, conversation.length - 40);
  addMessage("user", content);

  try {
    const answer = await window.choppaWidget.complete(conversation.slice(-40));
    if (typeof answer !== "string" || !answer.trim()) {
      throw new Error("The configured provider returned an empty response.");
    }
    conversation.push({ role: "assistant", content: answer });
    if (conversation.length > 40) conversation.splice(0, conversation.length - 40);
    addMessage("assistant", answer);
    statusElement.textContent = "Uses your Copilot provider settings";
  } catch (error) {
    addMessage("assistant", error.message || "The response could not be completed.", true);
    statusElement.textContent = "Check your provider settings and try again.";
  } finally {
    busy = false;
    sendButton.disabled = false;
    input.focus();
  }
}

skinButton.addEventListener("click", toggleSkinMenu);
skinButton.addEventListener("contextmenu", (event) => {
  event.preventDefault();
  if (skinMenu.hidden) toggleSkinMenu();
});

modeSelect.addEventListener("change", () => {
  populateSkins(modeSelect.value);
});

document.querySelector("#apply-skin").addEventListener("click", async () => {
  const saved = await saveAppearance({
    theme: modeSelect.value,
    colorSkin: skinSelect.value,
    mascotSkin: currentAppearance?.mascotSkin || "animated",
  });
  if (saved) {
    skinMenu.hidden = true;
    skinButton.setAttribute("aria-expanded", "false");
    statusElement.textContent = "Appearance saved.";
  }
});

broskiCheck.addEventListener("change", async () => {
  const saved = await saveAppearance({
    theme: currentAppearance?.theme || "default",
    colorSkin: currentAppearance?.colorSkin || "default",
    mascotSkin: broskiCheck.checked ? "broski-smiley" : "animated",
  });
  if (saved) statusElement.textContent = broskiCheck.checked
    ? "Broski AI smiley selected."
    : "Animated Choppa selected.";
});

document.addEventListener("click", (event) => {
  if (!skinMenu.hidden && !skinMenu.contains(event.target) && event.target !== skinButton) {
    skinMenu.hidden = true;
    skinButton.setAttribute("aria-expanded", "false");
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !skinMenu.hidden) {
    skinMenu.hidden = true;
    skinButton.setAttribute("aria-expanded", "false");
    skinButton.focus();
  }
});

form.addEventListener("submit", (event) => {
  event.preventDefault();
  void sendMessage();
});

input.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    form.requestSubmit();
  }
});

document.querySelector("#close-widget").addEventListener("click", () => {
  void window.choppaWidget.close().catch((error) => {
    statusElement.textContent = error.message || "Could not close Choppa AI.";
  });
});
