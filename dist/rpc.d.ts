export declare const SMART_QUESTIONS_RPC_ID: "opencode-smart-questions";
/** Which host runs the single countdown engine. */
export type EngineOwner = 'server' | 'tui';
export type DecisionStatus = 'auto' | 'manual' | 'unclassified' | 'unsupported';
export type FormPhase = 'evaluating' | 'countdown' | 'submitting' | 'manual' | 'unclassified' | 'cancelled' | 'replied' | 'error';
export type CancelReason = 'keypress' | 'paste' | 'gui' | 'command';
export type CancelOutcome = 'cancelled' | 'already_cancelled' | 'too_late' | 'not_found';
export type ReplyOutcome = 'replied' | 'stale_generation' | 'not_pending' | 'cancelled' | 'not_eligible' | 'failed';
export interface DecisionView {
    status: DecisionStatus;
    /** Labels that would be submitted; empty unless `status` is `auto`. */
    recommended: string[];
    reason?: string | undefined;
}
export interface ChoiceView {
    question: string;
    /** Recommended labels for this field, markers stripped. */
    labels: string[];
    description?: string | undefined;
}
export interface FormStateView {
    /** At most 200 characters. */
    title?: string | undefined;
    choices?: ChoiceView[] | undefined;
    /** At most 128 characters. */
    agentName?: string | undefined;
    /** Stable redacted code, at most 128 characters. */
    reasonCode?: string | undefined;
    sessionID: string;
    formID: string;
    /** Changes whenever the countdown is re-armed; `replyNow` must echo it. */
    generation: number;
    phase: FormPhase;
    decision?: DecisionView | undefined;
    timeoutMs?: number | undefined;
    /** Epoch milliseconds, engine clock. */
    deadlineAt?: number | undefined;
    /** Time left when the view was produced; use it when the client clock may differ. */
    remainingMs?: number | undefined;
    cancelReason?: CancelReason | undefined;
    errorCode?: string | undefined;
}
export interface SessionSnapshot {
    engineID: string;
    sessionID: string;
    /** Increases with every change within one `engineID`; drop older snapshots. */
    revision: number;
    state: FormStateView | null;
}
export interface GetStateInput {
    /** Omit to list every session the engine tracks. */
    sessionID?: string | undefined;
    /** Integer from 0 to 50; defaults to 0, which returns no history. */
    historyLimit?: number | undefined;
}
export interface DecisionHistoryView {
    formID: string;
    sessionID: string;
    status: string;
    reasonCode?: string | undefined;
    /** Epoch milliseconds. */
    timestamp: number;
}
export interface GetStateOutput {
    owner: EngineOwner;
    engineID: string;
    sessions: SessionSnapshot[];
    /** Redacted, at most `historyLimit` entries. */
    history: DecisionHistoryView[];
}
export interface CancelInput {
    formID: string;
    sessionID?: string | undefined;
    reason: CancelReason;
}
export interface CancelOutput {
    outcome: CancelOutcome;
}
export interface ReplyNowInput {
    sessionID: string;
    formID: string;
    generation: number;
}
export interface ReplyNowOutput {
    outcome: ReplyOutcome;
}
export interface GetConfigInput {
    /** Resolves the configuration of this session's directory. */
    sessionID?: string | undefined;
}
export interface RedactedConfigSummary {
    enabled: boolean;
    timeoutMs: number;
    includeSubagents: boolean;
    unclassifiedQuestionPolicy: string;
    unsupportedFieldPolicy: string;
    guidanceMode: string;
    maxUnclassifiedRemediations: number;
    fallbackToFirstOption: boolean;
    fallbackOnManual: boolean;
    recommendedMarkerCount: number;
    manualMarkerCount: number;
    manualPatternCount: number;
}
export declare const SMART_QUESTIONS_RPC_DEFINITION: {
    id: "opencode-smart-questions";
    methods: {
        getState: {
            input: {
                type: string;
                properties: {
                    sessionID: {
                        type: string;
                        minLength: number;
                        maxLength: number;
                    };
                    historyLimit: {
                        type: string;
                        minimum: number;
                        maximum: number;
                        default: number;
                    };
                };
                additionalProperties: boolean;
            };
            output: {
                type: string;
                properties: {
                    owner: {
                        type: string;
                        enum: string[];
                    };
                    engineID: {
                        type: string;
                        minLength: number;
                        maxLength: number;
                    };
                    sessions: {
                        type: string;
                        items: {
                            type: "object";
                            properties: {
                                engineID: {
                                    type: string;
                                    minLength: number;
                                    maxLength: number;
                                };
                                sessionID: {
                                    type: string;
                                    minLength: number;
                                    maxLength: number;
                                };
                                revision: {
                                    type: string;
                                    minimum: number;
                                };
                                state: {
                                    anyOf: ({
                                        type: string;
                                        properties: {
                                            title: {
                                                type: string;
                                                maxLength: number;
                                            };
                                            choices: {
                                                type: string;
                                                items: {
                                                    type: string;
                                                    properties: {
                                                        question: {
                                                            type: string;
                                                        };
                                                        labels: {
                                                            type: string;
                                                            items: {
                                                                type: string;
                                                            };
                                                        };
                                                        description: {
                                                            type: string;
                                                        };
                                                    };
                                                    required: string[];
                                                    additionalProperties: boolean;
                                                };
                                            };
                                            agentName: {
                                                type: string;
                                                maxLength: number;
                                            };
                                            reasonCode: {
                                                type: string;
                                                maxLength: number;
                                            };
                                            sessionID: {
                                                type: string;
                                                minLength: number;
                                                maxLength: number;
                                            };
                                            formID: {
                                                type: string;
                                                minLength: number;
                                                maxLength: number;
                                            };
                                            generation: {
                                                type: string;
                                                minimum: number;
                                            };
                                            phase: {
                                                type: string;
                                                enum: string[];
                                            };
                                            decision: {
                                                type: string;
                                                properties: {
                                                    status: {
                                                        type: string;
                                                        enum: string[];
                                                    };
                                                    recommended: {
                                                        type: string;
                                                        items: {
                                                            type: string;
                                                        };
                                                    };
                                                    reason: {
                                                        type: string;
                                                    };
                                                };
                                                required: string[];
                                                additionalProperties: boolean;
                                            };
                                            timeoutMs: {
                                                type: string;
                                                minimum: number;
                                            };
                                            deadlineAt: {
                                                type: string;
                                                minimum: number;
                                            };
                                            remainingMs: {
                                                type: string;
                                                minimum: number;
                                            };
                                            cancelReason: {
                                                type: string;
                                                enum: string[];
                                            };
                                            errorCode: {
                                                type: string;
                                            };
                                        };
                                        required: string[];
                                        additionalProperties: boolean;
                                    } | {
                                        type: string;
                                    })[];
                                };
                            };
                            required: string[];
                            additionalProperties: boolean;
                        };
                    };
                    history: {
                        type: string;
                        items: {
                            type: string;
                            properties: {
                                formID: {
                                    type: string;
                                    minLength: number;
                                    maxLength: number;
                                };
                                sessionID: {
                                    type: string;
                                    minLength: number;
                                    maxLength: number;
                                };
                                status: {
                                    type: string;
                                };
                                reasonCode: {
                                    type: string;
                                    maxLength: number;
                                };
                                timestamp: {
                                    type: string;
                                    minimum: number;
                                };
                            };
                            required: string[];
                            additionalProperties: boolean;
                        };
                        maxItems: number;
                    };
                };
                required: string[];
                additionalProperties: boolean;
            };
        };
        cancel: {
            input: {
                type: string;
                properties: {
                    formID: {
                        type: string;
                        minLength: number;
                        maxLength: number;
                    };
                    sessionID: {
                        type: string;
                        minLength: number;
                        maxLength: number;
                    };
                    reason: {
                        type: string;
                        enum: string[];
                    };
                };
                required: string[];
                additionalProperties: boolean;
            };
            output: {
                type: string;
                properties: {
                    outcome: {
                        type: string;
                        enum: string[];
                    };
                };
                required: string[];
                additionalProperties: boolean;
            };
        };
        replyNow: {
            input: {
                type: string;
                properties: {
                    sessionID: {
                        type: string;
                        minLength: number;
                        maxLength: number;
                    };
                    formID: {
                        type: string;
                        minLength: number;
                        maxLength: number;
                    };
                    generation: {
                        type: string;
                        minimum: number;
                    };
                };
                required: string[];
                additionalProperties: boolean;
            };
            output: {
                type: string;
                properties: {
                    outcome: {
                        type: string;
                        enum: string[];
                    };
                };
                required: string[];
                additionalProperties: boolean;
            };
        };
        getConfig: {
            input: {
                type: string;
                properties: {
                    sessionID: {
                        type: string;
                        minLength: number;
                        maxLength: number;
                    };
                };
                additionalProperties: boolean;
            };
            output: {
                type: string;
                properties: {
                    enabled: {
                        type: string;
                    };
                    timeoutMs: {
                        type: string;
                        minimum: number;
                    };
                    includeSubagents: {
                        type: string;
                    };
                    unclassifiedQuestionPolicy: {
                        type: string;
                    };
                    unsupportedFieldPolicy: {
                        type: string;
                    };
                    guidanceMode: {
                        type: string;
                    };
                    maxUnclassifiedRemediations: {
                        type: string;
                        minimum: number;
                    };
                    fallbackToFirstOption: {
                        type: string;
                    };
                    fallbackOnManual: {
                        type: string;
                    };
                    recommendedMarkerCount: {
                        type: string;
                        minimum: number;
                    };
                    manualMarkerCount: {
                        type: string;
                        minimum: number;
                    };
                    manualPatternCount: {
                        type: string;
                        minimum: number;
                    };
                };
                required: string[];
                additionalProperties: boolean;
            };
        };
    };
    events: {
        updated: {
            schema: {
                type: "object";
                properties: {
                    engineID: {
                        type: string;
                        minLength: number;
                        maxLength: number;
                    };
                    sessionID: {
                        type: string;
                        minLength: number;
                        maxLength: number;
                    };
                    revision: {
                        type: string;
                        minimum: number;
                    };
                    state: {
                        anyOf: ({
                            type: string;
                            properties: {
                                title: {
                                    type: string;
                                    maxLength: number;
                                };
                                choices: {
                                    type: string;
                                    items: {
                                        type: string;
                                        properties: {
                                            question: {
                                                type: string;
                                            };
                                            labels: {
                                                type: string;
                                                items: {
                                                    type: string;
                                                };
                                            };
                                            description: {
                                                type: string;
                                            };
                                        };
                                        required: string[];
                                        additionalProperties: boolean;
                                    };
                                };
                                agentName: {
                                    type: string;
                                    maxLength: number;
                                };
                                reasonCode: {
                                    type: string;
                                    maxLength: number;
                                };
                                sessionID: {
                                    type: string;
                                    minLength: number;
                                    maxLength: number;
                                };
                                formID: {
                                    type: string;
                                    minLength: number;
                                    maxLength: number;
                                };
                                generation: {
                                    type: string;
                                    minimum: number;
                                };
                                phase: {
                                    type: string;
                                    enum: string[];
                                };
                                decision: {
                                    type: string;
                                    properties: {
                                        status: {
                                            type: string;
                                            enum: string[];
                                        };
                                        recommended: {
                                            type: string;
                                            items: {
                                                type: string;
                                            };
                                        };
                                        reason: {
                                            type: string;
                                        };
                                    };
                                    required: string[];
                                    additionalProperties: boolean;
                                };
                                timeoutMs: {
                                    type: string;
                                    minimum: number;
                                };
                                deadlineAt: {
                                    type: string;
                                    minimum: number;
                                };
                                remainingMs: {
                                    type: string;
                                    minimum: number;
                                };
                                cancelReason: {
                                    type: string;
                                    enum: string[];
                                };
                                errorCode: {
                                    type: string;
                                };
                            };
                            required: string[];
                            additionalProperties: boolean;
                        } | {
                            type: string;
                        })[];
                    };
                };
                required: string[];
                additionalProperties: boolean;
            };
        };
    };
};
