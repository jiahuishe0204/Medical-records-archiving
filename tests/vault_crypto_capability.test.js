'use strict'

// V0 uses only public standard vectors and explicitly fictional bytes.

const assert = require('assert')
const crypto = require('crypto')
const fs = require('fs')
const path = require('path')
const {
  DEFAULT_BENCHMARK_KDF,
  KEY_BYTES,
  SALT_BYTES,
  clearBytes,
  createWxRandomSource,
  decryptAuthenticated,
  deriveUnlockKey,
  encodeUtf8,
  encryptAuthenticated,
  generateVaultSecrets,
  normalizeKdfParams
} = require('../miniprogram/services/vault-crypto')
const { scrypt } = require('@noble/hashes/scrypt')

function fromHex(value) {
  return Uint8Array.from(Buffer.from(value.replace(/\s/g, ''), 'hex'))
}

function toHex(value) {
  return Buffer.from(value).toString('hex')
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

const labSource = fs.readFileSync(path.join(__dirname, '..', 'miniprogram', 'pages', 'vault-lab', 'index.js'), 'utf8')
const labMarkup = fs.readFileSync(path.join(__dirname, '..', 'miniprogram', 'pages', 'vault-lab', 'index.wxml'), 'utf8')
const calibrationWorkerSource = fs.readFileSync(path.join(__dirname, '..', 'miniprogram', 'workers', 'vault-calibration', 'index.js'), 'utf8')
;['chooseMedia', 'chooseMessageFile', 'getFileSystemManager', 'setStorage', 'request', 'uploadFile', 'cloud'].forEach((forbidden) => {
  assert.strictEqual(labSource.includes(forbidden), false, `EV-01: V0 lab must not call ${forbidden}.`)
  assert.strictEqual(calibrationWorkerSource.includes(forbidden), false, `EV-16: calibration Worker must not call ${forbidden}.`)
})

assert.ok(labMarkup.includes('bindtap="runWorkerProbe"'), 'EV-01: zero-KDF Worker probe is explicitly user-triggered.')
assert.ok(labMarkup.includes("fullKdfPaused"), 'EV-01: full KDF control is visibly paused after the iPad performance failure.')
assert.ok(calibrationWorkerSource.indexOf("require('../vendor/noble/hashes/scrypt.js')") > calibrationWorkerSource.indexOf("message.type === 'PING'"), 'EV-15: zero-KDF probe is handled before the KDF is loaded.')
assert.ok(labMarkup.includes('bindtap="runWorkerCalibration"'), 'EV-16: low-load calibration is explicitly user-triggered.')
assert.ok(labMarkup.includes("workerStatus !== 'passed'"), 'EV-16: calibration remains disabled until the zero-KDF Worker probe passes.')
assert.ok(labMarkup.includes('calibrationAttempted'), 'EV-16: calibration is limited to one attempt per page visit.')
assert.ok(calibrationWorkerSource.includes("require('../vendor/noble/hashes/scrypt.js')"), 'EV-16: calibration uses the pinned Worker-local scrypt copy.')
assert.ok(calibrationWorkerSource.includes('N: 2 ** 12'), 'EV-16: calibration work factor is fixed at one-eighth of the current full candidate.')
assert.strictEqual(calibrationWorkerSource.includes('2 ** 15'), false, 'EV-16: calibration Worker must not run the paused full candidate.')
assert.strictEqual(calibrationWorkerSource.includes('console.'), false, 'EV-16: calibration Worker must not log diagnostic or derived material.')
assert.ok(labSource.includes('}, 5000)'), 'EV-16: page terminates a calibration that exceeds five seconds.')
assert.ok(/后台工作线程启动超时[^]*10000/.test(labSource), 'EV-15: slow developer-tool startup gets a bounded ten-second READY window.')
assert.ok(/后台工作线程消息响应超时[^]*1000/.test(labSource), 'EV-15: after READY, PONG must return within one second.')
assert.ok(labSource.includes('后台工作线程启动超时') && labSource.includes('后台工作线程消息响应超时'), 'EV-15: startup and message failures remain distinguishable.')

const projectConfig = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'project.config.json'), 'utf8'))
const appConfig = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'miniprogram', 'app.json'), 'utf8'))
assert.strictEqual(appConfig.workers, 'workers', 'EV-01: the dedicated Worker root must be declared.')
assert.strictEqual(projectConfig.setting.packNpmManually, false, 'EV-01: runtime must not depend on a stale WeChat npm build directory.')
assert.deepStrictEqual(projectConfig.setting.packNpmRelationList, [], 'EV-01: V0 uses integrity-checked local vendor modules.')
assert.ok(labSource.indexOf("require('../../services/vault-crypto.js')") > labSource.indexOf('loadCryptoApi()'), 'EV-01: crypto module must load through a page method after registration, so module failure cannot cause a blank page.')

