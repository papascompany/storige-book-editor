/**
 * 템플릿 원본 객체 레지스트리 — 「원래 배치로」가 페이지의 템플릿 원본 배치를 찾는 곳.
 *
 * 템플릿 단건 조회(/templates/:id)는 고객 토큰으로 401 이라, 공개인 템플릿셋 조회
 * (/template-sets/:id/with-templates) 응답의 templateDetails 를 templateSetsApi 가 받을 때마다 여기에 등록한다
 * (첫 로드·캘린더 디자인 바꾸기 등 모든 경로). 등록이 없으면(세션 재개 등) 템플릿셋을 한 번 조회해 채운다.
 */
import { templateSetsApi } from '@/api/template-sets'

const originals = new Map<string, unknown[]>()
const setFetches = new Map<string, Promise<void>>()

function objectsOf(canvasData: unknown): unknown[] | null {
  const first = Array.isArray(canvasData) ? canvasData[0] : canvasData
  const objects = first && typeof first === 'object' ? (first as { objects?: unknown }).objects : undefined
  return Array.isArray(objects) ? objects : null
}

/** 템플릿셋 응답의 templateDetails 를 등록한다(id 채움이 끝난 사본을 넘길 것) */
export function registerTemplateOriginals(details: ReadonlyArray<{ id?: unknown; canvasData?: unknown }> | null | undefined): void {
  if (!Array.isArray(details)) return
  for (const t of details) {
    const id = t?.id
    if (typeof id !== 'string' || !id) continue
    const objects = objectsOf(t.canvasData)
    if (objects) originals.set(id, objects)
  }
}

/** 등록된 원본(없으면 null) */
export function getTemplateOriginals(templateId: string): unknown[] | null {
  return originals.get(templateId) ?? null
}

/** 원본을 돌려준다 — 없고 templateSetId 가 있으면 그 세트를 한 번만 조회해 등록한 뒤 다시 찾는다 */
export async function loadTemplateOriginals(templateId: string, templateSetId?: string | null): Promise<unknown[] | null> {
  const hit = originals.get(templateId)
  if (hit) return hit
  if (!templateSetId) return null
  let pending = setFetches.get(templateSetId)
  if (!pending) {
    pending = templateSetsApi
      .getTemplateSetWithTemplates(templateSetId)
      .then(() => undefined)
      .catch((err) => {
        console.warn('[templateOriginals] 템플릿셋 조회 실패:', templateSetId, err)
      })
    setFetches.set(templateSetId, pending)
  }
  await pending
  return originals.get(templateId) ?? null
}

/** 테스트 전용 */
export function __resetTemplateOriginals(): void {
  originals.clear()
  setFetches.clear()
}
