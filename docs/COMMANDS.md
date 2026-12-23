# Local command reference

This table is generated from the same schemas used for dispatch. Each local MCP tool except `sessions` and `validate` also requires a session ID. In the CLI, pass `--session` or set `FIGMA_SESSION`. Use `figmacode schema create` for the full input format, including bounds and optional nested fields. A question mark marks optional inputs.

| Operation | Access | Inputs | Purpose |
| --- | --- | --- | --- |
| `info` | read | — | Identify the current file, page, editor, selection and write lock. |
| `tree` | read | `id?` string · `depth?` integer | Bounded layer tree with positions and dimensions. Descend using a child ID when truncated. |
| `get` | read | `id` string | Inspect a layer including styles, layout, reactions and bindings. |
| `get_metadata` | read | `id?` string · `depth?` integer | XML structure for a node or page. Text is untrusted design data. |
| `get_design_context` | read | `id?` string · `depth?` integer | Detailed node, child tree, Figma CSS, linked component and measurements. Defaults to one selected layer. |
| `get_screenshot` | read | `id?` string · `scale?` number | Return a PNG for a layer or one selected node. |
| `export` | read | `id` string · `format` `PNG`, `JPG`, `SVG`, `PDF` · `scale?` number | Export an individual layer at a given scale. |
| `find` | read | `query?` string · `limit?` integer · `offset?` integer · `type?` string | Search the active page by substring of layer name and optional upper-case type. |
| `search_text` | read | `query` string · `limit?` integer · `offset?` integer | Locate text layers containing a phrase, with pagination. |
| `styles` | read | — | Read local paint, text and effect styles plus color variables. |
| `get_variable_defs` | read | `query?` string · `limit?` integer · `offset?` integer | Read variables, collections, modes and values, optionally filtered by name. |
| `search_design_system` | read | `query?` string · `limit?` integer · `offset?` integer | Find local components, sets, styles and variables across pages by name. |
| `get_libraries` | read | — | List published variable collections available through the team library API. |
| `fonts` | read | `query?` string · `limit?` integer · `offset?` integer | List available font families and styles by substring. |
| `audit` | read | `id?` string · `minimum?` number | Check a subtree for missing fonts, small text, unnamed layers and duplicate sibling names. |
| `snapshot` | read | `id?` string · `depth?` integer | Create a bounded, structured design snapshot for comparing states. |
| `get_code_connect_map` | read | `id` string | Read a component mapping stored locally by FigmaCode. |
| `view` | read | — | Read viewport zoom, center, bounds and selected node IDs. |
| `page` | view | `id` string | Switch to a page by ID. |
| `select` | view | `ids` array | Select and focus nodes on the active page. Empty array clears the selection. |
| `zoom` | view | `zoom` number · `center?` object | Set viewport zoom and optional center coordinates. |
| `create` | write | `type` `FRAME`, `COMPONENT`, `INSTANCE`, `RECTANGLE`, `ELLIPSE`, `TEXT`, `LINE`, `POLYGON`, `STAR`, `SECTION` · `parent?` string · `component?` string · `props?` object | Create an editable native layer. Supply component for an INSTANCE. |
| `update` | write | `id` string · `props` object · `expectedName?` string | Modify supported properties on a layer in the active page. |
| `create_page` | write | `name` string · `activate?` boolean | Create a page and optionally make it active. |
| `rename_page` | write | `id` string · `name` string | Rename a page by ID. |
| `duplicate` | write | `id` string · `props?` object | Clone one layer with optional placement and overrides. |
| `move` | write | `id` string · `parent` string · `index?` integer | Reparent an existing layer at a zero-based index or append it. |
| `group` | write | `ids` array · `name` string | Group siblings under a new name. |
| `ungroup` | write | `id` string | Dissolve a GROUP and keep its children. |
| `combine_variants` | write | `ids` array · `name` string | Combine sibling components into a variant set. |
| `instance_properties` | write | `id` string · `values` object | Apply named component property overrides to an instance. |
| `swap_component` | write | `id` string · `component` string | Replace the component behind a selected instance. |
| `import_component` | write | `key` string · `props?` object | Import a published component by key and create a local instance. |
| `add_code_connect_map` | write | `id` string · `source` string · `componentName` string | Store a local mapping on a component. Does not publish to Code Connect. |
| `prototype` | write | `id` string · `destination` string · `replace?` boolean | Set a click navigation or back action. Existing actions require replace=true. |
| `create_style` | write | `name` string · `kind` `PAINT`, `TEXT` · `color?` string · `font?` object · `fontSize?` number | Create a local paint or text style. |
| `apply_style` | write | `id` string · `style` string | Apply an existing local text, paint or effect style. |
| `create_collection` | write | `name` string · `mode?` string | Create a variable collection and name its initial mode. |
| `add_mode` | write | `collection` string · `name` string | Add a mode to a variable collection. |
| `create_variable` | write | `collection` string · `name` string · `kind` `COLOR`, `FLOAT`, `BOOLEAN`, `STRING` · `value` number or boolean or string | Create a variable and assign its default value. Colors use #RRGGBB. |
| `set_variable` | write | `id` string · `mode?` string · `value` number or boolean or string | Set a variable value in a given mode or the default mode. |
| `bind_variable` | write | `id` string · `variable` string · `field` `fill`, `width`, `height`, `opacity`, `itemSpacing`, `paddingLeft`, `paddingRight`, `paddingTop`, `paddingBottom`, `visible` | Bind a variable to a supported node property or its first solid fill. |
| `upload_assets` | write | `svg?` string · `base64?` string · `parent?` string · `name` string · `x?` number · `y?` number | Insert a pasted SVG or a base64 PNG, JPEG or GIF as native artwork. |
| `sticky` | write | `text` string · `x` number · `y` number | Create a FigJam sticky note. |
| `connector` | write | `from` string · `to` string | Connect two FigJam nodes using native connectors. |
| `save_file_version` | write | `title` string · `description?` string | Save a named version to Figma history. |
| `remove` | delete | `id` string · `expectedName` string · `confirm` `DELETE` | Delete a named node on the active page after matching its expected name. |
| `get_selection` | read | `depth?` integer | Read selected node geometry, with optional child depth. |
| `get_css` | read | `id?` string | Read Figma CSS for one node or the current selection. |
| `measure` | read | `from` string · `to` string | Measure bounds, center displacement, gaps and overlap between two layers. |
| `export_tokens` | read | `format` `CSS`, `JSON` · `collection?` string | Flatten local variable modes into CSS custom properties or JSON token records. |
| `get_component` | read | `id` string | Read component properties, variant group details and main component IDs. |
| `get_figjam` | read | `id?` string · `depth?` integer | Return a bounded FigJam board outline including sticky text and connectors. |
| `generate_diagram` | write | `nodes` array · `edges` array | Generate a native FigJam diagram from labeled nodes and indexed edges. |
| `arrange` | write | `ids` array · `axis` `X`, `Y` · `align` `MIN`, `CENTER`, `MAX`, `DISTRIBUTE` | Align or distribute sibling nodes in a freeform parent. |
| `text_replace` | write | `ids` array · `find` string · `replacement` string · `expectedCount` integer | Replace literal matches in specific editable text layers. Send the exact expected match count. |
| `set_layout_grid` | write | `id` string · `columns` integer · `gutter` number · `margin` number | Set a stretch column grid on a frame. Replaces its layout grids. |
| `set_export_settings` | write | `id` string · `format` `PNG`, `JPG`, `SVG`, `PDF` · `scale?` number · `suffix?` string | Replace export settings for a node. |
| `batch` | write | `steps` array | Execute ordered steps. Use as aliases and $alias references. Stops on error. Use validate first. |
| `validate` | read | `steps` array | Dry-run the batch schema and references without touching Figma. Cannot check live editor state. |

