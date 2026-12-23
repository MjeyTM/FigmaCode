import test from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { readFileSync } from 'node:fs';
import { validate } from '../src/catalog.mjs';

function fixture() {
  let i = 1,
    response;
  const nodes = new Map();
  function add(type) {
    const n = {
      id: '1:' + i++,
      type,
      name: type,
      children: [],
      width: 100,
      height: 100,
      x: 0,
      y: 0,
      visible: true,
      opacity: 1,
      locked: false,
      strokes: [],
      fills: [],
      cornerRadius: 0,
      resize(w, h) {
        this.width = w;
        this.height = h;
      },
      appendChild(n) {
        n.parent = this;
        this.children.push(n);
      },
      remove() {
        this.removed = true;
        this.parent.children = this.parent.children.filter((c) => c !== this);
        nodes.delete(this.id);
      },
      createInstance() {
        return add('INSTANCE');
      },
      fontName: { family: 'Inter', style: 'Regular' },
    };
    nodes.set(n.id, n);
    return n;
  }
  const currentPage = add('PAGE');
  currentPage.selection = [];
  const figma = {
    createFrame: () => add('FRAME'),
    createComponent: () => add('COMPONENT'),
    createText: () => add('TEXT'),
    currentPage,
    root: { name: 'Sample', children: [currentPage] },
    editorType: 'figma',
    getNodeByIdAsync: async (id) => nodes.get(id),
    loadFontAsync: async () => {},
    commitUndo() {},
    viewport: { zoom: 1, bounds: { x: 0, y: 0, width: 1500, height: 900 }, scrollAndZoomIntoView() {} },
    showUI() {},
    ui: {
      postMessage(msg) {
        response = msg;
      },
    },
  };
  runInNewContext(readFileSync('plugin/main.js', 'utf8'), { figma, __html__: '' });
  const session = 'f'.repeat(12);
  const send = async (msg) => {
    await figma.ui.onmessage({ ...msg, session });
    return response;
  };
  const call = async (op, body = {}) => {
    const answer = await send({ kind: 'job', id: '1', command: { op, ...validate(op, body) } });
    if (!answer.result.ok) throw Error(answer.result.error);
    return answer.result.value;
  };
  return { figma, call, send };
}
test('compiled plugin executes card recipe and honors the live lock', async () => {
  const { figma, call, send } = fixture();
  await send({ kind: 'ready' });
  const steps = JSON.parse(readFileSync('examples/card.json'));
  const results = await call('batch', { steps });
  assert.equal(results[3].type, 'INSTANCE');
  assert.equal(figma.currentPage.selection.length, 2);
  const id = results[0].id;
  const tree = await call('tree', { id });
  assert.equal(tree.children.length, 2);
  assert.equal(tree.children[0].text, 'Qualified leads');
  await send({ kind: 'panel', action: 'lock' });
  await assert.rejects(call('update', { id, props: { x: 444 } }), /locked/);
  assert.equal((await call('get', { id })).x, 0);
  await send({ kind: 'panel', action: 'lock' });
  await assert.rejects(call('update', { id, expectedName: 'Old name', props: { x: 444 } }), /changed/);
  await call('update', { id, props: { x: 444 } });
  assert.equal((await call('get', { id })).x, 444);
  await assert.rejects(
    call('remove', { id, expectedName: 'Mismatch', confirm: 'DELETE' }),
    /exact name/,
  );
  await call('remove', { id, expectedName: 'Metric card', confirm: 'DELETE' });
  await assert.rejects(call('get', { id }), /Missing layer/);
});
test('failed steps report their index and clean up newly created invalid layers', async () => {
  const { figma, call, send } = fixture();
  await send({ kind: 'ready' });
  await assert.rejects(
    call('batch', {
      steps: [
        { op: 'create', type: 'TEXT' },
        { op: 'create', type: 'FRAME', props: { text: 'invalid' } },
      ],
    }),
    /Step 2 failed/,
  );
  assert.equal(figma.currentPage.children.length, 1);
});
test('documented recipes validate', () => {
  validate('batch', { steps: JSON.parse(readFileSync('examples/system.json')) });
  validate('generate_diagram', JSON.parse(readFileSync('examples/diagram.json')));
});
