'use strict'

// Fixed fictional protocol vectors only. This test has no file, network or cryptographic key access.

const assert = require('assert')
const fs = require('fs')
const path = require('path')
const {
  FORMAT_MAGIC,
  FORMAT_VERSION,
  buildAadDescriptor,
  buildHeaderAuthenticationContext,
  buildVmkWrapAad,
  canonicalize,
  canonicalizeAad,
  canonicalizeHeaderAuthenticationContext,
  createEmptyManifest,
  getHeaderAccessMode,
  validateEmptyManifest,
  validateHeader,
  validateHeaderManifestPair
} = require('../miniprogram/services/vault-format-contract')
const {
  REPLACEMENT_STEPS,
  isCompleteEnvelope,
  makeStableState,
  makeUninitializedState,
  recoverCreation,
  recoverReplacement,
  simulateCreation,
  simulateReplacement
} = require('../miniprogram/services/vault-transaction-contract')
const { assessKdfEvidence } = require('../miniprogram/services/vault-benchmark-policy')

function expectThrow(action, message) {
  let didThrow = false
  try { action() } catch (error) { didThrow = true }
  assert.strictEqual(didThrow, true, message)
}

function token(character, length) {
  if (length === 22 || length === 43) return `${character.repeat(length - 1)}A`
  return character.repeat(length)
}

const vaultId = token('v', 22)
const headerContextDigest = token('h', 43)
const header = {
  magic: FORMAT_MAGIC,
  formatVersion: FORMAT_VERSION,
  vaultId,
  cryptoSuite: 'XCHACHA20-POLY1305',
  passwordKdf: { name: 'scrypt', N: 32768, r: 8, p: 1, dkLen: 32, maxmem: 41943040, salt: token('p', 22) },
  passwordWrap: { objectId: token('w', 22), nonce: token('n', 32), ciphertext: token('c', 64) },
  recoveryKdf: { name: 'scrypt', N: 32768, r: 8, p: 1, dkLen: 32, maxmem: 41943040, salt: token('r', 22) },
  recoveryWrap: { objectId: token('x', 22), nonce: token('m', 32), ciphertext: token('d', 64) },
  manifestObjectId: token('o', 22),
  migrationState: 'ready'
}

// VF-01/02: public header is exact, nonmedical and independently wrapped.
assert.strictEqual(validateHeader(header), true)
assert.strictEqual(getHeaderAccessMode(header), 'READY')
assert.strictEqual(getHeaderAccessMode({ ...header, migrationState: 'migration-pending' }), 'READ_ONLY_MIGRATION')
expectThrow(() => validateHeader({ ...header, hospital: '虚构医院' }), 'VF-01: medical metadata must be rejected from the public header.')
expectThrow(() => validateHeader({ ...header, recordCount: 0 }), 'VF-01: even an empty record count must not leak through the public header.')
expectThrow(() => validateHeader({ ...header, recoveryKdf: { ...header.recoveryKdf, salt: header.passwordKdf.salt } }), 'VF-02: password and recovery salts must be independent.')
expectThrow(() => validateHeader({ ...header, recoveryWrap: { ...header.recoveryWrap, nonce: header.passwordWrap.nonce } }), 'VF-02: wrap nonces must not be reused.')
expectThrow(() => validateHeader({ ...header, recoveryWrap: { ...header.recoveryWrap, objectId: header.passwordWrap.objectId } }), 'VF-02: wrap object IDs must not be reused.')
expectThrow(() => validateHeader({ ...header, cryptoSuite: 'PLAINTEXT' }), 'VF-02: plaintext downgrade must fail.')

// VF-03: V1 manifest is empty, versioned and linked to the same vault.
const manifest = createEmptyManifest(vaultId)
assert.strictEqual(validateEmptyManifest(manifest), true)
expectThrow(() => validateEmptyManifest({ ...manifest, records: [{}] }), 'VF-03: V1 must not smuggle a record into the empty manifest.')
expectThrow(() => validateEmptyManifest({ ...manifest, revision: 1 }), 'VF-03: V1 empty manifest starts at revision zero.')