assert.strictEqual(toHex(encodeUtf8('A中😀')), Buffer.from('A中😀', 'utf8').toString('hex'), 'EV-03: local UTF-8 encoder handles ASCII, Chinese and supplementary code points.')

const vendorRoot = path.join(__dirname, '..', 'miniprogram', 'vendor', 'noble')
const vendorFiles = [
  'ciphers/chacha.js', 'ciphers/_arx.js', 'ciphers/_poly1305.js', 'ciphers/utils.js',
  'hashes/scrypt.js', 'hashes/pbkdf2.js', 'hashes/hmac.js', 'hashes/sha2.js',
  'hashes/_md.js', 'hashes/_u64.js', 'hashes/utils.js', 'hashes/crypto.js'
]
vendorFiles.forEach((relativePath) => {
  const localPath = path.join(vendorRoot, relativePath)
  assert.strictEqual(fs.existsSync(localPath), true, `EV-01: vendor dependency ${relativePath} must exist.`)
  const sourcePackage = relativePath.startsWith('ciphers/') ? '@noble/ciphers' : '@noble/hashes'
  const packagePath = path.join(__dirname, '..', 'node_modules', ...sourcePackage.split('/'), path.basename(relativePath))
  let expected = fs.readFileSync(packagePath, 'utf8')
  if (relativePath === 'hashes/utils.js') {
    expected = expected.replace('require("@noble/hashes/crypto")', 'require("./crypto.js")')
  }
  const normalizeLineEndings = (value) => `${value.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\n+$/, '')}\n`
  assert.strictEqual(normalizeLineEndings(fs.readFileSync(localPath, 'utf8')), normalizeLineEndings(expected), `EV-01: vendor dependency ${relativePath} must match the pinned source plus the documented local-path rewrite.`)
})

const workerVendorRoot = path.join(__dirname, '..', 'miniprogram', 'workers', 'vendor', 'noble')
const workerHashFiles = vendorFiles.filter((relativePath) => relativePath.startsWith('hashes/'))
const workersRoot = path.resolve(__dirname, '..', 'miniprogram', 'workers')
const normalizeLineEndings = (value) => `${value.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\n+$/, '')}\n`
workerHashFiles.forEach((relativePath) => {
  const pageCopy = path.join(vendorRoot, relativePath)
  const workerCopy = path.join(workerVendorRoot, relativePath)
  assert.strictEqual(fs.existsSync(workerCopy), true, `EV-16: Worker vendor copy ${relativePath} must exist inside the workers directory.`)
  assert.strictEqual(
    normalizeLineEndings(fs.readFileSync(workerCopy, 'utf8')),
    normalizeLineEndings(fs.readFileSync(pageCopy, 'utf8')),
    `EV-16: Worker vendor copy ${relativePath} must match the page vendor copy byte-for-byte after line-ending normalization.`
  )
})
assert.strictEqual(calibrationWorkerSource.includes('../../vendor/'), false, 'EV-16: calibration Worker must not require files outside the workers directory.')

{
  const extraWorkerVendorFiles = []
  function collectWorkerVendor(directory) {
    fs.readdirSync(directory, { withFileTypes: true }).forEach((entry) => {
      const target = path.join(directory, entry.name)
      if (entry.isDirectory()) collectWorkerVendor(target)
      else extraWorkerVendorFiles.push(target)
    })
  }
  collectWorkerVendor(workerVendorRoot)
  extraWorkerVendorFiles.forEach((filePath) => {
    assert.ok(filePath.endsWith('.js'), `EV-16: Worker vendor may only contain JS files, found ${filePath}.`)
  })
  assert.strictEqual(extraWorkerVendorFiles.length, workerHashFiles.length, 'EV-16: Worker vendor contains only the scrypt hash closure.')
}

