// @vitest-environment happy-dom
// 사진인화 사진틀 「사진 삭제」 회귀(2026-12-10 운영 결함) — 실제 fabric 캔버스 + LockPlugin·FrameInteraction·ObjectPlugin.
//
// 틀에 lock* 만 켜고 movable:false 가 없으면 LockPlugin.getLockInfo 가 레거시 잠금으로 판정해 handleSelection 이
// (관리자가 아닌) 선택을 즉시 해제한다. 사진 편집을 끝내며 틀을 다시 고른 뒤 확인하면 del() 이 지울 대상을 못 찾았다.
// movable:false 는 「위치 고정이지만 잠금은 아님」 — 선택이 유지되고 사진만 지워진다.
import { describe, it, expect } from 'vitest'
import { fabric } from 'fabric'
import FrameInteractionPlugin from './FrameInteractionPlugin'
import ObjectPlugin from './ObjectPlugin'
import LockPlugin from './LockPlugin'

type AnyObj = fabric.Object & Record<string, unknown>

function setup(frameFlags: Record<string, unknown>) {
  const canvas = new fabric.Canvas(document.createElement('canvas'), { width: 400, height: 400, renderOnAddRemove: false })
  const c = canvas as unknown as Record<string, unknown>
  // happy-dom 에는 2D 컨텍스트가 없어 그리기를 끈다(선택·객체 상태만 본다)
  c.requestRenderAll = () => canvas
  c.renderAll = () => canvas
  c.offHistory = () => {}
  c.onHistory = () => {}
  const frame = new fabric.Rect({ left: 100, top: 100, width: 100, height: 150 }) as AnyObj
  Object.assign(frame, {
    id: 'f1',
    extensionType: 'frame',
    __keepFrame: true,
    lockMovementX: true,
    lockMovementY: true,
    lockScalingX: true,
    lockScalingY: true,
    lockRotation: true,
    hasControls: false,
    ...frameFlags,
  })
  const photo = new fabric.Rect({ left: 80, top: 80, width: 200, height: 200, selectable: false, evented: false }) as AnyObj
  Object.assign(photo, { id: 'p1', extensionType: 'fillImage', parentLayerId: 'f1' })
  photo.clipPath = new fabric.Rect({ left: 100, top: 100, width: 100, height: 150, absolutePositioned: true })
  canvas.add(frame, photo)
  const editor = { emit: () => {}, on: () => {}, getPlugin: () => undefined }
  new LockPlugin(canvas as never, editor as never, {} as never)
  const fip = new FrameInteractionPlugin(canvas as never, editor as never, {} as never)
  const op = new ObjectPlugin(canvas as never, editor as never, {} as never) as unknown as { del: (o?: unknown) => void }
  return { canvas, frame, fip, op }
}

describe('사진인화 사진틀 사진 삭제 — LockPlugin 상호작용', () => {
  it('movable:false 면 편집 종료 뒤 틀 선택이 유지되고 사진만 지워진다', () => {
    const { canvas, frame, fip, op } = setup({ movable: false })
    expect(fip.enterAdjust(frame)).toBe(true)
    fip.exitAdjust()
    expect(canvas.getActiveObjects().map((o) => (o as AnyObj).id)).toEqual(['f1'])
    op.del()
    expect(canvas.getObjects().map((o) => (o as AnyObj).id)).toEqual(['f1'])
  })

  it('(원인 기록) movable 없이 lock* 만이면 틀 선택이 즉시 풀린다', () => {
    const { canvas, frame, fip } = setup({})
    fip.enterAdjust(frame)
    fip.exitAdjust()
    expect(canvas.getActiveObjects()).toEqual([])
  })
})
