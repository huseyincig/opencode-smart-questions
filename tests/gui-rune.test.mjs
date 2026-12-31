import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const gui = path.join(root, 'gui');
const read = (...parts) => readFileSync(path.join(root, ...parts), 'utf8');
const json = (...parts) => JSON.parse(read(...parts));

const rpcSource = read('src', 'rpc.ts');
const rpcModule = await import(
  `data:text/javascript,${encodeURIComponent(
    ts.transpileModule(rpcSource, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText,
  )}`
);
const RPC = rpcModule.SMART_QUESTIONS_RPC_DEFINITION;

function validate(schema, value, at = '$') {
  if (schema.anyOf) {
    const errors = schema.anyOf.map((s) => validate(s, value, at));
    return errors.some((e) => e.length === 0) ? [] : errors.flat();
  }
  const type = Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value;
  const wanted = schema.type === 'integer' ? 'number' : schema.type;
  if (wanted && type !== wanted) return [`${at}: expected ${schema.type}, got ${type}`];
  const errors = [];
  if (schema.type === 'integer' && !Number.isInteger(value)) errors.push(`${at}: not an integer`);
  if (schema.enum && !schema.enum.includes(value)) errors.push(`${at}: ${value} not in enum`);
  if (schema.pattern && !new RegExp(schema.pattern).test(value)) errors.push(`${at}: pattern mismatch`);
  if (type === 'array') {
    if (schema.uniqueItems && new Set(value).size !== value.length) errors.push(`${at}: duplicate items`);
    if (schema.items) value.forEach((v, i) => errors.push(...validate(schema.items, v, `${at}[${i}]`)));
  }
  if (type === 'object') {
    for (const key of schema.required ?? []) if (!(key in value)) errors.push(`${at}: missing ${key}`);
    for (const [key, v] of Object.entries(value)) {
      if (schema.properties?.[key]) errors.push(...validate(schema.properties[key], v, `${at}.${key}`));
      else if (schema.additionalProperties === false) errors.push(`${at}: unknown ${key}`);
    }
  }
  return errors;
}

function manifest() {
  const out = {};
  for (const line of read('gui', 'plugin.toml').split('\n')) {
    if (!line.trim() || line.startsWith('#')) continue;
    const match = /^([a-z_]+)\s*=\s*(.+)$/.exec(line.trim());
    assert.ok(match, `unparsed manifest line: ${line}`);
    out[match[1]] = JSON.parse(match[2]);
  }
  return out;
}

const guiFiles = (dir = gui) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? guiFiles(path.join(dir, entry.name)) : [path.join(dir, entry.name)],
  );

// ---------------------------------------------------------------- Rune host mock

const flush = async () => {
  for (let i = 0; i < 8; i++) await new Promise((resolve) => setImmediate(resolve));
};

function createClock() {
  const owner = new AsyncLocalStorage();
  const timers = new Set();
  const clock = {
    ms: 1_000_000,
    timers,
    waits: [],
    task: {
      spawn(callback, ...args) {
        const handle = { cancelled: false, cancel: () => clock.task.cancel(handle) };
        owner.run(handle, () => callback(...args));
        return handle;
      },
      wait(seconds = 0) {
        clock.waits.push(seconds);
        return new Promise((resolve) => {
          timers.add({ at: clock.ms + seconds * 1000, owner: owner.getStore(), run: () => resolve(seconds) });
        });
      },
      delay(seconds, callback, ...args) {
        const handle = { cancelled: false, cancel: () => clock.task.cancel(handle) };
        timers.add({ at: clock.ms + seconds * 1000, owner: handle, run: () => clock.task.spawn(callback, ...args) });
        return handle;
      },
      cancel(handle) {
        handle.cancelled = true;
        for (const timer of timers) if (timer.owner === handle) timers.delete(timer);
      },
    },
    async advance(ms) {
      const end = clock.ms + ms;
      await flush();
      for (;;) {
        const next = [...timers].filter((t) => t.at <= end).sort((a, b) => a.at - b.at)[0];
        if (!next) break;
        timers.delete(next);
        clock.ms = Math.max(clock.ms, next.at);
        next.run();
        await flush();
      }
      clock.ms = end;
    },
  };
  return clock;
}

