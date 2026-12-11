// @vitest-environment happy-dom
// 확인 창은 한 화면에 하나만(2026-12-10) — App 과 EmbeddedEditor 가 각각 마운트해도 창이 두 개 뜨지 않는다.
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, act, cleanup } from '@testing-library/react'
import { ObjectDeleteConfirm } from './ObjectDeleteConfirm'
import { useAppStore } from '@/stores/useAppStore'

afterEach(() => {
  cleanup()
  act(() => useAppStore.setState({ deleteConfirmOpen: false } as never))
})

describe('ObjectDeleteConfirm 단일 인스턴스', () => {
  it('두 개 마운트해도 확인 창은 하나', () => {
    render(
      <>
        <ObjectDeleteConfirm />
        <ObjectDeleteConfirm />
      </>,
    )
    act(() => useAppStore.setState({ deleteConfirmOpen: true, deleteConfirmCount: 1, deleteConfirmPhotoOnly: true } as never))
    expect(screen.getAllByText('사진 삭제')).toHaveLength(1)
  })

  it('먼저 마운트된 것이 내려가면 남은 하나가 창을 맡는다', () => {
    const first = render(<ObjectDeleteConfirm />)
    render(<ObjectDeleteConfirm />)
    first.unmount()
    act(() => useAppStore.setState({ deleteConfirmOpen: true, deleteConfirmCount: 1, deleteConfirmPhotoOnly: false } as never))
    expect(screen.getAllByText('객체 삭제')).toHaveLength(1)
  })
})
