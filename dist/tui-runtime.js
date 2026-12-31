// src/tui-runtime.js
import { memo as _$memo } from "opentui:runtime-module:%40opentui%2Fsolid";
import { effect as _$effect } from "opentui:runtime-module:%40opentui%2Fsolid";
import { createTextNode as _$createTextNode } from "opentui:runtime-module:%40opentui%2Fsolid";
import { createComponent as _$createComponent } from "opentui:runtime-module:%40opentui%2Fsolid";
import { insertNode as _$insertNode } from "opentui:runtime-module:%40opentui%2Fsolid";
import { insert as _$insert } from "opentui:runtime-module:%40opentui%2Fsolid";
import { setProp as _$setProp } from "opentui:runtime-module:%40opentui%2Fsolid";
import { createElement as _$createElement } from "opentui:runtime-module:%40opentui%2Fsolid";
import { Show, createMemo, createSignal } from "opentui:runtime-module:solid-js";
import { Plugin as OpenCodeV2Tui } from "opentui:runtime-module:%40opencode%2Fplugin%2Ftui";

// src/config.ts
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// src/diagnostics.ts
var INTERNAL_CODES = /* @__PURE__ */ new Set([
  "native-reply-error",
  "native-reply-not-ok",
  "internal-reply-error",
  "internal-reply-not-ok",
  "no-reply-transport",
  "reply-failed"
]);
var OS_CODES = /* @__PURE__ */ new Set([
  "EACCES",
  "EPERM",
  "ENOENT",
  "EEXIST",
  "ENOTDIR",
  "EISDIR",
  "EROFS",
  "ENOSPC",
  "EMFILE",
  "ENFILE",
  "ETIMEDOUT",
  "ECONNRESET",
  "ECONNREFUSED",
  "EPIPE",
  "ABORT_ERR"
]);
function isSafeInternalCode(code) {
  return INTERNAL_CODES.has(code) || /^HTTP_[1-5]\d\d$/.test(code);
}
function diagnosticErrorCode(error) {
  if (error && typeof error === "object") {
    const code = error.code;
    if (typeof code === "string" && (OS_CODES.has(code) || error.name === "SmartQuestionError" && isSafeInternalCode(code))) {
      return code;
    }
    if (error instanceof SyntaxError) return "syntax-error";
    if (error instanceof TypeError) return "type-error";
    if (error instanceof RangeError) return "range-error";
    if (error instanceof Error) return "error";
    return "object-error";
  }
  if (typeof error === "string") return "string-error";
  if (error === null) return "null-error";
  if (error === void 0) return "undefined-error";
  return `${typeof error}-error`;
}
var DECISION_STATE_SYMBOL = Symbol.for("opencode.smart-questions.decisions.v1");
var MAX_DECISION_HISTORY = 128;
function getDecisionStore() {
  const g = globalThis;
  if (!Array.isArray(g[DECISION_STATE_SYMBOL])) {
    g[DECISION_STATE_SYMBOL] = [];
  }
  return g[DECISION_STATE_SYMBOL];
}
function recordSmartQuestionDecision(record) {
  if (!record || typeof record.formID !== "string" || typeof record.sessionID !== "string") return;
  const store = getDecisionStore();
  store.push({
    formID: record.formID,
    sessionID: record.sessionID,
    status: record.status,
    ...record.reason ? { reason: record.reason } : {},
    ...record.matchedMarker ? { matchedMarker: record.matchedMarker } : {},
    ...record.reasonCode ? { reasonCode: record.reasonCode } : {},
    ...typeof record.timeoutMs === "number" ? { timeoutMs: record.timeoutMs } : {},
    ...record.directory ? { directory: record.directory } : {},
    timestamp: typeof record.timestamp === "number" ? record.timestamp : Date.now()
  });
  while (store.length > MAX_DECISION_HISTORY) {
    store.shift();
  }
}

// src/config.ts
var DEFAULT_RECOMMENDED_MARKERS = [
  "[SQ:recommended]",
  "(Recommended)",
  "(\xD6nerilen)"
];
var DEFAULT_MANUAL_MARKERS = [
  "[SQ:manual]",
  "[SQ_DECISION:manual]"
];
var DEFAULT_MANUAL_ON_PATTERNS = [
  "rm -rf",
  "force push",
  "force-push",
  "git push --force",
  "git reset --hard",
  "drop database",
  "drop table",
  "truncate table",
  "delete production",
  "deleting production",
  "format disk",
  "mkfs"
];
var DEFAULT_MAX_UNCLASSIFIED_REMEDIATIONS = 3;
var MAX_TIMEOUT_MS = 2147483647;
var SMART_QUESTION_CONFIG_KEYS = /* @__PURE__ */ new Set([
  "enabled",
  "timeoutMs",
  "recommendedMarkers",
  "recommendedMarker",
  "manualMarkers",
  "manualMarker",
  "manualOnPatterns",
  "maxUnclassifiedRemediations",
  "unclassifiedQuestionPolicy",
  "unsupportedFieldPolicy",
  "guidanceMode",
  "fallbackToFirstOption",
  "fallbackOnManual",
  "requireExactlyOneRecommendation",
  "uiText",
  "debugLog",
  "configDir",
  "includeSubagents"
]);
function hasSmartQuestionConfigOptions(options) {
  if (!options || typeof options !== "object" || Array.isArray(options)) return false;
  if (Object.prototype.hasOwnProperty.call(options, "config")) return true;
  return Object.keys(options).some((key) => SMART_QUESTION_CONFIG_KEYS.has(key));
}
var DEFAULT_UI_TEXT = {
  recommendation: "Recommendation:",
  disabled: "AUTO-SELECTION DISABLED",
  autoReplyFailed: "Auto-selection failed. Please answer manually.",
  agent: "Agent:",
  session: "Session:",
  manualTitle: "Manual Decision Required",
  manualSubtitle: "Auto-selection disabled \u2014 human approval required.",
  unclassifiedTitle: "Unclassified Question Intercepted",
  unclassifiedSubtitle: "Agent was asked to classify the question.",
  remediationFailed: "SQ could not remediate this question. Please answer manually.",
  budgetExhausted: "Automatic remediation stopped for this repeated question. Please answer manually."
};
var DEFAULT_CONFIG = {
  enabled: true,
  timeoutMs: 3e4,
  recommendedMarkers: DEFAULT_RECOMMENDED_MARKERS,
  recommendedMarker: "[SQ:recommended]",
  manualMarkers: DEFAULT_MANUAL_MARKERS,
  manualMarker: "[SQ:manual]",
  manualOnPatterns: DEFAULT_MANUAL_ON_PATTERNS,
  maxUnclassifiedRemediations: DEFAULT_MAX_UNCLASSIFIED_REMEDIATIONS,
  unclassifiedQuestionPolicy: "remediate",
  unsupportedFieldPolicy: "ignore",
  guidanceMode: "full",
  requireExactlyOneRecommendation: true,
  uiText: DEFAULT_UI_TEXT,
  debugLog: ""
};
function normalizeUIText(value) {
  const overrides = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  return {
    recommendation: typeof overrides.recommendation === "string" && overrides.recommendation.trim() ? overrides.recommendation : DEFAULT_UI_TEXT.recommendation,
    disabled: typeof overrides.disabled === "string" && overrides.disabled.trim() ? overrides.disabled : DEFAULT_UI_TEXT.disabled,
    autoReplyFailed: typeof overrides.autoReplyFailed === "string" && overrides.autoReplyFailed.trim() ? overrides.autoReplyFailed : DEFAULT_UI_TEXT.autoReplyFailed,
    agent: typeof overrides.agent === "string" && overrides.agent.trim() ? overrides.agent : DEFAULT_UI_TEXT.agent,
    session: typeof overrides.session === "string" && overrides.session.trim() ? overrides.session : DEFAULT_UI_TEXT.session,
    manualTitle: typeof overrides.manualTitle === "string" && overrides.manualTitle.trim() ? overrides.manualTitle : DEFAULT_UI_TEXT.manualTitle,
    manualSubtitle: typeof overrides.manualSubtitle === "string" && overrides.manualSubtitle.trim() ? overrides.manualSubtitle : DEFAULT_UI_TEXT.manualSubtitle,
    unclassifiedTitle: typeof overrides.unclassifiedTitle === "string" && overrides.unclassifiedTitle.trim() ? overrides.unclassifiedTitle : DEFAULT_UI_TEXT.unclassifiedTitle,
    unclassifiedSubtitle: typeof overrides.unclassifiedSubtitle === "string" && overrides.unclassifiedSubtitle.trim() ? overrides.unclassifiedSubtitle : DEFAULT_UI_TEXT.unclassifiedSubtitle,
    remediationFailed: typeof overrides.remediationFailed === "string" && overrides.remediationFailed.trim() ? overrides.remediationFailed : DEFAULT_UI_TEXT.remediationFailed,
    budgetExhausted: typeof overrides.budgetExhausted === "string" && overrides.budgetExhausted.trim() ? overrides.budgetExhausted : DEFAULT_UI_TEXT.budgetExhausted
  };
}
function cleanMarkers(value) {
  if (!Array.isArray(value)) return [];
  return Array.from(
    new Set(
      value.filter((item) => typeof item === "string").map((item) => item.trim()).filter(Boolean)
    )
  );
}
function normalizeConfigMarkers(rawMarkers, legacyMarker) {
  const list = cleanMarkers(rawMarkers);
  if (list.length > 0) return list;
  if (typeof legacyMarker === "string" && legacyMarker.trim().length > 0) {
    return [legacyMarker.trim()];
  }
  return [...DEFAULT_RECOMMENDED_MARKERS];
}
function normalizeParamMarkers(marker) {
  if (Array.isArray(marker)) {
    const list = cleanMarkers(marker);
    return list.length > 0 ? list : [...DEFAULT_RECOMMENDED_MARKERS];
  }
  if (typeof marker === "string" && marker.trim().length > 0) {
    return [marker.trim()];
  }
  return [...DEFAULT_RECOMMENDED_MARKERS];
}
function normalizeSmartQuestionConfig(raw, configDir) {
  if (raw !== void 0 && (raw === null || typeof raw !== "object" || Array.isArray(raw))) {
    return null;
  }
  const parsed = raw ?? {};
  if (parsed.enabled === false) return null;
  if (Object.keys(parsed).some((key) => !SMART_QUESTION_CONFIG_KEYS.has(key)) || parsed.enabled !== void 0 && parsed.enabled !== true || parsed.timeoutMs !== void 0 && (typeof parsed.timeoutMs !== "number" || !Number.isFinite(parsed.timeoutMs) || parsed.timeoutMs < 0 || parsed.timeoutMs > MAX_TIMEOUT_MS) || parsed.requireExactlyOneRecommendation !== void 0 && typeof parsed.requireExactlyOneRecommendation !== "boolean" || parsed.recommendedMarkers !== void 0 && (!Array.isArray(parsed.recommendedMarkers) || parsed.recommendedMarkers.length === 0 || parsed.recommendedMarkers.some((marker) => typeof marker !== "string" || marker.trim().length === 0)) || parsed.recommendedMarker !== void 0 && (typeof parsed.recommendedMarker !== "string" || parsed.recommendedMarker.trim().length === 0) || parsed.debugLog !== void 0 && typeof parsed.debugLog !== "string" || parsed.configDir !== void 0 && (typeof parsed.configDir !== "string" || parsed.configDir.trim().length === 0) || parsed.manualMarkers !== void 0 && (!Array.isArray(parsed.manualMarkers) || parsed.manualMarkers.length === 0 || parsed.manualMarkers.some((marker) => typeof marker !== "string" || marker.trim().length === 0)) || parsed.manualMarker !== void 0 && (typeof parsed.manualMarker !== "string" || parsed.manualMarker.trim().length === 0) || parsed.manualOnPatterns !== void 0 && (!Array.isArray(parsed.manualOnPatterns) || parsed.manualOnPatterns.some((pattern) => typeof pattern !== "string" || pattern.trim().length === 0)) || parsed.maxUnclassifiedRemediations !== void 0 && (typeof parsed.maxUnclassifiedRemediations !== "number" || !Number.isFinite(parsed.maxUnclassifiedRemediations) || parsed.maxUnclassifiedRemediations < 0) || parsed.unclassifiedQuestionPolicy !== void 0 && parsed.unclassifiedQuestionPolicy !== "remediate" && parsed.unclassifiedQuestionPolicy !== "ignore" && parsed.unclassifiedQuestionPolicy !== "fallback-first" && parsed.unclassifiedQuestionPolicy !== "remediate-then-fallback" || parsed.unsupportedFieldPolicy !== void 0 && parsed.unsupportedFieldPolicy !== "ignore" && parsed.unsupportedFieldPolicy !== "manual" && parsed.unsupportedFieldPolicy !== "remediate" || parsed.guidanceMode !== void 0 && parsed.guidanceMode !== "full" && parsed.guidanceMode !== "compact" && parsed.guidanceMode !== "hint" && parsed.guidanceMode !== "off" || parsed.fallbackToFirstOption !== void 0 && typeof parsed.fallbackToFirstOption !== "boolean" || parsed.fallbackOnManual !== void 0 && typeof parsed.fallbackOnManual !== "boolean" || parsed.includeSubagents !== void 0 && typeof parsed.includeSubagents !== "boolean" || parsed.uiText !== void 0 && (parsed.uiText === null || typeof parsed.uiText !== "object" || Array.isArray(parsed.uiText) || Object.values(parsed.uiText).some((value) => typeof value !== "string" || value.trim().length === 0))) {
    return null;
  }
  const recommendedMarkers = normalizeConfigMarkers(
    parsed.recommendedMarkers,
    parsed.recommendedMarker
  );
  const recommendedMarker = recommendedMarkers[0] ?? DEFAULT_CONFIG.recommendedMarker ?? "[SQ:recommended]";
  const rawManualMarkers = cleanMarkers(parsed.manualMarkers);
  const manualMarkers = rawManualMarkers.length > 0 ? rawManualMarkers : typeof parsed.manualMarker === "string" && parsed.manualMarker.trim().length > 0 ? [parsed.manualMarker.trim()] : [...DEFAULT_MANUAL_MARKERS];
  const manualMarker = manualMarkers[0] ?? DEFAULT_CONFIG.manualMarker ?? "[SQ:manual]";
  const manualOnPatterns = parsed.manualOnPatterns !== void 0 ? cleanMarkers(parsed.manualOnPatterns) : [...DEFAULT_MANUAL_ON_PATTERNS];
  const maxUnclassifiedRemediations = typeof parsed.maxUnclassifiedRemediations === "number" && Number.isFinite(parsed.maxUnclassifiedRemediations) && parsed.maxUnclassifiedRemediations >= 0 ? Math.floor(parsed.maxUnclassifiedRemediations) : DEFAULT_MAX_UNCLASSIFIED_REMEDIATIONS;
  const unclassifiedQuestionPolicy = parsed.unclassifiedQuestionPolicy === "ignore" ? "ignore" : parsed.unclassifiedQuestionPolicy === "fallback-first" ? "fallback-first" : parsed.unclassifiedQuestionPolicy === "remediate-then-fallback" ? "remediate-then-fallback" : "remediate";
  const unsupportedFieldPolicy = parsed.unsupportedFieldPolicy === "manual" ? "manual" : parsed.unsupportedFieldPolicy === "remediate" ? "remediate" : "ignore";
  const guidanceMode = parsed.guidanceMode === "off" ? "off" : parsed.guidanceMode === "compact" || parsed.guidanceMode === "hint" ? "compact" : "full";
  const timeoutMs = typeof parsed.timeoutMs === "number" && Number.isFinite(parsed.timeoutMs) && parsed.timeoutMs >= 0 && parsed.timeoutMs <= MAX_TIMEOUT_MS ? parsed.timeoutMs : DEFAULT_CONFIG.timeoutMs;
  const normalized = {
    enabled: true,
    timeoutMs,
    recommendedMarkers,
    recommendedMarker,
    manualMarkers,
    manualMarker,
    manualOnPatterns,
    maxUnclassifiedRemediations,
    unclassifiedQuestionPolicy,
    unsupportedFieldPolicy,
    guidanceMode,
    requireExactlyOneRecommendation: typeof parsed.requireExactlyOneRecommendation === "boolean" ? parsed.requireExactlyOneRecommendation : DEFAULT_CONFIG.requireExactlyOneRecommendation,
    uiText: normalizeUIText(parsed.uiText),
    debugLog: typeof parsed.debugLog === "string" ? parsed.debugLog : DEFAULT_CONFIG.debugLog ?? ""
  };
  if (typeof parsed.fallbackToFirstOption === "boolean") {
    normalized.fallbackToFirstOption = parsed.fallbackToFirstOption;
  }
  if (typeof parsed.fallbackOnManual === "boolean") {
    normalized.fallbackOnManual = parsed.fallbackOnManual;
  }
  if (typeof parsed.includeSubagents === "boolean") {
    normalized.includeSubagents = parsed.includeSubagents;
  }
  const resolvedConfigDir = typeof parsed.configDir === "string" && parsed.configDir ? parsed.configDir : configDir;
  if (resolvedConfigDir) normalized.configDir = resolvedConfigDir;
  return normalized;
}
function resolveSmartQuestionConfig(projectDir, pluginOptions) {
  const directory = typeof projectDir === "string" && projectDir ? projectDir : process.cwd();
  const configDir = path.resolve(directory, ".opencode");
  const resolver = pluginOptions && typeof pluginOptions === "object" && !Array.isArray(pluginOptions) && typeof pluginOptions.resolveConfig === "function" ? pluginOptions.resolveConfig : void 0;
  if (resolver) {
    let dynamic;
    try {
      dynamic = resolver(directory);
    } catch {
      return null;
    }
    if (dynamic !== void 0) {
      return normalizeSmartQuestionConfig(dynamic, configDir);
    }
  }
  const staticOptions = pluginOptions && typeof pluginOptions === "object" && !Array.isArray(pluginOptions) && typeof pluginOptions.resolveConfig === "function" ? (() => {
    const { resolveConfig: _ignored, ...rest } = pluginOptions;
    return rest;
  })() : pluginOptions;
  if (staticOptions && Object.prototype.hasOwnProperty.call(staticOptions, "config")) {
    return normalizeSmartQuestionConfig(staticOptions.config, configDir);
  }
  if (hasSmartQuestionConfigOptions(staticOptions)) {
    return normalizeSmartQuestionConfig(staticOptions, configDir);
  }
  return loadConfig(projectDir);
}
var MAX_CONFIG_FILE_CACHE = 64;
var configFileCache = /* @__PURE__ */ new Map();
function cloneSmartQuestionConfig(config) {
  if (!config) return null;
  return {
    ...config,
    recommendedMarkers: [...config.recommendedMarkers],
    ...config.manualMarkers ? { manualMarkers: [...config.manualMarkers] } : {},
    ...config.manualOnPatterns ? { manualOnPatterns: [...config.manualOnPatterns] } : {},
    uiText: { ...config.uiText }
  };
}
function setConfigCache(filePath, entry) {
  if (configFileCache.has(filePath)) {
    configFileCache.delete(filePath);
  }
  configFileCache.set(filePath, entry);
  while (configFileCache.size > MAX_CONFIG_FILE_CACHE) {
    const oldest = configFileCache.keys().next().value;
    if (oldest === void 0) break;
    configFileCache.delete(oldest);
  }
}
function loadConfig(projectDir) {
  const dir = typeof projectDir === "string" && projectDir ? projectDir : process.cwd();
  const candidatePaths = [
    path.resolve(dir, ".opencode/smart-question.json"),
    path.resolve(dir, "smart-question.json"),
    path.resolve(os.homedir(), ".config/opencode/smart-question.json")
  ];
  let configPath = null;
  let configStat = null;
  for (const candidate of candidatePaths) {
    try {
      const stat = fs.statSync(candidate);
      if (stat.isFile()) {
        configPath = candidate;
        configStat = stat;
        break;
      }
    } catch {
    }
  }
  if (!configPath || !configStat) {
    return normalizeSmartQuestionConfig({}, path.resolve(dir, ".opencode"));
  }
  const signature = `${configStat.mtimeMs}:${configStat.ctimeMs}:${configStat.size}`;
  const cached = configFileCache.get(configPath);
  if (cached && cached.signature === signature) {
    return cloneSmartQuestionConfig(cached.config);
  }
  try {
    const raw = fs.readFileSync(configPath, "utf8");
    const parsed = JSON.parse(raw);
    const normalized = normalizeSmartQuestionConfig(parsed, path.dirname(configPath));
    if (!normalized && parsed?.enabled !== false) {
      console.error("[smart-question] Invalid smart-question config; auto-selection disabled");
    }
    setConfigCache(configPath, {
      signature,
      config: cloneSmartQuestionConfig(normalized)
    });
    return normalized;
  } catch (err) {
    console.error(
      `[smart-question] Failed to load smart-question config (${diagnosticErrorCode(err)}); auto-selection disabled`
    );
    configFileCache.delete(configPath);
    return null;
  }
}

