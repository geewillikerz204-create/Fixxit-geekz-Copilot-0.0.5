const DEFAULT_SETTINGS = {
  provider: "ollama",
  model: "qwen2.5:3b",
  ollamaUrl: "http://127.0.0.1:11434",
  theme: "default",
  colorSkin: "default",
  mascotSkin: "animated",
  systemPrompt:
    "You are Choppa AI, a helpful Fixxit-Geekz desktop copilot. Be clear, practical, and honest about uncertainty.",
  updateFeedUrl: "",
  autoCheck: false,
  checkOnStartup: true,
  checkIntervalDays: 7,
};
const PROVIDER_NAMES = { ollama: "Ollama", openai: "OpenAI", gemini: "Gemini", anthropic: "Anthropic Claude", azure: "Azure OpenAI" };
const $ = (selector) => document.querySelector(selector);

const state = {
  settings: { ...DEFAULT_SETTINGS, apiKeySet: false },
  conversations: [],
  currentId: null,
  pending: false,
  clearKey: false,
  toastTimer: null,
  responseFormat: "plain",
  view: "chat",
  libraryItems: [],
  libraryLoaded: false,
  libraryFilter: "all",
  libraryFolderName: null,
  shoppingStores: [],
  notebooks: [],
  editingNotebookId: null,
  searchFilter: "all",
  appearanceOptions: null,
};

const elements = {
  list: $("#conversation-list"),
  search: $("#chat-search"),
  title: $("#chat-title"),
  modelPill: $("#model-pill"),
  welcome: $("#welcome"),
  messages: $("#messages"),
  scroll: $("#chat-scroll"),
  input: $("#message-input"),
  send: $("#send-button"),
  composer: $("#composer"),
  settings: $("#settings-dialog"),
  settingsForm: $("#settings-form"),
  provider: $("#provider-select"),
  model: $("#model-input"),
  ollamaUrl: $("#ollama-url"),
  systemPrompt: $("#system-prompt"),
  apiKey: $("#api-key"),
  apiKeyField: $("#api-key-field"),
  ollamaFields: $("#ollama-fields"),
  keyState: $("#key-state"),
  settingsFeedback: $("#settings-feedback"),
  toast: $("#toast"),
  updateFeedUrl: $("#update-feed-url"),
  autoCheck: $("#auto-check"),
  startupCheck: $("#startup-check"),
  updateInterval: $("#update-interval"),
  appearanceMode: $("#appearance-mode"),
  colorSkin: $("#color-skin"),
  mascotSkin: $("#mascot-skin"),
  updateDialog: $("#update-dialog"),
  updateTitle: $("#update-title"),
  updateSummary: $("#update-summary"),
  updateDetails: $("#update-details"),
  installUpdate: $("#install-update"),
  historyDialog: $("#history-dialog"),
  historyDetails: $("#history-details"),
};
let pendingUpdate = null;

const MASCOT_SOURCES = {
  animated: "../../animations/broski/base/base 2.transparent.gif",
  "broski-smiley": "../../PCG-Assets/geekz-theme/skins/broski-ai-assistant.png",
  "purple-outline": "../../PCG-Assets/geekz-theme/skins/purple-outline/widget-outline.png",
};

function applyAppearance(settings = state.settings) {
  const root = document.documentElement;
  root.dataset.appearanceMode = settings.theme || "default";
  root.dataset.colorSkin = settings.colorSkin || "default";
  document.documentElement.dataset.mascotSkin = settings.mascotSkin || "animated";
  root.style.setProperty("--skin-accent", settings.accent || "#c3a5ff");
  root.style.setProperty("--skin-font", settings.font || "#f0edf5");
  root.style.setProperty("--skin-muted", settings.muted || "#918c9e");
  root.style.setProperty("--skin-border", settings.border || "rgba(215,198,246,.1)");
  root.style.setProperty("--skin-contrast", settings.contrast || "#18121f");
  const mascot = document.querySelector(".welcome-mascot");
  const preview = $("#appearance-skin-preview");
  const source = MASCOT_SOURCES[settings.mascotSkin] || MASCOT_SOURCES.animated;
  for (const image of [mascot, preview]) {
    if (!image) continue;
    image.src = source;
    image.alt = settings.mascotSkin === "purple-outline"
      ? "Broski purple outline mascot"
      : settings.mascotSkin === "broski-smiley"
        ? "Broski AI smiley mascot"
        : "Animated Choppa mascot";
  }
}

function populateColorSkinOptions(mode, selectedSkin) {
  const options = state.appearanceOptions?.skins?.[mode] || [];
  elements.colorSkin.replaceChildren();
  for (const skin of options) {
    const option = document.createElement("option");
    option.value = skin.id;
    option.textContent = skin.label;
    elements.colorSkin.append(option);
  }
  elements.colorSkin.value = options.some((skin) => skin.id === selectedSkin)
    ? selectedSkin
    : options[0]?.id || "";
}

function populateAppearanceOptions(options) {
  state.appearanceOptions = options;
  elements.appearanceMode.replaceChildren();
  for (const mode of options.modes) {
    const option = document.createElement("option");
    option.value = mode.id;
    option.textContent = mode.label;
    elements.appearanceMode.append(option);
  }
  elements.mascotSkin.replaceChildren();
  for (const skin of options.mascotSkins) {
    const option = document.createElement("option");
    option.value = skin.id;
    option.textContent = skin.label;
    elements.mascotSkin.append(option);
  }
  const selectedMode = options.modes.some((mode) => mode.id === state.settings.theme)
    ? state.settings.theme
    : options.modes[0]?.id || "default";
  elements.appearanceMode.value = selectedMode;
  populateColorSkinOptions(selectedMode, state.settings.colorSkin);
}

function showToast(message, isError = false) {
  clearTimeout(state.toastTimer);
  elements.toast.textContent = message;
  elements.toast.classList.toggle("error", isError);
  elements.toast.classList.add("visible");
  state.toastTimer = setTimeout(() => elements.toast.classList.remove("visible"), 3300);
}

