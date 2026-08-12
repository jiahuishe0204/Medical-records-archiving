'use strict';

// Supplier-neutral, in-memory domain rules for S2 development.
// It deliberately contains no HTTP listener, persistence adapter, credential,
// cloud SDK, telemetry, or real medical data handling.

function domainError(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}

function createInMemoryState() {
  return {
    devices: new Map(),
    documents: new Map(),
    events: []
  };
}

function addDevice(state, deviceId, accountId, deviceState) {
  if (!deviceId || !accountId || !['pending', 'verified', 'revoked', 'expired', 'rejected'].includes(deviceState)) {
    throw domainError('INVALID_DEVICE');
  }
  state.devices.set(deviceId, { accountId, state: deviceState });
}

function requireVerifiedDevice(state, actor) {
  const device = actor && state.devices.get(actor.deviceId);
  if (!actor || !device || device.accountId !== actor.accountId || device.state !== 'verified') {
    throw domainError('DEVICE_NOT_VERIFIED');
  }
}

function requireOwnActiveDocument(state, actor, documentId) {
  requireVerifiedDevice(state, actor);
  const document = state.documents.get(documentId);
  // Use the same response for an unknown identifier and another account's identifier.
  if (!document || document.accountId !== actor.accountId) throw domainError('DOCUMENT_NOT_FOUND');
  if (document.deletedAt) throw domainError('DOCUMENT_DELETED');
  return document;
}

function validateDocumentInput(input) {
  if (!input || !input.id || !input.assetId || !input.metadata || !input.metadataSources) {
    throw domainError('INVALID_DOCUMENT');
  }
  if (input.metadata.date && !input.metadata.dateContext) {
    throw domainError('DATE_CONTEXT_REQUIRED');
  }
}

function createDocument(state, actor, input) {
  requireVerifiedDevice(state, actor);
  validateDocumentInput(input);
  if (state.documents.has(input.id)) throw domainError('DOCUMENT_ID_CONFLICT');

  const document = {
    id: input.id,
    accountId: actor.accountId,
    assetId: input.assetId,
    metadata: input.metadata,
    metadataSources: input.metadataSources,
    revision: 1,
    deletedAt: null
  };
  state.documents.set(document.id, document);
  return document;
}

function readDocument(state, actor, documentId) {
  return requireOwnActiveDocument(state, actor, documentId);
}

function reviseMetadata(state, actor, documentId, baseRevision, metadata, metadataSources) {
  const document = requireOwnActiveDocument(state, actor, documentId);
  if (baseRevision !== document.revision) throw domainError('METADATA_CONFLICT');
  if (!metadata || !metadataSources || (metadata.date && !metadata.dateContext)) {
    throw domainError('INVALID_METADATA');
  }

  document.metadata = metadata;
  document.metadataSources = metadataSources;
  document.revision += 1;
  return document;
}

function replaceOriginalAsset() {
  // A correction creates a distinct document; a stored original is never overwritten.
  throw domainError('ORIGINAL_ASSET_IMMUTABLE');
}

function deleteDocument(state, actor, documentId, deletedAt) {
  const document = requireOwnActiveDocument(state, actor, documentId);
  document.deletedAt = deletedAt || 'local-test-time';
  document.revision += 1;
  return document;
}

function applyIncomingRevision(state, actor, incoming) {
  if (!incoming || !incoming.id) throw domainError('INVALID_REVISION');
  const document = requireOwnActiveDocument(state, actor, incoming.id);
  if (incoming.baseRevision !== document.revision) throw domainError('METADATA_CONFLICT');
  return reviseMetadata(state, actor, incoming.id, incoming.baseRevision, incoming.metadata, incoming.metadataSources);
}

function recordAuditEvent(state, event) {
  const safeEvent = {
    category: event && event.category,
    resultCode: event && event.resultCode,
    riskLevel: event && event.riskLevel,
    occurredAt: event && event.occurredAt,
    anonymousLinkId: event && event.anonymousLinkId
  };
  state.events.push(safeEvent);
  return safeEvent;
}

module.exports = {
  addDevice,
  applyIncomingRevision,
  createDocument,
  createInMemoryState,
  deleteDocument,
  domainError,
  readDocument,
  recordAuditEvent,
  replaceOriginalAsset,
  reviseMetadata
};
