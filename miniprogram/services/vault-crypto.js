'use strict'

// V0 capability adapter. It only handles bytes and has no file or network access.
// Business pages must not import cipher/KDF libraries directly.

const { xchacha20poly1305 } = require('../vendor/noble/ciphers/chacha.js')
const { scrypt, scryptAsync } = require('../vendor/noble/hashes/scrypt.js')

const KEY_BYTES = 32
const NONCE_BYTES = 24
const SALT_BYTES = 16
const RECOVERY_BYTES = 16
const TAG_BYTES = 16
const DEFAULT_BENCHMARK_KDF = Object.freeze({
  name: 'scrypt',
  N: 2 ** 15,
  r: 8,
  p: 1,
  dkLen: KEY_BYTES,
  maxmem: 40 * 1024 * 1024
})

function assertBytes(value, expectedLength, label) {
  if (!(value instanceof Uint8Array)) {
    throw new TypeError(`${label} must be Uint8Array`)
  }
  if (expectedLength && value.length !== expectedLength) {
    throw new RangeError(`${label} must be ${expectedLength} bytes`)
  }
  return value
}

function asBytes(value, label) {
  if (value instanceof Uint8Array) return value
  if (typeof value === 'string') return encodeUtf8(value.normalize('NFKC'))
  throw new TypeError(`${label} must be a string or Uint8Array`)
}

function encodeUtf8(value) {
  const bytes = []
  for (const character of value) {
    const codePoint = character.codePointAt(0)
    if (codePoint <= 0x7f) {
      bytes.push(codePoint)
    } else if (codePoint <= 0x7ff) {
      bytes.push(0xc0 | (codePoint >> 6), 0x80 | (codePoint & 0x3f))
    } else if (codePoint <= 0xffff) {
      bytes.push(
        0xe0 | (codePoint >> 12),
        0x80 | ((codePoint >> 6) & 0x3f),
        0x80 | (codePoint & 0x3f)
      )
    } else {
      bytes.push(
        0xf0 | (codePoint >> 18),
        0x80 | ((codePoint >> 12) & 0x3f),
        0x80 | ((codePoint >> 6) & 0x3f),
        0x80 | (codePoint & 0x3f)
      )
    }
  }
  return Uint8Array.from(bytes)
}

function assertPasswordLength(password) {
  if (typeof password === 'string' && Array.from(password.normalize('NFKC')).length < 10) {
    throw new Error('unlock password is too short')
  }
  if (password instanceof Uint8Array && password.length < 10) {
    throw new Error('unlock password is too short')
  }
}

function cloneBytes(value) {
  return new Uint8Array(value)
}

function clearBytes(value) {
  if (value instanceof Uint8Array) value.fill(0)
}

function createWxRandomSource(wxApi) {
  if (!wxApi || typeof wxApi.getRandomValues !== 'function') {
    throw new Error('secure random source unavailable')
  }
  return (length) => new Promise((resolve, reject) => {
    wxApi.getRandomValues({
      length,
      success: (result) => {
        try {
          const bytes = new Uint8Array(result.randomValues)
          if (bytes.length !== length) throw new Error('secure random source returned unexpected length')
          resolve(bytes)
        } catch (error) {
          reject(error)
        }
      },
      fail: () => reject(new Error('secure random source unavailable'))
    })
  })
}

async function generateVaultSecrets(randomBytes) {
  if (typeof randomBytes !== 'function') throw new TypeError('randomBytes must be a function')
  let vmkSource = null
  let saltSource = null
  let recoverySource = null
  try {
    vmkSource = assertBytes(await randomBytes(KEY_BYTES), KEY_BYTES, 'VMK')
    saltSource = assertBytes(await randomBytes(SALT_BYTES), SALT_BYTES, 'salt')
    recoverySource = assertBytes(await randomBytes(RECOVERY_BYTES), RECOVERY_BYTES, 'recovery code')
    return {
      vmk: cloneBytes(vmkSource),
      salt: cloneBytes(saltSource),
      recoveryCode: cloneBytes(recoverySource)
    }
  } finally {
    clearBytes(vmkSource)
    clearBytes(saltSource)
    clearBytes(recoverySource)
  }
}

