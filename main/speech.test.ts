import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: { getPath: () => '' } }))

const { dropRepeats } = await import('./speech')

describe('a video heard on this PC', () => {
  it('drops a stretch Whisper wrote twice where its chunks overlap', () => {
    const heard = [
      { t: 78_000, s: '흩어져 있던 15개를 위쪽 세 군데로 모았어요.' },
      { t: 84_000, s: '지도도 반투명으로 바꿨어요. 흩어져 있던 15개를 위쪽 세 군데로 모았어요.' },
      { t: 85_000, s: '지도도 반투명으로 바꿨어요.' },
      { t: 88_000, s: '안내 줄은 뺐어요.' }
    ]
    expect(dropRepeats(heard).map((e) => e.t)).toEqual([78_000, 85_000, 88_000])
  })
  it('keeps a line said again much later, and keeps the first of two the same', () => {
    const heard = [
      { t: 0, s: '오늘도 개발 시작합니다.' },
      { t: 2_000, s: '오늘도 개발 시작합니다.' },
      { t: 60_000, s: '오늘도 개발 시작합니다.' }
    ]
    expect(dropRepeats(heard).map((e) => e.t)).toEqual([0, 60_000])
  })
})