// src/detector.ts
import { createHash } from "node:crypto";
function detectRecommendations(questions, marker = DEFAULT_CONFIG.recommendedMarkers, options = {}) {
  void options;
  if (!Array.isArray(questions) || questions.length === 0) {
    return { ok: false, reason: "No questions provided in request" };
  }
  const markers = normalizeParamMarkers(marker);
  const markerDesc = markers.length === 1 ? `"${markers[0]}"` : `(accepted: ${markers.map((m) => `"${m}"`).join(", ")})`;
  const answers = [];
  const recommendedOptions = [];
  let matchedMarker;
  for (let i = 0; i < questions.length; i++) {
    const q = questions[i];
    const qIndex = i + 1;
    if (!q) {
      return { ok: false, reason: `Question ${qIndex} is null or undefined` };
    }
    if (!Array.isArray(q.options) || q.options.length === 0) {
      return { ok: false, reason: `Question ${qIndex} has no options` };
    }
    const matched = q.options.map((opt) => {
      if (!opt || typeof opt.label !== "string") return null;
      const normalizedLabel = opt.label.trimEnd().normalize("NFC");
      const m = markers.find(
        (marker2) => normalizedLabel.endsWith(marker2.normalize("NFC"))
      );
      return m ? { opt, marker: m } : null;
    }).filter((x) => x !== null);
    if (matched.length === 0) {
      return {
        ok: false,
        reason: `Question ${qIndex} has no options ending with marker ${markerDesc}`
      };
    }
    if (!q.multiple && matched.length > 1) {
      return {
        ok: false,
        reason: `Question ${qIndex} has ${matched.length} options ending with marker ${markerDesc} (expected exactly 1)`
      };
    }
    const firstMatch = matched[0];
    if (!firstMatch) {
      return { ok: false, reason: `Question ${qIndex} has no usable recommended option` };
    }
    if (!matchedMarker) {
      matchedMarker = firstMatch.marker;
    }
    if (q.multiple) {
      answers.push(matched.map((m) => m.opt.label));
      recommendedOptions.push(...matched.map((m) => m.opt));
    } else {
      answers.push([firstMatch.opt.label]);
      recommendedOptions.push(firstMatch.opt);
    }
  }
  return { ok: true, answers, recommendedOptions, matchedMarker };
}
function isQuestionExplicitlyManual(q, manualMarkers = DEFAULT_MANUAL_MARKERS, manualOnPatterns = DEFAULT_MANUAL_ON_PATTERNS) {
  if (!q) return { isManual: false };
  const textsToCheck = [];
  if (typeof q.question === "string") textsToCheck.push(q.question);
  if (typeof q.header === "string") textsToCheck.push(q.header);
  if (typeof q.title === "string") {
    textsToCheck.push(q.title);
  }
  if (typeof q.description === "string") {
    textsToCheck.push(q.description);
  }
  if (Array.isArray(q.options)) {
    for (const opt of q.options) {
      if (!opt) continue;
      if (typeof opt.label === "string") textsToCheck.push(opt.label);
      if (typeof opt.description === "string") textsToCheck.push(opt.description);
      if (typeof opt.value === "string") textsToCheck.push(opt.value);
    }
  }
  for (const text of textsToCheck) {
    const normalized = text.normalize("NFC");
    for (const marker of manualMarkers) {
      const normMarker = marker.normalize("NFC");
      if (normalized.includes(normMarker)) {
        return { isManual: true, matchedMarker: marker };
      }
    }
    if (/\[SQ_DECISION:(?:v1\][\s\S]*?mode=)?manual/iu.test(normalized)) {
      return { isManual: true, matchedMarker: "[SQ:manual]" };
    }
  }
  if (Array.isArray(manualOnPatterns) && manualOnPatterns.length > 0) {
    for (const text of textsToCheck) {
      const lower = text.normalize("NFC").toLowerCase();
      for (const pattern of manualOnPatterns) {
        if (typeof pattern !== "string" || !pattern.trim()) continue;
        const normPattern = pattern.trim().normalize("NFC").toLowerCase();
        if (lower.includes(normPattern)) {
          return { isManual: true, matchedMarker: pattern.trim() };
        }
      }
    }
  }
  return { isManual: false };
}
function matchOptionRecommendation(opt, recMarkers, allowCommonFallback = true) {
  if (!opt || typeof opt.label !== "string") return void 0;
  const label = opt.label.trim();
  const normalizedLabel = label.normalize("NFC");
  const desc = typeof opt.description === "string" ? opt.description.trim().normalize("NFC") : "";
  for (const marker of recMarkers) {
    const normM = marker.normalize("NFC");
    if (normalizedLabel.endsWith(normM)) {
      return { opt, marker };
    }
  }
  for (const marker of recMarkers) {
    const normM = marker.normalize("NFC");
    if (normalizedLabel.startsWith(normM)) {
      return { opt, marker };
    }
  }
  const lowerLabel = normalizedLabel.toLowerCase();
  for (const marker of recMarkers) {
    const lowerM = marker.normalize("NFC").toLowerCase();
    if (lowerLabel.endsWith(lowerM) || lowerLabel.startsWith(lowerM)) {
      return { opt, marker };
    }
  }
  for (const marker of recMarkers) {
    const normM = marker.normalize("NFC");
    if (desc.startsWith(normM) || desc.toLowerCase().includes(marker.toLowerCase())) {
      return { opt, marker };
    }
  }
  if (allowCommonFallback) {
    const commonMarkers = ["(recommended)", "[recommended]", "(\xF6nerilen)", "[\xF6nerilen]", "[sq:recommended]"];
    for (const cm of commonMarkers) {
      if (lowerLabel.includes(cm) || desc.toLowerCase().includes(cm)) {
        return { opt, marker: recMarkers[0] ?? "[SQ:recommended]" };
      }
    }
  }
  return void 0;
}
function classifyQuestions(questions, recommendedMarker = DEFAULT_CONFIG.recommendedMarkers, manualMarker = DEFAULT_MANUAL_MARKERS, handoff, options = {}) {
  void options;
  if (!Array.isArray(questions) || questions.length === 0) {
    return { status: "unclassified", reason: "No questions provided in request" };
  }
  if (handoff && typeof handoff === "object" && "autoSelect" in handoff && handoff.autoSelect === "forbidden" && !options.allowFallbackOnManual) {
    return {
      status: "manual",
      reason: "Guardian handoff explicitly forbids auto-selection (auto_select=forbidden)",
      matchedMarker: "[OPENCODE_HANDOFF:auto_select=forbidden]"
    };
  }
  const recMarkers = normalizeParamMarkers(recommendedMarker);
  const manMarkers = normalizeParamMarkers(manualMarker);
  const allowCommonFallback = recMarkers.length === DEFAULT_CONFIG.recommendedMarkers.length && recMarkers.every((m, idx) => m === DEFAULT_CONFIG.recommendedMarkers[idx]);
  const answers = [];
  const recommendedOptions = [];
  let matchedMarker;
  let firstManual = null;
  let firstUnclassified = null;
  for (let i = 0; i < questions.length; i++) {
    const q = questions[i];
    const qIndex = i + 1;
    if (!q) {
      if (!firstUnclassified) {
        firstUnclassified = { index: qIndex, reason: `Question ${qIndex} is null or undefined` };
      }
      continue;
    }
    if (!Array.isArray(q.options) || q.options.length === 0) {
      if (!firstUnclassified) {
        firstUnclassified = { index: qIndex, reason: `Question ${qIndex} has no options` };
      }
      continue;
    }
    const manualCheck = isQuestionExplicitlyManual(
      q,
      manMarkers,
      options.manualOnPatterns ?? DEFAULT_MANUAL_ON_PATTERNS
    );
    if (manualCheck.isManual && !options.allowFallbackOnManual) {
      if (!firstManual) {
        firstManual = { index: qIndex, marker: manualCheck.matchedMarker };
      }
      continue;
    }
    let matched = q.options.map((opt) => matchOptionRecommendation(opt, recMarkers, allowCommonFallback)).filter((x) => Boolean(x));
    if (matched.length === 0 && options.allowFallback && Array.isArray(q.options) && q.options.length > 0) {
      const defaultOpt = q.options[0];
      if (defaultOpt && typeof defaultOpt.label === "string") {
        matched = [{ opt: defaultOpt, marker: recMarkers[0] ?? "[SQ:recommended]" }];
      }
    }
    if (matched.length === 0) {
      if (!firstUnclassified) {
        firstUnclassified = {
          index: qIndex,
          reason: `Question ${qIndex} has no recommendation marker`
        };
      }
      continue;
    }
    if (!q.multiple && matched.length > 1) {
      if (options.allowFallback) {
        matched = [matched[0]];
      } else {
        if (!firstUnclassified) {
          firstUnclassified = {
            index: qIndex,
            reason: `Question ${qIndex} has ambiguous recommendation markers (${matched.length})`
          };
        }
        continue;
      }
    }
    const firstMatch = matched[0];
    if (!firstMatch) {
      if (!firstUnclassified) {
        firstUnclassified = {
          index: qIndex,
          reason: `Question ${qIndex} has no usable recommendation option`
        };
      }
      continue;
    }
    if (!matchedMarker) {
      matchedMarker = firstMatch.marker;
    }
    if (q.multiple) {
      answers.push(matched.map((m) => m.opt.label));
      recommendedOptions.push(...matched.map((m) => m.opt));
    } else {
      answers.push([firstMatch.opt.label]);
      recommendedOptions.push(firstMatch.opt);
    }
  }
  if (firstManual) {
    return {
      status: "manual",
      reason: `Question ${firstManual.index} is explicitly classified as requiring manual human decision`,
      matchedMarker: firstManual.marker
    };
  }
  if (firstUnclassified) {
    return {
      status: "unclassified",
      reason: firstUnclassified.reason
    };
  }
  return {
    status: "auto",
    answers,
    recommendedOptions,
    matchedMarker
  };
}
function computeQuestionFingerprint(questions) {
  if (!Array.isArray(questions) || questions.length === 0) return "empty";
  const normalized = questions.map((q) => ({
    header: typeof q?.header === "string" ? q.header.trim().toLowerCase().normalize("NFC") : "",
    question: typeof q?.question === "string" ? q.question.trim().toLowerCase().normalize("NFC") : "",
    multiple: q?.multiple === true,
    // Preserve option order because fallback-first semantics depend on it.
    options: Array.isArray(q?.options) ? q.options.map((option) => ({
      label: typeof option === "string" ? option.trim().toLowerCase().normalize("NFC") : typeof option?.label === "string" ? option.label.trim().toLowerCase().normalize("NFC") : "",
      value: option && typeof option === "object" && typeof option.value === "string" ? option.value.trim().normalize("NFC") : ""
    })) : []
  }));
  return createHash("sha256").update(JSON.stringify(normalized)).digest("hex").slice(0, 24);
}

// src/session-scope.ts
function isAutomationSessionID(sessionID) {
  return typeof sessionID === "string" && /^ses_aut_/i.test(sessionID.trim());
}
function asRecord(value) {
  return value && typeof value === "object" ? value : null;
}
function unwrapSessionInfo(value) {
  const record = asRecord(value);
  if (!record) return null;
  const data = asRecord(record.data);
  if (data) return data;
  const info = asRecord(record.info);
  if (info) return info;
  return record;
}
function classifySessionScope(value) {
  const session = unwrapSessionInfo(value);
  const id = session?.id ?? session?.sessionID;
  if (!session || typeof id !== "string" || !id) {
    return "unknown";
  }
  if (isAutomationSessionID(id)) {
    return "automation";
  }
  const parentID = session.parentID ?? session.parentId;
  if (typeof parentID === "string") {
    if (isAutomationSessionID(parentID)) return "automation";
    return parentID.trim() ? "child" : "root";
  }
  if (parentID === void 0 || parentID === null) {
    return "root";
  }
  return "unknown";
}
function isEligibleSessionScope(scope, includeSubagents = false) {
  if (scope === "root") return true;
  if (includeSubagents && scope === "child") return true;
  return false;
}
function isEligibleSessionInfo(value, includeSubagents = false) {
  return isEligibleSessionScope(classifySessionScope(value), includeSubagents);
}
var MAX_ANCESTOR_DEPTH = 8;
async function resolveSessionLineage(value, getSession) {
  const scope = classifySessionScope(value);
  if (scope !== "child") return scope;
  let session = unwrapSessionInfo(value);
  const seen = /* @__PURE__ */ new Set();
  for (let depth = 0; depth < MAX_ANCESTOR_DEPTH; depth++) {
    const id = session.id ?? session.sessionID;
    const parentID = String(session.parentID ?? session.parentId);
    if (parentID === id) return "child";
    if (seen.has(parentID)) return "unknown";
    seen.add(id);
    let parent;
    try {
      parent = await getSession(parentID);
    } catch {
      return "unknown";
    }
    const parentScope = classifySessionScope(parent);
    if (parentScope === "root") return "child";
    if (parentScope !== "child") return parentScope;
    session = unwrapSessionInfo(parent);
  }
  return "unknown";
}

