import assert from 'node:assert/strict';
import test from 'node:test';

import { createEngine, redactConfig, resetEngineRegistryForTests } from '../dist/engine.js';
import { DEFAULT_CONFIG } from '../dist/config.js';
import { clearSmartQuestionDecisions, getSmartQuestionDecisionHistory } from '../dist/diagnostics.js';
import {
  consumeActiveHandoff,
  resetHandoffTracking,
  setActiveHandoff,
} from '../dist/handoff.js';
import { classifySessionScope } from '../dist/session-scope.js';
import { resetMeshStateForTests } from '../dist/bridge.js';

test.beforeEach(() => {
  resetEngineRegistryForTests();
  resetHandoffTracking();
  resetMeshStateForTests();
  clearSmartQuestionDecisions();
});

function fakeClock() {
  let now = 1_000_000;
  let next = 0;
  const timers = new Map();
  return {
    delays: [],
    now: () => now,
    setTimeout(fn, ms) {
      this.delays.push(ms);
      const id = ++next;
      timers.set(id, { at: now + ms, fn });
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
    get armed() {
      return timers.size;
    },
    async advance(ms) {
      const end = now + ms;
      for (;;) {
        const due = [...timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        timers.delete(due[0]);
        now = due[1].at;
        due[1].fn();
        await flush();
      }
      now = end;
      await flush();
    },
  };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const tagged = (tag) => Object.assign(new Error(tag), { _tag: tag });

function form(id = 'frm-1', sessionID = 'ses-1', labels = ['Alpha [SQ:recommended]', 'Beta'], extra = {}) {
  return {
    id,
    sessionID,
    title: 'Pick one',
    fields: [
      { key: 'pick', type: 'string', options: labels.map((label, i) => ({ value: `v${i}`, label })) },
    ],
    ...extra,
  };
}

function harness(t, { config = {}, host: overrides = {}, graceMs, clock = fakeClock() } = {}) {
  const replies = [];
  const prompts = [];
  const leases = [];
  const resolved = { ...DEFAULT_CONFIG, timeoutMs: 1000, ...config };
  const host = {
    resolveConfig: () => resolved,
    getSession: async (id) => ({ id }),
    getMessages: async () => [],
    isPending: async () => true,
    reply: async (input) => {
      replies.push(input);
    },
    remediate: async (sessionID, text) => {
      prompts.push({ sessionID, text });
    },
    acquireLease: (sessionID, options) => {
      const lease = { sessionID, ...options, released: false };
      leases.push(lease);
      return () => {
        lease.released = true;
      };
    },
    ...overrides,
  };
  const engine = createEngine(host, { clock, ...(graceMs !== undefined ? { graceMs } : {}) });
  t.after(() => engine.dispose());
  return { engine, host, clock, replies, prompts, leases };
}

const stateOf = (engine, sessionID = 'ses-1') => engine.snapshots(sessionID)[0]?.state ?? null;

test('countdown replies exactly once after timeout plus the 250ms grace', async (t) => {
  const h = harness(t);
  await h.engine.formCreated(form());
  assert.equal(stateOf(h.engine).phase, 'countdown');
  assert.deepEqual(h.clock.delays, [1250]);
  await h.clock.advance(1249);
  assert.equal(h.replies.length, 0);
  await h.clock.advance(1);
  assert.deepEqual(h.replies, [{ sessionID: 'ses-1', formID: 'frm-1', answer: { pick: 'v0' } }]);
  assert.equal(stateOf(h.engine).phase, 'replied');
  assert.equal(h.leases[0].released, true);
});

test('cancel before create never counts down', async (t) => {
  const h = harness(t);
  assert.equal(h.engine.cancel('frm-1', 'keypress'), 'not_found');
  await h.engine.formCreated(form());
  assert.equal(stateOf(h.engine).phase, 'cancelled');
  assert.equal(h.clock.armed, 0);
});

test('cancel while getSession is in flight never counts down', async (t) => {
  const session = deferred();
  const h = harness(t, { host: { getSession: () => session.promise } });
  const created = h.engine.formCreated(form());
  assert.deepEqual(h.engine.activeForms(), [{ formID: 'frm-1', sessionID: 'ses-1' }]);
  h.engine.cancel('frm-1', 'keypress');
  session.resolve({ id: 'ses-1' });
  await created;
  assert.equal(h.clock.armed, 0);
  assert.equal(stateOf(h.engine).phase, 'cancelled');
});

test('cancel while evaluating (messages pending) never counts down', async (t) => {
  const messages = deferred();
  const h = harness(t, { host: { getMessages: () => messages.promise } });
  const created = h.engine.formCreated(form());
  await flush();
  assert.equal(stateOf(h.engine).phase, 'evaluating');
  assert.equal(h.engine.cancel('frm-1', 'gui'), 'cancelled');
  messages.resolve([]);
  await created;
  assert.equal(h.clock.armed, 0);
  assert.equal(stateOf(h.engine).phase, 'cancelled');
  assert.equal(stateOf(h.engine).cancelReason, 'gui');
});

test('cancel during the pending check wins and no reply is sent', async (t) => {
  const pending = deferred();
  const h = harness(t, { host: { isPending: () => pending.promise } });
  await h.engine.formCreated(form());
  await h.clock.advance(1250);
  assert.equal(stateOf(h.engine).phase, 'countdown');
  assert.equal(h.engine.cancel('frm-1', 'keypress'), 'cancelled');
  assert.equal(h.engine.cancel('frm-1', 'keypress'), 'already_cancelled');
  pending.resolve(true);
  await flush();
  assert.equal(h.replies.length, 0);
});

test('cancel during submitting is too_late', async (t) => {
  const reply = deferred();
  const h = harness(t, { host: { reply: () => reply.promise } });
  await h.engine.formCreated(form());
  await h.clock.advance(1250);
  assert.equal(stateOf(h.engine).phase, 'submitting');
  assert.equal(h.engine.cancel('frm-1', 'keypress'), 'too_late');
  reply.resolve();
  await flush();
  assert.equal(stateOf(h.engine).phase, 'replied');
  assert.equal(h.engine.cancel('frm-1', 'keypress'), 'too_late');
});

test('reply is called synchronously with the submitting transition', async (t) => {
  let phaseAtReply;
  const h = harness(t, {
    host: {
      reply: async () => {
        phaseAtReply = h.engine.cancel('frm-1', 'gui');
      },
    },
  });
  await h.engine.formCreated(form());
  await h.clock.advance(1250);
  assert.equal(phaseAtReply, 'too_late');
});

test('two engines racing on one form arm a single countdown and either can cancel it', async (t) => {
  const clock = fakeClock();
  const a = harness(t, { clock });
  const b = harness(t, { clock });
  await Promise.all([a.engine.formCreated(form()), b.engine.formCreated(form())]);
  assert.equal(clock.armed, 1);
  assert.equal(a.engine.engineID, b.engine.engineID);
  assert.equal(b.engine.cancel('frm-1', 'command'), 'cancelled');
  await clock.advance(5000);
  assert.equal(a.replies.length + b.replies.length, 0);
});

test('form.replied arriving before the reply promise resolves records one reply', async (t) => {
  const reply = deferred();
  const h = harness(t, { host: { reply: () => reply.promise } });
  await h.engine.formCreated(form());
  const generation = stateOf(h.engine).generation;
  const outcome = h.engine.replyNow('ses-1', 'frm-1', generation);
  await flush();
  h.engine.formSettled({ formID: 'frm-1', sessionID: 'ses-1', kind: 'replied' });
  assert.equal(stateOf(h.engine), null);
  reply.resolve();
  assert.equal(await outcome, 'replied');
  const replied = getSmartQuestionDecisionHistory({ limit: 50 }).filter((d) => d.status === 'replied');
  assert.equal(replied.length, 1);
  assert.equal(h.leases[0].released, true);
});

for (const tag of ['FormAlreadySettledError', 'FormNotFoundError', 'SessionNotFoundError']) {
  test(`reply ${tag} settles quietly`, async (t) => {
    const h = harness(t, { host: { reply: async () => Promise.reject(tagged(tag)) } });
    await h.engine.formCreated(form());
    assert.equal(
      await h.engine.replyNow('ses-1', 'frm-1', stateOf(h.engine).generation),
      'not_pending'
    );
    assert.equal(stateOf(h.engine), null);
    assert.equal(h.leases[0].released, true);
  });
}

test('reply FormInvalidAnswerError becomes error without retry', async (t) => {
  let calls = 0;
  const h = harness(t, {
    host: {
      reply: async () => {
        calls++;
        throw tagged('FormInvalidAnswerError');
      },
    },
  });
  await h.engine.formCreated(form());
  await h.clock.advance(1250);
  assert.equal(stateOf(h.engine).phase, 'error');
  assert.equal(stateOf(h.engine).errorCode, 'invalid-answer');
  await h.engine.formCreated(form());
  await h.clock.advance(10_000);
  assert.equal(calls, 1);
});

for (const [name, stillPending, expected] of [
  ['still pending', true, 'error'],
  ['no longer pending', false, null],
]) {
  test(`unknown reply error rechecks the form: ${name}`, async (t) => {
    let checks = 0;
    const h = harness(t, {
      host: {
        isPending: async () => (++checks === 1 ? true : stillPending),
        reply: async () => Promise.reject(new Error('SECRET transport detail')),
      },
    });
    t.mock.method(console, 'error', () => {});
    await h.engine.formCreated(form());
    await h.clock.advance(1250);
    assert.equal(stateOf(h.engine)?.phase ?? null, expected);
    assert.equal(checks, 2);
    assert.doesNotMatch(JSON.stringify(h.engine.snapshots()), /SECRET/);
  });
}

test('max timeout plus grace clamps to the timer limit; zero timeout skips grace', async (t) => {
  const big = harness(t, { config: { timeoutMs: 2_147_483_647 } });
  await big.engine.formCreated(form());
  assert.deepEqual(big.clock.delays, [2_147_483_647]);
  const zero = harness(t, { config: { timeoutMs: 0 } });
  await zero.engine.formCreated(form('frm-z', 'ses-z'));
  assert.deepEqual(zero.clock.delays, [0]);
});

test('reload preserves cancelled tombstones and re-arms untouched forms', async (t) => {
  const forms = { 'ses-1': [form('frm-1', 'ses-1')], 'ses-2': [form('frm-2', 'ses-2')] };
  const listPending = async (sessionID) => forms[sessionID];
  const first = harness(t, { host: { listPending } });
  await first.engine.formCreated(forms['ses-1'][0]);
  await first.engine.formCreated(forms['ses-2'][0]);
  first.engine.cancel('frm-1', 'keypress');
  first.engine.dispose();
  assert.equal(first.clock.armed, 0);

  const second = harness(t, { host: { listPending } });
  await second.engine.reconcile();
  assert.equal(stateOf(second.engine, 'ses-1').phase, 'cancelled');
  assert.equal(stateOf(second.engine, 'ses-2').phase, 'countdown');
  assert.equal(second.clock.armed, 1);
});

test('reconcile drops forms that are no longer pending', async (t) => {
  let pending = [form()];
  const h = harness(t, { host: { listPending: async () => pending } });
  await h.engine.formCreated(pending[0]);
  pending = [];
  await h.engine.reconcile();
  assert.equal(stateOf(h.engine), null);
  assert.equal(h.clock.armed, 0);
});

test('ses_aut_* sessions and destructive patterns never count down', async (t) => {
  const h = harness(t, { config: { includeSubagents: true } });
  await h.engine.formCreated(form('frm-aut', 'ses_aut_run'));
  await h.engine.formCreated(form('frm-label', 'ses-a', ['rm -rf / [SQ:recommended]', 'Cancel']));
  await h.engine.formCreated(
    form('frm-msg', 'ses-b', undefined, { metadata: { message: 'will force push' } })
  );
  await h.engine.formCreated(
    form('frm-desc', 'ses-c', undefined, { metadata: { description: 'drop database now' } })
  );
  assert.equal(h.clock.armed, 0);
  assert.deepEqual(h.engine.snapshots('ses_aut_run'), []);
  for (const id of ['ses-a', 'ses-b', 'ses-c']) assert.equal(stateOf(h.engine, id).phase, 'manual');
});

test('replyNow rejects stale generations, wrong sessions and non-countdown phases', async (t) => {
  const h = harness(t);
  await h.engine.formCreated(form());
  const { generation } = stateOf(h.engine);
  assert.equal(await h.engine.replyNow('ses-1', 'frm-1', generation - 1), 'stale_generation');
  assert.equal(await h.engine.replyNow('ses-other', 'frm-1', generation), 'not_pending');
  h.engine.cancel('frm-1', 'gui');
  assert.equal(await h.engine.replyNow('ses-1', 'frm-1', generation), 'cancelled');
  assert.equal(h.replies.length, 0);
});

test('replyNow racing the timer sends one reply', async (t) => {
  const pending = deferred();
  const h = harness(t, { host: { isPending: () => pending.promise } });
  await h.engine.formCreated(form());
  const manual = h.engine.replyNow('ses-1', 'frm-1', stateOf(h.engine).generation);
  await h.clock.advance(1250);
  pending.resolve(true);
  await manual;
  await flush();
  assert.equal(h.replies.length, 1);
});

test('views strip markers, truncate long values and keep the schema shape', async (t) => {
  const long = 'x'.repeat(400);
  const h = harness(t, { host: { getSession: async (id) => ({ id, agent: long }) } });
  await h.engine.formCreated(
    form('frm-1', 'ses-1', ['Alpha [SQ:recommended]', 'Beta'], { title: `${long} [SQ:recommended]` })
  );
  const state = stateOf(h.engine);
  assert.equal(state.title.length, 200);
  assert.equal(state.agentName.length, 128);
  assert.deepEqual(state.choices[0].labels, ['Alpha']);
  assert.deepEqual(state.decision.recommended, ['Alpha']);
  assert.equal(state.remainingMs, 1000);
  assert.equal(state.deadlineAt, 1_001_000);
  assert.doesNotMatch(JSON.stringify(state), /SQ:/);
  assert.ok(Object.values(state).every((value) => value !== undefined));
});

test('history is redacted and records cancelled decisions', async (t) => {
  const h = harness(t);
  await h.engine.formCreated(form());
  h.engine.cancel('frm-1', 'paste');
  const history = getSmartQuestionDecisionHistory({ limit: 50 });
  assert.deepEqual(
    history.map((d) => [d.status, d.reasonCode]),
    [
      ['auto', undefined],
      ['cancelled', 'cancelled-paste'],
    ]
  );
  assert.deepEqual(Object.keys(history[0]).sort(), ['formID', 'sessionID', 'status', 'timestamp']);
  assert.deepEqual(getSmartQuestionDecisionHistory({ limit: 0 }), []);
});

test('redactConfig exposes counts, never markers, paths or patterns', () => {
  const summary = redactConfig({
    ...DEFAULT_CONFIG,
    debugLog: '/secret/log',
    configDir: '/secret/dir',
    manualOnPatterns: ['secret-pattern'],
  });
  assert.equal(summary.manualPatternCount, 1);
  assert.equal(summary.recommendedMarkerCount, DEFAULT_CONFIG.recommendedMarkers.length);
  assert.doesNotMatch(JSON.stringify(summary), /secret|SQ:/);
  assert.equal(Object.keys(summary).length, 12);
  assert.equal(redactConfig(null).enabled, false);
});

const plain = ['Alpha', 'Beta'];

test('remediation budget: one prompt per chain, then error', async (t) => {
  const h = harness(t, { config: { maxUnclassifiedRemediations: 1 } });
  await h.engine.formCreated(form('frm-a', 'ses-1', plain));
  await h.engine.formCreated(form('frm-a', 'ses-1', plain));
  assert.equal(h.prompts.length, 1);
  await h.engine.formCreated(form('frm-b', 'ses-1', plain));
  assert.equal(h.prompts.length, 1);
  assert.equal(stateOf(h.engine).phase, 'error');
  assert.equal(stateOf(h.engine).reasonCode, 'budget-exhausted');
});

test('a rejected remediation rolls back budget and allows redelivery', async (t) => {
  let calls = 0;
  const h = harness(t, {
    config: { maxUnclassifiedRemediations: 1 },
    host: {
      remediate: async () => {
        if (++calls === 1) throw new Error('not admitted');
      },
    },
  });
  await h.engine.formCreated(form('frm-a', 'ses-1', plain));
  assert.equal(stateOf(h.engine).reasonCode, 'remediation-failed');
  await h.engine.formCreated(form('frm-a', 'ses-1', plain));
  assert.equal(calls, 2);
  assert.equal(stateOf(h.engine).phase, 'unclassified');
});

test('remediate-then-fallback arms the first option once the budget is spent', async (t) => {
  const h = harness(t, {
    config: { maxUnclassifiedRemediations: 1, unclassifiedQuestionPolicy: 'remediate-then-fallback' },
  });
  await h.engine.formCreated(form('frm-a', 'ses-1', plain));
  await h.engine.formCreated(form('frm-b', 'ses-1', plain));
  await h.clock.advance(1250);
  assert.deepEqual(h.replies.map((r) => r.answer), [{ pick: 'v0' }]);
});

test('location-less and foreign events are claimed only by the matching directory', async (t) => {
  const h = harness(t, {
    host: {
      claimDirectory: '/tmp/sq-engine-a',
      getSession: async (id) => ({ id, location: { directory: id === 'ses-1' ? '/tmp/sq-engine-a/' : '/tmp/sq-engine-b' } }),
    },
  });
  await h.engine.formCreated(form('frm-1', 'ses-1'));
  await h.engine.formCreated(form('frm-2', 'ses-2'));
  assert.equal(h.clock.armed, 1);
  assert.equal(stateOf(h.engine, 'ses-2'), null);
});

test('a newer form supersedes the older countdown; its late settlement is ignored', async (t) => {
  const h = harness(t);
  await h.engine.formCreated(form('frm-1'));
  await h.engine.formCreated(form('frm-2'));
  h.engine.formSettled({ formID: 'frm-1', sessionID: 'ses-1', kind: 'cancelled' });
  assert.equal(stateOf(h.engine).formID, 'frm-2');
  await h.clock.advance(1250);
  assert.deepEqual(h.replies.map((r) => r.formID), ['frm-2']);
});

test('userMessage and sessionDeleted stop countdowns and release leases', async (t) => {
  const h = harness(t);
  await h.engine.formCreated(form('frm-1', 'ses-1'));
  await h.engine.formCreated(form('frm-2', 'ses-2'));
  h.engine.userMessage('ses-1');
  h.engine.sessionDeleted('ses-2');
  assert.equal(h.clock.armed, 0);
  assert.ok(h.leases.every((lease) => lease.released));
  assert.deepEqual(h.engine.snapshots('ses-2'), []);
});

test('a form interrupted by a user message is never re-armed by reconcile', async (t) => {
  const h = harness(t, { host: { listPending: async () => [form()] } });
  await h.engine.formCreated(form());
  h.engine.userMessage('ses-1');
  await h.engine.reconcile();
  assert.equal(h.clock.armed, 0);
  assert.equal(stateOf(h.engine).phase, 'cancelled');
});

test('a form without a field list is left alone', async (t) => {
  const h = harness(t);
  await h.engine.formCreated({ id: 'frm-url', sessionID: 'ses-1', mode: 'url', url: 'https://x.invalid' });
  assert.equal(h.clock.armed, 0);
  assert.equal(h.prompts.length, 0);
});

for (const ephemeral of [false, true]) {
  test(`disposing ${ephemeral ? 'an ephemeral' : 'a durable'} engine ${ephemeral ? 'resets' : 'keeps'} the remediation budget`, async (t) => {
    const config = { maxUnclassifiedRemediations: 1 };
    const first = harness(t, { config, host: { ephemeral } });
    await first.engine.formCreated(form('frm-a', 'ses-1', plain));
    first.engine.dispose();
    const second = harness(t, { config, host: { ephemeral } });
    await second.engine.formCreated(form('frm-b', 'ses-1', plain));
    assert.equal(second.prompts.length, ephemeral ? 1 : 0);
  });
}

test('caps never evict active records', async (t) => {
  const h = harness(t);
  await h.engine.formCreated(form('frm-keep', 'ses-keep'));
  for (let i = 0; i < 600; i++) {
    await h.engine.formCreated(form(`frm-${i}`, `ses-${i}`, ['A [SQ:manual]', 'B']));
  }
  assert.ok(h.engine.snapshots().length <= 512);
  assert.equal(stateOf(h.engine, 'ses-keep').phase, 'countdown');
  assert.equal(h.engine.cancel('frm-keep', 'gui'), 'cancelled');
});

test('property: random command sequences never reply twice or after a winning cancel', async (t) => {
  let seed = 20261231;
  const random = (n) => (seed = (seed * 48271) % 2147483647) % n;
  for (let run = 0; run < 150; run++) {
    resetEngineRegistryForTests();
    const gates = [];
    const log = [];
    const gate = (value) => {
      const d = deferred();
      gates.push(() => d.resolve(value));
      return d.promise;
    };
    const h = harness(t, {
      host: {
        isPending: () => gate(true),
        reply: (input) => {
          log.push(`reply:${input.formID}`);
          return gate();
        },
      },
    });
    for (let step = 0; step < 14; step++) {
      const action = random(5);
      if (action === 0) void h.engine.formCreated(form());
      else if (action === 1) {
        if (h.engine.cancel('frm-1', 'gui') === 'cancelled') log.push('cancel');
      } else if (action === 2) {
        const state = stateOf(h.engine);
        if (state) void h.engine.replyNow('ses-1', 'frm-1', state.generation);
      } else if (action === 3) await h.clock.advance(1300);
      else gates.shift()?.();
      await flush();
    }
    const replies = log.filter((entry) => entry.startsWith('reply:'));
    assert.ok(replies.length <= 1, `run ${run}: ${log}`);
    if (log.includes('cancel')) {
      assert.equal(replies.length, 0, `run ${run}: reply despite cancel ${log}`);
    }
    h.engine.dispose();
  }
});

const DIR_A = '/tmp/sq-engine-a';
const DIR_B = '/tmp/sq-engine-b';

function twoDirectories(t, { config = {}, host = {} } = {}) {
  const clock = fakeClock();
  const getSession = async (id) => ({
    id,
    location: { directory: id.startsWith('ses-b') ? DIR_B : DIR_A },
  });
  const make = (claimDirectory) =>
    harness(t, { clock, config, host: { claimDirectory, getSession, ...host } });
  return { clock, a: make(DIR_A), b: make(DIR_B) };
}

for (const order of [
  ['a', 'b', 'a'],
  ['b', 'a', 'a'],
]) {
  test(`settlement is idempotent and owner-scoped (delivery order ${order.join(',')})`, async (t) => {
    const h = twoDirectories(t, { config: { maxUnclassifiedRemediations: 1 } });
    await h.a.engine.formCreated(form('frm-a', 'ses-1', plain));
    await h.b.engine.formCreated(form('frm-a', 'ses-1', plain));
    assert.equal(h.a.prompts.length + h.b.prompts.length, 1);

    const settlement = { formID: 'frm-a', sessionID: 'ses-1', kind: 'cancelled' };
    for (const name of order) h[name].engine.formSettled({ ...settlement, directory: DIR_A });

    const lease = h.a.leases.find((entry) => entry.reason === 'remediation:frm-a');
    assert.equal(lease.ttlMs, 45_000);
    assert.equal(lease.released, false, 'the remediation lease survives');
    await h.a.engine.formCreated(form('frm-b', 'ses-1', plain));
    assert.equal(h.a.prompts.length, 1);
    assert.equal(stateOf(h.a.engine).reasonCode, 'budget-exhausted', 'the chain count survives');
  });
}

test('a duplicate settlement on a single engine changes nothing', async (t) => {
  const h = harness(t, { config: { maxUnclassifiedRemediations: 1 } });
  await h.engine.formCreated(form('frm-a', 'ses-1', plain));
  const settlement = { formID: 'frm-a', sessionID: 'ses-1', kind: 'cancelled' };
  h.engine.formSettled(settlement);
  h.engine.formSettled(settlement);
  assert.equal(h.leases.at(-1).reason, 'remediation:frm-a');
  assert.equal(h.leases.at(-1).released, false);
  await h.engine.formCreated(form('frm-b', 'ses-1', plain));
  assert.equal(h.prompts.length, 1);
});

test('a foreign instance cannot interrupt or settle another directory', async (t) => {
  const h = twoDirectories(t);
  await h.a.engine.formCreated(form());
  h.b.engine.userMessage('ses-1');
  h.b.engine.userMessage('ses-1', DIR_A);
  h.b.engine.formSettled({ sessionID: 'ses-1', kind: 'replied', directory: DIR_B });
  assert.equal(stateOf(h.a.engine).phase, 'countdown');
  assert.equal(h.a.leases[0].released, false);
  h.a.engine.userMessage('ses-1', DIR_A);
  assert.equal(h.clock.armed, 0);
});

test('a superseded form is never re-claimed', async (t) => {
  let pending = [];
  const h = harness(t, { host: { listPending: async () => pending } });
  await h.engine.formCreated(form('frm-1'));
  await h.engine.formCreated(form('frm-2'));
  h.engine.formSettled({ formID: 'frm-2', sessionID: 'ses-1', kind: 'replied' });
  pending = [form('frm-1')];
  await h.engine.reconcile();
  await h.engine.formCreated(form('frm-1'));
  assert.equal(h.clock.armed, 0);
  assert.equal(stateOf(h.engine), null);
});

test('a superseded form stays superseded across a server plugin reload', async (t) => {
  const first = harness(t);
  await first.engine.formCreated(form('frm-1'));
  await first.engine.formCreated(form('frm-2'));
  first.engine.formSettled({ formID: 'frm-2', sessionID: 'ses-1', kind: 'replied' });
  first.engine.dispose();

  const second = harness(t, { host: { listPending: async () => [form('frm-1')] } });
  await second.engine.reconcile();
  assert.equal(second.clock.armed, 0);
  assert.equal(stateOf(second.engine), null);
});

test('reconcile never settles a form claimed while listPending was in flight', async (t) => {
  const list = deferred();
  const h = harness(t, { host: { listPending: () => list.promise } });
  await h.engine.formCreated(form('frm-1'));
  const reconciling = h.engine.reconcile();
  await h.engine.formCreated(form('frm-2'));
  list.resolve([form('frm-1')]);
  await reconciling;
  assert.equal(stateOf(h.engine)?.formID, 'frm-2');
  assert.equal(stateOf(h.engine).phase, 'countdown');
  assert.equal(h.clock.armed, 1);
});

test('reconcile keeps a form still arriving while listPending was in flight', async (t) => {
  const list = deferred();
  const session = deferred();
  let calls = 0;
  const h = harness(t, {
    host: {
      listPending: () => list.promise,
      getSession: async (id) => (++calls === 2 ? session.promise : { id }),
    },
  });
  await h.engine.formCreated(form('frm-1'));
  const reconciling = h.engine.reconcile();
  const created = h.engine.formCreated(form('frm-2'));
  list.resolve([form('frm-1')]);
  await reconciling;
  session.resolve({ id: 'ses-1' });
  await created;
  assert.equal(stateOf(h.engine)?.formID, 'frm-2');
  assert.equal(h.clock.armed, 1);
});

test('reconcile with two pending forms claims only the newest, once', async (t) => {
  let pending = [form('frm-1'), form('frm-2', 'ses-1', plain)];
  const h = harness(t, { host: { listPending: async () => pending } });
  await h.engine.formCreated(form('frm-0'));
  await h.engine.reconcile();
  assert.equal(stateOf(h.engine).formID, 'frm-2');
  assert.equal(h.prompts.length, 1);
  await h.engine.reconcile();
  assert.equal(stateOf(h.engine).formID, 'frm-2');
  h.engine.formSettled({ formID: 'frm-2', sessionID: 'ses-1', kind: 'replied' });
  pending = [form('frm-1')];
  await h.engine.reconcile();
  assert.equal(h.clock.armed, 0);
  assert.equal(stateOf(h.engine), null);
});

test('reconcile discovers pending forms on sessions the engine has not seen', async (t) => {
  const h = harness(t, {
    host: {
      listSessions: async () => ['ses-new'],
      listPending: async (sessionID) => [form('frm-new', sessionID)],
    },
  });
  await h.engine.reconcile();
  assert.equal(stateOf(h.engine, 'ses-new')?.phase, 'countdown');
});

const forbidding = (id = 'handoff-1') => ({
  type: 'synthetic',
  text: `[opencode-guardian remediation]\n\n[OPENCODE_HANDOFF:v1]\nsource=guardian\naction=question_required\nkind=choice\nauto_select=forbidden\nhandoff_id=${id}\n\nChoose.`,
  metadata: { 'opencode-guardian': true },
});

const expiredHandoff = () =>
  setActiveHandoff(
    'ses-1',
    {
      version: 'v1',
      source: 'guardian',
      action: 'question_required',
      kind: 'choice',
      autoSelect: 'forbidden',
      handoffId: 'handoff-1',
    },
    Date.now() - 121_000
  );

test('an expired auto_select=forbidden handoff from the current turn still blocks', async (t) => {
  const h = harness(t, { host: { getMessages: async () => [forbidding()] } });
  expiredHandoff();
  await h.engine.formCreated(form('frm-1'));
  assert.equal(stateOf(h.engine).reasonCode, 'handoff-forbidden');
  await h.engine.formCreated(form('frm-2'));
  assert.equal(stateOf(h.engine).reasonCode, 'handoff-forbidden');
  assert.equal(h.clock.armed, 0);
});

test('a consumed forbidden handoff does not replay', async (t) => {
  const h = harness(t, { host: { getMessages: async () => [forbidding()] } });
  await h.engine.formCreated(form('frm-1'));
  assert.equal(stateOf(h.engine).reasonCode, 'handoff-forbidden');
  consumeActiveHandoff('ses-1');
  await h.engine.formCreated(form('frm-2'));
  assert.equal(stateOf(h.engine).phase, 'countdown');
});

for (const [name, messages] of [
  ['the handoff still in history', [forbidding()]],
  ['history no longer holding the handoff', []],
]) {
  test(`dispose and reconcile never re-arm a manual form (expired, ${name})`, async (t) => {
    const listPending = async () => [form()];
    const first = harness(t, { host: { listPending, getMessages: async () => [forbidding()] } });
    await first.engine.formCreated(form());
    assert.equal(stateOf(first.engine).phase, 'manual');
    first.engine.dispose();
    resetHandoffTracking();
    expiredHandoff();

    const second = harness(t, { host: { listPending, getMessages: async () => messages } });
    await second.engine.reconcile();
    assert.equal(stateOf(second.engine).phase, 'manual');
    assert.equal(stateOf(second.engine).reasonCode, 'handoff-forbidden');
    assert.equal(second.clock.armed, 0);
  });
}

test('direct children of automation runs are automation sessions', () => {
  assert.equal(classifySessionScope({ id: 'ses-c', parentID: 'ses_aut_run' }), 'automation');
});

for (const [name, sessions] of [
  ['child', { 'ses-1': { parentID: 'ses_aut_run' } }],
  ['grandchild', { 'ses-1': { parentID: 'ses-mid' }, 'ses-mid': { parentID: 'ses_aut_run' } }],
  ['unresolvable ancestor', { 'ses-1': { parentID: 'ses-gone' } }],
  ['ancestor cycle', { 'ses-1': { parentID: 'ses-x' }, 'ses-x': { parentID: 'ses-1' } }],
  [
    'chain deeper than 8',
    Object.fromEntries(
      Array.from({ length: 12 }, (_, i) => [i ? `ses-p${i}` : 'ses-1', { parentID: `ses-p${i + 1}` }])
    ),
  ],
]) {
  test(`includeSubagents never counts down an automation ${name}`, async (t) => {
    const h = harness(t, {
      config: { includeSubagents: true },
      host: {
        getSession: async (id) => {
          if (!sessions[id]) throw new Error('unknown session');
          return { id, ...sessions[id] };
        },
      },
    });
    await h.engine.formCreated(form());
    assert.equal(h.clock.armed, 0);
    assert.equal(stateOf(h.engine), null);
  });
}

test('includeSubagents still counts down a grandchild of an interactive root', async (t) => {
  const parents = { 'ses-1': 'ses-mid', 'ses-mid': 'ses-root' };
  const h = harness(t, {
    config: { includeSubagents: true },
    host: { getSession: async (id) => ({ id, parentID: parents[id] }) },
  });
  await h.engine.formCreated(form());
  assert.equal(stateOf(h.engine).phase, 'countdown');
});

test('unreadable message history holds the form as manual after one retry', async (t) => {
  let calls = 0;
  const h = harness(t, {
    host: {
      getMessages: async () => {
        calls++;
        throw new Error('SECRET history failure');
      },
    },
  });
  await h.engine.formCreated(form());
  assert.equal(calls, 2);
  assert.equal(stateOf(h.engine).phase, 'manual');
  assert.equal(stateOf(h.engine).reasonCode, 'handoff-unverified');
  assert.equal(h.clock.armed, 0);
});

test('a transient message history failure is retried and still counts down', async (t) => {
  let calls = 0;
  const h = harness(t, {
    host: {
      getMessages: async () => {
        if (++calls === 1) throw new Error('transient');
        return [];
      },
    },
  });
  await h.engine.formCreated(form());
  assert.equal(stateOf(h.engine).phase, 'countdown');
});

test('unknown cancels cannot evict a real cancelled tombstone', async (t) => {
  const h = harness(t);
  await h.engine.formCreated(form());
  h.engine.cancel('frm-1', 'keypress');
  h.engine.dispose();
  const next = harness(t);
  for (let i = 0; i < 600; i++) assert.equal(next.engine.cancel(`junk-${i}`, 'gui'), 'not_found');
  await next.engine.formCreated(form());
  assert.equal(stateOf(next.engine).phase, 'cancelled');
  assert.equal(next.clock.armed, 0);
});

test('pre-arrival cancels expire after 60s and are capped at 128', async (t) => {
  const h = harness(t);
  h.engine.cancel('frm-old', 'gui');
  await h.clock.advance(60_001);
  await h.engine.formCreated(form('frm-old', 'ses-old'));
  assert.equal(stateOf(h.engine, 'ses-old').phase, 'countdown');
  for (let i = 0; i < 129; i++) h.engine.cancel(`early-${i}`, 'gui');
  await h.engine.formCreated(form('early-0', 'ses-0'));
  await h.engine.formCreated(form('early-128', 'ses-128'));
  assert.equal(stateOf(h.engine, 'ses-0').phase, 'countdown');
  assert.equal(stateOf(h.engine, 'ses-128').phase, 'cancelled');
});

test('state, history, cancel and replyNow are isolated per claimed directory', async (t) => {
  const h = twoDirectories(t);
  await h.a.engine.formCreated(form('frm-a', 'ses-a'));
  await h.b.engine.formCreated(form('frm-b', 'ses-b'));
  assert.deepEqual(h.a.engine.snapshots().map((s) => s.sessionID), ['ses-a']);
  assert.deepEqual(h.b.engine.snapshots().map((s) => s.sessionID), ['ses-b']);
  assert.deepEqual(h.b.engine.snapshots('ses-a'), []);
  const history = getSmartQuestionDecisionHistory({ limit: 50, directory: DIR_B });
  assert.deepEqual(history.map((d) => d.formID), ['frm-b']);
  assert.equal(Object.hasOwn(history[0], 'directory'), false);

  const { generation } = stateOf(h.a.engine, 'ses-a');
  assert.equal(h.b.engine.cancel('frm-a', 'gui'), 'not_found');
  assert.equal(h.b.engine.cancel('frm-a', 'gui', 'ses-a'), 'not_found');
  assert.equal(await h.b.engine.replyNow('ses-a', 'frm-a', generation), 'not_pending');
  assert.equal(stateOf(h.a.engine, 'ses-a').phase, 'countdown');
  assert.equal(h.a.replies.length + h.b.replies.length, 0);
});
