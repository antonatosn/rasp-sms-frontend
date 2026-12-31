import '@angular/compiler';
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { calcSmsParts, toGsm7Translit } from './app';

describe('SMS encoding & segmentation property-based fuzz tests (fast-check)', () => {
  it('maintains valid GSM-7 / UCS-2 segmentation invariants for arbitrary Unicode strings', async () => {
    await fc.assert(
      fc.property(fc.string({ maxLength: 600 }), fc.boolean(), (input, translit) => {
        const res = calcSmsParts(input, translit);
        expect(['GSM-7', 'UCS-2']).toContain(res.encoding);
        expect(res.parts).toBeGreaterThanOrEqual(1);
        expect(res.length).toBeGreaterThanOrEqual(0);
        expect(res.remaining).toBeGreaterThanOrEqual(0);
        expect(res.limitTotal).toBeGreaterThanOrEqual(res.length);
        expect(res.limitTotal - res.length).toBe(res.remaining);
        expect(res.nonGsmChars.length).toBeLessThanOrEqual(8);

        if (res.encoding === 'GSM-7') {
          expect(res.nonGsmChars).toEqual([]);
          const perPart = res.parts === 1 ? 160 : 153;
          expect(res.limitTotal).toBe(res.parts * perPart);
        } else {
          const perPart = res.parts === 1 ? 70 : 67;
          expect(res.limitTotal).toBe(res.parts * perPart);
        }
      }),
      { numRuns: 300 }
    );
  });

  it('keeps pure printable ASCII strictly inside GSM-7 without transliteration', async () => {
    const asciiArb = fc.string({
      unit: fc.constantFrom(...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 .,!?-:/+@#()'.split('')),
      minLength: 1,
      maxLength: 400,
    });
    await fc.assert(
      fc.property(asciiArb, (msg) => {
        const res = calcSmsParts(msg, false);
        expect(res.encoding).toBe('GSM-7');
        expect(res.transliterated).toBe(false);
        expect(res.effectiveText).toBe(msg);
        expect(res.length).toBe(msg.length);
      }),
      { numRuns: 200 }
    );
  });

  it('transliterates Greek text idempotently without throwing on arbitrary Unicode', async () => {
    await fc.assert(
      fc.property(fc.string({ maxLength: 300 }), (raw) => {
        const once = toGsm7Translit(raw);
        const twice = toGsm7Translit(once);
        expect(twice).toBe(once);
      }),
      { numRuns: 200 }
    );
  });
});