// VF-04: AAD is strict and canonical regardless of input key order.
const aad = {
  domain: FORMAT_MAGIC,
  formatVersion: FORMAT_VERSION,
  vaultId,
  objectType: 'manifest',
  objectId: header.manifestObjectId,
  revision: 0,
  chunkIndex: 0,
  chunkCount: 1,
  headerContextDigest
}
assert.deepStrictEqual(buildAadDescriptor(aad), aad)
assert.strictEqual(canonicalizeAad(aad), canonicalize({ ...aad }))
assert.strictEqual(canonicalize({ b: 2, a: 1 }), canonicalize({ a: 1, b: 2 }), 'VF-04: canonical order must be stable.')
expectThrow(() => buildAadDescriptor({ ...aad, chunkIndex: 1 }), 'VF-04: out-of-range chunk identity must fail.')
expectThrow(() => buildAadDescriptor({ ...aad, ignored: true }), 'VF-04: unknown AAD fields must fail.')
expectThrow(() => validateHeader({ ...header, passwordKdf: { ...header.passwordKdf, N: 2 ** 20, maxmem: 2 ** 30 } }), 'VF-02: untrusted KDF resource inflation must fail before derivation.')
expectThrow(() => validateHeader({ ...header, passwordWrap: { ...header.passwordWrap, nonce: `${header.passwordWrap.nonce}x` } }), 'VF-02: nonce encoding length must be exact.')
expectThrow(() => validateHeader({ ...header, vaultId: token('v', 22).slice(0, -1) + 'B' }), 'VF-02: noncanonical base64url identifiers must fail.')

const headerAuthenticationContext = buildHeaderAuthenticationContext(header)
assert.strictEqual(headerAuthenticationContext.passwordWrap.ciphertext, undefined, 'VF-04: ciphertext must not be circularly included in its AAD context.')
assert.notStrictEqual(
  canonicalizeHeaderAuthenticationContext(header),
  canonicalizeHeaderAuthenticationContext({ ...header, migrationState: 'migration-pending' }),
  'VF-04: migration state changes must alter the authenticated header context.'
)
const passwordWrapAad = buildVmkWrapAad(header, 'password', headerContextDigest)
const recoveryWrapAad = buildVmkWrapAad(header, 'recovery', headerContextDigest)
assert.notStrictEqual(passwordWrapAad.objectId, recoveryWrapAad.objectId, 'VF-02: wrap AAD objects are distinct.')
assert.notStrictEqual(passwordWrapAad.objectType, recoveryWrapAad.objectType, 'VF-02: wrap AAD domains are distinct.')
assert.strictEqual(validateHeaderManifestPair(header, manifest, aad, headerContextDigest), true)
expectThrow(() => validateHeaderManifestPair(header, { ...manifest, vaultId: token('z', 22) }, aad, headerContextDigest), 'VF-03: a manifest from another vault must fail.')
expectThrow(() => validateHeaderManifestPair(header, manifest, { ...aad, objectId: token('z', 22) }, headerContextDigest), 'VF-03: a substituted manifest object ID must fail.')
expectThrow(() => validateHeaderManifestPair(header, manifest, aad, token('q', 43)), 'VF-04: a substituted header context digest must fail.')

// VT-01: every replacement interruption recovers only an authenticated old/new stable generation.
REPLACEMENT_STEPS.forEach((faultAfter) => {
  const interrupted = simulateReplacement(makeStableState(1), 2, faultAfter)
  const recovered = recoverReplacement(interrupted.state)
  assert.ok(['READY', 'ROLLED_BACK'].includes(recovered.outcome), `VT-01: ${faultAfter} must remain recoverable.`)
  assert.ok([1, 2].includes(recovered.generation), `VT-01: ${faultAfter} must select only a complete generation.`)
  assert.strictEqual(recovered.state.phase, 'STABLE')
  assert.strictEqual(isCompleteEnvelope(recovered.state.active), true)
  assert.strictEqual(recovered.state.next, null)
  assert.strictEqual(recovered.state.backup, null)
})
const completed = simulateReplacement(makeStableState(1), 2)
assert.strictEqual(recoverReplacement(completed.state).generation, 2, 'VT-01: complete replacement keeps the new generation.')

