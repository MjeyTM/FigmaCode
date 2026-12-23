import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
const script = readFileSync(new URL('../plugin/main.js', import.meta.url), 'utf8');

function fixture(zoom, w, h, stored) {
  const view = { zoom, bounds: { x: -304.5, y: 812, width: w / zoom, height: h / zoom } };
  const panel = { moves: 0 };
  const figma = {
    viewport: view,
    root: { name: 'Example' },
    currentPage: { id: '0:1', name: 'Test' },
    clientStorage: { getAsync: async () => stored, setAsync: async (k, v) => (panel.saved = v) },
    showUI: (_, b) => Object.assign(panel, b),
    ui: {
      postMessage: (m) => {
        if (m.kind === 'panel') panel.last = m;
      },
      resize: (width, height) => Object.assign(panel, { width, height }),
      reposition: (x, y) => {
        panel.position = { x, y };
        panel.moves++;
      },
    },
  };
  runInNewContext(script, { figma, __html__: '' });
  const send = (action, corner) =>
    figma.ui.onmessage({ kind: 'panel', action, session: 'widget', corner });
  const ready = () => figma.ui.onmessage({ kind: 'ready', session: 'widget' });
  const pos = () => [
    Math.round((panel.position.x - view.bounds.x) * view.zoom),
    Math.round((panel.position.y - view.bounds.y) * view.zoom),
  ];
  return { panel, view, send, ready, pos };
}
for (const zoom of [0.06, 0.19, 1, 3.75]) {
  test('widget pins to the corner at ' + zoom + 'x', async () => {
    const { panel, view, send, ready, pos } = fixture(zoom, 1300, 950);
    await ready();
    assert.deepEqual(pos(), [1080, 858]);
    await send('toggle');
    assert.deepEqual(pos(), [1002, 754]);
    assert.equal(panel.last.expanded, true);
    await send('corner', 'tl');
    assert.deepEqual(pos(), [16, 16]);
    await send('corner', 'bl');
    assert.deepEqual(pos(), [16, 754]);
    await send('corner', 'tr');
    assert.deepEqual(pos(), [1002, 16]);
    assert.equal(panel.saved, 'tr');
    await send('toggle');
    assert.deepEqual(pos(), [1080, 16]);
    const n = panel.moves;
    view.bounds.x += 300;
    await send('viewport');
    assert.equal(panel.moves, n);
    view.bounds.width = 1500 / zoom;
    await send('viewport');
    assert.deepEqual(pos(), [1280, 16]);
  });
}
test('restores a saved corner and clears the toolbar on narrow windows', async () => {
  const { ready, send, pos, panel } = fixture(0.22, 800, 550, 'bl');
  await ready();
  await Promise.resolve();
  assert.equal(panel.last.corner, 'bl');
  assert.deepEqual(pos(), [16, 394]);
  await send('corner', 'nonsense');
  assert.deepEqual(pos(), [16, 394]);
  await send('corner', 'br');
  assert.deepEqual(pos(), [580, 394]);
});
