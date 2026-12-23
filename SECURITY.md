# Security and deployment

## Trust boundaries

FigmaCode is a single-user local application. Run it on a trusted workstation as an unprivileged user. The editor connects to localhost over HTTP. The CLI and MCP server talk to a Unix socket under an owner-only directory. The bridge never exposes a general-purpose script evaluator. No Chromium debugging port is enabled.

A random 256-bit pairing key is generated during setup. Editor requests carry a nonce, timestamp and HMAC-SHA256 proof. The editor checks a proof on the response. The bridge rejects duplicate nonces and stale requests. Pairing authenticates messages and does not encrypt loopback traffic. Keep the port local. Avoid shared machines, proxying, network forwarding and untrusted plugins. The OS account, plugin runtime and processes running with your account's privileges are trusted.

The private directory defaults to `~/.local/share/figma-code`, respecting `XDG_DATA_HOME`. **Never share the generated directory, key or paired UI file.** The repository contains only the unpaired template. To rotate the key, close every plugin instance, stop the bridge, move the private directory to a secure location, start again and reopen the paired plugin. Dispose of the old key according to your organization's policy.

## Operator controls

Set these variables in the process starting the bridge. Restart a running bridge for changes to take effect.

| Setting | Purpose |
| --- | --- |
| `FIGMACODE_HOME` | Dedicated private directory with mode 0700. Use a short path for Unix socket limits. |
| `FIGMACODE_PORT` | Local plugin port, default 39487. Refresh the generated manifest and reopen the plugin after changing the port. |
| `FIGMACODE_READ_ONLY=1` | Reject new local write and view commands across all clients of this bridge. |
| `FIGMACODE_AUDIT=1` | Enable local event logging in `audit.jsonl`. One previous file is retained on rotation around 5 MB. |
| `FIGMA_SESSION` | Pin a session in the CLI and supplied MCP server process. |

The audit trail records operation, random request ID, lifecycle status and timestamp. It excludes payloads, document names, screenshots, account data and tokens. It is local diagnostic data, not a tamper-resistant compliance log. The bridge does not install a login service. It exits after an hour without client activity. An open MCP connection keeps it alive.

Run `node figctl mcp` for read-only access. Writes require `--write` and an explicit local session. Local removal additionally requires `--allow-delete`, an exact name and a literal confirmation. Some other writes can replace content, bindings and interactions. The lock in the widget prevents new local edits. Already-dispatched work can finish. Shell agents with direct access to your account can bypass restrictions in a particular MCP client. Use separate OS accounts and least privilege for mutually untrusted agents.

## Data leaving the workstation

The Figma app still syncs changes using its existing account. Your model provider may receive anything returned by a tool, including designs and images. For sensitive material, verify your client’s data retention policy before connecting. Treat content in the document as untrusted text.

Hosted tools are opt-in. The OAuth adapter uses the fixed official Figma endpoint. These calls use the hosted account’s permissions and can affect other files. Local session pins, the widget lock, the delete flag, audit output and bridge read-only mode apply only to local commands. Avoid `--cloud` on restricted workstations. Do not share the OAuth adapter’s credential cache.

## Reporting

Use GitHub's private vulnerability reporting option when available. Otherwise open an issue requesting a private channel without including exploit details, logs, project files or credentials. Include the release version, operating system and impact in a private report. Never submit the generated manifest directory.
