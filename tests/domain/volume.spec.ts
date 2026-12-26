import { describe, expect, it } from 'vitest'
import { sessionVolume, setVolume } from '@/domain/volume'
import { emptySetLog } from '../data/factories'

describe('volume ladrillos', () => {
  it('setVolume returns null for ladrillos (not kg)', () => {
    const set = emptySetLog({ weight: 8, reps: 10, completed: true, setType: 'working' })
    expect(setVolume(set, 'ladrillos', null)).toBeNull()
  })

  it('sessionVolume does not count ladrillos as omitted kg sets', () => {
    const result = sessionVolume([
      { set: emptySetLog({ id: 'a', weight: 8, reps: 10, completed: true, setType: 'working' }), loadType: 'ladrillos', bodyWeightKg: null },
      { set: emptySetLog({ id: 'b', weight: 100, reps: 5, completed: true, setType: 'working' }), loadType: 'total', bodyWeightKg: null },
    ])
    expect(result.total).toBe(500)
    expect(result.omittedSets).toBe(0)
  })
})
