const RPC_ID = "opencode-smart-questions";
const METHODS = ["getState", "cancel", "replyNow", "getConfig"];
const PHASES = ["evaluating", "countdown", "submitting", "manual", "unclassified", "cancelled", "replied", "error"];
const CANCEL_OUTCOMES = ["cancelled", "already_cancelled", "too_late", "not_found"];
const REPLY_OUTCOMES = ["replied", "stale_generation", "not_pending", "cancelled", "not_eligible", "failed"];
const CONFIG_FIELDS = [
  "enabled",
  "timeoutMs",
  "includeSubagents",
  "unclassifiedQuestionPolicy",
  "unsupportedFieldPolicy",
  "guidanceMode",
  "maxUnclassifiedRemediations",
  "fallbackToFirstOption",
  "fallbackOnManual",
  "recommendedMarkerCount",
  "manualMarkerCount",
  "manualPatternCount",
];
const SETTLED = ["manual", "cancelled", "replied", "error"];
const HISTORY_LIMIT = 20;
const OVERDUE_MS = 2000;
// A view not drawn for this many ticks, in a session that is not routed, counts as hidden.
const HIDDEN_TICKS = 2;

/**
 * @typedef {Object} Scope
 * @property {string} sessionId
 * @property {string} serverId
 * @property {string} directory
 * @property {"loading" | "ready" | "unavailable"} status
 * @property {any} state FormStateView or null
 * @property {any} config RedactedConfigSummary or null
 * @property {any[]} history
 * @property {string} owner
 * @property {string | null} engineID
 * @property {string[]} retired Engine ids already replaced; their late snapshots are dropped.
 * @property {number} revision
 * @property {number} applied Counts accepted snapshots, so a response can tell an event overtook it.
 * @property {number} request
 * @property {boolean} needsLoad
 * @property {boolean} panelSeen
 * @property {number} seenAt
 * @property {number | null} deadline Local clock, from remainingMs.
 * @property {string | null} overdueKey
 * @property {"cancel" | "replyNow" | null} busyAction
 * @property {string | null} notice Outcome of the last command.
 */

/**
 * @param {{ server: ServerService, sessions: SessionsService, notify: () => void }} host
 */
