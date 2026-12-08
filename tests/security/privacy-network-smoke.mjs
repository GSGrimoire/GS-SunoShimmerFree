#!/usr/bin/env node
// Local-only browser network smoke test; Playwright is optional and separately installed.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const [site, fixture] = process.argv.slice(2);
if (!site || !fixture) {
  console.error('Usage: node privacy-network-smoke.mjs <local-http-url> <synthetic-wav-path>');
  process.exit(2);
}

const url = new URL(site);
if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) || url.protocol !== 'http:') {
  throw new Error('Only loopback HTTP URLs allowed');
}

const bytes = readFileSync(resolve(fixture));
if (bytes.length < 44 || bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WAVE') {
  throw new Error('Synthetic WAV required');
}

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  throw new Error('Install Playwright and Chromium in isolated test environment');
}

function unexpected(request) {
  const target = new URL(request.url());
  if (target.protocol !== 'http:' && target.protocol !== 'https:') return false;
  return target.origin !== url.origin || !['GET', 'HEAD'].includes(request.method()) || target.search !== '';
}

const browser = await chromium.launch({ headless: true });
const counts = {
  startup: { observed: 0, unexpected: 0 },
  import: { observed: 0, unexpected: 0 }
};
let phase = counts.startup;
try {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  context.on('request', (request) => {
    const protocol = new URL(request.url()).protocol;
    if (protocol !== 'http:' && protocol !== 'https:') return;
    phase.observed++;
    if (unexpected(request)) phase.unexpected++;
  });
  await context.route('**/*', (route) => unexpected(route.request()) ? route.abort() : route.continue());

  const page = await context.newPage();
  try {
    await page.goto(url.href, { waitUntil: 'networkidle' });
    const input = page.locator('input[type="file"]#file');
    const transport = page.locator('#transport');
    if (await input.count() !== 1 || await transport.count() !== 1 || await transport.isVisible()) {
      throw new Error('Expected the single-track importer before audio is loaded');
    }

    phase = counts.import;
    await input.setInputFiles({ name: 'synthetic-test.wav', mimeType: 'audio/wav', buffer: bytes });
    // The player is exposed only after a decoded buffer is installed.
    await page.waitForFunction(() => {
      const details = document.querySelector('#fileLine')?.textContent ?? '';
      return document.querySelector('#transport')?.hidden === false &&
        document.querySelector('#songTitle')?.textContent === 'synthetic-test' &&
        /kHz, .+ WAV$/.test(details);
    }, undefined, { timeout: 10000 }).catch(() => {
      throw new Error('Synthetic WAV import did not complete');
    });
    // Keep watching after successful decode so follow-on requests are counted.
    await page.waitForTimeout(2000);
  } finally {
    console.log(JSON.stringify(counts, null, 2));
  }

  if (counts.startup.unexpected || counts.import.unexpected) {
    throw new Error('Unexpected HTTP(S) request during startup or import');
  }
  console.log('PASS: synthetic WAV decoded and no unexpected HTTP(S) requests observed');
} finally {
  await browser.close();
}
