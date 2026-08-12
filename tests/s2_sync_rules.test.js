'use strict';

// Offline model test only. It is not a server and never opens a network connection.
// Every identifier and document label is fictional by design.

const assert = require('assert');
const {
  addDevice,
  applyIncomingRevision,
  createDocument,
  createInMemoryState,
  deleteDocument,
  readDocument,
  recordAuditEvent,
  replaceOriginalAsset,
  reviseMetadata
} = require('../server/domain/sync-rules');

function expectError(code, action) {
  assert.throws(action, (error) => error && error.code === code, `Expected ${code}`);
}

const state = createInMemoryState();
addDevice(state, 'device-alpha-main', 'account-alpha', 'verified');
addDevice(state, 'device-alpha-new', 'account-alpha', 'pending');
addDevice(state, 'device-beta-main', 'account-beta', 'verified');
const alpha = { accountId: 'account-alpha', deviceId: 'device-alpha-main' };
const alphaPending = { accountId: 'account-alpha', deviceId: 'device-alpha-new' };
const beta = { accountId: 'account-beta', deviceId: 'device-beta-main' };
const document = createDocument(state, alpha, {
  id: 'fictional-document-001',
  assetId: 'fictional-asset-001',
  metadata: { date: '2026-01-01', dateContext: '资料日期未注明', institution: '虚构机构甲' },
  metadataSources: {
    date: { source: '用户补充', locator: null },
    institution: { source: '用户补充', locator: null }
  }
});

assert.strictEqual(readDocument(state, alpha, document.id).revision, 1, 'Verified owner can read own document.');
expectError('DEVICE_NOT_VERIFIED', () => readDocument(state, alphaPending, document.id));
expectError('DOCUMENT_NOT_FOUND', () => readDocument(state, beta, document.id));

const revised = reviseMetadata(state, alpha, document.id, 1, {
  date: '2026-01-01', dateContext: '报告出具日期', institution: '虚构机构甲'
}, {
  date: { source: '用户补充', locator: null },
  institution: { source: '用户补充', locator: null }
});
assert.strictEqual(revised.revision, 2, 'Metadata revisions advance monotonically.');
assert.strictEqual(revised.metadata.dateContext, '报告出具日期', 'Date context remains explicit.');
assert.strictEqual(revised.metadataSources.date.source, '用户补充', 'Field source remains available.');
expectError('METADATA_CONFLICT', () => reviseMetadata(state, alpha, document.id, 1, revised.metadata, revised.metadataSources));
expectError('ORIGINAL_ASSET_IMMUTABLE', () => replaceOriginalAsset());

const deleted = deleteDocument(state, alpha, document.id);
assert.ok(deleted.deletedAt, 'Deletion creates a tombstone.');
expectError('DOCUMENT_DELETED', () => readDocument(state, alpha, document.id));
expectError('DOCUMENT_DELETED', () => applyIncomingRevision(state, alpha, {
  id: document.id, baseRevision: 3, metadata: revised.metadata, metadataSources: revised.metadataSources
}));

const audit = recordAuditEvent(state, {
  category: 'sync_request', resultCode: 'DENIED', riskLevel: 'low', occurredAt: 'fictional-time-002', anonymousLinkId: 'rotating-link-001',
  documentTitle: 'discard-me', institution: 'discard-me', labels: ['discard-me'], objectPath: 'discard-me'
});
assert.deepStrictEqual(Object.keys(audit).sort(), ['anonymousLinkId', 'category', 'occurredAt', 'resultCode', 'riskLevel'].sort(), 'Audit event excludes document fields.');
assert.strictEqual(JSON.stringify(audit).includes('discard-me'), false, 'Document details never enter audit output.');

console.log('S2 offline sync rules: 9 checks passed.');
