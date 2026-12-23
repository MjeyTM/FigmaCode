# FigmaCode

[![Tests](https://github.com/MjeyTM/FigmaCode/actions/workflows/ci.yml/badge.svg)](https://github.com/MjeyTM/FigmaCode/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-GPLv3-316652)](LICENSE)

Control a Figma document from an AI agent, a terminal or a Node.js script. Inspect a frame, create reusable components, bind color variables, export a screenshot and compare the result. A small widget connects only the files you open it in.

[Install](#quick-start) · [Connect an AI agent](docs/CLIENTS.md) · [Command reference](docs/COMMANDS.md) · [Agent instructions](AGENTS.md) · [Security](SECURITY.md)

![FigmaCode connection widget in its compact and expanded states](docs/widget.png)

FigmaCode includes **60 local operations**, session discovery, three MCP prompts and three resources. The optional cloud connection also forwards the tools, prompts and resources available to your account on Figma’s official MCP server.

## Quick start

You need Node.js 22.14 or newer, Git, and a desktop editor that can load development plugins. The local bridge uses a Unix socket on Linux or macOS. Figma Linux is the primary tested desktop. Windows is currently unsupported. Node.js and the editor must run on the same machine and user account.

### 1. Install and start

```sh
git clone https://github.com/MjeyTM/FigmaCode.git
cd FigmaCode
npm ci --ignore-scripts
node figctl start
```

The last command prints the absolute path of a paired `manifest.json`. Use that path when importing. The manifest in this repository is an unpaired template. Keep the paired directory private.

### 2. Connect one document

1. Open a scratch design. In **Plugins → Development → Import plugin from manifest…**, select the file printed by the command. On Linux, Ctrl+L lets you paste the path.
2. Run **Plugins → Development → FigmaCode**. Leave the widget open. Its green light indicates a connection.
3. Click the status row to see the file and session ID. Choose a corner or click **Lock** to reject new local changes while keeping reads available.
4. Run `node figctl status`. Match the session to your file. Reopening the plugin creates a fresh session.

### 3. Inspect and build

Replace the example ID with the ID from your widget. The last command adds a component, two labels and a linked instance to the active page. Run it in your scratch document.

```sh
export FIGMA_SESSION='012345abcdef'
node figctl info
node figctl tree --depth 2
node figctl validate examples/card.json
node figctl batch examples/card.json
```

The result contains the real node IDs. For example, if the component ID is `1:2`, inspect and export it with these commands.

```sh
node figctl get '1:2'
node figctl export '1:2' card.png --scale 2
```

Use `node figctl stop` to stop the bridge. Import the manifest once, then run the plugin in each file you want to connect. Start the bridge again manually or let the MCP process start it.

## Connect your agent

For MCP clients supporting stdio, register a local server with the absolute path to the executable from this checkout. Use `realpath figctl` to obtain it. Replace the sample path below.

```json
{
  "mcpServers": {
    "figmacode": {
      "command": "node",
      "args": ["/absolute/path/to/FigmaCode/figctl", "mcp"]
    }
  }
}
```

The server starts read-only. Add `"--write"` to the arguments for edits. Add `"--allow-delete"` alongside it only if the local remove tool is needed. Pin one file with `"--session", "012345abcdef"`. The [client guide](docs/CLIENTS.md) covers Codex, Claude Code, Cursor, VS Code, terminal agents and JavaScript. Give agents the [operating guide](AGENTS.md) or install the [portable skill](skills/figmacode/SKILL.md).

Try this first prompt with one frame selected.

> Find my connected FigmaCode file, inspect the selected frame and show its screenshot. Report which components and variables it uses. Leave the document unchanged.

## What you can do

| Task | Local capabilities |
| --- | --- |
| Understand a file | Read selection, pages, CSS, XML, geometry, fonts, component definitions and layer trees |
| Design | Create native layers, style text, apply auto layout, add grids, group, arrange and distribute siblings |
| Build a design system | Create components, variants and instances, define variables and modes, bind colors, export CSS tokens |
| Review changes | Validate JSON recipes, compare snapshots, check small text and missing fonts, inspect layer names |
| Deliver assets | Import self-contained SVGs or base64 images, export PNG, JPG, SVG or PDF, configure export settings |
| Prototype and diagram | Set click navigation in Design, create sticky notes and connectors in FigJam |
| Operate locally | Pin a document session, restrict writes, record optional metadata-only audit events and move the widget to any corner |

Run `node figctl commands` for the machine-readable catalog or `node figctl schema update` for the exact input schema. The CLI exposes the entire catalog using `node figctl call OPERATION 'JSON'`. Use `-` to read JSON from standard input.

### More examples

- [Component recipe](examples/card.json) creates a reusable card with one instance.
- [Design system recipe](examples/system.json) creates a styled button with a bound color variable.
- [FigJam diagram](examples/diagram.json) creates three connected steps using `node figctl call generate_diagram - < examples/diagram.json` in a FigJam session.
- [JavaScript client](examples/inspect.mjs) reads selection and design context using `node examples/inspect.mjs`.

## Local and hosted capabilities

Local commands use the Figma Plugin API and a private bridge. No Figma access token is required. Figma still syncs the file, and your AI client may send tool outputs to its model provider.

To add hosted capabilities, opt in with `node figctl mcp --cloud --write`. This opens a separate OAuth connection through `mcp-remote` to [Figma’s official server](https://developers.figma.com/docs/figma-mcp-server/). Hosted tools carry a `cloud_` prefix. Available operations depend on [Figma's catalog](https://developers.figma.com/docs/figma-mcp-server/tools-and-prompts/), your plan, file permissions and quotas. Examples include comments, branches, HTML capture, Code Connect publishing, AI generation, Make, video and shaders.

**Cloud access is a separate permission boundary.** The widget lock, local session pin, local audit log and local delete switch do not govern cloud calls. Without `--write`, only hosted tools marked read-only by the upstream server are exposed. Avoid enabling the cloud connection for untrusted clients. See the [capability comparison](docs/CAPABILITIES.md) for limitations.

## Upgrading from a development build

Stop the old bridge before starting this version. The generated manifest path is stable. Close the old panel and reopen FigmaCode to load the new code. A session reporting protocol 1 supports only basic inspection and exports until reopened. The public package excludes personal design payloads and project-specific commands.

## Troubleshooting

| Symptom | Action |
| --- | --- |
| No sessions | Run `node figctl doctor`, then open the plugin in the target design. |
| Wrong version or stale ID | Close the widget, stop the old bridge, run `node figctl start` from the updated checkout, reopen the plugin and refresh the ID. |
| Waiting for connection | Verify you imported the generated manifest. Check that the local port is free. Reopen after changing configuration. |
| Missing tool | Check write flags, editor type, selected MCP server and hosted permissions. Restart the client after changing its configuration. |
| Busy or uncertain result | Wait for the active command, inspect the affected nodes and verify the outcome before attempting another write. |
| Font unavailable | Query `fonts` for an exact family and style available in this editor. |

For local diagnostics, run `node figctl help`. For development and CI instructions, read [CONTRIBUTING.md](CONTRIBUTING.md).

## License

Copyright © 2026 MjeyTM. FigmaCode is free software under the [GNU General Public License version 3](LICENSE), GPL-3.0-only. The bundled signing library retains its [MIT notice](plugin/ui.html). This independent project is unaffiliated with Figma.