{
  const visited = new Set()
  const queue = [path.resolve(__dirname, '..', 'miniprogram', 'workers', 'vault-calibration', 'index.js')]
  while (queue.length) {
    const current = queue.pop()
    if (visited.has(current)) continue
    visited.add(current)
    const relativeToWorkers = path.relative(workersRoot, current)
    assert.ok(
      relativeToWorkers && !relativeToWorkers.startsWith('..') && !path.isAbsolute(relativeToWorkers),
      `EV-16: Worker dependency ${current} must stay inside the workers directory.`
    )
    const source = fs.readFileSync(current, 'utf8')
    ;[...source.matchAll(/require\(["']([^"']+)["']\)/g)].forEach((match) => {
      queue.push(path.resolve(path.dirname(current), match[1]))
    })
  }
  assert.ok(visited.size > 1, 'EV-16: calibration Worker must load its in-directory scrypt closure.')
}

// EV-15/EV-16: one Worker reports readiness, handles zero-KDF, then computes
// only the fixed public vector and returns no derived bytes.
{
  let calibrationHandler = null
  const calibrationMessages = []
  global.worker = {
    onMessage(handler) { calibrationHandler = handler },
    postMessage(message) { calibrationMessages.push(message) }
  }
  const calibrationWorkerPath = require.resolve('../miniprogram/workers/vault-calibration/index.js')
  delete require.cache[calibrationWorkerPath]
  require(calibrationWorkerPath)
  assert.strictEqual(calibrationMessages.length, 0, 'EV-15: diagnostic Worker waits for an explicit INIT before responding.')
  calibrationHandler({ type: 'INIT', sessionLabel: 'fixed-worker-probe-v1' })
  assert.deepStrictEqual(
    calibrationMessages.shift(),
    { type: 'READY', sessionLabel: 'fixed-worker-probe-v1' },
    'EV-15: diagnostic Worker reports readiness before receiving a probe.'
  )
  assert.strictEqual(typeof calibrationHandler, 'function', 'EV-16: calibration Worker registers one message handler.')
  calibrationHandler({ type: 'PING', sessionLabel: 'fixed-worker-probe-v1' })
  assert.deepStrictEqual(
    calibrationMessages.shift(),
    { type: 'PONG', sessionLabel: 'fixed-worker-probe-v1' },
    'EV-15: zero-KDF probe returns only the fixed response.'
  )
  calibrationHandler({ type: 'RUN_FIXED_CALIBRATION', sessionLabel: 'fixed-vault-calibration-v1' })
  assert.strictEqual(calibrationMessages.length, 1, 'EV-16: one valid request returns one result.')
  assert.deepStrictEqual(
    Object.keys(calibrationMessages[0]).sort(),
    ['durationMs', 'matched', 'sessionLabel', 'type'],
    'EV-16: Worker response contains status and duration only, never a key or input bytes.'
  )
  assert.strictEqual(calibrationMessages[0].type, 'CALIBRATION_RESULT', 'EV-16: fixed vector returns a result message.')
  assert.strictEqual(calibrationMessages[0].matched, true, 'EV-16: fixed low-load vector matches its reviewed expected bytes.')
  assert.ok(Number.isFinite(calibrationMessages[0].durationMs), 'EV-16: fixed vector reports a finite Worker-local duration.')
  calibrationHandler({ type: 'RUN_FIXED_CALIBRATION', sessionLabel: 'fixed-vault-calibration-v1' })
  assert.strictEqual(calibrationMessages[1].type, 'CALIBRATION_ERROR', 'EV-16: a repeated Worker request fails closed.')
  delete global.worker
}

vendorFiles.forEach((relativePath) => {
  const localPath = path.join(vendorRoot, relativePath)
  const source = fs.readFileSync(localPath, 'utf8')
  const requireMatches = [...source.matchAll(/require\(["']([^"']+)["']\)/g)]
  requireMatches.forEach((match) => {
    assert.ok(match[1].startsWith('./'), `EV-01: vendor dependency ${relativePath} must not retain package imports.`)
    assert.strictEqual(fs.existsSync(path.resolve(path.dirname(localPath), match[1])), true, `EV-01: ${relativePath} dependency ${match[1]} must resolve locally.`)
  })
})