function makeId() {
  return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function renderMarkdown(value) {
  const escaped = escapeHtml(value);
  const blocks = [];
  const withCodeBlocks = escaped.replace(/```([\w-]*)\n?([\s\S]*?)```/g, (_match, lang, code) => {
    const language = String(lang || "").trim();
    let label = language;
    if (!label) {
      const trimmed = code.trim();
      label = /^(\{|\[)/.test(trimmed) ? "JSON" : "Plain Text";
    } else {
      const labels = {
        json: "JSON",
        javascript: "JavaScript",
        js: "JavaScript",
        typescript: "TypeScript",
        ts: "TypeScript",
        powershell: "PowerShell",
        ps1: "PowerShell",
        python: "Python",
        py: "Python",
        shell: "Shell",
        bash: "Shell",
        sh: "Shell",
        html: "HTML",
        css: "CSS",
        csharp: "C#",
        cs: "C#",
        sql: "SQL",
      };
      label = labels[label.toLowerCase()] || label.toUpperCase();
    }
    const index = blocks.push(
      `<div class="code-block"><div class="code-block-header"><span>${escapeHtml(label)}</span><button class="copy-code" type="button" title="Copy code">⧉</button></div><pre><code>${code.trimEnd()}</code></pre></div>`,
    ) - 1;
    return `\u0000${index}\u0000`;
  });
  return withCodeBlocks
    .split(/\n{2,}/)
    .map((paragraph) => {
      const restored = paragraph
        .replace(/`([^`\n]+)`/g, "<code>$1</code>")
        .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
        .replace(/\*([^*\n]+)\*/g, "<em>$1</em>")
        .replace(/\u0000(\d+)\u0000/g, (_match, index) => blocks[Number(index)]);
      return restored.startsWith("<pre>") ? restored : `<p>${restored.replaceAll("\n", "<br>")}</p>`;
    })
    .join("");
}

function currentConversation() {
  return state.conversations.find((conversation) => conversation.id === state.currentId);
}

function setCurrentConversation(conversation) {
  state.currentId = conversation?.id || null;
  const current = currentConversation();
  elements.title.textContent = current?.title || "New chat";
  renderMessages();
  renderConversations();
}

function renderConversations() {
  const query = elements.search.value.trim().toLowerCase();
  const conversations = state.conversations.filter((conversation) =>
    conversation.title.toLowerCase().includes(query),
  );
  elements.list.replaceChildren();
  if (conversations.length === 0) {
    const empty = document.createElement("div");
    empty.className = "history-empty";
    empty.textContent = state.conversations.length ? "No chats match your search." : "Your conversations will appear here.";
    elements.list.append(empty);
    return;
  }

  for (const conversation of conversations) {
    const row = document.createElement("div");
    row.className = `conversation-item${conversation.id === state.currentId ? " selected" : ""}`;
    row.setAttribute("role", "button");
    row.setAttribute("tabindex", "0");
    row.title = conversation.title;

    const title = document.createElement("span");
    title.className = "conversation-title";
    title.textContent = conversation.title;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "delete-chat";
    remove.title = "Delete conversation";
    remove.setAttribute("aria-label", `Delete ${conversation.title}`);
    remove.textContent = "×";
    remove.addEventListener("click", async (event) => {
      event.stopPropagation();
      await deleteConversation(conversation.id);
    });
    row.append(title, remove);
    row.addEventListener("click", () => {
      setCurrentConversation(conversation);
      switchView("chat");
    });
    row.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        setCurrentConversation(conversation);
        switchView("chat");
      }
    });
    elements.list.append(row);
  }
}

function switchView(view) {
  const views = ["chat", "search", "library", "shopping", "notebooks", "terminal"];
  if (!views.includes(view)) return;
  state.view = view;
  for (const name of views) {
    const section = $(`#${name}-view`) || (name === "chat" ? elements.scroll : null);
    if (section) section.hidden = name !== view;
  }
  document.querySelectorAll(".navigation > .nav-item").forEach((button) => {
    const active = button.id === `${view}-navigation`;
    button.classList.toggle("active", active);
    if (active) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  document.querySelector(".composer-area").hidden = view !== "chat";
  $("#chat-title").textContent = ({
    chat: currentConversation()?.title || "New chat",
    search: "Search",
    library: "Library",
    shopping: "Shopping",
    notebooks: "Notebooks",
    terminal: "PowerShell Terminal",
  })[view];
  $("#more-menu").hidden = true;
  $("#more-functions").setAttribute("aria-expanded", "false");
  $("#more-arrow").textContent = "›";
  if (view === "library" && !state.libraryLoaded) void loadLibraryItems();
  if (view === "shopping" && !state.shoppingStores.length) void loadShoppingStores();
  if (view === "notebooks") void loadNotebooks();
  if (view === "search") {
    $("#global-search-input").focus();
    if (!state.libraryLoaded) void loadLibraryItems();
    void loadNotebooks();
    renderSearchResults();
  }
}

function setFilterButtons(selector, activeButton) {
  document.querySelectorAll(selector).forEach((button) => {
    const active = button === activeButton;
    button.classList.toggle("active", active);
    button.setAttribute("aria-selected", String(active));
  });
}

function renderSearchResults() {
  const query = $("#global-search-input").value.trim().toLowerCase();
  const results = [];
  if (query) {
    if (state.searchFilter === "all" || state.searchFilter === "chats") {
      for (const conversation of state.conversations) {
        const messages = conversation.messages || [];
        const matchingMessage = messages.find((message) =>
          String(message.content || "").toLowerCase().includes(query));
        if (conversation.title.toLowerCase().includes(query) || matchingMessage) {
          results.push({
            type: "chats",
            id: conversation.id,
            title: conversation.title,
            detail: matchingMessage
              ? String(matchingMessage.content).slice(0, 180)
              : `${messages.length} message${messages.length === 1 ? "" : "s"}`,
          });
        }
      }
    }
    if (state.searchFilter === "all" || state.searchFilter === "files") {
      for (const item of state.libraryItems) {
        if (`${item.name} ${item.extension} ${item.category}`.toLowerCase().includes(query)) {
          results.push({ type: "files", id: item.id, title: item.name, detail: `${item.category} · ${formatBytes(item.size)}` });
        }
      }
    }
    if (state.searchFilter === "all" || state.searchFilter === "notebooks") {
      for (const notebook of state.notebooks) {
        const content = String(notebook.content || "");
        if (`${notebook.title} ${content}`.toLowerCase().includes(query)) {
          results.push({ type: "notebooks", id: notebook.id, title: notebook.title, detail: content.slice(0, 180) || "Notebook" });
        }
      }
    }
  }
  const container = $("#search-results");
  container.replaceChildren();
  $("#search-result-count").textContent = query ? `${results.length} result${results.length === 1 ? "" : "s"}` : "";
  if (!query) {
    const empty = document.createElement("p");
    empty.className = "workspace-empty";
    empty.textContent = "Search chats, files in your selected Library folder, and notebooks.";
    container.append(empty);
    return;
  }
  if (!results.length) {
    const empty = document.createElement("p");
    empty.className = "workspace-empty";
    empty.textContent = state.searchFilter === "files" && !state.libraryFolderName
      ? "Add a folder in Library to include files in search."
      : "No results found. Try another search.";
    container.append(empty);
    return;
  }
  for (const result of results.slice(0, 100)) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "search-result-card";
    const type = document.createElement("span");
    type.className = "search-result-type";
    type.textContent = result.type === "chats" ? "CHAT" : result.type === "files" ? "FILE" : "NOTEBOOK";
    const title = document.createElement("strong");
    title.textContent = result.title;
    const detail = document.createElement("span");
    detail.textContent = result.detail;
    button.append(type, title, detail);
    button.addEventListener("click", () => {
      if (result.type === "chats") {
        setCurrentConversation(state.conversations.find((item) => item.id === result.id));
        switchView("chat");
      } else if (result.type === "files") {
        switchView("library");
        void openLibraryItem(result.id);
      } else {
        switchView("notebooks");
        void openNotebook(result.id);
      }
    });
    container.append(button);
  }
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return "Unknown size";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

async function loadLibraryItems() {
  const grid = $("#library-grid");
  grid.replaceChildren();
  try {
    const result = await window.copilot.listLibraryItems("all");
    state.libraryItems = result.items || [];
    state.libraryLoaded = true;
    state.libraryFolderName = result.folderName;
    $("#library-folder-name").textContent = result.folderName || "No folder selected";
    renderLibraryTypeCards();
    renderLibraryItems();
    if (state.view === "search") renderSearchResults();
  } catch (error) {
    state.libraryLoaded = false;
    showToast(`Could not load Library: ${error.message}`, true);
  }
}

function renderLibraryTypeCards() {
  const container = $("#library-type-cards");
  container.replaceChildren();
  const categories = [
    ["images", "Images", "▧"],
    ["documents", "Documents", "▤"],
    ["videos", "Videos", "▷"],
    ["audio", "Audio", "♫"],
    ["other", "Other files", "⌑"],
  ];
  for (const [category, label, icon] of categories) {
    const count = state.libraryItems.filter((item) => item.category === category).length;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "library-type-card";
    const iconElement = document.createElement("span");
    iconElement.className = "library-type-icon";
    iconElement.textContent = icon;
    const title = document.createElement("strong");
    title.textContent = label;
    const total = document.createElement("small");
    total.textContent = `${count} items`;
    button.append(iconElement, title, total);
    button.addEventListener("click", () => {
      state.libraryFilter = category;
      setFilterButtons(".library-filter", $(`.library-filter[data-library-filter="${category}"]`));
      renderLibraryItems();
    });
    container.append(button);
  }
}

function renderLibraryItems() {
  const container = $("#library-grid");
  container.replaceChildren();
  if (!state.libraryFolderName) {
    const empty = document.createElement("p");
    empty.className = "workspace-empty";
    empty.textContent = "Choose a folder to browse images, documents, videos, and other files.";
    container.append(empty);
    return;
  }
  const items = state.libraryFilter === "recent"
    ? state.libraryItems.slice(0, 50)
    : state.libraryFilter === "all"
      ? state.libraryItems
      : state.libraryItems.filter((item) => item.category === state.libraryFilter);
  if (!items.length) {
    const empty = document.createElement("p");
    empty.className = "workspace-empty";
    empty.textContent = `No ${state.libraryFilter === "all" ? "" : `${state.libraryFilter} `}files found in this folder.`;
    container.append(empty);
    return;
  }
  for (const item of items) {
    const card = document.createElement("article");
    card.className = "library-file-card";
    const preview = document.createElement("button");
    preview.type = "button";
    preview.className = "library-file-preview";
    preview.setAttribute("aria-label", `Open ${item.name}`);
    const icon = document.createElement("span");
    icon.textContent = item.category === "images" ? "▧" : item.category === "videos" ? "▷" : item.category === "audio" ? "♫" : item.category === "documents" ? "▤" : "⌑";
    preview.append(icon);
    if (item.category === "images") {
      void window.copilot.readLibraryImage(item.id).then((source) => {
        const image = document.createElement("img");
        image.src = source;
        image.alt = item.name;
        preview.replaceChildren(image);
      }).catch(() => {});
    }
    preview.addEventListener("click", () => void openLibraryItem(item.id));
    const info = document.createElement("div");
    info.className = "library-file-info";
    const name = document.createElement("strong");
    name.textContent = item.name;
    name.title = item.name;
    const meta = document.createElement("span");
    meta.textContent = `${item.extension ? `.${item.extension}` : item.category} · ${formatBytes(item.size)}`;
    info.append(name, meta);
    card.append(preview, info);
    container.append(card);
  }
}

async function openLibraryItem(id) {
  try {
    await window.copilot.openLibraryItem(id);
  } catch (error) {
    showToast(`Could not open file: ${error.message}`, true);
  }
}

async function chooseLibraryFolder() {
  try {
    const result = await window.copilot.chooseLibraryFolder();
    if (!result.canceled) await loadLibraryItems();
  } catch (error) {
    showToast(`Could not add folder: ${error.message}`, true);
  }
}

async function loadShoppingStores() {
  try {
    state.shoppingStores = await window.copilot.getShoppingStores();
    const container = $("#shopping-stores");
    container.replaceChildren();
    const groups = [...new Set(state.shoppingStores.map((store) => store.group))];
    for (const group of groups) {
      const section = document.createElement("section");
      section.className = "shopping-store-group";
      const heading = document.createElement("h2");
      heading.textContent = group;
      const grid = document.createElement("div");
      grid.className = "shopping-store-grid";
      for (const store of state.shoppingStores.filter((item) => item.group === group)) {
        const card = document.createElement("button");
        card.type = "button";
        card.className = "shopping-store-card";
        const mark = document.createElement("span");
        mark.className = "store-mark";
        mark.textContent = store.mark;
        const name = document.createElement("strong");
        name.textContent = store.name;
        const description = document.createElement("small");
        description.textContent = store.description;
        card.append(mark, name, description);
        card.addEventListener("click", () => void openShoppingStore(store, $("#shopping-query").value.trim()));
        grid.append(card);
      }
      section.append(heading, grid);
      container.append(section);
    }
  } catch (error) {
    showToast(`Could not load stores: ${error.message}`, true);
  }
}

async function openShoppingStore(store, query) {
  try {
    const url = query
      ? await window.copilot.getShoppingSearchUrl(store.id, query)
      : store.homepage;
    await window.copilot.openExternal(url);
  } catch (error) {
    showToast(`Could not open ${store.name}: ${error.message}`, true);
  }
}

async function searchShoppingStores(query) {
  const section = $("#shopping-results-section");
  const results = $("#shopping-results");
  const normalized = query.trim().slice(0, 200);
  if (!normalized) {
    showToast("Enter a product or category to search.", true);
    return;
  }
  try {
    if (!state.shoppingStores.length) await loadShoppingStores();
    $("#shopping-results-title").textContent = `Search for “${normalized}”`;
    results.replaceChildren();
    for (const store of state.shoppingStores) {
      const url = await window.copilot.getShoppingSearchUrl(store.id, normalized);
      const card = document.createElement("button");
      card.type = "button";
      card.className = "shopping-result-card";
      const name = document.createElement("strong");
      name.textContent = store.name;
      const group = document.createElement("span");
      group.textContent = store.group;
      const action = document.createElement("small");
      action.textContent = "Open store results ↗";
      card.append(name, group, action);
      card.addEventListener("click", () => void window.copilot.openExternal(url).catch((error) => showToast(error.message, true)));
      results.append(card);
    }
    section.hidden = false;
  } catch (error) {
    showToast(`Could not search stores: ${error.message}`, true);
  }
}

async function loadNotebooks() {
  try {
    state.notebooks = await window.copilot.listNotebooks();
    renderNotebooks();
    if (state.view === "search") renderSearchResults();
  } catch (error) {
    showToast(`Could not load Notebooks: ${error.message}`, true);
  }
}

function renderNotebooks() {
  const grid = $("#notebook-grid");
  grid.replaceChildren();
  if ($("#notebook-editor").hidden) {
    const query = $("#notebook-search").value.trim().toLowerCase();
    const notebooks = state.notebooks.filter((notebook) =>
      `${notebook.title} ${notebook.content || ""}`.toLowerCase().includes(query));
    if (!notebooks.length) {
      const empty = document.createElement("p");
      empty.className = "workspace-empty";
      empty.textContent = query ? "No notebooks match your search." : "Create a notebook to keep your notes close by.";
      grid.append(empty);
      return;
    }
    for (const notebook of notebooks) {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "notebook-card";
      const title = document.createElement("strong");
      title.textContent = notebook.title;
      const snippet = document.createElement("span");
      snippet.textContent = String(notebook.content || "").trim().slice(0, 180) || "No notes yet";
      const date = document.createElement("small");
      date.textContent = `Updated ${new Date(notebook.updatedAt).toLocaleDateString()}`;
      card.append(title, snippet, date);
      card.addEventListener("click", () => void openNotebook(notebook.id));
      grid.append(card);
    }
  }
}

async function openNotebook(id) {
  if (!state.notebooks.length) await loadNotebooks();
  const notebook = state.notebooks.find((item) => item.id === id);
  if (!notebook) {
    showToast("That notebook could not be found.", true);
    return;
  }
  state.editingNotebookId = notebook.id;
  $("#notebook-title").value = notebook.title;
  $("#notebook-content").value = notebook.content || "";
  $("#notebook-editor").hidden = false;
  $("#notebook-grid").hidden = true;
  $("#notebook-delete").hidden = false;
  $("#notebook-title").focus();
}

function startNewNotebook() {
  state.editingNotebookId = null;
  $("#notebook-title").value = "";
  $("#notebook-content").value = "";
  $("#notebook-editor").hidden = false;
  $("#notebook-grid").hidden = true;
  $("#notebook-delete").hidden = true;
  $("#notebook-title").focus();
}

function closeNotebookEditor() {
  state.editingNotebookId = null;
  $("#notebook-editor").hidden = true;
  $("#notebook-grid").hidden = false;
  renderNotebooks();
}

async function saveNotebook() {
  const title = $("#notebook-title").value.trim();
  if (!title) {
    showToast("Give this notebook a title before saving.", true);
    $("#notebook-title").focus();
    return;
  }
  try {
    const saved = await window.copilot.saveNotebook({
      id: state.editingNotebookId,
      title,
      content: $("#notebook-content").value,
    });
    await loadNotebooks();
    await openNotebook(saved.id);
    showToast("Notebook saved.");
  } catch (error) {
    showToast(`Could not save notebook: ${error.message}`, true);
  }
}

async function deleteNotebook() {
  if (!state.editingNotebookId) return;
  try {
    state.notebooks = await window.copilot.deleteNotebook(state.editingNotebookId);
    closeNotebookEditor();
    showToast("Notebook deleted.");
  } catch (error) {
    showToast(`Could not delete notebook: ${error.message}`, true);
  }
}

async function runPowerShellCommand() {
  const command = $("#terminal-command").value.trim();
  if (!command) {
    showToast("Enter a PowerShell command first.", true);
    return;
  }
  const button = $("#terminal-run");
  const output = $("#terminal-output");
  button.disabled = true;
  button.textContent = "Running…";
  output.textContent = `> ${command}\n\nRunning...`;
  try {
    const result = await window.copilot.runPowerShell(command);
    output.textContent = `> ${command}\n\n${result.output || "(no output)"}${result.exitCode === 0 ? "" : `\n\nProcess exited with code ${result.exitCode}.`}`;
    output.scrollTop = output.scrollHeight;
  } catch (error) {
    output.textContent = `> ${command}\n\n${error.message}`;
    showToast(`PowerShell command failed: ${error.message}`, true);
  } finally {
    button.disabled = false;
    button.textContent = "Run command";
  }
}

function renderMessages() {
  const conversation = currentConversation();
  elements.messages.replaceChildren();
  elements.welcome.classList.toggle("hidden", Boolean(conversation?.messages.length));
  elements.title.textContent = conversation?.title || "New chat";
  if (!conversation) return;

  for (const message of conversation.messages) {
    elements.messages.append(createMessageElement(message));
  }
  scrollToBottom();
}

function createMessageElement(message) {
  const wrapper = document.createElement("article");
  wrapper.className = `message ${message.role}${message.error ? " error" : ""}`;
  const avatar = document.createElement("div");
  avatar.className = "message-avatar";
  avatar.textContent = message.role === "user" ? "YOU" : "FG";
  const body = document.createElement("div");
  body.className = "message-body";
  const meta = document.createElement("div");
  meta.className = "message-meta";
  const name = document.createElement("span");
  name.textContent = message.role === "user" ? "You" : "Choppa AI";
  const time = document.createElement("time");
  time.textContent = new Date(message.createdAt || Date.now()).toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });
  meta.append(name, time);
  const content = document.createElement("div");
  content.className = "message-content";
  if (message.role === "assistant" && !message.error) {
    content.innerHTML = renderMarkdown(message.content);
    if (message.image?.filePath) {
      const image = document.createElement("img");
      image.className = "generated-image";
      image.alt = message.image.prompt || "Generated image";
      image.addEventListener("error", () => {
        image.remove();
        showToast("The generated image could not be loaded.", true);
      });
      content.append(image);
      void window.copilot.readGeneratedImage(message.image.filePath).then((dataUrl) => {
        image.src = dataUrl;
      }).catch((error) => showToast(error.message, true));
    }
    if (message.audio?.filePath) {
      const audio = document.createElement("audio");
      audio.className = "generated-audio";
      audio.controls = true;
      content.append(audio);
      void window.copilot.readGeneratedAudio(message.audio.filePath).then((dataUrl) => {
        audio.src = dataUrl;
      }).catch((error) => showToast(error.message, true));
    }
  } else {
    content.textContent = message.content;
  }
  body.append(meta, content);
  wrapper.append(avatar, body);
  return wrapper;
}

function addTypingIndicator() {
  const wrapper = document.createElement("article");
  wrapper.className = "message assistant";
  wrapper.id = "typing-indicator";
  const avatar = document.createElement("div");
  avatar.className = "message-avatar";
  avatar.textContent = "FG";
  const body = document.createElement("div");
  body.className = "message-body";
  const meta = document.createElement("div");
  meta.className = "message-meta";
  meta.textContent = "Choppa AI is thinking";
  const dots = document.createElement("span");
  dots.className = "typing-dots";
  dots.innerHTML = "<i></i><i></i><i></i>";
  body.append(meta, dots);
  wrapper.append(avatar, body);
  elements.messages.append(wrapper);
  scrollToBottom();
}

function scrollToBottom() {
  requestAnimationFrame(() => {
    elements.scroll.scrollTop = elements.scroll.scrollHeight;
  });
}

function updateProviderDisplay() {
  const { provider, model, apiKeySet } = state.settings;
  const name = PROVIDER_NAMES[provider] || "AI";
  elements.modelPill.innerHTML = `<span>●</span> ${escapeHtml(name)} · ${escapeHtml(model)}`;
  $("#provider-status-title").textContent = provider === "ollama" ? "Local AI" : `${name} AI`;
  $("#provider-status-detail").textContent =
    provider === "ollama" ? `Ollama · ${model}` : `${name} · ${apiKeySet ? "key saved" : "setup needed"}`;
  $("#provider-indicator").classList.toggle("ready", provider !== "ollama" && apiKeySet);
}

function updateSettingsFields() {
  const provider = elements.provider.value;
  const local = provider === "ollama";
  elements.ollamaFields.hidden = !local;
  elements.apiKeyField.hidden = local;
  const keyHelp = $("#api-key-help-text");
  const keyLink = $("#open-provider-help");
  const help = {
    openai: ["Create or manage an OpenAI API key.", "https://platform.openai.com/api-keys"],
    gemini: ["Create or manage a Google Gemini API key.", "https://aistudio.google.com/app/apikey"],
    anthropic: ["Create or manage an Anthropic Claude API key.", "https://console.anthropic.com/settings/keys"],
  };
  if (provider === "ollama") {
    keyHelp.textContent = "Ollama runs locally and does not require an API key.";
    keyLink.hidden = false;
    keyLink.textContent = "Get Ollama";
    keyLink.dataset.url = "https://ollama.com/download";
  } else if (help[provider]) {
    keyHelp.textContent = help[provider][0];
    keyLink.hidden = false;
    keyLink.textContent = "Get API key";
    keyLink.dataset.url = help[provider][1];
  } else {
    keyHelp.textContent = "Choose a provider to view setup help.";
    keyLink.hidden = true;
  }
  $("#model-help").textContent = local
    ? "Install a model with Ollama, then enter its tag here."
    : `Enter a model identifier supported by ${PROVIDER_NAMES[provider]}.`;
  $("#test-provider").textContent = local ? "Test Ollama" : "Test API (uses a request)";
}

async function refreshProviderEcosystem() {
  const list = $("#provider-list");
  const summary = $("#provider-health-summary");
  if (!list || !summary) return;
  list.replaceChildren();
  summary.textContent = "Checking provider health…";
  try {
    const [providers, health] = await Promise.all([
      window.copilot.listProviders(),
      window.copilot.providerHealth(),
    ]);
    const cards = providers.filter((provider) =>
      ["ollama", "openai", "gemini", "anthropic", "comfyui", "automatic1111", "xtts_v2", "faster_whisper", "musicgen", "stable_audio", "wan2", "google_veo"].includes(provider.id),
    ).slice(0, 16);
    let onlineCount = 0;
    for (const provider of cards) {
      const status =
        provider.id === "ollama" ? health.ollama?.available :
        provider.id === "openai" ? health.openai?.available :
        provider.id === "gemini" ? health.gemini?.available :
        provider.id === "anthropic" ? health.anthropic?.available :
        provider.id === "comfyui" ? health.comfyui?.available :
        false;
      if (status) onlineCount += 1;
      const card = document.createElement("article");
      card.className = "provider-card";
      const header = document.createElement("div");
      header.className = "provider-card-header";
      const name = document.createElement("strong");
      name.textContent = provider.name;
      const statusLabel = document.createElement("span");
      statusLabel.className = `provider-status-label${status ? " online" : ""}`;
      statusLabel.textContent = status ? "ONLINE" : provider.enabled ? "SETUP" : "REGISTERED";
      header.append(name, statusLabel);
      const details = document.createElement("p");
      const models = provider.models?.slice(0, 3).join(", ") || "Provider-managed";
      details.textContent = `${provider.capabilities?.slice(0, 3).join(", ") || "General"} · ${models}`;
      card.append(header, details);
      list.append(card);
    }
    summary.textContent = `${onlineCount} provider${onlineCount === 1 ? "" : "s"} currently available · ${cards.length} provider cards monitored`;
  } catch (error) {
    summary.textContent = `Provider status unavailable: ${error.message}`;
  }
}

function populateSettingsForm() {
  document.querySelectorAll("[data-settings-tab]").forEach((tab) => {
    const active = tab.dataset.settingsTab === "general";
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-selected", String(active));
  });
  document.querySelectorAll("[data-settings-panel]").forEach((panel) => {
    panel.hidden = panel.dataset.settingsPanel !== "general";
  });
  elements.provider.value = state.settings.provider;
  elements.model.value = state.settings.model;
  elements.ollamaUrl.value = state.settings.ollamaUrl;
  elements.systemPrompt.value = state.settings.systemPrompt;
  elements.updateFeedUrl.value = state.settings.updateFeedUrl || "";
  elements.appearanceMode.value = state.settings.theme || "default";
  populateColorSkinOptions(elements.appearanceMode.value, state.settings.colorSkin || "default");
  elements.mascotSkin.value = state.settings.mascotSkin || "animated";
  elements.autoCheck.checked = state.settings.autoCheck === true;
  elements.startupCheck.checked = state.settings.checkOnStartup !== false;
  elements.updateInterval.value = String(state.settings.checkIntervalDays || 7);
  elements.apiKey.value = "";
  elements.keyState.textContent = state.settings.apiKeySet
    ? "A key is saved securely on this device."
    : "No key saved.";
  state.clearKey = false;
  elements.settingsFeedback.textContent = "";
  elements.settingsFeedback.classList.remove("error");
  updateSettingsFields();
  elements.settings.showModal();
  void refreshProviderEcosystem();
}

function settingsPayload() {
  return {
    provider: elements.provider.value,
    model: elements.model.value,
    ollamaUrl: elements.ollamaUrl.value,
    systemPrompt: elements.systemPrompt.value,
    apiKey: elements.apiKey.value,
    clearApiKey: state.clearKey,
    updateFeedUrl: elements.updateFeedUrl.value.trim(),
    theme: elements.appearanceMode.value,
    colorSkin: elements.colorSkin.value,
    mascotSkin: elements.mascotSkin.value,
    autoCheck: elements.autoCheck.checked,
    checkOnStartup: elements.startupCheck.checked,
    checkIntervalDays: Number(elements.updateInterval.value),
  };
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return "Unknown size";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function appendUpdateList(container, title, values) {
  if (!values?.length) return;
  const section = document.createElement("section");
  section.className = "update-section";
  const heading = document.createElement("h3");
  heading.textContent = title;
  const list = document.createElement("ul");
  for (const value of values) {
    const item = document.createElement("li");
    item.textContent = value;
    list.append(item);
  }
  section.append(heading, list);
  container.append(section);
}

function showUpdate(update) {
  pendingUpdate = update.available ? update : null;
  elements.updateTitle.textContent = update.available ? "Update Available" : "You're up to date";
  elements.updateSummary.textContent = update.available
    ? `Fixxit-Geekz ${update.latestVersion} is ready to install.`
    : `Current version ${update.currentVersion} is the latest available.`;
  elements.updateDetails.replaceChildren();
  const metadata = document.createElement("div");
  metadata.className = "update-metadata";
  for (const [label, value] of [
    ["Current version", update.currentVersion],
    ["Latest version", update.latestVersion],
    ["Release date", update.releaseDate || "Not specified"],
    ["Download size", formatBytes(update.packageSize)],
  ]) {
    const item = document.createElement("div");
    item.className = "update-metadata-item";
    const name = document.createElement("span");
    name.textContent = label;
    const content = document.createElement("strong");
    content.textContent = value;
    item.append(name, content);
    metadata.append(item);
  }
  elements.updateDetails.append(metadata);
  if (update.releaseNotes?.summary) {
    const summary = document.createElement("p");
    summary.className = "release-summary";
    summary.textContent = update.releaseNotes.summary;
    elements.updateDetails.append(summary);
  }
  appendUpdateList(elements.updateDetails, "New features", update.releaseNotes?.added);
  appendUpdateList(elements.updateDetails, "Removed features", update.releaseNotes?.removed);
  appendUpdateList(elements.updateDetails, "Bug fixes", update.releaseNotes?.bugFixes);
  appendUpdateList(elements.updateDetails, "Security fixes", update.releaseNotes?.securityFixes);
  elements.installUpdate.disabled = !update.available;
  if (!elements.updateDialog.open) elements.updateDialog.showModal();
}

async function checkUpdates(showCurrent = true) {
  const buttons = [$("#check-updates"), $("#settings-check-updates"), $("#check-updates-again")];
  for (const button of buttons) if (button) button.disabled = true;
  try {
    const update = await window.copilot.checkForUpdates();
    showUpdate(update);
    if (update.available) showToast(`Fixxit-Geekz ${update.latestVersion} is available.`);
    else if (!showCurrent) showToast("You're up to date.");
  } catch (error) {
    showToast(error.message, true);
    if (error.message.includes("Set an HTTPS update feed URL") && !elements.settings.open) populateSettingsForm();
  } finally {
    for (const button of buttons) if (button) button.disabled = false;
  }
}

async function showUpdateHistory() {
  elements.historyDetails.replaceChildren();
  try {
    const history = await window.copilot.getUpdateHistory();
    if (!history.length) {
      const empty = document.createElement("p");
      empty.className = "history-empty-state";
      empty.textContent = "No updates have been installed on this device yet.";
      elements.historyDetails.append(empty);
    }
    for (const record of history) {
      const card = document.createElement("article");
      card.className = "history-record";
      const heading = document.createElement("h3");
      heading.textContent = `${record.toVersion || "Unknown"} · ${new Date(record.installedAt).toLocaleDateString()}`;
      const detail = document.createElement("p");
      detail.textContent = record.summary || `Updated from ${record.fromVersion || "unknown version"}.`;
      card.append(heading, detail);
      appendUpdateList(card, "Added", record.added);
      appendUpdateList(card, "Removed", record.removed);
      appendUpdateList(card, "Bug fixes", record.bugFixes);
      appendUpdateList(card, "Security fixes", record.securityFixes);
      elements.historyDetails.append(card);
    }
    elements.historyDialog.showModal();
  } catch (error) {
    showToast(error.message, true);
  }
}

async function installUpdate() {
  if (!pendingUpdate) return;
  if (!window.confirm(`Install Fixxit-Geekz ${pendingUpdate.latestVersion}? The app will close while the update is applied.`)) return;
  elements.installUpdate.disabled = true;
  try {
    await window.copilot.installAvailableUpdate();
  } catch (error) {
    showToast(error.message, true);
    elements.installUpdate.disabled = false;
  }
}

function newConversation() {
  state.currentId = null;
  elements.messages.replaceChildren();
  elements.welcome.classList.remove("hidden");
  renderConversations();
  switchView("chat");
  elements.input.focus();
}

async function persistConversation(conversation) {
  const saved = await window.copilot.saveConversation(conversation);
  const index = state.conversations.findIndex((item) => item.id === saved.id);
  if (index >= 0) state.conversations.splice(index, 1);
  state.conversations.unshift(saved);
  renderConversations();
}

async function deleteConversation(id) {
  try {
    state.conversations = await window.copilot.deleteConversation(id);
    if (state.currentId === id) newConversation();
    else renderConversations();
  } catch (error) {
    showToast(error.message, true);
  }
}

function extractImagePrompt(text) {
  const value = String(text || "").trim();
  if (!/\b(generate|create|draw|make|render)\b/i.test(value)) return null;
  if (!/\b(image|picture|photo|illustration|art|artwork)\b/i.test(value)) return null;
  const stripped = value
    .replace(/^\s*(please\s+)?(generate|create|draw|make|render)\s+(me\s+)?(an?\s+)?(image|picture|photo|illustration|art|artwork)\s*(of\s*)?/i, "")
    .replace(/^\s*(please\s+)?(generate|create|draw|make|render)\s+(me\s+)?/i, "");
  return stripped.trim().slice(0, 4000) || null;
}

function makeTitle(text) {
  const oneLine = text.replace(/\s+/g, " ").trim();
  return oneLine.length > 42 ? `${oneLine.slice(0, 39)}…` : oneLine || "New chat";
}

function addMessage(conversation, role, content, error = false, image = null, audio = null) {
  const message = { role, content, error, createdAt: new Date().toISOString() };
  if (image) message.image = image;
  if (audio) message.audio = audio;
  conversation.messages.push(message);
  elements.welcome.classList.add("hidden");
  elements.messages.append(createMessageElement(message));
  scrollToBottom();
  return message;
}

async function sendMessage(text) {
  const content = text.trim();
  if (!content || state.pending) return;
  state.pending = true;
  elements.send.disabled = true;
  elements.input.disabled = true;
  let conversation = currentConversation();
  if (!conversation) {
    conversation = {
      id: makeId(),
      title: makeTitle(content),
      updatedAt: new Date().toISOString(),
      messages: [],
    };
    state.conversations.unshift(conversation);
    state.currentId = conversation.id;
  } else if (conversation.messages.length === 0) {
    conversation.title = makeTitle(content);
  }

  const previousMessage = conversation.messages.at(-1);
  if (previousMessage?.role === "user" && previousMessage.content === content) {
    state.pending = false;
    elements.send.disabled = false;
    elements.input.disabled = false;
    elements.input.value = "";
    resizeInput();
    return;
  }

  elements.input.value = "";
  resizeInput();
  addMessage(conversation, "user", content);
  conversation.updatedAt = new Date().toISOString();
  elements.title.textContent = conversation.title;
  try {
    await persistConversation(conversation);
    addTypingIndicator();
    const imagePrompt = extractImagePrompt(content);
    const isVoiceRequest = /\b(read (this|it) aloud|voice assistant|text to speech|speak to me|talk to me)\b/i.test(content);
    let answer;
    let image = null;
    let audio = null;
    if (isVoiceRequest && "speechSynthesis" in window) {
      const spoken = content.replace(/^\s*(read (this|it) aloud|voice assistant|text to speech|speak to me|talk to me)[,: -]* /i, "").trim();
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(spoken || content);
      window.speechSynthesis.speak(utterance);
      answer = "Voice assistant is speaking the requested text.";
    } else if (imagePrompt) {
      image = await window.copilot.generateImage(imagePrompt);
      answer = `Generated an image from: ${imagePrompt}`;
    } else {
      const routedAnswer = await window.copilot.complete(
        conversation.messages
          .filter((message) => !message.error)
          .slice(-200)
          .map(({ role, content: messageContent }) => ({ role, content: messageContent })),
        state.responseFormat,
      );
      if (routedAnswer?.kind === "image") {
        image = routedAnswer;
        answer = `Generated an image from: ${routedAnswer.prompt}`;
      } else if (routedAnswer?.kind === "audio") {
        audio = routedAnswer;
        answer = `Generated audio from: ${routedAnswer.prompt}`;
      } else {
        answer = routedAnswer;
      }
    }
    $("#typing-indicator")?.remove();
    addMessage(conversation, "assistant", answer, false, image, audio);
    conversation.updatedAt = new Date().toISOString();
    await persistConversation(conversation);
  } catch (error) {
    $("#typing-indicator")?.remove();
    let message = error?.message || "The request could not be completed.";
    if (/Image generation requires/i.test(message)) {
      message = "Image generation is available, but no image provider key is configured. Open Settings, choose OpenAI or Google Gemini, enter an API key, save the settings, and send the image request again.";
    }
    addMessage(conversation, "assistant", message, true);
    conversation.updatedAt = new Date().toISOString();
    try {
      await persistConversation(conversation);
    } catch (saveError) {
      showToast(`Could not save chat: ${saveError.message}`, true);
    }
    showToast(message, true);
  } finally {
    state.pending = false;
    elements.send.disabled = false;
    elements.input.disabled = false;
    elements.input.focus();
    renderConversations();
  }
}

function resizeInput() {
  elements.input.style.height = "auto";
  elements.input.style.height = `${Math.min(elements.input.scrollHeight, 160)}px`;
}

async function saveSettings(event) {
  event.preventDefault();
  const button = $("#save-settings");
  button.disabled = true;
  elements.settingsFeedback.classList.remove("error");
  elements.settingsFeedback.textContent = "Saving…";
  try {
    state.settings = await window.copilot.saveSettings(settingsPayload());
    applyAppearance(state.settings);
    updateProviderDisplay();
    elements.settings.close();
    showToast("Settings saved.");
  } catch (error) {
    elements.settingsFeedback.textContent = error.message;
    elements.settingsFeedback.classList.add("error");
  } finally {
    button.disabled = false;
  }
}

async function testProvider() {
  const button = $("#test-provider");
  const feedback = elements.settingsFeedback;
  button.disabled = true;
  feedback.classList.remove("error");
  feedback.textContent = "Checking provider…";
  try {
    await window.copilot.saveSettings(settingsPayload());
    state.settings = await window.copilot.getSettings();
    applyAppearance(state.settings);
    feedback.textContent = `Connected. ${await window.copilot.testProvider()}`;
    updateProviderDisplay();
  } catch (error) {
    feedback.textContent = error.message;
    feedback.classList.add("error");
  } finally {
    button.disabled = false;
  }
}

function bindEvents() {
  window.copilot.onAppearanceChanged((appearance) => {
    state.settings = { ...state.settings, ...appearance };
    applyAppearance(state.settings);
  });
  elements.appearanceMode.addEventListener("change", () => {
    populateColorSkinOptions(elements.appearanceMode.value);
  });
  $("#open-provider-help").addEventListener("click", () => {
    const url = $("#open-provider-help").dataset.url;
    if (url) void window.copilot.openExternal(url).catch((error) => showToast(error.message, true));
  });
  document.addEventListener("click", async (event) => {
    const button = event.target.closest(".copy-code");
    if (!button) return;
    const code = button.closest(".code-block")?.querySelector("code")?.textContent || "";
    try {
      await navigator.clipboard.writeText(code);
      showToast("Code copied.");
    } catch {
      showToast("Could not copy code.", true);
    }
  });
  document.querySelectorAll(".format-button").forEach((button) => {
    button.addEventListener("click", () => {
      state.responseFormat = button.dataset.format || "plain";
      document.querySelectorAll(".format-button").forEach((candidate) => {
        const active = candidate === button;
        candidate.classList.toggle("active", active);
        candidate.setAttribute("aria-pressed", String(active));
      });
      showToast(`Response format: ${button.textContent.trim()}`);
    });
  });
  $("#chat-tab").addEventListener("click", () => {
    $("#chat-tab").classList.add("active");
    $("#chat-tab").setAttribute("aria-selected", "true");
    $("#cowork-tab").classList.remove("active");
    $("#cowork-tab").setAttribute("aria-selected", "false");
    switchView("chat");
  });
  $("#cowork-tab").addEventListener("click", () => {
    $("#cowork-tab").classList.add("active");
    $("#cowork-tab").setAttribute("aria-selected", "true");
    $("#chat-tab").classList.remove("active");
    $("#chat-tab").setAttribute("aria-selected", "false");
    $("#more-functions").click();
  });
  $("#apps-button").addEventListener("click", () => {
    const menu = $("#apps-menu");
    menu.hidden = !menu.hidden;
    $("#apps-button").setAttribute("aria-expanded", String(!menu.hidden));
    $("#apps-button").classList.toggle("active", !menu.hidden);
    if (!menu.hidden) {
      const bounds = $("#apps-button").getBoundingClientRect();
      menu.style.left = `${bounds.left}px`;
      menu.style.top = `${bounds.bottom + 8}px`;
    }
  });
  document.querySelectorAll("[data-app-view]").forEach((button) => {
    button.addEventListener("click", () => {
      $("#apps-menu").hidden = true;
      $("#apps-button").setAttribute("aria-expanded", "false");
      $("#apps-button").classList.remove("active");
      if (button.dataset.widgetAction === "true") {
        void window.copilot.openWidget().catch((error) => showToast(error.message, true));
        return;
      }
      switchView(button.dataset.appView);
    });
  });
  document.querySelectorAll("[data-app-email]").forEach((button) => {
    button.addEventListener("click", () => {
      $("#apps-menu").hidden = true;
      $("#apps-button").setAttribute("aria-expanded", "false");
      $("#apps-button").classList.remove("active");
      void window.copilot.openExternal(button.dataset.appEmail).catch((error) => showToast(error.message, true));
    });
  });
  document.querySelectorAll("[data-app-update]").forEach((button) => {
    button.addEventListener("click", () => {
      $("#apps-menu").hidden = true;
      $("#apps-button").setAttribute("aria-expanded", "false");
      $("#apps-button").classList.remove("active");
      populateSettingsForm();
      $("#settings-dialog").scrollTo({ top: 0, behavior: "smooth" });
    });
  });
  $("#more-functions").addEventListener("click", () => {
    const menu = $("#more-menu");
    const open = menu.hidden;
    menu.hidden = !open;
    $("#more-functions").setAttribute("aria-expanded", String(open));
    $("#more-arrow").textContent = open ? "⌄" : "›";
    if (open) {
      const bounds = $("#more-functions").getBoundingClientRect();
      const menuHeight = Math.min(menu.scrollHeight, window.innerHeight - 20);
      menu.style.left = `${bounds.right + 10}px`;
      menu.style.top = `${Math.max(10, Math.min(bounds.top, window.innerHeight - menuHeight - 10))}px`;
    }
  });
  $("#more-discover-tab").addEventListener("click", () => {
    $("#more-discover-tab").classList.add("active");
    $("#more-discover-tab").setAttribute("aria-selected", "true");
    $("#more-learn-tab").classList.remove("active");
    $("#more-learn-tab").setAttribute("aria-selected", "false");
    $("#more-discover-panel").hidden = false;
    $("#more-learn-panel").hidden = true;
  });
  $("#more-learn-tab").addEventListener("click", () => {
    $("#more-learn-tab").classList.add("active");
    $("#more-learn-tab").setAttribute("aria-selected", "true");
    $("#more-discover-tab").classList.remove("active");
    $("#more-discover-tab").setAttribute("aria-selected", "false");
    $("#more-learn-panel").hidden = false;
    $("#more-discover-panel").hidden = true;
  });
  $("#more-terminal").addEventListener("click", () => switchView("terminal"));
  document.addEventListener("click", (event) => {
    if (!event.target.closest("#apps-button") && !event.target.closest("#apps-menu") && !$("#apps-menu").hidden) {
      $("#apps-menu").hidden = true;
      $("#apps-button").setAttribute("aria-expanded", "false");
      $("#apps-button").classList.remove("active");
    }
  });
  document.querySelectorAll("#more-menu [data-prompt], [data-prompt]").forEach((button) => {
    button.addEventListener("click", () => {
      const prompt = button.dataset.prompt || "";
      if (!prompt) return;
      elements.input.value = prompt;
      resizeInput();
      elements.input.focus();
      if (button.closest("#more-menu")) {
        $("#more-menu").hidden = true;
        $("#more-functions").setAttribute("aria-expanded", "false");
        $("#more-arrow").textContent = "›";
      }
    });
    document.addEventListener("click", (event) => {
      if (!event.target.closest(".more-menu-container") && !$("#more-menu").hidden) {
        $("#more-menu").hidden = true;
        $("#more-functions").setAttribute("aria-expanded", "false");
        $("#more-arrow").textContent = "›";
      }
    });
    $("#chat-navigation").addEventListener("click", () => switchView("chat"));
    $("#search-navigation").addEventListener("click", () => switchView("search"));
    $("#library-navigation").addEventListener("click", () => switchView("library"));
    $("#notebooks-navigation").addEventListener("click", () => switchView("notebooks"));
    $("#shopping-navigation").addEventListener("click", () => switchView("shopping"));
    $("#chat-history-toggle").addEventListener("click", () => {
      const list = elements.list;
      const expanded = $("#chat-history-toggle").getAttribute("aria-expanded") === "true";
      $("#chat-history-toggle").setAttribute("aria-expanded", String(!expanded));
      $("#chat-history-chevron").textContent = expanded ? "⌄" : "⌃";
      list.hidden = expanded;
    });
    $("#chat-history-search").addEventListener("click", () => {
      const panel = $("#chat-search-panel");
      panel.hidden = !panel.hidden;
      if (!panel.hidden) elements.search.focus();
      else {
        elements.search.value = "";
        renderConversations();
      }
    });
  });
  $("#new-chat").addEventListener("click", newConversation);
  $("#open-settings").addEventListener("click", populateSettingsForm);
  $("#top-settings").addEventListener("click", populateSettingsForm);
  $("#browse-update-source").addEventListener("click", async () => {
    try {
      const source = await window.copilot.chooseUpdateSource();
      if (source) elements.updateFeedUrl.value = source;
    } catch (error) {
      showToast(error.message, true);
    }
  });
  $("#check-updates").addEventListener("click", () => void checkUpdates());
  $("#settings-check-updates").addEventListener("click", () => void checkUpdates());
  $("#check-updates-again").addEventListener("click", () => void checkUpdates());
  $("#show-update-history").addEventListener("click", () => void showUpdateHistory());
  $("#close-update").addEventListener("click", () => elements.updateDialog.close());
  $("#later-update").addEventListener("click", () => elements.updateDialog.close());
  $("#install-update").addEventListener("click", () => void installUpdate());
  $("#close-history").addEventListener("click", () => elements.historyDialog.close());
  $("#close-history-button").addEventListener("click", () => elements.historyDialog.close());
  window.copilot.onUpdateAvailable((update) => showUpdate(update));
  window.copilot.onUpdateCheckError((message) => showToast(`Update check failed: ${message}`, true));
  $("#close-settings").addEventListener("click", () => elements.settings.close());
  $("#cancel-settings").addEventListener("click", () => elements.settings.close());
  elements.provider.addEventListener("change", updateSettingsFields);
  document.querySelectorAll("[data-settings-tab]").forEach((button) => {
    button.addEventListener("click", () => {
      const panelName = button.dataset.settingsTab;
      document.querySelectorAll("[data-settings-tab]").forEach((tab) => {
        const active = tab === button;
        tab.classList.toggle("active", active);
        tab.setAttribute("aria-selected", String(active));
      });
      document.querySelectorAll("[data-settings-panel]").forEach((panel) => {
        panel.hidden = panel.dataset.settingsPanel !== panelName;
      });
    });
  });
  elements.settingsForm.addEventListener("submit", saveSettings);
  $("#test-provider").addEventListener("click", testProvider);
  $("#clear-key").addEventListener("click", () => {
    state.clearKey = true;
    elements.apiKey.value = "";
    elements.keyState.textContent = "The saved key will be removed when you save.";
  });
  elements.composer.addEventListener("submit", (event) => {
    event.preventDefault();
    void sendMessage(elements.input.value);
  });
  elements.input.addEventListener("input", resizeInput);
  elements.input.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void sendMessage(elements.input.value);
    }
  });
  elements.search.addEventListener("input", renderConversations);
  $("#global-search-form").addEventListener("submit", (event) => {
    event.preventDefault();
    renderSearchResults();
  });
  $("#global-search-input").addEventListener("input", renderSearchResults);
  document.querySelectorAll(".search-filter").forEach((button) => {
    button.addEventListener("click", () => {
      state.searchFilter = button.dataset.searchFilter;
      setFilterButtons(".search-filter", button);
      renderSearchResults();
    });
  });
  $("#library-choose-folder").addEventListener("click", () => void chooseLibraryFolder());
  $("#library-refresh").addEventListener("click", () => void loadLibraryItems());
  document.querySelectorAll(".library-filter").forEach((button) => {
    button.addEventListener("click", () => {
      state.libraryFilter = button.dataset.libraryFilter;
      setFilterButtons(".library-filter", button);
      renderLibraryItems();
    });
  });
  $("#shopping-search-form").addEventListener("submit", (event) => {
    event.preventDefault();
    void searchShoppingStores($("#shopping-query").value);
  });
  document.querySelectorAll("[data-shopping-query]").forEach((button) => {
    button.addEventListener("click", () => {
      $("#shopping-query").value = button.dataset.shoppingQuery;
      void searchShoppingStores(button.dataset.shoppingQuery);
    });
  });
  $("#notebook-new").addEventListener("click", startNewNotebook);
  $("#notebook-back").addEventListener("click", closeNotebookEditor);
  $("#notebook-save").addEventListener("click", () => void saveNotebook());
  $("#notebook-delete").addEventListener("click", () => void deleteNotebook());
  $("#notebook-search").addEventListener("input", renderNotebooks);
  $("#terminal-form").addEventListener("submit", (event) => {
    event.preventDefault();
    void runPowerShellCommand();
  });
  $("#terminal-clear").addEventListener("click", () => {
    $("#terminal-output").textContent = "PowerShell output cleared.";
  });
  document.querySelectorAll(".suggestion").forEach((button) => {
    button.addEventListener("click", () => {
      elements.input.value = button.dataset.prompt || "";
      resizeInput();
      elements.input.focus();
    });
  });
  document.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      newConversation();
    } else if ((event.ctrlKey || event.metaKey) && event.key === ",") {
      event.preventDefault();
      populateSettingsForm();
    } else if (event.key === "/" && document.activeElement !== elements.input && document.activeElement !== elements.search && !event.target.matches("input, textarea")) {
      event.preventDefault();
      switchView("search");
    }
  });
}

async function initialize() {
  bindEvents();
  try {
    const [settings, conversations, appearanceOptions] = await Promise.all([
      window.copilot.getSettings(),
      window.copilot.listConversations(),
      window.copilot.getAppearanceOptions(),
    ]);
    state.settings = settings;
    state.conversations = conversations;
    populateAppearanceOptions(appearanceOptions);
    applyAppearance(settings);
    updateProviderDisplay();
    renderConversations();
    const first = state.conversations[0];
    if (first) setCurrentConversation(first);
    if (window.copilot.providerHealth) {
      void window.copilot.providerHealth().then((health) => {
        const available = [
          health.ollama?.available ? `${health.ollama.models?.length || 0} Ollama model(s)` : null,
          health.openai?.available ? "OpenAI ready" : null,
          health.gemini?.available ? "Gemini ready" : null,
          health.anthropic?.available ? "Claude ready" : null,
        ].filter(Boolean);
        if (available.length) $("#provider-status-detail").textContent = available.join(" · ");
      }).catch(() => {});
    }
  } catch (error) {
    showToast(`Startup issue: ${error.message}`, true);
  }
}

void initialize();
