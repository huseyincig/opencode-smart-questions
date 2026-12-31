/**
 * opencode-smart-questions: typed RPC contract shared by the server, TUI and Desktop GUI.
 *
 * Plain JSON Schema with a type-only import, so loading this module never requires `@opencode/plugin`.
 */
import type { Rpc } from '@opencode/plugin/rpc';

export const SMART_QUESTIONS_RPC_ID = 'opencode-smart-questions' as const;

/** Which host runs the single countdown engine. */
export type EngineOwner = 'server' | 'tui';

export type DecisionStatus = 'auto' | 'manual' | 'unclassified' | 'unsupported';

export type FormPhase =
  | 'evaluating'
  | 'countdown'
  | 'submitting'
  | 'manual'
  | 'unclassified'
  | 'cancelled'
  | 'replied'
  | 'error';

export type CancelReason = 'keypress' | 'paste' | 'gui' | 'command';

export type CancelOutcome = 'cancelled' | 'already_cancelled' | 'too_late' | 'not_found';

export type ReplyOutcome =
  | 'replied'
  | 'stale_generation'
  | 'not_pending'
  | 'cancelled'
  | 'not_eligible'
  | 'failed';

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
  type: 'object' as const,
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
} satisfies Rpc.PortableDefinition;
