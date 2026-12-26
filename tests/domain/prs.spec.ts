import { describe, expect, it } from 'vitest'
import { findPRs } from '@/domain/prs'
import { emptySetLog } from '../data/factories'

describe('findPRs ladrillos', () => {
  it('returns weight and maxRepsAtWeight PRs but no e1rm/setVolume', () => {
    const prs = findPRs([
      { set: emptySetLog({ id: 's1', weight: 8, reps: 10, completed: true, setType: 'working' }), exerciseId: 'e1', sessionId: 'sess1', date: '2026-03-01', loadType: 'ladrillos', bodyWeightKg: null },
      { set: emptySetLog({ id: 's2', weight: 9, reps: 8, completed: true, setType: 'working' }), exerciseId: 'e1', sessionId: 'sess1', date: '2026-03-01', loadType: 'ladrillos', bodyWeightKg: null },
    ], 'rir')
    expect(prs.some((p) => p.kind === 'weight' && p.value === 9)).toBe(true)
    expect(prs.some((p) => p.kind === 'maxRepsAtWeight')).toBe(true)
    expect(prs.some((p) => p.kind === 'e1rm')).toBe(false)
    expect(prs.some((p) => p.kind === 'setVolume')).toBe(false)
  })
})
