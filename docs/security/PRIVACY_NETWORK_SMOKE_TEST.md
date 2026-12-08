# Local-first network privacy smoke test

This optional harness checks startup and one single-track import on a loopback HTTP origin. It requires Playwright and Chromium in an isolated test environment. Use a generated WAV with no private audio.

```sh
node tests/security/privacy-network-smoke.mjs http://127.0.0.1:8000 ./synthetic.wav
```

The test starts with an unloaded player, selects the WAV through the single-track file input, and waits for the decoded-audio summary and transport controls. It fails if the page ignores the file or only displays its name. The two-second observation window starts after successful decoding.

The browser context records HTTP(S) request counts during startup and import. The policy allows same-origin GET and HEAD requests without query strings. Playwright aborts unexpected routed requests. The verdict counts unexpected request attempts, including attempts during startup, and logs only aggregate counts. Start with a page that uses local assets. A third-party startup asset will fail this smoke test.

## Remaining checks

- Exercise editing, playback, export, cancellation and reload on the intended release head. Inspect browser storage and cover delayed requests separately.
- Exercise service workers separately. The harness blocks them, and it does not certify redirects, WebSockets, other browser channels or runtime privacy.
- Verify that an inert file input fails, a clean decode passes, and a prohibited request is counted and blocked before using the result as evidence for the import path.

Security gate: issue #36.
