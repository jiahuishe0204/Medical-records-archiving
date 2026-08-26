'use strict'

// Controlled performance diagnostic only. All inputs and expected bytes are public and fixed.
// WeChat Workers may only require files inside the configured workers directory.

const PROBE_SESSION_LABEL = 'fixed-worker-probe-v1'
const SESSION_LABEL = 'fixed-vault-calibration-v1'
const PASSWORD_BYTES = Uint8Array.from([
  102, 105, 120, 101, 100, 45, 119, 111, 114, 107, 101, 114, 45, 99,
  97, 108, 105, 98, 114, 97, 116, 105, 111, 110, 45, 118, 49
])
const SALT_BYTES = Uint8Array.from([
  102, 105, 120, 101, 100, 45, 115, 97, 108, 116, 45, 118, 49, 45, 50, 54
])
const EXPECTED_BYTES = Uint8Array.from([
  188, 114, 68, 157, 155, 171, 165, 54, 81, 182, 148, 215, 24, 207, 94, 55,
  127, 239, 193, 71, 226, 173, 28, 169, 20, 227, 48, 30, 191, 165, 27, 180
])
const CALIBRATION_KDF = Object.freeze({
  N: 2 ** 12,
  r: 8,
  p: 1,
  dkLen: 32,
  maxmem: 6 * 1024 * 1024
})

let hasRun = false

function sameBytes(left, right) {
  if (left.length !== right.length) return false
  let difference = 0
  for (let index = 0; index < left.length; index += 1) difference |= left[index] ^ right[index]
  return difference === 0
}

function clearBytes(value) {
  if (value instanceof Uint8Array) value.fill(0)
}

worker.onMessage((message) => {
  if (message && message.type === 'INIT' && message.sessionLabel === PROBE_SESSION_LABEL) {
    worker.postMessage({ type: 'READY', sessionLabel: PROBE_SESSION_LABEL })
    return
  }

  if (message && message.type === 'PING' && message.sessionLabel === PROBE_SESSION_LABEL) {
    worker.postMessage({ type: 'PONG', sessionLabel: PROBE_SESSION_LABEL })
    return
  }

  if (
    hasRun ||
    !message ||
    message.type !== 'RUN_FIXED_CALIBRATION' ||
    message.sessionLabel !== SESSION_LABEL
  ) {
    worker.postMessage({ type: 'CALIBRATION_ERROR', code: 'INVALID_CALIBRATION_MESSAGE' })
    return
  }

  hasRun = true
  let password = null
  let salt = null
  let derived = null
  try {
    const { scrypt } = require('../vendor/noble/hashes/scrypt.js')
    password = new Uint8Array(PASSWORD_BYTES)
    salt = new Uint8Array(SALT_BYTES)
    const startedAt = Date.now()
    derived = scrypt(password, salt, CALIBRATION_KDF)
    const durationMs = Date.now() - startedAt
    worker.postMessage({
      type: 'CALIBRATION_RESULT',
      sessionLabel: SESSION_LABEL,
      matched: sameBytes(derived, EXPECTED_BYTES),
      durationMs
    })
  } catch (error) {
    worker.postMessage({ type: 'CALIBRATION_ERROR', code: 'FIXED_CALIBRATION_FAILED' })
  } finally {
    clearBytes(password)
    clearBytes(salt)
    clearBytes(derived)
  }
})
