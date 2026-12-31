import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';

import OpencodeSmartQuestions, { SMART_QUESTIONS_RPC_DEFINITION } from '../dist/index.js';
import { setup } from '../dist/ui.js';
import { resetEngineRegistryForTests } from '../dist/engine.js';
import { resetHandoffTracking } from '../dist/handoff.js';
import { resetMeshStateForTests, isSessionWaitingOnUser } from '../dist/bridge.js';

test.beforeEach(() => {
  resetEngineRegistryForTests();
  resetHandoffTracking();
  resetMeshStateForTests();
});

function tempDirectory(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'sq-adapter-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  return directory;
}

const makeForm = (id = 'frm-1', sessionID = 'ses-1') => ({
  id,
  sessionID,
  fields: [
    {
      key: 'pick',
      type: 'string',
      options: [
        { value: 'a', label: 'Alpha [SQ:recommended]' },
        { value: 'b', label: 'Beta' },
      ],
    },
  ],
});

const snapshot = (phase, revision = 1, extra = {}) => ({
  engineID: 'srv',
  sessionID: 'ses-1',
  revision,
  state: {
    sessionID: 'ses-1',
    formID: 'frm-1',
    generation: 1,
    phase,
    timeoutMs: 5000,
    remainingMs: 5000,
    choices: [{ question: 'Pick', labels: ['Alpha'] }],
    decision: { status: 'auto', recommended: ['Alpha'] },
    ...extra,
  },
});

async function tuiHarness(t, { getState, cancel } = {}) {
  const directory = tempDirectory(t);
  const events = new Map();
  const keys = new Map();
  const calls = { getState: 0, cancel: [], replies: [], toasts: [] };
  let onUpdated;
  let renderedState;
  const rpc = {
    async getState(_input, options) {
      calls.getState++;
      return getState
        ? getState(calls.getState, options)
        : { owner: 'server', engineID: 'srv', sessions: [], history: [] };
    },
    async cancel(input) {
      calls.cancel.push(input);
      return cancel ? cancel(input, calls.cancel.length) : { outcome: 'cancelled' };
    },
    events: {
      on(_name, handler) {
        onUpdated = handler;
        return () => {
          if (onUpdated === handler) onUpdated = undefined;
        };
      },
    },
  };
  const dispose = await setup({
    location: { directory },
    options: { enabled: true, timeoutMs: 10, configDir: directory },
    client: { rpc: (definition) => (definition === undefined ? undefined : rpc) },
    data: {
      on(type, handler) {
        events.set(type, handler);
        return () => events.delete(type);
      },
      session: {
        get: (id) => ({ id, location: { directory } }),
        form: {
          async sync() {},
          list: () => [makeForm()],
          async reply(input) {
            calls.replies.push(input);
          },
          invalidate() {},
        },
      },
    },
    renderer: {
      keyInput: {
        on: (type, handler) => keys.set(type, handler),
        off: (type) => keys.delete(type),
      },
    },
    ui: {
      router: { current: () => ({ type: 'session', sessionID: 'ses-1' }) },
      slot(definition) {
        // Capture the state accessor without rendering OpenTUI elements.
        renderedState = definition;
        return () => {};
      },
      toast: { show: (toast) => calls.toasts.push(toast) },
    },
  });
  t.after(dispose);
  return {
    calls,
    events,
    keys,
    directory,
    dispose,
    slot: () => renderedState,
    push: (data) => onUpdated?.({ data, location: { directory } }),
    subscribed: () => onUpdated !== undefined,
    create: (form = makeForm()) =>
      events.get('form.created')({ data: { form }, location: { directory } }),
  };
}

for (const [name, emit, reason] of [
  ['keypress', (h) => h.keys.get('keypress')({ name: 'a' }), 'keypress'],
  ['paste', (h) => h.keys.get('paste')(), 'paste'],
]) {
  test(`server owner: ${name} cancels once over RPC and the TUI never replies`, async (t) => {
    const h = await tuiHarness(t);
    await h.create();
    h.push(snapshot('countdown'));
    emit(h);
    emit(h);
    await delay(40);
    assert.deepEqual(h.calls.cancel, [{ formID: 'frm-1', sessionID: 'ses-1', reason }]);
    assert.deepEqual(h.calls.replies, []);
  });
}