// src/bridge.ts
import { createHash as createHash2, randomUUID } from "node:crypto";
import { realpathSync } from "node:fs";
import { isAbsolute, resolve as resolvePath } from "node:path";
import { types } from "node:util";
var MESH_VERSION = 2;
var MESH_SYMBOL = Symbol.for("opencode.mesh.v2");
var LEGACY_COORDINATION_SYMBOL = Symbol.for("opencode.coordination.v1");
var LEGACY_HANDOFF_STATE_SYMBOL = Symbol.for("opencode.handoff.state.v1");
var MESH_METADATA_KEY = "opencode-mesh";
var MESH_REMEDIATION_MARKER = "[opencode-mesh remediation]";
var MESH_STATE_RPC_ID = "opencode-mesh.state";
var CLOSED_HANDOFF_TTL_MS = 10 * 6e4;
var MAX_BOUNDED_SESSIONS = 512;
var MAX_TOKENS_PER_SESSION = 128;
var MESH_STATE_RPC_DEFINITION = {
  id: MESH_STATE_RPC_ID,
  methods: {
    sessionState: {
      input: {
        type: "object",
        properties: {
          sessionID: { type: "string", minLength: 1, maxLength: 256 }
        },
        required: ["sessionID"],
        additionalProperties: false
      },
      output: {
        type: "object",
        properties: {
          waitingOnUser: { type: "boolean" },
          remediating: { type: "boolean" },
          blockingOwner: { type: "string" },
          blockingKind: { type: "string" },
          activeHandoffId: { type: "string" }
        },
        required: ["waitingOnUser", "remediating"],
        additionalProperties: false
      }
    },
    setInteractionLease: {
      input: {
        type: "object",
        properties: {
          sessionID: { type: "string", minLength: 1, maxLength: 256 },
          owner: { type: "string", minLength: 1, maxLength: 128 },
          active: { type: "boolean" },
          ttlMs: { type: "number" },
          reason: { type: "string", maxLength: 256 }
        },
        required: ["sessionID", "owner", "active"],
        additionalProperties: false
      },
      output: {
        type: "object",
        properties: {
          ok: { type: "boolean" }
        },
        required: ["ok"],
        additionalProperties: false
      }
    }
  },
  events: {
    updated: {
      schema: {
        type: "object",
        properties: {
          sessionID: { type: "string" },
          kind: { type: "string" }
        },
        required: ["sessionID", "kind"],
        additionalProperties: false
      }
    }
  }
};
var LEASE_PRIORITY = {
  user_interaction: 30,
  active_remediation: 20,
  orchestration_dispatch: 10
};
var DEFAULT_LEASE_TTL_MS = {
  user_interaction: 12e4,
  active_remediation: 45e3,
  orchestration_dispatch: 15e3
};
function isRecord(value) {
  return Boolean(
    value && typeof value === "object" && !Array.isArray(value) && !types.isProxy(value)
  );
}
function ownData(obj, key) {
  if (!isRecord(obj)) return void 0;
  const desc = Object.getOwnPropertyDescriptor(obj, key);
  return desc && "value" in desc ? desc.value : void 0;
}
function canonicalMeshDirectory(directory) {
  if (typeof directory !== "string" || !directory.trim() || directory.includes("\0")) {
    return "*";
  }
  const trimmed = directory.trim();
  if (!isAbsolute(trimmed)) return "*";
  try {
    return realpathSync(trimmed);
  } catch {
    try {
      return resolvePath(trimmed);
    } catch {
      return "*";
    }
  }
}
function setBoundedMap(map, key, value, max = MAX_BOUNDED_SESSIONS) {
  if (map.has(key)) map.delete(key);
  map.set(key, value);
  while (map.size > max) {
    const oldest = map.keys().next().value;
    if (oldest === void 0) break;
    map.delete(oldest);
  }
}
function getMeshState() {
  const g = globalThis;
  let state = g[MESH_SYMBOL];
  if (!state || typeof state !== "object") {
    state = {
      version: MESH_VERSION,
      peersByKey: /* @__PURE__ */ new Map(),
      provenanceBySession: /* @__PURE__ */ new Map(),
      leasesBySession: /* @__PURE__ */ new Map(),
      interventionsBySession: /* @__PURE__ */ new Map(),
      roleResolversByKey: /* @__PURE__ */ new Map(),
      skillProvidersByKey: /* @__PURE__ */ new Map(),
      promptSkillClaims: /* @__PURE__ */ new Map(),
      rpcHostsByDir: /* @__PURE__ */ new Map(),
      remoteInteractionLeases: /* @__PURE__ */ new Map()
    };
    g[MESH_SYMBOL] = state;
  }
  if (typeof state.version !== "number" || state.version < MESH_VERSION) {
    state.version = MESH_VERSION;
  }
  if (!(state.peersByKey instanceof Map)) state.peersByKey = /* @__PURE__ */ new Map();
  if (!(state.provenanceBySession instanceof Map)) state.provenanceBySession = /* @__PURE__ */ new Map();
  if (!(state.leasesBySession instanceof Map)) state.leasesBySession = /* @__PURE__ */ new Map();
  if (!(state.interventionsBySession instanceof Map)) state.interventionsBySession = /* @__PURE__ */ new Map();
  if (!(state.roleResolversByKey instanceof Map)) state.roleResolversByKey = /* @__PURE__ */ new Map();
  if (!(state.skillProvidersByKey instanceof Map)) state.skillProvidersByKey = /* @__PURE__ */ new Map();
  if (!(state.promptSkillClaims instanceof Map)) state.promptSkillClaims = /* @__PURE__ */ new Map();
  if (!(state.rpcHostsByDir instanceof Map)) state.rpcHostsByDir = /* @__PURE__ */ new Map();
  if (!(state.remoteInteractionLeases instanceof Map)) state.remoteInteractionLeases = /* @__PURE__ */ new Map();
  return state;
}
function getLegacyHandoffState() {
  const g = globalThis;
  let state = g[LEGACY_HANDOFF_STATE_SYMBOL];
  if (!state || typeof state !== "object") {
    state = {
      activeHandoffsBySession: /* @__PURE__ */ new Map(),
      closedHandoffIds: /* @__PURE__ */ new Map()
    };
    g[LEGACY_HANDOFF_STATE_SYMBOL] = state;
  }
  if (!(state.activeHandoffsBySession instanceof Map)) {
    state.activeHandoffsBySession = /* @__PURE__ */ new Map();
  }
  if (!(state.closedHandoffIds instanceof Map)) {
    state.closedHandoffIds = /* @__PURE__ */ new Map();
  }
  if (state.consumedHandoffIds instanceof Set && state.consumedHandoffIds.size > 0) {
    const now = Date.now();
    for (const id of state.consumedHandoffIds) {
      state.closedHandoffIds.set(id, now);
    }
    state.consumedHandoffIds.clear();
  }
  return state;
}
var SYNTHETIC_MESH_KINDS = [
  "remediation",
  "visible",
  "handoff",
  "wake",
  "delegation"
];
function stampMeshMetadata(sessionID, options, base = {}) {
  const state = getMeshState();
  const token = randomUUID();
  const sID = String(sessionID || "global");
  const isSynthetic = options.synthetic ?? (options.kind === "remediation" || options.kind === "visible" || options.kind === "handoff" || options.kind === "wake" || options.kind === "delegation");
  let sessionTokens = state.provenanceBySession.get(sID);
  if (!sessionTokens) {
    sessionTokens = /* @__PURE__ */ new Map();
    setBoundedMap(state.provenanceBySession, sID, sessionTokens, MAX_BOUNDED_SESSIONS);
  } else {
    setBoundedMap(state.provenanceBySession, sID, sessionTokens, MAX_BOUNDED_SESSIONS);
  }
  setBoundedMap(
    sessionTokens,
    token,
    { owner: options.owner, kind: options.kind, synthetic: isSynthetic, createdAt: Date.now() },
    MAX_TOKENS_PER_SESSION
  );
  const isProtected = options.protected ?? (options.kind === "remediation" || options.kind === "handoff" || options.kind === "task-contract" || options.kind === "skill-injection");
  const envelope = {
    v: 2,
    owner: options.owner,
    kind: options.kind,
    token,
    ...options.synthetic === false ? { synthetic: false } : isSynthetic ? { synthetic: true } : {},
    ...isProtected ? { protected: true } : {},
    ...options.sanitizedBy?.length ? { sanitizedBy: [...options.sanitizedBy] } : {},
    ...options.boundedBy ? { boundedBy: options.boundedBy } : {},
    ...options.taskID ? { taskID: options.taskID } : {},
    ...options.requiredSkills?.length ? { requiredSkills: [...options.requiredSkills] } : {}
  };
  const out = {
    ...base,
    [MESH_METADATA_KEY]: envelope
  };
  if (isSynthetic) {
    out.synthetic = true;
  }
  if (options.owner === "opencode-guardian" || options.legacyGuardian) {
    out["opencode-guardian"] = true;
    out["opencode-guardian-provenance"] = token;
    out["opencode-guardian-kind"] = options.kind === "visible" ? "visible" : "remediation";
  }
  if (options.owner === "opencode-smart-questions") {
    out["opencode-smart-questions"] = true;
  }
  if (options.owner === "opencode-hi") {
    out["opencode-hi"] = true;
  }
  if (options.requiredSkills?.length || options.taskID) {
    const existingLazy = isRecord(base.lazySkill) ? base.lazySkill : {};
    out.lazySkill = {
      ...existingLazy,
      ...options.taskID ? { taskId: options.taskID } : {},
      ...options.requiredSkills?.length ? { requiredSkills: [...options.requiredSkills] } : {}
    };
  }
  return out;
}
function extractMetadataRecord(value) {
  if (!isRecord(value)) return void 0;
  const meta = ownData(value, "metadata");
  if (isRecord(meta) && Object.keys(meta).length > 0) return meta;
  const prompt = ownData(value, "prompt");
  const promptMeta = ownData(prompt, "metadata");
  if (isRecord(promptMeta) && Object.keys(promptMeta).length > 0) {
    return promptMeta;
  }
  const info = ownData(value, "info");
  const infoMeta = ownData(info, "metadata");
  if (isRecord(infoMeta) && Object.keys(infoMeta).length > 0) {
    return infoMeta;
  }
  const payload = ownData(value, "payload");
  const payloadMeta = ownData(payload, "metadata");
  if (isRecord(payloadMeta) && Object.keys(payloadMeta).length > 0) {
    return payloadMeta;
  }
  const state = ownData(value, "state");
  const stateMeta = ownData(state, "metadata");
  if (isRecord(stateMeta) && Object.keys(stateMeta).length > 0) {
    return stateMeta;
  }
  if (isRecord(meta)) return meta;
  if (isRecord(promptMeta)) return promptMeta;
  if (isRecord(infoMeta)) return infoMeta;
  if (isRecord(payloadMeta)) return payloadMeta;
  if (isRecord(stateMeta)) return stateMeta;
  if (isRecord(ownData(value, MESH_METADATA_KEY)) || ownData(value, "opencode-guardian") === true || ownData(value, "opencode-smart-questions") === true || ownData(value, "opencode-hi") === true || typeof ownData(value, "hi-internal") === "string" || typeof ownData(value, "hi-message") === "string") {
    return value;
  }
  return void 0;
}
function verifyMeshMetadata(sessionID, valueOrMetadata, expectedKind, expectedOwner) {
  if (!sessionID) return false;
  const meta = extractMetadataRecord(valueOrMetadata);
  if (!meta) return false;
  const state = getMeshState();
  const sessionTokens = state.provenanceBySession.get(sessionID);
  const globalTokens = sessionID !== "global" ? state.provenanceBySession.get("global") : void 0;
  if (!sessionTokens && !globalTokens) return false;
  const meshEnv = isRecord(meta[MESH_METADATA_KEY]) ? meta[MESH_METADATA_KEY] : void 0;
  const primaryToken = typeof meshEnv?.token === "string" ? meshEnv.token : void 0;
  const legacyToken = typeof meta["opencode-guardian-provenance"] === "string" ? meta["opencode-guardian-provenance"] : void 0;
  if (!primaryToken && !legacyToken) return false;
  const record = (primaryToken ? sessionTokens?.get(primaryToken) ?? globalTokens?.get(primaryToken) : void 0) ?? (legacyToken ? sessionTokens?.get(legacyToken) ?? globalTokens?.get(legacyToken) : void 0);
  if (!record) return false;
  if (meshEnv) {
    if (typeof meshEnv.owner === "string" && meshEnv.owner !== record.owner) return false;
    if (typeof meshEnv.kind === "string" && meshEnv.kind !== record.kind) return false;
  }
  if (expectedOwner && record.owner !== expectedOwner) return false;
  if (expectedKind) {
    const allowed = Array.isArray(expectedKind) ? expectedKind : [expectedKind];
    if (!allowed.includes(record.kind)) return false;
  }
  return true;
}
function isTrustedMeshMessage(value, sessionID, expectedKind) {
  if (!isRecord(value)) return false;
  const effectiveExpectedKind = expectedKind ?? SYNTHETIC_MESH_KINDS;
  const meta = extractMetadataRecord(value);
  const meshEnv = isRecord(meta?.[MESH_METADATA_KEY]) ? meta[MESH_METADATA_KEY] : void 0;
  if (sessionID && verifyMeshMetadata(sessionID, value, effectiveExpectedKind)) {
    if (expectedKind === void 0 && meshEnv?.synthetic === false) {
      return false;
    }
    return true;
  }
  const isHostSynthetic = value.type === "synthetic" || value.synthetic === true || value.ignored === true || meta?.synthetic === true || meta?.internal === true || meta?.autoContinue === true || typeof meta?.["hi-internal"] === "string" || typeof meta?.["hi-message"] === "string";
  if (meshEnv && typeof meshEnv.token === "string" && meshEnv.token.length > 0 && isHostSynthetic && (expectedKind !== void 0 || meshEnv.synthetic !== false)) {
    const allowed = Array.isArray(effectiveExpectedKind) ? effectiveExpectedKind : [effectiveExpectedKind];
    if (typeof meshEnv.kind !== "string" || !allowed.includes(meshEnv.kind)) {
      return false;
    }
    return true;
  }
  if (isHostSynthetic && (meta?.["opencode-guardian"] === true || meta?.["opencode-smart-questions"] === true || meta?.["opencode-hi"] === true || isRecord(meta?.hi))) {
    return true;
  }
  const parts = Array.isArray(value.parts) ? value.parts : Array.isArray(value.content) ? value.content : void 0;
  if (parts?.some((part) => isTrustedMeshMessage(part, sessionID, expectedKind))) {
    return true;
  }
  if (isRecord(value.prompt) && isTrustedMeshMessage(value.prompt, sessionID, expectedKind)) {
    return true;
  }
  if (isRecord(value.message)) {
    return isTrustedMeshMessage(value.message, sessionID, expectedKind);
  }
  return false;
}
function forgetMeshSession(sessionID) {
  if (!sessionID) return;
  const state = getMeshState();
  state.provenanceBySession.delete(sessionID);
  state.leasesBySession.delete(sessionID);
  state.interventionsBySession.delete(sessionID);
  for (const key of state.promptSkillClaims.keys()) {
    if (key.startsWith(`${sessionID}::`)) {
      state.promptSkillClaims.delete(key);
    }
  }
  for (const [key, release] of state.remoteInteractionLeases) {
    if (key.includes(`::${sessionID}::`)) {
      state.remoteInteractionLeases.delete(key);
      try {
        release();
      } catch {
      }
    }
  }
  clearActiveMeshHandoff(sessionID);
  for (const peer of state.peersByKey.values()) {
    if (peer.count <= 0 || !(peer.onSessionForgets instanceof Set)) continue;
    for (const cb of peer.onSessionForgets) {
      try {
        cb(sessionID);
      } catch {
      }
    }
  }
}
function pruneExpiredLeases(state, sessionID, now = Date.now()) {
  const leases = state.leasesBySession.get(sessionID);
  if (!leases) return void 0;
  for (const [key, lease] of leases) {
    if (lease.expiresAt <= now) {
      leases.delete(key);
    }
  }
  if (leases.size === 0) {
    state.leasesBySession.delete(sessionID);
    return void 0;
  }
  return leases;
}
function acquireSessionLease(input) {
  const sID = String(input.sessionID ?? "");
  if (!sID) return () => {
  };
  const state = getMeshState();
  const now = Date.now();
  const ttl = typeof input.ttlMs === "number" && Number.isFinite(input.ttlMs) && input.ttlMs > 0 ? input.ttlMs : DEFAULT_LEASE_TTL_MS[input.kind];
  let leases = pruneExpiredLeases(state, sID, now);
  if (!leases) {
    leases = /* @__PURE__ */ new Map();
    setBoundedMap(state.leasesBySession, sID, leases, MAX_BOUNDED_SESSIONS);
  }
  const key = `${input.owner}::${input.kind}`;
  const lease = {
    sessionID: sID,
    owner: input.owner,
    kind: input.kind,
    priority: LEASE_PRIORITY[input.kind],
    acquiredAt: now,
    expiresAt: now + ttl,
    ...input.reason ? { reason: input.reason } : {}
  };
  leases.set(key, lease);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const current = state.leasesBySession.get(sID);
    if (!current) return;
    if (current.get(key) === lease) {
      current.delete(key);
    }
    if (current.size === 0) {
      state.leasesBySession.delete(sID);
    }
  };
}
function clearActiveMeshHandoff(sessionID) {
  const sID = String(sessionID ?? "");
  if (!sID) return;
  getLegacyHandoffState().activeHandoffsBySession.delete(sID);
}
async function callMeshRpc(input) {
  if (typeof input.rpcGetter !== "function") return void 0;
  const timeoutMs = input.timeoutMs ?? 1200;
  let timer;
  try {
    const client = input.rpcGetter(input.contract);
    const fn = client?.[input.method];
    if (typeof fn !== "function") return void 0;
    const callOptions = {};
    if (input.directory) callOptions.location = { directory: input.directory };
    if (input.signal) callOptions.signal = input.signal;
    const result = await Promise.race([
      Promise.resolve().then(
        () => fn(input.payload, callOptions)
      ),
      new Promise((resolve) => {
        timer = setTimeout(() => resolve(void 0), timeoutMs);
      })
    ]);
    return result;
  } catch {
    return void 0;
  } finally {
    if (timer !== void 0) clearTimeout(timer);
  }
}

// src/handoff.ts
var OPENCODE_HANDOFF_HEADER = "[OPENCODE_HANDOFF:v1]";
var GUARDIAN_REMEDIATION_MARKER = "[opencode-guardian remediation]";
var GUARDIAN_PROVENANCE_KEY = "opencode-guardian";
var GUARDIAN_PROVENANCE_TOKEN_KEY = "opencode-guardian-provenance";
var GUARDIAN_KIND_KEY = "opencode-guardian-kind";
var DEFAULT_HANDOFF_TTL_MS = 12e4;
var CLOSED_HANDOFF_TTL_MS2 = 10 * 6e4;
var MAX_CLOSED_HANDOFF_IDS = 512;
var MAX_ACTIVE_HANDOFFS = 512;
var COORDINATION_SYMBOL = Symbol.for("opencode.coordination.v1");
function isRecord2(value) {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}
function guardianMetadata(value) {
  if (!isRecord2(value)) return void 0;
  const direct = isRecord2(value.metadata) ? value.metadata : void 0;
  const payloadMeta = isRecord2(value.payload) && isRecord2(value.payload.metadata) ? value.payload.metadata : void 0;
  const infoMeta = isRecord2(value.info) && isRecord2(value.info.metadata) ? value.info.metadata : void 0;
  const promptMeta = isRecord2(value.prompt) && isRecord2(value.prompt.metadata) ? value.prompt.metadata : void 0;
  const stateMeta = isRecord2(value.state) && isRecord2(value.state.metadata) ? value.state.metadata : void 0;
  if (direct || payloadMeta || infoMeta || promptMeta || stateMeta) {
    return {
      ...stateMeta,
      ...promptMeta,
      ...infoMeta,
      ...payloadMeta,
      ...direct
    };
  }
  if (isRecord2(value["opencode-mesh"]) || value[GUARDIAN_PROVENANCE_KEY] === true || value["opencode-smart-questions"] === true || value["opencode-hi"] === true || typeof value["hi-internal"] === "string" || typeof value["hi-message"] === "string") {
    return value;
  }
  return void 0;
}
function hasGuardianMetadata(value, expectedKind) {
  const metadata = guardianMetadata(value);
  if (metadata?.[GUARDIAN_PROVENANCE_KEY] !== true) return false;
  const token = metadata[GUARDIAN_PROVENANCE_TOKEN_KEY];
  const kind = metadata[GUARDIAN_KIND_KEY];
  if (token !== void 0 || kind !== void 0) {
    if (typeof token !== "string" || token.length === 0) return false;
    if (kind !== "remediation" && kind !== "visible") return false;
    if (expectedKind && kind !== expectedKind) return false;
    return true;
  }
  return expectedKind !== "visible";
}
function isGuardianOwnedNonHumanMessage(value) {
  if (!isRecord2(value)) return false;
  const kind = guardianMetadata(value)?.[GUARDIAN_KIND_KEY];
  if (hasGuardianMetadata(value) && (value.type === "synthetic" || value.synthetic === true || value.ignored === true || kind === "remediation" || kind === "visible" || guardianMetadata(value)?.[GUARDIAN_PROVENANCE_KEY] === true)) {
    return true;
  }
  const parts = messageParts(value);
  if (parts?.some((part) => {
    if (!isRecord2(part) || !hasGuardianMetadata(part)) return false;
    const partKind = guardianMetadata(part)?.[GUARDIAN_KIND_KEY];
    return part.synthetic === true || part.ignored === true || partKind === "remediation" || partKind === "visible" || guardianMetadata(part)?.[GUARDIAN_PROVENANCE_KEY] === true;
  })) {
    return true;
  }
  return isRecord2(value.message) ? isGuardianOwnedNonHumanMessage(value.message) : false;
}
function isInternalNonHumanPart(part, sessionID) {
  if (!isRecord2(part)) return false;
  if (isTrustedMeshMessage(part, sessionID)) return true;
  const meta = guardianMetadata(part);
  if (part.type === "synthetic" || part.synthetic === true || part.ignored === true || meta?.["opencode-smart-questions"] === true || meta?.[GUARDIAN_PROVENANCE_KEY] === true || meta?.["opencode-hi"] === true || isRecord2(meta?.hi) || typeof meta?.["hi-internal"] === "string" || typeof meta?.["hi-message"] === "string") {
    return true;
  }
  return isRecord2(part.prompt) ? isInternalNonHumanPart(part.prompt, sessionID) : false;
}
function isInternalNonHumanMessage(value, sessionID) {
  if (!isRecord2(value)) return false;
  if (isTrustedMeshMessage(value, sessionID)) return true;
  if (isGuardianOwnedNonHumanMessage(value)) return true;
  const meta = guardianMetadata(value);
  if (value.type === "synthetic" || value.synthetic === true || value.ignored === true || meta?.["opencode-smart-questions"] === true || meta?.[GUARDIAN_PROVENANCE_KEY] === true || meta?.["opencode-hi"] === true || isRecord2(meta?.hi) || typeof meta?.["hi-internal"] === "string" || typeof meta?.["hi-message"] === "string") {
    return true;
  }
  const parts = messageParts(value);
  if (parts?.some((part) => isInternalNonHumanPart(part, sessionID))) {
    return true;
  }
  if (isRecord2(value.prompt) && isInternalNonHumanMessage(value.prompt, sessionID)) {
    return true;
  }
  if (isRecord2(value.info) && isInternalNonHumanMessage(value.info, sessionID)) {
    return true;
  }
  return isRecord2(value.message) ? isInternalNonHumanMessage(value.message, sessionID) : false;
}
function messageRole(value) {
  if (!isRecord2(value)) return void 0;
  if (typeof value.role === "string") return value.role;
  if (typeof value.type === "string" && value.type === "user") return "user";
  if (isRecord2(value.info) && typeof value.info.role === "string") {
    return value.info.role;
  }
  if (isRecord2(value.message)) {
    return messageRole(value.message);
  }
  return void 0;
}
function messageParts(value) {
  if (!isRecord2(value)) return void 0;
  if (Array.isArray(value.parts)) return value.parts;
  if (Array.isArray(value.content)) return value.content;
  if (isRecord2(value.prompt)) {
    const promptParts = messageParts(value.prompt);
    if (promptParts) return promptParts;
  }
  if (isRecord2(value.message)) return messageParts(value.message);
  return void 0;
}
function messageTextCandidates(value) {
  if (!isRecord2(value)) return [];
  const out = [];
  if (typeof value.text === "string") out.push(value.text);
  if (typeof value.content === "string") out.push(value.content);
  if (isRecord2(value.payload) && typeof value.payload.text === "string") {
    out.push(value.payload.text);
  }
  const parts = messageParts(value);
  if (parts) {
    for (const part of parts) {
      if (isRecord2(part) && typeof part.text === "string") {
        out.push(part.text);
      }
    }
  }
  if (isRecord2(value.prompt)) {
    out.push(...messageTextCandidates(value.prompt));
  }
  if (isRecord2(value.message)) {
    out.push(...messageTextCandidates(value.message));
  }
  return out;
}
var SQ_COUNT_SYMBOL = Symbol.for("opencode.coordination.sq.count.v1");
function parseOpenCodeHandoff(text, options) {
  if (typeof text !== "string" || !text.includes(OPENCODE_HANDOFF_HEADER)) return null;
  const requireMarker = typeof options === "boolean" ? options : Boolean(options?.requireRemediationMarker);
  if (requireMarker && !text.includes(GUARDIAN_REMEDIATION_MARKER) && !text.includes(MESH_REMEDIATION_MARKER)) {
    return null;
  }
  const match = /\[OPENCODE_HANDOFF:v1\]\s*([\s\S]*?)(?:\n\n|\r\n\r\n|$)/.exec(text);
  if (!match || !match[1]) return null;
  const lines = match[1].split(/\r?\n/);
  const map = /* @__PURE__ */ new Map();
  for (const line of lines) {
    const eq = line.indexOf("=");
    if (eq > 0) {
      map.set(line.slice(0, eq).trim().toLowerCase(), line.slice(eq + 1).trim());
    }
  }
  const source = map.get("source")?.toLowerCase();
  const action = map.get("action");
  const kind = map.get("kind");
  const autoSelect = map.get("auto_select");
  const handoffId = map.get("handoff_id");
  if (!source || !/^[a-z0-9][a-z0-9._-]{0,63}$/i.test(source) || action !== "question_required" || !handoffId) {
    return null;
  }
  if (kind !== "clarification" && kind !== "choice" && kind !== "approval") {
    return null;
  }
  if (autoSelect !== "allowed" && autoSelect !== "forbidden") {
    return null;
  }
  return {
    version: "v1",
    source,
    action: "question_required",
    kind,
    autoSelect,
    handoffId
  };
}
function isSyntheticCarrier(value) {
  if (!isRecord2(value)) return false;
  const meta = guardianMetadata(value);
  const meshEnv = isRecord2(meta?.["opencode-mesh"]) ? meta["opencode-mesh"] : void 0;
  const info = isRecord2(value.info) ? value.info : void 0;
  const prompt = isRecord2(value.prompt) ? value.prompt : void 0;
  return value.type === "synthetic" || value.synthetic === true || value.ignored === true || info?.type === "synthetic" || info?.synthetic === true || info?.ignored === true || prompt?.type === "synthetic" || prompt?.synthetic === true || prompt?.ignored === true || meta?.synthetic === true || meta?.internal === true || meta?.autoContinue === true || meshEnv?.synthetic === true || typeof meta?.["hi-internal"] === "string" || typeof meta?.["hi-message"] === "string";
}
function hasMeshHandoffProvenance(value, parentSynthetic = false, sessionID) {
  if (!isRecord2(value)) return false;
  const meta = guardianMetadata(value);
  if (!meta) return false;
  if (meta[GUARDIAN_PROVENANCE_KEY] === true) return false;
  const meshEnv = isRecord2(meta["opencode-mesh"]) ? meta["opencode-mesh"] : void 0;
  if (meshEnv?.owner === "opencode-guardian") return false;
  if (meshEnv?.synthetic === false) return false;
  if (sessionID && verifyMeshMetadata(sessionID, meta, ["remediation", "handoff"])) {
    return true;
  }
  if (!parentSynthetic && !isSyntheticCarrier(value)) return false;
  if (meshEnv && typeof meshEnv.token === "string" && meshEnv.token.length > 0) {
    return meshEnv.kind === "remediation" || meshEnv.kind === "handoff";
  }
  return meta["opencode-hi"] === true || isRecord2(meta.hi) || typeof meta["hi-internal"] === "string" || typeof meta["hi-message"] === "string";
}
function extractHandoffFromParts(parts, options) {
  if (!Array.isArray(parts)) return null;
  const requireMarker = typeof options === "boolean" ? options : options?.requireRemediationMarker ?? true;
  const requireProvenance = typeof options === "boolean" ? true : options?.requireGuardianProvenance ?? true;
  const parentMeshProvenance = typeof options === "object" ? Boolean(options?.parentMeshProvenance) : false;
  const sessionID = typeof options === "object" ? options?.sessionID : void 0;
  for (const part of parts) {
    if (!isRecord2(part) || typeof part.text !== "string") continue;
    const isMeshPart = parentMeshProvenance || hasMeshHandoffProvenance(part, false, sessionID);
    if (requireProvenance && !hasGuardianMetadata(part, "remediation") && !isMeshPart) continue;
    if (requireProvenance && !isMeshPart && part.synthetic !== true && part.ignored !== true && guardianMetadata(part)?.[GUARDIAN_KIND_KEY] !== "remediation") {
      continue;
    }
    const parsed = parseOpenCodeHandoff(part.text, false);
    if (!parsed || typeof parsed !== "object" || !("version" in parsed)) {
      continue;
    }
    const hasMarker = part.text.includes(GUARDIAN_REMEDIATION_MARKER) || part.text.includes(MESH_REMEDIATION_MARKER);
    if (requireMarker && !hasMarker && !(isMeshPart && parsed.source !== "guardian")) {
      continue;
    }
    return parsed;
  }
  return null;
}
function extractTrustedGuardianHandoff(source, sessionID) {
  if (!isRecord2(source)) return null;
  const message = isRecord2(source.message) ? source.message : void 0;
  const prompt = isRecord2(source.prompt) ? source.prompt : void 0;
  const syntheticCarrier = isSyntheticCarrier(source) || isSyntheticCarrier(message) || isSyntheticCarrier(prompt);
  const directProvenance = hasGuardianMetadata(source, "remediation") || hasGuardianMetadata(source.info, "remediation") || hasGuardianMetadata(prompt, "remediation") || hasGuardianMetadata(message, "remediation") || (message ? hasGuardianMetadata(message.info, "remediation") : false);
  const meshProvenance = hasMeshHandoffProvenance(source, syntheticCarrier, sessionID) || hasMeshHandoffProvenance(source.info, syntheticCarrier, sessionID) || hasMeshHandoffProvenance(prompt, syntheticCarrier, sessionID) || hasMeshHandoffProvenance(message, syntheticCarrier, sessionID) || (message ? hasMeshHandoffProvenance(message.info, syntheticCarrier, sessionID) : false);
  const parts = messageParts(source);
  if (parts) {
    const fromParts = extractHandoffFromParts(parts, {
      requireRemediationMarker: true,
      requireGuardianProvenance: !(directProvenance || meshProvenance),
      parentMeshProvenance: meshProvenance && !directProvenance,
      sessionID
    });
    if (fromParts && typeof fromParts === "object" && "version" in fromParts) {
      return fromParts;
    }
  }
  if (directProvenance && isGuardianOwnedNonHumanMessage(source) || meshProvenance) {
    for (const text of messageTextCandidates(source)) {
      const parsed = parseOpenCodeHandoff(text, false);
      if (!parsed || typeof parsed !== "object" || !("version" in parsed)) {
        continue;
      }
      const hasMarker = text.includes(GUARDIAN_REMEDIATION_MARKER) || text.includes(MESH_REMEDIATION_MARKER);
      if (!hasMarker && !(meshProvenance && parsed.source !== "guardian")) {
        continue;
      }
      return parsed;
    }
  }
  return null;
}
function extractCurrentTurnGuardianHandoff(messages, sessionID) {
  if (!Array.isArray(messages)) return null;
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i];
    const handoff = extractTrustedGuardianHandoff(message, sessionID);
    if (handoff) {
      return handoff;
    }
    if (messageRole(message) === "user" && !isInternalNonHumanMessage(message, sessionID)) {
      return null;
    }
  }
  return null;
}
var HANDOFF_STATE_SYMBOL = Symbol.for("opencode.handoff.state.v1");
function getHandoffState() {
  const g = globalThis;
  let state = g[HANDOFF_STATE_SYMBOL];
  if (!state) {
    state = {
      activeHandoffsBySession: /* @__PURE__ */ new Map(),
      closedHandoffIds: /* @__PURE__ */ new Map(),
      remediatedFormsById: /* @__PURE__ */ new Map()
    };
    g[HANDOFF_STATE_SYMBOL] = state;
  }
  if (!(state.activeHandoffsBySession instanceof Map)) {
    state.activeHandoffsBySession = /* @__PURE__ */ new Map();
  }
  if (!(state.closedHandoffIds instanceof Map)) {
    state.closedHandoffIds = /* @__PURE__ */ new Map();
  }
  if (!(state.remediatedFormsById instanceof Map)) {
    state.remediatedFormsById = /* @__PURE__ */ new Map();
  }
  if (!(state.expiredHandoffIds instanceof Set)) {
    state.expiredHandoffIds = /* @__PURE__ */ new Set();
  }
  if (state.consumedHandoffIds instanceof Set && state.consumedHandoffIds.size > 0) {
    const now = Date.now();
    for (const id of state.consumedHandoffIds) {
      state.closedHandoffIds.set(id, now);
    }
    state.consumedHandoffIds.clear();
  }
  return state;
}
function pruneClosedHandoffs(state, now = Date.now()) {
  for (const [handoffId, closedAt] of state.closedHandoffIds) {
    if (now - closedAt > CLOSED_HANDOFF_TTL_MS2) {
      state.closedHandoffIds.delete(handoffId);
    }
  }
  while (state.closedHandoffIds.size > MAX_CLOSED_HANDOFF_IDS) {
    const oldest = state.closedHandoffIds.keys().next().value;
    if (!oldest) break;
    state.closedHandoffIds.delete(oldest);
  }
}
function closeHandoffId(state, handoffId, now = Date.now(), expired = false) {
  pruneClosedHandoffs(state, now);
  state.closedHandoffIds.delete(handoffId);
  state.closedHandoffIds.set(handoffId, now);
  pruneClosedHandoffs(state, now);
  const expiredIds = state.expiredHandoffIds;
  expiredIds.delete(handoffId);
  if (!expired) return;
  expiredIds.add(handoffId);
  while (expiredIds.size > MAX_CLOSED_HANDOFF_IDS) {
    expiredIds.delete(expiredIds.values().next().value);
  }
}
function isHandoffExpired(handoffId) {
  return getHandoffState().expiredHandoffIds.has(handoffId);
}
function boundActiveHandoffs(state, now = Date.now()) {
  while (state.activeHandoffsBySession.size > MAX_ACTIVE_HANDOFFS) {
    const oldestSessionID = state.activeHandoffsBySession.keys().next().value;
    if (!oldestSessionID) break;
    const oldest = state.activeHandoffsBySession.get(oldestSessionID);
    state.activeHandoffsBySession.delete(oldestSessionID);
    if (oldest?.handoff.handoffId) {
      closeHandoffId(state, oldest.handoff.handoffId, now, true);
    }
  }
}
function setActiveHandoff(sessionID, handoff, timestamp) {
  const sID = String(sessionID ?? "");
  const h = handoff;
  if (!sID || !h?.handoffId) return false;
  const state = getHandoffState();
  pruneClosedHandoffs(state);
  if (state.closedHandoffIds.has(h.handoffId)) {
    return false;
  }
  state.activeHandoffsBySession.delete(sID);
  state.activeHandoffsBySession.set(sID, {
    handoff: h,
    createdAt: typeof timestamp === "number" ? timestamp : Date.now()
  });
  boundActiveHandoffs(state);
  return true;
}
function getActiveHandoff(sessionID, maxAgeMs = DEFAULT_HANDOFF_TTL_MS) {
  const sID = String(sessionID ?? "");
  if (!sID) return void 0;
  const state = getHandoffState();
  pruneClosedHandoffs(state);
  const entry = state.activeHandoffsBySession.get(sID);
  if (!entry) return void 0;
  const age = Date.now() - entry.createdAt;
  if (age > maxAgeMs) {
    state.activeHandoffsBySession.delete(sID);
    closeHandoffId(state, entry.handoff.handoffId, Date.now(), true);
    return void 0;
  }
  return entry.handoff;
}
function consumeActiveHandoff(sessionID) {
  const sID = String(sessionID ?? "");
  if (!sID) return void 0;
  const state = getHandoffState();
  const entry = state.activeHandoffsBySession.get(sID);
  if (!entry) return void 0;
  closeHandoffId(state, entry.handoff.handoffId);
  state.activeHandoffsBySession.delete(sID);
  return entry.handoff;
}
function invalidateActiveHandoff(sessionID) {
  const sID = String(sessionID ?? "");
  if (!sID) return void 0;
  const state = getHandoffState();
  const entry = state.activeHandoffsBySession.get(sID);
  if (!entry) return void 0;
  closeHandoffId(state, entry.handoff.handoffId);
  state.activeHandoffsBySession.delete(sID);
  return entry.handoff;
}
function clearActiveHandoff(sessionID) {
  const sID = String(sessionID ?? "");
  if (!sID) return;
  getHandoffState().activeHandoffsBySession.delete(sID);
}
function markFormRemediated(formID, sessionID) {
  if (!formID || !sessionID) return;
  const map = getHandoffState().remediatedFormsById;
  if (map.has(formID)) map.delete(formID);
  map.set(formID, sessionID);
  while (map.size > MAX_ACTIVE_HANDOFFS) {
    const oldest = map.keys().next().value;
    if (!oldest) break;
    map.delete(oldest);
  }
}
function unmarkFormRemediated(formID) {
  if (!formID) return;
  getHandoffState().remediatedFormsById?.delete(formID);
}

