import assert from 'node:assert/strict';
import { mkdir, mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { withServer } from '../lib/connection.mjs';
import { buildExtension } from '../lib/extension.mjs';
import { requireRuntime } from '../lib/runtime.mjs';

async function until(label, read, matches) {
  const deadline = Date.now() + 10000;
  do {
    const value = await read();
    if (matches(value)) return value;
    await delay(150);
  } while (Date.now() < deadline);
  throw new Error(`Timed out waiting for ${label}`);
}

async function temporary(parent, prefix, run) {
  const base = await realpath(parent);
  const folder = await mkdtemp(join(base, prefix));
  try {
    return await run(folder);
  } finally {
    if (dirname(folder) === base && basename(folder).startsWith(prefix) && await realpath(folder) === folder) {
      await rm(folder, { recursive: true, force: true, maxRetries: 3 });
    }
  }
}

async function exercise(call, name, version, extension, mode, address) {
  const request = (tool, args = {}) => call(tool, { client: name, ...args });
  const readGui = () => request('get_gui');
  const options = {
    name, version, username: name, extensions: [extension], render: 'off',
    background: true, reconnect: false, timeoutSeconds: 600,
  };
  if (mode === '--world') options.world = { name: 'Check', create: true, gameMode: 'survival', seed: '2026' };
  if (mode === '--paper') {
    assert.ok(address, 'Missing Paper address');
    options.server = address;
  }
  await call('launch_client', options, 630000);
  try {
    const status = await request('get_state');
    assert.ok(status.probeConnected, 'Probe is not connected');
    const list = await request('list_extensions');
    assert.ok(list.extensions.some((entry) => entry.ids.includes('sample') && !entry.error), 'Example JAR failed to load');
    for (const command of ['sample.environment', 'sample.screen']) {
      assert.ok(list.commands.some((entry) => entry.name === command), `Missing ${command}`);
    }
    const environment = await request('call_extension', { name: 'sample.environment' });
    assert.equal(environment.version, version);
    assert.equal(environment.headless, true);
    const snapshot = await request('call_extension', { name: 'sample.screen' });
    assert.ok(Object.hasOwn(snapshot, 'screen'));
    const events = await until('sample.observed', () => request('get_events', { name: '^sample[.]observed$' }),
      (entries) => entries.some((entry) => entry.name === 'sample.observed'));
    assert.deepEqual(events.at(-1).data, snapshot);
    console.log(`PASS ${version} · probe, extension discovery, two commands and matching event`);
    if (mode !== '--title') {
      assert.equal(status.phase, 'in_game');
      await until('no screen', readGui, (gui) => gui.screen === null);
      assert.ok(Array.isArray((await request('get_inventory')).items));
      await request('keypress', { key: 'key.inventory' });
      await until('inventory open', readGui, (gui) => Boolean(gui.screen));
      const opened = await request('call_extension', { name: 'sample.screen' });
      assert.ok(opened.screen, 'Extension did not observe an open screen');
      await request('key_gui', { key: 'escape' });
      await until('inventory closed', readGui, (gui) => gui.screen === null);
      const closed = await request('call_extension', { name: 'sample.screen' });
      assert.equal(closed.screen, null);
      console.log(`PASS ${mode.slice(2)} · inventory read, open and close verified via GUI and extension`);
    } else {
      assert.ok(snapshot.screen, 'No title screen observed');
      console.log('PASS title screen · no game server used');
    }
  } finally {
    await request('stop_client', {}, 60000);
  }
  assert.deepEqual(await call('list_clients'), []);
}

export async function runScenario(args) {
  const [mode, version, consent] = args;
  if (!/^\d+\.\d+(?:\.\d+)?$/.test(version ?? '') ||
      !((['--title', '--world'].includes(mode) && args.length === 2) ||
        (mode === '--paper' && consent === '--accept-eula' && args.length === 3))) {
    throw new Error('Specify --title <version>, --world <version> or --paper <version> --accept-eula.');
  }
  const { startPaperServer, resolvePaths } = await import(pathToFileURL(requireRuntime().api).href);
  const { instances } = resolvePaths();
  await mkdir(instances, { recursive: true });
  await temporary(tmpdir(), 'calcite-e2e-', async (work) => {
    const extension = buildExtension(join(work, 'extension'));
    await temporary(instances, 'Skill', async (instance) => {
      await withServer('calcite', async ({ call }) => {
        const paper = mode === '--paper' ? await startPaperServer({
          dir: join(work, 'paper'), version, via: false, properties: { 'server-ip': '127.0.0.1' },
        }) : undefined;
        try {
          await exercise(call, basename(instance), version, extension, mode, paper?.address);
        } finally {
          await paper?.stop();
        }
      });
    });
  });
}