test('server owner: a key pressed before the first snapshot still cancels', async (t) => {
  const h = await tuiHarness(t);
  const created = h.create();
  h.keys.get('keypress')({ name: 'a' });
  await created;
  await delay(10);
  assert.equal(h.calls.cancel.length, 1);
  assert.deepEqual(h.calls.replies, []);
});

test('server owner: navigation keys and manual forms send no cancel', async (t) => {
  const h = await tuiHarness(t);
  h.push(snapshot('countdown'));
  h.keys.get('keypress')({ name: 'pageup' });
  h.push(snapshot('manual', 2));
  h.keys.get('keypress')({ name: 'a' });
  await delay(10);
  assert.deepEqual(h.calls.cancel, []);
});

test('server owner: cancel is retried twice, then reported', async (t) => {
  const h = await tuiHarness(t, {
    cancel: () => {
      throw new Error('offline');
    },
  });
  await delay(5);
  h.push(snapshot('countdown'));
  h.keys.get('keypress')({ name: 'a' });
  await delay(20);
  assert.equal(h.calls.cancel.length, 3);
  assert.match(h.calls.toasts[0].message, /not confirmed/);
  h.keys.get('keypress')({ name: 'b' });
  await delay(20);
  assert.equal(h.calls.cancel.length, 6, 'an unconfirmed cancel can be sent again');
});

test('server owner: too_late is surfaced', async (t) => {
  const h = await tuiHarness(t, { cancel: () => ({ outcome: 'too_late' }) });
  await delay(5);
  h.push(snapshot('countdown'));
  h.keys.get('keypress')({ name: 'a' });
  await delay(10);
  assert.match(h.calls.toasts[0].message, /Too late/);
});

test('server owner: stale revisions are ignored and a new engine resets state', async (t) => {
  const h = await tuiHarness(t);
  await delay(5);
  h.push(snapshot('countdown', 5));
  h.push(snapshot('manual', 4));
  h.keys.get('keypress')({ name: 'a' });
  await delay(5);
  assert.equal(h.calls.cancel.length, 1);
  h.push({ ...snapshot('countdown', 1, { formID: 'frm-2' }), engineID: 'srv-2' });
  h.keys.get('keypress')({ name: 'a' });
  await delay(5);
  assert.equal(h.calls.cancel.at(-1).formID, 'frm-2');
});

test('server owner: plugin.updated and reconnect refresh state', async (t) => {
  const h = await tuiHarness(t);
  await delay(5);
  await h.events.get('plugin.updated')({});
  await delay(5);
  await h.events.get('server.connected')({});
  await delay(5);
  assert.equal(h.calls.getState, 3);
});

test('unknown owner stays passive, then adopts the answer of a later probe', async (t) => {
  const h = await tuiHarness(t, {
    getState: (attempt) => {
      // The setup probe is shared with the first form.
      if (attempt <= 1) throw Object.assign(new Error('nope'), { _tag: 'rpc.unavailable' });
      return { owner: 'tui', engineID: 'legacy', sessions: [], history: [] };
    },
  });
  await h.create();
  await delay(40);
  assert.deepEqual(h.calls.replies, [], 'a failed probe must never start a local timer');
  await h.create(makeForm('frm-1'));
  await delay(40);
  assert.equal(h.calls.replies.length, 1);
});

const offline = () => {
  throw new Error('offline');
};

for (const [name, getState] of [
  ['failed', offline],
  ['still pending', () => new Promise(() => {})],
]) {
  test(`unknown owner (${name} probe): a keypress still sends cancel and reports failure`, async (t) => {
    const h = await tuiHarness(t, { getState, cancel: offline });
    void h.create();
    await delay(10);
    h.keys.get('keypress')({ name: 'a' });
    await delay(20);
    assert.equal(h.calls.cancel.length, 3);
    assert.deepEqual(h.calls.cancel[0], { formID: 'frm-1', sessionID: 'ses-1', reason: 'keypress' });
    assert.match(h.calls.toasts[0]?.message ?? '', /Cancel not confirmed — answer manually/);
    assert.deepEqual(h.calls.replies, []);
  });
}

