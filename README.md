# hydroclips-plugin-sdk

Zero-dependency SDK, TypeScript definitions, static validator, **Web Worker** sandbox simulator, scaffolder, and packager for **HydroClips Native v2.1.5** plugins.

Built directly against the public [HydroClips Plugin Documentation](https://hydroclips.com/docs).

## Features (v2.0.0 — HydroClips Native v2.1.5)

- **TypeScript Definitions** (`types/index.d.ts`) — full v2.1.5 types for `plugin.json`, `context.storage`, `context.ui` (`injectCss`/`setAccent`), `context.window`, `context.windows`, `context.overlays`, `context.shortcuts`, `context.tray`, `context.clips`, `context.openExternal`, `audioTracks`, `edit`, and all lifecycle hooks.
- **Static Validator** (`validatePluginDir`) — enforces the 5 MB entry file cap, blocks removed/unavailable v2.1.5 APIs (`fs`, `Buffer`, `require`, ES `import`, `process`, `window`, `document`, `localStorage`, `XMLHttpRequest`, `importScripts`, `AbortController`, Electron APIs), checks manifest schema, icons, path traversal, and non-empty `password` config secrets.
- **Web Worker Sandbox Runner** (`createPluginSandbox`) — executes plugins inside an isolated `vm.Script` context exposing only v2.1.5 globals (`module`, `exports`, routed `console`, timers, text-only `path`, `__dirname`, `URL`, `URLSearchParams`, `TextEncoder`, `TextDecoder`) and enforces the 5 MB `storage` quota and 20-window limit.
- **Scaffolder** (`scaffoldPlugin`) — creates an async, XSS-safe, `context.storage`-based v2.1.5 starter plugin.
- **Packager** (`packPlugin`) — validates, excludes runtime logs/archives, and scrubs `password` fields before distribution.
- **CLI** (`hydroclips-plugin`) — `init`, `validate`, `test` (tests hooks, shortcuts, tray items & actions), and `pack`.

## Quick Start

Requires Node.js >= 18.0.0. Zero runtime dependencies.

```bash
node ./bin/hydroclips-plugin.js init ./my-plugin --id my-plugin --name "My Plugin" --author "Your Name"
node ./bin/hydroclips-plugin.js validate ./my-plugin
node ./bin/hydroclips-plugin.js test ./my-plugin
node ./bin/hydroclips-plugin.js pack ./my-plugin ./dist/my-plugin
```

By default, `validate` reports warnings without failing. For a CI check that also fails on warnings, run:

```sh
node ./bin/hydroclips-plugin.js validate ./my-plugin --strict
```

This returns exit code 1 for warnings or errors, and 0 for a clean plugin. Warnings are still listed separately from errors.

## HydroClips Native v2.1.5 Sandbox Summary

| Available | Removed / Absent in v2.1.5 |
| --- | --- |
| `module`, `exports`, routed `console` | `fs`, `Buffer` (removed in 2.1.5) |
| `path` (text-only), `__dirname` | `require`, ES-module `import`, `process` |
| `setTimeout`, `clearTimeout`, `setInterval`, `clearInterval` (auto-stopped on unload) | Browser `window`, `document`, `localStorage` |
| `URL`, `URLSearchParams`, `TextEncoder`, `TextDecoder`, `Promise`, `JSON` | Global `fetch`, `XMLHttpRequest`, `importScripts`, `AbortController` |
| `context.storage`, `fetch`, `openExternal`, `ui`, `window`, `windows`, `overlays`, `shortcuts`, `tray`, `clips` | Electron `ipcRenderer`, `desktopCapturer`, `app`, `BrowserWindow` |

## Companion Plugins

Explore 16 real, MIT-licensed v2.1.5 plugins built and tested with this SDK in [**`HydroClips/hydroclips-community-plugins`**](https://github.com/HydroClips/hydroclips-community-plugins) (click-through overlays, crosshair, chat dock, theme studio, audio inspector, OBS/DaVinci/Premiere markers, AI titles, Discord & multi-route webhooks).

## Contributing

Contributions are welcome! Browse open [`good first issue`](https://github.com/HydroClips/hydroclips-plugin-sdk/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22) tickets or read [CONTRIBUTING.md](CONTRIBUTING.md).

## Running Tests

```bash
npm test
```

## License

[MIT](LICENSE)