// src/rpc.ts
var SMART_QUESTIONS_RPC_ID = "opencode-smart-questions";
var ID_SCHEMA = { type: "string", minLength: 1, maxLength: 256 };
var COUNT_SCHEMA = { type: "integer", minimum: 0 };
var CANCEL_REASON_SCHEMA = { type: "string", enum: ["keypress", "paste", "gui", "command"] };
var DECISION_SCHEMA = {
  type: "object",
  properties: {
    status: { type: "string", enum: ["auto", "manual", "unclassified", "unsupported"] },
    recommended: { type: "array", items: { type: "string" } },
    reason: { type: "string" }
  },
  required: ["status", "recommended"],
  additionalProperties: false
};
var CHOICE_SCHEMA = {
  type: "object",
  properties: {
    question: { type: "string" },
    labels: { type: "array", items: { type: "string" } },
    description: { type: "string" }
  },
  required: ["question", "labels"],
  additionalProperties: false
};
var REASON_CODE_SCHEMA = { type: "string", maxLength: 128 };
var DECISION_HISTORY_SCHEMA = {
  type: "object",
  properties: {
    formID: ID_SCHEMA,
    sessionID: ID_SCHEMA,
    status: { type: "string" },
    reasonCode: REASON_CODE_SCHEMA,
    timestamp: { type: "number", minimum: 0 }
  },
  required: ["formID", "sessionID", "status", "timestamp"],
  additionalProperties: false
};
var FORM_STATE_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string", maxLength: 200 },
    choices: { type: "array", items: CHOICE_SCHEMA },
    agentName: { type: "string", maxLength: 128 },
    reasonCode: REASON_CODE_SCHEMA,
    sessionID: ID_SCHEMA,
    formID: ID_SCHEMA,
    generation: COUNT_SCHEMA,
    phase: {
      type: "string",
      enum: [
        "evaluating",
        "countdown",
        "submitting",
        "manual",
        "unclassified",
        "cancelled",
        "replied",
        "error"
      ]
    },
    decision: DECISION_SCHEMA,
    timeoutMs: { type: "number", minimum: 0 },
    deadlineAt: { type: "number", minimum: 0 },
    remainingMs: { type: "number", minimum: 0 },
    cancelReason: CANCEL_REASON_SCHEMA,
    errorCode: { type: "string" }
  },
  required: ["sessionID", "formID", "generation", "phase"],
  additionalProperties: false
};
var SESSION_SNAPSHOT_SCHEMA = {
  type: "object",
  properties: {
    engineID: ID_SCHEMA,
    sessionID: ID_SCHEMA,
    revision: COUNT_SCHEMA,
    state: { anyOf: [FORM_STATE_SCHEMA, { type: "null" }] }
  },
  required: ["engineID", "sessionID", "revision", "state"],
  additionalProperties: false
};
var SMART_QUESTIONS_RPC_DEFINITION = {
  id: SMART_QUESTIONS_RPC_ID,
  methods: {
    getState: {
      input: {
        type: "object",
        properties: {
          sessionID: ID_SCHEMA,
          historyLimit: { type: "integer", minimum: 0, maximum: 50, default: 0 }
        },
        additionalProperties: false
      },
      output: {
        type: "object",
        properties: {
          owner: { type: "string", enum: ["server", "tui"] },
          engineID: ID_SCHEMA,
          sessions: { type: "array", items: SESSION_SNAPSHOT_SCHEMA },
          history: { type: "array", items: DECISION_HISTORY_SCHEMA, maxItems: 50 }
        },
        required: ["owner", "engineID", "sessions", "history"],
        additionalProperties: false
      }
    },
    cancel: {
      input: {
        type: "object",
        properties: { formID: ID_SCHEMA, sessionID: ID_SCHEMA, reason: CANCEL_REASON_SCHEMA },
        required: ["formID", "reason"],
        additionalProperties: false
      },
      output: {
        type: "object",
        properties: {
          outcome: {
            type: "string",
            enum: ["cancelled", "already_cancelled", "too_late", "not_found"]
          }
        },
        required: ["outcome"],
        additionalProperties: false
      }
    },
    replyNow: {
      input: {
        type: "object",
        properties: { sessionID: ID_SCHEMA, formID: ID_SCHEMA, generation: COUNT_SCHEMA },
        required: ["sessionID", "formID", "generation"],
        additionalProperties: false
      },
      output: {
        type: "object",
        properties: {
          outcome: {
            type: "string",
            enum: [
              "replied",
              "stale_generation",
              "not_pending",
              "cancelled",
              "not_eligible",
              "failed"
            ]
          }
        },
        required: ["outcome"],
        additionalProperties: false
      }
    },
    getConfig: {
      input: {
        type: "object",
        properties: { sessionID: ID_SCHEMA },
        additionalProperties: false
      },
      output: {
        type: "object",
        properties: {
          enabled: { type: "boolean" },
          timeoutMs: { type: "number", minimum: 0 },
          includeSubagents: { type: "boolean" },
          unclassifiedQuestionPolicy: { type: "string" },
          unsupportedFieldPolicy: { type: "string" },
          guidanceMode: { type: "string" },
          maxUnclassifiedRemediations: COUNT_SCHEMA,
          fallbackToFirstOption: { type: "boolean" },
          fallbackOnManual: { type: "boolean" },
          recommendedMarkerCount: COUNT_SCHEMA,
          manualMarkerCount: COUNT_SCHEMA,
          manualPatternCount: COUNT_SCHEMA
        },
        required: [
          "enabled",
          "timeoutMs",
          "includeSubagents",
          "unclassifiedQuestionPolicy",
          "unsupportedFieldPolicy",
          "guidanceMode",
          "maxUnclassifiedRemediations",
          "fallbackToFirstOption",
          "fallbackOnManual",
          "recommendedMarkerCount",
          "manualMarkerCount",
          "manualPatternCount"
        ],
        additionalProperties: false
      }
    }
  },
  events: {
    updated: { schema: SESSION_SNAPSHOT_SCHEMA }
  }
};

// src/tui-host.ts
import fs3 from "node:fs";
import path3 from "node:path";

// src/draft-guard.ts
import fs2 from "node:fs";
import path2 from "node:path";
import { randomUUID as randomUUID2 } from "node:crypto";
function resolveLockPath(configDir, requestID) {
  const opencodeDir = typeof configDir === "string" && configDir || path2.resolve(process.cwd(), ".opencode");
  const safeRequestID = encodeURIComponent(typeof requestID === "string" ? requestID : "unknown");
  return path2.join(opencodeDir, `.sq-draft-${safeRequestID}`);
}
function canUseDraftCoordination(configDir, dbg) {
  const opencodeDir = typeof configDir === "string" && configDir || path2.resolve(process.cwd(), ".opencode");
  const probePath = path2.join(opencodeDir, `.sq-draft-probe-${randomUUID2()}`);
  try {
    fs2.mkdirSync(opencodeDir, { recursive: true });
    fs2.writeFileSync(probePath, "", { encoding: "utf8", flag: "wx", mode: 384 });
    fs2.unlinkSync(probePath);
    return true;
  } catch (error) {
    try {
      fs2.unlinkSync(probePath);
    } catch {
    }
    dbg?.(`draft coordination unavailable code=${diagnosticErrorCode(error)}`);
    return false;
  }
}
function deleteLockfile(lockPath, dbg) {
  try {
    if (typeof lockPath === "string" && fs2.existsSync(lockPath)) {
      fs2.unlinkSync(lockPath);
      dbg?.(`deleted lockfile file=${path2.basename(lockPath)}`);
    }
  } catch (err) {
    const errCode = err?.code;
    if (errCode !== "ENOENT") {
      dbg?.(`failed to delete lockfile file=${typeof lockPath === "string" ? path2.basename(lockPath) : "unknown"} code=${diagnosticErrorCode(err)}`);
    }
  }
}
function cleanupStaleDrafts(configDir, timeoutMs, dbg) {
  try {
    const opencodeDir = typeof configDir === "string" && configDir || path2.resolve(process.cwd(), ".opencode");
    if (!fs2.existsSync(opencodeDir)) {
      return;
    }
    const effectiveTimeout = typeof timeoutMs === "number" && timeoutMs >= 0 ? timeoutMs : DEFAULT_CONFIG.timeoutMs;
    const staleThresholdMs = Math.max(
      effectiveTimeout * 4,
      DEFAULT_CONFIG.timeoutMs * 4
    );
    const now = Date.now();
    const entries = fs2.readdirSync(opencodeDir);
    for (const entry of entries) {
      if (!entry.startsWith(".sq-draft-")) {
        continue;
      }
      const fullPath = path2.join(opencodeDir, entry);
      try {
        const stat = fs2.statSync(fullPath);
        if (!stat.isFile()) {
          continue;
        }
        const ageMs = now - stat.mtimeMs;
        if (ageMs > staleThresholdMs) {
          fs2.unlinkSync(fullPath);
          dbg?.(
            `cleanupStaleDrafts: deleted stale draft ${entry} (age=${Math.round(ageMs)}ms > threshold=${staleThresholdMs}ms)`
          );
        }
      } catch (fileErr) {
        dbg?.(
          `cleanupStaleDrafts: error processing ${entry} code=${diagnosticErrorCode(fileErr)}`
        );
      }
    }
  } catch (err) {
    dbg?.(`cleanupStaleDrafts: unexpected error code=${diagnosticErrorCode(err)}`);
  }
}

// src/engine.ts
import { randomUUID as randomUUID3 } from "node:crypto";

// src/backend.ts
var SQ_REMEDIATION_HEADER = "[Smart Questions protocol remediation]";
function buildUnclassifiedRemediationPrompt(primaryMarker = "[SQ:recommended]", manualMarker = "[SQ:manual]") {
  const recMarker = typeof primaryMarker === "string" && primaryMarker ? primaryMarker : "[SQ:recommended]";
  return [
    SQ_REMEDIATION_HEADER,
    "",
    "This selectable question is unclassified.",
    "",
    "Do not leave a root-agent selectable question waiting indefinitely.",
    "",
    "Either:",
    "",
    "1. mark the safest/recommended option with the canonical",
    `   ${recMarker}`,
    "   token so Smart Questions can continue automatically,",
    "",
    "or",
    "",
    "2. explicitly classify the question as manual approval using",
    `   the Smart Questions manual-decision protocol (${manualMarker}) when human`,
    "   approval is genuinely required.",
    "",
    "Do not ask the same unclassified question again."
  ].join("\n");
}