test('unknown owner: a failed probe is not shared across locations', async (t) => {
  const h = await tuiHarness(t, {
    getState: (_attempt, options) =>
      options.location.directory === '/elsewhere'
        ? { owner: 'tui', engineID: 'legacy', sessions: [], history: [] }
        : new Promise(() => {}),
  });
  await delay(5);
  await h.events.get('form.created')({
    data: { form: makeForm() },
    location: { directory: '/elsewhere' },
  });
  await delay(20);
  assert.equal(h.calls.getState, 2);
});

test('unknown owner: an open form is re-probed with backoff and then tracked', async (t) => {
  const h = await tuiHarness(t, {
    getState: (attempt) =>
      attempt < 3 ? offline() : { owner: 'server', engineID: 'srv', sessions: [], history: [] },
  });
  await h.create();
  await delay(900);
  assert.equal(h.calls.getState, 3);
  h.keys.get('keypress')({ name: 'a' });
  await delay(10);
  assert.equal(h.calls.cancel.length, 1);
});

test('unknown owner: a form cancelled before the TUI turns out to own it never replies', async (t) => {
  const h = await tuiHarness(t, {
    getState: (attempt) =>
      attempt < 2 ? offline() : { owner: 'tui', engineID: 'legacy', sessions: [], history: [] },
    cancel: offline,
  });
  await h.create();
  h.keys.get('keypress')({ name: 'a' });
  await delay(450);
  assert.ok(h.calls.getState >= 2);
  assert.deepEqual(h.calls.replies, []);
});

test('unknown owner: a form left open is counted down once the TUI turns out to own it', async (t) => {
  const h = await tuiHarness(t, {
    getState: (attempt) =>
      attempt < 2 ? offline() : { owner: 'tui', engineID: 'legacy', sessions: [], history: [] },
  });
  await h.create();
  await delay(450);
  assert.equal(h.calls.replies.length, 1);
});

test('server owner: an update emitted while getState is in flight is not lost', async (t) => {
  let h;
  h = await tuiHarness(t, {
    getState: async () => {
      await delay(10);
      h.push(snapshot('countdown', 2));
      return { owner: 'server', engineID: 'srv', sessions: [], history: [] };
    },
  });
  await delay(30);
  h.keys.get('keypress')({ name: 'a' });
  await delay(10);
  assert.equal(h.calls.cancel.length, 1);
});

test('server owner: a refresh keeps the newer live revision over an older getState', async (t) => {
  let h;
  h = await tuiHarness(t, {
    getState: async (attempt) => {
      if (attempt === 1) return { owner: 'server', engineID: 'srv', sessions: [], history: [] };
      h.push(snapshot('manual', 3));
      return { owner: 'server', engineID: 'srv', sessions: [snapshot('countdown', 2)], history: [] };
    },
  });
  await delay(5);
  await h.events.get('server.connected')({});
  await delay(10);
  assert.ok(h.subscribed());
  h.keys.get('keypress')({ name: 'a' });
  await delay(10);
  assert.deepEqual(h.calls.cancel, []);
});

test('a TUI without an RPC client stays passive', async (t) => {
  const directory = tempDirectory(t);
  const events = new Map();
  const replies = [];
  const dispose = await setup({
    location: { directory },
    options: { enabled: true, timeoutMs: 1, configDir: directory },
    data: {
      on: (type, handler) => (events.set(type, handler), () => events.delete(type)),
      session: {
        get: (id) => ({ id }),
        form: {
          async sync() {},
          list: () => [makeForm()],
          async reply(input) {
            replies.push(input);
          },
          invalidate() {},
        },
      },
    },
    renderer: { keyInput: { on() {}, off() {} } },
    ui: { router: { current: () => ({ type: 'home' }) }, slot: () => () => {} },
  });
  t.after(dispose);
  await events.get('form.created')({ data: { form: makeForm() } });
  await delay(20);
  assert.deepEqual(replies, []);
});

