import { type V2FormInfo } from './form-adapter.js';
import type { CancelOutcome, CancelReason, FormPhase, RedactedConfigSummary, ReplyOutcome, SessionSnapshot } from './rpc.js';
import type { DetectionResult, QuestionInfo, SmartQuestionConfig } from './types.js';
export declare const DEFAULT_GRACE_MS = 250;
export type FormAnswerMap = Record<string, string | string[]>;
export interface FormOrigin {
    /** Directory carried by the host event, if any. */
    directory?: string | undefined;
    /** Opaque location handed back to `isPending` and `reply`. */
    location?: {
        directory?: string;
        workspaceID?: string;
    } | undefined;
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
    reply(input: {
        sessionID: string;
        formID: string;
        answer: FormAnswerMap;
    }, origin?: FormOrigin['location']): Promise<void>;
    /** Rejects when the prompt was not admitted. */
    remediate(sessionID: string, text: string): Promise<void>;
    listPending?(sessionID: string): Promise<readonly V2FormInfo[]>;
    /** Sessions that may hold pending forms this engine has not seen yet. */
    listSessions?(): Promise<readonly string[]>;
    acquireLease(sessionID: string, options: {
        ttlMs: number;
        reason: string;
        directory?: string | undefined;
    }): () => void;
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
    activeForms(): Array<{
        formID: string;
        sessionID: string;
    }>;
    inspect(sessionID: string): EngineRecordView | null;
    snapshot(sessionID: string): SessionSnapshot;
    snapshots(sessionID?: string): SessionSnapshot[];
    dispose(): void;
}
export declare function resetEngineRegistryForTests(): void;
export declare function redactConfig(config: SmartQuestionConfig | null): RedactedConfigSummary;
export declare function createEngine(host: EngineHost, options?: {
    clock?: EngineClock;
    graceMs?: number;
}): SmartQuestionsEngine;
