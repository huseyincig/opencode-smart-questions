export type SessionScope = 'root' | 'child' | 'automation' | 'unknown';
export declare function isAutomationSessionID(sessionID: unknown): boolean;
export declare function classifySessionScope(value: unknown): SessionScope;
export declare function isRootSessionInfo(value: unknown): boolean;
export declare function isEligibleSessionScope(scope: SessionScope, includeSubagents?: boolean): boolean;
export declare function isEligibleSessionInfo(value: unknown, includeSubagents?: boolean): boolean;
/**
 * Like `classifySessionScope`, but a child is only a child once its ancestors up to the root
 * are known not to be automation runs.
 */
export declare function resolveSessionLineage(value: unknown, getSession: (sessionID: string) => unknown): Promise<SessionScope>;
export declare function resolveV2SessionScope(sessionApi: unknown, sessionID: string): Promise<SessionScope>;
