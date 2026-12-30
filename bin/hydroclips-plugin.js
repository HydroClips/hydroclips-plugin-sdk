#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const pkg = require('../package.json');
const {
  validatePluginDir,
  createPluginSandbox,
  scaffoldPlugin,
  packPlugin
} = require('../src');

function parseFlags(args) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const next = args[i + 1];
      if (key !== 'strict' && next !== undefined && !next.startsWith('--')) {
        flags[key] = next;
        i++;
      } else {
        flags[key] = true;
      }
    } else {
      positional.push(arg);
    }
  }
  return { positional, flags };
}

function copyDirRecursive(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function printHelp() {
  console.log(`hydroclips-plugin v${pkg.version} (HydroClips Native v2.1.5)

Usage:
  hydroclips-plugin init <dir> [--id <id>] [--name <name>] [--author <author>] [--description <desc>]
  hydroclips-plugin validate <dir>
  hydroclips-plugin test <dir>
  hydroclips-plugin pack <dir> [outDir]
  hydroclips-plugin --help
  hydroclips-plugin --version

Validation:
  hydroclips-plugin validate <dir> --strict   Fail on warnings as well as errors.
`);
}

async function runSmokeTest(pluginDir) {
  const resolved = path.resolve(pluginDir);
  const validation = validatePluginDir(resolved);
  if (!validation.valid) {
    console.error(`Validation failed for ${resolved}:`);
    for (const err of validation.errors) {
      console.error(`  [ERROR] ${err.code}: ${err.message}`);
    }
    return 1;
  }

  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'hc-sdk-test-'));
  const tempPluginDir = path.join(tempRoot, path.basename(resolved));
  let sandbox = null;
  try {
    copyDirRecursive(resolved, tempPluginDir);
    sandbox = createPluginSandbox(tempPluginDir, {
      mockOnlyFetch: true,
      persistManifest: false,
      initialClips: [
        {
          id: 'clip-initial-1',
          name: 'Smoke Test Replay',
          filePath: 'C:\\Videos\\HydroClips\\SmokeTestReplay.mp4',
          duration: 18.5,
          size: 4200000,
          createdAt: '2026-12-28T12:00:00.000Z',
          type: 'instant_replay',
          driveStatus: 'idle',
          audioTracks: [
            { index: 0, role: 'mix', label: 'Mixed Audio' },
            { index: 1, role: 'system', label: 'Desktop Audio' },
            { index: 2, role: 'microphone', label: 'Microphone' }
          ]
        }
      ]
    });

    sandbox.load();
    await sandbox.init();
    await sandbox.emitRecordingStart();
    await sandbox.emitClipSaved({
      id: 'clip-manual-1',
      name: 'Smoke Test Manual',
      filePath: 'C:\\Videos\\HydroClips\\SmokeTestManual.mp4',
      duration: 12.5,
      size: 2500000,
      createdAt: '2026-12-28T12:05:00.000Z',
      type: 'manual',
      driveStatus: 'idle',
      audioTracks: [
        { index: 0, role: 'system', label: 'Desktop Audio' },
        { index: 1, role: 'microphone', label: 'Microphone' }
      ]
    });
    await sandbox.emitScreenshot({
      id: 'shot-1',
      name: 'Smoke Test Shot',
      filePath: 'C:\\Videos\\HydroClips\\SmokeTestShot.png',
      duration: 0,
      size: 420000,
      createdAt: '2026-12-28T12:06:00.000Z',
      type: 'screenshot',
      driveStatus: 'idle'
    });
    await sandbox.emitRecordingStop();

    const stateAfterHooks = sandbox.getState();
    for (const sc of stateAfterHooks.shortcuts) {
      await sandbox.emitShortcut(sc.id);
    }
    for (const item of stateAfterHooks.trayItems) {
      await sandbox.emitTrayClick(item.id);
    }

    const actionIds = new Set();
    for (const btn of stateAfterHooks.buttons) {
      if (btn.actionId) actionIds.add(btn.actionId);
    }
    for (const tab of stateAfterHooks.tabs) {
      if (Array.isArray(tab.actions)) {
        for (const act of tab.actions) {
          if (act.actionId) actionIds.add(act.actionId);
        }
      }
    }

    for (const actionId of actionIds) {
      const res = await sandbox.invokeAction(actionId, { source: 'cli-smoke-test' });
      if (!res.success) {
        const msg = String(res.error || '');
        const isExpectedUnconfigured = /webhook|https|endpoint|configure|channel|api url|api key|route/i.test(msg);
        if (!isExpectedUnconfigured) {
          console.error(`  [ERROR] Action "${actionId}" failed: ${msg}`);
          return 1;
        }
        console.log(`  [INFO] Action "${actionId}" rejected cleanly (unconfigured): ${msg}`);
      } else {
        console.log(`  [OK] Action "${actionId}" succeeded`);
      }
    }

    const finalState = sandbox.getState();
    console.log(
      `[PASS] ${finalState.manifest.id} (buttons=${finalState.buttons.length}, tabs=${finalState.tabs.length}, windows=${finalState.windows.length}, overlays=${finalState.overlays.length}, shortcuts=${finalState.shortcuts.length}, tray=${finalState.trayItems.length}, logs=${finalState.logs.length})`
    );
    return 0;
  } finally {
    if (sandbox) sandbox.cleanupTimers();
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
}

