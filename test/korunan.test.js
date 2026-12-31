import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { korunanlar } from '../src/korunan.js';

test('korunan hisseler: dosya yoksa bos, bozuksa bot acilmaz', (t) => {
  const kok = mkdtempSync(path.join(os.tmpdir(), 'korunan-'));
  t.after(() => rmSync(kok, { recursive: true }));
  const yaz = (x) => writeFileSync(path.join(kok, 'kisisel.json'), x);
  assert.deepEqual(korunanlar(kok), []);
  yaz('{"korunan":["BBBB","AAAA","BBBB"]}');
  assert.deepEqual(korunanlar(kok), ['BBBB', 'AAAA']);
  for (const x of ['', '{}', '{"korunan":["b"]}']) { yaz(x); assert.throws(() => korunanlar(kok)); }
});
