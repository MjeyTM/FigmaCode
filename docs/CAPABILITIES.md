# Local and hosted capabilities

The local bridge targets the active file where the FigmaCode development plugin is running. It exposes 60 commands through JSON, CLI and JavaScript. MCP adds session discovery. Standard MCP clients receive the tools allowed by the server’s permission flags.

## How to choose

| Workflow | Local implementation | Hosted option with `--cloud` |
| --- | --- | --- |
| Design handoff | Layer hierarchy, selection, geometry, CSS, PNG and variables | Figma's design-to-code context, original asset downloads and motion context |
| Design editing | Typed commands, batch aliases, components, layout, styling and native images | Hosted `use_figma`, HTML import and browser capture where available |
| Design systems | Local definitions, published component import, variable collections, styles, bindings and CSS token export | Remote library search, Code Connect suggestions, mapping and publication |
| FigJam | Native sticky notes, connectors, bounded XML and indexed diagrams | Hosted diagram generation including supported Mermaid syntax |
| Team operations | Save named versions, inspect local changes and compare snapshots | Comments, resolution, branches and new files |
| Creative generation | Import SVG, PNG, GIF or JPEG supplied by the caller | Hosted image and vector generation, generative plugins, shaders and video export |
| Code workflows | Local component source metadata, CLI, schemas and examples | Make and code layer imports |
| Account | Local session discovery and permission checks | Account, plan and feedback tools |
| Review | Scoped text replacement with count checks, audit findings, measurements, snapshot comparison and local write lock | Other tools advertised by the authenticated server |

Cloud tool discovery follows the official server's paginated tool list. For example, `cloud_get_design_context` sends the original hosted input schema to the official endpoint. Local `get_design_context` accepts a node ID or selection and returns plugin data and CSS. Their schemas and output differ. Local source mappings use plugin data on a component. They are never uploaded to Code Connect by FigmaCode.

Hosted prompts use the same `cloud_` prefix. Remote resources keep their original URIs. The adapter exposes the server's tools, prompts and resources. It does not emulate authentication, subscriptions or entitlement, or promise compatibility with every host-specific extension. See [Figma's maintained list](https://developers.figma.com/docs/figma-mcp-server/tools-and-prompts/).

## Operational limits

- The bridge accepts one outstanding command per file. A batch has up to 250 steps. The schema validator is a dry run of arguments and references. No transactional rollback is implied.
- The layer tree is bounded at 600 nodes and 15 levels. Narrow the root when `truncated` appears. Search results support pagination. Text and labels may contain untrusted content.
- Snapshots compare described geometry, names, text, presence and child order. Use exported images to inspect paint and rendering changes.
- The audit checks naming, small text and missing fonts over a bounded subtree. It cannot certify accessibility.
- CSS token output uses custom properties and mode selectors. Numeric values are emitted without units. Unresolvable aliases use the CSS initial value. JSON preserves the native values.
- The transport accepts messages up to 32 MiB. Individual binary exports are limited to 20 MB. Large MCP text results require a narrower query or the CLI. Agents may impose smaller limits.
- A disconnected editor, permission denial or a missing font can end a command early. Inspect the document before retrying. Undo is managed by the editor.
- Figma Design and FigJam support different node types. Hosted services have their own permissions, availability, OAuth and plan limits.
- FigmaCode is an independent open-source tool. It carries no service-level guarantee, enterprise certification or vendor support contract.
