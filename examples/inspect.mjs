import { start, status, run } from '../client.mjs';

await start();
const { sessions } = await status();
const selected = sessions.find((s) => s.session === process.env.FIGMA_SESSION);
if (!selected) {
  console.error('Pin FIGMA_SESSION to one of these active sessions:', sessions);
  process.exitCode = 1;
} else {
  const info = await run({ op: 'info' }, selected.session);
  console.log(JSON.stringify(info, null, 2));
  if (info.selection.length === 1) {
    const id = info.selection[0].id;
    console.log(await run({ op: 'get_design_context', id, depth: 1 }, selected.session));
  }
}