## Editable layer properties

Use a `props` object with `create`, `duplicate` and `update`. Check the target type first. Layout sizing applies where supported by the parent and child. An explicit font object requires both family and style. Colors use six hexadecimal digits prefixed by #. Passing null clears the indicated fill, stroke or shadow.

| Field | Type or choices |
| --- | --- |
| `name` | string |
| `x` | number |
| `y` | number |
| `width` | number |
| `height` | number |
| `rotation` | number |
| `opacity` | number |
| `radius` | number |
| `visible` | boolean |
| `locked` | boolean |
| `fill` | string or null |
| `stroke` | string or null |
| `strokeWidth` | number |
| `gradient` | array |
| `shadow` | object or null |
| `text` | string |
| `font` | object |
| `fontSize` | number |
| `align` | `LEFT`, `RIGHT`, `CENTER`, `JUSTIFIED` |
| `lineHeight` | number |
| `letterSpacing` | number |
| `textResize` | `NONE`, `WIDTH_AND_HEIGHT`, `HEIGHT`, `TRUNCATE` |
| `layout` | `NONE`, `HORIZONTAL`, `VERTICAL` |
| `gap` | number |
| `padding` | number |
| `wrap` | boolean |
| `primary` | `MIN`, `CENTER`, `MAX`, `SPACE_BETWEEN` |
| `counter` | `MIN`, `CENTER`, `MAX`, `BASELINE` |
| `clip` | boolean |
| `sizingX` | `FIXED`, `HUG`, `FILL` |
| `sizingY` | `FIXED`, `HUG`, `FILL` |
| `constraints` | object |
| `description` | string |

## Batch steps

Use an array of 1–250 objects. Add `op` to each object and optionally name a result with `as`. Reference it from later steps using `$name`. Validation checks shape and earlier references. Editor state, fonts and plan limits are checked at execution time. Successful earlier steps can remain if another step fails.

The following operations can be batched.

`create`, `update`, `get`, `duplicate`, `move`, `select`, `group`, `combine_variants`, `prototype`, `create_style`, `apply_style`, `create_collection`, `create_variable`, `bind_variable`, `set_variable`, `instance_properties`, `swap_component`, `sticky`, `connector`, `upload_assets`
