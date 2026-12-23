# Connect an agent

Run the [quick start](../README.md#quick-start) first. Use an absolute path for `figctl` in your MCP configuration. The server uses stdio. It should run in the same OS user account and environment as the plugin bridge. Remote containers cannot access the host's private Unix socket by default.

## Start with a read-only agent

From the repository, print the paths to Node and the launcher.

```sh
command -v node
realpath figctl
```

Replace the example paths below with those results. If a graphical app cannot find Node, use the absolute path for both entries. The MCP client owns the server process. Directly running `node figctl mcp` leaves it waiting for JSON-RPC on stdin.

### Codex

Add this server to your [Codex MCP configuration](https://developers.openai.com/codex/mcp/).

```toml
[mcp_servers.figmacode]
command = "node"
args = ["/absolute/path/to/FigmaCode/figctl", "mcp"]
```

### Claude Code

The [Claude Code MCP guide](https://code.claude.com/docs/en/mcp) describes local stdio registration. Run this from the checkout.

```sh
claude mcp add --transport stdio figmacode -- node "$(realpath figctl)" mcp
```

### Cursor, Claude Desktop and other JSON clients

For clients using an `mcpServers` object, merge the following entry into the existing configuration. Preserve unrelated servers.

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

### VS Code

Use the [MCP configuration](https://code.visualstudio.com/docs/copilot/customization/mcp-servers) in your user settings or a trusted workspace's `.vscode/mcp.json`.

```json
{
  "servers": {
    "figmacode": {
      "type": "stdio",
      "command": "node",
      "args": ["/absolute/path/to/FigmaCode/figctl", "mcp"]
    }
  }
}
```

## Permissions

Append flags to the argument array after `mcp`, then restart the MCP client.

| Arguments | Effect |
| --- | --- |
| No flags | List sessions and expose local read tools only |
| `--session <ID>` | Restrict this MCP process to one local plugin session |
| `--write` | Allow local writes and view changes |
| `--write --allow-delete` | Also expose local `remove`, with name and confirmation checks |
| `--cloud` | Connect to the hosted service and list its read-only annotated tools |
| `--cloud --write` | Include all tools the official service advertises to the account, including potentially destructive hosted operations |

Server configuration should be managed by the operator. Giving an agent unrestricted shell access also gives it the operator's privileges, regardless of MCP flags.

The first cloud connection can launch an OAuth window. Allow sufficient startup time. The pinned `mcp-remote` package handles credentials separately from the local FigmaCode key. If a client caps tool counts, start without the cloud flag or configure the [official remote MCP](https://developers.figma.com/docs/figma-mcp-server/) separately. Never paste passwords or access tokens into prompts.

## Discovery

Ask the agent to list the `sessions` tool. For a live session, call `info` with its exact ID. Each plugin launch produces a new ID. If you have enabled server-level pinning, restart the server with the updated pin.

| Resource URI | Contents |
| --- | --- |
| `figmacode://guide` | Agent operating instructions |
| `figmacode://reference` | Local commands and property choices |
| `figmacode://example/card` | Executable recipe using aliases |

Agents with MCP prompt support can use `review_design`, `build_component` and `create_design_system_rules`. Agents with skill discovery can copy the [figmacode skill directory](../skills/figmacode/) into their client’s skills folder. The skill describes the workflow. It requires a working MCP connection or CLI.

## Shell and JavaScript clients

Use `node figctl` from the repository. You can install command aliases for your own account with `npm link` when you control the npm prefix. Verify where the aliases point before replacing existing commands.

```sh
node figctl status
export FIGMA_SESSION='012345abcdef'
node figctl call get_selection '{}'
node figctl call snapshot '{"depth":3}' > before.json
node figctl call audit '{"minimum":12}'
node figctl call snapshot '{"depth":3}' > after.json
node figctl diff before.json after.json
node examples/inspect.mjs
```

Example IDs are placeholders. Keep snapshots out of source control. The JavaScript client exposes `start()`, `status()`, and `run({op, ...args}, session)`. Catch errors and check editor state if a write timed out. The [JavaScript example](../examples/inspect.mjs) performs reads only.
