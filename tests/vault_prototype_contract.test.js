'use strict'

// V1 prototype tests use fixed fictional states only. No password, key, file or medical data is created.

const assert = require('assert')
const fs = require('fs')
const path = require('path')

const root = path.join(__dirname, '..')
const {
  EVENTS,
  FAULTS,
  STATES,
  nextState,
  resolveFault,
  validatePasswordScenario
} = require('../miniprogram/services/vault-prototype-contract')

function clone(value) {
  return JSON.parse(JSON.stringify(value))
}

function loadPage(wx) {
  let definition = null
  global.Page = (pageDefinition) => { definition = pageDefinition }
  global.wx = wx
  const filePath = path.join(root, 'miniprogram', 'pages', 'vault-prototype', 'index.js')
  delete require.cache[require.resolve(filePath)]
  require(filePath)
  return definition
}

function createInstance(definition) {
  const instance = { ...definition, data: clone(definition.data || {}) }
  instance.setData = (patch) => {
    Object.entries(patch).forEach(([key, value]) => {
      const parts = key.split('.')
      let target = instance.data
      while (parts.length > 1) {
        const part = parts.shift()
        target[part] = target[part] || {}
        target = target[part]
      }
      target[parts[0]] = value
    })
  }
  return instance
}

function makeWx() {
  const calls = { navigateBack: 0 }
  return {
    calls,
    wx: { navigateBack: () => { calls.navigateBack += 1 } }
  }
}

function expectThrow(action, message) {
  let didThrow = false
  try {
    action()
  } catch (error) {
    didThrow = true
  }
  assert.strictEqual(didThrow, true, message)
}

// V1-AC01: the state machine follows the frozen minimal journey.
assert.strictEqual(nextState(STATES.NOTICE, EVENTS.CONTINUE), STATES.PASSWORD_RULES)
assert.strictEqual(nextState(STATES.PASSWORD_RULES, EVENTS.ACCEPT_LONG_PASSWORD), STATES.RECOVERY_NOTICE)
assert.strictEqual(nextState(STATES.RECOVERY_NOTICE, EVENTS.CONFIRM_RECOVERY_SAVED), STATES.RECOVERY_VERIFY)
assert.strictEqual(nextState(STATES.RECOVERY_VERIFY, EVENTS.VERIFY_RECOVERY), STATES.CREATING)
assert.strictEqual(nextState(STATES.CREATING, EVENTS.FINISH_CREATE), STATES.LOCKED)
assert.strictEqual(nextState(STATES.LOCKED, EVENTS.UNLOCK), STATES.UNLOCKED_EMPTY)
assert.strictEqual(nextState(STATES.UNLOCKED_EMPTY, EVENTS.LOCK), STATES.LOCKED)
expectThrow(() => nextState(STATES.NOTICE, EVENTS.UNLOCK), 'V1-AC01: invalid shortcuts must be rejected.')

// V1-AC02: the prototype demonstrates rules without accepting a real password.
assert.deepStrictEqual(validatePasswordScenario('six-digit'), { accepted: false, message: '不能使用仅六位数字密码。' })
assert.deepStrictEqual(validatePasswordScenario('short'), { accepted: false, message: '解锁密码至少需要 10 个字符。' })
assert.deepStrictEqual(validatePasswordScenario('long-phrase'), { accepted: true, message: '符合当前原型的长度规则。' })
expectThrow(() => validatePasswordScenario('actual-password'), 'V1-AC02: arbitrary password input is outside the prototype contract.')

// V1-AC03/07: injected faults return only stable fail-closed states.
assert.strictEqual(resolveFault(FAULTS.RANDOM_UNAVAILABLE).stableState, 'UNINITIALIZED')
assert.strictEqual(resolveFault(FAULTS.CREATE_INTERRUPTED).stableState, 'UNINITIALIZED')
assert.strictEqual(resolveFault(FAULTS.HEADER_AUTH_FAILED).stableState, 'READ_ONLY_ERROR')
assert.strictEqual(resolveFault(FAULTS.PASSWORD_CHANGE_INTERRUPTED).stableState, 'LOCKED')
expectThrow(() => resolveFault('IGNORE_AUTH_FAILURE'), 'V1-AC03: unknown fault must not silently continue.')

