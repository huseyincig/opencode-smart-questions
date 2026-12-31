import assert from 'node:assert/strict';
import { execFileSync, execSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { OpenCode } from '@opencode/client';
import { SMART_QUESTIONS_RPC_DEFINITION } from '../dist/index.js';
import OpencodeSmartQuestionsTui from '../dist/tui.js';

console.log('========================================================================');
console.log('   OPENCODE V2 LIVE ACCEPTANCE TEST SUITE (server-owned engine)');
console.log('========================================================================');

const rootDir = path.resolve(import.meta.dirname, '..');

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

async function waitUntil(predicate, timeoutMs = 10_000, label = 'condition') {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const value = await predicate();
      if (value) return value;
    } catch (error) {
      lastError = error;
    }
    await delay(50);
  }
  throw new Error(
    `Timed out waiting for ${label} after ${timeoutMs}ms${lastError ? `: ${lastError.message ?? lastError._tag}` : ''}`
  );
}

const tempWorkspace = fs.mkdtempSync(path.join(os.tmpdir(), 'sq-v2-live-'));
const tempPackDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sq-v2-pack-'));
const tempExtractDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sq-v2-extract-'));

let serverProc = null;
let disposeTui = null;

try {
  console.log('\n[GATE 1] Host Binary Verification...');
  const version = execSync('opencode --version', { encoding: 'utf8' }).trim();
  console.log(`    Detected OpenCode binary version: ${version}`);
  const [major, minor, patch] = (/(\d+)\.(\d+)\.(\d+)/.exec(version) ?? []).slice(1).map(Number);
  assert.ok(
    major === 2 && (minor > 4 || (minor === 4 && patch >= 1)),
    `Host version must be OpenCode v2.4.1 or newer, got ${version}`
  );

  console.log('\n[GATE 2] Isolated Workspace & Plugin Discovery...');
  const opencodeDir = path.join(tempWorkspace, '.opencode');
  fs.mkdirSync(opencodeDir, { recursive: true });
  fs.writeFileSync(
    path.join(tempWorkspace, 'opencode.json'),
    JSON.stringify({ $schema: 'https://opencode.ai/config.json', plugins: [rootDir] }, null, 2)
  );
  const configPath = path.join(opencodeDir, 'smart-question.json');
  const writeConfig = (extra = {}) =>
    fs.writeFileSync(
      configPath,
      JSON.stringify(
        {
          enabled: true,
          timeoutMs: 250,
          recommendedMarkers: ['[SQ:recommended]'],
          manualMarkers: ['[SQ:manual]'],
          ...extra,
        },
        null,
        2
      )
    );
  writeConfig();

  console.log('\n[GATE 3] Spawning Live opencode serve (no TUI attached)...');
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  serverProc = spawn('opencode', ['serve', '--hostname', '127.0.0.1', '--port', String(port)], {
    cwd: tempWorkspace,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, OPENCODE_DISABLE_AUTOUPDATE: '1' },
  });
  const serverPassword = await new Promise((resolve, reject) => {
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(
      () => reject(new Error(`Timed out waiting for opencode serve password. stderr=${stderr}`)),
      20_000
    );
    serverProc.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
      const match = /server password\s+(\S+)/.exec(stdout);
      if (match) {
        clearTimeout(timer);
        resolve(match[1]);
      }
    });
    serverProc.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });
    serverProc.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`opencode serve exited early (${code}). stderr=${stderr}`));
    });
  });

  const client = OpenCode.make({
    baseUrl,
    headers: {
      Authorization: `Basic ${Buffer.from(`opencode:${serverPassword}`).toString('base64')}`,
      'x-opencode-directory': tempWorkspace,
    },
  });
  await waitUntil(() => client.server.info(), 20_000, 'server readiness');

  const location = { directory: tempWorkspace };
  const rpc = client.rpc(SMART_QUESTIONS_RPC_DEFINITION);
  const getState = (input = {}) => rpc.getState(input, { location });
  const rootSession = await client.session.create({ title: 'V2 Live Acceptance Root', location });

  const owner = await waitUntil(async () => (await getState()).owner, 30_000, 'live plugin RPC');
  assert.equal(owner, 'server', 'the real loaded server plugin must own the countdown');
  const config = await rpc.getConfig({}, { location });
  assert.equal(config.timeoutMs, 250);
  console.log('    ✓ Server plugin loaded; getState/getConfig answer over live RPC');

  const createForm = (title, fields, sessionID = rootSession.id) =>
    client.session.form.create({ sessionID, title, fields });
  const select = (key, labels, extra = {}) => ({
    key,
    type: 'string',
    label: `${key}?`,
    options: labels.map(([value, label]) => ({ value, label })),
    ...extra,
  });
  const isPending = async (form) =>
    (await client.session.form.list({ sessionID: form.sessionID })).some((f) => f.id === form.id);
  const settled = (form, label) => waitUntil(async () => !(await isPending(form)), 10_000, label);
  const stateFor = async (form) => {
    const { sessions } = await getState({ sessionID: form.sessionID });
    const state = sessions[0]?.state;
    return state?.formID === form.id ? state : null;
  };
  const phaseReached = (form, phase) =>
    waitUntil(
      async () => {
        const state = await stateFor(form);
        return state?.phase === phase ? state : null;
      },
      10_000,
      `phase ${phase}`
    );
  const cancelForm = (form) =>
    client.session.form.cancel({ sessionID: form.sessionID, formID: form.id });
  const staysPending = async (form, label) => {
    await delay(900);
    assert.equal(await isPending(form), true, label);
  };

  console.log('\n[SCENARIO 1] Server-only AUTO form...');
  const autoForm = await createForm('Deployment strategy', [
    select('strategy', [['canary', 'Canary'], ['blue_green', 'Blue-Green [SQ:recommended]']]),
  ]);
  await settled(autoForm, 'AUTO form settlement');
  const { history } = await getState({ sessionID: rootSession.id, historyLimit: 10 });
  assert.ok(history.some((d) => d.formID === autoForm.id && d.status === 'replied'));
  console.log('    ✓ Scenario 1 passed');

  console.log('\n[SCENARIO 2] Server-only multiselect form...');
  const multiForm = await createForm('Select checks', [
    {
      key: 'checks',
      type: 'multiselect',
      label: 'Select checks',
      minItems: 1,
      maxItems: 2,
      options: [
        { value: 'unit', label: 'Unit Tests [SQ:recommended]' },
        { value: 'lint', label: 'Linter [SQ:recommended]' },
        { value: 'e2e', label: 'E2E' },
      ],
    },
  ]);
  await settled(multiForm, 'multiselect settlement');
  console.log('    ✓ Scenario 2 passed');

  console.log('\n[SCENARIO 3] Server-only MANUAL form...');
  const manualForm = await createForm('Confirm drop', [
    select('confirm', [['yes', 'Yes [SQ:manual]'], ['no', 'No']]),
  ]);
  await phaseReached(manualForm, 'manual');
  await staysPending(manualForm, 'MANUAL form must remain pending');
  await cancelForm(manualForm);
  console.log('    ✓ Scenario 3 passed');

  console.log('\n[SCENARIO 4] Server-only UNCLASSIFIED remediation...');
  const unclassForm = await createForm('Choose database', [
    select('db', [['pg', 'PostgreSQL'], ['mysql', 'MySQL']]),
  ]);
  await waitUntil(
    async () => {
      const sessionID = rootSession.id;
      const inbox = await client.session.inbox.list({ sessionID });
      const context = await client.session.context({ sessionID });
      return JSON.stringify([inbox, context]).includes('[Smart Questions protocol remediation]');
    },
    10_000,
    'synthetic remediation in the session'
  );
  await staysPending(unclassForm, 'UNCLASSIFIED form must not be auto-answered');
  await cancelForm(unclassForm);
  console.log('    ✓ Scenario 4 passed');

  console.log('\n[SCENARIO 5] Server-only subagent isolation and opt-in...');
  const child = await client.session.create({
    title: 'V2 Live Acceptance Child',
    parentID: rootSession.id,
    location,
  });
  const childFields = [select('sub', [['a', 'A [SQ:recommended]'], ['b', 'B']])];
  const childForm = await createForm('Subagent choice', childFields, child.id);
  await staysPending(childForm, 'child forms are ignored by default');
  await cancelForm(childForm);
  writeConfig({ includeSubagents: true });
  const optInForm = await createForm('Subagent opt-in', childFields, child.id);
  await settled(optInForm, 'child opt-in settlement');
  writeConfig();
  console.log('    ✓ Scenario 5 passed');

  console.log('\n[SCENARIO 6] Server-only Guardian handoff...');
  const guardian = async (autoSelect, id) => {
    const session = await client.session.create({ title: `Guardian ${id}`, location });
    await client.session.synthetic({
      sessionID: session.id,
      text: `[opencode-guardian remediation]\n\n[OPENCODE_HANDOFF:v1]\nsource=guardian\naction=question_required\nkind=choice\nauto_select=${autoSelect}\nhandoff_id=${id}\n\nChoose.`,
      description: 'Guardian handoff',
      metadata: { 'opencode-guardian': true },
      delivery: 'queue',
      resume: false,
    });
    await delay(300);
    return createForm(
      'Approve',
      [select('approve', [['yes', 'Yes [SQ:recommended]'], ['no', 'No']])],
      session.id
    );
  };
  const forbidden = await guardian('forbidden', 'live_forbid_1');
  await phaseReached(forbidden, 'manual');
  await staysPending(forbidden, 'auto_select=forbidden must block auto-reply');
  await cancelForm(forbidden);
  const allowed = await guardian('allowed', 'live_allow_1');
  await settled(allowed, 'auto_select=allowed settlement');
  console.log('    ✓ Scenario 6 passed');

  console.log('\n[SCENARIO 7] Live RPC cancel and replyNow...');
  writeConfig({ timeoutMs: 60_000 });
  const modeFields = [select('mode', [['fast', 'Fast [SQ:recommended]'], ['safe', 'Safe']])];
  const cancelTarget = await createForm('Cancel me', modeFields);
  await phaseReached(cancelTarget, 'countdown');
  const cancelInput = { formID: cancelTarget.id, sessionID: rootSession.id, reason: 'command' };
  assert.equal((await rpc.cancel(cancelInput, { location })).outcome, 'cancelled');
  assert.equal((await rpc.cancel(cancelInput, { location })).outcome, 'already_cancelled');
  assert.equal((await stateFor(cancelTarget)).phase, 'cancelled');
  assert.equal(await isPending(cancelTarget), true);
  await cancelForm(cancelTarget);

  const replyTarget = await createForm('Answer now', modeFields);
  const { generation } = await phaseReached(replyTarget, 'countdown');
  const replyInput = { sessionID: rootSession.id, formID: replyTarget.id, generation };
  assert.equal(
    (await rpc.replyNow({ ...replyInput, generation: generation + 1 }, { location })).outcome,
    'stale_generation'
  );
  assert.equal((await rpc.replyNow(replyInput, { location })).outcome, 'replied');
  await settled(replyTarget, 'replyNow settlement');
  console.log('    ✓ Scenario 7 passed');

  console.log('\n[SCENARIO 8] TUI adapter attached: keypress cancels over live RPC...');
  const listeners = new Map();
  const keys = new Map();
  let tuiReplies = 0;
  disposeTui = await OpencodeSmartQuestionsTui.setup({
    location,
    options: {},
    client,
    data: {
      on(type, handler) {
        listeners.set(type, handler);
        return () => listeners.delete(type);
      },
      session: {
        get: () => undefined,
        form: {
          sync: async () => {},
          list: () => [],
          reply: async () => {
            tuiReplies++;
          },
          invalidate: () => {},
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
      router: { current: () => ({ type: 'session', sessionID: rootSession.id }) },
      slot: () => () => {},
    },
  });
  await delay(300);
  const keyForm = await createForm('Typing', modeFields);
  await listeners.get('form.created')({ data: { form: keyForm }, location });
  await phaseReached(keyForm, 'countdown');
  keys.get('keypress')({ name: 'a' });
  const cancelled = await phaseReached(keyForm, 'cancelled');
  assert.equal(cancelled.cancelReason, 'keypress');
  assert.equal(tuiReplies, 0, 'a display-only TUI must never reply');
  assert.equal(await isPending(keyForm), true);
  await cancelForm(keyForm);
  console.log('    ✓ Scenario 8 passed');

  console.log('\n[SCENARIO 9] Packed Artifact Import Verification...');
  const packInfo = JSON.parse(
    execSync(`npm pack --json --pack-destination "${tempPackDir}"`, {
      cwd: rootDir,
      encoding: 'utf8',
    })
  );
  const tgzName = Array.isArray(packInfo)
    ? packInfo[0]?.filename
    : Object.values(packInfo ?? {})[0]?.filename;
  assert.ok(tgzName, 'npm pack must produce a tarball');
  execSync(`tar -xzf "${path.join(tempPackDir, tgzName)}" -C "${tempExtractDir}"`);
  const pkgDir = path.join(tempExtractDir, 'package');
  fs.symlinkSync(path.join(rootDir, 'node_modules'), path.join(pkgDir, 'node_modules'), 'dir');
  const readPackage = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
  assert.equal(readPackage(pkgDir).version, readPackage(rootDir).version);
  const packedServer = await import(path.join(pkgDir, 'dist', 'index.js'));
  const packedTui = await import(path.join(pkgDir, 'dist', 'tui.js'));
  assert.equal(packedServer.default.id, 'opencode-smart-questions');
  assert.equal(typeof packedServer.default.setup, 'function');
  assert.equal(packedTui.default.id, 'opencode-smart-questions.tui');
  assert.equal(typeof packedTui.default.setup, 'function');
  for (const file of [
    'gui/plugin.toml',
    'gui/init.js',
    'gui/locales/en.json',
    'gui/locales/tr.json',
    'dist/rpc.js',
  ]) {
    assert.ok(fs.statSync(path.join(pkgDir, file)).size > 0, `tarball must contain ${file}`);
  }
  // Resolved by name, so the package's own `./rpc` export is what is exercised.
  const rpcImport = `const m = await import('opencode-smart-questions/rpc'); process.stdout.write(m.SMART_QUESTIONS_RPC_DEFINITION.id);`;
  assert.equal(
    execFileSync(process.execPath, ['--input-type=module', '-e', rpcImport], {
      cwd: pkgDir,
      encoding: 'utf8',
    }),
    SMART_QUESTIONS_RPC_DEFINITION.id
  );
  console.log(`    ✓ Scenario 9 passed (${tgzName})`);

  console.log('\n========================================================================');
  console.log(`   ALL 9 LIVE OPENCODE (${version}) ACCEPTANCE SCENARIOS PASSED`);
  console.log('========================================================================');
} finally {
  try {
    disposeTui?.();
  } catch {}
  if (serverProc && serverProc.exitCode === null) {
    const exited = new Promise((resolve) => serverProc.once('exit', resolve));
    serverProc.kill('SIGTERM');
    await Promise.race([exited, delay(3_000)]);
    if (serverProc.exitCode === null) serverProc.kill('SIGKILL');
  }
  fs.rmSync(tempWorkspace, { recursive: true, force: true });
  fs.rmSync(tempPackDir, { recursive: true, force: true });
  fs.rmSync(tempExtractDir, { recursive: true, force: true });
}
// The API client keeps pooled sockets open.
process.exit(0);
