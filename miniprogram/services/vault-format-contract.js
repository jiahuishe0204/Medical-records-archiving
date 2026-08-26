'use strict'

// V1 format contract only. It validates public structure and canonical metadata.
// It does not generate secrets, encrypt bytes, read files, persist state or use a network.

const FORMAT_MAGIC = 'MRA-LOCAL-VAULT'
const FORMAT_VERSION = 1
const CRYPTO_SUITE = 'XCHACHA20-POLY1305'
const KDF_NAME = 'scrypt'
const KDF_RESOURCE_LIMITS = Object.freeze({
  minN: 2 ** 14,
  maxN: 2 ** 18,
  maxR: 16,
  maxP: 4,
  maxmem: 128 * 1024 * 1024
})

const HEADER_FIELDS = Object.freeze([
  'magic',
  'formatVersion',
  'vaultId',
  'cryptoSuite',
  'passwordKdf',
  'passwordWrap',
  'recoveryKdf',
  'recoveryWrap',
  'manifestObjectId',
  'migrationState'
])

const KDF_FIELDS = Object.freeze(['name', 'N', 'r', 'p', 'dkLen', 'maxmem', 'salt'])
const WRAP_FIELDS = Object.freeze(['objectId', 'nonce', 'ciphertext'])
const MANIFEST_FIELDS = Object.freeze(['schemaVersion', 'vaultId', 'revision', 'records', 'transactions', 'tombstones'])
const AAD_FIELDS = Object.freeze([
  'domain', 'formatVersion', 'vaultId', 'objectType', 'objectId', 'revision', 'chunkIndex', 'chunkCount',
  'headerContextDigest'
])
const OBJECT_TYPES = Object.freeze([
  'vmk-password-wrap',
  'vmk-recovery-wrap',
  'manifest',
  'record-meta',
  'asset-chunk',
  'transaction'
])

const FORBIDDEN_MEDICAL_FIELDS = Object.freeze([
  'patientName', 'title', 'disease', 'diagnosis', 'symptom', 'hospital', 'department',
  'date', 'fileName', 'originalFileName', 'recordCount', 'recentRecord', 'thumbnail', 'ocrText'
])

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

function assertPlainObject(value, label) {
  if (!isPlainObject(value)) throw new TypeError(`${label} must be a plain object`)
}

function assertExactFields(value, allowedFields, label) {
  assertPlainObject(value, label)
  const allowed = new Set(allowedFields)
  const actual = Object.keys(value)
  const unknown = actual.filter((field) => !allowed.has(field))
  const missing = allowedFields.filter((field) => !Object.prototype.hasOwnProperty.call(value, field))
  if (unknown.length) throw new Error(`${label} contains unknown fields`)
  if (missing.length) throw new Error(`${label} is missing required fields`)
}

function assertSafeInteger(value, minimum, label) {
  if (!Number.isSafeInteger(value) || value < minimum) throw new Error(`${label} is invalid`)
}

const BASE64URL_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'

function assertBase64UrlBytes(value, label, expectedBytes) {
  const exactLength = Math.ceil((expectedBytes * 8) / 6)
  if (typeof value !== 'string' || value.length !== exactLength || !/^[A-Za-z0-9_-]+$/.test(value)) {
    throw new Error(`${label} must be an opaque base64url token`)
  }
  const excessBits = exactLength * 6 - expectedBytes * 8
  if (excessBits > 0) {
    const lastValue = BASE64URL_ALPHABET.indexOf(value[value.length - 1])
    const excessMask = (1 << excessBits) - 1
    if ((lastValue & excessMask) !== 0) throw new Error(`${label} must use canonical base64url encoding`)
  }
}

function assertNoForbiddenMedicalFields(value, label = 'object') {
  const forbidden = new Set(FORBIDDEN_MEDICAL_FIELDS)
  function visit(current) {
    if (Array.isArray(current)) {
      current.forEach(visit)
      return
    }
    if (!isPlainObject(current)) return
    Object.entries(current).forEach(([key, nested]) => {
      if (forbidden.has(key)) throw new Error(`${label} contains a forbidden medical field`)
      visit(nested)
    })
  }
  visit(value)
  return true
}

