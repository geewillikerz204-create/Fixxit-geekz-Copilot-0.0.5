FIXXIT-GEEKZ FLASHER — COLLABORATOR PLAN
========================================

STATUS
------

The reviewed Fixit-Geekz-Flasher folder contains a README listing planned
modules, but no implementation was found. Flasher is shelved and is not part
of the Copilot 0.0.5 installer or release ZIP as an executable feature.

The current README lists:
- Device Detection
- ADB / Fastboot
- Motorola Firmware
- MediaTek / SP Flash Tool
- Firmware Verification
- Copilot Diagnostics and Repair Plans
- Safety Checks, Logs, Plugins, and Updates

These are goals only, not verified or completed capabilities.

COLLABORATOR WORK
-----------------

1. Define supported device families, models, and repair operations before
   implementing device access.
2. Begin with read-only device detection and diagnostics. Do not write to a
   device during discovery.
3. Use firmware from an approved source, verify its expected model and
   cryptographic hash, and reject mismatches before presenting a flash action.
4. Require the user to review the exact device, firmware, operation, and
   consequences. Require a second explicit confirmation before any write.
5. Document backup, interruption, recovery, and failure handling. Never imply
   that a failed flash is recoverable without a tested recovery path.
6. Keep device tools, firmware, logs, and user data out of Copilot's bundled
   payload unless a separate review authorizes their inclusion.
7. Test with simulated devices and fixtures first; test physical devices only
   with documented authorization and recovery procedures.

RELEASE BOUNDARIES
------------------

- Do not implement or advertise flashing behavior in Copilot 0.0.5.
- Do not include lock-removal, account-bypass, or FRP-bypass utilities.
- Do not download firmware or device models automatically.
- Do not run ADB, Fastboot, or vendor tools without a user-visible operation
  preview and explicit confirmation.
- Do not run elevated or hidden commands.

COMPLETION CHECKLIST
--------------------

[ ] A bounded device/model support list is approved.
[ ] Read-only detection tests pass for supported and unsupported devices.
[ ] Firmware provenance, model matching, and hash checks are tested.
[ ] Write operations have explicit previews, confirmations, cancellation, and
    tested recovery instructions.
[ ] Logs avoid credentials and unrelated device data.
[ ] A separate installer and release review is complete before Copilot launch
    integration is enabled.
