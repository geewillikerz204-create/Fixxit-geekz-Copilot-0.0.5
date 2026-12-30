FIXXIT-GEEKZ COPILOT 0.0.5
================================

Fixxit-Geekz Copilot is the Electron desktop copilot powered by Choppa AI.
This release includes chat, local Ollama and remote AI providers,
OS-encrypted API-key storage, device-local conversation history,
and one setup package with a bundled manager for install, update, modify,
repair, backup, rollback, and uninstall operations.

Version 0.0.5 carries forward searchable chats, Library browsing, local
Notebooks, Canadian shopping links, a user-invoked PowerShell terminal, and
local update sources. The installer records an install manifest with version,
installed paths, file sizes, and SHA-256 hashes. The Apps launcher opens the
Choppa AI widget using the configured Copilot provider. Its Skin button opens
a palette menu with click or right-click, and its Broski checkbox switches
between animated Choppa and the Broski AI smiley. The handoff plan covers
extending Choppa AI to collaborators' apps.

Appearance has a Default mode that retains Copilot's base look, with Default,
Dark Purple, Light Purple, Violet, Pink, Yellow, Green, Lime, Teal, Blue,
Baby Blue, Red, Orange Yellow, Brown, Light Brown, Burgundy, and White color
skins. Neon Geekz draws on Broski AI and PegCity Geekz cyber-repair management
visuals and provides neon variants of those colors plus Neon Rainbow, which
slowly fades through the palette. Text, accents, and borders are updated in
Copilot and the Choppa AI widget. Rainbow motion respects reduced-motion
settings. Animated Choppa, Broski AI Smiley, and Purple Outline are separate
mascot choices. A Goldeneye gold skin pack is deferred for later design.

The Designer remains a separate Windows app and is not included in this
installer. Its collaborator README defines the source, packaging, and future
Apps/More launch requirements. Flasher is shelved; PegCity's database
prototype was not found in the safe filename review, so no database schema or
live business data is included.


WHERE TO LOOK
-------------

After extracting Fixxit-Geekz-Copilot-0.0.5.zip:

Fixxit-Geekz Copilot Setup 0.0.5.exe
  Start the per-user setup and maintenance manager. It creates
  install-manifest.json after installation.

Launch-Fixxit-Geekz-Installer.cmd
  Starts setup with a unique temporary directory beside the extracted ZIP,
  useful when the Windows TEMP drive is full.

source\electron\
  Electron app, Choppa AI widget, installer, updater, and service source.

source\PCG-Assets\geekz-theme\
  Shared appearance palettes and mascot skin assets.

source\README-Choppa-AI-Shared-Communications-Plan.md\
  Future cross-app AI communications and Copilot animation handoff.

source\schemas\
  AI-Core, provider, installer, install-manifest, and update schemas.

source\AIData\
  Sanitized AI-Core/provider configuration and empty data-file placeholders.

docs\
  Designer, Flasher, PegCity, and app blueprint collaborator handoffs.

CHANGELOG-0.0.5.txt
  Implemented release changes, validation status, and future plans.

SOURCE-AND-ARCHIVE-MIGRATION-LOG.txt
  What was reviewed and carried forward from 0.0.4 and older staging,
  including content intentionally excluded for safety or because it is
  generated legacy output.

Fixxit-Geekz-Copilot-0.0.5-Blueprint.png
  Architecture and collaborator roadmap overview.


WINDOWS RUNTIME LOCATIONS
-------------------------

Electron settings and chat history:
%APPDATA%\Fixxit-Geekz Copilot

Electron cache:
%LOCALAPPDATA%\Fixxit-Geekz Copilot

Default Electron installation:
%LOCALAPPDATA%\Programs\Fixxit-Geekz

Legacy WPF AIData:
%LOCALAPPDATA%\ChoppaAI\AIData

Legacy WPF backups:
%LOCALAPPDATA%\ChoppaAI\backups

Installer backups:
The selected installation folder under Backups\


SETUP FROM THE DOWNLOADED ZIP
-----------------------------

