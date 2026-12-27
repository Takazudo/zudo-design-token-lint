// Pure admission policy. Writers and fresh remote observations are supplied by the caller.
// This module has no deployment or registry credentials.
import assert from 'node:assert/strict';
import { isAllowedVersion } from '../release/lib.mjs';
export const gates = [
  'test-and-build (24.x)',
  'test-and-build (26.x)',
  'Template Drift Check',
  'Pin Parity Check',
  'Format Check',
  'Type Check',
  'Build Site',
  'HTML validate',
  'Build Doc History',
  'Preview Deploy',
];
const sha = (value) => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value);
const repo = 'Takazudo/zudo-design-token-lint';
// The durable release/active ref points to a unique ledger commit, never just main.
export function claimDecision(claim, facts) {
  const { id, owner, base, develop } = claim;
  assert(
    sha(id) &&
      sha(base) &&
      sha(develop) &&
      id !== base &&
      typeof owner === 'string' &&
      owner.trim(),
  );
  assert.equal(claim.repo, repo);
  assert.deepEqual(facts.remote, claim, 'claim changed');
  assert.equal(facts.verifiedOwner, owner);
  assert.equal(facts.actor, owner);
  assert.equal(facts.activeWriter, false);
  assert.equal(facts.pendingRuns, false);
  assert.equal(facts.openPR, false);
  if (facts.merged === true) {
    assert(sha(facts.accepted));
    assert.deepEqual(facts.docs, { sha: facts.accepted, deploy: 'success', smoke: true });
    assert.equal(facts.targetsReconciled, true);
    assert.equal(facts.syncVerified, true);
    return 'complete';
  }
  assert.equal(facts.merged, false);
  assert.equal(facts.tagAbsent, true);
  assert.equal(facts.registryAbsent, true);
  assert.equal(facts.neverSubmitted, true);
  assert.equal(facts.main, base);
  assert.equal(facts.authorizationId, id);
  assert(['cancel', 'resume'].includes(facts.action));
  return facts.action;
}
export function freezeRound({ base, head, develop, targets, claimId }) {
  assert(sha(claimId) && claimId !== base);
  assert([base, head, develop].every(sha) && Array.isArray(targets) && targets.length);
  const names = new Set();
  const destinations = targets.map(({ name, version, channel }) => {
    assert(typeof name === 'string' && /^@takazudo\/[a-z0-9-]+$/.test(name) && !names.has(name));
    names.add(name);
    assert(
      typeof version === 'string' &&
        isAllowedVersion(version) &&
        channel === (version.includes('-') ? 'next' : 'latest'),
    );
    return Object.freeze({ name, version, channel });
  });
  return Object.freeze({
    repo,
    base,
    head,
    develop,
    claimId,
    targets: Object.freeze(destinations),
  });
}
export function admit(round, pr) {
  if (pr.baseRef !== 'main' || pr.kind !== 'release') return false;
  const { head, base } = round;
  assert.deepEqual(pr.authorization, round);
  assert.deepEqual(pr.review, { head, base, approved: true });
  assert.equal(pr.head, head);
  assert.equal(pr.base, base);
  assert.equal(pr.develop, round.develop);
  for (const name of new Set([...gates, ...pr.required])) {
    assert.deepEqual(pr.checks[name], { head, base, result: 'success' }, name);
  }
  return true;
}
// Persist this snapshot at merge. Recovery must reuse it unchanged.
export function bindMerge(round, evidence) {
  if (!admit(round, evidence.pr)) return null;
  assert(sha(evidence.accepted));
  assert.deepEqual(evidence.parents, [round.base, round.head]);
  return Object.freeze({ round, accepted: evidence.accepted });
}
export async function deliver(binding, evidence, io) {
  if (!binding) return 'no publication';
  const { round } = binding;
  const { pr, accepted, candidate, parents, push } = structuredClone(evidence);
  if (!admit(round, pr)) return 'no publication';
  assert(sha(accepted) && candidate === accepted && accepted === binding.accepted);
  assert.deepEqual(parents, [round.base, round.head]);
  assert.deepEqual(push, { sha: accepted, branch: 'main', result: 'success' });
  // Create-only, never replace. This short writer lock is inside the durable release claim.
  const claim = await io.create(repo);
  if (!claim) return 'join';
  try {
    assert.equal(await io.activeClaim(), round.claimId);
    const operations = [];
    for (const target of round.targets) {
      const observed = await io.read(target);
      if (observed.state === 'published') {
        assert.equal(observed.provenance, candidate);
        assert.equal(observed.version, target.version);
        assert.equal(typeof observed.finalized, 'boolean');
        if (!observed.finalized) operations.push(['metadata', target]);
      } else {
        assert(observed.state === 'absent' && observed.neverSubmitted === true);
        operations.push(['submit', target]);
      }
    }
    for (const [action, target] of operations) {
      assert.equal(await io.activeClaim(), round.claimId);
      await io[action](target, candidate);
      const final = await io.read(target);
      assert(
        final.state === 'published' &&
          final.provenance === candidate &&
          final.version === target.version &&
          final.finalized === true,
      );
    }
    return 'verified';
  } finally {
    await io.unlock(claim);
  }
}