function normalizeKdfParams(params = DEFAULT_BENCHMARK_KDF) {
  const normalized = {
    N: Number(params.N),
    r: Number(params.r),
    p: Number(params.p),
    dkLen: KEY_BYTES,
    maxmem: Number(params.maxmem)
  }
  if (!Number.isSafeInteger(normalized.N) || normalized.N < 2 || !Number.isInteger(Math.log2(normalized.N))) {
    throw new Error('invalid scrypt N')
  }
  if (!Number.isInteger(normalized.r) || normalized.r < 1) throw new Error('invalid scrypt r')
  if (!Number.isInteger(normalized.p) || normalized.p < 1) throw new Error('invalid scrypt p')
  const requiredMemory = 128 * normalized.N * normalized.r + 128 * normalized.r * normalized.p
  if (!Number.isFinite(normalized.maxmem) || normalized.maxmem < requiredMemory) {
    throw new Error('scrypt maxmem is below required memory')
  }
  return normalized
}

function deriveUnlockKey(password, salt, params = DEFAULT_BENCHMARK_KDF) {
  assertPasswordLength(password)
  const passwordBytes = asBytes(password, 'password')
  const saltBytes = assertBytes(salt, SALT_BYTES, 'salt')
  try {
    return scrypt(passwordBytes, saltBytes, normalizeKdfParams(params))
  } finally {
    clearBytes(passwordBytes)
  }
}

async function deriveUnlockKeyAsync(password, salt, params = DEFAULT_BENCHMARK_KDF, onProgress) {
  assertPasswordLength(password)
  const passwordBytes = asBytes(password, 'password')
  const saltBytes = assertBytes(salt, SALT_BYTES, 'salt')
  const options = normalizeKdfParams(params)
  if (typeof onProgress === 'function') options.onProgress = onProgress
  try {
    return await scryptAsync(passwordBytes, saltBytes, options)
  } finally {
    clearBytes(passwordBytes)
  }
}

function encryptAuthenticated(key, nonce, plaintext, associatedData = new Uint8Array()) {
  const keyBytes = assertBytes(key, KEY_BYTES, 'key')
  const nonceBytes = assertBytes(nonce, NONCE_BYTES, 'nonce')
  const plainBytes = assertBytes(plaintext, null, 'plaintext')
  const aadBytes = assertBytes(associatedData, null, 'associated data')
  return xchacha20poly1305(keyBytes, nonceBytes, aadBytes).encrypt(plainBytes)
}

function decryptAuthenticated(key, nonce, ciphertext, associatedData = new Uint8Array()) {
  const keyBytes = assertBytes(key, KEY_BYTES, 'key')
  const nonceBytes = assertBytes(nonce, NONCE_BYTES, 'nonce')
  const cipherBytes = assertBytes(ciphertext, null, 'ciphertext')
  const aadBytes = assertBytes(associatedData, null, 'associated data')
  if (cipherBytes.length < TAG_BYTES) throw new Error('ciphertext is too short')
  return xchacha20poly1305(keyBytes, nonceBytes, aadBytes).decrypt(cipherBytes)
}

module.exports = {
  DEFAULT_BENCHMARK_KDF,
  KEY_BYTES,
  NONCE_BYTES,
  RECOVERY_BYTES,
  SALT_BYTES,
  TAG_BYTES,
  clearBytes,
  createWxRandomSource,
  decryptAuthenticated,
  deriveUnlockKey,
  deriveUnlockKeyAsync,
  encryptAuthenticated,
  encodeUtf8,
  generateVaultSecrets,
  normalizeKdfParams
}
