# Choppa AI Shared Communications Plan

## 0.0.5 release decision

The widget is branded **Choppa AI** in Copilot 0.0.5 and uses Copilot's
configured provider. Its Skin button opens the appearance palette by click or
right-click; the Broski checkbox switches between animated Choppa and the
Broski AI smiley. This is the first in-app surface, not yet a shared service
for every collaborator app. This plan defines that future extension.

## Proposed architecture

1. Keep the existing Copilot AI-Core, provider registry, capability router, and
   provider selection as the authoritative runtime. Integrate compatible
   non-sensitive controller/brain code only after checking its source and
   license.
2. Define a narrow, versioned request/response contract for app identity,
   conversation messages, capability requests, and errors.
3. Keep provider credentials in OS-protected storage and use Copilot's
   configured provider. Never send provider keys to app renderers or include
   them in a message payload.
4. Choose and threat-model a local IPC transport before implementation.
   Authenticate each client, limit allowed app identities and capabilities,
   validate message size and roles, and do not expose an unauthenticated
   localhost service.
5. Keep each app's conversation history and imported files separate by
   default. Cross-app memory sharing requires explicit user consent, clear
   retention controls, and a deletion path.
6. Add the shared widget to Copilot and collaborator apps only after the
   protocol, permission model, offline behavior, and lifecycle are tested.

## Copilot appearance and animation handoff

- Copilot 0.0.5 includes Default and Neon Geekz appearance modes with separate
  color skins. Neon Rainbow slowly interpolates across the neon palette and
  honors `prefers-reduced-motion`.
- Preserve one shared palette contract across future Choppa AI surfaces; do
  not duplicate hard-coded palettes in each app.
- Future motion should be purposeful and brief: idle, listening, thinking,
  responding, and error states may use simple transitions, with static
  fallbacks when reduced motion is requested.
- Test keyboard focus, readable contrast, low-power rendering, and disabled
  animation states before shipping motion in a collaborator app.

## Data and release boundaries

- Copilot 0.0.5 may ship reviewed AI-Core/provider configuration, agent
  definitions, schemas, and empty data-file placeholders.
- Credentials, personal memories/conversations/profiles, model downloads, and
  customer or business records must remain outside the installer and source
  repository. Load user data only from its existing local, access-controlled
  location, with explicit import/export controls where needed.
- Do not merge unrelated AI JSON files solely by extension. Confirm their
  ownership, schema, purpose, and sensitivity before integrating each source.

## Future Fixxit-Geekz Database Management app

No verified PegCity database app or schema was found in the reviewed
development materials. If the owner supplies a safe prototype and approves a
data model, rebrand that project as **Fixxit-Geekz Database Management** and
consider a Copilot side-menu launcher for its separate app. Until then, do not
invent a schema, connect to operational data, or display a nonfunctional
launcher.