// Page behavior: no real input, explicit recovery boundary and reversible demo states.
{
  const { wx, calls } = makeWx()
  const page = createInstance(loadPage(wx))
  page.onLoad()
  assert.strictEqual(page.data.stage, STATES.NOTICE)
  page.continueFromNotice()
  assert.strictEqual(page.data.stage, STATES.PASSWORD_RULES)
  page.tryPasswordScenario({ currentTarget: { dataset: { scenario: 'six-digit' } } })
  assert.strictEqual(page.data.passwordAccepted, false)
  page.continueAfterPassword()
  assert.strictEqual(page.data.stage, STATES.PASSWORD_RULES, 'V1-AC02: rejected scenario cannot continue.')
  page.tryPasswordScenario({ currentTarget: { dataset: { scenario: 'long-phrase' } } })
  page.continueAfterPassword()
  assert.strictEqual(page.data.stage, STATES.RECOVERY_NOTICE)
  page.confirmRecoverySaved()
  page.chooseRecoveryGroup({ currentTarget: { dataset: { group: '2' } } })
  assert.strictEqual(page.data.recoveryVerified, false)
  page.chooseRecoveryGroup({ currentTarget: { dataset: { group: '3' } } })
  assert.strictEqual(page.data.recoveryVerified, true)

  const originalSetTimeout = global.setTimeout
  global.setTimeout = (callback) => { callback(); return 1 }
  try {
    page.createPrototypeVault()
  } finally {
    global.setTimeout = originalSetTimeout
  }
  assert.strictEqual(page.data.stage, STATES.LOCKED)
  page.simulateUnlockFailure()
  assert.strictEqual(page.data.stage, STATES.UNLOCK_ERROR)
  page.retryUnlock()
  page.simulateUnlockSuccess()
  assert.strictEqual(page.data.stage, STATES.UNLOCKED_EMPTY)
  page.previewFault({ currentTarget: { dataset: { fault: FAULTS.CREATE_INTERRUPTED } } })
  assert.strictEqual(page.data.faultResult.stableState, 'UNINITIALIZED')
  page.previewReadOnlyError()
  assert.strictEqual(page.data.stage, STATES.READ_ONLY_ERROR)
  page.leaveReadOnlyError()
  assert.strictEqual(page.data.stage, STATES.LOCKED, 'V1-AC06: leaving a read-only error must not imply that an existing vault disappeared.')
  page.simulateUnlockSuccess()
  page.onHide()
  assert.strictEqual(page.data.stage, STATES.LOCKED, 'V1-AC09: backgrounding an unlocked prototype immediately returns to the locked state.')
  assert.ok(page.data.statusMessage.includes('立即锁定'), 'V1-AC09: background lock is visible on return.')
  page.leavePrototype()
  assert.strictEqual(calls.navigateBack, 1)
}

// A missing contract module is visible and fail-closed instead of producing a blank page.
{
  const { wx } = makeWx()
  const page = createInstance(loadPage(wx))
  page.loadContractApi = () => { throw new Error('fictional missing module') }
  page.onLoad()
  assert.strictEqual(page.data.stage, STATES.READ_ONLY_ERROR, 'V1-AC06: module failure becomes a visible read-only state.')
  assert.ok(page.data.statusMessage.includes('停止'), 'V1-AC06: module failure explains that the prototype stopped.')
  assert.strictEqual(page.data.contractUnavailable, true, 'V1-AC06: module failure exposes the safe-exit action instead of a broken retry.')
  page.leavePrototype()
}

const appConfig = JSON.parse(fs.readFileSync(path.join(root, 'miniprogram', 'app.json'), 'utf8'))
assert.ok(appConfig.pages.includes('pages/vault-prototype/index'), 'V1-AC01: prototype route must be registered.')

const sourcePaths = [
  'miniprogram/services/vault-prototype-contract.js',
  'miniprogram/pages/vault-prototype/index.js',
  'miniprogram/pages/vault-prototype/index.wxml',
  'miniprogram/pages/vault-prototype/index.wxss'
].map((relativePath) => path.join(root, relativePath))
const source = sourcePaths.map((filePath) => fs.readFileSync(filePath, 'utf8')).join('\n')

// V1-AC11: the prototype cannot read, persist, upload or log sensitive material.
;[
  'getFileSystemManager', 'USER_DATA_PATH', 'setStorage', 'setStorageSync', 'getStorage',
  'request', 'uploadFile', 'cloud', 'chooseMedia', 'chooseMessageFile', 'console.'
].forEach((forbidden) => {
  assert.strictEqual(source.includes(forbidden), false, `V1-AC11: prototype must not contain ${forbidden}.`)
})

assert.strictEqual(/<input\b/.test(source), false, 'V1-AC11: prototype must not accept a real password or recovery code.')
assert.ok(source.includes('不是备份'), 'V1-AC01: recovery boundary must be visible.')
assert.ok(source.includes('不接收真实密码'), 'V1-AC11: prototype data boundary must be visible.')
assert.ok(source.indexOf("require('../../services/vault-prototype-contract.js')") > source.indexOf('loadContractApi()'), 'V1-AC06: local module loads after Page registration through a method.')
;['设置流程 1/4', '设置流程 2/4', '设置流程 3/4', '设置流程 4/4'].forEach((stepLabel) => {
  assert.ok(source.includes(stepLabel), `V1-AC01: ${stepLabel} gives concise progress without adding an action.`)
})
assert.ok(source.includes('验收工具：查看故障状态'), 'V1-AC12: fault injection is clearly separated from the normal user journey.')
assert.ok(source.includes('离线密码管理工具'), 'V1-AC01: recovery storage guidance does not force paper as the only option.')

// V1-AC12: no medical generation or real intake path.
;['诊断为', '治疗建议', '用药建议', '风险等级', '病历摘要', '收纳一份资料'].forEach((forbiddenOutput) => {
  assert.strictEqual(source.includes(forbiddenOutput), false, `V1-AC12: prototype must not expose ${forbiddenOutput}.`)
})

const allowedColors = new Set(['#FAF6EE', '#365A32', '#53714E', '#BFC7B6', '#E6E6DB', '#F0EEE5'])
const style = fs.readFileSync(path.join(root, 'miniprogram', 'pages', 'vault-prototype', 'index.wxss'), 'utf8')
;(style.match(/#[0-9A-Fa-f]{6}/g) || []).forEach((color) => {
  assert.ok(allowedColors.has(color.toUpperCase()), `V1-AC12: off-palette color ${color}.`)
})
;[...style.matchAll(/(\d+)ms/g)].map((match) => Number(match[1])).forEach((duration) => {
  assert.ok(duration <= 200, `V1-AC12: animation duration ${duration}ms exceeds the concise-motion limit.`)
})

console.log('V1 non-persistent vault prototype: contract, failure states, privacy boundary and UI source checks passed.')
