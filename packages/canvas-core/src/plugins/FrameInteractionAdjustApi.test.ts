// @vitest-environment happy-dom
// FrameInteractionPlugin 공개 adjust API — 더블클릭이 없는 터치 기기의 버튼 진입(「사진 맞춤」).
// enterAdjust/exitAdjust 가 더블클릭과 같은 내부 경로(사진 evented·프레임 evented 토글)를 타는지 본다.
import { describe, it, expect, vi } from 'vitest'

vi.mock('fabric', () => ({ fabric: { Canvas: class {}, Point: class {}, util: {} } }))
vi.mock('./PhotoPrintPlugin', () => ({
  resolveFrameWindowFor: () => null,
  FRAME_INSET_PX_RUNTIME_KEY: '__a',
  FRAME_WINDOW_RUNTIME_KEY: '__b',
  PHOTO_PRINT_BLEED_PX_RUNTIME_KEY: '__c',
}))

import FrameInteractionPlugin from './FrameInteractionPlugin'

type Obj = Record<string, unknown> & { set: (p: Record<string, unknown>) => void; setCoords: () => void }
const mk = (props: Record<string, unknown>): Obj => {
  const o = { ...props } as Obj
  o.set = (p) => Object.assign(o, p)
  o.setCoords = () => {}
  return o
}

function setup() {
  const frame = mk({ id: 'frame-1', evented: true })
  const photo = mk({ id: 'photo-1', extensionType: 'fillImage', parentLayerId: 'frame-1', selectable: false, evented: false, hasControls: true })
  const empty = mk({ id: 'frame-2', evented: true })
  let active: unknown = frame
  const canvas = {
    on: vi.fn(),
    off: vi.fn(),
    getObjects: () => [frame, photo, empty],
    setActiveObject: (o: unknown) => {
      active = o
    },
    requestRenderAll: vi.fn(),
  }
  const editor = { emit: vi.fn() }
  const plugin = new FrameInteractionPlugin(canvas as never, editor as never, {} as never)
  return { plugin, frame, photo, empty, editor, getActive: () => active }
}

describe('FrameInteractionPlugin 공개 adjust API', () => {
  it('canAdjust: 사진이 채워진 틀만 true', () => {
    const { plugin, frame, empty, photo } = setup()
    expect(plugin.canAdjust(frame as never)).toBe(true)
    expect(plugin.canAdjust(empty as never)).toBe(false)
    expect(plugin.canAdjust(photo as never)).toBe(false)
    expect(plugin.canAdjust(null)).toBe(false)
  })

  it('enterAdjust → 사진 선택·조작 가능, 틀은 이벤트 끔, adjustEnter 발화', () => {
    const { plugin, frame, photo, editor, getActive } = setup()
    expect(plugin.enterAdjust(frame as never)).toBe(true)
    expect(plugin.isAdjusting()).toBe(true)
    expect(photo.evented).toBe(true)
    expect(photo.selectable).toBe(true)
    expect(frame.evented).toBe(false)
    expect(getActive()).toBe(photo)
    expect(editor.emit).toHaveBeenCalledWith('frame:adjustEnter', { frameId: 'frame-1' })
  })

  it('exitAdjust → 원상복구하고 틀을 다시 선택', () => {
    const { plugin, frame, photo, getActive } = setup()
    plugin.enterAdjust(frame as never)
    plugin.exitAdjust()
    expect(plugin.isAdjusting()).toBe(false)
    expect(photo.evented).toBe(false)
    expect(photo.selectable).toBe(false)
    expect(frame.evented).toBe(true)
    expect(getActive()).toBe(frame)
  })

  it('빈 틀은 진입하지 않는다', () => {
    const { plugin, empty } = setup()
    expect(plugin.enterAdjust(empty as never)).toBe(false)
    expect(plugin.isAdjusting()).toBe(false)
  })
})
