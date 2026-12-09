import { describe, it, expect, vi } from 'vitest'
import { bindEmptyFrameChecker } from './emptyFrameChecker'

function fakeCtx() {
  return { save: vi.fn(), restore: vi.fn(), fillRect: vi.fn(), fillStyle: '' } as unknown as CanvasRenderingContext2D & { fillRect: ReturnType<typeof vi.fn> }
}

function setup(type = 'rect', empty = true) {
  const screen = fakeCtx()
  const canvas = { contextContainer: screen, getZoom: () => 1 }
  const original = vi.fn()
  const frame = { type, width: 40, height: 20, scaleX: 1, render: original, transform: vi.fn() }
  bindEmptyFrameChecker(canvas, frame, () => empty)
  return { screen, frame, original }
}

describe('bindEmptyFrameChecker', () => {
  it('화면 컨텍스트에서 빈 틀이면 틀을 그린 뒤 체크무늬를 덧그린다', () => {
    const { screen, frame, original } = setup()
    frame.render(screen)
    expect(original).toHaveBeenCalledWith(screen)
    expect(screen.fillRect).toHaveBeenCalled()
  })

  it('내보내기 등 다른 컨텍스트에는 그리지 않는다(인쇄 무변경)', () => {
    const { frame, original } = setup()
    const other = fakeCtx()
    frame.render(other)
    expect(original).toHaveBeenCalledWith(other)
    expect(other.fillRect).not.toHaveBeenCalled()
  })

  it('채워진 틀·이미지형 틀은 그리지 않는다', () => {
    const filled = setup('rect', false)
    filled.frame.render(filled.screen)
    expect(filled.screen.fillRect).not.toHaveBeenCalled()
    const img = setup('image', true)
    img.frame.render(img.screen)
    expect(img.screen.fillRect).not.toHaveBeenCalled()
  })
})
