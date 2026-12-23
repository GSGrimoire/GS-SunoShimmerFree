import test from 'node:test';
import assert from 'node:assert/strict';
import { preflightStemGeometry } from '../studio-alignment-preflight.js';
const stem = (id, changes = {}) => ({ id, sampleRate: 48000, channels: 2, decodedFrames: 480 * 48000, offsetFrames: 0, ...changes });
test('ten eight-minute stems admit without decoding or allocating audio', () => {
  const result = preflightStemGeometry(Array.from({ length: 10 }, (_, i) => stem(`s${i}`)));
  assert.equal(result.totalFrames, 23040000);
  assert.equal(result.tracks.length, 10);
});
test('offsets and unequal lengths preserve exact sample-frame ends', () => {
  const result = preflightStemGeometry([stem('a', { decodedFrames: 100, offsetFrames: 23 }), stem('b', { decodedFrames: 50, offsetFrames: 100 })]);
  assert.equal(result.totalFrames, 150);
  assert.deepEqual(result.tracks.map(t => t.endFrame), [123, 150]);
});
test('geometry alone cannot establish source alignment', () => {
  const flags = [{}, { alignmentVerified: false }, { alignmentVerified: true, alignment: 'verified' }];
  for (const supplied of flags) {
    const result = preflightStemGeometry([stem('a', supplied), stem('b', supplied)]);
    assert.equal(result.alignment, 'unverified');
    assert.ok(result.tracks.every(track => !Object.hasOwn(track, 'alignmentVerified')));
  }
});
test('rejects incompatible sample rates rather than guessing', () => {
  assert.throws(() => preflightStemGeometry([stem('a'), stem('b', { sampleRate: 44100 })]), /Resampling/);
});
test('rejects malformed and duplicate track descriptors', () => {
  for (const input of [[], [stem('a'), stem('a')], [stem('a', { channels: 3 })], [stem('a', { decodedFrames: NaN })], [stem('a', { offsetFrames: -1 })], [stem('a', { id: '../bad' })], Array.from({ length: 11 }, (_, i) => stem(`s${i}`))]) assert.throws(() => preflightStemGeometry(input));
});
test('rejects safe integer overflow even when individual coordinates are safe', () => {
  assert.throws(() => preflightStemGeometry([stem('a', { offsetFrames: Number.MAX_SAFE_INTEGER, decodedFrames: 1 })]), /overflow/);
});
test('output is immutable and independent of mutated input', () => {
  const input = [stem('a')];
  const result = preflightStemGeometry(input);
  input[0].decodedFrames = 1;
  assert.equal(result.tracks[0].decodedFrames, 23040000);
  assert.throws(() => { result.tracks[0].decodedFrames = 1; }, TypeError);
  assert.throws(() => { result.tracks.push('x'); }, TypeError);
});
