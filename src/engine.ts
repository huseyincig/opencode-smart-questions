/**
 * Host-agnostic countdown engine. Exactly one host runs it: the server plugin when
 * `ctx.session.form` exists, otherwise the TUI.
 */
import { randomUUID } from 'node:crypto';

import { buildUnclassifiedRemediationPrompt } from './backend.js';
import { canonicalMeshDirectory, forgetMeshSession } from './bridge.js';
import { DEFAULT_CONFIG, DEFAULT_MAX_UNCLASSIFIED_REMEDIATIONS } from './config.js';
import { computeQuestionFingerprint } from './detector.js';
import { diagnosticErrorCode, recordSmartQuestionDecision } from './diagnostics.js';
import { classifyV2Form, type V2FormClassification, type V2FormInfo } from './form-adapter.js';
import {
  clearActiveHandoff,
  consumeActiveHandoff,
  extractCurrentTurnGuardianHandoff,
  getActiveHandoff,
  invalidateActiveHandoff,
  isHandoffExpired,
  markFormRemediated,
  setActiveHandoff,
  unmarkFormRemediated,
  type OpenCodeHandoff,
} from './handoff.js';
import type {
  CancelOutcome,
  CancelReason,
  ChoiceView,
  DecisionStatus,
  FormPhase,
  FormStateView,
  RedactedConfigSummary,
  ReplyOutcome,
  SessionSnapshot,
} from './rpc.js';
import {
  classifySessionScope,
  isAutomationSessionID,
  isEligibleSessionScope,
  resolveSessionLineage,
} from './session-scope.js';
import type { DetectionResult, QuestionInfo, SmartQuestionConfig } from './types.js';
import { stripMarker } from './view-model.js';

export const DEFAULT_GRACE_MS = 250;
const MAX_TIMER_MS = 2_147_483_647;
const MAX_ENTRIES = 512;
const REMEDIATION_LEASE_TTL_MS = 45_000;
const MAX_EARLY_CANCELS = 128;
const EARLY_CANCEL_TTL_MS = 60_000;

export type FormAnswerMap = Record<string, string | string[]>;

export interface FormOrigin {
  /** Directory carried by the host event, if any. */
  directory?: string | undefined;
  /** Opaque location handed back to `isPending` and `reply`. */
  location?: { directory?: string; workspaceID?: string } | undefined;
}

export interface EngineClock {
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: any): void;
}

export interface EngineDraftGuard {
  prepare(config: SmartQuestionConfig, directory?: string): void;
  canCoordinate(formID: string, config: SmartQuestionConfig, directory?: string): boolean;
  hold(formID: string, config: SmartQuestionConfig, directory?: string): void;
  /** True when a draft lock forbids replying, or its absence cannot be verified. */
  isHeld(formID: string): boolean;
  release(formID: string): void;
}

export interface EngineHost {
  /** Remediation budgets and settled forms die with this engine; cancellations still survive. */
  ephemeral?: boolean | undefined;
  /** Set when several engine instances share one event stream. */
  claimDirectory?: string | undefined;
  resolveConfig(directory?: string): SmartQuestionConfig | null;
  getSession(sessionID: string): Promise<unknown>;
  getMessages(sessionID: string): Promise<readonly unknown[]>;
  refreshMessages?(sessionID: string): Promise<readonly unknown[]>;
  isPending(sessionID: string, formID: string, origin?: FormOrigin['location']): Promise<boolean>;
  reply(
    input: { sessionID: string; formID: string; answer: FormAnswerMap },
    origin?: FormOrigin['location']
  ): Promise<void>;
  /** Rejects when the prompt was not admitted. */
  remediate(sessionID: string, text: string): Promise<void>;
  listPending?(sessionID: string): Promise<readonly V2FormInfo[]>;
  /** Sessions that may hold pending forms this engine has not seen yet. */
  listSessions?(): Promise<readonly string[]>;
  acquireLease(
    sessionID: string,
    options: { ttlMs: number; reason: string; directory?: string | undefined }
  ): () => void;
  draft?: EngineDraftGuard | undefined;
  onChange?(sessionID: string): void;
  onReplied?(sessionID: string, origin?: FormOrigin['location']): void;
  log?(config: SmartQuestionConfig, message: string): void;
}

export interface EngineRecordView {
  formID: string;
  sessionID: string;
  phase: FormPhase;
  /** Nothing should be shown for this record. */
  silent: boolean;
  reasonCode?: string | undefined;
  cancelReason?: CancelReason | undefined;
  errorCode?: string | undefined;
  questions: QuestionInfo[];
  detection?: DetectionResult | undefined;
  config: SmartQuestionConfig;
  agentName: string;
  agentFound: boolean;
  deadlineAt?: number | undefined;
}