// RFC 7914 section 12 vector: this verifies the candidate KDF implementation.
{
  const actual = scrypt('', '', { N: 16, r: 1, p: 1, dkLen: 64, maxmem: 4096 })
  const expected = '77d6576238657b203b19ca42c18a0497f16b4844e3074ae8dfdffa3fede21442fcd0069ded0948f8326a753a0fc81f17e8d3e0fb2e0d3628cf35e20c38d18906'
  assert.strictEqual(toHex(actual), expected, 'EV-03: RFC 7914 scrypt vector must match.')
}

// draft-irtf-cfrg-xchacha-03 Appendix A.1 vector.
{
  const key = fromHex('808182838485868788898a8b8c8d8e8f909192939495969798999a9b9c9d9e9f')
  const nonce = fromHex('404142434445464748494a4b4c4d4e4f5051525354555657')
  const aad = fromHex('50515253c0c1c2c3c4c5c6c7')
  const plaintext = fromHex('4c616469657320616e642047656e746c656d656e206f662074686520636c617373206f66202739393a204966204920636f756c64206f6666657220796f75206f6e6c79206f6e652074697020666f7220746865206675747572652c2073756e73637265656e20776f756c642062652069742e')
  const expectedCiphertextAndTag = 'bd6d179d3e83d43b9576579493c0e939572a1700252bfaccbed2902c21396cbb731c7f1b0b4aa6440bf3a82f4eda7e39ae64c6708c54c216cb96b72e1213b4522f8c9ba40db5d945b11b69b982c1bb9e3f3fac2bc369488f76b2383565d3fff921f9664c97637da9768812f615c68b13b52ec0875924c1c7987947deafd8780acf49'
  const encrypted = encryptAuthenticated(key, nonce, plaintext, aad)
  assert.strictEqual(toHex(encrypted), expectedCiphertextAndTag, 'EV-04: XChaCha20-Poly1305 vector must match.')
  assert.strictEqual(toHex(decryptAuthenticated(key, nonce, encrypted, aad)), toHex(plaintext), 'EV-04: standard vector must decrypt.')

  const tampered = new Uint8Array(encrypted)
  tampered[0] ^= 1
  expectThrow(() => decryptAuthenticated(key, nonce, tampered, aad), 'EV-04: one-bit tampering must fail closed.')
  const wrongKey = new Uint8Array(key)
  wrongKey[0] ^= 1
  expectThrow(() => decryptAuthenticated(wrongKey, nonce, encrypted, aad), 'EV-04: wrong key must fail closed.')
  const wrongAad = new Uint8Array(aad)
  wrongAad[0] ^= 1
  expectThrow(() => decryptAuthenticated(key, nonce, encrypted, wrongAad), 'EV-04: changed object identity must fail closed.')
}

