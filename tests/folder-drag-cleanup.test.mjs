import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';

const ts = createRequire(import.meta.url)('typescript');
const source = readFileSync(new URL('../apps/desktop/components/Folder/FolderView.tsx', import.meta.url), 'utf8');
const ast = ts.createSourceFile('FolderView.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const folder = ast.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'FolderView');
const names = ['onFileDraggingMove', 'onFileDraggingUp'];
const handlers = names.map(name => folder.body.statements.find(node =>
  ts.isFunctionDeclaration(node) && node.name?.text === name).getText(ast));
const compiled = ts.transpileModule(handlers.join('\n') + '\nmodule.exports = {' + names.join(',') + '};', {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText;

test('dragging off the last drop target clears its highlight and ends the drag without moving the file', () => {
  const seen = [];
  const point = { clientX: 60, clientY: 60 };
  const target = {
    hasAttribute: name => name === 'data-drop-point',
    getBoundingClientRect: () => ({ left: 30, top: 30 }),
    dispatchEvent: event => seen.push(event.type),
  };
  let hit = [target];
  const session = { move() {}, drop() { seen.push('session ended'); } };
  const context = {
    module: { exports: {} },
    window: { removeEventListener() {} },
    document: { elementsFromPoint: () => hit },
    CustomEvent: class { constructor(type) { this.type = type; } },
    iconContainer: { current: { scrollLeft: 0, scrollTop: 0 } },
    fileDraggingOrigin: { current: { x: 0, y: 0 } },
    fileDraggingFolderOrigin: { current: { x: 5, y: 5 } },
    fileDraggingSelection: { current: [{ entry: { node: {} }, x: 0, y: 0 }] },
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
  const { onFileDraggingMove, onFileDraggingUp } = context.module.exports;

  onFileDraggingMove(point);
  hit = [];
  onFileDraggingMove({ clientX: 130, clientY: 130 });
  onFileDraggingUp({ clientX: 130, clientY: 130 });

  assert.deepEqual(seen, ['move', 'enter', 'leave', 'session ended']);
  assert.equal(context.fileDraggingCurrentNode.current, null);
  assert.equal(context.fileDraggingSession.current, null);
  assert.equal(context.isDragging.current, false);
});
