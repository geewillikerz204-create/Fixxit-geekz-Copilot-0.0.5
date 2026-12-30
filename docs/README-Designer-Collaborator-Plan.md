# Fixxit-Geekz Designer — Standalone App Collaborator Plan

## Direction

Build and ship Fixxit-Geekz Designer as its own Windows application with its own
version, process, installer, project files, and user-data location. Do not merge
its implementation into the Fixxit-Geekz Copilot app. Copilot should offer a
Designer entry in **Apps** (and, if the More menu remains the shared launcher,
there too) that starts the installed Designer application.

This handoff records the integration contract and next work. It does not claim
that the standalone Designer package or its Copilot launcher is complete.

## Source review

- The standalone Designer source contains a substantial
  PowerShell/WPF controller, but its adjacent `app\ui\MainWindow.xaml` is
  missing from that folder. The controller cannot start from that source copy
  as-is.
- The reviewed Phase 2 master source contains a controller,
  `app\ui\MainWindow.xaml`, `app\copilot\CopilotEngine.ps1`, install and rollback
  scripts, a manifest, and `Test-Phase2.ps1`.
- The Phase 2 test checks PowerShell parsing, JSON parsing, and XAML XML
  well-formedness. It does not establish that the WPF window runs or that its
  workflows work end-to-end.
- Other historical Designer copies are
  historical inputs. Compare them before choosing a canonical source; do not
  overwrite collaborator work or delete copies until unique content has been
  reviewed.

## Collaborator work

1. Select and document one canonical source tree. Reconcile the current
   controller with Phase 1/2 instead of copying whole folders blindly.
2. Restore or deliberately replace every required UI and module dependency.
   Record required versus optional modules, runtime requirements, and a clean
   first-run path.
3. Run the existing Phase 2 parser checks, then add Windows runtime checks for
   startup, canvas editing, selection/properties, undo/redo, save/open, and
   close/reopen persistence. Verify error messages for missing or invalid
   project files.
4. Package a standalone Windows build and installer with a stable app ID,
   version, executable name, install/uninstall behavior, and per-user data
   location. Do not require administrator privileges for ordinary use.
5. Add a small machine-readable install manifest in the install directory with
   the app ID, version, and executable-relative path. Validate that the path
   resolves inside the Designer install directory.
6. Add the Copilot launcher only after a real packaged build exists. The
   launcher should resolve the registered/manifested install path, start the
   executable as a separate process without shell-string interpolation, and
   show an actionable message if Designer is not installed. Do not hard-code
   developer-specific absolute paths.
7. Test launch from the Copilot **Apps** grid and the agreed **More** entry,
   including the not-installed case, a successful start, and a missing or
   malformed manifest. Keep Designer upgrades and uninstall separate from
   Copilot maintenance.
8. Document the release's exact tested workflows, remaining defects, and
   installation instructions before advertising the app as ready.

## Proposed launch contract

- App ID: `fixxit-geekz-designer`.
- Per-user install location: `%LOCALAPPDATA%\Programs\Fixxit-Geekz-Designer`.
- Installer manifest: `app-manifest.json`, containing the app ID, version, and
  a relative executable path.
- Copilot resolves and validates the manifest beneath the expected install
  directory, then starts the executable directly as a separate process.
- If the app or manifest is unavailable, Copilot reports that Designer needs to
  be installed or repaired; it must not report a successful launch.

These are proposed defaults for the collaborator to confirm against the final
installer and existing Windows conventions before implementation.

## Boundaries

- Keep Designer projects in the Designer-owned user-data directory; never
  bundle personal projects or runtime data in Copilot releases.
- Do not add Gmail/Microsoft online account or sync plans, credentials, or
  model downloads.
- Do not run project scripts or generated commands automatically. Any
  execution/build action must show the exact command and require the user's
  explicit confirmation; use the current user's permissions without elevation.
- Preserve the existing Flasher and PegCity work as separate handoffs.

## Completion checklist

- [ ] One canonical Designer source tree and dependency inventory are recorded.
- [ ] Missing source/runtime dependencies are resolved and documented.
- [ ] Automated syntax/configuration tests and Windows workflow checks pass.
- [ ] Standalone package and installer pass install, launch, upgrade, and
  uninstall checks in a clean test profile.
- [ ] Copilot Apps/More launch succeeds only for the validated installed app and
  shows clear errors otherwise.
- [ ] Release notes, hashes, and known limitations are published without user
  data or credentials.
