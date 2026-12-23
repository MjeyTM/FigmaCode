# Contributing to FigmaCode

Use Node.js 22.14 or newer on Linux or macOS. Run this workflow from the repository root.

```sh
npm ci
npm run build
npm run docs
npm test
npm audit --omit=dev
```

## Structure

- `figctl` parses CLI arguments and starts the stdio server on demand.
- `client.mjs` generates the paired plugin and exposes a JavaScript client.
- `bridge.mjs` authenticates the loopback transport and routes one command per file at a time.
- `src/catalog.mjs` defines strict inputs, command classes and batch references. This is the source for the agent schemas, plugin lists and documentation.
- `plugin/commands.ts` and `plugin/features.ts` implement local operations using Figma's Plugin API.
- `plugin/ui.template.html` contains the unpaired widget. The build inserts the signing library and its license.
- `src/mcp.mjs` and `src/cloud.mjs` implement discovery and optional hosted tool forwarding.

When adding a command, classify the access mode, add its schema and editor handler, test validation and add an example. Check both success and failure. Credentials, captured design assets, absolute path dependencies and machine-specific settings must stay out of version control. Commit regenerated `plugin/catalog.ts`, `plugin/main.js`, `plugin/ui.html` and `docs/COMMANDS.md` together with source changes.

Tests use disposable data directories, mock editor objects, the real MCP SDK, and an isolated local bridge on ports 49871 and 49872. Tests do not require a Figma login. To check a change in Figma, import the paired plugin into a blank disposable document and use the recipes under `examples/`. Avoid production edits for smoke tests. Verify fonts, styles, component linkage and the editor's undo history manually when they change.

Contributions are distributed under GPL-3.0-only. Preserve third-party license notices.
