'use strict'

// Pure in-memory crash contract. Slots model validated encrypted envelopes only.
// No file API, key, plaintext or production persistence is used here.

const REPLACEMENT_STEPS = Object.freeze([
  'WRITE_NEXT',
  'VERIFY_NEXT',
  'MOVE_ACTIVE_TO_BACKUP',
  'PROMOTE_NEXT',
  'VERIFY_ACTIVE',
  'REMOVE_BACKUP'
])

function cloneEnvelope(value) {
  return value ? {
    generation: value.generation,
    headerGeneration: value.headerGeneration,
    manifestGeneration: value.manifestGeneration,
    headerValid: value.headerValid === true,
    manifestValid: value.manifestValid === true,
    linked: value.linked === true
  } : null
}

function isCompleteEnvelope(value) {
  return Boolean(
    value &&
    value.headerValid === true &&
    value.manifestValid === true &&
    value.linked === true &&
    value.generation === value.headerGeneration &&
    value.generation === value.manifestGeneration
  )
}

function makeEnvelope(generation, verified = true) {
  return {
    generation,
    headerGeneration: generation,
    manifestGeneration: generation,
    headerValid: verified,
    manifestValid: verified,
    linked: verified
  }
}

function cloneState(value) {
  return {
    active: cloneEnvelope(value.active),
    next: cloneEnvelope(value.next),
    backup: cloneEnvelope(value.backup),
    phase: value.phase
  }
}

function makeStableState(generation = 1) {
  if (!Number.isSafeInteger(generation) || generation < 1) throw new Error('generation is invalid')
  return { active: makeEnvelope(generation, true), next: null, backup: null, phase: 'STABLE' }
}

function makeUninitializedState() {
  return { active: null, next: null, backup: null, phase: 'UNINITIALIZED' }
}

function maybeStop(state, step, faultAfter) {
  return step === faultAfter ? { stopped: true, state: cloneState(state), step } : null
}

function simulateReplacement(initialState, nextGeneration, faultAfter = null) {
  const state = cloneState(initialState)
  if (!isCompleteEnvelope(state.active)) throw new Error('replacement requires a complete active bundle')
  if (!Number.isSafeInteger(nextGeneration) || nextGeneration <= state.active.generation) {
    throw new Error('next generation must increase')
  }
  if (faultAfter && !REPLACEMENT_STEPS.includes(faultAfter)) throw new Error('unknown replacement fault point')

  state.next = makeEnvelope(nextGeneration, false)
  state.phase = 'NEXT_WRITTEN'
  let stop = maybeStop(state, 'WRITE_NEXT', faultAfter)
  if (stop) return stop

  state.next.headerValid = true
  state.next.manifestValid = true
  state.next.linked = true
  if (!isCompleteEnvelope(state.next)) throw new Error('next bundle validation failed')
  state.phase = 'NEXT_VERIFIED'
  stop = maybeStop(state, 'VERIFY_NEXT', faultAfter)
  if (stop) return stop

  state.backup = state.active
  state.active = null
  state.phase = 'BACKUP_CREATED'
  stop = maybeStop(state, 'MOVE_ACTIVE_TO_BACKUP', faultAfter)
  if (stop) return stop

  state.active = state.next
  state.next = null
  state.phase = 'NEXT_PROMOTED'
  stop = maybeStop(state, 'PROMOTE_NEXT', faultAfter)
  if (stop) return stop

  if (!isCompleteEnvelope(state.active)) throw new Error('promoted bundle validation failed')
  state.phase = 'ACTIVE_VERIFIED'
  stop = maybeStop(state, 'VERIFY_ACTIVE', faultAfter)
  if (stop) return stop

  state.backup = null
  state.phase = 'STABLE'
  stop = maybeStop(state, 'REMOVE_BACKUP', faultAfter)
  return stop || { stopped: false, state: cloneState(state), step: 'COMPLETE' }
}

function simulateCreation(faultAfter = null) {
  if (faultAfter && !['WRITE_NEXT', 'VERIFY_NEXT', 'PROMOTE_NEXT', 'VERIFY_ACTIVE'].includes(faultAfter)) {
    throw new Error('unknown creation fault point')
  }
  const state = makeUninitializedState()
  state.next = makeEnvelope(1, false)
  state.phase = 'NEXT_WRITTEN'
  let stop = maybeStop(state, 'WRITE_NEXT', faultAfter)
  if (stop) return stop
  state.phase = 'NEXT_VERIFIED'
  state.next.headerValid = true
  state.next.manifestValid = true
  state.next.linked = true
  stop = maybeStop(state, 'VERIFY_NEXT', faultAfter)
  if (stop) return stop
  state.active = state.next
  state.next = null
  state.phase = 'NEXT_PROMOTED'
  stop = maybeStop(state, 'PROMOTE_NEXT', faultAfter)
  if (stop) return stop
  state.phase = 'STABLE'
  stop = maybeStop(state, 'VERIFY_ACTIVE', faultAfter)
  return stop || { stopped: false, state: cloneState(state), step: 'COMPLETE' }
}

function recoverReplacement(inputState) {
  const state = cloneState(inputState)
  if (isCompleteEnvelope(state.active)) {
    return {
      outcome: 'READY',
      generation: state.active.generation,
      state: makeStableState(state.active.generation)
    }
  }
  if (isCompleteEnvelope(state.backup)) {
    return {
      outcome: 'ROLLED_BACK',
      generation: state.backup.generation,
      state: makeStableState(state.backup.generation)
    }
  }
  return { outcome: 'READ_ONLY_ERROR', generation: null, state: cloneState(state) }
}

function recoverCreation(inputState) {
  const state = cloneState(inputState)
  if (isCompleteEnvelope(state.active)) {
    return { outcome: 'READY', generation: state.active.generation, state: makeStableState(state.active.generation) }
  }
  if (state.active === null && state.next === null && state.backup === null) {
    return { outcome: 'UNINITIALIZED', generation: null, state: makeUninitializedState() }
  }
  return { outcome: 'SETUP_RECOVERY_REQUIRED', generation: null, state: cloneState(state) }
}

module.exports = {
  REPLACEMENT_STEPS,
  isCompleteEnvelope,
  makeStableState,
  makeUninitializedState,
  recoverCreation,
  recoverReplacement,
  simulateCreation,
  simulateReplacement
}
