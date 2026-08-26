'use strict'

// V1 interaction contract only. It does not create keys, touch files, persist state or use a network.

const STATES = Object.freeze({
  NOTICE: 'NOTICE',
  PASSWORD_RULES: 'PASSWORD_RULES',
  RECOVERY_NOTICE: 'RECOVERY_NOTICE',
  RECOVERY_VERIFY: 'RECOVERY_VERIFY',
  CREATING: 'CREATING',
  LOCKED: 'LOCKED',
  UNLOCK_ERROR: 'UNLOCK_ERROR',
  UNLOCKED_EMPTY: 'UNLOCKED_EMPTY',
  RECOVERY_RESET: 'RECOVERY_RESET',
  READ_ONLY_ERROR: 'READ_ONLY_ERROR'
})

const EVENTS = Object.freeze({
  CONTINUE: 'CONTINUE',
  ACCEPT_LONG_PASSWORD: 'ACCEPT_LONG_PASSWORD',
  CONFIRM_RECOVERY_SAVED: 'CONFIRM_RECOVERY_SAVED',
  VERIFY_RECOVERY: 'VERIFY_RECOVERY',
  FINISH_CREATE: 'FINISH_CREATE',
  FAIL_UNLOCK: 'FAIL_UNLOCK',
  RETRY_UNLOCK: 'RETRY_UNLOCK',
  UNLOCK: 'UNLOCK',
  LOCK: 'LOCK',
  START_RECOVERY: 'START_RECOVERY',
  RESET_WITH_RECOVERY: 'RESET_WITH_RECOVERY',
  HEADER_AUTH_FAILURE: 'HEADER_AUTH_FAILURE',
  LEAVE_ERROR: 'LEAVE_ERROR'
})

const TRANSITIONS = Object.freeze({
  [STATES.NOTICE]: Object.freeze({ [EVENTS.CONTINUE]: STATES.PASSWORD_RULES }),
  [STATES.PASSWORD_RULES]: Object.freeze({ [EVENTS.ACCEPT_LONG_PASSWORD]: STATES.RECOVERY_NOTICE }),
  [STATES.RECOVERY_NOTICE]: Object.freeze({ [EVENTS.CONFIRM_RECOVERY_SAVED]: STATES.RECOVERY_VERIFY }),
  [STATES.RECOVERY_VERIFY]: Object.freeze({ [EVENTS.VERIFY_RECOVERY]: STATES.CREATING }),
  [STATES.CREATING]: Object.freeze({ [EVENTS.FINISH_CREATE]: STATES.LOCKED }),
  [STATES.LOCKED]: Object.freeze({
    [EVENTS.FAIL_UNLOCK]: STATES.UNLOCK_ERROR,
    [EVENTS.UNLOCK]: STATES.UNLOCKED_EMPTY,
    [EVENTS.START_RECOVERY]: STATES.RECOVERY_RESET,
    [EVENTS.HEADER_AUTH_FAILURE]: STATES.READ_ONLY_ERROR
  }),
  [STATES.UNLOCK_ERROR]: Object.freeze({
    [EVENTS.RETRY_UNLOCK]: STATES.LOCKED,
    [EVENTS.START_RECOVERY]: STATES.RECOVERY_RESET
  }),
  [STATES.UNLOCKED_EMPTY]: Object.freeze({
    [EVENTS.LOCK]: STATES.LOCKED,
    [EVENTS.HEADER_AUTH_FAILURE]: STATES.READ_ONLY_ERROR
  }),
  [STATES.RECOVERY_RESET]: Object.freeze({ [EVENTS.RESET_WITH_RECOVERY]: STATES.LOCKED }),
  [STATES.READ_ONLY_ERROR]: Object.freeze({ [EVENTS.LEAVE_ERROR]: STATES.LOCKED })
})

const FAULTS = Object.freeze({
  RANDOM_UNAVAILABLE: 'RANDOM_UNAVAILABLE',
  CREATE_INTERRUPTED: 'CREATE_INTERRUPTED',
  HEADER_AUTH_FAILED: 'HEADER_AUTH_FAILED',
  PASSWORD_CHANGE_INTERRUPTED: 'PASSWORD_CHANGE_INTERRUPTED'
})

const FAULT_RESULTS = Object.freeze({
  [FAULTS.RANDOM_UNAVAILABLE]: Object.freeze({
    stableState: 'UNINITIALIZED',
    title: '未创建保险箱',
    message: '安全随机数不可用，创建已停止；不会降级为明文。'
  }),
  [FAULTS.CREATE_INTERRUPTED]: Object.freeze({
    stableState: 'UNINITIALIZED',
    title: '保留未启用状态',
    message: '创建在完成前中断，不留下可用的半成品保险箱。'
  }),
  [FAULTS.HEADER_AUTH_FAILED]: Object.freeze({
    stableState: 'READ_ONLY_ERROR',
    title: '进入只读故障状态',
    message: '认证失败时不猜测、不补造，也不覆盖现有文件。'
  }),
  [FAULTS.PASSWORD_CHANGE_INTERRUPTED]: Object.freeze({
    stableState: 'LOCKED',
    title: '保留原锁定状态',
    message: '新设置未完整生效时，继续保留上一个完整状态。'
  })
})

function nextState(currentState, eventName) {
  const available = TRANSITIONS[currentState]
  if (!available || !available[eventName]) throw new Error('invalid prototype state transition')
  return available[eventName]
}

function validatePasswordScenario(scenario) {
  if (scenario === 'six-digit') {
    return Object.freeze({ accepted: false, message: '不能使用仅六位数字密码。' })
  }
  if (scenario === 'short') {
    return Object.freeze({ accepted: false, message: '解锁密码至少需要 10 个字符。' })
  }
  if (scenario === 'long-phrase') {
    return Object.freeze({ accepted: true, message: '符合当前原型的长度规则。' })
  }
  throw new Error('unknown password scenario')
}

function resolveFault(faultName) {
  const result = FAULT_RESULTS[faultName]
  if (!result) throw new Error('unknown prototype fault')
  return result
}

module.exports = {
  EVENTS,
  FAULTS,
  STATES,
  nextState,
  resolveFault,
  validatePasswordScenario
}
