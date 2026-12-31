# OpenCode V2 Acceptance Result

**Status: PASS (9/9 live scenarios)** — interactive Desktop and TTY rendering are `NOT_RUN`.

Smart Questions **v2.0.0** (see the [changelog](../CHANGELOG.md)) was verified against a live **OpenCode v2.7.0** (`opencode serve`) instance on **31 December 2026** via `npm run test:acceptance` (`tests/v2-live-acceptance.mjs`).

Related results: **313/313** unit and regression tests (including **43/43** Rune GUI tests) and **7/7** local sandbox scenarios; see [Technical Verification](verification.md).

## Test Environment

| Item | Result |
| --- | --- |
| OpenCode line | V2 (Pure V2) |
| OpenCode version | `2.7.0` |
| Plugin SDK | `@opencode/plugin` `2.7.0` |
| Client SDK | `@opencode/client` `2.7.0` |
| OpenTUI / Solid | `@opentui/core` `0.9.19`, `@opentui/solid` `0.9.19`, `solid-js` `1.9.19` |
| Smart Questions version | `2.0.0` |
| Node.js | `26.13.1` |
| Platform | Linux x86_64 server host |

## Live OpenCode v2.7.0 Acceptance Scenarios

Scenarios 1–7 run with **no TUI attached**: the server plugin owns the countdown and answers the form.

| Scenario | Result | Observed Behavior |
| --- | --- | --- |
| 1. Server-only AUTO form | PASS | Form created, answered by the server plugin, and recorded as `replied` in `getState` history |
| 2. Server-only multiselect form | PASS | Multiple `[SQ:recommended]` options answered and settled |
| 3. Server-only MANUAL form (`[SQ:manual]`) | PASS | Reached phase `manual` and stayed pending |
| 4. Server-only UNCLASSIFIED remediation | PASS | Synthetic remediation reached the session; form was not auto-answered |
| 5. Server-only subagent isolation | PASS | Child session ignored by default; answered with `includeSubagents: true` |
| 6. Server-only Guardian handoff | PASS | `auto_select=forbidden` held the form as manual; `auto_select=allowed` answered it |
| 7. Live RPC `cancel` and `replyNow` | PASS | `cancelled`, then `already_cancelled`; wrong generation returned `stale_generation`; correct generation returned `replied` |
| 8. TUI adapter attached | PASS | A simulated keypress cancelled the server countdown over live RPC; the TUI never replied |
| 9. Packed artifact verification | PASS | Tarball extracted; `.` and `./tui` imported, `./rpc` resolved by package name, `gui/` manifest, entry and locales present |

The startup gate also confirms that the loaded server plugin reports `owner: "server"` and answers `getConfig` over live RPC.

## Scope of this evidence

| Area | Status |
| --- | --- |
| Scenario 8 TUI host | The real `./tui` module and a live server, with a **mocked** TUI context (no terminal) |
| Interactive TTY rendering | `NOT_RUN` |
| Interactive OpenCode Desktop (`opencode-desktop` binary) | `NOT_RUN` |
| Desktop GUI plugin behavior | Mock-host, schema and parity tests only (`tests/gui-rune.test.mjs`); scenario 9 checks that its files are packaged, not that Desktop loads them |
| Legacy TUI-owned fallback on a real older host | Not covered by this live run |

## Reproduction

```bash
npm run build
npm run test:acceptance
```

All live tests run in an isolated temporary workspace with an ephemeral `opencode serve --port <free>` process and never modify `~/.config/opencode/`.
