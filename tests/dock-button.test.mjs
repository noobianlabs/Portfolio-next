import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const source = readFileSync(new URL('../apps/desktop/components/Dock/Dock.tsx', import.meta.url), 'utf8');
const ast = ts.createSourceFile('Dock.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const names = ['DockItemViewApplication', 'DockItemMinimizedApplication'];
const functions = names.map(name => ast.statements.find(node =>
  ts.isFunctionDeclaration(node) && node.name?.text === name).getText(ast));
const ctx = { module: { exports: {} }, exports: {}, require, ActiveIcon: '/active', styles: new Proxy({}, { get: (_, key) => key }) };
const compiled = ts.transpileModule(functions.join('\n') + '\nmodule.exports = {' + names.join(',') + '};', {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX }
});
runInNewContext(compiled.outputText, ctx, { timeout: 1000 });

const config = { displayName: 'Notes', appIcon: { src: '/notes', alt: 'Generic icon' } };
function check(render, input, name) {
  let clicks = 0;
  const button = render({ config, ...input, onClick() { clicks++; } }).props.children;
  assert.equal(button.type, 'button');
  assert.equal(button.props['aria-label'], name);
  assert.equal(button.props.children[0].props.alt, '');
  button.props.onClick();
  assert.equal(clicks, 1);
  return button;
}

for (const active of [false, true]) test('application has the same explicit name when active=' + active, () => {
  const button = check(ctx.module.exports.DockItemViewApplication, { active }, 'Notes');
  if (active) assert.equal(button.props.children[1].props.children.props.alt, '');
});

test('minimized windows are distinguishable from the app and each other', () => {
  const render = ctx.module.exports.DockItemMinimizedApplication;
  check(render, { title: 'Draft' }, 'Restore Draft (Notes)');
  check(render, { title: 'Outline' }, 'Restore Outline (Notes)');
  check(render, { title: '  ' }, 'Restore Notes');
  check(render, { title: ' Notes ' }, 'Restore Notes');
});

test('rendered restore button safely exposes the window title', () => {
  const { renderToStaticMarkup } = require('react-dom/server');
  const markup = renderToStaticMarkup(ctx.module.exports.DockItemMinimizedApplication({
    config, title: '<Draft> & Notes', onClick() {},
  }));
  assert.match(markup, /<button\b[^>]*aria-label="Restore &lt;Draft&gt; &amp; Notes \(Notes\)"/);
  assert.doesNotMatch(markup, /<Draft>/);
});

test('minimized button forwards its input modality to the restore handler', () => {
  const inputs = [];
  const button = ctx.module.exports.DockItemMinimizedApplication({
    config, title: 'Draft', onClick(event) { inputs.push(event?.detail); },
  }).props.children;
  button.props.onClick({ detail: 0 });
  button.props.onClick({ detail: 1 });
  assert.deepEqual(inputs, [0, 1]);
});

test('Dock hover labels distinguish two minimized windows from the same app', () => {
  const render = ctx.module.exports.DockItemMinimizedApplication;
  assert.equal(check(render, { title: ' Draft ' }, 'Restore Draft (Notes)').props['data-tooltip'], 'Draft');
  assert.equal(check(render, { title: 'Outline' }, 'Restore Outline (Notes)').props['data-tooltip'], 'Outline');
  assert.equal(check(render, { title: '  ' }, 'Restore Notes').props['data-tooltip'], 'Notes');
});
