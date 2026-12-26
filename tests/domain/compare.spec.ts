import { describe, expect, it } from 'vitest'
import { compareSets } from '@/domain/compare'
import { emptySetLog } from '../data/factories'

describe('compareSets ladrillos', () => {
  it('compares ladrillos by load+reps without kg', () => {
    const prev = emptySetLog({ weight: 8, reps: 10, rir: 2, completed: true })
    const better = emptySetLog({ weight: 9, reps: 10, rir: 1, completed: true })
    const worse = emptySetLog({ weight: 7, reps: 10, rir: 2, completed: true })
    const same = emptySetLog({ weight: 8, reps: 10, rir: 0, completed: true })
    expect(compareSets(better, prev, { loadType: 'ladrillos', bodyWeightKg: null })).toBe('better')
    expect(compareSets(worse, prev, { loadType: 'ladrillos', bodyWeightKg: null })).toBe('worse')
    expect(compareSets(same, prev, { loadType: 'ladrillos', bodyWeightKg: null })).toBe('same')
  })
})
