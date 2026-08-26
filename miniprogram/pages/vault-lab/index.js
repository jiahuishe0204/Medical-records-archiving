'use strict'

const FICTIONAL_PLAINTEXT = Uint8Array.from([
  86, 48, 32, 102, 105, 99, 116, 105, 111, 110, 97, 108, 32, 118, 97, 117, 108, 116, 32, 99, 104, 101, 99, 107
])
const FICTIONAL_AAD = Uint8Array.from([118, 97, 117, 108, 116, 45, 118, 48])

function sameBytes(left, right) {
  if (left.length !== right.length) return false
  let difference = 0
  for (let index = 0; index < left.length; index += 1) difference |= left[index] ^ right[index]
  return difference === 0
}

Page({
  data: {
    status: 'idle',
    statusText: '尚未运行',
    durationText: '运行后显示本机耗时',
    fullKdfPaused: true,
    workerStatus: 'idle',
    workerStatusText: '尚未检查后台工作线程',
    calibrationStatus: 'idle',
    calibrationStatusText: '请先完成后台工作线程检查',
    calibrationDurationText: '固定低负载诊断，不代表正式解锁耗时',
    calibrationHeartbeatText: '页面响应尚未检查',
    calibrationAttempted: false,
    checks: [
      { id: 'module', label: '本地密码模块', result: '待检查', state: 'pending' },
      { id: 'random', label: '安全随机数', result: '待检查', state: 'pending' },
      { id: 'kdf', label: '解锁密钥派生', result: '待检查', state: 'pending' },
      { id: 'roundtrip', label: '加密后正确解密', result: '待检查', state: 'pending' },
      { id: 'tamper', label: '内容被改动后拒绝解密', result: '待检查', state: 'pending' }
    ]
  },

  loadCryptoApi() {
    return require('../../services/vault-crypto.js')
  },

  updateCheck(id, result, state) {
    const checks = this.data.checks.map((item) => (
      item.id === id ? { ...item, result, state } : item
    ))
    this.setData({ checks })
  },

  resetChecks() {
    this.setData({
      status: 'running',
      statusText: '正在检查，请保持页面打开',
      durationText: '正在测量本机耗时',
      checks: this.data.checks.map((item) => ({ ...item, result: '等待中', state: 'pending' }))
    })
  },

  async runChecks() {
    if (this.data.fullKdfPaused) {
      this.setData({
        status: 'paused',
        statusText: '完整 KDF 检查已暂停',
        durationText: 'iPad 已出现长时间等待和明显发热；请先完成后台工作线程诊断'
      })
      return
    }
    if (this.data.status === 'running') return
    this.resetChecks()
    const runToken = Symbol('vault-lab-run')
    this._runToken = runToken
    let secrets = null
    let nonce = null
    let unlockKey = null
    let decrypted = null
    let encrypted = null
    let tampered = null
    let activeCheckId = 'module'
    let cryptoApi = null

    try {
      cryptoApi = this.loadCryptoApi()
      this.updateCheck('module', '通过', 'passed')
      activeCheckId = 'random'
      const randomBytes = cryptoApi.createWxRandomSource(wx)
      secrets = await cryptoApi.generateVaultSecrets(randomBytes)
      nonce = await randomBytes(cryptoApi.NONCE_BYTES)
      this.updateCheck('random', '通过', 'passed')

      activeCheckId = 'kdf'
      const startedAt = Date.now()
      unlockKey = await cryptoApi.deriveUnlockKeyAsync(
        'fictional-vault-password-2026',
        secrets.salt,
        cryptoApi.DEFAULT_BENCHMARK_KDF
      )
      const durationMs = Date.now() - startedAt
      if (this._runToken !== runToken) return
      this.updateCheck('kdf', '通过', 'passed')

      activeCheckId = 'roundtrip'
      encrypted = cryptoApi.encryptAuthenticated(unlockKey, nonce, FICTIONAL_PLAINTEXT, FICTIONAL_AAD)
      decrypted = cryptoApi.decryptAuthenticated(unlockKey, nonce, encrypted, FICTIONAL_AAD)
      if (!sameBytes(decrypted, FICTIONAL_PLAINTEXT)) throw new Error('roundtrip check failed')
      this.updateCheck('roundtrip', '通过', 'passed')

      activeCheckId = 'tamper'
      tampered = new Uint8Array(encrypted)
      tampered[0] ^= 1
      let tamperRejected = false
      try {
        cryptoApi.decryptAuthenticated(unlockKey, nonce, tampered, FICTIONAL_AAD)
      } catch (error) {
        tamperRejected = true
      }
      if (!tamperRejected) throw new Error('tamper check failed')
      this.updateCheck('tamper', '通过', 'passed')
      this.setData({
        status: 'passed',
        statusText: '本机基础能力检查通过',
        durationText: `本次密钥派生耗时 ${durationMs} 毫秒`
      })
    } catch (error) {
      if (this._runToken === runToken) {
        this.updateCheck(activeCheckId, '未通过', 'failed')
        this.setData({
          status: 'failed',
          statusText: '检查未通过，保险箱功能保持关闭',
          durationText: `失败编号：V0-${activeCheckId.toUpperCase()}；请记录设备信息和当前页面结果`
        })
      }
    } finally {
      if (cryptoApi && secrets) {
        cryptoApi.clearBytes(secrets.vmk)
        cryptoApi.clearBytes(secrets.salt)
        cryptoApi.clearBytes(secrets.recoveryCode)
      }
      if (cryptoApi) {
        cryptoApi.clearBytes(nonce)
        cryptoApi.clearBytes(unlockKey)
        cryptoApi.clearBytes(decrypted)
        cryptoApi.clearBytes(encrypted)
        cryptoApi.clearBytes(tampered)
      }
    }
  },

  runWorkerProbe() {
    if (this.data.workerStatus === 'running') return Promise.resolve()
    const probeToken = Symbol('worker-probe')
    const sessionLabel = 'fixed-worker-probe-v1'
    this._probeToken = probeToken
    this.setData({
      workerStatus: 'running',
      workerStatusText: '正在检查后台工作线程'
    })

    return new Promise((resolve) => {
      let workerInstance = null
      let timeoutId = null
      let settled = false
      let probeSent = false
      const finish = (status, statusText) => {
        if (settled) return
        settled = true
        if (timeoutId !== null) clearTimeout(timeoutId)
        if (this._probeTimeoutId === timeoutId) this._probeTimeoutId = null
        if (workerInstance && typeof workerInstance.terminate === 'function') workerInstance.terminate()
        if (this._probeWorker === workerInstance) this._probeWorker = null
        if (this._probeToken === probeToken) {
          this._probeToken = null
          const patch = { workerStatus: status, workerStatusText: statusText }
          if (status === 'passed' && this.data.calibrationStatus === 'idle') {
            patch.calibrationStatusText = '后台工作线程已通过，可运行一次固定低负载校准'
          }
          this.setData(patch)
        }
        resolve()
      }

      try {
        if (typeof wx === 'undefined' || typeof wx.createWorker !== 'function') {
          finish('failed', '后台工作线程不可用；停止后续性能测试')
          return
        }
        workerInstance = wx.createWorker('workers/vault-calibration/index.js')
        this._probeWorker = workerInstance
        workerInstance.onMessage((message) => {
          if (message && message.type === 'READY' && message.sessionLabel === sessionLabel) {
            if (!probeSent) {
              probeSent = true
              if (timeoutId !== null) clearTimeout(timeoutId)
              timeoutId = setTimeout(() => {
                finish('failed', '后台工作线程消息响应超时；停止后续性能测试')
              }, 1000)
              this._probeTimeoutId = timeoutId
              workerInstance.postMessage({ type: 'PING', sessionLabel })
            }
          } else if (message && message.type === 'PONG' && message.sessionLabel === sessionLabel) {
            finish('passed', '后台工作线程响应正常；本检查未运行 KDF')
          } else {
            finish('failed', '后台工作线程返回无效；停止后续性能测试')
          }
        })
        if (typeof workerInstance.onError === 'function') {
          workerInstance.onError(() => finish('failed', '后台工作线程启动失败；停止后续性能测试'))
        }
        timeoutId = setTimeout(() => finish('failed', '后台工作线程启动超时；停止后续性能测试'), 10000)
        this._probeTimeoutId = timeoutId
        workerInstance.postMessage({ type: 'INIT', sessionLabel })
      } catch (error) {
        finish('failed', '后台工作线程不可用；停止后续性能测试')
      }
    })
  },

  runWorkerCalibration() {
    if (this.data.workerStatus !== 'passed') {
      this.setData({
        calibrationStatus: 'blocked',
        calibrationStatusText: '请先通过后台工作线程检查'
      })
      return Promise.resolve()
    }
    if (this.data.calibrationAttempted || this.data.calibrationStatus === 'running') {
      return Promise.resolve()
    }

    const calibrationToken = Symbol('worker-calibration')
    const sessionLabel = 'fixed-vault-calibration-v1'
    this._calibrationToken = calibrationToken
    this.setData({
      calibrationStatus: 'running',
      calibrationStatusText: '正在后台运行固定低负载校准',
      calibrationDurationText: '最多等待 5 秒；不会运行完整 KDF',
      calibrationHeartbeatText: '页面计时器正在更新：0 次',
      calibrationAttempted: true
    })

    return new Promise((resolve) => {
      let workerInstance = null
      let timeoutId = null
      let heartbeatId = null
      let heartbeatTicks = 0
      let settled = false
      const finish = (status, statusText, durationText) => {
        if (settled) return
        settled = true
        if (timeoutId !== null) clearTimeout(timeoutId)
        if (heartbeatId !== null) clearInterval(heartbeatId)
        if (this._calibrationTimeoutId === timeoutId) this._calibrationTimeoutId = null
        if (this._calibrationHeartbeatId === heartbeatId) this._calibrationHeartbeatId = null
        if (workerInstance && typeof workerInstance.terminate === 'function') workerInstance.terminate()
        if (this._calibrationWorker === workerInstance) this._calibrationWorker = null
        if (this._calibrationToken === calibrationToken) {
          this._calibrationToken = null
          this.setData({
            calibrationStatus: status,
            calibrationStatusText: statusText,
            calibrationDurationText: durationText,
            calibrationHeartbeatText: `页面计时器共更新 ${heartbeatTicks} 次；仍需人工确认滑动是否流畅`
          })
        }
        resolve()
      }

      try {
        if (typeof wx === 'undefined' || typeof wx.createWorker !== 'function') {
          finish('failed', '固定低负载校准不可用', '未运行完整 KDF；保险箱继续关闭')
          return
        }
        workerInstance = wx.createWorker('workers/vault-calibration/index.js')
        this._calibrationWorker = workerInstance
        workerInstance.onMessage((message) => {
          if (message && message.type === 'READY') return
          const validDuration = (
            message &&
            Number.isSafeInteger(message.durationMs) &&
            message.durationMs >= 0 &&
            message.durationMs <= 5000
          )
          if (
            message &&
            message.type === 'CALIBRATION_RESULT' &&
            message.sessionLabel === sessionLabel &&
            message.matched === true &&
            validDuration
          ) {
            finish(
              'completed',
              '固定低负载校准完成',
              `Worker 内固定计算耗时 ${Math.round(message.durationMs)} 毫秒；这不是正式解锁耗时`
            )
          } else {
            finish('failed', '固定低负载校准未通过', '返回结果无效；保险箱继续关闭')
          }
        })
        if (typeof workerInstance.onError === 'function') {
          workerInstance.onError(() => {
            finish('failed', '固定低负载校准启动失败', '未运行完整 KDF；保险箱继续关闭')
          })
        }
        heartbeatId = setInterval(() => {
          heartbeatTicks += 1
          if (this._calibrationToken === calibrationToken) {
            this.setData({ calibrationHeartbeatText: `页面计时器正在更新：${heartbeatTicks} 次` })
          }
        }, 200)
        this._calibrationHeartbeatId = heartbeatId
        timeoutId = setTimeout(() => {
          finish('failed', '固定低负载校准超时', '已在 5 秒处停止；不要重复运行，保险箱继续关闭')
        }, 5000)
        this._calibrationTimeoutId = timeoutId
        workerInstance.postMessage({ type: 'RUN_FIXED_CALIBRATION', sessionLabel })
      } catch (error) {
        finish('failed', '固定低负载校准不可用', '未运行完整 KDF；保险箱继续关闭')
      }
    })
  },

  onUnload() {
    this._runToken = null
    this._probeToken = null
    this._calibrationToken = null
    if (this._probeTimeoutId !== null && this._probeTimeoutId !== undefined) {
      clearTimeout(this._probeTimeoutId)
    }
    this._probeTimeoutId = null
    if (this._calibrationTimeoutId !== null && this._calibrationTimeoutId !== undefined) {
      clearTimeout(this._calibrationTimeoutId)
    }
    this._calibrationTimeoutId = null
    if (this._calibrationHeartbeatId !== null && this._calibrationHeartbeatId !== undefined) {
      clearInterval(this._calibrationHeartbeatId)
    }
    this._calibrationHeartbeatId = null
    if (this._probeWorker && typeof this._probeWorker.terminate === 'function') {
      this._probeWorker.terminate()
    }
    this._probeWorker = null
    if (this._calibrationWorker && typeof this._calibrationWorker.terminate === 'function') {
      this._calibrationWorker.terminate()
    }
    this._calibrationWorker = null
  }
})
