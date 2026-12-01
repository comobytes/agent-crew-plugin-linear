import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createLinearService } from './linear.service.js';
import { fakeRepo } from './server.testutil.js';

const PR = { key: 'AGE-1', url: 'https://github.com/o/r/pull/1', title: 'Fix' };
const service = (success: boolean) => {
  const fake = fakeRepo({ answer: () => ({}), graphql: () => ({ attachmentLinkURL: { success } }) });
  return { ...fake, linear: createLinearService(fake.repo, () => ({ apiKey: 'k' })) };
};

test('attachPr links the PR URL to the ticket key', async () => {
  const { linear, gqlCalls } = service(true);
  await linear.attachPr(PR);
  assert.deepEqual(gqlCalls, [{ key: 'k', variables: { issueId: PR.key, url: PR.url, title: PR.title } }]);
});

test('attachPr fails when Linear does not confirm', async () => {
  await assert.rejects(service(false).linear.attachPr(PR), /did not confirm/);
});