// src/form-adapter.ts
function prepareV2FormFields(fields) {
  const questions = [];
  const selectableFields = [];
  const seenKeys = /* @__PURE__ */ new Set();
  for (let i = 0; i < fields.length; i++) {
    const field = fields[i];
    if (!field) {
      return { ok: false, reason: `Form field ${i + 1} is missing`, questions };
    }
    if (field.hidden === true || field.when !== void 0 && (!Array.isArray(field.when) || field.when.length > 0)) {
      return {
        ok: false,
        reason: `Form field ${i + 1} (${field.key ?? "unknown"}) is hidden or conditional`,
        questions
      };
    }
    const isStringChoice = field.type === "string" && Array.isArray(field.options) && field.options.length > 0;
    const isMultiChoice = field.type === "multiselect" && Array.isArray(field.options) && field.options.length > 0;
    if (!isStringChoice && !isMultiChoice) {
      return {
        ok: false,
        reason: `Form field ${i + 1} (${field.key ?? "unknown"}) is not a supported selectable field`,
        questions
      };
    }
    if (typeof field.key !== "string" || !field.key || seenKeys.has(field.key)) {
      return { ok: false, reason: `Form field ${i + 1} has a missing or duplicate key`, questions };
    }
    seenKeys.add(field.key);
    if (isMultiChoice) {
      const constraints = [field.minItems, field.maxItems].filter(
        (value) => value !== void 0
      );
      if (constraints.some((value) => !Number.isInteger(value) || value < 0) || field.minItems !== void 0 && field.maxItems !== void 0 && field.minItems > field.maxItems) {
        return {
          ok: false,
          reason: `Form field ${i + 1} has invalid multiselect item constraints`,
          questions
        };
      }
    }
    const fieldOptions = field.options;
    if (fieldOptions.some(
      (option) => !option || typeof option.value !== "string" || typeof option.label !== "string"
    )) {
      return {
        ok: false,
        reason: `Form field ${i + 1} contains an invalid option`,
        questions
      };
    }
    const mappedOptions = fieldOptions.map((option) => ({
      label: option.label,
      value: option.value,
      ...typeof option.description === "string" ? { description: option.description } : {}
    }));
    questions.push({
      question: field.description ?? field.title ?? field.key,
      header: field.title ?? field.key,
      key: field.key,
      options: mappedOptions,
      multiple: isMultiChoice
    });
    selectableFields.push({
      key: field.key,
      multiple: isMultiChoice,
      options: fieldOptions,
      ...isMultiChoice && field.minItems !== void 0 ? { minItems: field.minItems } : {},
      ...isMultiChoice && field.maxItems !== void 0 ? { maxItems: field.maxItems } : {}
    });
  }
  return { ok: true, questions, selectableFields };
}
function classifyV2Form(form, markers = DEFAULT_CONFIG.recommendedMarkers, manualMarkers = DEFAULT_MANUAL_MARKERS, handoff, options) {
  if (!form || !Array.isArray(form.fields) || form.fields.length === 0) {
    if (options?.unsupportedFieldPolicy === "manual") {
      return {
        status: "manual",
        reason: "Form has no fields",
        questions: [],
        matchedMarker: "[SQ:unsupported]"
      };
    }
    return { status: "unclassified", reason: "Form has no fields", questions: [], unsupported: true };
  }
  const manMarkers = normalizeParamMarkers(manualMarkers);
  const manualPatterns = options?.manualOnPatterns ?? DEFAULT_MANUAL_ON_PATTERNS;
  const formTexts = [];
  if (typeof form.title === "string") formTexts.push(form.title);
  if (typeof form.description === "string") formTexts.push(form.description);
  if (form.metadata && typeof form.metadata === "object") {
    const metaMessage = form.metadata.message;
    const metaDescription = form.metadata.description;
    if (typeof metaMessage === "string") formTexts.push(metaMessage);
    if (typeof metaDescription === "string") formTexts.push(metaDescription);
  }
  let formExplicitlyManual = false;
  let matchedManualMarker;
  for (const text of formTexts) {
    const normalized = text.normalize("NFC");
    for (const marker of manMarkers) {
      if (normalized.includes(marker.normalize("NFC"))) {
        formExplicitlyManual = true;
        matchedManualMarker = marker;
        break;
      }
    }
    if (formExplicitlyManual) break;
    if (/\[SQ_DECISION:(?:v1\][\s\S]*?mode=)?manual/iu.test(normalized)) {
      formExplicitlyManual = true;
      matchedManualMarker = "[SQ:manual]";
      break;
    }
    if (Array.isArray(manualPatterns) && manualPatterns.length > 0) {
      const lower = normalized.toLowerCase();
      for (const pattern of manualPatterns) {
        if (typeof pattern !== "string" || !pattern.trim()) continue;
        if (lower.includes(pattern.trim().normalize("NFC").toLowerCase())) {
          formExplicitlyManual = true;
          matchedManualMarker = pattern.trim();
          break;
        }
      }
    }
    if (formExplicitlyManual) break;
  }
  const prepared = prepareV2FormFields(form.fields);
  if (!prepared.ok) {
    if (options?.unsupportedFieldPolicy === "manual") {
      return {
        status: "manual",
        reason: prepared.reason,
        questions: prepared.questions,
        matchedMarker: "[SQ:unsupported]"
      };
    }
    return {
      status: "unclassified",
      reason: prepared.reason,
      questions: prepared.questions,
      unsupported: true
    };
  }
  const { questions, selectableFields } = prepared;
  if (formExplicitlyManual && !options?.allowFallbackOnManual) {
    return {
      status: "manual",
      reason: "Form title or description is explicitly classified as manual",
      questions,
      matchedMarker: matchedManualMarker
    };
  }
  const classification = classifyQuestions(questions, markers, manualMarkers, handoff, options);
  if (classification.status === "manual") {
    return {
      status: "manual",
      reason: classification.reason,
      questions,
      matchedMarker: classification.matchedMarker
    };
  }
  if (classification.status === "unclassified") {
    return {
      status: "unclassified",
      reason: classification.reason,
      questions
    };
  }
  const answer = {};
  for (let i = 0; i < selectableFields.length; i++) {
    const field = selectableFields[i];
    if (!field) {
      return { status: "unclassified", reason: `Missing normalized field ${i + 1}`, questions };
    }
    const selectedLabels = classification.answers[i] ?? [];
    const selectedValues = selectedLabels.map((label) => {
      const matchingOptions = field.options.filter((candidate) => candidate.label === label);
      return matchingOptions.length === 1 ? matchingOptions[0]?.value : void 0;
    });
    if (selectedValues.length !== selectedLabels.length || selectedValues.some((value) => typeof value !== "string")) {
      return {
        status: "unclassified",
        reason: `Could not map recommended labels to values for field ${field.key}`,
        questions
      };
    }
    if (field.multiple) {
      if (field.minItems !== void 0 && selectedValues.length < field.minItems) {
        return {
          status: "unclassified",
          reason: `Recommended selections for field ${field.key} do not satisfy minItems`,
          questions
        };
      }
      if (field.maxItems !== void 0 && selectedValues.length > field.maxItems) {
        return {
          status: "unclassified",
          reason: `Recommended selections for field ${field.key} exceed maxItems`,
          questions
        };
      }
      Object.defineProperty(answer, field.key, { value: selectedValues, enumerable: true, writable: true, configurable: true });
    } else {
      const value = selectedValues[0];
      if (typeof value !== "string") {
        return {
          status: "unclassified",
          reason: `Missing recommendation value for field ${field.key}`,
          questions
        };
      }
      Object.defineProperty(answer, field.key, { value, enumerable: true, writable: true, configurable: true });
    }
  }
  return {
    status: "auto",
    answer,
    detection: {
      ok: true,
      answers: classification.answers,
      recommendedOptions: classification.recommendedOptions,
      matchedMarker: classification.matchedMarker
    },
    questions
  };
}

