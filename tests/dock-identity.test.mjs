import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';

const require = createRequire(import.meta.url);
const React = require('react');
const ts = require('typescript');
const source = readFileSync(new URL('../apps/desktop/components/Dock/Dock.tsx', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
});
const config = { appName: 'Notes.app', displayName: 'Notes', path: '/Applications/', appIcon: { src: '/notes' } };
const modules = { exports: {} };
runInNewContext(outputText, {
  exports: modules.exports,
  require(path) {
    if (path === 'react') return {
      ...React, useState: value => [value, () => {}], useEffect: () => {}, useRef: () => ({ current: null }),
    };
    if (path === 'react/jsx-runtime') return require(path);
    return new Proxy({}, { get: (_, key) => typeof key === 'string' && key.endsWith('Config')
      ? { ...config, appName: key, displayName: key } : undefined });
  },
});

function restoreKeys(ids, activeApplications = []) {
  const root = modules.exports.Dock({
    apis: { system: { isDebug: () => false }, fileSystem: {} },
    manager: { listApplications: () => activeApplications },
    windowCompositor: {
      listMinimizedWindows: () => ids.map(id => ({ id, title: 'Same draft', application: { config: () => config } })),
    },
  });
  return Array.from(root.props.children.props.children.props.children[0])
    .filter(fragment => fragment.props.children.props?.children?.props?.['aria-label'] === 'Restore Same draft (Notes)')
    .map(fragment => fragment.key);
}

test('same-title minimized windows keep separate identities when preceding entries or apps change', () => {
  const [first, second] = restoreKeys([17, 23]);
  assert.notEqual(first, second);
  assert.deepEqual(restoreKeys([23], [{ config: () => config }]), [second]);
  assert.deepEqual(restoreKeys([23, 17]), [second, first]);
});

test('the overflow window does not inherit a previously visible window identity', () => {
  const before = restoreKeys([1, 2, 3, 4, 5, 6]);
  const after = restoreKeys([2, 3, 4, 5, 6]);
  assert.equal(before.length, 5);
  assert.deepEqual(after.slice(0, 4), before.slice(1));
  assert.ok(!before.includes(after[4]));
});
