import { useCallback, useState, useMemo } from 'react'
import { useAppStore } from '@/stores/useAppStore'
import { useSettingsStore } from '@/stores/useSettingsStore'
import { ServicePlugin, core } from '@storige/canvas-core'
import { designsApi, storageApi } from '@/api'

// Fabric.js 타입 (런타임에 로드됨)
 
type FabricObject = any

// 타입 정의
interface UploadResult {
  thumbnailUrl: string
  jsonUrl: string
}

interface SaveData {
  jsonDataArray: string[]
  workState: {
    name: string
    productId?: string
    sizeNo: string
    totalPage: number
    settings: unknown
    createdAt: string
    canvases: string[]
  }
  baseFileName: string
}

// 에러 타입 가드
const isError = (error: unknown): error is Error => {
  return error instanceof Error
}

export interface UseWorkSaveReturn {
  saving: boolean
  workId: string
  currentWorkState: {
    name: string
    productId?: string
    sizeNo: string
    totalPage: number
    settings: unknown
    createdAt: string
    canvases: string[]
  }
  saveWorkForAdmin: () => Promise<void>
}

/**
 * Work Save Hook
 * 작업 저장 및 로드를 위한 React Hook
 * REST API 사용
 */
export function useWorkSave(): UseWorkSaveReturn {
  // 로컬 상태
  const [saving, setSaving] = useState(false)
  const [workId, setWorkId] = useState('')

  // Zustand 스토어
  const canvas = useAppStore((state) => state.canvas)
  const editor = useAppStore((state) => state.editor)
  const allCanvas = useAppStore((state) => state.allCanvas)
  const allEditors = useAppStore((state) => state.allEditors)

  const currentSettings = useSettingsStore((state) => state.currentSettings)
  const artwork = useSettingsStore((state) => state.artwork)

  // 현재 작업 상태
  const currentWorkState = useMemo(() => ({
    name: artwork.name || '새 작업',
    productId: artwork.product?.id,
    sizeNo: String(artwork.sizeInfo?.sizeno || ''),
    totalPage: allCanvas.length,
    settings: currentSettings,
    createdAt: new Date().toISOString(),
    canvases: [] as string[]
  }), [artwork, allCanvas.length, currentSettings])

  /**
   * 단일 캔버스 데이터 가져오기
   */
  const getCanvasData = useCallback(async (index: number): Promise<string> => {
    try {
      const canvasItem = allCanvas[index]
      const editorItem = allEditors[index]

      if (!canvasItem || !editorItem) {
        throw new Error(`캔버스 ${index + 1}을 찾을 수 없습니다`)
      }

      const plugin = editorItem.getPlugin('ServicePlugin') as ServicePlugin
      if (!plugin) {
        throw new Error('서비스 플러그인을 찾을 수 없습니다')
      }

      return await plugin.saveJSON()
    } catch (error) {
      console.error(`캔버스 ${index + 1} 데이터 저장 실패:`, error)
      const errorMessage = isError(error) ? error.message : '알 수 없는 오류'
      throw new Error(`캔버스 ${index + 1} 데이터 저장 실패: ${errorMessage}`)
    }
  }, [allCanvas, allEditors])

  /**
   * 모든 캔버스 데이터 가져오기
   */
  const getAllCanvasData = useCallback(async (): Promise<string[]> => {
    const canvasDataPromises = allCanvas.map((_, index) => getCanvasData(index))
    return Promise.all(canvasDataPromises)
  }, [allCanvas, getCanvasData])

  /**
   * 썸네일 생성
   */
  const generateThumbnail = useCallback(async (): Promise<string> => {
    if (!canvas || !editor) return ''

    const workspace = canvas.getObjects().find((obj: FabricObject) => obj.id === 'workspace')
    if (!workspace) return ''

    try {
      const templateBackground = canvas.getObjects().find((obj: FabricObject) => obj.id === 'template-background')
      const cutlineTemplate = canvas.getObjects().find((obj: FabricObject) => obj.id === 'cutline-template')
      const background = (
        templateBackground?.type?.toLowerCase() === 'group'
          ? templateBackground.getObjects()[0]
          : templateBackground
      )?.fill

      // 제외할 객체 ID 목록
      const excludeIds = new Set([
        'cutline-template',
        'cut-border',
        'safe-zone-border',
        'page-outline',
        'center-guideline-h',
        'center-guideline-v'
      ])

      // core API를 사용하여 캔버스 JSON 생성
      const canvasJson = core.toJSON(canvas, ['id', 'extensionType', 'selectable', 'evented'])

      // core API를 사용하여 임시 캔버스 생성
      const tempCanvas = core.createTempCanvas({
        width: canvas.width || 800,
        height: canvas.height || 600
      })
      tempCanvas.setViewportTransform([1, 0, 0, 1, 0, 0])

      // core API를 사용하여 JSON 로드
      await core.loadFromJSON(tempCanvas, canvasJson)

      const objectsToRemove: FabricObject[] = []
      tempCanvas.getObjects().forEach((obj: FabricObject) => {
        if (
          excludeIds.has(obj.id) ||
          obj.extensionType === 'printguide' ||
          obj.extensionType === 'guideline' ||
          obj.extensionType === 'moldIcon' ||
          obj.type === 'GuideLine'
        ) {
          objectsToRemove.push(obj)
        }
      })

      objectsToRemove.forEach((obj: FabricObject) => tempCanvas.remove(obj))

      if (cutlineTemplate && workspace.extensionType !== 'clipping' && cutlineTemplate.type !== 'group') {
        // core API를 사용하여 객체 복제
        const cutlineClone = core.cloneObject(cutlineTemplate)
        cutlineClone.set({
          fill: background || 'white',
          stroke: background || 'white',
          absolutePositioned: true
        })
        tempCanvas.clipPath = cutlineClone
      }

      tempCanvas.renderAll()

      const tempWorkspace = tempCanvas.getObjects().find((obj: FabricObject) => obj.id === 'workspace')
      let dataURL: string

      if (tempWorkspace) {
        const bound = tempWorkspace.getBoundingRect(true)
        dataURL = tempCanvas.toDataURL({
          format: 'png',
          quality: 0.8,
          multiplier: 1,
          left: bound.left,
          top: bound.top,
          width: bound.width,
          height: bound.height
        })
      } else {
        dataURL = tempCanvas.toDataURL({
          format: 'png',
          quality: 0.8,
          multiplier: 1
        })
      }

      tempCanvas.dispose()
      return dataURL
    } catch (error) {
      console.error('썸네일 생성 실패:', error)
      return ''
    }
  }, [canvas, editor])

  /**
   * 저장 데이터 준비
   */
  const prepareSaveData = useCallback(async (): Promise<SaveData> => {
    const jsonDataArray = await getAllCanvasData()
    const workState = { ...currentWorkState, canvases: jsonDataArray }

    const timestamp = new Date().getTime()
    const baseFileName = `${workState.name.replace(/[^a-zA-Z0-9가-힣]/g, '_')}_${timestamp}`

    return {
      jsonDataArray,
      workState,
      baseFileName
    }
  }, [getAllCanvasData, currentWorkState])

  /**
   * 파일 업로드 (REST API 사용)
   */
  const uploadFiles = useCallback(async (saveData: SaveData): Promise<UploadResult> => {
    const { jsonDataArray, baseFileName } = saveData

    // JSON 데이터 업로드
    const jsonBlob = new Blob([JSON.stringify(jsonDataArray)], { type: 'application/json' })
    const jsonFileName = `${baseFileName}.json`
    const jsonResult = await storageApi.uploadDesign(jsonBlob, jsonFileName)
    const jsonUrl = jsonResult.data?.url || ''

    // 썸네일 생성 및 업로드
    const thumbnailDataURL = await generateThumbnail()
    let thumbnailUrl = ''

    if (thumbnailDataURL) {
      const response = await fetch(thumbnailDataURL)
      const thumbnailBlob = await response.blob()
      const thumbnailFileName = `${baseFileName}_thumbnail.png`
      const thumbnailResult = await storageApi.uploadDesign(thumbnailBlob, thumbnailFileName)
      thumbnailUrl = thumbnailResult.data?.url || ''
    }

    return { thumbnailUrl, jsonUrl }
  }, [generateThumbnail])

  /**
   * 관리자용 작업 저장
   * 콘텐츠 편집 모드에서 사용 (template, background, element, frame, image)
   */
  const saveWorkForAdmin = useCallback(async (): Promise<void> => {
    if (saving) {
      console.warn('저장 중입니다. 잠시만 기다려주세요.')
      throw new Error('이미 저장 중입니다')
    }

    try {
      setSaving(true)
      console.log('관리자 작업을 저장하는 중입니다...')

      const saveData = await prepareSaveData()

      // 파일 업로드
      const { thumbnailUrl, jsonUrl } = await uploadFiles(saveData)
      console.log('파일 업로드 완료:', { thumbnailUrl, jsonUrl })

      // 기존 workId가 있으면 업데이트
      if (workId) {
        const updateResult = await designsApi.updateDesign(workId, {
          name: saveData.workState.name,
          imageUrl: thumbnailUrl || undefined,
          mediaUrl: jsonUrl,
          metadata: {
            isAdmin: true,
            productId: saveData.workState.productId,
            sizeNo: saveData.workState.sizeNo,
            totalPage: saveData.workState.totalPage,
            settings: saveData.workState.settings as Record<string, unknown>,
          },
        })

        if (!updateResult.success) {
          throw new Error(updateResult.error?.message || '디자인 업데이트 실패')
        }

        console.log('관리자 디자인 업데이트 완료:', updateResult.data?.id)
      } else {
        // 새 디자인 생성 (관리자 메타데이터 포함)
        const createResult = await designsApi.createDesign({
          name: saveData.workState.name,
          imageUrl: thumbnailUrl || undefined,
          mediaUrl: jsonUrl,
          metadata: {
            isAdmin: true,
            productId: saveData.workState.productId,
            sizeNo: saveData.workState.sizeNo,
            totalPage: saveData.workState.totalPage,
            settings: saveData.workState.settings as Record<string, unknown>,
          },
        })

        if (!createResult.success || !createResult.data) {
          throw new Error(createResult.error?.message || '관리자 디자인 생성 실패')
        }

        const newWorkId = createResult.data.id
        if (newWorkId) {
          setWorkId(newWorkId)
        }
        console.log('관리자 디자인 생성 완료:', newWorkId)
      }

      console.log('관리자 작업이 성공적으로 저장되었습니다')
      localStorage.setItem('lastSavedTimestamp', new Date().toISOString())
    } catch (error) {
      console.error('관리자 작업 저장 오류:', error)
      const errorMessage = isError(error) ? error.message : '알 수 없는 오류'
      throw new Error(`관리자 작업 저장에 실패했습니다: ${errorMessage}`)
    } finally {
      setSaving(false)
    }
  }, [saving, prepareSaveData, uploadFiles, workId])

  return {
    saving,
    workId,
    currentWorkState,
    saveWorkForAdmin,
  }
}