export interface SmartQuestionsEngine {
  readonly engineID: string;
  formCreated(form: V2FormInfo, origin?: FormOrigin): Promise<void>;
  formSettled(input: {
    formID?: string | undefined;
    sessionID?: string | undefined;
    kind: 'replied' | 'cancelled';
    directory?: string | undefined;
  }): void;
  userMessage(sessionID: string, directory?: string): void;
  sessionDeleted(sessionID: string): void;
  cancel(formID: string, reason: CancelReason, sessionID?: string): CancelOutcome;
  replyNow(sessionID: string, formID: string, generation: number): Promise<ReplyOutcome>;
  reconcile(): Promise<void>;
  /** Forms that can still be cancelled. */
  activeForms(): Array<{ formID: string; sessionID: string }>;
  inspect(sessionID: string): EngineRecordView | null;
  snapshot(sessionID: string): SessionSnapshot;
  snapshots(sessionID?: string): SessionSnapshot[];
  dispose(): void;
}

interface FormRecord extends EngineRecordView {
  seq: number;
  generation: number;
  owner: object;
  clock: EngineClock;
  origin?: FormOrigin['location'];
  directory?: string | undefined;
  canonicalDirectory?: string | undefined;
  title?: string | undefined;
  answer?: FormAnswerMap | undefined;
  decisionStatus?: DecisionStatus | undefined;
  timer?: unknown;
  retryable: boolean;
  notify: (sessionID: string) => void;
}

interface Tombstone {
  sessionID?: string | undefined;
  /** `superseded`: replaced by a newer form. `manual`: held for the user; never re-armed. */
  kind: 'cancelled' | 'settled' | 'superseded' | 'manual';
  cancelReason?: CancelReason | undefined;
  submitted?: boolean | undefined;
  /** Settled without having seen the host's settlement event. */
  quiet?: boolean | undefined;
  held?: Pick<FormRecord, 'reasonCode' | 'silent' | 'questions'> | undefined;
}

interface EarlyCancel {
  sessionID?: string | undefined;
  cancelReason: CancelReason;
  at: number;
}

interface Registry {
  engineID: string;
  generation: number;
  revision: number;
  seq: number;
  records: Map<string, FormRecord>;
  tombstones: Map<string, Tombstone>;
  sessions: Map<string, number>;
  /** Canonical directory per tracked session. */
  directories: Map<string, string>;
  /** Cancels for forms nobody has seen; kept apart so they cannot evict real tombstones. */
  early: Map<string, EarlyCancel>;
  chains: Map<string, { fingerprint: string; failures: number }>;
  remediated: Map<string, string>;
  leases: Map<string, { formID: string; release: () => void; owner: object }>;
}

const REGISTRY_SYMBOL = Symbol.for('opencode.smart-questions.engine.v1');
const globalRegistry = globalThis as unknown as { [REGISTRY_SYMBOL]?: Registry | undefined };

function getRegistry(): Registry {
  return (globalRegistry[REGISTRY_SYMBOL] ??= {
    engineID: randomUUID(),
    generation: 0,
    revision: 0,
    seq: 0,
    records: new Map(),
    tombstones: new Map(),
    sessions: new Map(),
    directories: new Map(),
    early: new Map(),
    chains: new Map(),
    remediated: new Map(),
    leases: new Map(),
  });
}

export function resetEngineRegistryForTests(): void {
  for (const record of globalRegistry[REGISTRY_SYMBOL]?.records.values() ?? []) {
    if (record.timer !== undefined) record.clock.clearTimeout(record.timer);
  }
  globalRegistry[REGISTRY_SYMBOL] = undefined;
}

function setCapped<K, V>(map: Map<K, V>, key: K, value: V): void {
  map.delete(key);
  map.set(key, value);
  while (map.size > MAX_ENTRIES) {
    map.delete(map.keys().next().value as K);
  }
}

const isActive = (record: FormRecord) =>
  record.phase === 'evaluating' || record.phase === 'countdown' || record.phase === 'submitting';

export function redactConfig(config: SmartQuestionConfig | null): RedactedConfigSummary {
  const source = config ?? { ...DEFAULT_CONFIG, enabled: false };
  return {
    enabled: source.enabled === true,
    timeoutMs: source.timeoutMs,
    includeSubagents: source.includeSubagents === true,
    unclassifiedQuestionPolicy: source.unclassifiedQuestionPolicy ?? 'remediate',
    unsupportedFieldPolicy: source.unsupportedFieldPolicy ?? 'ignore',
    guidanceMode: source.guidanceMode ?? 'full',
    maxUnclassifiedRemediations:
      source.maxUnclassifiedRemediations ?? DEFAULT_MAX_UNCLASSIFIED_REMEDIATIONS,
    fallbackToFirstOption: source.fallbackToFirstOption === true,
    fallbackOnManual: source.fallbackOnManual === true,
    recommendedMarkerCount: source.recommendedMarkers?.length ?? 0,
    manualMarkerCount: source.manualMarkers?.length ?? 0,
    manualPatternCount: source.manualOnPatterns?.length ?? 0,
  };
}

function cleanText(text: string, config: SmartQuestionConfig): string {
  let result = text;
  const markers = [
    ...(config.recommendedMarkers ?? []),
    ...(config.manualMarkers ?? []),
  ].filter(Boolean);
  for (const marker of markers.sort((a, b) => b.length - a.length)) {
    result = result.replace(new RegExp(marker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'giu'), '');
  }
  return result.replace(/\[SQ[_:][^\]]*\]/giu, '').replace(/[ \t]{2,}/g, ' ').trim();
}

