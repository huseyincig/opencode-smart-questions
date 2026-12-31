export declare function diagnosticErrorCode(error: unknown): string;
export declare function createDiagnosticError(code: string): Error & {
    code: string;
};
export interface SmartQuestionDecisionRecord {
    formID: string;
    sessionID: string;
    status: 'auto' | 'manual' | 'unclassified' | 'unsupported' | 'replied' | 'cancelled' | 'error';
    reason?: string | undefined;
    matchedMarker?: string | undefined;
    /** Stable code that is safe to show to RPC clients, unlike `reason` and `matchedMarker`. */
    reasonCode?: string | undefined;
    timeoutMs?: number | undefined;
    /** Canonical session directory, used to scope history; never sent to RPC clients. */
    directory?: string | undefined;
    timestamp: number;
}
export declare function getSmartQuestionDecisionHistory(options: {
    limit: number;
    sessionID?: string | undefined;
    directory?: string | undefined;
}): Array<{
    formID: string;
    sessionID: string;
    status: string;
    reasonCode?: string;
    timestamp: number;
}>;
export declare function recordSmartQuestionDecision(record: SmartQuestionDecisionRecord): void;
export declare function getRecentSmartQuestionDecisions(options?: {
    sessionID?: string | undefined;
    limit?: number | undefined;
}): SmartQuestionDecisionRecord[];
export declare function clearSmartQuestionDecisions(sessionID?: string): void;
