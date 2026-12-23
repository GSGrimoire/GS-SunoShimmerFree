'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const workflowDir = path.resolve(__dirname, '../../.github/workflows');

function checkoutPersistsCredentials(source) {
  // Recognize the block-form checkout steps used in this repository.
  // Missing, dynamic or ambiguous inputs do not opt out of the default.
  const lines = source.split(/\r?\n/).filter(line => !/^\s*(?:#|$)/.test(line));
  const indent = line => line.length - line.trimStart().length;
  for (const [index, line] of lines.entries()) {
    const checkout = /^(\s*)(-\s+)?uses:[ \t]*(["']?)actions\/checkout@[^\s"']+\3[ \t]*(?:#.*)?$/i.exec(line);
    if (!checkout) continue;
    const propertyIndent = checkout[1].length + (checkout[2]?.length ?? 0);
    let inputs = [];
    for (let i = index + 1; i < lines.length && indent(lines[i]) >= propertyIndent; i++) {
      if (indent(lines[i]) !== propertyIndent || !/^with:\s*(?:#.*)?$/.test(lines[i].trim())) continue;
      if (i + 1 >= lines.length || indent(lines[i + 1]) <= propertyIndent) continue;
      const inputIndent = indent(lines[i + 1]);
      while (++i < lines.length && indent(lines[i]) > propertyIndent)
        if (indent(lines[i]) === inputIndent && /^persist-credentials\s*:/.test(lines[i].trim()))
          inputs.push(lines[i].trim());
      i--;
    }
    if (inputs.length !== 1 || !/^persist-credentials\s*:\s*(["']?)false\1\s*(?:#.*)?$/.test(inputs[0]))
      return true;
  }
  return false;
}

function auditWorkflow(source) {
  const failures = [];
  // Conservative text checks. Not a substitute for parsing YAML or evaluating
  // transitive permissions and third-party action behavior.
  if (/^\s*(?:pull_request_target|workflow_run)\s*:/m.test(source) ||
      /^\s*on\s*:\s*\[?[^\n]*(?:pull_request_target|workflow_run)/m.test(source))
    failures.push('privileged event trigger');
  if (/^\s*(?:permissions\s*:\s*write-all|(?:contents|actions|checks|deployments|issues|packages|pull-requests|security-events|statuses)\s*:\s*write)\s*(?:#.*)?$/m.test(source))
    failures.push('elevated repository permission');
  if (checkoutPersistsCredentials(source))
    failures.push('checkout must set persist-credentials: false');
  return failures;
}

test('policy catches privileged events, write scopes and persistent credentials', () => {
  for (const example of [
    'on:\n  pull_request_target:\n',
    'on: [push, workflow_run]',
    'permissions: write-all',
    'permissions:\n  contents: write',
    '- uses: actions/checkout@v4\n  with:\n    persist-credentials: true'
  ]) assert.notDeepEqual(auditWorkflow(example), [], example);
  assert.deepEqual(auditWorkflow('on:\n  pull_request:\npermissions:\n  contents: read\nwith:\n  persist-credentials: false\n'), []);
});

test('checkout requires an explicit false input on the same step', () => {
  const step = '      - uses: actions/checkout@v4';
  const ownInputs = '\n        with:\n          persist-credentials: false';
  const nextStep = '\n      - uses: example/another-action@v1';
  assert.notDeepEqual(auditWorkflow(step), []);
  assert.notDeepEqual(auditWorkflow(step + nextStep + ownInputs), []);
  assert.notDeepEqual(auditWorkflow(step + ownInputs.replace('false', 'true')), []);
  assert.deepEqual(auditWorkflow(step + ownInputs), []);
  assert.deepEqual(auditWorkflow('      - name: Checkout\n        uses: "actions/checkout@v4"' + ownInputs), []);
});

test('tracked workflows avoid skipped credential opt-outs and explicit privilege escalation', () => {
  assert.ok(fs.existsSync(workflowDir), 'workflow directory missing');
  const names = fs.readdirSync(workflowDir).filter(name => /\.ya?ml$/i.test(name));
  assert.ok(names.length > 0, 'no workflow files inspected');
  const violations = [];
  for (const name of names) {
    const findings = auditWorkflow(fs.readFileSync(path.join(workflowDir, name), 'utf8'));
    for (const finding of findings) violations.push(name + ': ' + finding);
  }
  assert.deepEqual(violations, []);
});