function recommendedLabels(record: FormRecord, index: number): string[] {
  if (!record.detection?.ok) return [];
  return (record.detection.answers[index] ?? [])
    .map((label) => cleanText(stripMarker(label, record.config.recommendedMarkers), record.config))
    .filter(Boolean);
}

function toView(record: FormRecord): FormStateView {
  const config = record.config;
  const view: FormStateView = {
    sessionID: record.sessionID,
    formID: record.formID,
    generation: record.generation,
    phase: record.phase,
    timeoutMs: config.timeoutMs,
  };
  const title = record.title ? cleanText(record.title, config).slice(0, 200) : '';
  if (title) view.title = title;
  if (record.agentName) view.agentName = record.agentName.slice(0, 128);
  if (record.reasonCode) view.reasonCode = record.reasonCode.slice(0, 128);
  if (record.cancelReason) view.cancelReason = record.cancelReason;
  if (record.errorCode) view.errorCode = record.errorCode;
  if (record.questions.length > 0) {
    view.choices = record.questions.map((question, index) => {
      const choice: ChoiceView = {
        question: cleanText(question.question ?? '', config),
        labels: recommendedLabels(record, index),
      };
      const description = record.detection?.ok
        ? record.detection.recommendedOptions?.find((option) =>
            record.detection?.ok ? record.detection.answers[index]?.includes(option.label) : false
          )?.description
        : undefined;
      if (description) choice.description = cleanText(description, config);
      return choice;
    });
  }
  if (record.decisionStatus) {
    view.decision = {
      status: record.decisionStatus,
      recommended:
        record.decisionStatus === 'auto'
          ? record.questions.flatMap((_question, index) => recommendedLabels(record, index))
          : [],
    };
    if (record.reasonCode) view.decision.reason = record.reasonCode;
  }
  if (record.deadlineAt !== undefined && (record.phase === 'countdown' || record.phase === 'submitting')) {
    view.deadlineAt = record.deadlineAt;
    view.remainingMs = Math.max(0, record.deadlineAt - record.clock.now());
  }
  return view;
}

function sessionDirectory(sessionInfo: unknown): string | undefined {
  const info = sessionInfo as { location?: { directory?: unknown }; directory?: unknown } | null;
  const directory = info?.location?.directory ?? info?.directory;
  return typeof directory === 'string' && directory ? directory : undefined;
}

function manualReasonCode(
  marker: string | undefined,
  handoff: OpenCodeHandoff | null | undefined
): string {
  if (handoff?.autoSelect === 'forbidden') return 'handoff-forbidden';
  if (marker === '[SQ:unsupported]') return 'unsupported-field';
  return marker && !marker.startsWith('[') ? 'manual-pattern' : 'manual-marker';
}

const canonical = (directory?: string) =>
  directory ? canonicalMeshDirectory(directory) : undefined;

const systemClock: EngineClock = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (handle) => clearTimeout(handle),
};

