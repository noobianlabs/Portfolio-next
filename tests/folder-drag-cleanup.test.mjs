import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';

const ts = createRequire(import.meta.url)('typescript');
const source = readFileSync(new URL('../apps/desktop/components/Folder/FolderView.tsx', import.meta.url), 'utf8');
const ast = ts.createSourceFile('FolderView.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const folder = ast.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'FolderView');
const names = ['onFileDraggingStart', 'onFileDraggingMove', 'onFileDraggingUp'];
const handlers = names.map(name => folder.body.statements.find(node =>
  ts.isFunctionDeclaration(node) && node.name?.text === name).getText(ast));
const compiled = ts.transpileModule(handlers.join('\n') + '\nmodule.exports = {' + names.join(',') + '};', {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText;

function setup() {
  const seen = [];
  const point = { clientX: 60, clientY: 60 };
  const target = {
    hasAttribute: name => name === 'data-drop-point',
    getBoundingClientRect: () => ({ left: 30, top: 30 }),
    dispatchEvent: event => seen.push(event.type),
  };
  let hit = [target];
  const session = { move() {}, drop() { seen.push('session ended'); } };
  const listeners = new Map();
  const file = { entry: { node: {} }, x: 0, y: 0, selected: true };
  const context = {
    module: { exports: {} },
    window: {
      addEventListener: (type, handler) => listeners.set(type, handler),
      removeEventListener: (type, handler) => { if (listeners.get(type) === handler) listeners.delete(type); },
    },
    localFiles: { current: { iterFromTail: () => [{ value: file }] } },
    document: { elementsFromPoint: () => hit },
    CustomEvent: class { constructor(type) { this.type = type; } },
    iconContainer: { current: { scrollLeft: 0, scrollTop: 0 } },
    fileDraggingOrigin: { current: { x: 0, y: 0 } },
    fileDraggingFolderOrigin: { current: { x: 5, y: 5 } },
    fileDraggingSelection: { current: [file] },
    fileDraggingSession: { current: session },
    fileDraggingCurrentNode: { current: null },
    isDragging: { current: true },
    DraggingThreshold: 5,
    FileSystemItemDragMove: 'move',
    FileSystemItemDragEnter: 'enter',
    FileSystemItemDragLeave: 'leave',
    FileSystemItemDragDrop: 'drop',
  };
  runInNewContext(compiled, context, { timeout: 1000 });
  return { context, seen, point, handlers: context.module.exports, listeners, clearHit: () => { hit = []; } };
}

test('dragging off the last drop target clears its highlight and ends the drag without moving the file', () => {
  const { context, seen, point, handlers: { onFileDraggingMove, onFileDraggingUp }, clearHit } = setup();

  onFileDraggingMove(point);
  clearHit();
  onFileDraggingMove({ clientX: 130, clientY: 130 });
  onFileDraggingUp({ clientX: 130, clientY: 130 });

  assert.deepEqual(seen, ['move', 'enter', 'leave', 'session ended']);
  assert.equal(context.fileDraggingCurrentNode.current, null);
  assert.equal(context.fileDraggingSession.current, null);
  assert.equal(context.isDragging.current, false);
});

test('canceling a drag clears the target and ghost without dispatching a file drop', () => {
  const { context, seen, point, handlers, listeners } = setup();
  handlers.onFileDraggingStart({ x: 0, y: 0 });
  listeners.get('pointermove')(point);
  assert.ok(listeners.has('pointercancel'), 'the browser can interrupt a drag');
  listeners.get('pointercancel')({ ...point, type: 'pointercancel' });

  assert.deepEqual(seen, ['move', 'enter', 'leave', 'session ended']);
  assert.equal(listeners.size, 0);
  assert.equal(context.fileDraggingCurrentNode.current, null);
  assert.equal(context.fileDraggingSession.current, null);
  assert.equal(context.isDragging.current, false);
});
