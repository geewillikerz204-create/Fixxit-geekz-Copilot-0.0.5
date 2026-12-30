# Fixxit-Geekz Copilot 0.0.5

Fixxit-Geekz Copilot is the Electron desktop copilot powered by Choppa AI. It includes
chat, local Ollama and remote AI providers, OS-encrypted API-key storage,
device-local conversation history, and one setup package with a bundled manager
for install, update, modify, repair, backup, rollback, and uninstall operations.

Version 0.0.5 carries forward searchable chat, selected-folder Library browsing,
local Notebooks, Canadian shopping links, a user-invoked PowerShell terminal,
and local update sources. The Apps launcher opens the Choppa AI widget, which
uses the configured Copilot provider. Its Skin button opens a palette menu
(right-click or click), and its Broski checkbox switches between animated
Choppa and the Broski AI smiley. The per-user installer records installed
paths, file sizes, and SHA-256 hashes in `install-manifest.json`. The handoff
plan covers extending Choppa AI to collaborators' apps.

Appearance has a **Default** mode that retains Copilot's base look, with
Default, Dark Purple, Light Purple, Violet, Pink, Yellow, Green, Lime, Teal,
Blue, Baby Blue, Red, Orange Yellow, Brown, Light Brown, Burgundy, and White
color skins. **Neon Geekz** draws on Broski AI and PegCity Geekz cyber-repair
management visuals and provides neon variants of those colors plus **Neon
Rainbow**, which slowly fades through the palette. The shared appearance
settings update text, accents, and borders in Copilot and the Choppa AI widget.
Rainbow motion respects the operating system's reduced-motion setting.
Animated Broski and Purple Outline remain separate mascot choices. A
Goldeneye gold skin pack is deferred for later design.

The Designer remains a separate Windows app and is not included in this
installer. Its collaborator README defines its source, packaging, and future
Apps/More launch requirements. Flasher is shelved. A safe filename review did
not find a PegCity database prototype, so this release invents no schema and
includes no live business data.

## Where to look

After extracting the ZIP:

| Need | Location |
|---|---|
| Install the desktop app | `Fixxit-Geekz Copilot Setup 0.0.5.exe` |
| Launch when the Windows temp drive is full | `Launch-Fixxit-Geekz-Installer.cmd` |
| Update and maintenance manager | Bundled in the installed app; records `install-manifest.json` |
| AI-Core configuration | `source/AIData/ai-core.json` |
| Agent definitions | `source/AIData/agents/` |
| Installer and update schemas | `source/schemas/` |
| Electron app, Choppa AI widget, installer, and services | `source/electron/` |
| Shared appearance palettes and mascot skin assets | `source/PCG-Assets/geekz-theme/` |
| Designer collaborator handoff | `source/README-Designer-Collaborator-Plan.md` |
| Choppa AI shared communications and animation handoff | `source/README-Choppa-AI-Shared-Communications-Plan.md` |
| Flasher and PegCity plans and blueprint | `docs/` |
| Release change log | `docs/CHANGELOG-0.0.5.txt` |
| Source/archive migration review | `docs/SOURCE-AND-ARCHIVE-MIGRATION-LOG.txt` |

Runtime locations on Windows:

