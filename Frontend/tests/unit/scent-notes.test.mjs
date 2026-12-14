import test from 'node:test';
import assert from 'node:assert/strict';
import {
  referenceScentNotes,
  muskLabelNotes,
} from '../../src/app/features/storefront/data/reference-scent-notes.ts';

test('sourced notes have bilingual valid names, unique product mappings and explicit original versions', () => {
  const all = [...referenceScentNotes, ...muskLabelNotes];
  assert.equal(new Set(all.map((p) => p.slug)).size, all.length);
  for (const p of all) {
    assert.ok(p.notes.length > 0 && p.notes.length <= 30);
    assert.equal(new Set(p.notes.map((n) => n.name_en.toLowerCase())).size, p.notes.length);
    for (const n of p.notes) {
      assert.ok(n.name_en.trim() && n.name_en.length <= 100);
      assert.ok(n.name_ar.trim() && n.name_ar.length <= 100);
      assert.match(n.name_ar, /[\u0600-\u06ff]/);
      assert.doesNotMatch(n.name_ar + n.name_en, /\?{2,}|\uFFFD/);
    }
  }
  for (const p of referenceScentNotes) assert.equal(new URL(p.source).protocol, 'https:');
  assert.match(
    referenceScentNotes.find((p) => p.slug === 'invictus-elixir').original,
    /Victory Elixir/,
  );
  assert.match(
    referenceScentNotes.find((p) => p.slug === 'vanilla-powder').original,
    /Eau de Parfum/,
  );
  for (const unresolved of ['red-sea', 'the-rebel', 'very-sexy-now']) {
    assert.equal(
      all.some((p) => p.slug === unresolved),
      false,
    );
  }
});
