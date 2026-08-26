'use strict'

// Keep the page registerable even if a local contract module is unexpectedly absent.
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
const FAULTS = Object.freeze({
  RANDOM_UNAVAILABLE: 'RANDOM_UNAVAILABLE',
  CREATE_INTERRUPTED: 'CREATE_INTERRUPTED',
  HEADER_AUTH_FAILED: 'HEADER_AUTH_FAILED',
  PASSWORD_CHANGE_INTERRUPTED: 'PASSWORD_CHANGE_INTERRUPTED'
})

const INITIAL_DATA = Object.freeze({
  stage: STATES.NOTICE,
  passwordFeedback: '请选择一个固定演示情形，本页不会接收或保存你的真实密码。',
  passwordAccepted: false,
  recoveryFeedback: '请选择固定演示码中的第 3 组，验证你确实看过恢复边界。',
  recoveryVerified: false,
  statusMessage: '',
  faultResult: null,
  showFaults: false,
  contractUnavailable: false
})

Page({
  data: {
    ...INITIAL_DATA,
    states: STATES,
    faults: FAULTS,
    demoRecoveryGroups: ['演示-01', '无效-02', '仅原型-03', '不可恢复-04']
  },

  loadContractApi() {
    return require('../../services/vault-prototype-contract.js')
  },

  ensureContractApi() {
    if (this._contractApi) return this._contractApi
    try {
      this._contractApi = this.loadContractApi()
      return this._contractApi
    } catch (error) {
      this.setData({
        stage: STATES.READ_ONLY_ERROR,
        statusMessage: '流程模块暂时无法加载，原型已停止。',
        faultResult: null,
        contractUnavailable: true
      })
      return null
    }
  },

  onLoad() {
    this.ensureContractApi()
  },

  move(eventName) {
    const contractApi = this.ensureContractApi()
    if (!contractApi) return this.data.stage
    const stage = contractApi.nextState(this.data.stage, eventName)
    this.setData({ stage, statusMessage: '', faultResult: null })
    return stage
  },

  continueFromNotice() {
    this.move(EVENTS.CONTINUE)
  },

  leavePrototype() {
    wx.navigateBack()
  },

  tryPasswordScenario(event) {
    const contractApi = this.ensureContractApi()
    if (!contractApi) return
    const result = contractApi.validatePasswordScenario(event.currentTarget.dataset.scenario)
    this.setData({ passwordFeedback: result.message, passwordAccepted: result.accepted })
  },

  continueAfterPassword() {
    if (!this.data.passwordAccepted) return
    this.move(EVENTS.ACCEPT_LONG_PASSWORD)
  },

  confirmRecoverySaved() {
    this.move(EVENTS.CONFIRM_RECOVERY_SAVED)
  },

  chooseRecoveryGroup(event) {
    const isCorrect = event.currentTarget.dataset.group === '3'
    this.setData({
      recoveryVerified: isCorrect,
      recoveryFeedback: isCorrect ? '复核通过。正式版本仍只会显示一次真实恢复码。' : '这不是指定分组，请重新查看演示码。'
    })
  },

  createPrototypeVault() {
    if (!this.data.recoveryVerified) return
    this.move(EVENTS.VERIFY_RECOVERY)
    this._createTimer = setTimeout(() => {
      this._createTimer = null
      if (this.data.stage !== STATES.CREATING) return
      this.move(EVENTS.FINISH_CREATE)
    }, 160)
  },

  simulateUnlockFailure() {
    this.move(EVENTS.FAIL_UNLOCK)
  },

  retryUnlock() {
    this.move(EVENTS.RETRY_UNLOCK)
  },

  simulateUnlockSuccess() {
    this.move(EVENTS.UNLOCK)
  },

  lockPrototype() {
    this.move(EVENTS.LOCK)
  },

  startRecovery() {
    this.move(EVENTS.START_RECOVERY)
  },

  simulateRecoveryFailure() {
    this.setData({ statusMessage: '无法重设，请检查本机恢复码后重试。' })
  },

  simulateRecoverySuccess() {
    this.move(EVENTS.RESET_WITH_RECOVERY)
    this.setData({ statusMessage: '模拟重设完成；正式版本会要求使用新密码重新解锁。' })
  },

  toggleFaults() {
    this.setData({ showFaults: !this.data.showFaults, faultResult: null })
  },

  previewFault(event) {
    const contractApi = this.ensureContractApi()
    if (!contractApi) return
    const faultResult = contractApi.resolveFault(event.currentTarget.dataset.fault)
    this.setData({ faultResult })
  },

  previewReadOnlyError() {
    this.move(EVENTS.HEADER_AUTH_FAILURE)
  },

  leaveReadOnlyError() {
    this.move(EVENTS.LEAVE_ERROR)
  },

  restartPrototype() {
    if (this._createTimer) {
      clearTimeout(this._createTimer)
      this._createTimer = null
    }
    this.setData({ ...INITIAL_DATA })
  },

  onHide() {
    if (this.data.stage === STATES.UNLOCKED_EMPTY) {
      this.move(EVENTS.LOCK)
      this.setData({ statusMessage: '模拟：退到后台后已立即锁定。' })
      return
    }
    if (this.data.stage === STATES.CREATING) {
      if (this._createTimer) clearTimeout(this._createTimer)
      this._createTimer = null
      this.setData({
        ...INITIAL_DATA,
        statusMessage: '模拟：创建未完成，已返回未启用状态。'
      })
    }
  },

  onUnload() {
    if (this._createTimer) clearTimeout(this._createTimer)
    this._createTimer = null
    this._contractApi = null
  }
})