function serverHarness(t, { registerError, withForm = true, timeoutMs = 20 } = {}) {
  const directory = tempDirectory(t);
  const state = {
    replies: [],
    prompts: [],
    emitted: [],
    handlers: null,
    pending: [],
    messages: [],
  };
  const queue = [];
  let wake;
  const context = {
    location: { directory },
    options: { enabled: true, timeoutMs, configDir: directory },
    rpc: {
      async register(definition, handlers) {
        if (definition.id === SMART_QUESTIONS_RPC_DEFINITION.id) {
          if (registerError) throw registerError;
          state.handlers = handlers;
        }
        return {
          async dispose() {},
          events: {
            async emit(name, data) {
              state.emitted.push({ name, data });
            },
          },
        };
      },
    },
    session: {
      async get({ sessionID }) {
        return { id: sessionID, location: { directory } };
      },
      async hook() {
        return { async dispose() {} };
      },
      async context() {
        return state.messages;
      },
      async synthetic(input) {
        state.prompts.push(input);
      },
      ...(withForm
        ? {
            form: {
              async list({ sessionID }) {
                return state.pending.filter((form) => form.sessionID === sessionID);
              },
              async reply(input) {
                state.replies.push(input);
              },
            },
          }
        : {}),
    },
    event: {
      subscribe({ signal }) {
        return (async function* () {
          while (!signal.aborted) {
            while (queue.length) yield queue.shift();
            await new Promise((resolve) => {
              wake = resolve;
              signal.addEventListener('abort', resolve, { once: true });
            });
          }
        })();
      },
    },
  };
  return {
    state,
    context,
    directory,
    async start() {
      const dispose = await OpencodeSmartQuestions.setup(context);
      t.after(() => dispose());
      return dispose;
    },
    async publish(type, data) {
      queue.push({ type, data, location: { directory } });
      wake?.();
      await delay(5);
    },
    async ask(form = makeForm()) {
      state.pending.push(form);
      await this.publish('form.created', { form });
    },
  };
}

test('server plugin answers with no TUI attached and serves the RPC contract', async (t) => {
  const h = serverHarness(t);
  await h.start();
  await h.ask();
  const before = await h.state.handlers.getState({ sessionID: 'ses-1', historyLimit: 10 });
  assert.equal(before.owner, 'server');
  assert.equal(before.sessions[0].state.phase, 'countdown');
  assert.equal(before.history[0].status, 'auto');
  assert.deepEqual((await h.state.handlers.getState({})).history, []);
  assert.equal(isSessionWaitingOnUser('ses-1'), true);
  await delay(300);
  assert.deepEqual(h.state.replies, [
    { sessionID: 'ses-1', formID: 'frm-1', answer: { pick: 'a' } },
  ]);
  assert.equal(isSessionWaitingOnUser('ses-1'), false, 'server mode has a single lease writer');
  assert.ok(h.state.emitted.every((event) => event.name === 'updated'));
  assert.equal(h.state.emitted.at(-1).data.state.phase, 'replied');
  assert.equal((await h.state.handlers.getConfig({})).timeoutMs, 20);
});

test('server plugin: RPC cancel and replyNow', async (t) => {
  const h = serverHarness(t, { timeoutMs: 60_000 });
  await h.start();
  await h.ask();
  assert.deepEqual(
    await h.state.handlers.cancel({ formID: 'frm-1', reason: 'gui' }),
    { outcome: 'cancelled' }
  );
  await h.ask(makeForm('frm-2', 'ses-2'));
  const { sessions } = await h.state.handlers.getState({ sessionID: 'ses-2' });
  const { generation } = sessions[0].state;
  const input = { sessionID: 'ses-2', formID: 'frm-2', generation };
  assert.deepEqual(await h.state.handlers.replyNow({ ...input, generation: generation + 1 }), {
    outcome: 'stale_generation',
  });
  assert.deepEqual(await h.state.handlers.replyNow(input), { outcome: 'replied' });
  assert.equal(h.state.replies.length, 1);
});

