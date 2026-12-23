// Each session is tied to a single Figma plugin instance. No script evaluation.
type Cmd = { op: string; [key: string]: any };
function docInfo() {
  let name = 'Figma Design';
  try {
    name = figma.root.name || name;
  } catch (_) {}
  return {
    name,
    protocol: 2,
    editor: figma.editorType,
    locked: writeLock,
    page: figma.currentPage.name,
    pageId: figma.currentPage.id,
  };
}
const brief = (n: BaseNode) => ({ id: n.id, name: n.name, type: n.type });
function describe(n: BaseNode, depth = 0, budget = { left: 600 }): any {
  const d: any = brief(n);
  budget.left--;
  if ('x' in n)
    Object.assign(d, { x: n.x, y: n.y, width: n.width, height: n.height, visible: n.visible });
  if (n.type === 'TEXT') d.text = n.characters;
  if (n.type === 'STICKY' || n.type === 'SHAPE_WITH_TEXT') d.text = n.text.characters;
  if (n.type === 'CONNECTOR') {
    if ('endpointNodeId' in n.connectorStart) d.from = n.connectorStart.endpointNodeId;
    if ('endpointNodeId' in n.connectorEnd) d.to = n.connectorEnd.endpointNodeId;
  }
  if ('children' in n) {
    d.childCount = n.children.length;
    if (depth > 0) {
      d.children = [];
      for (const child of n.children) {
        if (!budget.left) {
          d.truncated = true;
          break;
        }
        d.children.push(describe(child, depth - 1, budget));
      }
    }
  }
  return d;
}
function num(v: unknown, lo = -1000000, hi = 1000000): number {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < lo || v > hi)
    throw Error('Expected a number from ' + lo + ' to ' + hi);
  return v;
}
function str(v: unknown): string {
  if (typeof v !== 'string') throw Error('Expected text');
  return v;
}
async function layer(id: string): Promise<SceneNode> {
  const n = await figma.getNodeByIdAsync(str(id));
  if (!n || n.type === 'DOCUMENT' || n.type === 'PAGE' || n.removed) throw Error('Missing layer ' + id);
  return n;
}
function ensurePage(n: SceneNode) {
  let p: BaseNode | null = n;
  while (p && p.type !== 'PAGE') p = p.parent;
  if (!p || p.id !== figma.currentPage.id) throw Error('Switch to the target page first');
}
function paint(value: string): SolidPaint {
  if (!/^#[\da-f]{6}$/i.test(str(value))) throw Error('Use #RRGGBB');
  const channel = (p: number) => parseInt(value.slice(p, p + 2), 16) / 255;
  return { type: 'SOLID', color: { r: channel(1), g: channel(3), b: channel(5) } };
}
async function applyProps(n: SceneNode, props: Record<string, any>) {
  const propsAllowed = [
    'name',
    'x',
    'y',
    'width',
    'height',
    'opacity',
    'radius',
    'visible',
    'fill',
    'text',
    'font',
    'fontSize',
    'rotation',
    'stroke',
    'strokeWidth',
    'gradient',
    'shadow',
    'align',
    'lineHeight',
    'letterSpacing',
    'textResize',
    'layout',
    'gap',
    'padding',
    'wrap',
    'primary',
    'counter',
    'clip',
    'sizingX',
    'sizingY',
    'locked',
    'constraints',
    'description',
  ];
  if (!props || typeof props !== 'object' || Array.isArray(props)) throw Error('Expected props object');
  for (const k of Object.keys(props))
    if (!propsAllowed.includes(k)) throw Error('Unsupported property ' + k);
  const p = props;
  if (p.name !== undefined) str(p.name);
  if (p.x !== undefined) num(p.x);
  if (p.y !== undefined) num(p.y);
  if ((p.width !== undefined || p.height !== undefined) && !('resize' in n))
    throw Error('Cannot resize this node');
  if (p.width !== undefined) num(p.width, 0.01, 100000);
  if (p.height !== undefined) num(p.height, 0.01, 100000);
  if (p.opacity !== undefined) {
    num(p.opacity, 0, 1);
    if (!('opacity' in n)) throw Error('Opacity unsupported');
  }
  if (p.radius !== undefined) {
    num(p.radius, 0);
    if (!('cornerRadius' in n) || n.type === 'VECTOR' || n.type === 'POLYGON' || n.type === 'STAR')
      throw Error('Radius unsupported');
  }
  if (p.visible !== undefined && typeof p.visible !== 'boolean')
    throw Error('Expected boolean for visible');
  if (p.rotation !== undefined) {
    num(p.rotation, -360, 360);
    if (!('rotation' in n)) throw Error('Rotation unsupported');
  }
  if (p.fill !== undefined) {
    if (!('fills' in n)) throw Error('Fill unsupported');
    if (p.fill !== null) paint(p.fill);
  }
  if (
    ['text', 'font', 'fontSize', 'align', 'letterSpacing', 'lineHeight', 'textResize'].some(
      (k) => p[k] !== undefined,
    )
  ) {
    if (n.type !== 'TEXT') throw Error('Text properties require a TEXT layer');
    if (p.text !== undefined) str(p.text);
    if (p.fontSize !== undefined) num(p.fontSize, 1, 1000);
    const font =
      p.font === undefined ? n.fontName : { family: str(p.font.family), style: str(p.font.style) };
    if (font === figma.mixed) throw Error('Set an explicit font for mixed text');
    await figma.loadFontAsync(font);
    if (p.font !== undefined) n.fontName = font;
    if (p.fontSize !== undefined) n.fontSize = p.fontSize;
    if (p.text !== undefined) n.characters = p.text;
    if (p.align) n.textAlignHorizontal = p.align;
    if (p.lineHeight) n.lineHeight = { unit: 'PIXELS', value: p.lineHeight };
    if (p.letterSpacing !== undefined) n.letterSpacing = { unit: 'PIXELS', value: p.letterSpacing };
    if (p.textResize) n.textAutoResize = p.textResize;
  }
  if (p.name !== undefined) n.name = p.name;
  if (p.locked !== undefined) n.locked = p.locked;
  if (p.description !== undefined) {
    if (!('description' in n)) throw Error('Description unsupported');
    n.description = p.description;
  }
  if (p.gradient) {
    if (!('fills' in n)) throw Error('Fill unsupported');
    n.fills = [
      {
        type: 'GRADIENT_LINEAR',
        gradientTransform: [
          [1, 0, 0],
          [0, 1, 0],
        ],
        gradientStops: p.gradient.map((color: string, i: number) => ({
          position: i,
          color: { ...rgb(color), a: 1 },
        })),
      },
    ];
  }
  if (p.stroke !== undefined || p.strokeWidth !== undefined) {
    if (!('strokes' in n)) throw Error('Stroke unsupported');
    if (p.stroke !== undefined) n.strokes = p.stroke === null ? [] : [paint(p.stroke)];
    if (p.strokeWidth !== undefined) n.strokeWeight = p.strokeWidth;
  }
  if (p.shadow !== undefined) {
    if (!('effects' in n)) throw Error('Effects unsupported');
    const shadow = p.shadow;
    n.effects =
      shadow === null
        ? []
        : [
            {
              type: 'DROP_SHADOW',
              visible: true,
              blendMode: 'NORMAL',
              radius: shadow.blur,
              offset: { x: shadow.x, y: shadow.y },
              color: { ...rgb(shadow.color), a: shadow.opacity },
            },
          ];
  }
  if (p.constraints) {
    if (!('constraints' in n)) throw Error('Constraints unsupported');
    n.constraints = p.constraints;
  }
  if (
    ['layout', 'gap', 'padding', 'wrap', 'primary', 'counter', 'clip'].some((k) => p[k] !== undefined)
  ) {
    if (n.type !== 'FRAME' && n.type !== 'COMPONENT' && n.type !== 'INSTANCE')
      throw Error('Use a frame, component or instance for layout');
    if (p.layout) n.layoutMode = p.layout;
    if (p.gap !== undefined) n.itemSpacing = p.gap;
    if (p.padding !== undefined)
      n.paddingLeft = n.paddingRight = n.paddingTop = n.paddingBottom = p.padding;
    if (p.wrap !== undefined) n.layoutWrap = p.wrap ? 'WRAP' : 'NO_WRAP';
    if (p.primary) n.primaryAxisAlignItems = p.primary;
    if (p.counter) n.counterAxisAlignItems = p.counter;
    if (p.clip !== undefined) n.clipsContent = p.clip;
  }
  if (p.fill !== undefined && 'fills' in n) n.fills = p.fill === null ? [] : [paint(p.fill)];
  if (p.opacity !== undefined && 'opacity' in n) n.opacity = p.opacity;
  if (p.visible !== undefined) n.visible = p.visible;
  if (p.radius !== undefined && 'cornerRadius' in n) (n as RectangleNode).cornerRadius = p.radius;
  if (p.width !== undefined || p.height !== undefined) {
    if ('resize' in n)
      n.resize(p.width === undefined ? n.width : p.width, p.height === undefined ? n.height : p.height);
    else throw Error('Cannot resize this node');
  }
  if (p.sizingX || p.sizingY) {
    if (!('layoutSizingHorizontal' in n)) throw Error('Sizing unsupported');
    if (p.sizingX) n.layoutSizingHorizontal = p.sizingX;
    if (p.sizingY) n.layoutSizingVertical = p.sizingY;
  }
  if (p.rotation !== undefined && 'rotation' in n) n.rotation = p.rotation;
  if (p.x !== undefined) n.x = p.x;
  if (p.y !== undefined) n.y = p.y;
}
async function create(c: Cmd): Promise<SceneNode> {
  const parent = c.parent ? await layer(c.parent) : figma.currentPage;
  if (parent.type !== 'PAGE') ensurePage(parent);
  if (
    parent.type !== 'FRAME' &&
    parent.type !== 'COMPONENT' &&
    parent.type !== 'SECTION' &&
    parent.type !== 'PAGE'
  )
    throw Error('Choose a page, frame, component or section as parent');
  let n: SceneNode;
  switch (c.type) {
    case 'FRAME':
      n = figma.createFrame();
      break;
    case 'COMPONENT':
      n = figma.createComponent();
      break;
    case 'RECTANGLE':
      n = figma.createRectangle();
      break;
    case 'ELLIPSE':
      n = figma.createEllipse();
      break;
    case 'TEXT':
      n = figma.createText();
      break;
    case 'LINE':
      n = figma.createLine();
      break;
    case 'POLYGON':
      n = figma.createPolygon();
      break;
    case 'STAR':
      n = figma.createStar();
      break;
    case 'SECTION':
      n = figma.createSection();
      break;
    case 'INSTANCE': {
      const master = await layer(c.component);
      if (master.type !== 'COMPONENT') throw Error('Expected component ID');
      n = master.createInstance();
      break;
    }
    default:
      throw Error('Unsupported layer type');
  }
  try {
    parent.appendChild(n);
    await applyProps(n, c.props || {});
    return n;
  } catch (e) {
    if (!n.removed) n.remove();
    throw e;
  }
}
async function execute(c: Cmd): Promise<any> {
  switch (c.op) {
    case 'info':
      return {
        ...docInfo(),
        pages: figma.root.children.map(brief),
        selection: figma.currentPage.selection.map(brief),
      };
    case 'page': {
      const page = figma.root.children.find((n) => n.id === c.id);
      if (!page) throw Error('Unknown page ID');
      await figma.setCurrentPageAsync(page);
      return docInfo();
    }
    case 'tree':
      return describe(
        c.id ? await layer(c.id) : figma.currentPage,
        c.depth === undefined ? 2 : num(c.depth, 0, 15),
      );
    case 'get': {
      const n = await layer(c.id);
      const data = describe(n);
      data.parent = n.parent && n.parent.id;
      for (const k of [
        'opacity',
        'fills',
        'strokes',
        'effects',
        'rotation',
        'cornerRadius',
        'fontName',
        'fontSize',
        'textStyleId',
        'layoutMode',
        'itemSpacing',
        'paddingLeft',
        'paddingRight',
        'paddingTop',
        'paddingBottom',
        'reactions',
        'boundVariables',
        'componentProperties',
        'constraints',
        'layoutSizingHorizontal',
        'layoutSizingVertical',
        'fillStyleId',
        'effectStyleId',
        'locked',
        'textAlignHorizontal',
      ]) {
        if (k in n) {
          try {
            const value = (n as any)[k];
            data[k] = value === figma.mixed ? 'mixed' : value;
          } catch (_) {
            /* Optional properties differ by editor. */
          }
        }
      }
      return data;
    }
    case 'styles':
      return {
        text: (await figma.getLocalTextStylesAsync()).map((s) => ({
          id: s.id,
          name: s.name,
          font: s.fontName,
          size: s.fontSize,
        })),
        effects: (await figma.getLocalEffectStylesAsync()).map((s) => ({ id: s.id, name: s.name })),
        paint: (await figma.getLocalPaintStylesAsync()).map((s) => ({ id: s.id, name: s.name })),
        colors: (await figma.variables.getLocalVariablesAsync('COLOR')).map((v) => ({
          id: v.id,
          name: v.name,
          values: v.valuesByMode,
        })),
      };
    case 'find': {
      const q = str(c.query || '').toLowerCase();
      return searchWindow(
        figma.currentPage.findAll(
          (n) => n.name.toLowerCase().includes(q) && (!c.type || n.type === c.type),
        ),
        c,
      ).map(brief);
    }
    case 'select': {
      const nodes = await Promise.all((c.ids as string[]).map(layer));
      nodes.forEach(ensurePage);
      figma.currentPage.selection = nodes;
      if (nodes.length) figma.viewport.scrollAndZoomIntoView(nodes);
      return nodes.map(brief);
    }
    case 'export': {
      const n = await layer(c.id);
      if (!('exportAsync' in n)) throw Error('Not exportable');
      const format = c.format || 'PNG';
      if (!['SVG', 'PNG', 'PDF', 'JPG'].includes(format)) throw Error('Unsupported export type');
      const bytes = await n.exportAsync(
        format === 'PNG' || format === 'JPG'
          ? {
              format,
              constraint: { type: 'SCALE', value: num(c.scale === undefined ? 1 : c.scale, 0.1, 4) },
            }
          : { format },
      );
      if (bytes.length > 20000000) throw Error('Export exceeds 20 MB. Try a smaller scale.');
      return { format, base64: figma.base64Encode(bytes) };
    }
    case 'create':
      return describe(await create(c));
    case 'update': {
      const n = await layer(c.id);
      ensurePage(n);
      if (c.expectedName !== undefined && n.name !== c.expectedName) throw Error('Layer name changed');
      await applyProps(n, c.props);
      return describe(n);
    }
    case 'batch': {
      if (!Array.isArray(c.steps) || !c.steps.length || c.steps.length > 250)
        throw Error('Provide 1 to 250 steps');
      const out: any[] = [],
        ids = new Map<string, string>();
      for (const step of c.steps) {
        try {
          if (!batchNames.includes(step.op)) throw Error('Unsupported batch operation');
          if (
            step.as &&
            (!/^[a-zA-Z][\w-]*$/.test(step.as) || ids.has(step.as) || step.op === 'select')
          )
            throw Error('Bad or duplicate alias');
          const resolve = (v: string) =>
            typeof v === 'string' && v[0] === '$' ? ids.get(v.slice(1)) || v : v;
          const params = { ...step };
          for (const k of referenceNames) if (params[k]) params[k] = resolve(params[k]);
          if (params.ids) params.ids = params.ids.map(resolve);
          const item = await execute(params);
          if (step.as) ids.set(step.as, item.id);
          out.push(item);
        } catch (e) {
          throw Error(
            'Step ' +
              (out.length + 1) +
              ' failed. ' +
              out.length +
              ' earlier steps finished. ' +
              fail(e),
          );
        }
      }
      return out;
    }
    default:
      return extended(c);
  }
}
type PanelCorner = 'br' | 'bl' | 'tr' | 'tl';
const cornerKey = 'figctl.panelCorner';
const panelCorners: PanelCorner[] = ['br', 'bl', 'tr', 'tl'];
let expanded = false,
  corner: PanelCorner = 'br',
  cornerChosen = false;
let lastWidth = 0,
  lastHeight = 0;
function panelBounds() {
  const view = figma.viewport.bounds;
  const zoom = figma.viewport.zoom;
  const w = Math.round(view.width * zoom),
    h = Math.round(view.height * zoom);
  const width = expanded ? 282 : 204;
  const height = expanded ? 140 : 36;
  const gap = 16,
    titleBar = 40;
  // Figma takes document coordinates but renders plugin dimensions in screen pixels.
  const right = corner[1] === 'r';
  const bottom = corner[0] === 'b';
  const toolbar = w < width * 2 + 640 && bottom ? 64 : 0;
  const dx = right ? Math.max(gap, w - gap - width) : gap;
  const dy = bottom ? Math.max(gap, h - gap - titleBar - height - toolbar) : gap;
  return { w, h, width, height, position: { x: view.x + dx / zoom, y: view.y + dy / zoom } };
}
function placePanel(resize = false, onlyOnResize = false) {
  const b = panelBounds();
  if (onlyOnResize && Math.abs(b.w - lastWidth) < 3 && Math.abs(b.h - lastHeight) < 3) return;
  lastWidth = b.w;
  lastHeight = b.h;
  if (resize) figma.ui.resize(b.width, b.height);
  figma.ui.reposition(b.position.x, b.position.y);
}
let busy = false,
  writeLock = false;
const initial = panelBounds();
lastWidth = initial.w;
lastHeight = initial.h;
figma.showUI(__html__, {
  width: initial.width,
  height: initial.height,
  position: initial.position,
  themeColors: true,
  title: 'FigmaCode',
});
let panelSession = '';
function syncPanel() {
  if (panelSession)
    figma.ui.postMessage({
      kind: 'panel',
      session: panelSession,
      corner,
      expanded,
      locked: writeLock,
      doc: docInfo(),
    });
}
async function loadPanelCorner() {
  try {
    const saved = await figma.clientStorage.getAsync(cornerKey);
    if (!cornerChosen && panelCorners.includes(saved) && saved !== corner) {
      corner = saved;
      placePanel();
      syncPanel();
    }
  } catch (_) {
    /* The bottom right works without persistent storage. */
  }
}
loadPanelCorner();
figma.ui.onmessage = async (msg) => {
  if (msg.kind === 'panel' && panelSession && msg.session === panelSession) {
    if (msg.action === 'viewport') {
      placePanel(false, true);
      return;
    }
    if (msg.action === 'lock') {
      writeLock = !writeLock;
    } else if (msg.action === 'toggle') {
      expanded = !expanded;
      placePanel(true);
    } else if (msg.action === 'corner' && panelCorners.includes(msg.corner)) {
      cornerChosen = true;
      corner = msg.corner;
      placePanel();
      figma.clientStorage.setAsync(cornerKey, corner).catch(() => {});
    }
    syncPanel();
    return;
  }
  if (msg.kind === 'close') {
    if (!busy) figma.closePlugin();
    else figma.notify('Wait for the current command to finish');
    return;
  }
  if (msg.kind === 'ready') {
    panelSession = msg.session;
    syncPanel();
    try {
      figma.ui.postMessage({ kind: 'ready', session: msg.session, doc: docInfo() });
    } catch (e) {
      figma.ui.postMessage({ kind: 'error', session: msg.session, error: fail(e) });
    }
    return;
  }
  if (msg.kind !== 'job' || busy || !panelSession || msg.session !== panelSession) return;
  busy = true;
  const command: Cmd = msg.command;
  let result;
  try {
    if (writeLock && !readNames.includes(command.op))
      throw Error('This document is locked in FigmaCode');
    const value = await execute(command);
    result = { ok: true, value };
  } catch (e) {
    result = { ok: false, error: fail(e) };
  } finally {
    if (!readNames.includes(command.op) && !writeLock) {
      try {
        figma.commitUndo();
      } catch (e) {
        result = { ok: false, error: 'Check the document. Could not record undo. ' + fail(e) };
      }
    }
    busy = false;
  }
  figma.ui.postMessage({ kind: 'result', session: msg.session, id: msg.id, result, doc: docInfo() });
};
