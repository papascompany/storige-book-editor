// @vitest-environment happy-dom
// 사진인화 사진틀(__keepFrame, 2026-12-09) — 삭제는 사진만, 틀은 남김 · 복제 차단.
import { describe, it, expect, vi } from 'vitest'

vi.mock('fabric', () => ({ fabric: {} }))
vi.mock('../utils/render', () => ({ RenderOptimizer: { queueRender: vi.fn() } }))

import ObjectPlugin from './ObjectPlugin'
import CopyPlugin from './CopyPlugin'

type Obj = Record<string, unknown> & { id?: string; extensionType?: string }

function setup(objects: Obj[], active: Obj[], options: Record<string, unknown> = {}) {
  const all = [...objects]
  const canvas = {
    on: vi.fn(),
    offHistory: vi.fn(),
    onHistory: vi.fn(),
    getActiveObjects: () => active,
    getObjects: () => all,
    remove: vi.fn((...items: Obj[]) => {
      for (const it of items) {
        const i = all.indexOf(it)
        if (i >= 0) all.splice(i, 1)
      }
    }),
    discardActiveObject: vi.fn(),
    requestRenderAll: vi.fn(),
  }
  const plugin = new (ObjectPlugin as unknown as new (c: unknown, e: unknown, o: unknown) => { del: (o?: unknown) => void })(
    canvas,
    { emit: vi.fn() },
    options,
  )
  return { canvas, plugin, all }
}

describe('ObjectPlugin.del — __keepFrame', () => {
  it('채워진 사진틀을 지우면 사진만 지우고 틀은 남긴다', () => {
    const frame: Obj = { id: 'f1', extensionType: 'frame', __keepFrame: true, fillImage: {} }
    const fill: Obj = { id: 'img', extensionType: 'fillImage', parentLayerId: 'f1', clipPath: {} }
    const { plugin, all } = setup([frame, fill], [frame])
    plugin.del()
    expect(all).toContain(frame)
    expect(all).not.toContain(fill)
    expect(frame.fillImage).toBeNull()
  })

  it('표시 없는 틀은 종전대로 틀과 사진을 함께 지운다', () => {
    const frame: Obj = { id: 'f1', extensionType: 'frame' }
    const fill: Obj = { id: 'img', extensionType: 'fillImage', parentLayerId: 'f1' }
    const { plugin, all } = setup([frame, fill], [frame])
    plugin.del()
    expect(all).toEqual([])
  })

  it('editMode(템플릿 편집)에서는 표시가 있어도 틀까지 지운다', () => {
    const frame: Obj = { id: 'f1', extensionType: 'frame', __keepFrame: true }
    const { plugin, all } = setup([frame], [frame], { editMode: true })
    plugin.del()
    expect(all).toEqual([])
  })
})

describe('CopyPlugin.isCloneProtected — __keepFrame', () => {
  const copy = (editMode: boolean) =>
    new (CopyPlugin as unknown as new (c: unknown, e: unknown, o: unknown) => { isCloneProtected: (o: unknown) => boolean })(
      { on: vi.fn() },
      { emit: vi.fn() },
      { editMode },
    )

  it('고객 화면에서는 사진인화 사진틀 복제를 막고, editMode 는 허용한다', () => {
    expect(copy(false).isCloneProtected({ __keepFrame: true })).toBe(true)
    expect(copy(false).isCloneProtected({})).toBe(false)
    expect(copy(true).isCloneProtected({ __keepFrame: true })).toBe(false)
  })
})
