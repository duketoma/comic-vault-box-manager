import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeNumericInput } from './numericInput';

describe('sanitizeNumericInput', () => {
  it('preserves empty strings and single zero', () => {
    assert.equal(sanitizeNumericInput(''), '');
    assert.equal(sanitizeNumericInput('0'), '0');
  });

  it('strips leading zeros from integers', () => {
    assert.equal(sanitizeNumericInput('00'), '0');
    assert.equal(sanitizeNumericInput('01'), '1');
    assert.equal(sanitizeNumericInput('0025'), '25');
    assert.equal(sanitizeNumericInput('1998'), '1998');
  });

  it('preserves valid decimal prefixes while stripping extra leading zeros', () => {
    assert.equal(sanitizeNumericInput('0.'), '0.');
    assert.equal(sanitizeNumericInput('0.5'), '0.5');
    assert.equal(sanitizeNumericInput('00.5'), '0.5');
    assert.equal(sanitizeNumericInput('02.75'), '2.75');
    assert.equal(sanitizeNumericInput('.5'), '.5');
  });

  it('handles negative numbers cleanly', () => {
    assert.equal(sanitizeNumericInput('-05'), '-5');
    assert.equal(sanitizeNumericInput('-0.5'), '-0.5');
  });
});