function createStore(host) {
  const { server, sessions, notify } = host;
  /** @type {Map<string, Scope>} */
  const scopes = new Map();
  /** @type {TaskHandle | null} */
  let pending = null;
  /** @type {TaskHandle | null} */
  let ticker = null;
  let tickerRun = 0;
  let clock = 0;
  let connected = true;
  let disposed = false;

  const changed = () => {
    if (!disposed) notify();
  };

  /** @param {string} sessionId @param {string} [directory] */
  function ensure(sessionId, directory) {
    const routed = sessions.Routed();
    const session = routed && routed.id === sessionId ? routed : sessions.Get(sessionId);
    const serverId = (session && session.serverId) || "local";
    const key = `${serverId}::${sessionId}`;
    let scope = scopes.get(key);
    if (!scope) {
      scope = {
        sessionId,
        serverId,
        directory: directory || (session && session.directory) || "",
        status: "loading",
        state: null,
        config: null,
        history: [],
        owner: "server",
        engineID: null,
        retired: [],
        revision: -1,
        applied: 0,
        request: 0,
        needsLoad: true,
        panelSeen: false,
        seenAt: clock,
        deadline: null,
        overdueKey: null,
        busyAction: null,
        notice: null,
      };
      scopes.set(key, scope);
    }
    if (directory) scope.directory = directory;
    return scope;
  }

  /** @param {Scope} scope */
  function visible(scope) {
    const routed = sessions.Routed();
    if (routed && routed.id === scope.sessionId && (routed.serverId || "local") === scope.serverId) return true;
    return clock - scope.seenAt <= HIDDEN_TICKS;
  }

  /** @param {Scope} scope */
  const formKey = (scope) => `${scope.state.formID}:${scope.state.generation}`;

  /** @param {Scope} scope */
  function ticking(scope) {
    if (!scope.state || scope.state.phase !== "countdown" || scope.deadline === null || !visible(scope)) return false;
    return Date.now() < scope.deadline + OVERDUE_MS || scope.overdueKey !== formKey(scope);
  }

  const needsTicker = () => [...scopes.values()].some(ticking);

  function stopTicker() {
    tickerRun++;
    if (ticker) ticker.cancel();
    ticker = null;
  }

  function syncTicker() {
    if (disposed || !needsTicker()) return stopTicker();
    if (ticker) return;
    const run = ++tickerRun;
    ticker = task.spawn(async () => {
      for (;;) {
        await task.wait(1);
        if (disposed || run !== tickerRun) return;
        clock++;
        for (const scope of scopes.values()) {
          if (!ticking(scope) || scope.deadline === null) continue;
          if (Date.now() >= scope.deadline + OVERDUE_MS) {
            scope.overdueKey = formKey(scope);
            void load(scope);
          }
        }
        changed();
        if (!needsTicker()) {
          ticker = null;
          return;
        }
      }
    });
  }

  // Views call into the store while rendering, where requests and task.wait are not allowed.
  function schedule() {
    if (pending || disposed) return;
    pending = task.delay(0, () => {
      pending = null;
      if (disposed) return;
      for (const scope of scopes.values()) if (scope.needsLoad && visible(scope)) void load(scope);
      syncTicker();
    });
  }

  /**
   * @param {Scope} scope
   * @param {string} method
   * @param {Record<string, unknown>} input
   * @returns {Promise<{ output?: any, error?: "unavailable" | "failed" }>}
   */
  async function call(scope, method, input) {
    try {
      const response = await server.RpcAsync(RPC_ID, method, input, {
        server: scope.serverId,
        directory: scope.directory || undefined,
        timeout: 15,
      });
      if (!response || !response.ok) {
        const status = response ? response.status : 0;
        const type = response && response.json && response.json.type;
        const gone = status === 0 || status === 404 || type === "rpc.unavailable" || type === "rpc.method_not_found";
        return { error: gone ? "unavailable" : "failed" };
      }
      const output = response.json?.output ?? response.json;
      return output && typeof output === "object" ? { output } : { error: "failed" };
    } catch (error) {
      console.warn(`smart-questions: ${method} failed`, error);
      return { error: "unavailable" };
    }
  }

  /**
   * @param {Scope} scope
   * @param {any} snapshot SessionSnapshot
   * @param {boolean} fromEvent
   */
  function apply(scope, snapshot, fromEvent) {
    if (scope.retired.includes(snapshot.engineID)) return false;
    if (scope.engineID !== snapshot.engineID) {
      if (scope.engineID) scope.retired.push(scope.engineID);
      scope.engineID = snapshot.engineID;
    } else if (snapshot.revision < scope.revision || (fromEvent && snapshot.revision === scope.revision)) {
      // A replayed event carries an old remainingMs and would push the deadline out.
      return false;
    }
    scope.revision = snapshot.revision;
    setState(scope, snapshot.state);
    return true;
  }

  /** @param {Scope} scope @param {any} state */
  function setState(scope, state) {
    const previous = scope.state;
    if (state && previous && state.formID !== previous.formID) scope.notice = null;
    scope.state = state;
    scope.applied++;
    scope.deadline = null;
    if (state && state.phase === "countdown") {
      const left = state.remainingMs ?? state.timeoutMs;
      if (typeof left === "number") scope.deadline = Date.now() + left;
    }
  }

  /** @param {Scope} scope */
  async function load(scope) {
    if (disposed) return;
    const request = ++scope.request;
    const mark = scope.applied;
    scope.needsLoad = false;
    if (scope.status === "unavailable") scope.status = "loading";
    changed();
    const [state, config] = await Promise.all([
      call(scope, "getState", { sessionID: scope.sessionId, historyLimit: HISTORY_LIMIT }),
      call(scope, "getConfig", { sessionID: scope.sessionId }),
    ]);
    if (disposed || request !== scope.request) return;
    scope.config = config.output || null;
    const output = state.output;
    if (!output || !Array.isArray(output.sessions)) {
      scope.status = "unavailable";
    } else {
      scope.status = "ready";
      scope.owner = output.owner;
      scope.history = (output.history || [])
        .filter((/** @type {any} */ item) => item.sessionID === scope.sessionId)
        .sort((/** @type {any} */ a, /** @type {any} */ b) => b.timestamp - a.timestamp)
        .slice(0, HISTORY_LIMIT);
      const snapshot = output.sessions.find((/** @type {any} */ item) => item.sessionID === scope.sessionId);
      if (snapshot) {
        apply(scope, snapshot, false);
      } else if (!scope.retired.includes(output.engineID)) {
        if (scope.engineID !== output.engineID) {
          if (scope.engineID) scope.retired.push(scope.engineID);
          scope.engineID = output.engineID;
          scope.revision = -1;
          setState(scope, null);
        } else if (scope.applied === mark) {
          setState(scope, null);
        }
      }
    }
    changed();
    syncTicker();
  }

  /**
   * @param {Scope} scope
   * @param {"cancel" | "replyNow"} action
   * @param {Record<string, unknown>} input
   * @param {string[]} outcomes
   * @returns {Promise<string | null>} null when nothing was sent or the plugin is gone.
   */
  async function command(scope, action, input, outcomes) {
    if (disposed || scope.busyAction) return null;
    scope.busyAction = action;
    scope.notice = null;
    changed();
    const result = await call(scope, action, input);
    if (disposed) return null;
    scope.busyAction = null;
    const outcome = result.error || (outcomes.includes(result.output.outcome) ? result.output.outcome : "failed");
    // An outcome for a form that has since been replaced is not shown beside the new one.
    if (!scope.state || scope.state.formID === input.formID) scope.notice = outcome;
    changed();
    void load(scope);
    return outcome;
  }

  const connections = [
    server.OnEvent(`rpc.${RPC_ID}.`, { allServers: true }).Connect((event) => {
      const data = event.data;
      if (disposed || !event.type.endsWith(".updated") || !data || typeof data.revision !== "number") return;
      const scope = scopes.get(`${event.serverId}::${data.sessionID}`);
      if (!scope) return;
      const previous = scope.state;
      if (!apply(scope, data, true)) return;
      scope.status = "ready";
      const next = scope.state;
      // History only travels with getState, so re-read it when a form settles.
      if (scope.panelSeen && previous && (!next || (next.phase !== previous.phase && SETTLED.includes(next.phase)))) {
        scope.needsLoad = true;
      }
      changed();
      schedule();
    }),
    server.OnEvent("plugin.updated", { allServers: true }).Connect((event) => {
      for (const scope of scopes.values()) if (scope.serverId === event.serverId) scope.needsLoad = true;
      schedule();
    }),
    server.Connected.Connect((up) => {
      connected = up;
      if (up) for (const scope of scopes.values()) scope.needsLoad = true;
      changed();
      schedule();
    }),
  ];

  return {
    connected: () => connected,

    /**
     * Records that a view is showing a session. Safe to call while rendering.
     * @param {string} sessionId
     * @param {string} directory
     * @param {boolean} [panel]
     */
    observe(sessionId, directory, panel) {
      const scope = ensure(sessionId, directory);
      if (disposed) return scope;
      scope.seenAt = clock;
      if (panel) scope.panelSeen = true;
      if (scope.needsLoad || (!ticker && ticking(scope))) schedule();
      return scope;
    },

    /** Whole seconds left, or null without a countdown. @param {Scope} scope */
    remaining(scope) {
      return scope.deadline === null ? null : Math.max(0, Math.ceil((scope.deadline - Date.now()) / 1000));
    },

    /** @param {Scope} scope @param {string} formID @param {"gui" | "command"} reason */
    cancel(scope, formID, reason) {
      return command(scope, "cancel", { formID, sessionID: scope.sessionId, reason }, CANCEL_OUTCOMES);
    },

    /** @param {Scope} scope @param {string} formID @param {number} generation */
    replyNow(scope, formID, generation) {
      return command(scope, "replyNow", { sessionID: scope.sessionId, formID, generation }, REPLY_OUTCOMES);
    },

    /** Cancels for the routed session, reading its state first when needed. */
    async cancelRouted() {
      const routed = sessions.Routed();
      if (!routed || disposed) return null;
      const scope = ensure(routed.id, routed.directory);
      scope.seenAt = clock;
      if (!scope.state) await load(scope);
      if (disposed) return null;
      if (!scope.state) return scope.status === "unavailable" ? "unavailable" : "no_question";
      return command(scope, "cancel", { formID: scope.state.formID, sessionID: scope.sessionId, reason: "command" }, CANCEL_OUTCOMES);
    },

    /** @param {Scope} scope */
    retry(scope) {
      scope.status = "loading";
      scope.needsLoad = true;
      changed();
      schedule();
    },

    dispose() {
      disposed = true;
      for (const connection of connections) connection.Disconnect();
      if (pending) pending.cancel();
      pending = null;
      stopTicker();
      scopes.clear();
    },
  };
}

module.exports = {
  RPC_ID,
  METHODS,
  PHASES,
  CANCEL_OUTCOMES,
  REPLY_OUTCOMES,
  CONFIG_FIELDS,
  createStore,
};