export function createEngine(
  host: EngineHost,
  options: { clock?: EngineClock; graceMs?: number } = {}
): SmartQuestionsEngine {
  const registry = getRegistry();
  const clock = options.clock ?? systemClock;
  const graceMs = options.graceMs ?? DEFAULT_GRACE_MS;
  const self = {};
  const arriving = new Map<string, { sessionID: string }>();
  const touched = new Set<string>();
  let disposed = false;
  const claimRoot = canonical(host.claimDirectory);

  /** True when the directory is known to belong to another engine instance. */
  const isForeign = (directory: string | undefined) =>
    Boolean(claimRoot && directory && directory !== claimRoot);
  const sessionDirectoryOf = (sessionID: string | undefined) =>
    sessionID ? registry.directories.get(sessionID) : undefined;
  const isVisible = (sessionID: string) =>
    !claimRoot || registry.directories.get(sessionID) === claimRoot;

  const supersede = (formID: string, sessionID: string) =>
    setCapped(registry.tombstones, formID, { sessionID, kind: 'superseded' });
  const keepManual = (record: FormRecord) =>
    setCapped(registry.tombstones, record.formID, {
      sessionID: record.sessionID,
      kind: 'manual',
      held: {
        reasonCode: record.reasonCode,
        silent: record.silent,
        questions: record.questions,
      },
    });

  const log = (config: SmartQuestionConfig, message: string) => host.log?.(config, message);

  const notify = (sessionID: string) => {
    if (disposed) return;
    registry.sessions.set(sessionID, ++registry.revision);
    host.onChange?.(sessionID);
  };

  const touchSession = (sessionID: string) => {
    registry.sessions.delete(sessionID);
    registry.sessions.set(sessionID, registry.revision);
    if (registry.sessions.size <= MAX_ENTRIES) return;
    const busy = new Set<string>();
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

  const clearTimer = (record: FormRecord) => {
    if (record.timer === undefined) return;
    record.clock.clearTimeout(record.timer);
    record.timer = undefined;
  };

  const removeRecord = (record: FormRecord) => {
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

  const isCurrent = (record: FormRecord) =>
    !disposed && registry.records.get(record.formID) === record;

  const releaseLease = (sessionID: string) => {
    const lease = registry.leases.get(sessionID);
    if (!lease) return;
    registry.leases.delete(sessionID);
    try {
      lease.release();
    } catch {}
  };

  const holdLease = (
    sessionID: string,
    formID: string,
    ttlMs: number,
    reason: string,
    directory?: string
  ) => {
    releaseLease(sessionID);
    registry.leases.set(sessionID, {
      formID,
      owner: self,
      release: host.acquireLease(sessionID, { ttlMs, reason, directory }),
    });
    while (registry.leases.size > MAX_ENTRIES) {
      releaseLease(registry.leases.keys().next().value as string);
    }
  };

  const settleQuietly = (record: FormRecord, submitted = false) => {
    setCapped(registry.tombstones, record.formID, {
      sessionID: record.sessionID,
      kind: 'settled',
      submitted,
      quiet: true,
    });
    if (registry.leases.get(record.sessionID)?.formID === record.formID) {
      releaseLease(record.sessionID);
    }
    removeRecord(record);
  };

  const decide = (
    record: FormRecord,
    status: DecisionStatus | 'replied' | 'cancelled',
    reasonCode?: string
  ) => {
    recordSmartQuestionDecision({
      formID: record.formID,
      sessionID: record.sessionID,
      status,
      ...(reasonCode ? { reasonCode } : {}),
      ...(record.canonicalDirectory ? { directory: record.canonicalDirectory } : {}),
      timeoutMs: record.config.timeoutMs,
      timestamp: clock.now(),
    });
  };

  const setPhase = (record: FormRecord, phase: FormPhase, reasonCode?: string) => {
    record.phase = phase;
    record.reasonCode = reasonCode;
  };

  const fail = (record: FormRecord, errorCode: string) => {
    clearTimer(record);
    setPhase(record, 'error', errorCode);
    record.errorCode = errorCode;
    host.draft?.release(record.formID);
    record.notify(record.sessionID);
  };

  const submit = async (record: FormRecord): Promise<ReplyOutcome> => {
    const lost = (): ReplyOutcome => {
      if (registry.tombstones.get(record.formID)?.kind === 'cancelled') return 'cancelled';
      return 'not_pending';
    };
    if (!isCurrent(record) || record.phase !== 'countdown' || !record.answer) return lost();

    let pending: boolean;
    try {
      pending = await host.isPending(record.sessionID, record.formID, record.origin);
    } catch (error) {
      const tag = (error as { _tag?: unknown } | null)?._tag;
      if (tag === 'FormNotFoundError' || tag === 'SessionNotFoundError') {
        pending = false;
      } else {
        if (!isCurrent(record) || record.phase !== 'countdown') return lost();
        log(record.config, `pending check failed form=${record.formID} code=${diagnosticErrorCode(error)}`);
        fail(record, 'pending-check-failed');
        return 'failed';
      }
    }
    if (!isCurrent(record) || record.phase !== 'countdown') return lost();
    if (!pending) {
      log(record.config, `skip reply form=${record.formID} reason=no longer pending`);
      settleQuietly(record);
      return 'not_pending';
    }
    if (host.draft?.isHeld(record.formID)) {
      log(record.config, `skip reply form=${record.formID} reason=draft lockfile present`);
      clearTimer(record);
      setPhase(record, 'manual', 'draft-held');
      record.silent = true;
      record.notify(record.sessionID);
      return 'not_eligible';
    }

    // Commit point: nothing may await between this assignment and `host.reply`.
    record.phase = 'submitting';
    clearTimer(record);
    let call: Promise<void>;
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
    if (disposed) return 'replied';
    decide(record, 'replied');
    consumeActiveHandoff(record.sessionID);
    if (registry.leases.get(record.sessionID)?.formID === record.formID) {
      releaseLease(record.sessionID);
    }
    host.onReplied?.(record.sessionID, record.origin);
    host.draft?.release(record.formID);
    if (isCurrent(record)) {
      record.phase = 'replied';
      record.notify(record.sessionID);
    }
    log(record.config, `reply OK form=${record.formID}`);
    return 'replied';
  };

  const onReplyError = async (record: FormRecord, error: unknown): Promise<ReplyOutcome> => {
    const tag = (error as { _tag?: unknown } | null)?._tag;
    if (
      tag === 'FormAlreadySettledError' ||
      tag === 'FormNotFoundError' ||
      tag === 'SessionNotFoundError'
    ) {
      if (isCurrent(record)) settleQuietly(record, true);
      return 'not_pending';
    }
    const code = diagnosticErrorCode(error);
    log(record.config, `reply ERROR form=${record.formID} code=${code}`);
    console.error(`[smart-question] Auto-selection failed for form ${record.formID} (${code})`);
    if (!isCurrent(record)) return 'failed';
    if (tag === 'FormInvalidAnswerError') {
      fail(record, 'invalid-answer');
      return 'failed';
    }
    let pending = true;
    try {
      pending = await host.isPending(record.sessionID, record.formID, record.origin);
    } catch {}
    if (!isCurrent(record)) return 'failed';
    if (!pending) {
      settleQuietly(record, true);
      return 'not_pending';
    }
    fail(record, 'reply-failed');
    return 'failed';
  };

  const arm = (record: FormRecord) => {
    const timeoutMs = record.config.timeoutMs;
    record.generation = ++registry.generation;
    setPhase(record, 'countdown');
    record.deadlineAt = clock.now() + timeoutMs;
    record.timer = clock.setTimeout(
      () => {
        record.timer = undefined;
        void submit(record);
      },
      timeoutMs === 0 ? 0 : Math.min(timeoutMs + graceMs, MAX_TIMER_MS)
    );
    record.notify(record.sessionID);
    log(record.config, `schedule form=${record.formID} session=${record.sessionID} timeoutMs=${timeoutMs}`);
  };

  const holdManual = (record: FormRecord, reasonCode: string, reason: string) => {
    record.decisionStatus = 'manual';
    record.detection = { ok: false, reason };
    setPhase(record, 'manual', reasonCode);
    decide(record, 'manual', record.reasonCode);
    host.draft?.hold(record.formID, record.config, record.directory);
    record.notify(record.sessionID);
    log(record.config, `manual form=${record.formID} reason=${reasonCode}`);
  };

  const classify = async (record: FormRecord, form: V2FormInfo): Promise<void> => {
    const config = record.config;
    const stillEvaluating = () => isCurrent(record) && record.phase === 'evaluating';
    const classifyOptions = {
      requireExactlyOneRecommendation: config.requireExactlyOneRecommendation,
      allowFallback:
        config.unclassifiedQuestionPolicy === 'fallback-first' ||
        config.fallbackToFirstOption === true,
      allowFallbackOnManual: config.fallbackOnManual === true,
      manualOnPatterns: config.manualOnPatterns,
      unsupportedFieldPolicy: config.unsupportedFieldPolicy,
    };
    const run = (handoff: OpenCodeHandoff | null | undefined, fallback = false) =>
      classifyV2Form(
        form,
        config.recommendedMarkers,
        config.manualMarkers,
        handoff,
        fallback ? { ...classifyOptions, allowFallback: true } : classifyOptions
      );

    if (!Array.isArray(form.fields)) {
      record.silent = true;
      record.decisionStatus = 'unsupported';
      setPhase(record, 'unclassified', 'unsupported-field');
      record.notify(record.sessionID);
      return;
    }

    let handoff = getActiveHandoff(record.sessionID);
    const preliminary = handoff ? null : run(null);
    // Forms that are already strictly manual or ignored need no message sync.
    const skipMessages =
      preliminary !== null &&
      (preliminary.status === 'manual' ||
        (preliminary.status === 'unclassified' &&
          Boolean(preliminary.unsupported) &&
          config.unsupportedFieldPolicy !== 'remediate'));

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
          // Age must not lift a restriction; a consumed handoff stays consumed.
          if (
            extracted &&
            (setActiveHandoff(record.sessionID, extracted) ||
              (extracted.autoSelect === 'forbidden' && isHandoffExpired(extracted.handoffId)))
          ) {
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
      holdManual(record, 'handoff-unverified', 'message history unavailable');
      return;
    }

    let classification: V2FormClassification = preliminary && !handoff ? preliminary : run(handoff);
    record.questions = classification.questions;

    if (classification.status === 'manual') {
      registry.chains.delete(record.sessionID);
      holdManual(
        record,
        manualReasonCode(classification.matchedMarker, handoff),
        classification.reason
      );
      return;
    }

    if (classification.status === 'unclassified') {
      record.detection = { ok: false, reason: classification.reason };
      if (classification.unsupported && config.unsupportedFieldPolicy !== 'remediate') {
        record.decisionStatus = 'unsupported';
        record.silent = true;
        setPhase(record, 'unclassified', 'unsupported-field');
        decide(record, 'unsupported', record.reasonCode);
        record.notify(record.sessionID);
        log(config, `unsupported form=${record.formID}`);
        return;
      }
      record.decisionStatus = 'unclassified';
      decide(record, 'unclassified', 'unclassified');
      if (config.unclassifiedQuestionPolicy === 'ignore' || registry.remediated.has(record.formID)) {
        record.silent = true;
        setPhase(record, 'unclassified', 'ignored');
        record.notify(record.sessionID);
        return;
      }

      const fingerprint = computeQuestionFingerprint(classification.questions);
      const limit =
        typeof config.maxUnclassifiedRemediations === 'number'
          ? config.maxUnclassifiedRemediations
          : DEFAULT_MAX_UNCLASSIFIED_REMEDIATIONS;
      const chain = registry.chains.get(record.sessionID);
      const count = chain?.fingerprint === fingerprint ? chain.failures : 0;

      if (count >= limit) {
        log(config, `unclassified remediation budget exhausted session=${record.sessionID} count=${count}/${limit}`);
        const fallback =
          config.unclassifiedQuestionPolicy === 'remediate-then-fallback'
            ? run(handoff, true)
            : null;
        if (fallback?.status !== 'auto') {
          setPhase(record, 'error', 'budget-exhausted');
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

    if (classification.status !== 'auto' || !stillEvaluating()) return;
    if (host.draft && !host.draft.canCoordinate(record.formID, config, record.directory)) {
      log(config, `skip auto-selection form=${record.formID} reason=draft coordination unavailable`);
      record.silent = true;
      setPhase(record, 'manual', 'coordination-unavailable');
      record.notify(record.sessionID);
      return;
    }
    registry.chains.delete(record.sessionID);
    record.questions = classification.questions;
    record.answer = classification.answer;
    record.detection = classification.detection;
    record.decisionStatus = 'auto';
    decide(record, 'auto');
    arm(record);
  };

  const remediate = async (record: FormRecord, fingerprint: string, count: number) => {
    const { formID, sessionID, config } = record;
    setCapped(registry.remediated, formID, sessionID);
    markFormRemediated(formID, sessionID);
    setCapped(registry.chains, sessionID, { fingerprint, failures: count + 1 });
    host.draft?.hold(formID, config, record.directory);
    setPhase(record, 'unclassified', 'remediation-requested');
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
    const settled = registry.tombstones.get(formID)?.kind === 'settled';
    if (settled && registry.leases.get(sessionID)?.formID === formID) {
      releaseLease(sessionID);
    }
    if (count === 0) registry.chains.delete(sessionID);
    else setCapped(registry.chains, sessionID, { fingerprint, failures: count });
    if (isCurrent(record)) {
      record.retryable = true;
      setPhase(record, 'error', 'remediation-failed');
      record.errorCode = 'remediation-failed';
      record.notify(sessionID);
    }
    log(config, `remediation not sent form=${formID}; retry remains allowed`);
  };

  const claim = async (form: V2FormInfo, origin: FormOrigin, seq: number, entry: object) => {
    const { id: formID, sessionID } = form;
    const stillArriving = () => !disposed && arriving.get(formID) === entry;
    let sessionInfo: unknown;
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
    if (includeSubagents && scope === 'child') {
      scope = await resolveSessionLineage(sessionInfo, (id) => host.getSession(id));
      if (!stillArriving()) return;
    }

    const early = registry.early.get(formID);
    registry.early.delete(formID);
    if (
      early &&
      !registry.tombstones.has(formID) &&
      clock.now() - early.at <= EARLY_CANCEL_TTL_MS &&
      (!early.sessionID || early.sessionID === sessionID)
    ) {
      setCapped(registry.tombstones, formID, {
        sessionID,
        kind: 'cancelled',
        cancelReason: early.cancelReason,
      });
    }
    const tombstone = registry.tombstones.get(formID);
    if (tombstone?.kind === 'settled' || tombstone?.kind === 'superseded') return;
    const existing = registry.records.get(formID);
    if (existing && !existing.retryable) return;
    for (const other of registry.records.values()) {
      if (other.sessionID === sessionID && other.seq > seq) {
        // Reconciled forms carry fractional sequences and do not prove which form is newer.
        if (other.formID !== formID && Number.isInteger(seq)) supersede(formID, sessionID);
        return;
      }
    }

    if (!isEligibleSessionScope(scope, includeSubagents)) return;

    // A newer form supersedes any earlier countdown, even if it is not eligible itself.
    for (const other of Array.from(registry.records.values())) {
      if (other.sessionID !== sessionID || other.phase === 'submitting') continue;
      if (other.formID !== formID) supersede(other.formID, sessionID);
      removeRecord(other);
    }
    if (!config?.enabled) return;

    const agent = (sessionInfo as { agent?: unknown }).agent;
    const agentFound = typeof agent === 'string' && agent.trim().length > 0;
    const record: FormRecord = {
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
      phase: 'evaluating',
      silent: false,
      retryable: false,
      questions: [],
      config,
      title: typeof form.title === 'string' ? form.title : undefined,
      agentName: agentFound ? (agent as string).trim() : sessionID.slice(0, 8),
      agentFound,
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
      Math.max((config.timeoutMs ?? 0) + 15_000, 120_000),
      `form:${formID}`,
      directory
    );

    if (tombstone?.kind === 'cancelled') {
      record.cancelReason = tombstone.cancelReason;
      setPhase(record, 'cancelled', `cancelled-${tombstone.cancelReason}`);
      host.draft?.hold(formID, config, directory);
      notify(sessionID);
      return;
    }
    if (tombstone?.kind === 'manual') {
      Object.assign(record, tombstone.held);
      record.phase = 'manual';
      record.decisionStatus = 'manual';
      record.detection = { ok: false, reason: record.reasonCode ?? 'manual' };
      host.draft?.hold(formID, config, directory);
      notify(sessionID);
      return;
    }
    notify(sessionID);
    // Still arriving until claimed; from here the record itself tracks cancellation.
    arriving.delete(formID);
    await classify(record, form);
  };

  const admit = async (form: V2FormInfo, origin: FormOrigin, seq: number): Promise<void> => {
    if (disposed || !form?.id || !form.sessionID || form.sessionID === 'global') return;
    if (isAutomationSessionID(form.sessionID)) return;
    const kind = registry.tombstones.get(form.id)?.kind;
    if (arriving.has(form.id) || kind === 'settled' || kind === 'superseded') return;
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

  const formCreated = (form: V2FormInfo, origin: FormOrigin = {}): Promise<void> =>
    admit(form, origin, ++registry.seq);

  const dropArriving = (sessionID: string) => {
    for (const [formID, entry] of arriving) {
      if (entry.sessionID === sessionID) arriving.delete(formID);
    }
  };

  const formSettled: SmartQuestionsEngine['formSettled'] = ({ formID, sessionID, kind, directory }) => {
    if (disposed) return;
    let target = sessionID && sessionID !== 'global' ? sessionID : undefined;
    if (!target && formID) {
      target =
        registry.records.get(formID)?.sessionID ??
        registry.remediated.get(formID) ??
        arriving.get(formID)?.sessionID ??
        [...registry.leases].find(([, lease]) => lease.formID === formID)?.[0];
    }
    if (isForeign(sessionDirectoryOf(target) ?? canonical(directory))) return;
    const previous = formID ? registry.tombstones.get(formID) : undefined;
    // Already handled: repeating it would drop the remediation lease and reset the budget.
    if (previous?.kind === 'settled' && !previous.quiet) return;
    const records = [...registry.records.values()].filter((record) => record.sessionID === target);
    const currentFormID =
      target === undefined
        ? undefined
        : (registry.leases.get(target)?.formID ?? records.at(-1)?.formID);
    const superseded =
      previous?.kind === 'superseded' ||
      Boolean(formID && currentFormID && currentFormID !== formID);
    const wasRemediated = Boolean(formID && registry.remediated.has(formID));

    if (formID) {
      registry.early.delete(formID);
      setCapped(registry.tombstones, formID, {
        sessionID: target,
        kind: 'settled',
        submitted: previous?.submitted || registry.records.get(formID)?.phase === 'submitting',
      });
      arriving.delete(formID);
      registry.remediated.delete(formID);
      if (superseded || kind !== 'cancelled') unmarkFormRemediated(formID);
      const record = registry.records.get(formID);
      if (record) removeRecord(record);
      else host.draft?.release(formID);
    } else {
      for (const record of records) removeRecord(record);
    }
    if (superseded || !target) return;

    if (formID && kind === 'cancelled' && wasRemediated) {
      // The remediation turn is about to ask again; keep the user-interaction lease briefly.
      holdLease(target, formID, REMEDIATION_LEASE_TTL_MS, `remediation:${formID}`, directory);
      return;
    }
    releaseLease(target);
    consumeActiveHandoff(target);
    registry.chains.delete(target);
  };

  const userMessage = (sessionID: string, directory?: string) => {
    if (disposed) return;
    if (isForeign(sessionDirectoryOf(sessionID) ?? canonical(directory))) return;
    releaseLease(sessionID);
    invalidateActiveHandoff(sessionID);
    registry.chains.delete(sessionID);
    // Tombstone what the user typed past, so a redelivery or reconcile cannot count it down.
    const interrupted = (formID: string) =>
      setCapped(registry.tombstones, formID, { sessionID, kind: 'cancelled', cancelReason: 'command' });
    for (const [formID, entry] of arriving) {
      if (entry.sessionID === sessionID) interrupted(formID);
    }
    dropArriving(sessionID);
    for (const record of Array.from(registry.records.values())) {
      if (record.sessionID !== sessionID || record.phase === 'submitting') continue;
      if (isActive(record)) interrupted(record.formID);
      else if (record.phase === 'manual') keepManual(record);
      removeRecord(record);
    }
  };

  const sessionDeleted = (sessionID: string) => {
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

  const cancel = (formID: string, reason: CancelReason, sessionID?: string): CancelOutcome => {
    const record = registry.records.get(formID);
    const tombstone = registry.tombstones.get(formID);
    const early = registry.early.get(formID);
    const known =
      record?.sessionID ??
      tombstone?.sessionID ??
      arriving.get(formID)?.sessionID ??
      early?.sessionID;
    if (sessionID && known && known !== sessionID) return 'not_found';
    if (isForeign(record?.canonicalDirectory ?? sessionDirectoryOf(known ?? sessionID))) {
      return 'not_found';
    }
    if (tombstone?.kind === 'settled') return tombstone.submitted ? 'too_late' : 'not_found';
    if (tombstone?.kind === 'superseded') return 'not_found';
    if (record?.phase === 'submitting' || record?.phase === 'replied') return 'too_late';

    if (!record && !tombstone && !arriving.has(formID)) {
      registry.early.delete(formID);
      registry.early.set(formID, {
        sessionID: known ?? sessionID,
        cancelReason: early?.cancelReason ?? reason,
        at: clock.now(),
      });
      if (registry.early.size > MAX_EARLY_CANCELS) {
        registry.early.delete(registry.early.keys().next().value!);
      }
      return early ? 'already_cancelled' : 'not_found';
    }

    setCapped(registry.tombstones, formID, {
      sessionID: known ?? sessionID,
      kind: 'cancelled',
      cancelReason: tombstone?.cancelReason ?? reason,
    });
    if (!record) return tombstone?.kind === 'cancelled' ? 'already_cancelled' : 'cancelled';
    if (!isActive(record)) return 'already_cancelled';

    clearTimer(record);
    record.cancelReason = reason;
    setPhase(record, 'cancelled', `cancelled-${reason}`);
    decide(record, 'cancelled', record.reasonCode);
    host.draft?.hold(formID, record.config, record.directory);
    record.notify(record.sessionID);
    log(record.config, `manual interaction form=${formID} session=${record.sessionID} reason=${reason}`);
    return 'cancelled';
  };

  const replyNow = async (
    sessionID: string,
    formID: string,
    generation: number
  ): Promise<ReplyOutcome> => {
    const record = registry.records.get(formID);
    if (isForeign(record?.canonicalDirectory ?? sessionDirectoryOf(sessionID))) {
      return 'not_pending';
    }
    if (!record) {
      return registry.tombstones.get(formID)?.kind === 'cancelled' ? 'cancelled' : 'not_pending';
    }
    if (record.sessionID !== sessionID) return 'not_pending';
    if (record.generation !== generation) return 'stale_generation';
    if (record.phase === 'cancelled') return 'cancelled';
    if (record.phase === 'submitting' || record.phase === 'replied') return 'not_pending';
    if (record.phase !== 'countdown') return 'not_eligible';
    return submit(record);
  };

  const latestRecord = (sessionID: string): FormRecord | undefined => {
    let latest: FormRecord | undefined;
    for (const record of registry.records.values()) {
      if (record.sessionID === sessionID && (!latest || record.seq > latest.seq)) latest = record;
    }
    return latest;
  };

  const snapshot = (sessionID: string): SessionSnapshot => {
    const latest = latestRecord(sessionID);
    const record = isForeign(latest?.canonicalDirectory) ? undefined : latest;
    return {
      engineID: registry.engineID,
      sessionID,
      revision: registry.sessions.get(sessionID) ?? registry.revision,
      state: record ? toView(record) : null,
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
      // Snapshot first: handling a form re-inserts its session into the map.
      const sessionIDs = new Set(registry.sessions.keys());
      // No await without `listSessions`, so known sessions are listed in the caller's tick.
      if (host.listSessions) {
        try {
          for (const sessionID of await host.listSessions()) {
            if (sessionIDs.size >= MAX_ENTRIES) break;
            sessionIDs.add(sessionID);
          }
        } catch {
          // Sessions already known are still reconciled.
        }
      }
      for (const sessionID of sessionIDs) {
        if (disposed) return;
        if (isForeign(sessionDirectoryOf(sessionID))) continue;
        // Forms claimed after this point are newer than the list.
        const listSeq = ++registry.seq;
        let forms: readonly V2FormInfo[];
        try {
          forms = await host.listPending(sessionID);
        } catch {
          continue;
        }
        if (disposed) return;
        for (const record of Array.from(registry.records.values())) {
          if (
            record.sessionID === sessionID &&
            record.owner === self &&
            record.phase !== 'submitting' &&
            record.seq <= listSeq &&
            !forms.some((form) => form.id === record.formID)
          ) {
            settleQuietly(record);
          }
        }
        // Only the newest pending form counts; it supersedes the rest.
        for (const form of forms.slice(0, -1)) {
          const kind = registry.tombstones.get(form.id)?.kind;
          if (!registry.records.has(form.id) && kind !== 'settled') supersede(form.id, sessionID);
        }
        const newest = forms.at(-1);
        if (newest) await admit(newest, {}, listSeq + 0.5);
      }
    },

    activeForms() {
      const forms = [...arriving].map(([formID, entry]) => ({ formID, sessionID: entry.sessionID }));
      for (const record of registry.records.values()) {
        if (
          record.owner === self &&
          (record.phase === 'evaluating' || record.phase === 'countdown') &&
          !arriving.has(record.formID)
        ) {
          forms.push({ formID: record.formID, sessionID: record.sessionID });
        }
      }
      return forms;
    },

    inspect: (sessionID) => latestRecord(sessionID) ?? null,
    snapshot,
    snapshots(sessionID) {
      if (sessionID !== undefined) {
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
      // Records go with their timers; cancelled tombstones stay for the next instance.
      for (const record of Array.from(registry.records.values())) {
        if (record.owner !== self) continue;
        clearTimer(record);
        if (record.phase === 'manual') keepManual(record);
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
        const spent = tombstone.kind === 'settled' || tombstone.kind === 'superseded';
        if (spent && touched.has(tombstone.sessionID ?? '')) {
          registry.tombstones.delete(formID);
        }
      }
    },
  };
}
