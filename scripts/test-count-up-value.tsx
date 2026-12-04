import * as React from 'react';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { CountUpValue } from '../components/ui/count-up-value';

function final(value: number | null | undefined, format?: (value: number) => string) {
  const markup = renderToStaticMarkup(<CountUpValue value={value} format={format} />);
  assert.match(markup, /aria-live="off"/);
  assert.equal((markup.match(/aria-hidden="true"/g) || []).length, 2);
  return markup.match(/class="sr-only">([^<]*)<\/span>/)?.[1];
}
assert.equal(final(null), '—');
assert.equal(final(undefined), '—');
assert.equal(final(Number.NaN), '—');
assert.equal(final(Infinity), '—');
assert.equal(final(0), '0');
assert.equal(final(123456), '123456');
const currency = (value: number) => new Intl.NumberFormat('en-IN', {style: 'currency', currency: 'INR', minimumFractionDigits: 2}).format(value);
assert.equal(final(100000.23, currency), '₹1,00,000.23');
assert.equal(final(-123.45, currency), '-₹123.45');
assert.equal(final(12.5, value => `${value}%`), '12.5%');
console.log('PASS: nine count-up SSR cases preserve exact final/accessibility text; missing and non-finite values never become zero.');