// src/view-model.ts
function stripMarker(label, marker) {
  let strLabel = (typeof label === "string" ? label : String(label ?? "")).trim().normalize("NFC");
  const markers = Array.isArray(marker) ? marker.filter((item) => typeof item === "string" && item.length > 0) : typeof marker === "string" && marker.length > 0 ? [marker] : [];
  const lowerLabel = strLabel.toLowerCase();
  let longestSuffix = "";
  for (const candidate of markers) {
    const normalized = candidate.normalize("NFC");
    if (lowerLabel.endsWith(normalized.toLowerCase()) && normalized.length > longestSuffix.length) {
      longestSuffix = normalized;
    }
  }
  if (longestSuffix) {
    strLabel = strLabel.slice(0, -longestSuffix.length).trim();
  }
  const lowerAfterSuffix = strLabel.toLowerCase();
  let longestPrefix = "";
  for (const candidate of markers) {
    const normalized = candidate.normalize("NFC");
    if (lowerAfterSuffix.startsWith(normalized.toLowerCase()) && normalized.length > longestPrefix.length) {
      longestPrefix = normalized;
    }
  }
  if (longestPrefix) {
    strLabel = strLabel.slice(longestPrefix.length).trim();
  }
  return strLabel;
}
function formatCountdown(totalSeconds) {
  const numeric = typeof totalSeconds === "number" && Number.isFinite(totalSeconds) ? totalSeconds : 0;
  const clamped = Math.max(0, Math.floor(numeric));
  const minutes = Math.floor(clamped / 60);
  const seconds = clamped % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

// src/engine.ts
var DEFAULT_GRACE_MS = 250;
var MAX_TIMER_MS = 2147483647;
var MAX_ENTRIES = 512;
var REMEDIATION_LEASE_TTL_MS = 45e3;
var MAX_EARLY_CANCELS = 128;
var EARLY_CANCEL_TTL_MS = 6e4;
var REGISTRY_SYMBOL = Symbol.for("opencode.smart-questions.engine.v1");
var globalRegistry = globalThis;
function getRegistry() {
  return globalRegistry[REGISTRY_SYMBOL] ??= {
    engineID: randomUUID3(),
    generation: 0,
    revision: 0,
    seq: 0,
    records: /* @__PURE__ */ new Map(),
    tombstones: /* @__PURE__ */ new Map(),
    sessions: /* @__PURE__ */ new Map(),
    directories: /* @__PURE__ */ new Map(),
    early: /* @__PURE__ */ new Map(),
    chains: /* @__PURE__ */ new Map(),
    remediated: /* @__PURE__ */ new Map(),
    leases: /* @__PURE__ */ new Map()
  };
}
function setCapped(map, key, value) {
  map.delete(key);
  map.set(key, value);
  while (map.size > MAX_ENTRIES) {
    map.delete(map.keys().next().value);
  }
}
var isActive = (record) => record.phase === "evaluating" || record.phase === "countdown" || record.phase === "submitting";
function cleanText(text, config) {
  let result = text;
  const markers = [
    ...config.recommendedMarkers ?? [],
    ...config.manualMarkers ?? []
  ].filter(Boolean);
  for (const marker of markers.sort((a, b) => b.length - a.length)) {
    result = result.replace(new RegExp(marker.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "giu"), "");
  }
  return result.replace(/\[SQ[_:][^\]]*\]/giu, "").replace(/[ \t]{2,}/g, " ").trim();
}
function recommendedLabels(record, index) {
  if (!record.detection?.ok) return [];
  return (record.detection.answers[index] ?? []).map((label) => cleanText(stripMarker(label, record.config.recommendedMarkers), record.config)).filter(Boolean);
}
function toView(record) {
  const config = record.config;
  const view = {
    sessionID: record.sessionID,
    formID: record.formID,
    generation: record.generation,
    phase: record.phase,
    timeoutMs: config.timeoutMs
  };
  const title = record.title ? cleanText(record.title, config).slice(0, 200) : "";
  if (title) view.title = title;
  if (record.agentName) view.agentName = record.agentName.slice(0, 128);
  if (record.reasonCode) view.reasonCode = record.reasonCode.slice(0, 128);
  if (record.cancelReason) view.cancelReason = record.cancelReason;
  if (record.errorCode) view.errorCode = record.errorCode;
  if (record.questions.length > 0) {
    view.choices = record.questions.map((question, index) => {
      const choice = {
        question: cleanText(question.question ?? "", config),
        labels: recommendedLabels(record, index)
      };
      const description = record.detection?.ok ? record.detection.recommendedOptions?.find(
        (option) => record.detection?.ok ? record.detection.answers[index]?.includes(option.label) : false
      )?.description : void 0;
      if (description) choice.description = cleanText(description, config);
      return choice;
    });
  }
  if (record.decisionStatus) {
    view.decision = {
      status: record.decisionStatus,
      recommended: record.decisionStatus === "auto" ? record.questions.flatMap((_question, index) => recommendedLabels(record, index)) : []
    };
    if (record.reasonCode) view.decision.reason = record.reasonCode;
  }
  if (record.deadlineAt !== void 0 && (record.phase === "countdown" || record.phase === "submitting")) {
    view.deadlineAt = record.deadlineAt;
    view.remainingMs = Math.max(0, record.deadlineAt - record.clock.now());
  }
  return view;
}
function sessionDirectory(sessionInfo) {
  const info = sessionInfo;
  const directory = info?.location?.directory ?? info?.directory;
  return typeof directory === "string" && directory ? directory : void 0;
}
function manualReasonCode(marker, handoff) {
  if (handoff?.autoSelect === "forbidden") return "handoff-forbidden";
  if (marker === "[SQ:unsupported]") return "unsupported-field";
  return marker && !marker.startsWith("[") ? "manual-pattern" : "manual-marker";
}
var canonical = (directory) => directory ? canonicalMeshDirectory(directory) : void 0;
var systemClock = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (handle) => clearTimeout(handle)
};
function createEngine(host, options = {}) {
  const registry = getRegistry();
  const clock = options.clock ?? systemClock;
  const graceMs = options.graceMs ?? DEFAULT_GRACE_MS;
  const self = {};
  const arriving = /* @__PURE__ */ new Map();
  const touched = /* @__PURE__ */ new Set();
  let disposed = false;
  const claimRoot = canonical(host.claimDirectory);
  const isForeign = (directory) => Boolean(claimRoot && directory && directory !== claimRoot);
  const sessionDirectoryOf = (sessionID) => sessionID ? registry.directories.get(sessionID) : void 0;
  const isVisible = (sessionID) => !claimRoot || registry.directories.get(sessionID) === claimRoot;
  const supersede = (formID, sessionID) => setCapped(registry.tombstones, formID, { sessionID, kind: "superseded" });
  const keepManual = (record) => setCapped(registry.tombstones, record.formID, {
    sessionID: record.sessionID,
    kind: "manual",
    held: {
      reasonCode: record.reasonCode,
      silent: record.silent,
      questions: record.questions
    }
  });
  const log = (config, message) => host.log?.(config, message);
  const notify = (sessionID) => {
    if (disposed) return;
    registry.sessions.set(sessionID, ++registry.revision);
    host.onChange?.(sessionID);
  };
  const touchSession = (sessionID) => {
    registry.sessions.delete(sessionID);
    registry.sessions.set(sessionID, registry.revision);
    if (registry.sessions.size <= MAX_ENTRIES) return;
    const busy = /* @__PURE__ */ new Set();
    for (const record of registry.records.values()) {
      if (isActive(record)) busy.add(record.sessionID);
    }
    for (const candidate of registry.sessions.keys()) {
      if (registry.sessions.size <= MAX_ENTRIES) break;
      if (candidate === sessionID || busy.has(candidate)) continue;
      registry.sessions.delete(candidate);
      registry.directories.delete(candidate);
    }
  };
  const clearTimer = (record) => {
    if (record.timer === void 0) return;
    record.clock.clearTimeout(record.timer);
    record.timer = void 0;
  };
  const removeRecord = (record) => {
    clearTimer(record);
    if (registry.records.get(record.formID) !== record) return;
    registry.records.delete(record.formID);
    host.draft?.release(record.formID);
    record.notify(record.sessionID);
  };
  const trimRecords = () => {
    if (registry.records.size <= MAX_ENTRIES) return;
    for (const record of registry.records.values()) {
      if (registry.records.size <= MAX_ENTRIES) break;
      if (!isActive(record)) registry.records.delete(record.formID);
    }
  };
  const isCurrent = (record) => !disposed && registry.records.get(record.formID) === record;
  const releaseLease = (sessionID) => {
    const lease = registry.leases.get(sessionID);
    if (!lease) return;
    registry.leases.delete(sessionID);
    try {
      lease.release();
    } catch {
    }
  };
  const holdLease = (sessionID, formID, ttlMs, reason, directory) => {
    releaseLease(sessionID);
    registry.leases.set(sessionID, {
      formID,
      owner: self,
      release: host.acquireLease(sessionID, { ttlMs, reason, directory })
    });
    while (registry.leases.size > MAX_ENTRIES) {
      releaseLease(registry.leases.keys().next().value);
    }
  };
  const settleQuietly = (record, submitted = false) => {
    setCapped(registry.tombstones, record.formID, {
      sessionID: record.sessionID,
      kind: "settled",
      submitted,
      quiet: true
    });
    if (registry.leases.get(record.sessionID)?.formID === record.formID) {
      releaseLease(record.sessionID);
    }
    removeRecord(record);
  };
  const decide = (record, status, reasonCode) => {
    recordSmartQuestionDecision({
      formID: record.formID,
      sessionID: record.sessionID,
      status,
      ...reasonCode ? { reasonCode } : {},
      ...record.canonicalDirectory ? { directory: record.canonicalDirectory } : {},
      timeoutMs: record.config.timeoutMs,
      timestamp: clock.now()
    });
  };
  const setPhase = (record, phase, reasonCode) => {
    record.phase = phase;
    record.reasonCode = reasonCode;
  };
  const fail = (record, errorCode) => {
    clearTimer(record);
    setPhase(record, "error", errorCode);
    record.errorCode = errorCode;
    host.draft?.release(record.formID);
    record.notify(record.sessionID);
  };
  const submit = async (record) => {
    const lost = () => {
      if (registry.tombstones.get(record.formID)?.kind === "cancelled") return "cancelled";
      return "not_pending";
    };
    if (!isCurrent(record) || record.phase !== "countdown" || !record.answer) return lost();
    let pending;
    try {
      pending = await host.isPending(record.sessionID, record.formID, record.origin);
    } catch (error) {
      const tag = error?._tag;
      if (tag === "FormNotFoundError" || tag === "SessionNotFoundError") {
        pending = false;
      } else {
        if (!isCurrent(record) || record.phase !== "countdown") return lost();
        log(record.config, `pending check failed form=${record.formID} code=${diagnosticErrorCode(error)}`);
        fail(record, "pending-check-failed");
        return "failed";
      }
    }
    if (!isCurrent(record) || record.phase !== "countdown") return lost();
    if (!pending) {
      log(record.config, `skip reply form=${record.formID} reason=no longer pending`);
      settleQuietly(record);
      return "not_pending";
    }
    if (host.draft?.isHeld(record.formID)) {
      log(record.config, `skip reply form=${record.formID} reason=draft lockfile present`);
      clearTimer(record);
      setPhase(record, "manual", "draft-held");
      record.silent = true;
      record.notify(record.sessionID);
      return "not_eligible";
    }
    record.phase = "submitting";
    clearTimer(record);
    let call;
    try {
      call = host.reply(
        { sessionID: record.sessionID, formID: record.formID, answer: record.answer },
        record.origin
      );
    } catch (error) {
      call = Promise.reject(error);
    }
    record.notify(record.sessionID);
    try {
      await call;
    } catch (error) {
      return onReplyError(record, error);
    }
    if (disposed) return "replied";
    decide(record, "replied");
    consumeActiveHandoff(record.sessionID);
    if (registry.leases.get(record.sessionID)?.formID === record.formID) {
      releaseLease(record.sessionID);
    }
    host.onReplied?.(record.sessionID, record.origin);
    host.draft?.release(record.formID);
    if (isCurrent(record)) {
      record.phase = "replied";
      record.notify(record.sessionID);
    }
    log(record.config, `reply OK form=${record.formID}`);
    return "replied";
  };
  const onReplyError = async (record, error) => {
    const tag = error?._tag;
    if (tag === "FormAlreadySettledError" || tag === "FormNotFoundError" || tag === "SessionNotFoundError") {
      if (isCurrent(record)) settleQuietly(record, true);
      return "not_pending";
    }
    const code = diagnosticErrorCode(error);
    log(record.config, `reply ERROR form=${record.formID} code=${code}`);
    console.error(`[smart-question] Auto-selection failed for form ${record.formID} (${code})`);
    if (!isCurrent(record)) return "failed";
    if (tag === "FormInvalidAnswerError") {
      fail(record, "invalid-answer");
      return "failed";
    }
    let pending = true;
    try {
      pending = await host.isPending(record.sessionID, record.formID, record.origin);
    } catch {
    }
    if (!isCurrent(record)) return "failed";
    if (!pending) {
      settleQuietly(record, true);
      return "not_pending";
    }
    fail(record, "reply-failed");
    return "failed";
  };
  const arm = (record) => {
    const timeoutMs = record.config.timeoutMs;
    record.generation = ++registry.generation;
    setPhase(record, "countdown");
    record.deadlineAt = clock.now() + timeoutMs;
    record.timer = clock.setTimeout(
      () => {
        record.timer = void 0;
        void submit(record);
      },
      timeoutMs === 0 ? 0 : Math.min(timeoutMs + graceMs, MAX_TIMER_MS)
    );
    record.notify(record.sessionID);
    log(record.config, `schedule form=${record.formID} session=${record.sessionID} timeoutMs=${timeoutMs}`);
  };
  const holdManual = (record, reasonCode, reason) => {
    record.decisionStatus = "manual";
    record.detection = { ok: false, reason };
    setPhase(record, "manual", reasonCode);
    decide(record, "manual", record.reasonCode);
    host.draft?.hold(record.formID, record.config, record.directory);
    record.notify(record.sessionID);
    log(record.config, `manual form=${record.formID} reason=${reasonCode}`);
  };
  const classify = async (record, form) => {
    const config = record.config;
    const stillEvaluating = () => isCurrent(record) && record.phase === "evaluating";
    const classifyOptions = {
      requireExactlyOneRecommendation: config.requireExactlyOneRecommendation,
      allowFallback: config.unclassifiedQuestionPolicy === "fallback-first" || config.fallbackToFirstOption === true,
      allowFallbackOnManual: config.fallbackOnManual === true,
      manualOnPatterns: config.manualOnPatterns,
      unsupportedFieldPolicy: config.unsupportedFieldPolicy
    };
    const run = (handoff2, fallback = false) => classifyV2Form(
      form,
      config.recommendedMarkers,
      config.manualMarkers,
      handoff2,
      fallback ? { ...classifyOptions, allowFallback: true } : classifyOptions
    );
    if (!Array.isArray(form.fields)) {
      record.silent = true;
      record.decisionStatus = "unsupported";
      setPhase(record, "unclassified", "unsupported-field");
      record.notify(record.sessionID);
      return;
    }
    let handoff = getActiveHandoff(record.sessionID);
    const preliminary = handoff ? null : run(null);
    const skipMessages = preliminary !== null && (preliminary.status === "manual" || preliminary.status === "unclassified" && Boolean(preliminary.unsupported) && config.unsupportedFieldPolicy !== "remediate");
    let unverified = false;
    if (!handoff && !skipMessages) {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          let messages = await host.getMessages(record.sessionID);
          if (!stillEvaluating()) return;
          let extracted = extractCurrentTurnGuardianHandoff(messages, record.sessionID);
          if (!extracted && host.refreshMessages) {
            messages = await host.refreshMessages(record.sessionID);
            if (!stillEvaluating()) return;
            extracted = extractCurrentTurnGuardianHandoff(messages, record.sessionID);
          }
          if (extracted && (setActiveHandoff(record.sessionID, extracted) || extracted.autoSelect === "forbidden" && isHandoffExpired(extracted.handoffId))) {
            handoff = extracted;
          }
          unverified = false;
          break;
        } catch {
          unverified = true;
        }
      }
    }
    if (!stillEvaluating()) return;
    if (unverified) {
      record.questions = (preliminary ?? run(null)).questions;
      holdManual(record, "handoff-unverified", "message history unavailable");
      return;
    }
    let classification = preliminary && !handoff ? preliminary : run(handoff);
    record.questions = classification.questions;
    if (classification.status === "manual") {
      registry.chains.delete(record.sessionID);
      holdManual(
        record,
        manualReasonCode(classification.matchedMarker, handoff),
        classification.reason
      );
      return;
    }
    if (classification.status === "unclassified") {
      record.detection = { ok: false, reason: classification.reason };
      if (classification.unsupported && config.unsupportedFieldPolicy !== "remediate") {
        record.decisionStatus = "unsupported";
        record.silent = true;
        setPhase(record, "unclassified", "unsupported-field");
        decide(record, "unsupported", record.reasonCode);
        record.notify(record.sessionID);
        log(config, `unsupported form=${record.formID}`);
        return;
      }
      record.decisionStatus = "unclassified";
      decide(record, "unclassified", "unclassified");
      if (config.unclassifiedQuestionPolicy === "ignore" || registry.remediated.has(record.formID)) {
        record.silent = true;
        setPhase(record, "unclassified", "ignored");
        record.notify(record.sessionID);
        return;
      }
      const fingerprint = computeQuestionFingerprint(classification.questions);
      const limit = typeof config.maxUnclassifiedRemediations === "number" ? config.maxUnclassifiedRemediations : DEFAULT_MAX_UNCLASSIFIED_REMEDIATIONS;
      const chain = registry.chains.get(record.sessionID);
      const count = chain?.fingerprint === fingerprint ? chain.failures : 0;
      if (count >= limit) {
        log(config, `unclassified remediation budget exhausted session=${record.sessionID} count=${count}/${limit}`);
        const fallback = config.unclassifiedQuestionPolicy === "remediate-then-fallback" ? run(handoff, true) : null;
        if (fallback?.status !== "auto") {
          setPhase(record, "error", "budget-exhausted");
          host.draft?.hold(record.formID, config, record.directory);
          record.notify(record.sessionID);
          return;
        }
        classification = fallback;
      } else {
        await remediate(record, fingerprint, count);
        return;
      }
    }
    if (classification.status !== "auto" || !stillEvaluating()) return;
    if (host.draft && !host.draft.canCoordinate(record.formID, config, record.directory)) {
      log(config, `skip auto-selection form=${record.formID} reason=draft coordination unavailable`);
      record.silent = true;
      setPhase(record, "manual", "coordination-unavailable");
      record.notify(record.sessionID);
      return;
    }
    registry.chains.delete(record.sessionID);
    record.questions = classification.questions;
    record.answer = classification.answer;
    record.detection = classification.detection;
    record.decisionStatus = "auto";
    decide(record, "auto");
    arm(record);
  };
  const remediate = async (record, fingerprint, count) => {
    const { formID, sessionID, config } = record;
    setCapped(registry.remediated, formID, sessionID);
    markFormRemediated(formID, sessionID);
    setCapped(registry.chains, sessionID, { fingerprint, failures: count + 1 });
    host.draft?.hold(formID, config, record.directory);
    setPhase(record, "unclassified", "remediation-requested");
    record.notify(sessionID);
    let sent = false;
    try {
      await host.remediate(
        sessionID,
        buildUnclassifiedRemediationPrompt(config.recommendedMarker, config.manualMarker)
      );
      sent = !disposed;
    } catch (error) {
      log(config, `remediation send failed form=${formID} code=${diagnosticErrorCode(error)}`);
    }
    if (sent) return;
    registry.remediated.delete(formID);
    unmarkFormRemediated(formID);
    const settled = registry.tombstones.get(formID)?.kind === "settled";
    if (settled && registry.leases.get(sessionID)?.formID === formID) {
      releaseLease(sessionID);
    }
    if (count === 0) registry.chains.delete(sessionID);
    else setCapped(registry.chains, sessionID, { fingerprint, failures: count });
    if (isCurrent(record)) {
      record.retryable = true;
      setPhase(record, "error", "remediation-failed");
      record.errorCode = "remediation-failed";
      record.notify(sessionID);
    }
    log(config, `remediation not sent form=${formID}; retry remains allowed`);
  };
  const claim = async (form, origin, seq, entry) => {
    const { id: formID, sessionID } = form;
    const stillArriving = () => !disposed && arriving.get(formID) === entry;
    let sessionInfo;
    try {
      sessionInfo = await host.getSession(sessionID);
    } catch {
      return;
    }
    if (!stillArriving()) return;
    const directory = origin.directory ?? sessionDirectory(sessionInfo);
    const canonicalDirectory = canonical(directory);
    if (claimRoot && canonicalDirectory !== claimRoot) return;
    const config = host.resolveConfig(directory);
    const includeSubagents = config?.includeSubagents === true;
    let scope = classifySessionScope(sessionInfo);
    if (includeSubagents && scope === "child") {
      scope = await resolveSessionLineage(sessionInfo, (id) => host.getSession(id));
      if (!stillArriving()) return;
    }
    const early = registry.early.get(formID);
    registry.early.delete(formID);
    if (early && !registry.tombstones.has(formID) && clock.now() - early.at <= EARLY_CANCEL_TTL_MS && (!early.sessionID || early.sessionID === sessionID)) {
      setCapped(registry.tombstones, formID, {
        sessionID,
        kind: "cancelled",
        cancelReason: early.cancelReason
      });
    }
    const tombstone = registry.tombstones.get(formID);
    if (tombstone?.kind === "settled" || tombstone?.kind === "superseded") return;
    const existing = registry.records.get(formID);
    if (existing && !existing.retryable) return;
    for (const other of registry.records.values()) {
      if (other.sessionID === sessionID && other.seq > seq) {
        if (other.formID !== formID && Number.isInteger(seq)) supersede(formID, sessionID);
        return;
      }
    }
    if (!isEligibleSessionScope(scope, includeSubagents)) return;
    for (const other of Array.from(registry.records.values())) {
      if (other.sessionID !== sessionID || other.phase === "submitting") continue;
      if (other.formID !== formID) supersede(other.formID, sessionID);
      removeRecord(other);
    }
    if (!config?.enabled) return;
    const agent = sessionInfo.agent;
    const agentFound = typeof agent === "string" && agent.trim().length > 0;
    const record = {
      formID,
      sessionID,
      seq,
      generation: 0,
      owner: self,
      clock,
      notify,
      origin: origin.location,
      directory,
      canonicalDirectory,
      phase: "evaluating",
      silent: false,
      retryable: false,
      questions: [],
      config,
      title: typeof form.title === "string" ? form.title : void 0,
      agentName: agentFound ? agent.trim() : sessionID.slice(0, 8),
      agentFound
    };
    registry.records.set(formID, record);
    touched.add(sessionID);
    if (canonicalDirectory) registry.directories.set(sessionID, canonicalDirectory);
    else registry.directories.delete(sessionID);
    touchSession(sessionID);
    trimRecords();
    host.draft?.prepare(config, directory);
    holdLease(
      sessionID,
      formID,
      Math.max((config.timeoutMs ?? 0) + 15e3, 12e4),
      `form:${formID}`,
      directory
    );
    if (tombstone?.kind === "cancelled") {
      record.cancelReason = tombstone.cancelReason;
      setPhase(record, "cancelled", `cancelled-${tombstone.cancelReason}`);
      host.draft?.hold(formID, config, directory);
      notify(sessionID);
      return;
    }
    if (tombstone?.kind === "manual") {
      Object.assign(record, tombstone.held);
      record.phase = "manual";
      record.decisionStatus = "manual";
      record.detection = { ok: false, reason: record.reasonCode ?? "manual" };
      host.draft?.hold(formID, config, directory);
      notify(sessionID);
      return;
    }
    notify(sessionID);
    arriving.delete(formID);
    await classify(record, form);
  };
  const admit = async (form, origin, seq) => {
    if (disposed || !form?.id || !form.sessionID || form.sessionID === "global") return;
    if (isAutomationSessionID(form.sessionID)) return;
    const kind = registry.tombstones.get(form.id)?.kind;
    if (arriving.has(form.id) || kind === "settled" || kind === "superseded") return;
    const existing = registry.records.get(form.id);
    if (existing && !existing.retryable) return;
    const entry = { sessionID: form.sessionID };
    arriving.set(form.id, entry);
    try {
      await claim(form, origin, seq, entry);
    } finally {
      if (arriving.get(form.id) === entry) arriving.delete(form.id);
    }
  };
  const formCreated = (form, origin = {}) => admit(form, origin, ++registry.seq);
  const dropArriving = (sessionID) => {
    for (const [formID, entry] of arriving) {
      if (entry.sessionID === sessionID) arriving.delete(formID);
    }
  };
  const formSettled = ({ formID, sessionID, kind, directory }) => {
    if (disposed) return;
    let target = sessionID && sessionID !== "global" ? sessionID : void 0;
    if (!target && formID) {
      target = registry.records.get(formID)?.sessionID ?? registry.remediated.get(formID) ?? arriving.get(formID)?.sessionID ?? [...registry.leases].find(([, lease]) => lease.formID === formID)?.[0];
    }
    if (isForeign(sessionDirectoryOf(target) ?? canonical(directory))) return;
    const previous = formID ? registry.tombstones.get(formID) : void 0;
    if (previous?.kind === "settled" && !previous.quiet) return;
    const records = [...registry.records.values()].filter((record) => record.sessionID === target);
    const currentFormID = target === void 0 ? void 0 : registry.leases.get(target)?.formID ?? records.at(-1)?.formID;
    const superseded = previous?.kind === "superseded" || Boolean(formID && currentFormID && currentFormID !== formID);
    const wasRemediated = Boolean(formID && registry.remediated.has(formID));
    if (formID) {
      registry.early.delete(formID);
      setCapped(registry.tombstones, formID, {
        sessionID: target,
        kind: "settled",
        submitted: previous?.submitted || registry.records.get(formID)?.phase === "submitting"
      });
      arriving.delete(formID);
      registry.remediated.delete(formID);
      if (superseded || kind !== "cancelled") unmarkFormRemediated(formID);
      const record = registry.records.get(formID);
      if (record) removeRecord(record);
      else host.draft?.release(formID);
    } else {
      for (const record of records) removeRecord(record);
    }
    if (superseded || !target) return;
    if (formID && kind === "cancelled" && wasRemediated) {
      holdLease(target, formID, REMEDIATION_LEASE_TTL_MS, `remediation:${formID}`, directory);
      return;
    }
    releaseLease(target);
    consumeActiveHandoff(target);
    registry.chains.delete(target);
  };
  const userMessage = (sessionID, directory) => {
    if (disposed) return;
    if (isForeign(sessionDirectoryOf(sessionID) ?? canonical(directory))) return;
    releaseLease(sessionID);
    invalidateActiveHandoff(sessionID);
    registry.chains.delete(sessionID);
    const interrupted = (formID) => setCapped(registry.tombstones, formID, { sessionID, kind: "cancelled", cancelReason: "command" });
    for (const [formID, entry] of arriving) {
      if (entry.sessionID === sessionID) interrupted(formID);
    }
    dropArriving(sessionID);
    for (const record of Array.from(registry.records.values())) {
      if (record.sessionID !== sessionID || record.phase === "submitting") continue;
      if (isActive(record)) interrupted(record.formID);
      else if (record.phase === "manual") keepManual(record);
      removeRecord(record);
    }
  };
  const sessionDeleted = (sessionID) => {
    if (disposed) return;
    releaseLease(sessionID);
    clearActiveHandoff(sessionID);
    forgetMeshSession(sessionID);
    registry.chains.delete(sessionID);
    dropArriving(sessionID);
    for (const [formID, owner] of registry.remediated) {
      if (owner !== sessionID) continue;
      registry.remediated.delete(formID);
      unmarkFormRemediated(formID);
    }
    for (const [formID, tombstone] of registry.tombstones) {
      if (tombstone.sessionID === sessionID) registry.tombstones.delete(formID);
    }
    for (const [formID, early] of registry.early) {
      if (early.sessionID === sessionID) registry.early.delete(formID);
    }
    for (const record of Array.from(registry.records.values())) {
      if (record.sessionID === sessionID) removeRecord(record);
    }
    if (registry.sessions.has(sessionID)) {
      notify(sessionID);
      registry.sessions.delete(sessionID);
    }
    registry.directories.delete(sessionID);
  };
  const cancel = (formID, reason, sessionID) => {
    const record = registry.records.get(formID);
    const tombstone = registry.tombstones.get(formID);
    const early = registry.early.get(formID);
    const known = record?.sessionID ?? tombstone?.sessionID ?? arriving.get(formID)?.sessionID ?? early?.sessionID;
    if (sessionID && known && known !== sessionID) return "not_found";
    if (isForeign(record?.canonicalDirectory ?? sessionDirectoryOf(known ?? sessionID))) {
      return "not_found";
    }
    if (tombstone?.kind === "settled") return tombstone.submitted ? "too_late" : "not_found";
    if (tombstone?.kind === "superseded") return "not_found";
    if (record?.phase === "submitting" || record?.phase === "replied") return "too_late";
    if (!record && !tombstone && !arriving.has(formID)) {
      registry.early.delete(formID);
      registry.early.set(formID, {
        sessionID: known ?? sessionID,
        cancelReason: early?.cancelReason ?? reason,
        at: clock.now()
      });
      if (registry.early.size > MAX_EARLY_CANCELS) {
        registry.early.delete(registry.early.keys().next().value);
      }
      return early ? "already_cancelled" : "not_found";
    }
    setCapped(registry.tombstones, formID, {
      sessionID: known ?? sessionID,
      kind: "cancelled",
      cancelReason: tombstone?.cancelReason ?? reason
    });
    if (!record) return tombstone?.kind === "cancelled" ? "already_cancelled" : "cancelled";
    if (!isActive(record)) return "already_cancelled";
    clearTimer(record);
    record.cancelReason = reason;
    setPhase(record, "cancelled", `cancelled-${reason}`);
    decide(record, "cancelled", record.reasonCode);
    host.draft?.hold(formID, record.config, record.directory);
    record.notify(record.sessionID);
    log(record.config, `manual interaction form=${formID} session=${record.sessionID} reason=${reason}`);
    return "cancelled";
  };
  const replyNow = async (sessionID, formID, generation) => {
    const record = registry.records.get(formID);
    if (isForeign(record?.canonicalDirectory ?? sessionDirectoryOf(sessionID))) {
      return "not_pending";
    }
    if (!record) {
      return registry.tombstones.get(formID)?.kind === "cancelled" ? "cancelled" : "not_pending";
    }
    if (record.sessionID !== sessionID) return "not_pending";
    if (record.generation !== generation) return "stale_generation";
    if (record.phase === "cancelled") return "cancelled";
    if (record.phase === "submitting" || record.phase === "replied") return "not_pending";
    if (record.phase !== "countdown") return "not_eligible";
    return submit(record);
  };
  const latestRecord = (sessionID) => {
    let latest;
    for (const record of registry.records.values()) {
      if (record.sessionID === sessionID && (!latest || record.seq > latest.seq)) latest = record;
    }
    return latest;
  };
  const snapshot = (sessionID) => {
    const latest = latestRecord(sessionID);
    const record = isForeign(latest?.canonicalDirectory) ? void 0 : latest;
    return {
      engineID: registry.engineID,
      sessionID,
      revision: registry.sessions.get(sessionID) ?? registry.revision,
      state: record ? toView(record) : null
    };
  };
  return {
    engineID: registry.engineID,
    formCreated,
    formSettled,
    userMessage,
    sessionDeleted,
    cancel,
    replyNow,
    async reconcile() {
      if (!host.listPending) return;
      const sessionIDs = new Set(registry.sessions.keys());
      if (host.listSessions) {
        try {
          for (const sessionID of await host.listSessions()) {
            if (sessionIDs.size >= MAX_ENTRIES) break;
            sessionIDs.add(sessionID);
          }
        } catch {
        }
      }
      for (const sessionID of sessionIDs) {
        if (disposed) return;
        if (isForeign(sessionDirectoryOf(sessionID))) continue;
        const listSeq = ++registry.seq;
        let forms;
        try {
          forms = await host.listPending(sessionID);
        } catch {
          continue;
        }
        if (disposed) return;
        for (const record of Array.from(registry.records.values())) {
          if (record.sessionID === sessionID && record.owner === self && record.phase !== "submitting" && record.seq <= listSeq && !forms.some((form) => form.id === record.formID)) {
            settleQuietly(record);
          }
        }
        for (const form of forms.slice(0, -1)) {
          const kind = registry.tombstones.get(form.id)?.kind;
          if (!registry.records.has(form.id) && kind !== "settled") supersede(form.id, sessionID);
        }
        const newest = forms.at(-1);
        if (newest) await admit(newest, {}, listSeq + 0.5);
      }
    },
    activeForms() {
      const forms = [...arriving].map(([formID, entry]) => ({ formID, sessionID: entry.sessionID }));
      for (const record of registry.records.values()) {
        if (record.owner === self && (record.phase === "evaluating" || record.phase === "countdown") && !arriving.has(record.formID)) {
          forms.push({ formID: record.formID, sessionID: record.sessionID });
        }
      }
      return forms;
    },
    inspect: (sessionID) => latestRecord(sessionID) ?? null,
    snapshot,
    snapshots(sessionID) {
      if (sessionID !== void 0) {
        return registry.sessions.has(sessionID) && isVisible(sessionID) ? [snapshot(sessionID)] : [];
      }
      return [...registry.sessions.keys()].filter(isVisible).map(snapshot);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      arriving.clear();
      for (const [sessionID, lease] of registry.leases) {
        if (lease.owner === self) releaseLease(sessionID);
      }
      for (const record of Array.from(registry.records.values())) {
        if (record.owner !== self) continue;
        clearTimer(record);
        if (record.phase === "manual") keepManual(record);
        registry.records.delete(record.formID);
        host.draft?.release(record.formID);
        if (registry.remediated.delete(record.formID)) unmarkFormRemediated(record.formID);
      }
      if (!host.ephemeral) return;
      for (const sessionID of touched) registry.chains.delete(sessionID);
      for (const [formID, owner] of registry.remediated) {
        if (!touched.has(owner)) continue;
        registry.remediated.delete(formID);
        unmarkFormRemediated(formID);
      }
      for (const [formID, tombstone] of registry.tombstones) {
        const spent = tombstone.kind === "settled" || tombstone.kind === "superseded";
        if (spent && touched.has(tombstone.sessionID ?? "")) {
          registry.tombstones.delete(formID);
        }
      }
    }
  };
}

