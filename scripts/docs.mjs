import { catalog, jsonSchema, batchOps } from '../src/catalog.mjs';
import { writeFileSync } from 'node:fs';

const description = (schema) => {
  if (schema.enum) return schema.enum.map((v) => '\u0060' + v + '\u0060').join(', ');
  if (schema.const) return '\u0060' + schema.const + '\u0060';
  if (schema.anyOf) return schema.anyOf.map(description).join(' or ');
  if (schema.type === 'array') return 'array';
  if (schema.type === 'object') return 'object';
  return schema.type;
};
const lines = [
  '# Local command reference',
  '',
  'This table is generated from the same schemas used for dispatch. Each local MCP tool except `sessions` and `validate` also requires a session ID. In the CLI, pass `--session` or set `FIGMA_SESSION`. Use `figmacode schema create` for the full input format, including bounds and optional nested fields. A question mark marks optional inputs.',
  '',
  '| Operation | Access | Inputs | Purpose |',
  '| --- | --- | --- | --- |',
];
for (const tool of catalog.values()) {
  const spec = jsonSchema(tool.schema);
  const args = Object.entries(spec.properties)
    .map(
      ([k, v]) => '\u0060' + k + (spec.required?.includes(k) ? '' : '?') + '\u0060 ' + description(v),
    )
    .join(' · ');
  lines.push(
    '| `' + tool.op + '` | ' + tool.mode + ' | ' + (args || '—') + ' | ' + tool.description + ' |',
  );
}
lines.push(
  '',
  '## Editable layer properties',
  '',
  'Use a `props` object with `create`, `duplicate` and `update`. Check the target type first. Layout sizing applies where supported by the parent and child. An explicit font object requires both family and style. Colors use six hexadecimal digits prefixed by #. Passing null clears the indicated fill, stroke or shadow.',
  '',
  '| Field | Type or choices |',
  '| --- | --- |',
);
for (const [k, v] of Object.entries(
  jsonSchema(catalog.get('update').schema).properties.props.properties,
))
  lines.push('| `' + k + '` | ' + description(v) + ' |');
lines.push(
  '',
  '## Batch steps',
  '',
  'Use an array of 1–250 objects. Add `op` to each object and optionally name a result with `as`. Reference it from later steps using `$name`. Validation checks shape and earlier references. Editor state, fonts and plan limits are checked at execution time. Successful earlier steps can remain if another step fails.',
  '',
  'The following operations can be batched.',
  '',
  batchOps.map((n) => '`' + n + '`').join(', '),
  '',
);
writeFileSync('docs/COMMANDS.md', lines.join('\n'));
