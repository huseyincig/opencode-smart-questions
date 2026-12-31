# 💡 OpenCode Smart Questions

[![npm version](https://img.shields.io/npm/v/opencode-smart-questions?color=cb3837&logo=npm&logoColor=white)](https://www.npmjs.com/package/opencode-smart-questions)
[![npm downloads](https://img.shields.io/npm/dm/opencode-smart-questions?color=blue&logo=npm&logoColor=white)](https://www.npmjs.com/package/opencode-smart-questions)
[![OpenCode: v2.4.1+](https://img.shields.io/badge/OpenCode-v2.4.1%2B-10b981?logo=terminal&logoColor=white)](https://opencode.ai)
[![Tests: 313/313 Passing](https://img.shields.io/badge/Tests-313%2F313%20Passing-339933?logo=githubactions&logoColor=white)](docs/verification.md)
[![Live Host: 9/9 Passing](https://img.shields.io/badge/Live%20Host-9%2F9%20Passing-339933?logo=checkmarx&logoColor=white)](docs/acceptance-v2.md)
[![Node.js](https://img.shields.io/badge/node-%3E%3D22.0.0-339933?logo=nodedotjs&logoColor=white)](package.json)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178c6?logo=typescript&logoColor=white)](tsconfig.json)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

[Installation](#-installation) · [How Selection Works](#-how-selection-works) · [Architecture & Flowchart](#-architecture--selection-lifecycle) · [Desktop GUI](#️-native-desktop-gui-rune--psychoscript) · [Guardian Coordination (Optional)](#-optional-coordination-with-opencode-guardian) · [Configuration](#-configuration) · [Validation](#-validation--testing)

A deterministic **OpenCode V2** plugin (`@opencode/plugin` `^2.4.1`) that automatically answers agent-recommended form choices after a configurable countdown, unless the user intervenes. It operates standalone, supports single-choice and multiple-choice forms, and is verified on OpenCode `v2.7.0`. It ships a server plugin, a terminal (TUI) adapter, a typed RPC contract and a native Desktop GUI.

> [!WARNING]
> **Behavior change in 2.0.0:** on hosts with `ctx.session.form`, the server plugin answers forms **even when no TUI is attached** (headless, SDK and Desktop servers).

**Language-independent selection:** Question text and options can be written in any language. The plugin recognizes exact configured markers such as `[SQ:recommended]`; it does not translate or alter recommendations. Alternative markers like `(Recommended)` and `(Önerilen)` are also recognized by default.

---

## 📊 Verification & Live Acceptance

**v2.0.0** (31 December 2026) was verified with Node **26.13.1**, `@opencode/plugin` / `@opencode/client` **2.7.0**, `@opentui/core` / `@opentui/solid` **0.9.19**, `solid-js` **1.9.19**, and live OpenCode **v2.7.0**:

![Automated and host acceptance results](docs/assets/verification-overview.svg)

- **Unit & Regression Suite:** **313 / 313** tests passing (`npm test`), including **43 / 43** Rune Desktop GUI mock-host/schema/parity tests and 50+ core engine concurrency/security tests.
- **Live OpenCode v2.7.0 Acceptance:** **9 / 9** scenarios passing (`npm run test:acceptance`), including server-only auto-answer with no TUI attached, live RPC `getState`/`cancel`/`replyNow`, and packed tarball checks of `.`, `./tui`, `./rpc` and `gui/`.
- **Local V2 Sandbox:** smoke test and **7 / 7** comprehensive scenarios pass.
- **Static Checks:** standard, strict and GUI typechecks and Oxlint (`src`, `tests`, `gui`) report **0 warnings / 0 errors**.
- **`NOT_RUN`:** interactive OpenCode Desktop (`opencode-desktop` binary) and interactive TTY rendering were not run on the Linux server host used for verification.

Read the [V2 Acceptance Report](docs/acceptance-v2.md), [Technical Verification](docs/verification.md) and [changelog](CHANGELOG.md) for details and reproduction steps.

---

## ✨ Key Highlights

- **100% Standalone OpenCode V2 Operation:** Built purely on `@opencode/plugin` (`^2.4.1`) and `@opencode/plugin/tui` using `Plugin.define(...)` without any V1 legacy code.
- **One Countdown Owner:** The server plugin runs the engine where the host allows it; TUI and Desktop display state and send commands over typed RPC.
- **Native Desktop GUI:** A Rune / Psychoscript composer pill, details panel and cancel command, localized in English and Turkish.
- **Flexible Recommendation Matching:** Recognizes prefix (`(Recommended)`, `(Önerilen)`), suffix (`[SQ:recommended]`), description text, case-insensitive variations, and Turkish tokens across single-select and multi-select forms.
- **Multi-Field Fallback:** With an explicit fallback policy, recommended fields retain their selections and unresolved fields use the first option. The default policy requests bounded agent remediation via `session.synthetic`.
- **Configurable Fallback & Policies:** Supports `unclassifiedQuestionPolicy: 'fallback-first' | 'remediate-then-fallback' | 'remediate' | 'ignore'`, `fallbackToFirstOption: true`, and `fallbackOnManual: true`.
- **Comprehensive Overlay State Visibility:** Renders dedicated visual states across all handled selectable forms: **AUTO** (cyan border, green checklist, countdown timer), **MANUAL** (yellow border, manual decision required), **UNCLASSIFIED** (cyan border, agent remediation in progress), and **ERROR** (red border).
- **Fingerprint-Scoped Loop Protection:** Unclassified form loop budgets are strictly scoped to identical failure chains and question fingerprints. Chains cleanly reset upon successful AUTO selection, explicit MANUAL classification, form settlement, or new user inbox messages.
- **Transport Failure Resilience:** Failed synthetic prompt remediation preserves retry capability without exhausting duplicate or budget state.
- **User Intervention:** In the TUI, keypress and paste cancel the countdown. On Desktop, use **Cancel** (there is no typing hook). Answering the form or sending a message also stops it.
- **Subagent & Child Scope:** Root sessions are eligible by default. Set `includeSubagents: true` to include host-confirmed child sessions; unknown session topology remains ineligible.
- **Zero Runtime Dependencies:** Pure TypeScript compiled to `dist/` with no third-party runtime dependencies.
- **Decoupled Guardian & Plugin Mesh Coordination:** Optional, zero-dependency handoff (`[OPENCODE_HANDOFF:v1]`) and session-lease (`user_interaction`) coordination when paired with [OpenCode Guardian](https://github.com/huseyincig/opencode-guardian), [OpenCode Hi](https://github.com/huseyincig/opencode-hi), or other OpenCode V2 mesh plugins.

---

## 📦 Installation

The current package version is **2.0.0**. Verified host: OpenCode **v2.7.0**.

All peer dependencies are optional: `@opencode/plugin` `^2.4.1`, `@opentui/core` `>=0.8.0`, `@opentui/solid` `>=0.8.0`, `solid-js` `^1.9.12`.

You can install **OpenCode Smart Questions** globally for all workspaces, per-project, via npm/CLI, or from a local checkout.

### 1. 🌍 Global Installation (All Workspaces — Recommended)

Add the plugin to your global OpenCode configuration at `~/.config/opencode/opencode.json` (or `~/.config/opencode/opencode.jsonc`):

```json
{
  "plugins": ["opencode-smart-questions@latest"]
}
```

Or pin an exact version and pass optional inline plugin settings:

```json
{
  "plugins": [
    [
      "opencode-smart-questions@2.0.0",
      {
        "timeoutMs": 30000,
        "includeSubagents": false
      }
    ]
  ]
}
```

You can also install the package globally with npm so it is cached offline across all environments:

```bash
npm install -g opencode-smart-questions
```

### 2. 📁 Project-Scoped Installation (Single Repository)

To enable the plugin only for a specific repository, add it to `<project>/opencode.json` or `<project>/.opencode/opencode.json`:

```json
{
  "plugins": ["opencode-smart-questions@latest"]
}
```

Or install it into your project's `node_modules` via npm:

```bash
npm install -D opencode-smart-questions
```

### 3. 🧩 Package Exports & Entrypoints (Server, TUI, RPC, Desktop)

OpenCode V2 resolves the server and TUI entrypoints from the single `"opencode-smart-questions"` specifier, or you can reference subpaths explicitly in custom hosts. The server plugin must be loaded: the TUI and Desktop GUI alone do not auto-answer.

| Subpath | Plugin ID | Description |
| :--- | :--- | :--- |
| `opencode-smart-questions` (`.`) | `opencode-smart-questions` | V2 server plugin (`dist/index.js`): engine, `context`/`prompt` hooks, event subscriber, RPC, mesh leases |
| `opencode-smart-questions/server` | `opencode-smart-questions` | Explicit alias for the V2 server plugin (`dist/index.js`) |
| `opencode-smart-questions/tui` | `opencode-smart-questions.tui` | V2 TUI plugin (`dist/tui.js`): countdown display and keyboard cancellation; legacy engine fallback |
| `opencode-smart-questions/ui` | `opencode-smart-questions.tui` | Standalone bundled TUI module (`dist/ui.js`) |
| `opencode-smart-questions/rpc` | contract `opencode-smart-questions` | Typed RPC contract (`dist/rpc.js`) |
| `opencode-smart-questions/gui-experimental` | `smart-questions` | Rune Desktop GUI manifest (`gui/plugin.toml`) |

### 4. 🛠️ Local Development (`file://` Checkout)

Clone the repository, build `dist/`, and reference the checkout in either your global (`~/.config/opencode/opencode.json`) or project (`opencode.json`) config:

```bash
git clone https://github.com/huseyincig/opencode-smart-questions.git
cd opencode-smart-questions
npm ci && npm run build
```

```json
{
  "plugins": ["file:///absolute/path/to/opencode-smart-questions"]
}
```

---

## ⚡ How Selection Works

1. The agent marks each recommended option by appending `[SQ:recommended]` to its label.
2. The server plugin injects concise guidance into eligible sessions (`session.hook('context')`), receives `form.created`, and classifies the form.
3. With the default `unclassifiedQuestionPolicy: "remediate"`, unclassified forms request bounded agent remediation via `session.synthetic`. Explicit fallback policies can select the first option for unresolved fields while preserving recommendations in the other fields. Ambiguous label-to-value mappings never auto-submit.
4. A countdown begins (`30000 ms` default). A TUI keypress or paste, a Desktop **Cancel**, or a user message stops it.
5. If the form is still pending and eligible on expiry (plus a `250 ms` grace for remote cancels), the server replies with `ctx.session.form.reply()`.

> [!IMPORTANT]
> **Selection is not permission.** The plugin cannot determine whether a recommendation is safe, reversible, or authorized. Destructive operations should always require explicit human approval.

---

## 🔄 Architecture & Selection Lifecycle

On hosts with `ctx.session.form` (OpenCode `v2.4.5+`; verified on `v2.7.0`), the **server plugin** (`src/index.ts`, `src/engine.ts`, `src/server-host.ts`) owns:

- form classification, countdowns and `ctx.session.form.reply()`;
- bounded synthetic remediation;
- `manualOnPatterns` and `form.metadata.message` / `description` guards;
- automation isolation for `ses_aut_*` sessions and their nested subagents;
- mesh `user_interaction` leases.

```mermaid
flowchart TD
    Event["Server plugin receives form.created"] --> Scope{"Eligible session?"}
    Scope -->|Automation, unknown topology or excluded child| Ignore["No auto-reply"]
    Scope -->|Root or opted-in child| Detect{"Classification"}

    Detect -->|Manual| Manual["Wait for the user"]
    Detect -->|Unclassified| Fallback["Apply remediation or fallback policy"]
    Detect -->|Auto| Timer["Countdown; state published over RPC"]

    Timer --> Intervene{"Cancelled before timeout?"}
    Intervene -->|TUI keypress/paste, Desktop Cancel, user message| Cancel["Countdown cancelled; form stays with user"]
    Intervene -->|No| Recheck{"Form still pending?"}

    Recheck -->|No| Settled["Nothing sent"]
    Recheck -->|Yes| Reply["ctx.session.form.reply"]
```

### Typed RPC contract (`./rpc`)

Contract id `opencode-smart-questions`:

| Member | Purpose |
| :--- | :--- |
| `getState` | Engine owner (`server` or `tui`), per-session form state, and optional redacted history (`historyLimit` 0–50) |
| `cancel` | Stops a countdown by `formID`; returns `cancelled`, `already_cancelled`, `too_late` or `not_found` |
| `replyNow` | Submits the recommendation immediately; requires the current `generation` |
| `getConfig` | Redacted configuration summary (marker and pattern counts, not their contents) |
| `updated` event | Live session state changes |

**Fail-closed:** if RPC registration fails, server auto-answer does not start, because there would be no way to cancel it.

### TUI behavior

The TUI (`./tui`, `src/ui.tsx`) depends on who the server says owns the engine:

| Server reports | TUI behavior |
| :--- | :--- |
| `owner: "server"` | Displays state; a keypress or paste immediately disables the countdown and sends RPC `cancel` |
| `owner: "tui"` (legacy hosts without `ctx.session.form`, such as `v2.4.1`) | Runs the local engine (`src/tui-host.ts`) with draft lockfiles and `session.form.reply` |
| Unknown or unavailable | Stays passive (never replies), but still forwards cancel attempts |

Modifier shortcuts and navigation keys (for example `Page Up`, `Home`, function keys) do not cancel. The legacy fallback is covered by mock-host tests; it was not run on a real older host for this release.

---

## 🖥️ Native Desktop GUI (Rune / Psychoscript)

`./gui-experimental` points to `gui/plugin.toml` (Rune contract `1.23`, minimal `capabilities = ["server-rpc"]`). It only displays server state and sends RPC commands.

- **Composer pill:** live countdown/status with a menu for **Cancel**, **Answer Now** and **Details**.
- **Session details panel:** responsive, with mobile drawer support. Shows the question and recommended choices, a progress bar, **Cancel** / **Answer Now**, the last 20 redacted decisions and a redacted config summary.
- **Command:** `smart-questions.cancel`.
- **Languages:** English and Turkish (`gui/locales/{en,tr}.json`).

> [!CAUTION]
> **Desktop does not cancel while you type.** The TUI cancels countdowns on keypress and paste, but OpenCode Desktop (Rune contract `1.23`) exposes no native form-typing hook. Choosing or typing in the form will not stop the timer. Press **Cancel** on the pill or panel, or run `smart-questions.cancel`. Submitting the form or sending a message also ends the countdown.

The GUI is tested against a mock host only; it has not been run in an interactive OpenCode Desktop (`NOT_RUN`).

---

## 🤝 Optional: Coordination with OpenCode Guardian

Smart Questions is **100% standalone and has no dependencies on Guardian**.

However, when used together in the same OpenCode environment, they optionally coordinate through a decoupled, zero-dependency handoff protocol (`[OPENCODE_HANDOFF:v1]`):

- **Destructive Action Safety:** With the default `fallbackOnManual: false`, Guardian's `auto_select=forbidden` suppresses the countdown and requires manual input. Enabling `fallbackOnManual` opts out of that manual classification guard; it does not grant execution permission.
- **Safe Clarifications:** For routine choices, Guardian sets `auto_select=allowed`, allowing Smart Questions to execute its standard countdown.
- **Anti-Spoofing & Replay Protection:** Handshakes without valid provenance are rejected; handoffs expire after 120s TTL and consumed IDs are retained in bounded replay-protection memory.

📖 For architecture diagrams, sequence flows, and contract details, see the [Guardian + Smart Questions Coordination Guide](docs/guardian-integration.md).

---

## ⚙️ Configuration (`smart-question.json`)

Settings are resolved hierarchically from `<project>/.opencode/smart-question.json`, `<project>/smart-question.json`, or `~/.config/opencode/smart-question.json`. When the server owns the engine, these files and plugin options are read on the server side and control the countdown. `uiText` localizes the TUI overlay; the Desktop GUI uses its own locale files.

```json
{
  "enabled": true,
  "timeoutMs": 30000,
  "includeSubagents": false,
  "unclassifiedQuestionPolicy": "remediate",
  "fallbackOnManual": false,
  "recommendedMarkers": [
    "[SQ:recommended]",
    "(Recommended)",
    "(Önerilen)"
  ],
  "requireExactlyOneRecommendation": true,
  "uiText": {
    "recommendation": "Recommendation:",
    "disabled": "AUTO-SELECTION DISABLED",
    "autoReplyFailed": "Auto-reply failed. Please select manually.",
    "agent": "Agent:",
    "session": "Session:"
  },
  "debugLog": ""
}
```

### 🎛️ Configuration Options:

| Setting | Default | Description |
| :--- | :---: | :--- |
| `enabled` | `true` | Enables or disables the plugin. |
| `timeoutMs` | `30000` | Countdown duration in milliseconds before auto-selecting. |
| `includeSubagents` | `false` | Opts host-confirmed child sessions into guidance, countdown and reply handling. Unknown topology is excluded. |
| `unclassifiedQuestionPolicy` | `"remediate"` | `remediate`, `ignore`, `fallback-first`, or `remediate-then-fallback`. Budget exhaustion with fallback preserves existing recommendations. |
| `unsupportedFieldPolicy` | `"ignore"` | `ignore`, `manual`, or `remediate`. Prevents free-text, hidden, or conditional forms from triggering synthetic remediation loops. |
| `manualOnPatterns` | `["rm -rf", "force push", ...]` | Case-insensitive destructive patterns that force `manual` decision mode at runtime even if `[SQ:recommended]` is present. Set to `[]` to disable. |
| `guidanceMode` | `"full"` | `"full"`, `"compact"` (`"hint"`), or `"off"`. Controls system prompt guidance verbosity and token cost. |
| `maxUnclassifiedRemediations` | `3` | Maximum protocol-remediation attempts in the same question-fingerprint chain. |
| `fallbackToFirstOption` | `false` | Enables immediate first-option fallback for unresolved steps. |
| `fallbackOnManual` | `false` | Allows manual classifications, including Guardian's forbidden handoff, to proceed through normal recommendation/fallback detection. |
| `recommendedMarkers` | `["[SQ:recommended]", ...]` | Accepted suffix markers indicating an agent recommendation. |
| `requireExactlyOneRecommendation` | `true` | Legacy compatibility setting; setting it to `false` alone does not relax single-choice ambiguity checks. Explicit fallback policies have separate behavior. |
| `uiText` | English labels | Localized TUI text strings for labels and warning notices. |
| `debugLog` | `""` | File path for append-only diagnostic logging (`0600` permissions). |

---

## 🧪 Validation & Testing

Run the full verification suite locally:

```bash
npm ci
npm run typecheck
npm run typecheck:strict
npm run lint
npx tsc --noEmit -p gui/tsconfig.json
npx oxlint gui tests/gui-rune.test.mjs --deny-warnings
npm run test:all
node sandbox/smoke-test.mjs
node sandbox/comprehensive-test.mjs
npm audit
npm pack --dry-run
```

- **CI Matrix:** Runs on Node 22, 24, and 26 with strict typechecking and Oxlint verification.
- **Acceptance Report:** See [V2 Acceptance](docs/acceptance-v2.md) for live OpenCode `v2.7.0` host verification.
- **Technical Specifications:** Detailed boundaries and limitations are documented in [Technical Verification](docs/verification.md).

---

## 🏗️ Project Layout

- `src/index.ts`: OpenCode V2 server plugin (`Plugin.define`) registering `context`/`prompt` hooks, `event.subscribe`, and mesh state RPC.
- `src/engine.ts`: Host-agnostic countdown state machine, remediation budget and cancellation tombstones.
- `src/server-host.ts`: Connects the engine to `ctx.session.*` and serves the RPC contract.
- `src/rpc.ts`: Typed RPC contract shared by server, TUI and Desktop GUI.
- `src/ui.tsx`: OpenCode V2 TUI plugin with Solid overlay and RPC display/cancel client.
- `src/tui-host.ts`: Legacy TUI-owned engine adapter.
- `gui/`: Rune / Psychoscript Desktop plugin (manifest, entry, views, locales).
- `src/bridge.ts`: Universal OpenCode V2 Plugin Mesh bridge (`BRIDGE_REVISION: 2.3.1`) providing capability discovery, session leases, provenance envelopes, and failover RPC.
- `src/backend.ts`: Shared unclassified remediation prompt builder.
- `src/detector.ts`: Pure recommendation parser enforcing single/multi-choice invariants.
- `src/handoff.ts`: `[OPENCODE_HANDOFF:v1]` protocol parser, Guardian/Mesh provenance checks, and TTL/replay tracking.
- `src/form-adapter.ts`: OpenCode V2 form schema adapter and field value mapper.
- `src/draft-guard.ts`: POSIX file-based draft locks preventing auto-reply during user typing.
- `src/config.ts`: Configuration resolver and JSON schema validator.
- `src/session-scope.ts`: V2 session hierarchy analyzer ensuring root-agent isolation.

---

## 📄 License

MIT © [Hüseyin Hadi Çığ](https://github.com/huseyincig)
