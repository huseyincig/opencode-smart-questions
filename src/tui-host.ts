/**
 * Legacy owner: runs the engine inside the TUI on hosts whose server has no `ctx.session.form`.
 * `@opencode/plugin` must only ever be imported as types here.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { Plugin as OpenCodeV2Tui } from '@opencode/plugin/tui';

import {
  acquireSessionLease,
  callMeshRpc,
  MESH_STATE_RPC_DEFINITION,
  stampMeshMetadata,
} from './bridge.js';
import {
  canUseDraftCoordination,
  cleanupStaleDrafts,
  deleteLockfile,
  resolveLockPath,
} from './draft-guard.js';
import {
  createEngine,
  type EngineRecordView,
  type FormOrigin,
  type SmartQuestionsEngine,
} from './engine.js';
import type { SmartQuestionConfig } from './types.js';
import type { OverlayState } from './ui.js';

interface DraftEntry {
  lockPath: string;
  configDir: string;
  owned: boolean;
}

function createDiagnosticLogger(config: SmartQuestionConfig, prefix: string) {
  const logPath =
    typeof config.debugLog === 'string' && config.debugLog ? config.debugLog : '';
  return (message: string): void => {
    if (!logPath) return;
    try {
      fs.appendFileSync(
        logPath,
        `[${prefix}] ${new Date().toISOString()} ${message}\n`,
        { encoding: 'utf8', mode: 0o600 }
      );
    } catch {
      // Diagnostics must never break the UI.
    }
  };
}

function ensureDraftLock(lockPath: string): boolean {
  try {
    fs.mkdirSync(path.dirname(lockPath), { recursive: true });
    // Exclusive create ('wx') refuses to follow or overwrite pre-existing symlinks or files.
    fs.writeFileSync(lockPath, '', { encoding: 'utf8', mode: 0o600, flag: 'wx' });
    return true;
  } catch {
    return false;
  }
}

export function toLegacyOverlay(record: EngineRecordView | null): OverlayState | undefined {
  if (!record || record.silent) return undefined;
  const { config, phase } = record;
  const base: OverlayState = {
    requestID: record.formID,
    formID: record.formID,
    sessionID: record.sessionID,
    questions: record.questions,
    detection: record.detection ?? { ok: false, reason: '' },
    agentName: record.agentName,
    agentFound: record.agentFound,
    focusDisabled: true,
    status: 'auto',
    markers: config.recommendedMarkers,
    uiText: config.uiText,
  };
  const counting = {
    ...base,
    deadlineAt: record.deadlineAt,
    countdown:
      record.deadlineAt === undefined
        ? 0
        : Math.ceil(Math.max(0, record.deadlineAt - Date.now()) / 1000),
  };
  switch (phase) {
    case 'countdown':
      return { ...counting, focusDisabled: false };
    case 'submitting':
      return { ...counting, focusDisabled: false, deadlineAt: undefined };
    case 'cancelled':
      return record.detection?.ok ? { ...counting, deadlineAt: undefined } : undefined;
    case 'manual':
      return { ...base, status: 'manual', statusMessage: config.uiText.manualSubtitle };
    case 'unclassified':
      return { ...base, status: 'unclassified', statusMessage: config.uiText.unclassifiedSubtitle };
    case 'error':
      if (record.reasonCode === 'budget-exhausted') {
        return { ...base, status: 'error', errorMessage: config.uiText.budgetExhausted };
      }
      if (record.reasonCode === 'remediation-failed') {
        return { ...base, status: 'error', errorMessage: config.uiText.remediationFailed };
      }
      return { ...base, errorMessage: config.uiText.autoReplyFailed };
    default:
      return undefined;
  }
}

export function createTuiEngine(
  context: OpenCodeV2Tui.Context,
  options: {
    resolveConfig(directory?: string): SmartQuestionConfig | null;
    onOverlay(sessionID: string, state: OverlayState | undefined): void;
  }
): { engine: SmartQuestionsEngine; dispose(): void } {
  const lifecycle = new AbortController();
  const sessions = () => context.data.session as any;
  const locations = new Map<string, FormOrigin['location']>();
  const drafts = new Map<string, DraftEntry>();
  const freshMessages = new Set<string>();

  const configDirFor = (config: SmartQuestionConfig, directory?: string) =>
    config.configDir ||
    path.resolve(directory || context.location?.directory || process.cwd(), '.opencode');

  const locationFor = (sessionID: string, origin?: FormOrigin['location']) =>
    (origin ?? locations.get(sessionID) ?? context.location) as typeof context.location;

  const draftFor = (formID: string, config: SmartQuestionConfig, directory?: string) => {
    let entry = drafts.get(formID);
    if (!entry) {
      const configDir = configDirFor(config, directory);
      entry = { configDir, lockPath: resolveLockPath(configDir, formID), owned: false };
      drafts.set(formID, entry);
    }
    return entry;
  };

  const syncRemoteLease = (
    sessionID: string,
    active: boolean,
    directory?: string,
    ttlMs?: number,
    reason?: string
  ) => {
    const rpcFn = (context.client as { rpc?: (contract: unknown) => any } | undefined)?.rpc;
    if (typeof rpcFn !== 'function') return;
    void callMeshRpc({
      rpcGetter: rpcFn.bind(context.client),
      contract: MESH_STATE_RPC_DEFINITION,
      method: 'setInteractionLease',
      payload: {
        sessionID,
        owner: 'opencode-smart-questions',
        active,
        ...(ttlMs !== undefined ? { ttlMs } : {}),
        ...(reason ? { reason } : {}),
      },
      directory: directory ?? context.location?.directory,
    });
  };

  const messageList = async (sessionID: string, refresh: boolean): Promise<unknown[]> => {
    const api = sessions()?.message;
    let messages = api?.list?.(sessionID);
    const empty = !Array.isArray(messages) || messages.length === 0;
    const wanted = refresh ? !freshMessages.delete(sessionID) : empty;
    if (wanted && typeof api?.sync === 'function') {
      await api.sync(sessionID);
      if (!refresh) freshMessages.add(sessionID);
      messages = api?.list?.(sessionID);
    }
    return Array.isArray(messages) ? messages : [];
  };

  const engine: SmartQuestionsEngine = createEngine(
    {
      ephemeral: true,
      resolveConfig: options.resolveConfig,
      async getSession(sessionID) {
        let info = sessions()?.get?.(sessionID);
        if (!info && typeof sessions()?.sync === 'function') {
          await sessions().sync(sessionID);
          info = sessions()?.get?.(sessionID);
        }
        if (!info && typeof sessions()?.root === 'function') {
          try {
            const rootID = sessions().root(sessionID);
            if (typeof rootID === 'string' && rootID) {
              info = { id: sessionID, parentID: rootID === sessionID ? undefined : rootID };
            }
          } catch {}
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
        const response: unknown = await context.client.session.synthetic(
          {
            sessionID,
            text,
            description: 'Smart Questions protocol remediation',
            metadata: stampMeshMetadata(sessionID, {
              owner: 'opencode-smart-questions',
              kind: 'remediation',
              protected: true,
            }) as Record<string, any>,
            delivery: 'queue',
            resume: true,
          },
          { signal: lifecycle.signal }
        );
        const rejected = response as { error?: unknown; ok?: unknown; name?: unknown } | null;
        if (rejected?.error || rejected?.ok === false || rejected?.name === 'UnknownError') {
          throw new Error('remediation prompt rejected');
        }
      },
      acquireLease(sessionID, { ttlMs, reason, directory }) {
        const release = acquireSessionLease({
          sessionID,
          owner: 'opencode-smart-questions',
          kind: 'user_interaction',
          ttlMs,
          reason,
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
            createDiagnosticLogger(config, 'smart-question-v2-ui')
          );
        },
        canCoordinate(formID, config, directory) {
          const { configDir } = draftFor(formID, config, directory);
          return canUseDraftCoordination(
            configDir,
            createDiagnosticLogger(config, 'smart-question-v2-ui')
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
            fs.statSync(entry.lockPath);
            return true;
          } catch (error) {
            return (
              (error as { code?: string }).code !== 'ENOENT' ||
              !canUseDraftCoordination(entry.configDir)
            );
          }
        },
        release(formID) {
          const entry = drafts.get(formID);
          if (!entry) return;
          drafts.delete(formID);
          // A lock somebody else created is theirs to remove.
          if (entry.owned) deleteLockfile(entry.lockPath);
        },
      },
      onChange: (sessionID) => {
        options.onOverlay(sessionID, toLegacyOverlay(engine.inspect(sessionID)));
      },
      onReplied(sessionID, origin) {
        try {
          context.data.session.form.invalidate(sessionID, locationFor(sessionID, origin));
        } catch {}
      },
      log: (config, message) => createDiagnosticLogger(config, 'smart-question-v2-ui')(message),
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
    },
  };
}