function validateKdf(value, label) {
  assertExactFields(value, KDF_FIELDS, label)
  if (value.name !== KDF_NAME) throw new Error(`${label} uses an unsupported KDF`)
  assertSafeInteger(value.N, 2, `${label}.N`)
  if (!Number.isInteger(Math.log2(value.N))) throw new Error(`${label}.N must be a power of two`)
  assertSafeInteger(value.r, 1, `${label}.r`)
  assertSafeInteger(value.p, 1, `${label}.p`)
  if (value.dkLen !== 32) throw new Error(`${label}.dkLen must be 32`)
  assertSafeInteger(value.maxmem, 1, `${label}.maxmem`)
  const requiredMemory = 128 * value.N * value.r + 128 * value.r * value.p
  if (value.maxmem < requiredMemory) throw new Error(`${label}.maxmem is below the declared work factor`)
  if (value.N < KDF_RESOURCE_LIMITS.minN || value.N > KDF_RESOURCE_LIMITS.maxN) throw new Error(`${label}.N is outside the supported resource policy`)
  if (value.r > KDF_RESOURCE_LIMITS.maxR) throw new Error(`${label}.r is outside the supported resource policy`)
  if (value.p > KDF_RESOURCE_LIMITS.maxP) throw new Error(`${label}.p is outside the supported resource policy`)
  if (value.maxmem > KDF_RESOURCE_LIMITS.maxmem) throw new Error(`${label}.maxmem is outside the supported resource policy`)
  assertBase64UrlBytes(value.salt, `${label}.salt`, 16)
}

function validateWrap(value, label) {
  assertExactFields(value, WRAP_FIELDS, label)
  assertBase64UrlBytes(value.objectId, `${label}.objectId`, 16)
  assertBase64UrlBytes(value.nonce, `${label}.nonce`, 24)
  assertBase64UrlBytes(value.ciphertext, `${label}.ciphertext`, 48)
}

function validateHeader(value) {
  assertExactFields(value, HEADER_FIELDS, 'header')
  assertNoForbiddenMedicalFields(value, 'header')
  if (value.magic !== FORMAT_MAGIC) throw new Error('header magic is unsupported')
  if (value.formatVersion !== FORMAT_VERSION) throw new Error('header format version is unsupported')
  if (value.cryptoSuite !== CRYPTO_SUITE) throw new Error('header crypto suite is unsupported')
  assertBase64UrlBytes(value.vaultId, 'header.vaultId', 16)
  assertBase64UrlBytes(value.manifestObjectId, 'header.manifestObjectId', 16)
  if (!['ready', 'migration-pending'].includes(value.migrationState)) throw new Error('header migration state is invalid')
  validateKdf(value.passwordKdf, 'header.passwordKdf')
  validateKdf(value.recoveryKdf, 'header.recoveryKdf')
  validateWrap(value.passwordWrap, 'header.passwordWrap')
  validateWrap(value.recoveryWrap, 'header.recoveryWrap')
  if (value.passwordKdf.salt === value.recoveryKdf.salt) throw new Error('password and recovery KDF salts must differ')
  if (value.passwordWrap.objectId === value.recoveryWrap.objectId) throw new Error('password and recovery wrap object IDs must differ')
  if (value.passwordWrap.nonce === value.recoveryWrap.nonce) throw new Error('password and recovery wrap nonces must differ')
  return true
}

function getHeaderAccessMode(value) {
  validateHeader(value)
  return value.migrationState === 'ready' ? 'READY' : 'READ_ONLY_MIGRATION'
}

function buildHeaderAuthenticationContext(value) {
  validateHeader(value)
  return Object.freeze({
    magic: value.magic,
    formatVersion: value.formatVersion,
    vaultId: value.vaultId,
    cryptoSuite: value.cryptoSuite,
    passwordKdf: { ...value.passwordKdf },
    passwordWrap: { objectId: value.passwordWrap.objectId, nonce: value.passwordWrap.nonce },
    recoveryKdf: { ...value.recoveryKdf },
    recoveryWrap: { objectId: value.recoveryWrap.objectId, nonce: value.recoveryWrap.nonce },
    manifestObjectId: value.manifestObjectId,
    migrationState: value.migrationState
  })
}

function canonicalizeHeaderAuthenticationContext(value) {
  return canonicalize(buildHeaderAuthenticationContext(value))
}

