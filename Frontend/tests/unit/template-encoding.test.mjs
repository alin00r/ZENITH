import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

test('UI templates contain valid UTF-8 and no damaged translation placeholders', () => {
  const root = new URL('../../src/', import.meta.url);
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const templates = readdirSync(root, { recursive: true }).filter((p) => p.endsWith('.html'));
  assert.ok(templates.length > 0);
  for (const path of templates) {
    const text = decoder.decode(readFileSync(new URL(path.replaceAll('\\', '/'), root)));
    assert.doesNotMatch(text, /\?{2,}|\uFFFD/, `${path}: damaged text`);
  }
});