| Data | Location |
|---|---|
| Electron settings and chat history | `%APPDATA%\Fixxit-Geekz Copilot` |
| Electron cache | `%LOCALAPPDATA%\Fixxit-Geekz Copilot` |
| Electron default installation | `%LOCALAPPDATA%\Programs\Fixxit-Geekz` |
| Legacy WPF AIData | `%LOCALAPPDATA%\ChoppaAI\AIData` |
| Legacy backups | `%LOCALAPPDATA%\ChoppaAI\backups` |
| Installer backups | The selected installation folder under `Backups\` |

## Setup from the downloaded ZIP

1. Extract `Fixxit-Geekz-Copilot-0.0.5.zip` to a folder with enough free disk space.
2. Open the extracted folder.
3. Run `Launch-Fixxit-Geekz-Installer.cmd` to install the chat application.
4. Launch `Fixxit-Geekz Copilot` from the desktop or Start menu. The installer
   manager is bundled with the app and is used for safe updates and maintenance.

The setup temporarily needs approximately 1.2 GB of free space. The launcher
uses a unique temporary directory beside itself, so the extracted ZIP should
be on a drive with enough free space. It waits for the manager to close and
cleans up only its own temporary directory. Running the setup executable
directly uses the Windows `TEMP` and `TMP` locations instead.

The setup is unsigned if no Windows code-signing certificate is configured.
Verify the downloaded archive and setup executable before running them.
SHA-256 hashes are provided in the release documentation.

## First-run provider setup

Open **Settings** in the application, choose a provider, and complete the matching setup:

### Ollama

Requirements:

- Windows
- Ollama running on the local machine

Configure an already-installed local provider in Settings. The app does not
download or bundle AI models.

### OpenAI or Google Gemini

Select the provider in Settings and enter an API key. Keys are stored using
Electron's Windows secure credential storage. Provider use may incur account
charges.

### Updates

Automatic updates require a trusted update source. Configure an HTTPS feed or
choose a local folder/package in Settings. Packages are previewed and verified
before applying.

## AI-Core setup

The installed app ships reviewed, sanitized AI-Core/provider configuration,
agent definitions, and empty data-file placeholders. Per-user settings and
conversations remain in the app's user-data directory. Credentials, personal
profiles, memories, conversations, model downloads, and customer/business
records are not copied into the source package or installer.

- `brain.json`: runtime cognition and context coordination
- `memory.json`: working and persistent memory
- `knowledge.json`: knowledge records
- `learning.json`: learning and language data
- `conversations.json`: conversation storage
- `history.json`: action history
- `tasks.json`: task records
- `projects.json`: project records
- `runtimestate.json`: active runtime state
- `recallindex.json`: recall index
- `userprofile.json`: user preferences

Do not copy personal records into `ai-core.json` or release packages. The core
controls capabilities, agents, providers, modules, and data-file ownership.

Validate the project from the source directory with Node.js 22 or later:

```powershell
npm ci
npm run check
npm test
npm run dist
```

The latest build was verified with Node.js 22.24.0: checks passed for 23
JavaScript and 46 JSON files, all nine tests passed, and `npm audit` reported
zero vulnerabilities. Three transitive build-tool deprecation notices remain;
see the change log for the pinned dependency paths.

## Electron app

Requirements: Windows, Node.js 22 or later, and npm.

```powershell
npm install
npm start
```

Build the Windows payload, setup manager, and release ZIP:

```powershell
npm run dist
```

The custom per-user setup manager is written to `installer-release/0.0.5`;
the release ZIP and SHA-256 files are written to `release/0.0.5`. Configure an
already-available provider in Settings. Remote provider use may incur charges.
Keys are encrypted with Electron's OS-backed
`safeStorage` and are never returned to the renderer or saved in chat history.
Conversation data and settings are stored under Electron's per-user
application-data directory.

## Collaborator handoffs

- `README-Designer-Collaborator-Plan.md` defines Designer as a standalone
  Windows app with a future Apps/More launch entry. This release does not
  package or launch Designer.
- `README-Flasher-Collaborator-Plan.txt` keeps firmware flashing shelved until
  safe device detection, firmware verification, and recovery requirements are
  independently reviewed.
- `PegCity-Database-Review-and-Work-Plan.txt` records the prototype search and
  a separate database handoff. No prototype or live customer/business records
  are included.
- `Fixxit-Geekz-Copilot-0.0.5-Blueprint.png` shows the current app boundary and
  collaborator roadmap.
- `CHANGELOG-0.0.5.txt` and `SOURCE-AND-ARCHIVE-MIGRATION-LOG.txt` record the
  release changes, validation, future work, and reviewed archive boundaries.

Online account and sync work is outside this release.