function createSignal() {
  const listeners = new Set();
  return {
    listeners,
    version: 0,
    Connect(callback) {
      listeners.add(callback);
      return {
        Connected: true,
        Disconnect: () => listeners.delete(callback),
      };
    },
    Fire(...args) {
      this.version++;
      // Copy first: a listener may disconnect while the signal is firing.
      Array.from(listeners).forEach((listener) => listener(...args));
    },
  };
}

const uiMock = Object.fromEntries(
  ['row', 'col', 'box'].map((type) => [type, (props, children = []) => ({ type, props, children })]),
);
uiMock.text = (content, props = {}) => ({ type: 'text', props: { ...props, content }, children: [] });
for (const type of ['button', 'badge', 'progressBar', 'loader', 'divider', 'spacer', 'icon'])
  uiMock[type] = (props = {}) => ({ type, props, children: [] });

function loadPlugin(clock) {
  const cache = new Map();
  const load = (file) => {
    if (cache.has(file)) return cache.get(file).exports;
    const module = { exports: {} };
    cache.set(file, module);
    const require = (id) => {
      if (id === '@opencode/plugin') return { defineWindow: (setup) => ({ setup }) };
      if (id === '@opencode/ui') return uiMock;
      assert.match(id, /^\.\.?\//, `unexpected module ${id}`);
      const target = path.resolve(path.dirname(file), id);
      return load(target.endsWith('.js') ? target : `${target}.js`);
    };
    const wrapper = vm.runInThisContext(
      `(function (require, module, exports, task, Date) {${readFileSync(file, 'utf8')}\n})`,
      { filename: file },
    );
    wrapper(require, module, module.exports, clock.task, { now: () => clock.ms });
    return module.exports;
  };
  return load;
}

const ENGINE = 'engine-a';
const CONFIG = {
  enabled: true,
  timeoutMs: 30000,
  includeSubagents: false,
  unclassifiedQuestionPolicy: 'remediate',
  unsupportedFieldPolicy: 'manual',
  guidanceMode: 'auto',
  maxUnclassifiedRemediations: 1,
  fallbackToFirstOption: false,
  fallbackOnManual: false,
  recommendedMarkerCount: 3,
  manualMarkerCount: 2,
  manualPatternCount: 0,
};

const form = (phase = 'countdown', extra = {}) => ({
  sessionID: 's1',
  formID: 'f1',
  generation: 1,
  phase,
  title: 'Which database?',
  choices: [{ question: 'Database', labels: ['SQLite'], description: 'Local file' }],
  decision: { status: 'auto', recommended: ['SQLite'] },
  ...(phase === 'countdown' ? { timeoutMs: 30000, remainingMs: 24000, deadlineAt: 5 } : {}),
  ...extra,
});

const snapshot = (state, revision = 1, engineID = ENGINE, sessionID = 's1') => ({
  engineID,
  sessionID,
  revision,
  state,
});

const stateOutput = (snap, extra = {}) => ({
  owner: 'server',
  engineID: snap?.engineID ?? ENGINE,
  sessions: snap ? [snap] : [],
  history: [],
  ...extra,
});

const ok = (output) => ({ ok: true, status: 200, json: { output }, text: '' });
const deferred = () => {
  let resolve;
  const promise = new Promise((r) => (resolve = r));
  return { promise, resolve };
};

async function host({ state = form(), locale = {}, routed = 's1', serverId = 'local' } = {}) {
  const clock = createClock();
  const server = {
    current: state === null ? null : snapshot(state),
    history: [],
    owner: 'server',
    calls: [],
    overrides: {},
    events: {},
    Connected: createSignal(),
    OnEvent(prefix, options) {
      server.eventOptions = options;
      return (server.events[prefix] ??= createSignal());
    },
    async RpcAsync(rpcId, method, input, options) {
      assert.equal(rpcId, RPC.id);
      assert.deepEqual(validate(RPC.methods[method].input, input), [], `${method} input`);
      server.calls.push({ method, input, options });
      if (server.overrides[method]) return server.overrides[method](input);
      const output = {
        getState: () => stateOutput(server.current, { history: server.history, owner: server.owner }),
        getConfig: () => CONFIG,
        cancel: () => ({ outcome: 'cancelled' }),
        replyNow: () => ({ outcome: 'replied' }),
      }[method]();
      assert.deepEqual(validate(RPC.methods[method].output, output), [], `${method} output`);
      return ok(output);
    },
  };
  const env = {
    clock,
    server,
    routed: routed && { id: routed, serverId, directory: '/work' },
    pills: [],
    panels: [],
    commands: [],
    toasts: [],
    opened: [],
    refreshes: 0,
    count: (method) => server.calls.filter((c) => c.method === method).length,
  };
  const services = {
    Server: server,
    Sessions: {
      Routed: () => env.routed || null,
      Get: (id) => ({ id, serverId, directory: '/work' }),
    },
    Layout: { OpenPanel: (id) => env.opened.push(id) },
    Toast: { Show: (spec) => env.toasts.push(spec) },
    I18n: {
      Has: (key) => key in locale,
      T: (key, args) => (locale[key] ?? key).replace(/\{\{(\w+)\}\}/g, (_, n) => args?.[n] ?? ''),
      Date: (ms) => `t${ms}`,
    },
  };
  const Disposing = createSignal();
  env.signals = [];
  const contribution = () => ({ Refresh: () => env.refreshes++, Withdraw() {} });
  const ctx = {
    GetService: (name) => {
      assert.ok(services[name], `unexpected service ${name}`);
      return services[name];
    },
    CreateSignal: () => {
      const signal = createSignal();
      env.signals.push(signal);
      return signal;
    },
    AddComposerPill: (spec) => (env.pills.push(spec), contribution()),
    AddPanel: (spec) => (env.panels.push(spec), contribution()),
    AddCommand: (spec) => (env.commands.push(spec), contribution()),
    Disposing,
  };
  env.dispose = () => Disposing.Fire('reload');
  loadPlugin(clock)(path.join(gui, manifest().entry)).setup(ctx);

  const props = { sessionId: 's1', directory: '/work' };
  env.show = () => env.pills[0].show(props);
  env.menu = () => env.pills[0].renderMenu({}, props);
  env.panel = (width = 500) => env.panels[0].render({}, { ...props, width, height: 600, active: true, placement: 'side' });
  env.open = async () => {
    env.show();
    env.panel();
    await clock.advance(0);
  };
  env.emit = async (snap, from = serverId) => {
    server.events['rpc.opencode-smart-questions.'].Fire({
      type: 'rpc.opencode-smart-questions.updated',
      data: snap,
      serverId: from,
    });
    await clock.advance(0);
  };
  return env;
}

function nodes(node, out = []) {
  if (!node) return out;
  out.push(node);
  for (const child of node.children ?? []) nodes(child, out);
  return out;
}
const texts = (tree) =>
  nodes(tree)
    .flatMap((n) => [n.props?.content, n.props?.text])
    .filter((v) => v !== undefined && v !== null)
    .join('\n');
const button = (tree, key) => nodes(tree).find((n) => n.type === 'button' && n.props.key === key);
const press = async (env, tree, key) => {
  const node = button(tree, key);
  assert.ok(node, `button ${key}`);
  assert.ok(!node.props.disabled, `button ${key} disabled`);
  node.props.onPress({ kind: 'press' });
  await env.clock.advance(0);
};

// ---------------------------------------------------------------- manifest, contract, locales

test('manifest satisfies the installed contract schema and matches the package', () => {
  const data = manifest();
  const schema = json('node_modules/@opencode/plugin/gui-experimental/plugin.schema.json');
  assert.deepEqual(validate(schema, data), []);
  assert.equal(data.contract, '1.23');
  assert.equal(data.version, json('package.json').version);
  assert.deepEqual(data.capabilities, ['server-rpc']);
  assert.ok(existsSync(path.join(gui, data.entry)));
  assert.equal(json('package.json').exports['./gui-experimental'], './gui/plugin.toml');
});

test('store constants match src/rpc.ts', async () => {
  const store = loadPlugin(createClock())(path.join(gui, 'lib', 'store.js'));
  const union = (name) =>
    [...new RegExp(`export type ${name} =([^;]+);`).exec(rpcSource)[1].matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
  assert.equal(store.RPC_ID, RPC.id);
  assert.deepEqual([...store.METHODS], Object.keys(RPC.methods));
  assert.deepEqual([...store.PHASES], union('FormPhase'));
  assert.deepEqual([...store.CANCEL_OUTCOMES], union('CancelOutcome'));
  assert.deepEqual([...store.REPLY_OUTCOMES], union('ReplyOutcome'));
  assert.deepEqual([...store.CONFIG_FIELDS], RPC.methods.getConfig.output.required);
  for (const reason of ['gui', 'command']) assert.ok(union('CancelReason').includes(reason));
});

test('EN and TR catalogs are flat, complete and identical in keys and placeholders', () => {
  const en = json('gui/locales/en.json');
  const tr = json('gui/locales/tr.json');
  assert.deepEqual(Object.keys(tr).sort(), Object.keys(en).sort());
  const slots = (s) => (s.match(/\{\{\w+\}\}/g) ?? []).sort();
  for (const [key, value] of Object.entries(en)) {
    assert.equal(typeof value, 'string');
    assert.ok(tr[key].trim(), key);
    assert.deepEqual(slots(tr[key]), slots(value), key);
  }
  const strings = loadPlugin(createClock())(path.join(gui, 'lib', 'strings.js'));
  assert.deepEqual(strings.EN, en);
  const store = loadPlugin(createClock())(path.join(gui, 'lib', 'store.js'));
  for (const phase of store.PHASES) assert.ok(en[`phase.${phase}`], phase);
  for (const outcome of [...store.CANCEL_OUTCOMES, ...store.REPLY_OUTCOMES, 'unavailable', 'no_question'])
    assert.ok(en[`outcome.${outcome}`], outcome);
  for (const field of store.CONFIG_FIELDS) assert.ok(en[`config.${field}`], field);
});

test('strings fall back to English when I18n is missing, lacks a key or throws', () => {
  const { createStrings } = loadPlugin(createClock())(path.join(gui, 'lib', 'strings.js'));
  assert.equal(createStrings(null)('pill.countdown', { time: '0:24' }), 'Auto-answer in 0:24');
  const broken = createStrings({
    Has: () => {
      throw new Error('no');
    },
  });
  assert.equal(broken('action.cancel'), 'Cancel');
});

test('gui/** uses only Rune modules, semantic tokens and no DOM or Node APIs', () => {
  for (const file of guiFiles()) {
    const source = readFileSync(file, 'utf8');
    if (!file.endsWith('.js')) continue;
    assert.doesNotMatch(source, /^\s*import\s|\bimport\(/m, file);
    for (const [, id] of source.matchAll(/require\(\s*['"]([^'"]+)['"]\s*\)/g))
      assert.match(id, /^(@opencode\/(plugin|ui)|\.\.?\/[\w./-]+)$/, `${file}: ${id}`);
    assert.doesNotMatch(source, /\b(document|window|process|Buffer|__dirname)\s*\./, file);
    assert.doesNotMatch(source, /#[0-9a-fA-F]{3,8}\b|\bhex\(/, file);
  }
});

// ---------------------------------------------------------------- behaviour

test('setup registers pill, panel and the unbound cancel command without calling RPC', async () => {
  const env = await host();
  assert.equal(env.pills.length, 1);
  assert.equal(env.panels[0].id, 'details');
  assert.equal(env.panels[0].mobile.kind, 'drawer');
  assert.equal(env.commands[0].id, 'cancel');
  assert.equal(env.commands[0].requiresSession, true);
  assert.equal(env.commands[0].bind, undefined);
  await env.clock.advance(5000);
  assert.equal(env.server.calls.length, 0);
});

test('show and render never call RPC synchronously and load only once', async () => {
  const env = await host();
  assert.equal(env.show(), null);
  env.panel();
  assert.equal(env.server.calls.length, 0);
  await env.clock.advance(0);
  env.show();
  env.panel();
  await env.clock.advance(0);
  assert.equal(env.count('getState'), 1);
  assert.equal(env.count('getConfig'), 1);
  assert.deepEqual(env.server.calls[0].input, { sessionID: 's1', historyLimit: 20 });
  assert.equal(env.server.calls[0].options.server, 'local');
  assert.equal(env.server.calls[0].options.directory, '/work');
  assert.deepEqual(env.server.eventOptions, { allServers: true });
});

test('countdown uses remainingMs, ticks once a second and tolerates server clock skew', async () => {
  const env = await host();
  await env.open();
  assert.equal(env.show().label, 'Auto-answer in 0:24');
  assert.equal(env.show().tone, 'accent');
  await env.clock.advance(3000);
  assert.equal(env.show().label, 'Auto-answer in 0:21');
  assert.deepEqual([...new Set(env.clock.waits)], [1]);
  assert.equal(env.clock.timers.size, 1);
  const bar = nodes(env.panel()).find((n) => n.type === 'progressBar');
  assert.equal(bar.props.value, 21);
  assert.equal(bar.props.max, 30);
});

test('Turkish catalog drives the pill label', async () => {
  const env = await host({ locale: json('gui/locales/tr.json') });
  await env.open();
  assert.equal(env.show().label, 'Otomatik yanıt 0:24');
});

test('ticker stops as soon as the countdown settles or the session is no longer visible', async () => {
  const env = await host();
  await env.open();
  await env.emit(snapshot(form('cancelled', { cancelReason: 'gui' }), 2));
  assert.equal(env.clock.timers.size, 0);

  await env.emit(snapshot(form('countdown', { generation: 2 }), 3));
  assert.equal(env.clock.timers.size, 1);
  env.routed = null;
  await env.clock.advance(5000);
  assert.equal(env.clock.timers.size, 0);
  env.show();
  await env.clock.advance(1000);
  assert.equal(env.clock.timers.size, 1);
});

test('a countdown 2s past zero refreshes exactly once and then stops ticking', async () => {
  const env = await host({ state: form('countdown', { remainingMs: 1000 }) });
  await env.open();
  env.server.overrides.getState = async () => ok(stateOutput(snapshot(form('countdown', { remainingMs: 0 }))));
  await env.clock.advance(2000);
  assert.equal(env.count('getState'), 1);
  await env.clock.advance(20000);
  assert.equal(env.count('getState'), 2);
  assert.equal(env.clock.timers.size, 0);
});

test('events are filtered by engineID, revision, session and server', async () => {
  const env = await host({ state: form('manual') });
  env.server.current = snapshot(form('manual'), 5);
  await env.open();
  await env.emit(snapshot(form('error'), 4));
  assert.equal(env.show().tone, 'warning');
  await env.emit(snapshot(form('error'), 9, ENGINE, 'other'));
  await env.emit(snapshot(form('error'), 9), 'remote');
  assert.equal(env.show().tone, 'warning');
  await env.emit(snapshot(form('error'), 1, 'engine-b'));
  assert.equal(env.show().tone, 'danger');
  await env.emit(snapshot(form('manual'), 99));
  assert.equal(env.show().tone, 'danger', 'retired engine must not return');
});

test('a duplicate event does not extend the local deadline', async () => {
  const env = await host();
  await env.open();
  await env.clock.advance(4000);
  await env.emit(snapshot(form(), 1));
  assert.equal(env.show().label, 'Auto-answer in 0:20');
});

test('a superseded getState response is discarded', async () => {
  const env = await host({ state: form('evaluating') });
  const slow = deferred();
  env.server.overrides.getState = () => slow.promise;
  await env.open();
  delete env.server.overrides.getState;
  env.server.current = snapshot(form('manual'), 3);
  env.server.Connected.Fire(true);
  await env.clock.advance(0);
  assert.equal(env.show().tone, 'warning');
  slow.resolve(ok(stateOutput(snapshot(form('error'), 50))));
  await env.clock.advance(0);
  assert.equal(env.show().tone, 'warning');
});

test('an event newer than an in-flight getState wins', async () => {
  const env = await host({ state: null });
  const slow = deferred();
  env.server.overrides.getState = () => slow.promise;
  await env.open();
  await env.emit(snapshot(form('manual'), 2));
  slow.resolve(ok(stateOutput(null)));
  await env.clock.advance(0);
  assert.equal(env.show().tone, 'warning');
});

test('reconnect and plugin.updated refresh; nothing polls', async () => {
  const env = await host({ state: form('manual') });
  await env.open();
  await env.clock.advance(120000);
  assert.equal(env.count('getState'), 1);
  env.server.Connected.Fire(false);
  assert.match(texts(env.panel()), /Connection lost/);
  env.server.Connected.Fire(true);
  await env.clock.advance(0);
  assert.equal(env.count('getState'), 2);
  env.server.events['plugin.updated'].Fire({ type: 'plugin.updated', data: {}, serverId: 'local' });
  await env.clock.advance(0);
  assert.equal(env.count('getState'), 3);
});

const PILL = {
  evaluating: [undefined, /Evaluating/],
  countdown: ['accent', /0:24/],
  submitting: ['accent', /Submitting/],
  manual: ['warning', /manual/i],
  unclassified: ['accent', /unclassified/i],
  cancelled: [undefined, /cancelled/i],
  replied: null,
  error: ['danger', /failed/i],
};

for (const [phase, expected] of Object.entries(PILL)) {
  test(`renders phase ${phase}`, async () => {
    const env = await host({ state: form(phase) });
    await env.open();
    const pill = env.show();
    if (!expected) assert.equal(pill, null);
    else {
      assert.equal(pill.tone, expected[0]);
      assert.equal('tone' in pill, expected[0] !== undefined);
      assert.match(pill.label, expected[1]);
    }
    const panel = env.panel();
    const badge = nodes(panel).find((n) => n.type === 'badge' && n.props.key === 'phase');
    assert.ok(badge.props.text);
    assert.match(texts(panel), /Which database\?/);
    assert.match(texts(panel), /SQLite/);
    assert.equal(Boolean(button(panel, 'reply')), phase === 'countdown');
    assert.equal(Boolean(button(panel, 'cancel')), ['evaluating', 'countdown', 'submitting'].includes(phase));
    assert.equal(env.clock.timers.size, phase === 'countdown' ? 1 : 0);
  });
}

test('renders loading, empty, history and config states', async () => {
  const env = await host({ state: null });
  assert.match(texts(env.panel()), /Loading/);
  env.server.history = [
    { formID: 'f0', sessionID: 's1', status: 'auto', reasonCode: 'recommended', timestamp: 7 },
    { formID: 'fx', sessionID: 'other', status: 'foreign', timestamp: 8 },
  ];
  await env.clock.advance(0);
  const panel = env.panel();
  assert.equal(env.show(), null);
  assert.match(texts(panel), /No active question/);
  assert.match(texts(panel), /recommended/);
  assert.doesNotMatch(texts(panel), /foreign/);
  assert.match(texts(panel), /Countdown: 30 s/);
  assert.match(texts(panel), /Include subagents: No/);
});

test('an unavailable server is reported, not polled, and can be retried', async () => {
  const env = await host();
  env.server.overrides.getState = async () => ({ ok: false, status: 404, text: 'rpc.unavailable' });
  env.server.overrides.getConfig = env.server.overrides.getState;
  await env.open();
  assert.equal(env.show(), null);
  const panel = env.panel();
  assert.match(texts(panel), /not reachable/);
  assert.doesNotMatch(texts(panel), /No active question/);
  await env.clock.advance(60000);
  assert.equal(env.count('getState'), 1);
  delete env.server.overrides.getState;
  delete env.server.overrides.getConfig;
  await press(env, panel, 'retry');
  assert.match(texts(env.panel()), /Which database\?/);
});

test('a rejected transport promise is treated as unavailable', async () => {
  const env = await host();
  env.server.overrides.getState = () => Promise.reject(new Error('socket'));
  await env.open();
  assert.match(texts(env.panel()), /not reachable/);
});

test('a TUI-owned engine is stated honestly', async () => {
  const env = await host({ state: null });
  env.server.owner = 'tui';
  await env.open();
  assert.match(texts(env.panel()), /terminal UI/);
});

for (const [method, key, input] of [
  ['cancel', 'cancel', { formID: 'f1', sessionID: 's1', reason: 'gui' }],
  ['replyNow', 'reply', { sessionID: 's1', formID: 'f1', generation: 1 }],
]) {
  test(`${method} disables both buttons while in flight and cannot be double-submitted`, async () => {
    const env = await host();
    await env.open();
    const slow = deferred();
    env.server.overrides[method] = () => slow.promise;
    const panel = env.panel();
    await press(env, panel, key);
    button(panel, key).props.onPress({ kind: 'press' });
    await env.clock.advance(0);
    assert.equal(env.count(method), 1);
    assert.deepEqual(env.server.calls.at(-1).input, input);
    for (const tree of [env.panel(), env.menu()]) {
      assert.equal(button(tree, 'cancel').props.disabled, true);
      assert.equal(button(tree, 'reply').props.disabled, true);
    }
    slow.resolve(ok({ outcome: method === 'cancel' ? 'cancelled' : 'replied' }));
    await env.clock.advance(0);
    assert.equal(button(env.panel(), 'cancel').props.disabled, false);
    assert.equal(env.count('getState'), 2);
  });
}

for (const [method, key, outcome, expected] of [
  ['cancel', 'cancel', 'too_late', /Too late/],
  ['cancel', 'cancel', 'already_cancelled', /already cancelled/i],
  ['replyNow', 'reply', 'stale_generation', /countdown changed/i],
  ['replyNow', 'reply', 'not_pending', /no longer pending/i],
  ['replyNow', 'reply', 'not_eligible', /not eligible/i],
  ['replyNow', 'reply', 'failed', /did not go through/i],
]) {
  test(`${method} reports ${outcome} honestly`, async () => {
    const env = await host();
    await env.open();
    env.server.overrides[method] = async () => ok({ outcome });
    await press(env, env.panel(), key);
    assert.match(texts(env.panel()), expected);
  });
}

test('an outcome banner is dropped when a different form arrives', async () => {
  const env = await host();
  await env.open();
  env.server.overrides.cancel = async () => ok({ outcome: 'too_late' });
  await press(env, env.panel(), 'cancel');
  await env.emit(snapshot(form('countdown', { formID: 'f2' }), 2));
  assert.doesNotMatch(texts(env.panel()), /Too late/);
});

test('a button from an older render acts on the form the user saw', async () => {
  const env = await host();
  await env.open();
  const old = env.panel();
  await env.emit(snapshot(form('countdown', { formID: 'f2', generation: 4 }), 2));
  await press(env, old, 'reply');
  assert.deepEqual(env.server.calls.find((c) => c.method === 'replyNow').input, {
    sessionID: 's1',
    formID: 'f1',
    generation: 1,
  });
});

test('pill menu previews the choice, toasts the outcome and opens the panel', async () => {
  const env = await host();
  await env.open();
  assert.match(texts(env.menu()), /SQLite/);
  await press(env, env.menu(), 'details');
  assert.deepEqual(env.opened, ['details']);
  await press(env, env.menu(), 'cancel');
  assert.equal(env.toasts.length, 1);
});

test('the cancel command loads state if needed and sends reason "command"', async () => {
  const env = await host();
  await env.commands[0].run();
  await env.clock.advance(0);
  assert.deepEqual(env.server.calls.find((c) => c.method === 'cancel').input, {
    formID: 'f1',
    sessionID: 's1',
    reason: 'command',
  });
  assert.match(env.toasts[0].title, /cancelled/i);
});

test('the cancel command says so when there is nothing to cancel', async () => {
  const env = await host({ state: null });
  await env.commands[0].run();
  assert.equal(env.count('cancel'), 0);
  assert.match(env.toasts[0].title, /No active question/);
});

test('Disposing releases listeners and timers and ignores late responses', async () => {
  const env = await host();
  await env.open();
  const slow = deferred();
  env.server.overrides.cancel = () => slow.promise;
  await press(env, env.menu(), 'cancel');
  env.server.Connected.Fire(true);
  const before = env.server.calls.length;
  env.dispose();
  await env.clock.advance(0);
  assert.equal(env.clock.timers.size, 0);
  for (const signal of [env.server.Connected, ...Object.values(env.server.events)])
    assert.equal(signal.listeners.size, 0);
  const refreshes = env.refreshes;
  slow.resolve(ok({ outcome: 'cancelled' }));
  env.show();
  env.panel();
  await env.clock.advance(10000);
  assert.equal(env.refreshes, refreshes);
  assert.equal(env.toasts.length, 0);
  assert.equal(env.server.calls.length, before);
  assert.equal(env.clock.timers.size, 0);
});

test('narrow panes stack the actions', async () => {
  const env = await host();
  await env.open();
  const container = (width) => nodes(env.panel(width)).find((n) => n.props?.key === 'actions');
  assert.equal(container(280).type, 'col');
  assert.equal(container(600).type, 'row');
});
