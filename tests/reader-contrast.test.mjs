import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../apps/web/styles/Portfolio.module.css', import.meta.url), 'utf8');
const palette = new Map([...css.matchAll(/--([\w-]+):\s*#([0-9a-f]{6});/gi)].map(([, token, hex]) => [token, hex]));

function luminance(token) {
  const hex = palette.get(token);
  assert.ok(hex, 'missing reader palette color: ' + token);
  return [0.2126, 0.7152, 0.0722].reduce((total, weight, i) => {
    const channel = Number.parseInt(hex.slice(2 * i, 2 * i + 2), 16) / 255;
    const linear = channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    return total + weight * linear;
  }, 0);
}

const pairs = [
  ['ink', 'paper', 4.5, 'project copy'],
  ['muted-ink', 'paper', 4.5, 'project context'],
  ['rust', 'paper', 4.5, 'project links'],
  ['paper', 'forest', 4.5, 'navigation'],
  ['muted', 'forest', 4.5, 'location and footer'],
  ['coral', 'forest', 4.5, 'contact links'],
  ['control-border', 'paper', 3, 'unselected filter outline'],
];

for (const [foreground, background, minimum, role] of pairs) {
  test('reader palette contrast: ' + role, () => {
    const [light, dark] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
    const ratio = (light + 0.05) / (dark + 0.05);
    assert.ok(ratio >= minimum, role + ' requires ' + minimum + ':1, got ' + ratio.toFixed(2) + ':1');
  });
}
