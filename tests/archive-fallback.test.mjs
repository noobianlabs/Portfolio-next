import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const pdf = /<a\s+href="\/assets\/cv\/Abdullah_Saleh_resume\.pdf"[^>]*>([^<]+)<\/a>/g;
for (const [path, expected] of [
  ['apps/web/components/scene-loader/SceneLoader.tsx', 4],
  ['apps/web/components/noscript/NoScript.tsx', 1],
]) {
  test(`${path} keeps the old PDF linked and labels it archived`, () => {
    const source = readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
    const names = [...source.matchAll(pdf)].map(match => match[1]);
    assert.equal(names.length, expected);
    for (const name of names) assert.match(name, /archived r[eé]sum[eé]/i);
  });
}

test('the archived résumé fallback serves a tracked PDF, not a placeholder', () => {
  const file = readFileSync(new URL('../apps/web/public/assets/cv/Abdullah_Saleh_resume.pdf', import.meta.url));
  assert.match(file.subarray(0, 16).toString('ascii'), /^%PDF-\d\.\d/);
  assert.match(file.subarray(-64).toString('ascii'), /%%EOF\s*$/);
});