async function main() {
  const argv = process.argv.slice(2);
  if (argv.length === 0 || argv.includes('--help') || argv.includes('-h')) {
    printHelp();
    process.exitCode = 0;
    return;
  }
  if (argv.includes('--version') || argv.includes('-v')) {
    console.log(pkg.version);
    process.exitCode = 0;
    return;
  }

  const command = argv[0];
  const { positional, flags } = parseFlags(argv.slice(1));

  if (command === 'init') {
    const dir = positional[0];
    if (!dir) {
      console.error('Usage: hydroclips-plugin init <dir>');
      process.exitCode = 1;
      return;
    }
    const result = scaffoldPlugin(dir, {
      id: flags.id,
      name: flags.name,
      author: flags.author,
      description: flags.description
    });
    console.log(`Scaffolded plugin in ${result.targetDir}: ${result.files.join(', ')}`);
    return;
  }

  if (command === 'validate') {
    const dir = positional[0];
    if (!dir) {
      console.error('Usage: hydroclips-plugin validate <dir>');
      process.exitCode = 1;
      return;
    }
    const result = validatePluginDir(dir);
    for (const warn of result.warnings) {
      console.warn(`[WARN] ${warn.code}: ${warn.message}`);
    }
    for (const err of result.errors) {
      console.error(`[ERROR] ${err.code}: ${err.message}`);
    }
    const failOnWarnings = flags.strict && result.warnings.length > 0;
    if (result.valid && !failOnWarnings) {
      console.log(`[PASS] ${path.resolve(dir)} (${result.errors.length} errors, ${result.warnings.length} warnings)`);
      process.exitCode = 0;
    } else {
      console.error(`[FAIL] ${path.resolve(dir)} (${result.errors.length} errors, ${result.warnings.length} warnings)`);
      process.exitCode = 1;
    }
    return;
  }

  if (command === 'test') {
    const dir = positional[0];
    if (!dir) {
      console.error('Usage: hydroclips-plugin test <dir>');
      process.exitCode = 1;
      return;
    }
    const code = await runSmokeTest(dir);
    process.exitCode = code;
    return;
  }

  if (command === 'pack') {
    const dir = positional[0];
    if (!dir) {
      console.error('Usage: hydroclips-plugin pack <dir> [outDir]');
      process.exitCode = 1;
      return;
    }
    const outDir = positional[1] || path.join(path.resolve(dir), 'dist');
    const result = packPlugin(dir, outDir);
    console.log(`Packed ${result.copiedFiles.length} files to ${result.outputDir}`);
    if (result.excludedFiles.length > 0) {
      console.log(`Excluded: ${result.excludedFiles.join(', ')}`);
    }
    if (result.scrubbedFields.length > 0) {
      console.log(`Scrubbed password fields: ${result.scrubbedFields.join(', ')}`);
    }
    return;
  }

  console.error(`Unknown command: ${command}`);
  printHelp();
  process.exitCode = 1;
}

main().catch((error) => {
  console.error(error && error.stack ? error.stack : String(error));
  process.exitCode = 1;
});
