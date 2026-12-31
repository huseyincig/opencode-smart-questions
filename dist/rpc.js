export const SMART_QUESTIONS_RPC_ID = 'opencode-smart-questions';
const ID_SCHEMA = { type: 'string', minLength: 1, maxLength: 256 };
const COUNT_SCHEMA = { type: 'integer', minimum: 0 };
const CANCEL_REASON_SCHEMA = { type: 'string', enum: ['keypress', 'paste', 'gui', 'command'] };
const DECISION_SCHEMA = {
    type: 'object',
    properties: {
        status: { type: 'string', enum: ['auto', 'manual', 'unclassified', 'unsupported'] },
        recommended: { type: 'array', items: { type: 'string' } },
        reason: { type: 'string' },
    },
    required: ['status', 'recommended'],
    additionalProperties: false,
};
const CHOICE_SCHEMA = {
    type: 'object',
    properties: {
        question: { type: 'string' },
        labels: { type: 'array', items: { type: 'string' } },
        description: { type: 'string' },
    },
    required: ['question', 'labels'],
    additionalProperties: false,
};
const REASON_CODE_SCHEMA = { type: 'string', maxLength: 128 };
const DECISION_HISTORY_SCHEMA = {
    type: 'object',
    properties: {
        formID: ID_SCHEMA,
        sessionID: ID_SCHEMA,
        status: { type: 'string' },
        reasonCode: REASON_CODE_SCHEMA,
        timestamp: { type: 'number', minimum: 0 },
    },
    required: ['formID', 'sessionID', 'status', 'timestamp'],
    additionalProperties: false,
};
const FORM_STATE_SCHEMA = {
    type: 'object',
    properties: {
        title: { type: 'string', maxLength: 200 },
        choices: { type: 'array', items: CHOICE_SCHEMA },
        agentName: { type: 'string', maxLength: 128 },
        reasonCode: REASON_CODE_SCHEMA,
        sessionID: ID_SCHEMA,
        formID: ID_SCHEMA,
        generation: COUNT_SCHEMA,
        phase: {
            type: 'string',
            enum: [
                'evaluating',
                'countdown',
                'submitting',
                'manual',
                'unclassified',
                'cancelled',
                'replied',
                'error',
            ],
        },
        decision: DECISION_SCHEMA,
        timeoutMs: { type: 'number', minimum: 0 },
        deadlineAt: { type: 'number', minimum: 0 },
        remainingMs: { type: 'number', minimum: 0 },
        cancelReason: CANCEL_REASON_SCHEMA,
        errorCode: { type: 'string' },
    },
    required: ['sessionID', 'formID', 'generation', 'phase'],
    additionalProperties: false,
};
const SESSION_SNAPSHOT_SCHEMA = {
    type: 'object',
    properties: {
        engineID: ID_SCHEMA,
        sessionID: ID_SCHEMA,
        revision: COUNT_SCHEMA,
        state: { anyOf: [FORM_STATE_SCHEMA, { type: 'null' }] },
    },
    required: ['engineID', 'sessionID', 'revision', 'state'],
    additionalProperties: false,
};
// Deliberately not frozen because host schema validators may annotate schema objects.
export const SMART_QUESTIONS_RPC_DEFINITION = {
    id: SMART_QUESTIONS_RPC_ID,
    methods: {
        getState: {
            input: {
                type: 'object',
                properties: {
                    sessionID: ID_SCHEMA,
                    historyLimit: { type: 'integer', minimum: 0, maximum: 50, default: 0 },
                },
                additionalProperties: false,
            },
            output: {
                type: 'object',
                properties: {
                    owner: { type: 'string', enum: ['server', 'tui'] },
                    engineID: ID_SCHEMA,
                    sessions: { type: 'array', items: SESSION_SNAPSHOT_SCHEMA },
                    history: { type: 'array', items: DECISION_HISTORY_SCHEMA, maxItems: 50 },
                },
                required: ['owner', 'engineID', 'sessions', 'history'],
                additionalProperties: false,
            },
        },
        cancel: {
            input: {
                type: 'object',
                properties: { formID: ID_SCHEMA, sessionID: ID_SCHEMA, reason: CANCEL_REASON_SCHEMA },
                required: ['formID', 'reason'],
                additionalProperties: false,
            },
            output: {
                type: 'object',
                properties: {
                    outcome: {
                        type: 'string',
                        enum: ['cancelled', 'already_cancelled', 'too_late', 'not_found'],
                    },
                },
                required: ['outcome'],
                additionalProperties: false,
            },
        },
        replyNow: {
            input: {
                type: 'object',
                properties: { sessionID: ID_SCHEMA, formID: ID_SCHEMA, generation: COUNT_SCHEMA },
                required: ['sessionID', 'formID', 'generation'],
                additionalProperties: false,
            },
            output: {
                type: 'object',
                properties: {
                    outcome: {
                        type: 'string',
                        enum: [
                            'replied',
                            'stale_generation',
                            'not_pending',
                            'cancelled',
                            'not_eligible',
                            'failed',
                        ],
                    },
                },
                required: ['outcome'],
                additionalProperties: false,
            },
        },
        getConfig: {
            input: {
                type: 'object',
                properties: { sessionID: ID_SCHEMA },
                additionalProperties: false,
            },
            output: {
                type: 'object',
                properties: {
                    enabled: { type: 'boolean' },
                    timeoutMs: { type: 'number', minimum: 0 },
                    includeSubagents: { type: 'boolean' },
                    unclassifiedQuestionPolicy: { type: 'string' },
                    unsupportedFieldPolicy: { type: 'string' },
                    guidanceMode: { type: 'string' },
                    maxUnclassifiedRemediations: COUNT_SCHEMA,
                    fallbackToFirstOption: { type: 'boolean' },
                    fallbackOnManual: { type: 'boolean' },
                    recommendedMarkerCount: COUNT_SCHEMA,
                    manualMarkerCount: COUNT_SCHEMA,
                    manualPatternCount: COUNT_SCHEMA,
                },
                required: [
                    'enabled',
                    'timeoutMs',
                    'includeSubagents',
                    'unclassifiedQuestionPolicy',
                    'unsupportedFieldPolicy',
                    'guidanceMode',
                    'maxUnclassifiedRemediations',
                    'fallbackToFirstOption',
                    'fallbackOnManual',
                    'recommendedMarkerCount',
                    'manualMarkerCount',
                    'manualPatternCount',
                ],
                additionalProperties: false,
            },
        },
    },
    events: {
        updated: { schema: SESSION_SNAPSHOT_SCHEMA },
    },
};