// src/tui-host.ts
function createDiagnosticLogger(config, prefix) {
  const logPath = typeof config.debugLog === "string" && config.debugLog ? config.debugLog : "";
  return (message) => {
    if (!logPath) return;
    try {
      fs3.appendFileSync(
        logPath,
        `[${prefix}] ${(/* @__PURE__ */ new Date()).toISOString()} ${message}
`,
        { encoding: "utf8", mode: 384 }
      );
    } catch {
    }
  };
}
function ensureDraftLock(lockPath) {
  try {
    fs3.mkdirSync(path3.dirname(lockPath), { recursive: true });
    fs3.writeFileSync(lockPath, "", { encoding: "utf8", mode: 384, flag: "wx" });
    return true;
  } catch {
    return false;
  }
}
function toLegacyOverlay(record) {
  if (!record || record.silent) return void 0;
  const { config, phase } = record;
  const base = {
    requestID: record.formID,
    formID: record.formID,
    sessionID: record.sessionID,
    questions: record.questions,
    detection: record.detection ?? { ok: false, reason: "" },
    agentName: record.agentName,
    agentFound: record.agentFound,
    focusDisabled: true,
    status: "auto",
    markers: config.recommendedMarkers,
    uiText: config.uiText
  };
  const counting = {
    ...base,
    deadlineAt: record.deadlineAt,
    countdown: record.deadlineAt === void 0 ? 0 : Math.ceil(Math.max(0, record.deadlineAt - Date.now()) / 1e3)
  };
  switch (phase) {
    case "countdown":
      return { ...counting, focusDisabled: false };
    case "submitting":
      return { ...counting, focusDisabled: false, deadlineAt: void 0 };
    case "cancelled":
      return record.detection?.ok ? { ...counting, deadlineAt: void 0 } : void 0;
    case "manual":
      return { ...base, status: "manual", statusMessage: config.uiText.manualSubtitle };
    case "unclassified":
      return { ...base, status: "unclassified", statusMessage: config.uiText.unclassifiedSubtitle };
    case "error":
      if (record.reasonCode === "budget-exhausted") {
        return { ...base, status: "error", errorMessage: config.uiText.budgetExhausted };
      }
      if (record.reasonCode === "remediation-failed") {
        return { ...base, status: "error", errorMessage: config.uiText.remediationFailed };
      }
      return { ...base, errorMessage: config.uiText.autoReplyFailed };
    default:
      return void 0;
  }
}
function createTuiEngine(context, options) {
  const lifecycle = new AbortController();
  const sessions = () => context.data.session;
  const locations = /* @__PURE__ */ new Map();
  const drafts = /* @__PURE__ */ new Map();
  const freshMessages = /* @__PURE__ */ new Set();
  const configDirFor = (config, directory) => config.configDir || path3.resolve(directory || context.location?.directory || process.cwd(), ".opencode");
  const locationFor = (sessionID, origin) => origin ?? locations.get(sessionID) ?? context.location;
  const draftFor = (formID, config, directory) => {
    let entry = drafts.get(formID);
    if (!entry) {
      const configDir = configDirFor(config, directory);
      entry = { configDir, lockPath: resolveLockPath(configDir, formID), owned: false };
      drafts.set(formID, entry);
    }
    return entry;
  };
  const syncRemoteLease = (sessionID, active, directory, ttlMs, reason) => {
    const rpcFn = context.client?.rpc;
    if (typeof rpcFn !== "function") return;
    void callMeshRpc({
      rpcGetter: rpcFn.bind(context.client),
      contract: MESH_STATE_RPC_DEFINITION,
      method: "setInteractionLease",
      payload: {
        sessionID,
        owner: "opencode-smart-questions",
        active,
        ...ttlMs !== void 0 ? { ttlMs } : {},
        ...reason ? { reason } : {}
      },
      directory: directory ?? context.location?.directory
    });
  };
  const messageList = async (sessionID, refresh) => {
    const api = sessions()?.message;
    let messages = api?.list?.(sessionID);
    const empty = !Array.isArray(messages) || messages.length === 0;
    const wanted = refresh ? !freshMessages.delete(sessionID) : empty;
    if (wanted && typeof api?.sync === "function") {
      await api.sync(sessionID);
      if (!refresh) freshMessages.add(sessionID);
      messages = api?.list?.(sessionID);
    }
    return Array.isArray(messages) ? messages : [];
  };
  const engine = createEngine(
    {
      ephemeral: true,
      resolveConfig: options.resolveConfig,
      async getSession(sessionID) {
        let info = sessions()?.get?.(sessionID);
        if (!info && typeof sessions()?.sync === "function") {
          await sessions().sync(sessionID);
          info = sessions()?.get?.(sessionID);
        }
        if (!info && typeof sessions()?.root === "function") {
          try {
            const rootID = sessions().root(sessionID);
            if (typeof rootID === "string" && rootID) {
              info = { id: sessionID, parentID: rootID === sessionID ? void 0 : rootID };
            }
          } catch {
          }
        }
        const directory = info?.location?.directory ?? info?.directory;
        if (directory) locations.set(sessionID, { directory });
        return info;
      },
      getMessages: (sessionID) => messageList(sessionID, false),
      refreshMessages: (sessionID) => messageList(sessionID, true),
      async isPending(sessionID, formID, origin) {
        const location = locationFor(sessionID, origin);
        await context.data.session.form.sync(sessionID, location);
        const forms = context.data.session.form.list(sessionID, location);
        return Array.isArray(forms) && forms.some((candidate) => candidate.id === formID);
      },
      async reply(input, origin) {
        await context.data.session.form.reply(input, locationFor(input.sessionID, origin));
      },
      async remediate(sessionID, text) {
        const response = await context.client.session.synthetic(
          {
            sessionID,
            text,
            description: "Smart Questions protocol remediation",
            metadata: stampMeshMetadata(sessionID, {
              owner: "opencode-smart-questions",
              kind: "remediation",
              protected: true
            }),
            delivery: "queue",
            resume: true
          },
          { signal: lifecycle.signal }
        );
        const rejected = response;
        if (rejected?.error || rejected?.ok === false || rejected?.name === "UnknownError") {
          throw new Error("remediation prompt rejected");
        }
      },
      acquireLease(sessionID, { ttlMs, reason, directory }) {
        const release = acquireSessionLease({
          sessionID,
          owner: "opencode-smart-questions",
          kind: "user_interaction",
          ttlMs,
          reason
        });
        syncRemoteLease(sessionID, true, directory, ttlMs, reason);
        return () => {
          release();
          syncRemoteLease(sessionID, false, directory);
        };
      },
      draft: {
        prepare(config, directory) {
          cleanupStaleDrafts(
            configDirFor(config, directory),
            config.timeoutMs,
            createDiagnosticLogger(config, "smart-question-v2-ui")
          );
        },
        canCoordinate(formID, config, directory) {
          const { configDir } = draftFor(formID, config, directory);
          return canUseDraftCoordination(
            configDir,
            createDiagnosticLogger(config, "smart-question-v2-ui")
          );
        },
        hold(formID, config, directory) {
          const entry = draftFor(formID, config, directory);
          if (ensureDraftLock(entry.lockPath)) entry.owned = true;
        },
        isHeld(formID) {
          const entry = drafts.get(formID);
          if (!entry) return false;
          try {
            fs3.statSync(entry.lockPath);
            return true;
          } catch (error) {
            return error.code !== "ENOENT" || !canUseDraftCoordination(entry.configDir);
          }
        },
        release(formID) {
          const entry = drafts.get(formID);
          if (!entry) return;
          drafts.delete(formID);
          if (entry.owned) deleteLockfile(entry.lockPath);
        }
      },
      onChange: (sessionID) => {
        options.onOverlay(sessionID, toLegacyOverlay(engine.inspect(sessionID)));
      },
      onReplied(sessionID, origin) {
        try {
          context.data.session.form.invalidate(sessionID, locationFor(sessionID, origin));
        } catch {
        }
      },
      log: (config, message) => createDiagnosticLogger(config, "smart-question-v2-ui")(message)
    },
    // Keypresses are local here, so there is no remote cancel to wait for.
    { graceMs: 0 }
  );
  return {
    engine,
    dispose() {
      lifecycle.abort();
      engine.dispose();
      locations.clear();
      freshMessages.clear();
    }
  };
}

