/**
 * Connects the engine to OpenCode's server plugin surface and serves the RPC contract.
 */
import { randomUUID } from 'node:crypto';
import type { Plugin as OpenCodeV2 } from '@opencode/plugin';

import { acquireSessionLease, canonicalMeshDirectory, stampMeshMetadata } from './bridge.js';
import { resolveSmartQuestionConfig } from './config.js';
import { diagnosticErrorCode, getSmartQuestionDecisionHistory } from './diagnostics.js';
import { createEngine, redactConfig, type SmartQuestionsEngine } from './engine.js';
import type { V2FormInfo } from './form-adapter.js';
import {
  SMART_QUESTIONS_RPC_DEFINITION,
  type CancelInput,
  type GetConfigInput,
  type GetStateInput,
  type ReplyNowInput,
} from './rpc.js';

type ServerContext = Parameters<OpenCodeV2.Plugin['setup']>[0];

const MAX_LISTED_SESSIONS = 100;

export interface ServerHost {
  /** Present only when this server owns the countdown. */
  engine: SmartQuestionsEngine | null;
  dispose(): Promise<void>;
}

interface RpcRegistration {
  dispose?(): Promise<void> | void;
  events?: { emit(name: 'updated', data: unknown): Promise<void> };
}

const unwrapList = (value: unknown): unknown[] => {
  if (Array.isArray(value)) return value;
  const data = (value as { data?: unknown } | null)?.data;
  if (Array.isArray(data)) return data;
  throw new TypeError('unexpected list response');
};

export async function startServerHost(
  context: ServerContext,
  pluginOptions: Record<string, unknown> | undefined
): Promise<ServerHost> {
  const inactive: ServerHost = { engine: null, dispose: async () => {} };
  const rpc = (context as { rpc?: { register?: unknown } }).rpc;
  if (typeof rpc?.register !== 'function') return inactive;
  const register = (rpc.register as (...args: unknown[]) => Promise<RpcRegistration>).bind(rpc);

  const form = (context.session as { form?: ServerContext['session']['form'] }).form;
  const ownsEngine = typeof form?.list === 'function' && typeof form.reply === 'function';
  const lifecycle = new AbortController();
  const startupDirectory = context.location?.directory;
  const resolveConfig = (directory?: string) =>
    resolveSmartQuestionConfig(directory ?? startupDirectory, pluginOptions);

  const configForSession = async (sessionID?: string) => {
    if (!sessionID) return resolveConfig();
    try {
      const info = (await context.session.get({ sessionID })) as {
        location?: { directory?: string };
      };
      return resolveConfig(info?.location?.directory);
    } catch {
      return resolveConfig();
    }
  };

  let registration: RpcRegistration | undefined;
  let engine: SmartQuestionsEngine | null = null;

  if (ownsEngine) {
    const listPending = async (sessionID: string) =>
      unwrapList(await form.list({ sessionID })) as V2FormInfo[];
    const list = (context.session as { list?: ServerContext['session']['list'] }).list;
    const listSessions =
      typeof list === 'function'
        ? async () =>
            unwrapList(
              await context.session.list({
                limit: MAX_LISTED_SESSIONS,
                order: 'desc',
                ...(startupDirectory ? { directory: startupDirectory } : {}),
              })
            )
              .slice(0, MAX_LISTED_SESSIONS)
              .map((session) => (session as { id?: unknown } | null)?.id)
              .filter((id): id is string => typeof id === 'string' && id.length > 0)
        : undefined;

    engine = createEngine({
      ...(listSessions ? { listSessions } : {}),
      claimDirectory: startupDirectory,
      resolveConfig,
      getSession: (sessionID) => context.session.get({ sessionID }),
      getMessages: async (sessionID) => unwrapList(await context.session.context({ sessionID })),
      isPending: async (sessionID, formID) =>
        (await listPending(sessionID)).some((candidate) => candidate.id === formID),
      reply: async (input) => {
        await form.reply(input);
      },
      remediate: async (sessionID, text) => {
        const response: unknown = await context.session.synthetic(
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
      listPending,
      acquireLease: (sessionID, { ttlMs, reason }) =>
        acquireSessionLease({
          sessionID,
          owner: 'opencode-smart-questions',
          kind: 'user_interaction',
          ttlMs,
          reason,
        }),
      onChange: (sessionID) => {
        if (!engine) return;
        void registration?.events?.emit('updated', engine.snapshot(sessionID))?.catch(() => {});
      },
    });
  }

  const engineID = engine?.engineID ?? randomUUID();
  try {
    registration = await register(SMART_QUESTIONS_RPC_DEFINITION, {
      getState: async (input: GetStateInput) => ({
        owner: ownsEngine ? 'server' : 'tui',
        engineID,
        sessions: engine?.snapshots(input?.sessionID) ?? [],
        history: engine
          ? getSmartQuestionDecisionHistory({
              limit: input?.historyLimit ?? 0,
              sessionID: input?.sessionID,
              directory: startupDirectory ? canonicalMeshDirectory(startupDirectory) : undefined,
            })
          : [],
      }),
      cancel: async (input: CancelInput) => ({
        outcome: engine?.cancel(input.formID, input.reason, input.sessionID) ?? 'not_found',
      }),
      replyNow: async (input: ReplyNowInput) => ({
        outcome: engine
          ? await engine.replyNow(input.sessionID, input.formID, input.generation)
          : 'not_pending',
      }),
      getConfig: async (input: GetConfigInput) =>
        redactConfig(await configForSession(input?.sessionID)),
    });
  } catch (error) {
    // No cancel channel, no auto-answer.
    engine?.dispose();
    console.error(
      `[smart-question] RPC registration failed (${diagnosticErrorCode(error)}); server auto-answer is off`
    );
    return inactive;
  }

  return {
    engine,
    dispose: async () => {
      lifecycle.abort();
      engine?.dispose();
      try {
        await registration?.dispose?.();
      } catch {}
    },
  };
}
