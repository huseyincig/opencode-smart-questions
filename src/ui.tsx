/** @jsxImportSource @opentui/solid */

import { Show, createMemo, createSignal } from 'solid-js';
import { Plugin as OpenCodeV2Tui } from '@opencode/plugin/tui';

import {
  DEFAULT_CONFIG,
  hasSmartQuestionConfigOptions,
  loadConfig as loadSharedConfig,
  resolveSmartQuestionConfig,
} from './config.js';
import { detectRecommendations as detectSharedRecommendations } from './detector.js';
import { isEligibleSessionInfo } from './session-scope.js';
import {
  setActiveHandoff,
  clearActiveHandoff,
  invalidateActiveHandoff,
  isInternalNonHumanMessage,
  extractTrustedGuardianHandoff,
} from './handoff.js';
import { forgetMeshSession } from './bridge.js';
import type { V2FormInfo } from './form-adapter.js';
import {
  SMART_QUESTIONS_RPC_DEFINITION,
  type CancelReason,
  type FormStateView,
  type GetStateOutput,
  type SessionSnapshot,
} from './rpc.js';
import { createTuiEngine } from './tui-host.js';
import type {
  ActiveQuestionState,
  QuestionOverlayStatus,
  SmartQuestionConfig,
  SmartQuestionUIText,
} from './types.js';

export function loadConfig(...args: any[]) {
  return loadSharedConfig(...args);
}

export function detectRecommendations(...args: any[]) {
  return detectSharedRecommendations(args[0], args[1], args[2]);
}

export interface OverlayState extends ActiveQuestionState {
  status?: QuestionOverlayStatus | undefined;
  statusMessage?: string | undefined;
  countdown?: number | undefined;
  /** Local epoch milliseconds; drives the display tick while counting. */
  deadlineAt?: number | undefined;
  formID?: string | undefined;
  lockPath?: string | undefined;
  markers?: string[] | undefined;
  uiText?: SmartQuestionUIText | undefined;
}

function resolveV2TuiConfig(
  context: OpenCodeV2Tui.Context,
  directory: string | undefined = context.location?.directory
): SmartQuestionConfig | null {
  return resolveSmartQuestionConfig(
    directory,
    context.options as Record<string, unknown> | undefined
  );
}

/**
 * Resolve a best-effort agent/session label for the v2 TUI.
 */
export function resolveAgentName(
  sessionInfo: unknown,
  sessionID?: string
): { name: string; found: boolean } {
  if (sessionInfo && typeof sessionInfo === 'object') {
    const record = sessionInfo as Record<string, unknown>;
    const agent = record.agent;
    if (typeof agent === 'string' && agent.trim().length > 0) {
      return { name: agent.trim(), found: true };
    }
  }

  const shortId =
    sessionID && typeof sessionID === 'string'
      ? sessionID.slice(0, 8)
      : 'unknown';
  return { name: shortId, found: false };
}

import {
  formatCountdown as vmFormatCountdown,
  stripMarker as vmStripMarker,
} from './view-model.js';

export function stripMarker(label: unknown, marker: unknown): string {
  return vmStripMarker(label, marker);
}

export function formatCountdown(totalSeconds: unknown): string {
  return vmFormatCountdown(totalSeconds);
}