test('server plugin: settlement is not blocked by a slow evaluation', async (t) => {
  const h = serverHarness(t);
  h.context.session.context = () => new Promise(() => {});
  await h.start();
  await h.ask();
  await h.publish('form.replied', { formID: 'frm-1', sessionID: 'ses-1' });
  const { sessions } = await h.state.handlers.getState({ sessionID: 'ses-1' });
  assert.equal(sessions[0].state, null);
});

test('server plugin: no cancel channel means no auto-answer', async (t) => {
  const errors = [];
  t.mock.method(console, 'error', (message) => errors.push(message));
  const h = serverHarness(t, { registerError: new Error('SECRET register failure') });
  await h.start();
  await h.ask();
  await delay(320);
  assert.deepEqual(h.state.replies, []);
  assert.match(errors.join('\n'), /auto-answer is off/);
  assert.doesNotMatch(errors.join('\n'), /SECRET/);
});

test('server plugin without ctx.session.form reports the TUI as owner', async (t) => {
  const h = serverHarness(t, { withForm: false });
  await h.start();
  await h.ask();
  const result = await h.state.handlers.getState({ historyLimit: 5 });
  assert.equal(result.owner, 'tui');
  assert.deepEqual(result.sessions, []);
  assert.deepEqual(result.history, []);
  assert.deepEqual(await h.state.handlers.cancel({ formID: 'frm-1', reason: 'gui' }), {
    outcome: 'not_found',
  });
});

test('server plugin reconciles pending forms on listed sessions', async (t) => {
  const h = serverHarness(t, { timeoutMs: 60_000 });
  const listed = [];
  h.context.session.list = async (input) => {
    listed.push(input);
    return { data: [{ id: 'ses-old' }], cursor: {} };
  };
  h.state.pending.push(makeForm('frm-old', 'ses-old'));
  await h.start();
  await delay(10);
  const { sessions } = await h.state.handlers.getState({ sessionID: 'ses-old' });
  assert.equal(sessions[0]?.state.phase, 'countdown');
  assert.deepEqual(listed[0], { limit: 100, order: 'desc', directory: h.directory });
});

test('two directories: getState, history and cancel stay isolated', async (t) => {
  const a = serverHarness(t, { timeoutMs: 60_000 });
  const b = serverHarness(t, { timeoutMs: 60_000 });
  await a.start();
  await b.start();
  await a.ask(makeForm('frm-a', 'ses-dir-a'));
  await b.ask(makeForm('frm-b', 'ses-dir-b'));
  const state = await b.state.handlers.getState({ historyLimit: 50 });
  assert.deepEqual(state.sessions.map((s) => s.sessionID), ['ses-dir-b']);
  assert.deepEqual(state.history.map((d) => d.formID), ['frm-b']);
  assert.deepEqual(await b.state.handlers.cancel({ formID: 'frm-a', reason: 'gui' }), {
    outcome: 'not_found',
  });
});

test('server plugin treats subagents of automation runs as ineligible', async (t) => {
  const h = serverHarness(t, { timeoutMs: 60_000 });
  h.context.options.includeSubagents = true;
  const parents = { 'ses-child': 'ses-mid', 'ses-mid': 'ses_aut_run', 'ses-ok': 'ses-root' };
  h.context.session.get = async ({ sessionID }) => ({
    id: sessionID,
    parentID: parents[sessionID],
    location: { directory: h.directory },
  });
  const hooks = {};
  h.context.session.hook = async (name, handler) => {
    hooks[name] = handler;
    return { async dispose() {} };
  };
  await h.start();
  for (const [sessionID, expected] of [
    ['ses-child', 0],
    ['ses-ok', 1],
  ]) {
    const event = { sessionID, system: [], messages: [] };
    await hooks.context(event);
    assert.equal(event.system.length, expected, sessionID);
  }
});

test('the package root exports the RPC contract beside the existing exports', async () => {
  const root = await import('../dist/index.js');
  assert.equal(root.default, OpencodeSmartQuestions);
  assert.equal(root.SMART_QUESTIONS_RPC_DEFINITION.id, SMART_QUESTIONS_RPC_DEFINITION.id);
  for (const name of ['classifyV2Form', 'resolveSmartQuestionConfig', 'OpencodeSmartQuestions']) {
    assert.ok(root[name], name);
  }
});
