'use strict'

// Decision completeness policy only. It never changes or freezes cryptographic parameters.

const REQUIRED_CHECKS = Object.freeze(['module', 'random', 'kdf', 'roundtrip', 'tamper'])
const REQUIRED_DEVICE_FIELDS = Object.freeze(['deviceLabel', 'deviceModel', 'osVersion', 'wechatVersion'])

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0
}

function assessKdfEvidence(samples) {
  if (!Array.isArray(samples)) throw new TypeError('samples must be an array')
  const physical = samples.filter((sample) => sample && sample.environment === 'physical-device')
  const uniqueDeviceLabels = new Set(
    physical.filter((sample) => isNonEmptyString(sample.deviceLabel)).map((sample) => sample.deviceLabel)
  )
  const complete = physical.filter((sample) => (
    REQUIRED_DEVICE_FIELDS.every((field) => isNonEmptyString(sample[field])) &&
    Number.isFinite(sample.durationMs) && sample.durationMs > 0 &&
    REQUIRED_CHECKS.every((check) => sample.checks && sample.checks[check] === true) &&
    sample.crashed === false &&
    sample.hung === false &&
    sample.blackScreen === false &&
    sample.severeLag === false &&
    sample.noticeableOverheat === false
  ))
  const completeLabels = new Set(complete.map((sample) => sample.deviceLabel))

  if (uniqueDeviceLabels.size < 2 || completeLabels.size < 2) {
    return Object.freeze({
      status: 'PENDING_SECOND_DEVICE',
      physicalDeviceCount: uniqueDeviceLabels.size,
      completeDeviceCount: completeLabels.size,
      mayFreezeParameters: false,
      reason: '需要两台不同实体设备的完整结果；模拟器不计入。'
    })
  }

  return Object.freeze({
    status: 'READY_FOR_PARAMETER_REVIEW',
    physicalDeviceCount: uniqueDeviceLabels.size,
    completeDeviceCount: completeLabels.size,
    mayFreezeParameters: false,
    reason: '证据已齐全，可由安全与体验评审决定；不得由程序自动降低或冻结参数。'
  })
}

module.exports = { REQUIRED_CHECKS, REQUIRED_DEVICE_FIELDS, assessKdfEvidence }