export function SmartQuestionOverlay(props: {
  state: () => OverlayState | null;
  countdown?: () => number;
  marker?: string | string[];
  markers?: string | string[] | (() => string | string[]);
  uiText?: SmartQuestionUIText | (() => SmartQuestionUIText);
}) {
  const active = () => props.state();
  const markers = () => {
    const fromState = active()?.markers;
    if (fromState !== undefined) return fromState;
    const fromProp =
      typeof props.markers === 'function' ? props.markers() : props.markers;
    return fromProp ?? props.marker ?? DEFAULT_CONFIG.recommendedMarkers ?? [];
  };
  const labels = () => {
    const fromState = active()?.uiText;
    if (fromState !== undefined) return fromState;
    const fromProp =
      typeof props.uiText === 'function' ? props.uiText() : props.uiText;
    return fromProp ?? DEFAULT_CONFIG.uiText;
  };

  const status = createMemo(() => active()?.status ?? 'auto');

  const title = createMemo(() => {
    switch (status()) {
      case 'manual':
        return ' Smart Question — Manual Decision ';
      case 'unclassified':
        return ' Smart Question — Intercepted ';
      case 'error':
        return ' Smart Question — Warning ';
      case 'auto':
      default:
        return ' Smart Question ';
    }
  });

  const borderColor = createMemo(() => {
    switch (status()) {
      case 'manual':
        return 'yellow';
      case 'unclassified':
        return 'cyan';
      case 'error':
        return 'red';
      case 'auto':
      default:
        return 'cyan';
    }
  });

  const recommendedChecklist = createMemo(() => {
    const state = active();
    if (!state?.detection?.ok) return '';
    return (state.detection.recommendedOptions ?? [])
      .filter((option) => option && typeof option.label === 'string')
      .map((option) => stripMarker(option.label, markers()))
      .filter(Boolean)
      .map((label) => `✓ ${label}`)
      .join('   ');
  });

  const rationale = createMemo(() => {
    const state = active();
    if (!state?.detection?.ok) return '';
    const description = state.detection.recommendedOptions?.[0]?.description;
    return typeof description === 'string' ? description : '';
  });

  const countdownText = createMemo(() => {
    const state = active();
    const seconds =
      typeof props.countdown === 'function'
        ? props.countdown()
        : state?.countdown ?? 0;
    return formatCountdown(seconds);
  });

  const badge = createMemo(() => {
    const state = active();
    if (!state) return '';
    return state.agentFound
      ? `${labels().agent} ${state.agentName}`
      : `${labels().session} ${state.agentName}`;
  });

  return (
    <Show when={active()}>
      <box
        width="100%"
        border={true}
        borderStyle="rounded"
        borderColor={borderColor()}
        title={title()}
        paddingLeft={1}
        paddingRight={1}
        flexDirection="column"
      >
        <box width="100%" flexDirection="row" justifyContent="flex-end">
          <text fg="gray">{badge()}</text>
        </box>
        <Show
          when={status() === 'auto'}
          fallback={
            <Show
              when={status() === 'manual'}
              fallback={
                <Show
                  when={status() === 'unclassified'}
                  fallback={
                    <box width="100%" flexDirection="column">
                      <box width="100%" flexDirection="row" justifyContent="space-between">
                        <text fg="red">
                          <b>{active()?.errorMessage ?? labels().remediationFailed ?? 'Remediation stopped. Please answer manually.'}</b>
                        </text>
                        <text fg="red">
                          <b>{labels().disabled}</b>
                        </text>
                      </box>
                    </box>
                  }
                >
                  <box width="100%" flexDirection="column">
                    <box width="100%" flexDirection="row" justifyContent="space-between">
                      <text fg="cyan">
                        <b>{labels().unclassifiedTitle ?? 'Unclassified Question Intercepted'}</b>
                      </text>
                      <text fg="magenta">
                        <b>WAITING FOR AGENT</b>
                      </text>
                    </box>
                    <box width="100%" flexDirection="row">
                      <text fg="gray">{active()?.statusMessage ?? labels().unclassifiedSubtitle ?? 'Agent was asked to classify the question.'}</text>
                    </box>
                  </box>
                </Show>
              }
            >
              <box width="100%" flexDirection="column">
                <box width="100%" flexDirection="row" justifyContent="space-between">
                  <text fg="yellow">
                    <b>{labels().manualTitle ?? 'Manual Decision Required'}</b>
                  </text>
                  <text fg="red">
                    <b>{labels().disabled}</b>
                  </text>
                </box>
                <box width="100%" flexDirection="row">
                  <text fg="gray">{active()?.statusMessage ?? labels().manualSubtitle ?? 'Auto-selection disabled — human approval required.'}</text>
                </box>
              </box>
            </Show>
          }
        >
          <box width="100%" flexDirection="row" justifyContent="space-between">
            <text fg="green">
              <b>{recommendedChecklist()}</b>
            </text>
            <Show
              when={!active()?.focusDisabled}
              fallback={
                <text fg="red">
                  <b>{labels().disabled}</b>
                </text>
              }
            >
              <text fg="yellow">
                <b>{countdownText()}</b>
              </text>
            </Show>
          </box>
          <Show when={active()?.errorMessage}>
            <text fg="red">{active()?.errorMessage}</text>
          </Show>
          <Show when={rationale()}>
            <box flexDirection="row">
              <text fg="gray">{labels().recommendation} </text>
              <text>{rationale()}</text>
            </box>
          </Show>
        </Show>
      </box>
    </Show>
  );
}

const MAX_TRACKED = 512;
const RPC_TIMEOUT_MS = 1500;
const CANCEL_ATTEMPTS = 3;
const TOO_LATE_MESSAGE = 'Too late — the answer was already submitted.';
const UNCONFIRMED_MESSAGE = 'Cancel not confirmed — answer manually.';
const REPROBE_MIN_MS = 250;
const REPROBE_MAX_MS = 8000;
const HIDDEN_REASONS = new Set([
  'unsupported-field',
  'ignored',
  'coordination-unavailable',
  'draft-held',
]);