function createEmptyManifest(vaultId) {
  assertBase64UrlBytes(vaultId, 'manifest.vaultId', 16)
  return {
    schemaVersion: FORMAT_VERSION,
    vaultId,
    revision: 0,
    records: [],
    transactions: [],
    tombstones: []
  }
}

function validateEmptyManifest(value) {
  assertExactFields(value, MANIFEST_FIELDS, 'manifest')
  if (value.schemaVersion !== FORMAT_VERSION) throw new Error('manifest schema version is unsupported')
  assertBase64UrlBytes(value.vaultId, 'manifest.vaultId', 16)
  if (value.revision !== 0) throw new Error('V1 empty manifest revision must be zero')
  ;['records', 'transactions', 'tombstones'].forEach((field) => {
    if (!Array.isArray(value[field]) || value[field].length !== 0) throw new Error(`V1 empty manifest ${field} must be empty`)
  })
  return true
}

function buildAadDescriptor(input) {
  assertExactFields(input, AAD_FIELDS, 'AAD descriptor')
  if (input.domain !== FORMAT_MAGIC) throw new Error('AAD domain is invalid')
  if (input.formatVersion !== FORMAT_VERSION) throw new Error('AAD format version is invalid')
  assertBase64UrlBytes(input.vaultId, 'AAD.vaultId', 16)
  if (!OBJECT_TYPES.includes(input.objectType)) throw new Error('AAD object type is invalid')
  assertBase64UrlBytes(input.objectId, 'AAD.objectId', 16)
  assertSafeInteger(input.revision, 0, 'AAD.revision')
  assertSafeInteger(input.chunkIndex, 0, 'AAD.chunkIndex')
  assertSafeInteger(input.chunkCount, 1, 'AAD.chunkCount')
  if (input.chunkIndex >= input.chunkCount) throw new Error('AAD chunk index is outside chunk count')
  assertBase64UrlBytes(input.headerContextDigest, 'AAD.headerContextDigest', 32)
  return Object.freeze({ ...input })
}

function canonicalize(value) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return JSON.stringify(value)
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) throw new Error('canonical value contains a non-integer number')
    return String(value)
  }
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(',')}]`
  if (isPlainObject(value)) {
    const pairs = Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalize(value[key])}`)
    return `{${pairs.join(',')}}`
  }
  throw new Error('canonical value contains an unsupported type')
}

function canonicalizeAad(value) {
  return canonicalize(buildAadDescriptor(value))
}

function buildVmkWrapAad(header, method, headerContextDigest) {
  validateHeader(header)
  if (!['password', 'recovery'].includes(method)) throw new Error('VMK wrap method is invalid')
  const wrap = method === 'password' ? header.passwordWrap : header.recoveryWrap
  return buildAadDescriptor({
    domain: FORMAT_MAGIC,
    formatVersion: header.formatVersion,
    vaultId: header.vaultId,
    objectType: method === 'password' ? 'vmk-password-wrap' : 'vmk-recovery-wrap',
    objectId: wrap.objectId,
    revision: 0,
    chunkIndex: 0,
    chunkCount: 1,
    headerContextDigest
  })
}

function validateHeaderManifestPair(header, manifest, manifestAad, expectedHeaderContextDigest) {
  validateHeader(header)
  validateEmptyManifest(manifest)
  const aad = buildAadDescriptor(manifestAad)
  if (header.vaultId !== manifest.vaultId || header.vaultId !== aad.vaultId) {
    throw new Error('header, manifest and AAD vault IDs do not match')
  }
  if (aad.objectType !== 'manifest' || aad.objectId !== header.manifestObjectId) {
    throw new Error('manifest AAD identity does not match header')
  }
  if (aad.revision !== manifest.revision || aad.chunkIndex !== 0 || aad.chunkCount !== 1) {
    throw new Error('manifest AAD revision or chunk identity does not match')
  }
  assertBase64UrlBytes(expectedHeaderContextDigest, 'expected header context digest', 32)
  if (aad.headerContextDigest !== expectedHeaderContextDigest) {
    throw new Error('manifest AAD header context digest does not match')
  }
  return true
}

module.exports = {
  AAD_FIELDS,
  CRYPTO_SUITE,
  FORMAT_MAGIC,
  FORMAT_VERSION,
  FORBIDDEN_MEDICAL_FIELDS,
  HEADER_FIELDS,
  KDF_NAME,
  KDF_RESOURCE_LIMITS,
  OBJECT_TYPES,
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
}
