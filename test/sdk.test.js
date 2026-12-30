'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const {
  validatePluginDir,
  createPluginSandbox,
  scaffoldPlugin,
  packPlugin
} = require('../src');

const CLI_PATH = path.resolve(__dirname, '..', 'bin', 'hydroclips-plugin.js');

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writePlugin(dir, manifest, code) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'plugin.json'), JSON.stringify(manifest, null, 2), 'utf8');
  if (code !== undefined) {
    fs.writeFileSync(path.join(dir, manifest.main || 'index.js'), code, 'utf8');
  }
}

test('validator passes a valid HydroClips v2.1.5 plugin with 0 errors and 0 warnings', () => {
  const dir = makeTempDir('hc-valid-');
  try {
    writePlugin(
      dir,
      {
        id: 'sample-plugin',
        name: 'Sample Plugin',
        version: '2.0.0',
        description: 'Valid v2.1.5 sample plugin',
        author: 'Tester',
        icon: 'terminal',
        main: 'index.js',
        enabled: true,
        config: { threshold: 10 },
        configSchema: {
          threshold: { label: 'Threshold', type: 'number', default: 10 }
        }
      },
      'module.exports = { async onInit(ctx) { await ctx.storage.set("ok", true); setInterval(() => {}, 60000); } };'
    );
    const result = validatePluginDir(dir);
    assert.equal(result.valid, true);
    assert.equal(result.errors.length, 0);
    assert.equal(result.warnings.length, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('validator catches removed v2.1.5 APIs (fs, Buffer), secrets, and forbidden globals', () => {
  const dirInvalidJson = makeTempDir('hc-badjson-');
  const dirSecret = makeTempDir('hc-secret-');
  const dirForbidden = makeTempDir('hc-forbidden-');
  try {
    fs.writeFileSync(path.join(dirInvalidJson, 'plugin.json'), '{ bad json', 'utf8');
    const r1 = validatePluginDir(dirInvalidJson);
    assert.equal(r1.valid, false);
    assert.ok(r1.errors.some((e) => e.code === 'INVALID_JSON'));

    writePlugin(
      dirSecret,
      {
        id: 'secret-plugin',
        name: 'Secret Plugin',
        version: '1.0.0',
        description: 'desc',
        main: 'index.js',
        enabled: true,
        config: { webhookUrl: 'https://discord.com/api/webhooks/123/secret' },
        configSchema: {
          webhookUrl: { label: 'Webhook URL', type: 'password', default: '' }
        }
      },
      'module.exports = {};'
    );
    const r2 = validatePluginDir(dirSecret);
    assert.equal(r2.valid, false);
    assert.ok(r2.errors.some((e) => e.code === 'SECRET_IN_MANIFEST'));

    writePlugin(
      dirForbidden,
      {
        id: 'bad-apis',
        name: 'Bad APIs',
        version: '1.0.0',
        description: 'desc',
        main: 'index.js',
        enabled: true
      },
      `
      // fs.readFileSync("allowed-in-comment")
      const html = "<script>window.hydro.postMessage({ok:true})</script>";
      const f = fs.readFileSync("x");
      const b = Buffer.from("abc");
      const x = require("fs");
      const y = process.env.HOME;
      const z = window.location;
      const w = document.body;
      const ls = localStorage.getItem("k");
      const xhr = new XMLHttpRequest();
      const ac = new AbortController();
      module.exports = { html, f, b, x, y, z, w, ls, xhr, ac };
      `
    );
    const r3 = validatePluginDir(dirForbidden);
    assert.equal(r3.valid, false);
    assert.ok(r3.errors.some((e) => e.code === 'FORBIDDEN_FS'));
    assert.ok(r3.errors.some((e) => e.code === 'FORBIDDEN_BUFFER'));
    assert.ok(r3.errors.some((e) => e.code === 'FORBIDDEN_REQUIRE'));
    assert.ok(r3.errors.some((e) => e.code === 'FORBIDDEN_PROCESS'));
    assert.ok(r3.errors.some((e) => e.code === 'FORBIDDEN_WINDOW'));
    assert.ok(r3.errors.some((e) => e.code === 'FORBIDDEN_DOCUMENT'));
    assert.ok(r3.errors.some((e) => e.code === 'FORBIDDEN_LOCAL_STORAGE'));
    assert.ok(r3.errors.some((e) => e.code === 'FORBIDDEN_XHR'));
    assert.ok(r3.errors.some((e) => e.code === 'FORBIDDEN_ABORT_CONTROLLER'));
  } finally {
    fs.rmSync(dirInvalidJson, { recursive: true, force: true });
    fs.rmSync(dirSecret, { recursive: true, force: true });
    fs.rmSync(dirForbidden, { recursive: true, force: true });
  }
});

test('sandbox enforces v2.1.5 Web Worker isolation and implements Extended API', async () => {
  const dir = makeTempDir('hc-sandbox-');
  try {
    writePlugin(
      dir,
      {
        id: 'sandbox-v215',
        name: 'Sandbox v2.1.5',
        version: '2.0.0',
        description: 'Checks v2.1.5 isolation and Extended API',
        main: 'index.js',
        enabled: true,
        config: { keepMe: true, count: 0 },
        configSchema: {
          keepMe: { label: 'Keep', type: 'boolean', default: true },
          count: { label: 'Count', type: 'number', default: 0 }
        }
      },
      `
      module.exports = {
        async onInit(ctx) {
          await ctx.ui.registerTab({ id: 'status', title: 'Status', icon: 'terminal', actions: [] });
          await ctx.ui.setAccent('#00ffcc');
          await ctx.ui.injectCss('.demo{color:#fff}');
          await ctx.overlays.open('hud', { x: 10, y: 10, width: 100, height: 40, clickThrough: true, html: '<b>HUD</b>' });
          await ctx.windows.open('win', { title: 'Win', html: '<p>Hi</p>', width: 300, height: 200 });
          await ctx.shortcuts.register('ping', 'Ctrl+Alt+P');
          await ctx.tray.addItem('ping', 'Ping');
          await ctx.storage.set('initialized', true);
          await ctx.ui.setTabContent('status', '<p>ready</p>');
        },
        async onShortcut(id, ctx) {
          await ctx.storage.set('lastShortcut', id);
        },
        async onTrayClick(id, ctx) {
          await ctx.storage.set('lastTray', id);
        },
        async onWindowMessage(windowId, data, ctx) {
          if (data && data.openClipId) await ctx.clips.open(data.openClipId);
          await ctx.storage.set('lastMsg', { windowId, data });
        },
        async onClipSaved(clip, ctx) {
          const next = Number(ctx.getConfig().count) + 1;
          await ctx.saveConfig({ count: next });
          await ctx.storage.set('lastClip', clip.name);
        },
        async onAction(actionId, ctx) {
          if (actionId !== 'check') throw new Error('unknown');
          return {
            hasFs: typeof fs !== 'undefined',
            hasBuffer: typeof Buffer !== 'undefined',
            hasRequire: typeof require !== 'undefined',
            hasProcess: typeof process !== 'undefined',
            hasWindow: typeof window !== 'undefined',
            hasPath: typeof path !== 'undefined',
            hasURL: typeof URL !== 'undefined',
            hasTextEncoder: typeof TextEncoder !== 'undefined',
            clipsCount: (await ctx.clips.list(10)).length,
            count: ctx.getConfig().count,
            keepMe: ctx.getConfig().keepMe
          };
        }
      };
      `
    );

    const sandbox = createPluginSandbox(dir, {
      mockOnlyFetch: true,
      initialClips: [{ id: 'c0', name: 'Existing', duration: 10, size: 1000, createdAt: '2026-12-28T00:00:00.000Z', type: 'manual' }]
    });
    sandbox.load();
    await sandbox.init();
    await sandbox.emitShortcut('ping');
    await sandbox.emitTrayClick('ping');
    await sandbox.emitWindowMessage('win', { openClipId: 'c0' });
    await sandbox.emitClipSaved({
      id: 'c1',
      name: 'ClipOne',
      duration: 5,
      size: 1000,
      createdAt: '2026-12-28T12:00:00.000Z',
      type: 'manual',
      driveStatus: 'idle'
    });

    const actionRes = await sandbox.invokeAction('check');
    assert.equal(actionRes.success, true);
    assert.deepEqual(JSON.parse(JSON.stringify(actionRes.result)), {
      hasFs: false,
      hasBuffer: false,
      hasRequire: false,
      hasProcess: false,
      hasWindow: false,
      hasPath: true,
      hasURL: true,
      hasTextEncoder: true,
      clipsCount: 1,
      count: 1,
      keepMe: true
    });

    const state = sandbox.getState();
    assert.equal(state.accent, '#00ffcc');
    assert.equal(state.injectedCss, '.demo{color:#fff}');
    assert.equal(state.overlays.length, 1);
    assert.equal(state.windows.length, 1);
    assert.equal(state.shortcuts.length, 1);
    assert.equal(state.trayItems.length, 1);
    assert.equal(state.storage.lastShortcut, 'ping');
    assert.equal(state.storage.lastTray, 'ping');
    assert.deepEqual(state.openedClips, ['c0']);
    sandbox.cleanupTimers();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('scaffoldPlugin creates a v2.1.5 plugin and packPlugin scrubs secrets', () => {
  const work = makeTempDir('hc-pack-');
  const pluginDir = path.join(work, 'demo-plugin');
  const outDir = path.join(work, 'dist');
  try {
    scaffoldPlugin(pluginDir, {
      id: 'demo-plugin',
      name: 'Demo Plugin',
      description: 'Demo description',
      author: 'Tester'
    });

    const validation = validatePluginDir(pluginDir);
    assert.equal(validation.valid, true);
    assert.equal(validation.errors.length, 0);

    const manifestPath = path.join(pluginDir, 'plugin.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    manifest.config.apiToken = 'super-secret-token';
    manifest.configSchema.apiToken = { label: 'API Token', type: 'password', default: '' };
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');
    fs.writeFileSync(path.join(pluginDir, 'history.jsonl'), '{"a":1}\n', 'utf8');

    const packed = packPlugin(pluginDir, outDir);
    assert.ok(packed.scrubbedFields.includes('apiToken'));
    assert.ok(packed.excludedFiles.includes('history.jsonl'));
    const packedManifest = JSON.parse(fs.readFileSync(path.join(outDir, 'plugin.json'), 'utf8'));
    assert.equal(packedManifest.config.apiToken, '');
    assert.equal(validatePluginDir(outDir).valid, true);
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
});

test('validate --strict fails only when validation has warnings or errors', () => {
  const dir = makeTempDir('hc-strict-');
  const validate = (...args) => spawnSync(process.execPath, [CLI_PATH, 'validate', ...args], { encoding: 'utf8' });
  try {
    const manifest = {
      id: 'strict-demo', name: 'Strict Demo', version: '1.0.0', description: 'CLI test',
      main: 'index.js', enabled: true, config: {}, configSchema: {}
    };
    writePlugin(dir, manifest, 'module.exports = {};');
    assert.equal(validate('--strict', dir).status, 0);

    writePlugin(dir, { ...manifest, icon: 'not-a-known-icon' });
    const normal = validate(dir);
    assert.equal(normal.status, 0);
    assert.match(normal.stdout, /\[PASS\]/);
    assert.match(normal.stderr, /\[WARN\] UNKNOWN_ICON/);

    const strict = validate(dir, '--strict');
    assert.equal(strict.status, 1);
    assert.match(strict.stderr, /\[WARN\] UNKNOWN_ICON/);
    assert.match(strict.stderr, /\[FAIL\].*0 errors, 1 warnings/);
    assert.doesNotMatch(strict.stdout, /\[PASS\]/);

    writePlugin(dir, { ...manifest, id: '' });
    assert.equal(validate(dir, '--strict').status, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('CLI validate and test exit 0 on scaffolded v2.1.5 plugin', () => {
  const work = makeTempDir('hc-cli-');
  const pluginDir = path.join(work, 'cli-demo');
  try {
    execFileSync(process.execPath, [CLI_PATH, 'init', pluginDir, '--name', 'CLI Demo'], { encoding: 'utf8' });
    const validateOut = execFileSync(process.execPath, [CLI_PATH, 'validate', pluginDir], { encoding: 'utf8' });
    assert.match(validateOut, /\[PASS\]/);
    const testOut = execFileSync(process.execPath, [CLI_PATH, 'test', pluginDir], { encoding: 'utf8' });
    assert.match(testOut, /\[PASS\]/);
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
});
