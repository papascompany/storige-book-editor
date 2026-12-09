import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { ProductProfile } from '@storige/types'

const client = vi.hoisted(() => ({ patch: vi.fn() }))
const storage = vi.hoisted(() => ({ uploadFilePublic: vi.fn() }))
vi.mock('./client', () => ({
  apiClient: { patch: (...a: unknown[]) => client.patch(...(a as [])) },
}))
vi.mock('./storage', () => ({
  storageApi: { uploadFilePublic: (...a: unknown[]) => storage.uploadFilePublic(...(a as [])) },
}))

import { editSessionsApi, CanvasImageUploadError } from './edit-sessions'
import { useSettingsStore } from '../stores/useSettingsStore'
import { resetExternalizeCacheForTests } from '../utils/externalizeDataImages'

const PNG = 'data:image/png;base64,' + btoa('png-bytes')
const profile = { version: 1, kind: 'photo-print' } as unknown as ProductProfile

/** 저장 직전 base64 → 업로드 URL 교체(2026-12-09) — 상품 프로파일 세트만, update·updateGuest 공통 */
describe('editSessionsApi.update/updateGuest — 저장 본문 data URL 교체', () => {
  beforeEach(() => {
    client.patch.mockReset().mockResolvedValue({ data: { id: 's1' } })
    storage.uploadFilePublic.mockReset().mockResolvedValue({ url: '/storage/uploads/x.png' })
    resetExternalizeCacheForTests()
    useSettingsStore.getState().setProductProfile(null)
  })

  it('프로파일 없는 세트는 본문을 그대로 보낸다(종전과 같음)', async () => {
    const payload = { canvasData: [{ objects: [{ type: 'image', src: PNG }] }], status: 'editing' as const }
    await editSessionsApi.update('s1', payload)
    expect(storage.uploadFilePublic).not.toHaveBeenCalled()
    expect(client.patch).toHaveBeenCalledWith('/edit-sessions/s1', payload)
  })

  it('프로파일 세트는 data URL 을 업로드 URL 로 바꿔 보낸다', async () => {
    useSettingsStore.getState().setProductProfile(profile)
    await editSessionsApi.update('s1', { canvasData: [{ objects: [{ type: 'image', src: PNG }] }] })
    expect(storage.uploadFilePublic).toHaveBeenCalledTimes(1)
    const body = client.patch.mock.calls[0][1] as { canvasData: Array<{ objects: Array<{ src: string }> }> }
    expect(body.canvasData[0].objects[0].src).toMatch(/^https?:\/\/.+\/storage\/uploads\/x\.png$/)
    expect(JSON.stringify(body)).not.toContain('data:image/')
  })

  it('게스트 저장도 같은 규칙', async () => {
    useSettingsStore.getState().setProductProfile(profile)
    await editSessionsApi.updateGuest('s1', 'gt', { canvasData: { objects: [{ type: 'image', src: PNG }] } })
    const body = client.patch.mock.calls[0][1] as { canvasData: { objects: Array<{ src: string }> } }
    expect(body.canvasData.objects[0].src).not.toContain('data:')
  })

  it('업로드에 실패하면 PATCH 를 보내지 않고 CanvasImageUploadError 로 실패한다', async () => {
    useSettingsStore.getState().setProductProfile(profile)
    storage.uploadFilePublic.mockRejectedValue(new Error('offline'))
    await expect(
      editSessionsApi.update('s1', { canvasData: [{ objects: [{ type: 'image', src: PNG }] }] }),
    ).rejects.toBeInstanceOf(CanvasImageUploadError)
    expect(client.patch).not.toHaveBeenCalled()
  })

  it('canvasData 가 없는 본문(metadata 만)은 그대로 보낸다', async () => {
    useSettingsStore.getState().setProductProfile(profile)
    const payload = { metadata: { a: 1 } } as never
    await editSessionsApi.update('s1', payload)
    expect(storage.uploadFilePublic).not.toHaveBeenCalled()
    expect(client.patch).toHaveBeenCalledWith('/edit-sessions/s1', payload)
  })
})
