function fail(e: unknown) {
  return e instanceof Error ? e.message : String(e);
}
function rgb(c: string) {
  return paint(c).color;
}
function variableValue(type: VariableResolvedDataType, v: unknown): VariableValue {
  switch (type) {
    case 'COLOR':
      return { ...rgb(str(v)), a: 1 };
    case 'FLOAT':
      return num(v);
    case 'BOOLEAN':
      if (typeof v === 'boolean') return v;
      throw Error('Use a boolean');
    case 'STRING':
      return str(v);
    default:
      throw Error('Unsupported variable type');
  }
}
async function collection(id: string) {
  const c = await figma.variables.getVariableCollectionByIdAsync(id);
  if (!c || c.remote) throw Error('Expected local collection');
  return c;
}
async function variable(id: string) {
  const v = await figma.variables.getVariableByIdAsync(id);
  if (!v || v.remote) throw Error('Expected local variable');
  return v;
}
async function editable(id: string) {
  const n = await layer(id);
  ensurePage(n);
  return n;
}
async function one(id?: string) {
  if (id) return layer(id);
  if (figma.currentPage.selection.length !== 1) throw Error('Pass an id or select exactly one layer');
  return figma.currentPage.selection[0];
}
function searchWindow<T>(items: ReadonlyArray<T>, c: Cmd) {
  return items.slice(c.offset || 0, (c.offset || 0) + (c.limit || 150));
}
function contains(name: string, c: Cmd) {
  return name.toLowerCase().includes((c.query || '').toLowerCase());
}
function xml(node: any): string {
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const attr = Object.keys(node)
    .filter((k) => k !== 'children' && k !== 'type')
    .map((k) => k + '="' + esc(String(node[k])) + '"')
    .join(' ');
  return (
    '<' +
    node.type +
    ' ' +
    attr +
    '>' +
    (node.children || []).map(xml).join('') +
    '</' +
    node.type +
    '>'
  );
}
function inspectTree(node: BaseNode, minimum: number) {
  const issues: any[] = [];
  let visited = 0,
    stopped = false;
  function visit(n: BaseNode) {
    if (visited >= 5000 || issues.length >= 500) {
      stopped = true;
      return;
    }
    visited++;
    const warn = (code: string) => issues.push({ ...brief(n), code });
    if (!n.name.trim() || /^(Frame|Group|Rectangle|Ellipse) \d+$/.test(n.name)) warn('default-name');
    if (n.type === 'TEXT') {
      if (n.hasMissingFont) warn('missing-font');
      if (typeof n.fontSize === 'number' && n.fontSize < minimum) warn('small-text');
    }
    if ('children' in n) {
      const seen = new Set<string>();
      for (const child of n.children) {
        if (stopped) break;
        if (seen.has(child.name)) issues.push({ ...brief(child), code: 'duplicate-sibling-name' });
        seen.add(child.name);
        visit(child);
      }
    }
  }
  visit(node);
  return { visited, issues, truncated: stopped };
}
async function extended(c: Cmd): Promise<any> {
  switch (c.op) {
    case 'get_selection':
      return figma.currentPage.selection
        .slice(0, 100)
        .map((n) => describe(n, c.depth || 0, { left: 100 }));
    case 'get_css':
      return (await one(c.id)).getCSSAsync();
    case 'measure': {
      const a = await editable(c.from),
        b = await editable(c.to);
      const x = a.absoluteBoundingBox,
        y = b.absoluteBoundingBox;
      if (!x || !y) throw Error('Missing layer bounds');
      const horizontal = Math.max(y.x - x.x - x.width, x.x - y.x - y.width);
      const vertical = Math.max(y.y - x.y - x.height, x.y - y.y - y.height);
      return {
        from: x,
        to: y,
        dx: y.x + y.width / 2 - x.x - x.width / 2,
        dy: y.y + y.height / 2 - x.y - x.height / 2,
        gapX: Math.max(0, horizontal),
        gapY: Math.max(0, vertical),
        overlap: horizontal < 0 && vertical < 0,
      };
    }
    case 'export_tokens': {
      const collections = await figma.variables.getLocalVariableCollectionsAsync();
      const vars = await figma.variables.getLocalVariablesAsync();
      const result: any[] = [];
      const slug = (v: string) =>
        v
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || 'token';
      const cssNames = new Map<string, string>(),
        used = new Set<string>();
      for (const v of vars) {
        const owner = collections.find((k) => k.id === v.variableCollectionId);
        const base = '--' + slug(owner?.name || 'local') + '-' + slug(v.name);
        let name = base,
          index = 1;
        while (used.has(name)) name = base + '-' + ++index;
        cssNames.set(v.id, name);
        used.add(name);
      }
      function cssValue(v: any) {
        if (typeof v === 'string') return JSON.stringify(v).replace(/</g, '\\3c ');
        if (typeof v !== 'object') return String(v);
        if (v?.type === 'VARIABLE_ALIAS')
          return cssNames.has(v.id) ? 'var(' + cssNames.get(v.id) + ')' : 'initial';
        if (v && 'r' in v)
          return (
            'rgba(' +
            [v.r, v.g, v.b].map((x) => Math.round(x * 255)).join(', ') +
            ', ' +
            (v.a === undefined ? 1 : v.a) +
            ')'
          );
        return 'initial';
      }
      for (const coll of collections) {
        if (c.collection && coll.id !== c.collection) continue;
        for (const mode of coll.modes) {
          const tokens = vars
            .filter((v) => v.variableCollectionId === coll.id)
            .map((v) => ({
              id: v.id,
              name: v.name,
              cssName: cssNames.get(v.id),
              type: v.resolvedType,
              value: v.valuesByMode[mode.modeId],
            }));
          const selector =
            mode.modeId === coll.defaultModeId
              ? ':root'
              : '[data-' + slug(coll.name) + '="' + slug(mode.name) + '"]';
          if (c.format === 'CSS')
            result.push(
              selector +
                ' {\n' +
                tokens
                  .filter((t) => t.value !== undefined)
                  .map((t) => '  ' + t.cssName + ': ' + cssValue(t.value) + ';')
                  .join('\n') +
                '\n}',
            );
          else result.push({ collection: coll.name, mode: mode.name, tokens });
        }
      }
      return c.format === 'CSS' ? result.join('\n\n') : result;
    }
    case 'get_component': {
      const n = await layer(c.id);
      const main = n.type === 'INSTANCE' ? await n.getMainComponentAsync() : n;
      if (!main || (main.type !== 'COMPONENT' && main.type !== 'COMPONENT_SET'))
        throw Error('Choose a component, set or instance');
      const group = main.parent?.type === 'COMPONENT_SET' ? main.parent : main;
      return {
        main: brief(main),
        key: main.key,
        description: main.description,
        properties: group.componentPropertyDefinitions,
        variants: group.type === 'COMPONENT_SET' ? group.children.map(brief) : [],
        overrides: n.type === 'INSTANCE' ? n.componentProperties : {},
      };
    }
    case 'get_figjam': {
      if (figma.editorType !== 'figjam') throw Error('Requires FigJam');
      return execute({ op: 'get_metadata', id: c.id, depth: c.depth === undefined ? 5 : c.depth });
    }
    case 'generate_diagram': {
      if (figma.editorType !== 'figjam') throw Error('Requires FigJam');
      if (c.edges.some((e: any) => e.from >= c.nodes.length || e.to >= c.nodes.length))
        throw Error('Unknown edge endpoint');
      const nodes = [],
        edges = [];
      for (const node of c.nodes) nodes.push(await execute({ ...node, op: 'sticky' }));
      for (const e of c.edges)
        edges.push(await execute({ op: 'connector', from: nodes[e.from].id, to: nodes[e.to].id }));
      return { nodes, edges };
    }
    case 'arrange': {
      const nodes = await Promise.all((c.ids as string[]).map(editable));
      const parent = nodes[0].parent;
      if (
        nodes.length < 2 ||
        new Set(c.ids).size !== nodes.length ||
        nodes.some((n) => n.locked || n.parent?.id !== parent?.id) ||
        !parent ||
        ('layoutMode' in parent && parent.layoutMode !== 'NONE')
      )
        throw Error('Choose distinct unlocked siblings in a freeform parent');
      const axis = c.axis === 'X' ? 'x' : 'y',
        size = c.axis === 'X' ? 'width' : 'height';
      nodes.sort((a, b) => a[axis] - b[axis]);
      const start = nodes[0][axis],
        end = Math.max(...nodes.map((n) => n[axis] + n[size]));
      const gap = (end - start - nodes.reduce((s, n) => s + n[size], 0)) / (nodes.length - 1);
      let pos = start;
      for (const n of nodes) {
        n[axis] =
          c.align === 'DISTRIBUTE'
            ? pos
            : c.align === 'MIN'
              ? start
              : c.align === 'MAX'
                ? end - n[size]
                : (start + end - n[size]) / 2;
        pos += n[size] + gap;
      }
      return nodes.map((n) => describe(n));
    }
    case 'text_replace': {
      const edits: { n: TextNode; text: string }[] = [];
      if (new Set(c.ids).size !== c.ids.length) throw Error('Duplicate layer ID');
      let count = 0;
      for (const id of c.ids) {
        const n = await editable(id);
        if (n.type !== 'TEXT' || n.locked || n.fontName === figma.mixed)
          throw Error('Use unlocked text with a single font');
        const parts = n.characters.split(c.find);
        if (parts.length < 2) continue;
        if (
          n.getStyledTextSegments([
            'fontName',
            'fontSize',
            'textStyleId',
            'fills',
            'letterSpacing',
            'lineHeight',
          ]).length > 1
        )
          throw Error('Mixed formatting requires manual review');
        if (n.characters.length + (parts.length - 1) * (c.replacement.length - c.find.length) > 100000)
          throw Error('Text would exceed 100000 characters');
        await figma.loadFontAsync(n.fontName);
        count += parts.length - 1;
        edits.push({ n, text: parts.join(c.replacement) });
      }
      if (count !== c.expectedCount) throw Error('Found ' + count + ' matches. No changes applied.');
      for (const edit of edits) edit.n.characters = edit.text;
      return { count, updated: edits.map((e) => brief(e.n)) };
    }
    case 'set_layout_grid': {
      const n = await editable(c.id);
      if (!('layoutGrids' in n)) throw Error('Choose a frame');
      n.layoutGrids = [
        {
          pattern: 'COLUMNS',
          alignment: 'STRETCH',
          gutterSize: c.gutter,
          count: c.columns,
          offset: c.margin,
          visible: true,
          color: { r: 0.35, g: 0.25, b: 1, a: 0.08 },
        },
      ];
      return brief(n);
    }
    case 'set_export_settings': {
      const n = await editable(c.id);
      if (!('exportSettings' in n)) throw Error('Choose an exportable layer');
      n.exportSettings = [
        c.format === 'PNG' || c.format === 'JPG'
          ? {
              format: c.format,
              suffix: c.suffix || '',
              constraint: { type: 'SCALE', value: c.scale || 1 },
            }
          : { format: c.format, suffix: c.suffix || '' },
      ];
      return brief(n);
    }
    case 'get_metadata':
      return xml(await execute({ ...c, op: 'tree' }));
    case 'snapshot':
      return { file: docInfo(), root: await execute({ ...c, op: 'tree' }) };
    case 'get_design_context': {
      const n = await one(c.id);
      let css: Record<string, string> | null = null;
      try {
        css = await n.getCSSAsync();
      } catch (_) {}
      const master = n.type === 'INSTANCE' ? await n.getMainComponentAsync() : null;
      return {
        layer: await execute({ op: 'get', id: n.id }),
        tree: describe(n, c.depth === undefined ? 2 : c.depth),
        css,
        component: master ? brief(master) : null,
        absoluteBounds: n.absoluteBoundingBox,
      };
    }
    case 'get_screenshot':
      return execute({ op: 'export', id: (await one(c.id)).id, format: 'PNG', scale: c.scale });
    case 'search_text':
      return searchWindow(
        figma.currentPage
          .findAllWithCriteria({ types: ['TEXT'] })
          .filter((n) => contains(n.characters, c)),
        c,
      ).map((n) => ({ ...brief(n), text: n.characters.slice(0, 512) }));
    case 'get_variable_defs': {
      const vars = await figma.variables.getLocalVariablesAsync();
      return {
        collections: (await figma.variables.getLocalVariableCollectionsAsync()).map((v) => ({
          id: v.id,
          name: v.name,
          modes: v.modes,
          defaultModeId: v.defaultModeId,
        })),
        variables: searchWindow(
          vars.filter((v) => contains(v.name, c)),
          c,
        ).map((v) => ({
          id: v.id,
          name: v.name,
          type: v.resolvedType,
          collection: v.variableCollectionId,
          values: v.valuesByMode,
        })),
      };
    }
    case 'search_design_system': {
      await figma.loadAllPagesAsync();
      const matches: any[] = [];
      for (const p of figma.root.children) {
        for (const n of p.findAllWithCriteria({ types: ['COMPONENT', 'COMPONENT_SET'] }))
          if (contains(n.name, c)) matches.push({ ...brief(n), pageId: p.id });
      }
      for (const items of [
        await figma.getLocalPaintStylesAsync(),
        await figma.getLocalTextStylesAsync(),
        await figma.getLocalEffectStylesAsync(),
        await figma.variables.getLocalVariablesAsync(),
      ]) {
        for (const a of items)
          if (contains(a.name, c))
            matches.push({
              id: a.id,
              name: a.name,
              type: 'resolvedType' in a ? 'VARIABLE' : a.type + '_STYLE',
            });
      }
      return { total: matches.length, items: searchWindow(matches, c) };
    }
    case 'get_libraries':
      return figma.teamLibrary.getAvailableLibraryVariableCollectionsAsync();
    case 'fonts':
      return searchWindow(
        (await figma.listAvailableFontsAsync())
          .map((f) => f.fontName)
          .filter((f) => contains(f.family + ' ' + f.style, c)),
        c,
      );
    case 'audit':
      return inspectTree(c.id ? await layer(c.id) : figma.currentPage, c.minimum || 12);
    case 'view':
      return {
        zoom: figma.viewport.zoom,
        center: figma.viewport.center,
        bounds: figma.viewport.bounds,
        selection: figma.currentPage.selection.map((n) => n.id),
      };
    case 'zoom':
      if (c.center) figma.viewport.center = c.center;
      figma.viewport.zoom = c.zoom;
      return execute({ op: 'view' });
    case 'create_page': {
      const page = figma.createPage();
      page.name = c.name;
      if (c.activate) await figma.setCurrentPageAsync(page);
      return brief(page);
    }
    case 'rename_page': {
      const page = figma.root.children.find((p) => p.id === c.id);
      if (!page) throw Error('Unknown page');
      page.name = c.name;
      return brief(page);
    }
    case 'duplicate': {
      const source = await editable(c.id);
      const n = source.clone();
      try {
        await applyProps(n, c.props || {});
        return describe(n);
      } catch (e) {
        n.remove();
        throw e;
      }
    }
    case 'move': {
      const n = await editable(c.id),
        p = await editable(c.parent);
      if (p.type !== 'SECTION' && p.type !== 'FRAME' && p.type !== 'COMPONENT' && p.type !== 'GROUP')
        throw Error('Invalid destination parent');
      if (c.index === undefined) p.appendChild(n);
      else p.insertChild(c.index, n);
      return describe(n);
    }
    case 'group':
    case 'combine_variants': {
      const nodes = await Promise.all((c.ids as string[]).map(editable));
      const p = nodes[0].parent;
      if (
        !p ||
        p.type === 'DOCUMENT' ||
        nodes.some((n) => n.parent?.id !== p.id) ||
        new Set(c.ids).size !== nodes.length
      )
        throw Error('Expected distinct siblings');
      if (c.op === 'combine_variants' && nodes.some((n) => n.type !== 'COMPONENT'))
        throw Error('Expected components');
      const group =
        c.op === 'group' ? figma.group(nodes, p) : figma.combineAsVariants(nodes as ComponentNode[], p);
      group.name = c.name;
      return describe(group);
    }
    case 'ungroup': {
      const node = await editable(c.id);
      if (node.type !== 'GROUP') throw Error('Expected GROUP');
      return figma.ungroup(node).map(brief);
    }
    case 'swap_component':
    case 'instance_properties': {
      const node = await editable(c.id);
      if (node.type !== 'INSTANCE') throw Error('Expected INSTANCE');
      if (c.op === 'instance_properties') node.setProperties(c.values);
      else {
        const master = await layer(c.component);
        if (master.type !== 'COMPONENT') throw Error('Expected component');
        node.swapComponent(master);
      }
      return describe(node);
    }
    case 'import_component': {
      const master = await figma.importComponentByKeyAsync(c.key);
      const n = master.createInstance();
      try {
        await applyProps(n, c.props || {});
        return describe(n);
      } catch (e) {
        n.remove();
        throw e;
      }
    }
    case 'get_code_connect_map':
    case 'add_code_connect_map': {
      const n = await layer(c.id);
      const key = 'figmacode_mapping';
      if (c.op === 'add_code_connect_map') {
        ensurePage(n);
        if (n.type !== 'COMPONENT' && n.type !== 'COMPONENT_SET')
          throw Error('Expected a local component or set');
        n.setPluginData(key, JSON.stringify({ source: c.source, componentName: c.componentName }));
      }
      return { id: n.id, mapping: JSON.parse(n.getPluginData(key) || 'null') };
    }
    case 'prototype': {
      const n = await editable(c.id);
      if (!('reactions' in n)) throw Error('Node does not support interactions');
      if (n.reactions.length && !c.replace) throw Error('Review existing actions before replacing');
      const action: Action =
        c.destination === 'BACK'
          ? { type: 'BACK' }
          : {
              type: 'NODE',
              destinationId: (await editable(c.destination)).id,
              transition: null,
              navigation: 'NAVIGATE',
            };
      await n.setReactionsAsync([{ trigger: { type: 'ON_CLICK' }, actions: [action] }]);
      return { ...brief(n), reactions: n.reactions };
    }
    case 'create_style': {
      const style = c.kind === 'PAINT' ? figma.createPaintStyle() : figma.createTextStyle();
      try {
        style.name = c.name;
        if (style.type === 'PAINT') style.paints = [paint(c.color)];
        else {
          const name = c.font || { family: 'Inter', style: 'Regular' };
          await figma.loadFontAsync(name);
          style.fontName = name;
          style.fontSize = c.fontSize || 16;
        }
        return { id: style.id, type: style.type, name: style.name };
      } catch (e) {
        style.remove();
        throw e;
      }
    }
    case 'apply_style': {
      const n = await editable(c.id),
        style = await figma.getStyleByIdAsync(c.style);
      if (style?.type === 'TEXT' && n.type === 'TEXT') {
        await figma.loadFontAsync(style.fontName);
        await n.setTextStyleIdAsync(style.id);
      } else if (style?.type === 'PAINT' && 'setFillStyleIdAsync' in n)
        await n.setFillStyleIdAsync(style.id);
      else if (style?.type === 'EFFECT' && 'setEffectStyleIdAsync' in n)
        await n.setEffectStyleIdAsync(style.id);
      else throw Error('Invalid style for this layer');
      return describe(n);
    }
    case 'create_collection': {
      const v = figma.variables.createVariableCollection(c.name);
      if (c.mode) v.renameMode(v.defaultModeId, c.mode);
      return { id: v.id, name: v.name, defaultModeId: v.defaultModeId };
    }
    case 'add_mode':
      return { id: (await collection(c.collection)).addMode(c.name) };
    case 'create_variable': {
      const parent = await collection(c.collection),
        value = variableValue(c.kind, c.value);
      const v = figma.variables.createVariable(c.name, parent, c.kind);
      try {
        v.setValueForMode(parent.defaultModeId, value);
        return { id: v.id, name: v.name };
      } catch (e) {
        v.remove();
        throw e;
      }
    }
    case 'set_variable': {
      const v = await variable(c.id);
      v.setValueForMode(
        c.mode || (await collection(v.variableCollectionId)).defaultModeId,
        variableValue(v.resolvedType, c.value),
      );
      return { id: v.id, values: v.valuesByMode };
    }
    case 'bind_variable': {
      const n = await editable(c.id),
        v = await variable(c.variable);
      if (c.field === 'fill') {
        if (
          !('fills' in n) ||
          n.fills === figma.mixed ||
          n.fills[0]?.type !== 'SOLID' ||
          v.resolvedType !== 'COLOR'
        )
          throw Error('Expected a solid fill and color variable');
        const [first, ...rest] = n.fills;
        n.fills = [figma.variables.setBoundVariableForPaint(first, 'color', v), ...rest];
      } else n.setBoundVariable(c.field, v);
      return brief(n);
    }
    case 'upload_assets': {
      const p = c.parent ? await editable(c.parent) : figma.currentPage;
      if (p.type !== 'PAGE' && p.type !== 'FRAME' && p.type !== 'COMPONENT' && p.type !== 'SECTION')
        throw Error('Invalid parent');
      let n: FrameNode | RectangleNode;
      if (c.svg) {
        if (
          /<!DOCTYPE|<!ENTITY|<script|<foreignObject|\bon\w+\s*=|href\s*=\s*["'](?!#)|url\(\s*["']?(?!#)/i.test(
            c.svg,
          )
        )
          throw Error('Supply a self-contained SVG with local references');
        n = figma.createNodeFromSvg(c.svg);
      } else {
        const image = figma.createImage(figma.base64Decode(c.base64));
        const size = await image.getSizeAsync();
        n = figma.createRectangle();
        n.resize(size.width, size.height);
        n.fills = [{ type: 'IMAGE', imageHash: image.hash, scaleMode: 'FILL' }];
      }
      try {
        p.appendChild(n);
        n.name = c.name;
        n.x = c.x || 0;
        n.y = c.y || 0;
        return describe(n);
      } catch (e) {
        n.remove();
        throw e;
      }
    }
    case 'sticky': {
      if (figma.editorType !== 'figjam') throw Error('Requires FigJam');
      const n = figma.createSticky();
      try {
        n.x = c.x;
        n.y = c.y;
        n.text.characters = c.text;
        return describe(n);
      } catch (e) {
        n.remove();
        throw e;
      }
    }
    case 'connector': {
      if (figma.editorType !== 'figjam') throw Error('Requires FigJam');
      const a = await editable(c.from),
        b = await editable(c.to);
      const n = figma.createConnector();
      try {
        n.connectorStart = { endpointNodeId: a.id, magnet: 'AUTO' };
        n.connectorEnd = { endpointNodeId: b.id, magnet: 'AUTO' };
        return brief(n);
      } catch (e) {
        n.remove();
        throw e;
      }
    }
    case 'save_file_version':
      return figma.saveVersionHistoryAsync(c.title, c.description);
    case 'remove': {
      const n = await editable(c.id);
      if (c.confirm !== 'DELETE' || c.expectedName !== n.name || n.locked)
        throw Error('Expected exact name, unlocked target and DELETE confirmation');
      const result = brief(n);
      n.remove();
      return result;
    }
    default:
      throw Error('Unsupported operation');
  }
}
