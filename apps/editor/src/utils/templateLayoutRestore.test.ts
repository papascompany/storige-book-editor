import { describe, it, expect, vi } from 'vitest'
import type { fabric } from 'fabric'
import { applyTemplateLayoutChanges, findTemplateLayoutChanges } from './templateLayoutRestore'

type Live = Record<string, unknown> & { set: (p: Record<string, unknown>) => void; setCoords: () => void }
const live = (props: Record<string, unknown>): Live => {
  const o = { ...props } as Live
  o.set = (p) => Object.assign(o, p)
  o.setCoords = vi.fn()
  return o
}
const asObjs = (xs: Live[]) => xs as unknown as fabric.Object[]

const TEMPLATE = [
  { id: 'workspace', type: 'rect', left: 0, top: 0 },
  { id: 'text-1', type: 'textbox', left: 100, top: 50, width: 400, scaleX: 1, scaleY: 1, angle: 0, text: '2027 CALENDAR' },
  { id: 'frame-1', type: 'rect', left: 100, top: 200, scaleX: 2, scaleY: 1.5 },
  { id: 'calgrid-1', type: 'group', left: 0, top: 500, movable: false },
]

describe('findTemplateLayoutChanges', () => {
  it('원본과 같으면(미세 오차 포함) 변경 없음', () => {
    const objs = [
      live({ id: 'text-1', type: 'textbox', left: 100.2, top: 50, width: 400, scaleX: 1, scaleY: 1, angle: 0 }),
      live({ id: 'frame-1', type: 'rect', left: 100, top: 200, scaleX: 2.0004, scaleY: 1.5, angle: 0 }),
    ]
    expect(findTemplateLayoutChanges(asObjs(objs), TEMPLATE)).toEqual([])
  })

  it('옮기거나 키우거나 돌린 템플릿 객체만, 달라진 키만 되돌림 값으로', () => {
    const text = live({ id: 'text-1', type: 'textbox', left: 180, top: 50, width: 300, scaleX: 1, scaleY: 1, angle: 15, text: '바꾼 제목' })
    const frame = live({ id: 'frame-1', type: 'rect', left: 100, top: 260, scaleX: 3, scaleY: 1.5 })
    const changes = findTemplateLayoutChanges(asObjs([text, frame]), TEMPLATE)
    expect(changes).toHaveLength(2)
    expect(changes[0].props).toEqual({ left: 100, angle: 0, width: 400 })
    expect(changes[1].props).toEqual({ top: 200, scaleX: 2 })
  })

  it('이동 잠금·채운 사진·고객 추가 객체·workspace·종류가 바뀐 객체는 제외', () => {
    const objs = [
      live({ id: 'calgrid-1', type: 'group', left: 9, top: 9, movable: false }),
      live({ id: 'photo-1', type: 'image', extensionType: 'fillImage', left: 9 }),
      live({ id: 'user-added', type: 'textbox', left: 9 }),
      live({ id: 'workspace', type: 'rect', left: 9 }),
      live({ id: 'frame-1', type: 'image', left: 9, top: 9 }),
    ]
    expect(findTemplateLayoutChanges(asObjs(objs), TEMPLATE)).toEqual([])
  })

  it('원본 JSON 에 빠진 키는 fabric 기본값으로 비교(회전 0)', () => {
    const frame = live({ id: 'frame-1', type: 'rect', left: 100, top: 200, scaleX: 2, scaleY: 1.5, angle: 30 })
    expect(findTemplateLayoutChanges(asObjs([frame]), TEMPLATE)[0].props).toEqual({ angle: 0 })
  })

  it('템플릿 원본이 없으면 빈 결과', () => {
    expect(findTemplateLayoutChanges(asObjs([live({ id: 'text-1', left: 1 })]), null)).toEqual([])
  })
})

describe('applyTemplateLayoutChanges', () => {
  function fakeCanvas() {
    return { discardActiveObject: vi.fn(), fire: vi.fn(), requestRenderAll: vi.fn() }
  }

  it('사진틀은 사진과 함께 옮기는 적용기로, 나머지는 직접 set — object:modified 한 번', () => {
    const text = live({ id: 'text-1', type: 'textbox', left: 180 })
    const frame = live({ id: 'frame-1', type: 'rect', top: 260 })
    const frames = {
      canAdjust: (o?: fabric.Object | null) => (o as unknown as Live | undefined)?.id === 'frame-1',
      applyFrameTransform: vi.fn(),
    }
    const canvas = fakeCanvas()
    const n = applyTemplateLayoutChanges(
      canvas as unknown as fabric.Canvas,
      [
        { target: text as unknown as fabric.Object, props: { left: 100 } },
        { target: frame as unknown as fabric.Object, props: { top: 200 } },
      ],
      frames,
    )
    expect(n).toBe(2)
    expect(text.left).toBe(100)
    expect(frames.applyFrameTransform).toHaveBeenCalledWith(frame, { top: 200 })
    expect(frame.top).toBe(260) // 직접 set 하지 않음(적용기가 담당)
    expect(canvas.fire).toHaveBeenCalledTimes(1)
    expect(canvas.fire).toHaveBeenCalledWith('object:modified', { target: text })
  })

  it('변경이 없으면 아무것도 하지 않는다', () => {
    const canvas = fakeCanvas()
    expect(applyTemplateLayoutChanges(canvas as unknown as fabric.Canvas, [], null)).toBe(0)
    expect(canvas.fire).not.toHaveBeenCalled()
  })
})
