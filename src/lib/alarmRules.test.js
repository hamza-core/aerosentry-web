import { describe, it, expect } from 'vitest'
import { createAlertWatcher, nextRinging } from './alarmRules'

const a = (id) => ({ id })
const ids = (list) => list.map((x) => x.id)

describe('which alerts ring', () => {
  it('what is there at the first read stays quiet; a later one is new, once', () => {
    const watch = createAlertWatcher()
    expect(watch([a('1')])).toEqual([])
    expect(ids(watch([a('2'), a('1')]))).toEqual(['2'])
    expect(watch([a('2'), a('1')])).toEqual([])
  })
  it('after an empty first read the first alert is new', () => {
    const watch = createAlertWatcher()
    watch([])
    expect(ids(watch([a('9')]))).toEqual(['9'])
  })
  it('newest first, and an alert taken or closed elsewhere stops ringing', () => {
    let ringing = nextRinging([], [a('1')], [a('1')])
    ringing = nextRinging(ringing, [a('2')], [a('2'), a('1')])
    expect(ids(ringing)).toEqual(['2', '1'])
    expect(ids(nextRinging(ringing, [], [a('1')]))).toEqual(['1'])
    expect(nextRinging(ringing, [], [])).toEqual([])
  })
})