// VT-02: creation residue is preserved for explicit recovery/cleanup and is never silently discarded.
;['WRITE_NEXT', 'VERIFY_NEXT', 'PROMOTE_NEXT', 'VERIFY_ACTIVE'].forEach((faultAfter) => {
  const recovered = recoverCreation(simulateCreation(faultAfter).state)
  assert.ok(['SETUP_RECOVERY_REQUIRED', 'READY'].includes(recovered.outcome), `VT-02: ${faultAfter} has a fail-closed outcome.`)
  if (recovered.outcome === 'SETUP_RECOVERY_REQUIRED') assert.notStrictEqual(recovered.state.next, null)
  if (recovered.outcome === 'READY') assert.strictEqual(isCompleteEnvelope(recovered.state.active), true)
})
assert.strictEqual(recoverCreation(makeUninitializedState()).outcome, 'UNINITIALIZED', 'VT-02: only a genuinely empty state is uninitialized.')

// VT-03: corrupt active and absent backup never silently initialize or overwrite.
const corruptState = {
  active: {
    generation: 2,
    headerGeneration: 2,
    manifestGeneration: 1,
    headerValid: true,
    manifestValid: true,
    linked: true
  },
  next: null,
  backup: null,
  phase: 'NEXT_PROMOTED'
}
assert.strictEqual(recoverReplacement(corruptState).outcome, 'READ_ONLY_ERROR')

// KB-01: simulator and one phone remain insufficient; two complete phones only open human review.
const completeChecks = { module: true, random: true, kdf: true, roundtrip: true, tamper: true }
const simulator = { environment: 'simulator', deviceLabel: 'simulator', durationMs: 272, checks: completeChecks, crashed: false, hung: false, blackScreen: false }
const phoneA = {
  environment: 'physical-device',
  deviceLabel: 'phone-a',
  deviceModel: 'fictional-model-a',
  osVersion: 'fictional-os-a',
  wechatVersion: 'fictional-wechat-a',
  durationMs: 245,
  checks: completeChecks,
  crashed: false,
  hung: false,
  blackScreen: false,
  severeLag: false,
  noticeableOverheat: false
}
assert.strictEqual(assessKdfEvidence([simulator, phoneA]).status, 'PENDING_SECOND_DEVICE')
const phoneB = {
  ...phoneA,
  deviceLabel: 'phone-b',
  deviceModel: 'fictional-model-b',
  osVersion: 'fictional-os-b',
  wechatVersion: 'fictional-wechat-b',
  durationMs: 300
}
const ready = assessKdfEvidence([simulator, phoneA, phoneB])
assert.strictEqual(ready.status, 'READY_FOR_PARAMETER_REVIEW')
assert.strictEqual(ready.mayFreezeParameters, false, 'KB-01: code must never auto-freeze security parameters.')
const failedPhoneB = { ...phoneB, checks: { ...completeChecks, tamper: false } }
assert.strictEqual(assessKdfEvidence([phoneA, failedPhoneB]).status, 'PENDING_SECOND_DEVICE')
const missingRuntimeEvidence = { ...phoneB, wechatVersion: '' }
assert.strictEqual(assessKdfEvidence([phoneA, missingRuntimeEvidence]).status, 'PENDING_SECOND_DEVICE')
const overheatedPhoneB = { ...phoneB, noticeableOverheat: true }
assert.strictEqual(assessKdfEvidence([phoneA, overheatedPhoneB]).status, 'PENDING_SECOND_DEVICE')

const sourceFiles = [
  'miniprogram/services/vault-format-contract.js',
  'miniprogram/services/vault-transaction-contract.js',
  'miniprogram/services/vault-benchmark-policy.js'
].map((relativePath) => path.join(__dirname, '..', relativePath))
const source = sourceFiles.map((filePath) => fs.readFileSync(filePath, 'utf8')).join('\n')
;['getFileSystemManager', 'USER_DATA_PATH', 'setStorage', 'request', 'uploadFile', 'cloud', 'console.'].forEach((forbidden) => {
  assert.strictEqual(source.includes(forbidden), false, `VF-05: protocol contracts must not contain ${forbidden}.`)
})
assert.strictEqual(source.includes('vault-crypto'), false, 'VF-05: protocol design must not create or process real key material.')

console.log('V1 format and transaction contracts: strict header/AAD, empty manifest, crash recovery and benchmark gate checks passed.')