// EV-02 and EV-05: the adapter rejects missing/broken randomness and returns exact lengths.
(async () => {
  const mockWx = {
    getRandomValues(options) {
      const bytes = crypto.randomBytes(options.length)
      options.success({ randomValues: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) })
    }
  }
  const randomBytes = createWxRandomSource(mockWx)
  const secrets = await generateVaultSecrets(randomBytes)
  assert.strictEqual(secrets.vmk.length, KEY_BYTES, 'EV-02: VMK length is fixed.')
  assert.strictEqual(secrets.salt.length, SALT_BYTES, 'EV-03: salt length is fixed.')
  assert.notStrictEqual(toHex(secrets.vmk), toHex(secrets.recoveryCode), 'EV-05: independent secrets must differ.')

  const brokenRandom = createWxRandomSource({
    getRandomValues(options) { options.fail({ errMsg: 'fictional-random-failure' }) }
  })
  await assert.rejects(() => generateVaultSecrets(brokenRandom), /secure random source unavailable/, 'EV-02: random failure must stop creation.')
  expectThrow(() => createWxRandomSource({}), 'EV-02: missing random API must stop creation.')

  const partialSecret = new Uint8Array(KEY_BYTES).fill(7)
  let partialCalls = 0
  await assert.rejects(() => generateVaultSecrets(async () => {
    partialCalls += 1
    if (partialCalls === 1) return partialSecret
    throw new Error('fictional-partial-random-failure')
  }), /fictional-partial-random-failure/, 'EV-02: partial random failure must stop creation.')
  assert.strictEqual(partialSecret.every((value) => value === 0), true, 'EV-02: already generated secret material is cleared after a later random failure.')

  const saltA = new Uint8Array(SALT_BYTES).fill(1)
  const saltB = new Uint8Array(SALT_BYTES).fill(2)
  const quickTest = { N: 16, r: 1, p: 1, dkLen: KEY_BYTES, maxmem: 4096 }
  const keyA = deriveUnlockKey('fictional-password-A', saltA, quickTest)
  const keyB = deriveUnlockKey('fictional-password-A', saltB, quickTest)
  assert.notStrictEqual(toHex(keyA), toHex(keyB), 'EV-03: different salts must produce different keys.')
  expectThrow(() => deriveUnlockKey('123456', saltA, quickTest), 'EV-03: six-digit PIN must not be accepted as the sole password.')
  expectThrow(() => deriveUnlockKey('中文四字', saltA, quickTest), 'EV-03: password length must count characters, not UTF-8 bytes.')
  const unicodeKey = deriveUnlockKey('中文密码十个字符甲乙', saltA, quickTest)
  assert.strictEqual(unicodeKey.length, KEY_BYTES, 'EV-03: a ten-character Unicode password is accepted.')
  expectThrow(() => normalizeKdfParams({ ...DEFAULT_BENCHMARK_KDF, maxmem: 1024 }), 'EV-03: unsafe memory configuration must fail.')
  expectThrow(() => normalizeKdfParams({ ...DEFAULT_BENCHMARK_KDF, N: 3 }), 'EV-03: scrypt N must be a power of two.')

  clearBytes(keyA)
  assert.strictEqual(keyA.every((value) => value === 0), true, 'Locking can clear mutable key buffers on a best-effort basis.')
  clearBytes(keyB)
  clearBytes(unicodeKey)
  clearBytes(secrets.vmk)
  clearBytes(secrets.salt)
  clearBytes(secrets.recoveryCode)

  // EV-01/EV-14: the WeChat-facing lab uses only fictional bytes, keeps no result
  // after leaving the page and fails closed when platform randomness is unavailable.
  let labDefinition = null
  global.Page = (definition) => { labDefinition = definition }
  global.wx = mockWx
  const labPath = require.resolve('../miniprogram/pages/vault-lab/index.js')
  delete require.cache[labPath]
  require(labPath)
  const lab = { ...labDefinition, data: JSON.parse(JSON.stringify(labDefinition.data)) }
  lab.setData = (patch) => { lab.data = { ...lab.data, ...patch } }
  assert.strictEqual(lab.data.fullKdfPaused, true, 'EV-15: real V0 page defaults to a paused full KDF control.')
  await lab.runChecks()
  assert.strictEqual(lab.data.status, 'paused', 'EV-15: method-level guard prevents a full KDF while the control is paused.')
  assert.strictEqual(lab.data.checks.every((item) => item.state === 'pending'), true, 'EV-15: paused KDF does not start any capability stage.')
  lab.data.fullKdfPaused = false
  await lab.runChecks()
  assert.strictEqual(lab.data.status, 'passed', 'EV-01: fictional device capability page reaches passed state.')
  assert.strictEqual(lab.data.checks.every((item) => item.state === 'passed'), true, 'EV-01: module and four capability checks pass together.')
  assert.ok(/^本次密钥派生耗时 \d+ 毫秒$/.test(lab.data.durationText), 'EV-03: page reports local KDF duration without secrets.')
  lab.onUnload()
  assert.strictEqual(lab._runToken, null, 'EV-14: leaving the lab invalidates the active run token.')

  let failedLabDefinition = null
  global.Page = (definition) => { failedLabDefinition = definition }
  global.wx = {
    getRandomValues(options) { options.fail({ errMsg: 'fictional-device-random-failure' }) }
  }
  delete require.cache[labPath]
  require(labPath)
  const failedLab = { ...failedLabDefinition, data: JSON.parse(JSON.stringify(failedLabDefinition.data)) }
  failedLab.setData = (patch) => { failedLab.data = { ...failedLab.data, ...patch } }
  failedLab.data.fullKdfPaused = false
  await failedLab.runChecks()
  assert.strictEqual(failedLab.data.status, 'failed', 'EV-02: platform random failure keeps the vault disabled.')
  assert.strictEqual(failedLab.data.checks.find((item) => item.id === 'random').state, 'failed', 'EV-02: failed stage is visible without exposing an exception.')

  const moduleFailureLab = { ...labDefinition, data: JSON.parse(JSON.stringify(labDefinition.data)) }
  moduleFailureLab.setData = (patch) => { moduleFailureLab.data = { ...moduleFailureLab.data, ...patch } }
  moduleFailureLab.data.fullKdfPaused = false
  moduleFailureLab.loadCryptoApi = () => { throw new Error('fictional-sensitive-module-details-must-not-render') }
  await moduleFailureLab.runChecks()
  assert.strictEqual(moduleFailureLab.data.status, 'failed', 'EV-01: module load failure becomes a visible failed state instead of a blank page.')
  assert.strictEqual(moduleFailureLab.data.checks.find((item) => item.id === 'module').state, 'failed', 'EV-01: module check identifies the failing stage.')
  assert.strictEqual(moduleFailureLab.data.durationText.includes('fictional-sensitive'), false, 'EV-13: internal exception details are not rendered.')
  assert.ok(moduleFailureLab.data.durationText.includes('V0-MODULE'), 'EV-01: a non-sensitive failure code remains visible.')

  // EV-15: the shared diagnostic Worker waits for READY, succeeds, and terminates.
  let workerPath = null
  let workerTerminated = false
  let messageHandler = null
  global.wx = {
    createWorker(relativePath) {
      workerPath = relativePath
      return {
        onMessage(handler) {
          messageHandler = handler
        },
        onError() {},
        postMessage(message) {
          if (message.type === 'INIT') {
            assert.deepStrictEqual(message, { type: 'INIT', sessionLabel: 'fixed-worker-probe-v1' })
            messageHandler({ type: 'READY', sessionLabel: message.sessionLabel })
            return
          }
          assert.deepStrictEqual(message, { type: 'PING', sessionLabel: 'fixed-worker-probe-v1' })
          messageHandler({ type: 'PONG', sessionLabel: message.sessionLabel })
        },
        terminate() { workerTerminated = true }
      }
    }
  }
  const workerLab = { ...labDefinition, data: JSON.parse(JSON.stringify(labDefinition.data)) }
  workerLab.setData = (patch) => { workerLab.data = { ...workerLab.data, ...patch } }
  await workerLab.runWorkerProbe()
  assert.strictEqual(workerPath, 'workers/vault-calibration/index.js', 'EV-15: probe and calibration use the same diagnostic Worker entry.')
  assert.strictEqual(workerLab.data.workerStatus, 'passed', 'EV-15: valid Worker response reaches passed state.')
  assert.strictEqual(workerTerminated, true, 'EV-15: probe Worker is terminated after the response.')

  // EV-16: after the probe passes, one fixed low-load run completes and returns no key material.
  let calibrationWorkerPath = null
  let calibrationWorkerTerminated = false
  let calibrationMessageHandler = null
  let calibrationCreateCount = 0
  global.wx = {
    createWorker(relativePath) {
      calibrationCreateCount += 1
      calibrationWorkerPath = relativePath
      return {
        onMessage(handler) { calibrationMessageHandler = handler },
        onError() {},
        postMessage(message) {
          assert.deepStrictEqual(message, { type: 'RUN_FIXED_CALIBRATION', sessionLabel: 'fixed-vault-calibration-v1' })
          calibrationMessageHandler({
            type: 'CALIBRATION_RESULT',
            sessionLabel: message.sessionLabel,
            matched: true,
            durationMs: 321
          })
        },
        terminate() { calibrationWorkerTerminated = true }
      }
    }
  }
  const calibrationLab = { ...labDefinition, data: JSON.parse(JSON.stringify(labDefinition.data)) }
  calibrationLab.setData = (patch) => { calibrationLab.data = { ...calibrationLab.data, ...patch } }
  calibrationLab.data.workerStatus = 'passed'
  await calibrationLab.runWorkerCalibration()
  assert.strictEqual(calibrationWorkerPath, 'workers/vault-calibration/index.js', 'EV-16: page creates only the dedicated calibration Worker.')
  assert.strictEqual(calibrationLab.data.calibrationStatus, 'completed', 'EV-16: a matched fixed vector reaches completed state.')
  assert.strictEqual(calibrationLab.data.calibrationAttempted, true, 'EV-16: the page records that its single attempt was used.')
  assert.ok(calibrationLab.data.calibrationDurationText.includes('321 毫秒'), 'EV-16: page shows only the Worker-local duration.')
  assert.strictEqual(calibrationLab.data.calibrationDurationText.includes('key'), false, 'EV-16: page does not render key material.')
  assert.strictEqual(calibrationLab.data.fullKdfPaused, true, 'EV-16: calibration never unpauses the full KDF.')
  assert.strictEqual(calibrationWorkerTerminated, true, 'EV-16: calibration Worker is terminated after completion.')
  await calibrationLab.runWorkerCalibration()
  assert.strictEqual(calibrationCreateCount, 1, 'EV-16: a second calibration request in the same page visit is ignored.')

  let blockedCreateCount = 0
  global.wx = { createWorker() { blockedCreateCount += 1 } }
  const blockedCalibrationLab = { ...labDefinition, data: JSON.parse(JSON.stringify(labDefinition.data)) }
  blockedCalibrationLab.setData = (patch) => { blockedCalibrationLab.data = { ...blockedCalibrationLab.data, ...patch } }
  await blockedCalibrationLab.runWorkerCalibration()
  assert.strictEqual(blockedCreateCount, 0, 'EV-16: calibration cannot create a Worker before the zero-KDF probe passes.')
  assert.strictEqual(blockedCalibrationLab.data.calibrationStatus, 'blocked', 'EV-16: unmet prerequisite remains visible and fail-closed.')

  let invalidWorkerTerminated = false
  global.wx = {
    createWorker() {
      return {
        onMessage(handler) { this.messageHandler = handler },
        onError() {},
        postMessage(message) {
          this.messageHandler({
            type: 'CALIBRATION_RESULT',
            sessionLabel: message.sessionLabel,
            matched: true,
            durationMs: 5001
          })
        },
        terminate() { invalidWorkerTerminated = true }
      }
    }
  }
  const invalidCalibrationLab = { ...labDefinition, data: JSON.parse(JSON.stringify(labDefinition.data)) }
  invalidCalibrationLab.setData = (patch) => { invalidCalibrationLab.data = { ...invalidCalibrationLab.data, ...patch } }
  invalidCalibrationLab.data.workerStatus = 'passed'
  await invalidCalibrationLab.runWorkerCalibration()
  assert.strictEqual(invalidCalibrationLab.data.calibrationStatus, 'failed', 'EV-16: an out-of-range duration fails closed.')
  assert.strictEqual(invalidWorkerTerminated, true, 'EV-16: invalid calibration result still terminates the Worker.')

  let unloadWorkerTerminated = false
  global.wx = {
    createWorker() {
      return {
        onMessage() {},
        onError() {},
        postMessage() {},
        terminate() { unloadWorkerTerminated = true }
      }
    }
  }
  const unloadingCalibrationLab = { ...labDefinition, data: JSON.parse(JSON.stringify(labDefinition.data)) }
  unloadingCalibrationLab.setData = (patch) => { unloadingCalibrationLab.data = { ...unloadingCalibrationLab.data, ...patch } }
  unloadingCalibrationLab.data.workerStatus = 'passed'
  unloadingCalibrationLab.runWorkerCalibration()
  unloadingCalibrationLab.onUnload()
  assert.strictEqual(unloadWorkerTerminated, true, 'EV-16: leaving during calibration terminates the Worker.')
  assert.strictEqual(unloadingCalibrationLab._calibrationHeartbeatId, null, 'EV-16: leaving during calibration clears the heartbeat timer.')
  assert.strictEqual(unloadingCalibrationLab._calibrationTimeoutId, null, 'EV-16: leaving during calibration clears the timeout timer.')
  assert.strictEqual(unloadingCalibrationLab._calibrationToken, null, 'EV-16: leaving during calibration invalidates the run token.')

  global.wx = {}
  const unavailableWorkerLab = { ...labDefinition, data: JSON.parse(JSON.stringify(labDefinition.data)) }
  unavailableWorkerLab.setData = (patch) => { unavailableWorkerLab.data = { ...unavailableWorkerLab.data, ...patch } }
  await unavailableWorkerLab.runWorkerProbe()
  assert.strictEqual(unavailableWorkerLab.data.workerStatus, 'failed', 'EV-15: missing Worker capability fails closed.')
  assert.strictEqual(unavailableWorkerLab.data.workerStatusText.includes('不可用'), true, 'EV-15: Worker failure is visible without an exception.')

  console.log('V0 vault crypto capability: RFC/draft vectors, tamper rejection, KDF salt, password and random failure checks passed.')
})().catch((error) => {
  process.nextTick(() => { throw error })
})
