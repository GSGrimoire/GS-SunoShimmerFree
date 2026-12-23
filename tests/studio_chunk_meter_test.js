import test from 'node:test';
import assert from 'node:assert/strict';
import { createMeter, measureChunk, summarizeMeter, MAX_METER_FRAMES } from '../studio-chunk-meter.js';
test('silence and empty state', () => { assert.deepEqual(summarizeMeter(createMeter(2)), {frames:0,peak:0,rms:0,clippedSamples:0}); assert.equal(summarizeMeter(measureChunk(createMeter(1),new Float32Array(4))).rms,0); });
test('stereo interleaving and chunk continuity', () => { let m=createMeter(2); m=measureChunk(m,new Float32Array([.5,-.5])); m=measureChunk(m,new Float32Array([1,-1])); const s=summarizeMeter(m); assert.equal(s.frames,2); assert.equal(s.peak,1); assert.equal(s.clippedSamples,0); assert.ok(Math.abs(s.rms-Math.sqrt(.625))<1e-7); });
test('source and prior state immutable', () => { const input=new Float32Array([.25]); const first=createMeter(1); const next=measureChunk(first,input); input[0]=1; assert.equal(first.frames,0); assert.equal(next.peak,.25); assert.ok(Object.isFrozen(next)); });
test('reject malformed and oversized chunks', () => { assert.throws(()=>createMeter(3)); assert.throws(()=>measureChunk(createMeter(2),new Float32Array(3))); assert.throws(()=>measureChunk(createMeter(1),new Float32Array(MAX_METER_FRAMES+1))); assert.throws(()=>measureChunk(createMeter(1),new Float32Array([NaN]))); assert.throws(()=>measureChunk(createMeter(1),new Float32Array([Infinity]))); });
test('safe frame overflow and corrupted state', () => { const s=Object.freeze({...createMeter(1),frames:Number.MAX_SAFE_INTEGER}); assert.throws(()=>measureChunk(s,new Float32Array(1))); assert.throws(()=>summarizeMeter(Object.freeze({...createMeter(1),sumSquares:NaN}))); });
test('eight-minute stereo stream stays constant-state', () => { let s=createMeter(2); const chunk=new Float32Array(MAX_METER_FRAMES*2); const total=480*48000; for(let i=0;i<Math.floor(total/MAX_METER_FRAMES);i++) s=measureChunk(s,chunk); const remaining=total%MAX_METER_FRAMES; if(remaining) s=measureChunk(s,new Float32Array(remaining*2)); assert.equal(s.frames,total); assert.equal(s.peak,0); assert.equal(Object.keys(s).length,5); });

test('counts only sample magnitudes above full scale, across chunk boundaries', () => {
  const below = 1 - 2 ** -24;
  const above = 1 + 2 ** -23;
  const first = measureChunk(createMeter(1), Float32Array.of(below, -below, 1, -1));
  const second = measureChunk(first, Float32Array.of(above, -above, 0));

  assert.equal(summarizeMeter(first).clippedSamples, 0);
  assert.equal(summarizeMeter(second).clippedSamples, 2);
  assert.equal(summarizeMeter(second).peak, above);
});

for (const channels of [1, 2]) {
  test(`rejects impossible clipped counts in ${channels}-channel meter state`, () => {
    const boundary = measureChunk(createMeter(channels), new Float32Array(channels).fill(2));
    const silentFrame = new Float32Array(channels);
    const invalid = Object.freeze({ ...boundary, clippedSamples: channels + 1 });

    assert.equal(summarizeMeter(boundary).clippedSamples, channels);
    assert.equal(summarizeMeter(measureChunk(boundary, silentFrame)).clippedSamples, channels);
    assert.throws(() => summarizeMeter(invalid), {
      name: 'TypeError', message: 'invalid meter state',
    });
    assert.throws(() => measureChunk(invalid, silentFrame), {
      name: 'TypeError', message: 'invalid meter state',
    });
  });
}