function setBounded<K, V>(map: Map<K, V>, key: K, value: V): void {
  map.delete(key);
  map.set(key, value);
  while (map.size > MAX_TRACKED) {
    map.delete(map.keys().next().value as K);
  }
}

interface EventLocation {
  directory?: string;
  workspaceID?: string;
}

interface TrackedForm {
  sessionID: string;
  location?: EventLocation | undefined;
  cancelled?: CancelReason | undefined;
  /** Kept while the owner is unknown, in case the TUI has to adopt the form. */
  form?: V2FormInfo | undefined;
}

/**
 * OpenCode v2 TUI adapter.
 */
export const setup: OpenCodeV2Tui.Definition['setup'] = async (context) => {
  // Some OpenCode transition builds can discover/call the v2 TUI entry without
  // providing the complete v2 TUI capability surface. Treat that as a no-op.
  const formApi = context?.data?.session?.form;
  if (
    !context ||
    typeof context !== 'object' ||
    typeof context.data?.on !== 'function' ||
    typeof formApi?.sync !== 'function' ||
    typeof formApi?.list !== 'function' ||
    typeof formApi?.reply !== 'function' ||
    typeof formApi?.invalidate !== 'function' ||
    typeof context.renderer?.keyInput?.on !== 'function' ||
    typeof context.renderer?.keyInput?.off !== 'function' ||
    typeof context.ui?.router?.current !== 'function' ||
    typeof context.ui?.slot !== 'function'
  ) {
    return;
  }

  const pluginOptions = context.options as Record<string, unknown> | undefined;
  if (
    typeof pluginOptions?.resolveConfig !== 'function' &&
    hasSmartQuestionConfigOptions(pluginOptions)
  ) {
    const explicitConfig = resolveV2TuiConfig(context);
    if (!explicitConfig?.enabled) return;
  }

  let disposed = false;
  const lifecycleController = new AbortController();

  const [activeBySession, setActiveBySession] = createSignal<
    Record<string, OverlayState>
  >({});

  // Nothing is scheduled until the server says who owns the countdown.
  let owner: 'unknown' | 'server' | 'tui' = 'unknown';
  let legacy: ReturnType<typeof createTuiEngine> | undefined;
  const probing = new Map<string, Promise<void>>();
  let reprobeTimer: ReturnType<typeof setTimeout> | undefined;
  let reprobeDelay = REPROBE_MIN_MS;
  /** `updated` events that arrived before the owner was known. */
  const heldUpdates = new Map<
    string,
    { snapshot: SessionSnapshot; location?: EventLocation | undefined }
  >();
  const awaitingOwner = new Map<string, TrackedForm>();
  const openForms = new Map<string, TrackedForm>();
  const serverViews = new Map<
    string,
    { revision: number; state: FormStateView | null; location?: EventLocation | undefined }
  >();
  const locallyCancelled = new Map<string, true>();
  const notices = new Map<string, string>();
  let serverEngineID: string | undefined;
  let stopServerEvents: (() => void) | undefined;
  let displayTick: ReturnType<typeof setInterval> | undefined;

  const updateSessionState = (
    sessionID: string,
    updater: (current: OverlayState | undefined) => OverlayState | undefined
  ) => {
    setActiveBySession((current) => {
      const prev = current[sessionID];
      const updated = updater(prev);
      if (updated === prev) return current;
      const next = { ...current };
      if (updated) next[sessionID] = updated;
      else delete next[sessionID];
      return next;
    });
    syncDisplayTick();
  };

  const isCounting = (state: OverlayState) =>
    state.deadlineAt !== undefined && !state.focusDisabled;

  function syncDisplayTick(): void {
    const counting = !disposed && Object.values(activeBySession()).some(isCounting);
    if (counting && !displayTick) {
      displayTick = setInterval(() => {
        for (const [sessionID, state] of Object.entries(activeBySession())) {
          if (!isCounting(state)) continue;
          const countdown = Math.ceil(Math.max(0, state.deadlineAt! - Date.now()) / 1000);
          updateSessionState(sessionID, (current) => {
            if (!current || current.countdown === countdown) return current;
            return { ...current, countdown };
          });
        }
      }, 250);
    } else if (!counting && displayTick) {
      clearInterval(displayTick);
      displayTick = undefined;
    }
  }

  const rpcClient = (): any => {
    const client = context.client as { rpc?: (contract: unknown) => unknown } | undefined;
    if (typeof client?.rpc !== 'function') return undefined;
    try {
      return client.rpc(SMART_QUESTIONS_RPC_DEFINITION);
    } catch {
      return undefined;
    }
  };

  const callOptions = (location?: EventLocation) => ({
    location: location ?? context.location,
    signal: lifecycleController.signal,
  });

  const withTimeout = async <T,>(call: () => Promise<T>): Promise<T> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        Promise.resolve().then(call),
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => reject(new Error('rpc timeout')), RPC_TIMEOUT_MS);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  };

  const toServerOverlay = (
    state: FormStateView | null,
    location?: EventLocation
  ): OverlayState | undefined => {
    if (!state || (state.reasonCode && HIDDEN_REASONS.has(state.reasonCode))) return undefined;
    const config =
      resolveV2TuiConfig(context, location?.directory ?? context.location?.directory) ??
      DEFAULT_CONFIG;
    const recommendedOptions = (state.choices ?? []).flatMap((choice) =>
      choice.labels.map((label) => ({ label, description: choice.description ?? '' }))
    );
    const isAuto = state.decision?.status === 'auto';
    const notice = notices.get(state.formID);
    const base: OverlayState = {
      requestID: state.formID,
      formID: state.formID,
      sessionID: state.sessionID,
      questions: [],
      detection: isAuto
        ? { ok: true, answers: (state.choices ?? []).map((c) => c.labels), recommendedOptions }
        : { ok: false, reason: state.reasonCode ?? '' },
      agentName: state.agentName ?? state.sessionID.slice(0, 8),
      agentFound: Boolean(state.agentName) && state.agentName !== state.sessionID.slice(0, 8),
      focusDisabled: true,
      status: 'auto',
      markers: config.recommendedMarkers,
      uiText: config.uiText,
      ...(notice ? { errorMessage: notice } : {}),
    };
    const countdown = Math.ceil((state.remainingMs ?? 0) / 1000);
    switch (state.phase) {
      case 'countdown':
        return {
          ...base,
          focusDisabled: locallyCancelled.has(state.formID) || Boolean(notice),
          // Relative time, because the server clock may differ from ours.
          deadlineAt: Date.now() + (state.remainingMs ?? 0),
          countdown,
        };
      case 'submitting':
        return { ...base, focusDisabled: Boolean(notice), countdown: 0 };
      case 'cancelled':
        return isAuto ? { ...base, countdown } : undefined;
      case 'manual':
        return { ...base, status: 'manual', statusMessage: config.uiText.manualSubtitle };
      case 'unclassified':
        return { ...base, status: 'unclassified', statusMessage: config.uiText.unclassifiedSubtitle };
      case 'error':
        if (state.reasonCode === 'budget-exhausted') {
          return { ...base, status: 'error', errorMessage: config.uiText.budgetExhausted };
        }
        if (state.reasonCode === 'remediation-failed') {
          return { ...base, status: 'error', errorMessage: config.uiText.remediationFailed };
        }
        return { ...base, errorMessage: config.uiText.autoReplyFailed };
      default:
        return undefined;
    }
  };

  const applySnapshot = (snapshot: SessionSnapshot, location?: EventLocation) => {
    if (disposed || owner !== 'server' || !snapshot?.sessionID) return;
    if (snapshot.engineID !== serverEngineID) {
      for (const sessionID of serverViews.keys()) updateSessionState(sessionID, () => undefined);
      serverViews.clear();
      serverEngineID = snapshot.engineID;
    }
    const previous = serverViews.get(snapshot.sessionID);
    if (previous && snapshot.revision < previous.revision) return;
    const where = location ?? previous?.location;
    setBounded(serverViews, snapshot.sessionID, {
      revision: snapshot.revision,
      state: snapshot.state,
      location: where,
    });
    const state = snapshot.state;
    if (state && state.phase !== 'evaluating' && state.phase !== 'countdown') {
      openForms.delete(state.formID);
    }
    updateSessionState(snapshot.sessionID, () => toServerOverlay(state, where));
  };

  const leaveServerMode = () => {
    stopServerEvents?.();
    stopServerEvents = undefined;
    for (const sessionID of serverViews.keys()) updateSessionState(sessionID, () => undefined);
    serverViews.clear();
    openForms.clear();
    heldUpdates.clear();
  };

  const onServerUpdate = (event: any) => {
    const snapshot = event?.data as SessionSnapshot | undefined;
    if (owner !== 'unknown') {
      if (snapshot) applySnapshot(snapshot, event?.location);
      return;
    }
    if (!snapshot?.sessionID) return;
    const held = heldUpdates.get(snapshot.sessionID)?.snapshot;
    if (held?.engineID === snapshot.engineID && snapshot.revision < held.revision) return;
    setBounded(heldUpdates, snapshot.sessionID, { snapshot, location: event?.location });
  };

  const directoryOf = (location?: EventLocation) =>
    location?.directory ?? context.location?.directory;

  const probeOwner = async (location?: EventLocation): Promise<void> => {
    const client = rpcClient();
    if (typeof client?.getState !== 'function') return;
    // Subscribe first: a change made while `getState` is in flight must not be lost.
    // The old subscription is closed only once the new one exists.
    const previous = stopServerEvents;
    stopServerEvents = client.events?.on?.('updated', (event: any) => onServerUpdate(event), {
      signal: lifecycleController.signal,
    });
    previous?.();
    const engineBefore = serverEngineID;
    const viewsBefore = [...serverViews];
    let result: GetStateOutput;
    try {
      result = await withTimeout(() => client.getState({}, callOptions(location)));
    } catch {
      return; // Unknown owner means passive; open forms stay cancellable and are re-probed.
    }
    if (disposed) return;

    if (result?.owner === 'server') {
      // A newer engine has already reported through events.
      if (serverEngineID !== engineBefore && serverEngineID !== result.engineID) return;
      const adopting = owner === 'unknown';
      owner = 'server';
      legacy?.dispose();
      legacy = undefined;
      const sessions = result.sessions ?? [];
      for (const [sessionID, view] of viewsBefore) {
        // Leave alone what changed meanwhile, and what another location's server owns.
        if (serverViews.get(sessionID) !== view) continue;
        if (directoryOf(view.location) !== directoryOf(location)) continue;
        if (sessions.some((snapshot) => snapshot.sessionID === sessionID)) continue;
        serverViews.delete(sessionID);
        updateSessionState(sessionID, () => undefined);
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
    } else if (result?.owner === 'tui') {
      const open = owner === 'unknown' ? [...openForms] : [];
      stopServerEvents?.();
      stopServerEvents = undefined;
      leaveServerMode();
      owner = 'tui';
      legacy ??= createTuiEngine(context, {
        resolveConfig: (directory) =>
          resolveV2TuiConfig(context, directory ?? context.location?.directory),
        onOverlay: (sessionID, state) => updateSessionState(sessionID, () => state),
      });
      for (const [formID, tracked] of open) {
        // Cancel first, so a form the user already typed past never counts down.
        if (tracked.cancelled) legacy.engine.cancel(formID, tracked.cancelled, tracked.sessionID);
        if (!tracked.form) continue;
        const { location: where } = tracked;
        void legacy.engine.formCreated(tracked.form, {
          directory: where?.directory,
          location: where,
        });
      }
    }
  };

  const refreshOwner = (location?: EventLocation): Promise<void> => {
    // Per location, so one unreachable server cannot answer for another.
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
    if (disposed || owner !== 'unknown' || reprobeTimer || openForms.size === 0) return;
    reprobeTimer = setTimeout(() => {
      reprobeTimer = undefined;
      if (disposed || owner !== 'unknown') return;
      const locations = [...openForms.values()].map((form) => form.location);
      void Promise.all(locations.map(refreshOwner)).then(scheduleReprobe, scheduleReprobe);
    }, reprobeDelay);
    reprobeDelay = Math.min(reprobeDelay * 2, REPROBE_MAX_MS);
  };

  const sendCancel = (formID: string, form: TrackedForm, reason: CancelReason) => {
    if (locallyCancelled.has(formID)) return;
    setBounded(locallyCancelled, formID, true);
    // Disable in the same tick as the keypress; the RPC round trip comes after.
    updateSessionState(form.sessionID, (current) =>
      current?.formID === formID ? { ...current, focusDisabled: true } : current
    );
    const report = (message: string) => {
      // The overlay disappears once the form is answered, so also raise a toast.
      try {
        (context.ui as any).toast?.show?.({ variant: 'warning', message });
      } catch {}
      setBounded(notices, formID, message);
      updateSessionState(form.sessionID, (current) =>
        current?.formID === formID
          ? { ...current, focusDisabled: true, errorMessage: message }
          : current
      );
    };
    void (async () => {
      for (let attempt = 0; attempt < CANCEL_ATTEMPTS && !disposed; attempt++) {
        try {
          const client = rpcClient();
          const result = await withTimeout<{ outcome?: string }>(() =>
            client.cancel(
              { formID, sessionID: form.sessionID, reason },
              callOptions(form.location)
            )
          );
          if (result?.outcome === 'too_late') report(TOO_LATE_MESSAGE);
          return;
        } catch {
          // Retried below.
        }
      }
      if (disposed) return;
      locallyCancelled.delete(formID);
      // A local engine that has since taken over applies the cancel itself.
      if (!legacy) report(UNCONFIRMED_MESSAGE);
    })();
  };

  const onFormCreated = async (event: any) => {
    if (disposed) return;
    const form = (event?.data?.form ?? event?.properties?.form) as V2FormInfo | undefined;
    if (!form?.id || !form.sessionID || form.sessionID === 'global') return;
    const location = event?.location as EventLocation | undefined;
    const origin = { directory: location?.directory, location };

    let tracked: TrackedForm | undefined;
    if (owner === 'unknown') {
      if (awaitingOwner.has(form.id)) return;
      const cancelled = openForms.get(form.id)?.cancelled;
      openForms.delete(form.id);
      tracked = { sessionID: form.sessionID, location, form, cancelled };
      setBounded(awaitingOwner, form.id, tracked);
      await refreshOwner(location);
      // Settled, superseded or disposed while we were asking.
      if (disposed || awaitingOwner.get(form.id) !== tracked) return;
      awaitingOwner.delete(form.id);
      if (tracked.cancelled) {
        legacy?.engine.cancel(form.id, tracked.cancelled, form.sessionID);
        if ((owner as string) === 'server') sendCancel(form.id, tracked, tracked.cancelled);
      }
    }

    if (legacy) {
      await legacy.engine.formCreated(form, origin);
    } else if ((owner as string) === 'server') {
      if (!locallyCancelled.has(form.id)) {
        setBounded(openForms, form.id, { sessionID: form.sessionID, location });
      }
    } else if (tracked) {
      if (openForms.size === 0) reprobeDelay = REPROBE_MIN_MS;
      setBounded(openForms, form.id, tracked);
      scheduleReprobe();
    }
  };

  const forgetForm = (formID: string) => {
    awaitingOwner.delete(formID);
    openForms.delete(formID);
    locallyCancelled.delete(formID);
    notices.delete(formID);
  };

  const forgetSessionForms = (sessionID: string) => {
    for (const forms of [awaitingOwner, openForms]) {
      for (const [formID, form] of forms) {
        if (form.sessionID === sessionID) forms.delete(formID);
      }
    }
  };

  const onFormSettled = (
    event: any,
    kind: 'replied' | 'cancelled' = 'replied'
  ) => {
    const payload = event?.data ?? event?.properties;
    const rawFormID = payload?.formID ?? payload?.id ?? payload?.form?.id;
    const formID = typeof rawFormID === 'string' ? rawFormID : undefined;
    const rawSessionID = payload?.sessionID ?? payload?.form?.sessionID;
    const sessionID = typeof rawSessionID === 'string' ? rawSessionID : undefined;
    if (formID) forgetForm(formID);
    if (legacy) {
      legacy.engine.formSettled({
        formID,
        sessionID,
        kind,
        directory: event?.location?.directory,
      });
      return;
    }
    if (!formID) return;
    for (const [sid, view] of serverViews) {
      if (view.state?.formID !== formID) continue;
      view.state = null;
      updateSessionState(sid, () => undefined);
    }
  };

  const cleanups: Array<() => unknown> = [];
  const disposeCleanups = () => {
    for (const cleanup of cleanups.splice(0).reverse()) {
      try {
        cleanup();
      } catch {
        // Keep tearing down the remaining resources.
      }
    }
  };

  const teardown = () => {
    disposed = true;
    lifecycleController.abort();
    try {
      stopServerEvents?.();
    } catch {}
    legacy?.dispose();
    legacy = undefined;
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

  const NON_INTERVENTION_KEYS = new Set([
    'pageup',
    'pagedown',
    'home',
    'end',
    'scrollup',
    'scrolldown',
    'f1',
    'f2',
    'f3',
    'f4',
    'f5',
    'f6',
    'f7',
    'f8',
    'f9',
    'f10',
    'f11',
    'f12',
    'shift',
    'ctrl',
    'control',
    'alt',
    'option',
    'meta',
    'super',
    'hyper',
    'leftshift',
    'rightshift',
    'leftctrl',
    'rightctrl',
    'leftalt',
    'rightalt',
    'leftmeta',
    'rightmeta',
    'leftsuper',
    'rightsuper',
    'lefthyper',
    'righthyper',
    'iso_level3_shift',
    'iso_level5_shift',
    'capslock',
    'numlock',
    'scrolllock',
  ]);

  const getCachedSessionInfo = (sessionID: string): unknown => {
    try {
      let sessionInfo = (context.data.session as any)?.get?.(sessionID);
      if (!sessionInfo && typeof (context.data.session as any)?.root === 'function') {
        const rootID = (context.data.session as any).root(sessionID);
        if (typeof rootID === 'string' && rootID) {
          sessionInfo = {
            id: sessionID,
            parentID: rootID === sessionID ? undefined : rootID,
          };
        }
      }
      return sessionInfo;
    } catch {
      return undefined;
    }
  };

  const checkSessionEligibility = (
    sessionInfo: unknown,
    eventLocation?: { directory?: string }
  ): boolean => {
    const sessionDirectory =
      (sessionInfo as any)?.location?.directory ??
      (sessionInfo as any)?.directory;
    const directory =
      eventLocation?.directory ?? sessionDirectory ?? context.location?.directory;
    const config = resolveV2TuiConfig(context, directory);
    if (!config?.enabled) return false;
    return isEligibleSessionInfo(sessionInfo, config.includeSubagents === true);
  };

  const setHandoffIfEligible = (
    sessionID: string,
    payload: unknown,
    eventLocation?: { directory?: string }
  ) => {
    const handoff = extractTrustedGuardianHandoff(payload, sessionID);
    if (!handoff) return;
    const cachedInfo = getCachedSessionInfo(sessionID);
    if (cachedInfo !== undefined || typeof (context.data.session as any)?.sync !== 'function') {
      if (checkSessionEligibility(cachedInfo, eventLocation)) {
        setActiveHandoff(sessionID, handoff);
      }
      return;
    }
    void (async () => {
      try {
        await (context.data.session as any).sync(sessionID);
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

  let lastRenderedSlotSessionID: string | undefined;

  const cancellableForms = (): Map<string, TrackedForm> => {
    const forms = new Map<string, TrackedForm>(awaitingOwner);
    for (const { formID, sessionID } of legacy?.engine.activeForms() ?? []) {
      forms.set(formID, { sessionID });
    }
    for (const [formID, form] of openForms) forms.set(formID, form);
    for (const [sessionID, view] of serverViews) {
      const phase = view.state?.phase;
      if (phase === 'evaluating' || phase === 'countdown') {
        forms.set(view.state!.formID, { sessionID, location: view.location });
      }
    }
    return forms;
  };

  const cancelActiveInteraction = (reason: CancelReason) => {
    const forms = cancellableForms();
    if (forms.size === 0) return;
    const targets = new Set<string>();
    try {
      const route = context.ui.router.current();
      if (route?.type === 'session' && route.sessionID) {
        targets.add(route.sessionID);
      }
    } catch {}
    if (lastRenderedSlotSessionID) {
      targets.add(lastRenderedSlotSessionID);
    }

    const rootFn = (context.data.session as { root?: (id: string) => string } | undefined)?.root;
    const activeRoots = new Set<string>();
    if (typeof rootFn === 'function') {
      for (const sid of targets) {
        try {
          const rootID = rootFn(sid);
          if (typeof rootID === 'string' && rootID) activeRoots.add(rootID);
        } catch {}
      }
    }

    for (const form of forms.values()) {
      if (targets.has(form.sessionID)) continue;
      if (targets.size === 0) {
        targets.add(form.sessionID);
        continue;
      }
      if (typeof rootFn === 'function' && activeRoots.size > 0) {
        try {
          const rootID = rootFn(form.sessionID);
          if (typeof rootID === 'string' && activeRoots.has(rootID)) {
            targets.add(form.sessionID);
          }
        } catch {}
      }
    }

    for (const [formID, form] of forms) {
      if (!targets.has(form.sessionID)) continue;
      const waiting = awaitingOwner.get(formID) ?? openForms.get(formID);
      if (waiting) waiting.cancelled = reason;
      if (legacy) legacy.engine.cancel(formID, reason, form.sessionID);
      // An unknown owner may well be a counting server, so it is told too.
      else sendCancel(formID, form, reason);
    }
  };

  const onKey = (keyEvent?: {
    name?: string;
    ctrl?: boolean;
    meta?: boolean;
    alt?: boolean;
    option?: boolean;
    super?: boolean;
    hyper?: boolean;
  }) => {
    if (
      keyEvent?.ctrl ||
      keyEvent?.meta ||
      keyEvent?.alt ||
      keyEvent?.option ||
      keyEvent?.super ||
      keyEvent?.hyper
    ) {
      return;
    }
    const keyName = typeof keyEvent?.name === 'string' ? keyEvent.name.toLowerCase() : '';
    if (keyName && NON_INTERVENTION_KEYS.has(keyName)) return;
    cancelActiveInteraction('keypress');
  };
  const onPaste = () => {
    cancelActiveInteraction('paste');
  };

  try {
    cleanups.push(context.data.on('form.created', onFormCreated));
    cleanups.push(context.data.on('form.replied', (event) => onFormSettled(event, 'replied')));
    cleanups.push(context.data.on('form.cancelled', (event) => onFormSettled(event, 'cancelled')));

    cleanups.push(
      context.data.on('session.synthetic', (event: any) => {
        const payload = event?.data ?? event?.properties;
        const sessionID = String(payload?.sessionID ?? '');
        if (!sessionID || sessionID === 'global') return;
        setHandoffIfEligible(sessionID, payload, event?.location);
      })
    );

    cleanups.push(
      context.data.on('session.inbox.enqueued', (event: any) => {
        const payload = event?.data ?? event?.properties;
        const item = payload?.item;
        const sessionID = String(payload?.sessionID ?? item?.sessionID ?? '');
        if (!sessionID || sessionID === 'global') return;
        if (item?.type === 'synthetic') {
          setHandoffIfEligible(sessionID, item, event?.location);
        } else if (item?.type === 'user' && !isInternalNonHumanMessage(item, sessionID)) {
          forgetSessionForms(sessionID);
          if (legacy) legacy.engine.userMessage(sessionID);
          else invalidateActiveHandoff(sessionID);
        }
      })
    );

    cleanups.push(
      context.data.on('session.deleted', (event: any) => {
        const payload = event?.data ?? event?.properties;
        const sessionID = String(
          payload?.sessionID ??
            payload?.info?.id ??
            payload?.session?.id ??
            payload?.id ??
            ''
        );
        if (sessionID && sessionID !== 'global') {
          forgetSessionForms(sessionID);
          serverViews.delete(sessionID);
          if (legacy) {
            legacy.engine.sessionDeleted(sessionID);
          } else {
            clearActiveHandoff(sessionID);
            forgetMeshSession(sessionID);
          }
          updateSessionState(sessionID, () => undefined);
        }
      })
    );

    // Reconnects and plugin reloads can change the owner or lose `updated` events.
    for (const type of ['server.connected', 'plugin.updated'] as const) {
      cleanups.push(
        context.data.on(type as any, (event: any) => {
          if (!disposed) void refreshOwner(event?.location);
        })
      );
    }

    // Register ahead of OpenCode's Keymap listener (which uses prependListener and calls
    // stopPropagation() on handled form keys) so any user keypress cancels auto-selection.
    const keyInput = context.renderer.keyInput as typeof context.renderer.keyInput & {
      prependListener?: typeof context.renderer.keyInput.on;
    };
    const subscribeKey =
      typeof keyInput.prependListener === 'function'
        ? keyInput.prependListener.bind(keyInput)
        : keyInput.on.bind(keyInput);
    subscribeKey('keypress', onKey);
    cleanups.push(() => keyInput.off('keypress', onKey));
    subscribeKey('paste', onPaste);
    cleanups.push(() => keyInput.off('paste', onPaste));

    cleanups.push(context.ui.slot({
      append: 'session.composer.top',
      render: (slotProps?: { sessionID?: string }) => {
        const getSessionID = () => {
          const sid =
            slotProps?.sessionID ?? (context.ui.router.current() as any)?.sessionID;
          if (typeof sid === 'string' && sid) {
            lastRenderedSlotSessionID = sid;
          }
          return sid;
        };
        return (
          <SmartQuestionOverlay
            state={() => {
              const sid = getSessionID();
              return sid ? activeBySession()[sid] ?? null : null;
            }}
            countdown={() => {
              const sid = getSessionID();
              return sid ? activeBySession()[sid]?.countdown ?? 0 : 0;
            }}
            markers={() => {
              const sid = getSessionID();
              return sid
                ? activeBySession()[sid]?.markers ?? DEFAULT_CONFIG.recommendedMarkers
                : DEFAULT_CONFIG.recommendedMarkers;
            }}
            uiText={() => {
              const sid = getSessionID();
              return sid
                ? activeBySession()[sid]?.uiText ?? DEFAULT_CONFIG.uiText
                : DEFAULT_CONFIG.uiText;
            }}
          />
        );
      },
    }));
  } catch (error) {
    teardown();
    throw error;
  }

  void refreshOwner();

  return teardown;
};

export const OpencodeSmartQuestionsTui = OpenCodeV2Tui.define({
  id: 'opencode-smart-questions.tui',
  setup,
});

export default OpencodeSmartQuestionsTui;