1. Extract Fixxit-Geekz-Copilot-0.0.5.zip to a folder with enough free disk space.
2. Open the extracted folder.
3. Run Launch-Fixxit-Geekz-Installer.cmd to install the chat application.
4. Launch Fixxit-Geekz Copilot from the desktop or Start menu. The manager
   used for safe updates and maintenance is bundled with the application.

Setup temporarily needs approximately 1.2 GB of free space. Extract the ZIP
to a drive with enough room; the launcher keeps its temporary files beside
itself and removes only its own temporary directory after the manager closes.
Running the setup executable directly uses the Windows TEMP and TMP locations.

The setup is unsigned when no Windows code-signing certificate is configured.
Verify the archive and setup executable before running them. The release
archive SHA-256 hash is documented by the distribution file.


FIRST-RUN PROVIDER SETUP
------------------------

Open Settings in the application, choose a provider, and complete setup.

Local provider:
- Configure an already-installed local provider in Settings.
- The app does not download or bundle AI models.

OpenAI or Google Gemini:

Select the provider and enter an API key. Keys are stored using Electron
Windows secure credential storage. Provider use may incur account charges.

Automatic updates:

Automatic updates require a trusted update source. A trusted HTTPS feed or
user-selected local folder/package can be configured in Settings. Packages
are previewed and verified before applying.


AI-CORE SETUP
-------------

The installed app ships sanitized AI-Core and provider configuration under
AIData\. Per-user settings and conversation history are stored separately in
the app's user-data directory. Personal profiles, memories, and conversation
records are not copied into the release.

The AI-Core registry references separate data-file owners. Release copies
contain empty placeholders, not user records. Credentials, personal
profiles/memories/conversations, model downloads, and customer/business records
are excluded from the source package and installer:

AIData\brain.json          Runtime cognition and context coordination
AIData\memory.json         Working and persistent memory
AIData\knowledge.json      Knowledge records
AIData\learning.json       Learning and language data
AIData\conversations.json  Conversation storage
AIData\history.json        Action history
AIData\tasks.json          Task records
AIData\projects.json       Project records
AIData\runtimestate.json   Active runtime state
AIData\recallindex.json    Recall index
AIData\userprofile.json    User preferences

Do not copy personal records into ai-core.json or release packages. The core
controls capabilities, agents, providers, modules, and data-file ownership.


VALIDATE THE PROJECT
--------------------

From the project source directory in PowerShell with Node.js 22 or later:

  npm ci
  npm run check
  npm test
  npm run dist

The release command builds the Windows app payload and custom setup manager,
creates the 0.0.5 ZIP, and writes adjacent SHA-256 files.
The custom setup manager is built under source\installer-release\0.0.5.
Final verification used Node.js 22.24.0: 23 JavaScript files and 46 JSON
files passed checks, all nine tests passed, and npm audit found zero
vulnerabilities. Three transitive build-tool deprecation notices remain;
their dependency paths are documented in CHANGELOG-0.0.5.txt.


SUPPORT AND SAFETY
------------------

- Keep API keys out of JSON files and source control.
- Do not commit personal AIData, chat history, or provider secrets.
- Verify release executable and ZIP hashes before installation.
- The package is unsigned unless a Windows signing certificate is configured.
- The standalone Designer, Flasher, and PegCity database work are separate
  collaborator projects; see the handoff documents in docs\.
- Online account/sync work is outside this release.


  FUTURE PLANS
  ------------

  - Designer remains a separate Windows app; add a launcher after its standalone
    package and workflows are verified.
  - Fixxit-Geekz Database Management needs a safe prototype and an approved
    schema before implementation; develop with synthetic data.
  - Flasher remains shelved until device support, firmware verification,
    explicit confirmations, and recovery procedures are validated.
  - Goldeneye gold appearance is deferred for later design.
  - Cross-app Choppa AI requires authenticated IPC, permissions, and explicit
    data boundaries before implementation.
  - Gmail/Microsoft online account and sync plans are not part of this release.