// src/tui-runtime.js
function loadConfig2(...args) {
  return loadConfig(...args);
}
function detectRecommendations2(...args) {
  return detectRecommendations(args[0], args[1], args[2]);
}
function resolveV2TuiConfig(context, directory = context.location?.directory) {
  return resolveSmartQuestionConfig(directory, context.options);
}
function resolveAgentName(sessionInfo, sessionID) {
  if (sessionInfo && typeof sessionInfo === "object") {
    const record = sessionInfo;
    const agent = record.agent;
    if (typeof agent === "string" && agent.trim().length > 0) {
      return {
        name: agent.trim(),
        found: true
      };
    }
  }
  const shortId = sessionID && typeof sessionID === "string" ? sessionID.slice(0, 8) : "unknown";
  return {
    name: shortId,
    found: false
  };
}
function stripMarker2(label, marker) {
  return stripMarker(label, marker);
}
function formatCountdown2(totalSeconds) {
  return formatCountdown(totalSeconds);
}
function SmartQuestionOverlay(props) {
  const active = () => props.state();
  const markers = () => {
    const fromState = active()?.markers;
    if (fromState !== void 0) return fromState;
    const fromProp = typeof props.markers === "function" ? props.markers() : props.markers;
    return fromProp ?? props.marker ?? DEFAULT_CONFIG.recommendedMarkers ?? [];
  };
  const labels = () => {
    const fromState = active()?.uiText;
    if (fromState !== void 0) return fromState;
    const fromProp = typeof props.uiText === "function" ? props.uiText() : props.uiText;
    return fromProp ?? DEFAULT_CONFIG.uiText;
  };
  const status = createMemo(() => active()?.status ?? "auto");
  const title = createMemo(() => {
    switch (status()) {
      case "manual":
        return " Smart Question \u2014 Manual Decision ";
      case "unclassified":
        return " Smart Question \u2014 Intercepted ";
      case "error":
        return " Smart Question \u2014 Warning ";
      case "auto":
      default:
        return " Smart Question ";
    }
  });
  const borderColor = createMemo(() => {
    switch (status()) {
      case "manual":
        return "yellow";
      case "unclassified":
        return "cyan";
      case "error":
        return "red";
      case "auto":
      default:
        return "cyan";
    }
  });
  const recommendedChecklist = createMemo(() => {
    const state = active();
    if (!state?.detection?.ok) return "";
    return (state.detection.recommendedOptions ?? []).filter((option) => option && typeof option.label === "string").map((option) => stripMarker2(option.label, markers())).filter(Boolean).map((label) => `\u2713 ${label}`).join("   ");
  });
  const rationale = createMemo(() => {
    const state = active();
    if (!state?.detection?.ok) return "";
    const description = state.detection.recommendedOptions?.[0]?.description;
    return typeof description === "string" ? description : "";
  });
  const countdownText = createMemo(() => {
    const state = active();
    const seconds = typeof props.countdown === "function" ? props.countdown() : state?.countdown ?? 0;
    return formatCountdown2(seconds);
  });
  const badge = createMemo(() => {
    const state = active();
    if (!state) return "";
    return state.agentFound ? `${labels().agent} ${state.agentName}` : `${labels().session} ${state.agentName}`;
  });
  return _$createComponent(Show, {
    get when() {
      return active();
    },
    get children() {
      var _el$ = _$createElement("box"), _el$2 = _$createElement("box"), _el$3 = _$createElement("text");
      _$insertNode(_el$, _el$2);
      _$setProp(_el$, "width", "100%");
      _$setProp(_el$, "border", true);
      _$setProp(_el$, "borderStyle", "rounded");
      _$setProp(_el$, "paddingLeft", 1);
      _$setProp(_el$, "paddingRight", 1);
      _$setProp(_el$, "flexDirection", "column");
      _$insertNode(_el$2, _el$3);
      _$setProp(_el$2, "width", "100%");
      _$setProp(_el$2, "flexDirection", "row");
      _$setProp(_el$2, "justifyContent", "flex-end");
      _$setProp(_el$3, "fg", "gray");
      _$insert(_el$3, badge);
      _$insert(_el$, _$createComponent(Show, {
        get when() {
          return status() === "auto";
        },
        get fallback() {
          return _$createComponent(Show, {
            get when() {
              return status() === "manual";
            },
            get fallback() {
              return _$createComponent(Show, {
                get when() {
                  return status() === "unclassified";
                },
                get fallback() {
                  return (() => {
                    var _el$29 = _$createElement("box"), _el$30 = _$createElement("box"), _el$31 = _$createElement("text"), _el$32 = _$createElement("b"), _el$33 = _$createElement("text"), _el$34 = _$createElement("b");
                    _$insertNode(_el$29, _el$30);
                    _$setProp(_el$29, "width", "100%");
                    _$setProp(_el$29, "flexDirection", "column");
                    _$insertNode(_el$30, _el$31);
                    _$insertNode(_el$30, _el$33);
                    _$setProp(_el$30, "width", "100%");
                    _$setProp(_el$30, "flexDirection", "row");
                    _$setProp(_el$30, "justifyContent", "space-between");
                    _$insertNode(_el$31, _el$32);
                    _$setProp(_el$31, "fg", "red");
                    _$insert(_el$32, () => active()?.errorMessage ?? labels().remediationFailed ?? "Remediation stopped. Please answer manually.");
                    _$insertNode(_el$33, _el$34);
                    _$setProp(_el$33, "fg", "red");
                    _$insert(_el$34, () => labels().disabled);
                    return _el$29;
                  })();
                },
                get children() {
                  var _el$20 = _$createElement("box"), _el$21 = _$createElement("box"), _el$22 = _$createElement("text"), _el$23 = _$createElement("b"), _el$24 = _$createElement("text"), _el$25 = _$createElement("b"), _el$27 = _$createElement("box"), _el$28 = _$createElement("text");
                  _$insertNode(_el$20, _el$21);
                  _$insertNode(_el$20, _el$27);
                  _$setProp(_el$20, "width", "100%");
                  _$setProp(_el$20, "flexDirection", "column");
                  _$insertNode(_el$21, _el$22);
                  _$insertNode(_el$21, _el$24);
                  _$setProp(_el$21, "width", "100%");
                  _$setProp(_el$21, "flexDirection", "row");
                  _$setProp(_el$21, "justifyContent", "space-between");
                  _$insertNode(_el$22, _el$23);
                  _$setProp(_el$22, "fg", "cyan");
                  _$insert(_el$23, () => labels().unclassifiedTitle ?? "Unclassified Question Intercepted");
                  _$insertNode(_el$24, _el$25);
                  _$setProp(_el$24, "fg", "magenta");
                  _$insertNode(_el$25, _$createTextNode(`WAITING FOR AGENT`));
                  _$insertNode(_el$27, _el$28);
                  _$setProp(_el$27, "width", "100%");
                  _$setProp(_el$27, "flexDirection", "row");
                  _$setProp(_el$28, "fg", "gray");
                  _$insert(_el$28, () => active()?.statusMessage ?? labels().unclassifiedSubtitle ?? "Agent was asked to classify the question.");
                  return _el$20;
                }
              });
            },
            get children() {
              var _el$12 = _$createElement("box"), _el$13 = _$createElement("box"), _el$14 = _$createElement("text"), _el$15 = _$createElement("b"), _el$16 = _$createElement("text"), _el$17 = _$createElement("b"), _el$18 = _$createElement("box"), _el$19 = _$createElement("text");
              _$insertNode(_el$12, _el$13);
              _$insertNode(_el$12, _el$18);
              _$setProp(_el$12, "width", "100%");
              _$setProp(_el$12, "flexDirection", "column");
              _$insertNode(_el$13, _el$14);
              _$insertNode(_el$13, _el$16);
              _$setProp(_el$13, "width", "100%");
              _$setProp(_el$13, "flexDirection", "row");
              _$setProp(_el$13, "justifyContent", "space-between");
              _$insertNode(_el$14, _el$15);
              _$setProp(_el$14, "fg", "yellow");
              _$insert(_el$15, () => labels().manualTitle ?? "Manual Decision Required");
              _$insertNode(_el$16, _el$17);
              _$setProp(_el$16, "fg", "red");
              _$insert(_el$17, () => labels().disabled);
              _$insertNode(_el$18, _el$19);
              _$setProp(_el$18, "width", "100%");
              _$setProp(_el$18, "flexDirection", "row");
              _$setProp(_el$19, "fg", "gray");
              _$insert(_el$19, () => active()?.statusMessage ?? labels().manualSubtitle ?? "Auto-selection disabled \u2014 human approval required.");
              return _el$12;
            }
          });
        },
        get children() {
          return [(() => {
            var _el$4 = _$createElement("box"), _el$5 = _$createElement("text"), _el$6 = _$createElement("b");
            _$insertNode(_el$4, _el$5);
            _$setProp(_el$4, "width", "100%");
            _$setProp(_el$4, "flexDirection", "row");
            _$setProp(_el$4, "justifyContent", "space-between");
            _$insertNode(_el$5, _el$6);
            _$setProp(_el$5, "fg", "green");
            _$insert(_el$6, recommendedChecklist);
            _$insert(_el$4, _$createComponent(Show, {
              get when() {
                return !active()?.focusDisabled;
              },
              get fallback() {
                return (() => {
                  var _el$35 = _$createElement("text"), _el$36 = _$createElement("b");
                  _$insertNode(_el$35, _el$36);
                  _$setProp(_el$35, "fg", "red");
                  _$insert(_el$36, () => labels().disabled);
                  return _el$35;
                })();
              },
              get children() {
                var _el$7 = _$createElement("text"), _el$8 = _$createElement("b");
                _$insertNode(_el$7, _el$8);
                _$setProp(_el$7, "fg", "yellow");
                _$insert(_el$8, countdownText);
                return _el$7;
              }
            }), null);
            return _el$4;
          })(), _$createComponent(Show, {
            get when() {
              return active()?.errorMessage;
            },
            get children() {
              var _el$9 = _$createElement("text");
              _$setProp(_el$9, "fg", "red");
              _$insert(_el$9, () => active()?.errorMessage);
              return _el$9;
            }
          }), _$createComponent(Show, {
            get when() {
              return rationale();
            },
            get children() {
              var _el$0 = _$createElement("box"), _el$1 = _$createElement("text"), _el$10 = _$createTextNode(` `), _el$11 = _$createElement("text");
              _$insertNode(_el$0, _el$1);
              _$insertNode(_el$0, _el$11);
              _$setProp(_el$0, "flexDirection", "row");
              _$insertNode(_el$1, _el$10);
              _$setProp(_el$1, "fg", "gray");
              _$insert(_el$1, () => labels().recommendation, _el$10);
              _$insert(_el$11, rationale);
              return _el$0;
            }
          })];
        }
      }), null);
      _$effect((_p$) => {
        var _v$ = borderColor(), _v$2 = title();
        _v$ !== _p$.e && (_p$.e = _$setProp(_el$, "borderColor", _v$, _p$.e));
        _v$2 !== _p$.t && (_p$.t = _$setProp(_el$, "title", _v$2, _p$.t));
        return _p$;
      }, {
        e: void 0,
        t: void 0
      });
      return _el$;
    }
  });
}
var MAX_TRACKED = 512;
var RPC_TIMEOUT_MS = 1500;
var CANCEL_ATTEMPTS = 3;
var TOO_LATE_MESSAGE = "Too late \u2014 the answer was already submitted.";
var UNCONFIRMED_MESSAGE = "Cancel not confirmed \u2014 answer manually.";
var REPROBE_MIN_MS = 250;
var REPROBE_MAX_MS = 8e3;
var HIDDEN_REASONS = /* @__PURE__ */ new Set(["unsupported-field", "ignored", "coordination-unavailable", "draft-held"]);
function setBounded(map, key, value) {
  map.delete(key);
  map.set(key, value);
  while (map.size > MAX_TRACKED) {
    map.delete(map.keys().next().value);
  }
}
var setup = async (context) => {
  const formApi = context?.data?.session?.form;
  if (!context || typeof context !== "object" || typeof context.data?.on !== "function" || typeof formApi?.sync !== "function" || typeof formApi?.list !== "function" || typeof formApi?.reply !== "function" || typeof formApi?.invalidate !== "function" || typeof context.renderer?.keyInput?.on !== "function" || typeof context.renderer?.keyInput?.off !== "function" || typeof context.ui?.router?.current !== "function" || typeof context.ui?.slot !== "function") {
    return;
  }
  const pluginOptions = context.options;
  if (typeof pluginOptions?.resolveConfig !== "function" && hasSmartQuestionConfigOptions(pluginOptions)) {
    const explicitConfig = resolveV2TuiConfig(context);
    if (!explicitConfig?.enabled) return;
  }
  let disposed = false;
  const lifecycleController = new AbortController();
  const [activeBySession, setActiveBySession] = createSignal({});
  let owner = "unknown";
  let legacy;
  const probing = /* @__PURE__ */ new Map();
  let reprobeTimer;
  let reprobeDelay = REPROBE_MIN_MS;
  const heldUpdates = /* @__PURE__ */ new Map();
  const awaitingOwner = /* @__PURE__ */ new Map();
  const openForms = /* @__PURE__ */ new Map();
  const serverViews = /* @__PURE__ */ new Map();
  const locallyCancelled = /* @__PURE__ */ new Map();
  const notices = /* @__PURE__ */ new Map();
  let serverEngineID;
  let stopServerEvents;
  let displayTick;
  const updateSessionState = (sessionID, updater) => {
    setActiveBySession((current) => {
      const prev = current[sessionID];
      const updated = updater(prev);
      if (updated === prev) return current;
      const next = {
        ...current
      };
      if (updated) next[sessionID] = updated;
      else delete next[sessionID];
      return next;
    });
    syncDisplayTick();
  };
  const isCounting = (state) => state.deadlineAt !== void 0 && !state.focusDisabled;
  function syncDisplayTick() {
    const counting = !disposed && Object.values(activeBySession()).some(isCounting);
    if (counting && !displayTick) {
      displayTick = setInterval(() => {
        for (const [sessionID, state] of Object.entries(activeBySession())) {
          if (!isCounting(state)) continue;
          const countdown = Math.ceil(Math.max(0, state.deadlineAt - Date.now()) / 1e3);
          updateSessionState(sessionID, (current) => {
            if (!current || current.countdown === countdown) return current;
            return {
              ...current,
              countdown
            };
          });
        }
      }, 250);
    } else if (!counting && displayTick) {
      clearInterval(displayTick);
      displayTick = void 0;
    }
  }
  const rpcClient = () => {
    const client = context.client;
    if (typeof client?.rpc !== "function") return void 0;
    try {
      return client.rpc(SMART_QUESTIONS_RPC_DEFINITION);
    } catch {
      return void 0;
    }
  };
  const callOptions = (location) => ({
    location: location ?? context.location,
    signal: lifecycleController.signal
  });
  const withTimeout = async (call) => {
    let timer;
    try {
      return await Promise.race([Promise.resolve().then(call), new Promise((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error("rpc timeout")), RPC_TIMEOUT_MS);
      })]);
    } finally {
      clearTimeout(timer);
    }
  };
  const toServerOverlay = (state, location) => {
    if (!state || state.reasonCode && HIDDEN_REASONS.has(state.reasonCode)) return void 0;
    const config = resolveV2TuiConfig(context, location?.directory ?? context.location?.directory) ?? DEFAULT_CONFIG;
    const recommendedOptions = (state.choices ?? []).flatMap((choice) => choice.labels.map((label) => ({
      label,
      description: choice.description ?? ""
    })));
    const isAuto = state.decision?.status === "auto";
    const notice = notices.get(state.formID);
    const base = {
      requestID: state.formID,
      formID: state.formID,
      sessionID: state.sessionID,
      questions: [],
      detection: isAuto ? {
        ok: true,
        answers: (state.choices ?? []).map((c) => c.labels),
        recommendedOptions
      } : {
        ok: false,
        reason: state.reasonCode ?? ""
      },
      agentName: state.agentName ?? state.sessionID.slice(0, 8),
      agentFound: Boolean(state.agentName) && state.agentName !== state.sessionID.slice(0, 8),
      focusDisabled: true,
      status: "auto",
      markers: config.recommendedMarkers,
      uiText: config.uiText,
      ...notice ? {
        errorMessage: notice
      } : {}
    };
    const countdown = Math.ceil((state.remainingMs ?? 0) / 1e3);
    switch (state.phase) {
      case "countdown":
        return {
          ...base,
          focusDisabled: locallyCancelled.has(state.formID) || Boolean(notice),
          // Relative time, because the server clock may differ from ours.
          deadlineAt: Date.now() + (state.remainingMs ?? 0),
          countdown
        };
      case "submitting":
        return {
          ...base,
          focusDisabled: Boolean(notice),
          countdown: 0
        };
      case "cancelled":
        return isAuto ? {
          ...base,
          countdown
        } : void 0;
      case "manual":
        return {
          ...base,
          status: "manual",
          statusMessage: config.uiText.manualSubtitle
        };
      case "unclassified":
        return {
          ...base,
          status: "unclassified",
          statusMessage: config.uiText.unclassifiedSubtitle
        };
      case "error":
        if (state.reasonCode === "budget-exhausted") {
          return {
            ...base,
            status: "error",
            errorMessage: config.uiText.budgetExhausted
          };
        }
        if (state.reasonCode === "remediation-failed") {
          return {
            ...base,
            status: "error",
            errorMessage: config.uiText.remediationFailed
          };
        }
        return {
          ...base,
          errorMessage: config.uiText.autoReplyFailed
        };
      default:
        return void 0;
    }
  };
  const applySnapshot = (snapshot, location) => {
    if (disposed || owner !== "server" || !snapshot?.sessionID) return;
    if (snapshot.engineID !== serverEngineID) {
      for (const sessionID of serverViews.keys()) updateSessionState(sessionID, () => void 0);
      serverViews.clear();
      serverEngineID = snapshot.engineID;
    }
    const previous = serverViews.get(snapshot.sessionID);
    if (previous && snapshot.revision < previous.revision) return;
    const where = location ?? previous?.location;
    setBounded(serverViews, snapshot.sessionID, {
      revision: snapshot.revision,
      state: snapshot.state,
      location: where
    });
    const state = snapshot.state;
    if (state && state.phase !== "evaluating" && state.phase !== "countdown") {
      openForms.delete(state.formID);
    }
    updateSessionState(snapshot.sessionID, () => toServerOverlay(state, where));
  };
  const leaveServerMode = () => {
    stopServerEvents?.();
    stopServerEvents = void 0;
    for (const sessionID of serverViews.keys()) updateSessionState(sessionID, () => void 0);
    serverViews.clear();
    openForms.clear();
    heldUpdates.clear();
  };
  const onServerUpdate = (event) => {
    const snapshot = event?.data;
    if (owner !== "unknown") {
      if (snapshot) applySnapshot(snapshot, event?.location);
      return;
    }
    if (!snapshot?.sessionID) return;
    const held = heldUpdates.get(snapshot.sessionID)?.snapshot;
    if (held?.engineID === snapshot.engineID && snapshot.revision < held.revision) return;
    setBounded(heldUpdates, snapshot.sessionID, {
      snapshot,
      location: event?.location
    });
  };
  const directoryOf = (location) => location?.directory ?? context.location?.directory;
  const probeOwner = async (location) => {
    const client = rpcClient();
    if (typeof client?.getState !== "function") return;
    const previous = stopServerEvents;
    stopServerEvents = client.events?.on?.("updated", (event) => onServerUpdate(event), {
      signal: lifecycleController.signal
    });
    previous?.();
    const engineBefore = serverEngineID;
    const viewsBefore = [...serverViews];
    let result;
    try {
      result = await withTimeout(() => client.getState({}, callOptions(location)));
    } catch {
      return;
    }
    if (disposed) return;
    if (result?.owner === "server") {
      if (serverEngineID !== engineBefore && serverEngineID !== result.engineID) return;
      const adopting = owner === "unknown";
      owner = "server";
      legacy?.dispose();
      legacy = void 0;
      const sessions = result.sessions ?? [];
      for (const [sessionID, view] of viewsBefore) {
        if (serverViews.get(sessionID) !== view) continue;
        if (directoryOf(view.location) !== directoryOf(location)) continue;
        if (sessions.some((snapshot) => snapshot.sessionID === sessionID)) continue;
        serverViews.delete(sessionID);
        updateSessionState(sessionID, () => void 0);
      }
      for (const snapshot of sessions) applySnapshot(snapshot, location);
      for (const held of heldUpdates.values()) {
        if (held.snapshot.engineID === result.engineID) applySnapshot(held.snapshot, held.location);
      }
      heldUpdates.clear();
      if (adopting) {
        for (const [formID, form] of openForms) {
          if (form.cancelled) sendCancel(formID, form, form.cancelled);
        }
      }
    } else if (result?.owner === "tui") {
      const open = owner === "unknown" ? [...openForms] : [];
      stopServerEvents?.();
      stopServerEvents = void 0;
      leaveServerMode();
      owner = "tui";
      legacy ??= createTuiEngine(context, {
        resolveConfig: (directory) => resolveV2TuiConfig(context, directory ?? context.location?.directory),
        onOverlay: (sessionID, state) => updateSessionState(sessionID, () => state)
      });
      for (const [formID, tracked] of open) {
        if (tracked.cancelled) legacy.engine.cancel(formID, tracked.cancelled, tracked.sessionID);
        if (!tracked.form) continue;
        const {
          location: where
        } = tracked;
        void legacy.engine.formCreated(tracked.form, {
          directory: where?.directory,
          location: where
        });
      }
    }
  };
  const refreshOwner = (location) => {
    const where = location ?? context.location;
    const key = JSON.stringify([where?.directory, where?.workspaceID]);
    let probe = probing.get(key);
    if (!probe) {
      probe = probeOwner(location).finally(() => probing.delete(key));
      probing.set(key, probe);
    }
    return probe;
  };
  const scheduleReprobe = () => {
    if (disposed || owner !== "unknown" || reprobeTimer || openForms.size === 0) return;
    reprobeTimer = setTimeout(() => {
      reprobeTimer = void 0;
      if (disposed || owner !== "unknown") return;
      const locations = [...openForms.values()].map((form) => form.location);
      void Promise.all(locations.map(refreshOwner)).then(scheduleReprobe, scheduleReprobe);
    }, reprobeDelay);
    reprobeDelay = Math.min(reprobeDelay * 2, REPROBE_MAX_MS);
  };
  const sendCancel = (formID, form, reason) => {
    if (locallyCancelled.has(formID)) return;
    setBounded(locallyCancelled, formID, true);
    updateSessionState(form.sessionID, (current) => current?.formID === formID ? {
      ...current,
      focusDisabled: true
    } : current);
    const report = (message) => {
      try {
        context.ui.toast?.show?.({
          variant: "warning",
          message
        });
      } catch {
      }
      setBounded(notices, formID, message);
      updateSessionState(form.sessionID, (current) => current?.formID === formID ? {
        ...current,
        focusDisabled: true,
        errorMessage: message
      } : current);
    };
    void (async () => {
      for (let attempt = 0; attempt < CANCEL_ATTEMPTS && !disposed; attempt++) {
        try {
          const client = rpcClient();
          const result = await withTimeout(() => client.cancel({
            formID,
            sessionID: form.sessionID,
            reason
          }, callOptions(form.location)));
          if (result?.outcome === "too_late") report(TOO_LATE_MESSAGE);
          return;
        } catch {
        }
      }
      if (disposed) return;
      locallyCancelled.delete(formID);
      if (!legacy) report(UNCONFIRMED_MESSAGE);
    })();
  };
  const onFormCreated = async (event) => {
    if (disposed) return;
    const form = event?.data?.form ?? event?.properties?.form;
    if (!form?.id || !form.sessionID || form.sessionID === "global") return;
    const location = event?.location;
    const origin = {
      directory: location?.directory,
      location
    };
    let tracked;
    if (owner === "unknown") {
      if (awaitingOwner.has(form.id)) return;
      const cancelled = openForms.get(form.id)?.cancelled;
      openForms.delete(form.id);
      tracked = {
        sessionID: form.sessionID,
        location,
        form,
        cancelled
      };
      setBounded(awaitingOwner, form.id, tracked);
      await refreshOwner(location);
      if (disposed || awaitingOwner.get(form.id) !== tracked) return;
      awaitingOwner.delete(form.id);
      if (tracked.cancelled) {
        legacy?.engine.cancel(form.id, tracked.cancelled, form.sessionID);
        if (owner === "server") sendCancel(form.id, tracked, tracked.cancelled);
      }
    }
    if (legacy) {
      await legacy.engine.formCreated(form, origin);
    } else if (owner === "server") {
      if (!locallyCancelled.has(form.id)) {
        setBounded(openForms, form.id, {
          sessionID: form.sessionID,
          location
        });
      }
    } else if (tracked) {
      if (openForms.size === 0) reprobeDelay = REPROBE_MIN_MS;
      setBounded(openForms, form.id, tracked);
      scheduleReprobe();
    }
  };
  const forgetForm = (formID) => {
    awaitingOwner.delete(formID);
    openForms.delete(formID);
    locallyCancelled.delete(formID);
    notices.delete(formID);
  };
  const forgetSessionForms = (sessionID) => {
    for (const forms of [awaitingOwner, openForms]) {
      for (const [formID, form] of forms) {
        if (form.sessionID === sessionID) forms.delete(formID);
      }
    }
  };
  const onFormSettled = (event, kind = "replied") => {
    const payload = event?.data ?? event?.properties;
    const rawFormID = payload?.formID ?? payload?.id ?? payload?.form?.id;
    const formID = typeof rawFormID === "string" ? rawFormID : void 0;
    const rawSessionID = payload?.sessionID ?? payload?.form?.sessionID;
    const sessionID = typeof rawSessionID === "string" ? rawSessionID : void 0;
    if (formID) forgetForm(formID);
    if (legacy) {
      legacy.engine.formSettled({
        formID,
        sessionID,
        kind,
        directory: event?.location?.directory
      });
      return;
    }
    if (!formID) return;
    for (const [sid, view] of serverViews) {
      if (view.state?.formID !== formID) continue;
      view.state = null;
      updateSessionState(sid, () => void 0);
    }
  };
  const cleanups = [];
  const disposeCleanups = () => {
    for (const cleanup of cleanups.splice(0).reverse()) {
      try {
        cleanup();
      } catch {
      }
    }
  };
  const teardown = () => {
    disposed = true;
    lifecycleController.abort();
    try {
      stopServerEvents?.();
    } catch {
    }
    legacy?.dispose();
    legacy = void 0;
    disposeCleanups();
    clearTimeout(reprobeTimer);
    heldUpdates.clear();
    awaitingOwner.clear();
    openForms.clear();
    serverViews.clear();
    locallyCancelled.clear();
    notices.clear();
    setActiveBySession({});
    syncDisplayTick();
  };
  const NON_INTERVENTION_KEYS = /* @__PURE__ */ new Set(["pageup", "pagedown", "home", "end", "scrollup", "scrolldown", "f1", "f2", "f3", "f4", "f5", "f6", "f7", "f8", "f9", "f10", "f11", "f12", "shift", "ctrl", "control", "alt", "option", "meta", "super", "hyper", "leftshift", "rightshift", "leftctrl", "rightctrl", "leftalt", "rightalt", "leftmeta", "rightmeta", "leftsuper", "rightsuper", "lefthyper", "righthyper", "iso_level3_shift", "iso_level5_shift", "capslock", "numlock", "scrolllock"]);
  const getCachedSessionInfo = (sessionID) => {
    try {
      let sessionInfo = context.data.session?.get?.(sessionID);
      if (!sessionInfo && typeof context.data.session?.root === "function") {
        const rootID = context.data.session.root(sessionID);
        if (typeof rootID === "string" && rootID) {
          sessionInfo = {
            id: sessionID,
            parentID: rootID === sessionID ? void 0 : rootID
          };
        }
      }
      return sessionInfo;
    } catch {
      return void 0;
    }
  };
  const checkSessionEligibility = (sessionInfo, eventLocation) => {
    const sessionDirectory2 = sessionInfo?.location?.directory ?? sessionInfo?.directory;
    const directory = eventLocation?.directory ?? sessionDirectory2 ?? context.location?.directory;
    const config = resolveV2TuiConfig(context, directory);
    if (!config?.enabled) return false;
    return isEligibleSessionInfo(sessionInfo, config.includeSubagents === true);
  };
  const setHandoffIfEligible = (sessionID, payload, eventLocation) => {
    const handoff = extractTrustedGuardianHandoff(payload, sessionID);
    if (!handoff) return;
    const cachedInfo = getCachedSessionInfo(sessionID);
    if (cachedInfo !== void 0 || typeof context.data.session?.sync !== "function") {
      if (checkSessionEligibility(cachedInfo, eventLocation)) {
        setActiveHandoff(sessionID, handoff);
      }
      return;
    }
    void (async () => {
      try {
        await context.data.session.sync(sessionID);
      } catch {
        return;
      }
      if (disposed) return;
      const syncedInfo = getCachedSessionInfo(sessionID);
      if (checkSessionEligibility(syncedInfo, eventLocation)) {
        setActiveHandoff(sessionID, handoff);
      }
    })();
  };
  let lastRenderedSlotSessionID;
  const cancellableForms = () => {
    const forms = new Map(awaitingOwner);
    for (const {
      formID,
      sessionID
    } of legacy?.engine.activeForms() ?? []) {
      forms.set(formID, {
        sessionID
      });
    }
    for (const [formID, form] of openForms) forms.set(formID, form);
    for (const [sessionID, view] of serverViews) {
      const phase = view.state?.phase;
      if (phase === "evaluating" || phase === "countdown") {
        forms.set(view.state.formID, {
          sessionID,
          location: view.location
        });
      }
    }
    return forms;
  };
  const cancelActiveInteraction = (reason) => {
    const forms = cancellableForms();
    if (forms.size === 0) return;
    const targets = /* @__PURE__ */ new Set();
    try {
      const route = context.ui.router.current();
      if (route?.type === "session" && route.sessionID) {
        targets.add(route.sessionID);
      }
    } catch {
    }
    if (lastRenderedSlotSessionID) {
      targets.add(lastRenderedSlotSessionID);
    }
    const rootFn = context.data.session?.root;
    const activeRoots = /* @__PURE__ */ new Set();
    if (typeof rootFn === "function") {
      for (const sid of targets) {
        try {
          const rootID = rootFn(sid);
          if (typeof rootID === "string" && rootID) activeRoots.add(rootID);
        } catch {
        }
      }
    }
    for (const form of forms.values()) {
      if (targets.has(form.sessionID)) continue;
      if (targets.size === 0) {
        targets.add(form.sessionID);
        continue;
      }
      if (typeof rootFn === "function" && activeRoots.size > 0) {
        try {
          const rootID = rootFn(form.sessionID);
          if (typeof rootID === "string" && activeRoots.has(rootID)) {
            targets.add(form.sessionID);
          }
        } catch {
        }
      }
    }
    for (const [formID, form] of forms) {
      if (!targets.has(form.sessionID)) continue;
      const waiting = awaitingOwner.get(formID) ?? openForms.get(formID);
      if (waiting) waiting.cancelled = reason;
      if (legacy) legacy.engine.cancel(formID, reason, form.sessionID);
      else sendCancel(formID, form, reason);
    }
  };
  const onKey = (keyEvent) => {
    if (keyEvent?.ctrl || keyEvent?.meta || keyEvent?.alt || keyEvent?.option || keyEvent?.super || keyEvent?.hyper) {
      return;
    }
    const keyName = typeof keyEvent?.name === "string" ? keyEvent.name.toLowerCase() : "";
    if (keyName && NON_INTERVENTION_KEYS.has(keyName)) return;
    cancelActiveInteraction("keypress");
  };
  const onPaste = () => {
    cancelActiveInteraction("paste");
  };
  try {
    cleanups.push(context.data.on("form.created", onFormCreated));
    cleanups.push(context.data.on("form.replied", (event) => onFormSettled(event, "replied")));
    cleanups.push(context.data.on("form.cancelled", (event) => onFormSettled(event, "cancelled")));
    cleanups.push(context.data.on("session.synthetic", (event) => {
      const payload = event?.data ?? event?.properties;
      const sessionID = String(payload?.sessionID ?? "");
      if (!sessionID || sessionID === "global") return;
      setHandoffIfEligible(sessionID, payload, event?.location);
    }));
    cleanups.push(context.data.on("session.inbox.enqueued", (event) => {
      const payload = event?.data ?? event?.properties;
      const item = payload?.item;
      const sessionID = String(payload?.sessionID ?? item?.sessionID ?? "");
      if (!sessionID || sessionID === "global") return;
      if (item?.type === "synthetic") {
        setHandoffIfEligible(sessionID, item, event?.location);
      } else if (item?.type === "user" && !isInternalNonHumanMessage(item, sessionID)) {
        forgetSessionForms(sessionID);
        if (legacy) legacy.engine.userMessage(sessionID);
        else invalidateActiveHandoff(sessionID);
      }
    }));
    cleanups.push(context.data.on("session.deleted", (event) => {
      const payload = event?.data ?? event?.properties;
      const sessionID = String(payload?.sessionID ?? payload?.info?.id ?? payload?.session?.id ?? payload?.id ?? "");
      if (sessionID && sessionID !== "global") {
        forgetSessionForms(sessionID);
        serverViews.delete(sessionID);
        if (legacy) {
          legacy.engine.sessionDeleted(sessionID);
        } else {
          clearActiveHandoff(sessionID);
          forgetMeshSession(sessionID);
        }
        updateSessionState(sessionID, () => void 0);
      }
    }));
    for (const type of ["server.connected", "plugin.updated"]) {
      cleanups.push(context.data.on(type, (event) => {
        if (!disposed) void refreshOwner(event?.location);
      }));
    }
    const keyInput = context.renderer.keyInput;
    const subscribeKey = typeof keyInput.prependListener === "function" ? keyInput.prependListener.bind(keyInput) : keyInput.on.bind(keyInput);
    subscribeKey("keypress", onKey);
    cleanups.push(() => keyInput.off("keypress", onKey));
    subscribeKey("paste", onPaste);
    cleanups.push(() => keyInput.off("paste", onPaste));
    cleanups.push(context.ui.slot({
      append: "session.composer.top",
      render: (slotProps) => {
        const getSessionID = () => {
          const sid = slotProps?.sessionID ?? context.ui.router.current()?.sessionID;
          if (typeof sid === "string" && sid) {
            lastRenderedSlotSessionID = sid;
          }
          return sid;
        };
        return _$createComponent(SmartQuestionOverlay, {
          state: () => {
            const sid = getSessionID();
            return sid ? activeBySession()[sid] ?? null : null;
          },
          countdown: () => {
            const sid = getSessionID();
            return sid ? activeBySession()[sid]?.countdown ?? 0 : 0;
          },
          markers: () => {
            const sid = getSessionID();
            return sid ? activeBySession()[sid]?.markers ?? DEFAULT_CONFIG.recommendedMarkers : DEFAULT_CONFIG.recommendedMarkers;
          },
          uiText: () => {
            const sid = getSessionID();
            return sid ? activeBySession()[sid]?.uiText ?? DEFAULT_CONFIG.uiText : DEFAULT_CONFIG.uiText;
          }
        });
      }
    }));
  } catch (error) {
    teardown();
    throw error;
  }
  void refreshOwner();
  return teardown;
};
var OpencodeSmartQuestionsTui = OpenCodeV2Tui.define({
  id: "opencode-smart-questions.tui",
  setup
});
var tui_runtime_default = OpencodeSmartQuestionsTui;
export {
  OpencodeSmartQuestionsTui,
  SmartQuestionOverlay,
  tui_runtime_default as default,
  detectRecommendations2 as detectRecommendations,
  formatCountdown2 as formatCountdown,
  loadConfig2 as loadConfig,
  resolveAgentName,
  setup,
  stripMarker2 as stripMarker
};
