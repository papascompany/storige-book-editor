import { useEffect, useState, useCallback, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Button, message, Modal, Form, Input, Select, InputNumber, Space, Spin, Switch, Divider, Radio } from 'antd';
import { ArrowLeftOutlined } from '@ant-design/icons';
import { useAuthStore } from '../../stores/authStore';
import { templatesApi } from '../../api/templates';
import { computeSpreadDimensions, normalizeSpreadSpec, type SpreadConversionMode } from '@storige/types';
import { FormatPresetSelect } from '../../components/FormatPresetSelect';
import type { FormatPresetApplyPayload } from '../../components/FormatPresetSelect';
import { workSize } from '../../components/formatPresetHelpers';

const { Option } = Select;

// 템플릿 타입 (endpaper = 면지)
type TemplateType = 'wing' | 'cover' | 'spine' | 'page' | 'spread' | 'endpaper';

// PostMessage 이벤트 타입
interface TemplateEditorMessage {
  type: 'TEMPLATE_SAVED' | 'TEMPLATE_CLOSED' | 'TEMPLATE_READY';
  payload?: {
    templateId?: string;
    success?: boolean;
    error?: string;
  };
}

// 템플릿 설정 폼 타입
interface TemplateConfig {
  name: string;
  type: TemplateType;
  width: number;
  height: number;
}

// 칸: 표지 / 내지펼침면. 표지 구조(펼침면 vs 3분할)는 conversionMode.
type SpreadRegionScope = 'cover' | 'inner';

interface SpreadMinimalConfig {
  regionScope?: SpreadRegionScope;
  /** 표지 칸일 때. flat-spread=표지펼침면(책등 고정), full=표지3분할(책등 가변) */
  conversionMode?: SpreadConversionMode;
  coverWidthMm: number;
  coverHeightMm: number;
  wingEnabled: boolean;
  wingWidthMm: number;
  initialSpineWidthMm?: number;
  // --- inner (regionScope==='inner') ---
  pageWidthMm?: number;
  pageHeightMm?: number;
  gutterMm?: number;
  cutSizeMm?: number;
  safeSizeMm?: number;
  dpi?: number;
}

// 에디터 URL
const EDITOR_URL = import.meta.env.VITE_EDITOR_URL || 'http://localhost:3000';

export const TemplateEditor = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const { accessToken } = useAuthStore();

  // URL에서 templateId 가져오기 (편집 모드)
  const templateId = searchParams.get('id');

  // 상태
  const [configModalVisible, setConfigModalVisible] = useState(!templateId);
  const [spreadConfigModalVisible, setSpreadConfigModalVisible] = useState(false);
  const [editorLoading, setEditorLoading] = useState(true);
  const [editorReady, setEditorReady] = useState(false);
  const [templateConfig, setTemplateConfig] = useState<TemplateConfig | null>(null);
  const [spreadConfig, setSpreadConfig] = useState<SpreadMinimalConfig | null>(null);
  const [selectedType, setSelectedType] = useState<TemplateType>('page');
  // 편집 모드(?id=)에서 템플릿 로딩 완료 여부(신규 모드는 모달이 채우므로 즉시 true)
  const [editTemplateLoaded, setEditTemplateLoaded] = useState(!templateId);
  // 판형 프리셋 선택(방향 적용 재단 + 도련) — 값 복사 주입 정본(presetId 저장 금지).
  // spread 타입은 1차 모달에서 보관했다가 2차 스프레드 모달의 '프리셋 적용' 버튼이 사용한다.
  const [presetSelection, setPresetSelection] = useState<FormatPresetApplyPayload | null>(null);
  // 치수 기준 — 'trim'(재단, 기본) / 'work'(작업 = 재단 + 2×도련). 비-spread width/height 주입에만 적용.
  const [dimensionBasis, setDimensionBasis] = useState<'trim' | 'work'>('trim');

  // 편집 모드: 템플릿을 조회해 templateConfig/spreadConfig 를 채운다.
  // (이게 없으면 spread 템플릿을 id로 열 때 mode=spread/spec 이 전달되지 않아
  //  임베디드 편집기가 기본 page 로 렌더 → 가져온 표지가 어긋나 보이던 버그)
  useEffect(() => {
    if (!templateId) return;
    let cancelled = false;
    templatesApi
      .getById(templateId)
      .then((tpl) => {
        if (cancelled) return;
        setTemplateConfig({
          name: tpl.name,
          type: tpl.type as TemplateType,
          width: tpl.width,
          height: tpl.height,
        });
        const sc = tpl.spreadConfig;
        if (tpl.type === 'spread' && sc) {
          // regionScope 미존재 = 'cover'로 폴백(레거시 호환)
          const regionScope: SpreadRegionScope = sc.regionScope === 'inner' ? 'inner' : 'cover';
          if (regionScope === 'inner' && sc.innerSpec) {
            // 포토북 내지 펼침면: innerSpec 필드 prefill
            const is = sc.innerSpec;
            setSpreadConfig({
              regionScope: 'inner',
              // cover 필드는 폼 복원용 기본값(inner 분기에서는 미사용)
              coverWidthMm: is.pageWidthMm,
              coverHeightMm: is.pageHeightMm,
              wingEnabled: false,
              wingWidthMm: 0,
              pageWidthMm: is.pageWidthMm,
              pageHeightMm: is.pageHeightMm,
              gutterMm: is.gutterMm,
              cutSizeMm: is.cutSizeMm,
              safeSizeMm: is.safeSizeMm,
              dpi: is.dpi,
            });
          } else if (sc.spec) {
            // 표지(cover): 기존 동작 그대로
            const spec = sc.spec;
            setSpreadConfig({
              regionScope: 'cover',
              conversionMode: sc.conversionMode === 'flat-spread' ? 'flat-spread' : (sc.conversionMode === 'flat-spine' ? 'flat-spine' : 'full'),
              coverWidthMm: spec.coverWidthMm,
              coverHeightMm: spec.coverHeightMm,
              wingEnabled: spec.wingEnabled ?? (spec.wingWidthMm ?? 0) > 0,
              wingWidthMm: spec.wingWidthMm ?? 0,
              initialSpineWidthMm: spec.spineWidthMm,
            });
          }
        }
      })
      .catch((e) => {
        console.error('템플릿 로드 실패(편집 모드):', e);
        message.error('템플릿 정보를 불러오지 못했습니다. 기본 모드로 엽니다.');
      })
      .finally(() => {
        if (!cancelled) setEditTemplateLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [templateId]);

  // 폼 인스턴스
  const [form] = Form.useForm();
  const [spreadForm] = Form.useForm();
  // 단면 유형의 현재 치수 — 프리셋 방향 토글이 폼 방향을 따르게 한다.
  // spread 는 이 모달에 치수 칸이 없고(2차 모달에서 정함) 가로가 긴 것이 방향을 뜻하지 않으므로 넘기지 않는다.
  const watchedWidthMm = Form.useWatch<number | undefined>('width', form);
  const watchedHeightMm = Form.useWatch<number | undefined>('height', form);
  const presetSizeMm = selectedType === 'spread'
    ? { width: undefined, height: undefined }
    : { width: watchedWidthMm, height: watchedHeightMm };

  // 프리셋 → 1차 모달 width/height 주입 (spread 는 필드 자체가 없으므로 스킵 — 2차 모달에서 적용)
  const injectPresetIntoForm = (preset: FormatPresetApplyPayload, basis: 'trim' | 'work') => {
    if (form.getFieldValue('type') === 'spread') return;
    const dims =
      basis === 'work'
        ? workSize(preset.trimW, preset.trimH, preset.bleedMm)
        : { widthMm: preset.trimW, heightMm: preset.trimH };
    form.setFieldsValue({ width: dims.widthMm, height: dims.heightMm });
  };

  // iframe으로 보낼 URL 생성
  const getEditorUrl = useCallback((config?: TemplateConfig, spread?: SpreadMinimalConfig) => {
    const params = new URLSearchParams();

    if (templateId) {
      params.set('templateId', templateId);
    }

    if (config) {
      params.set('name', config.name);
      params.set('type', config.type);

      if (config.type === 'spread' && spread) {
        // spread일 때는 width/height를 URL에 넣지 않음 (spec이 권위)
        params.set('mode', 'spread');
        if (spread.regionScope === 'inner') {
          // 포토북 내지 펼침면(2-up): 편집기가 이 spec 으로 미리보기·저장.
          // 저장될 spreadConfig 형태:
          //   { version:1, regionScope:'inner',
          //     innerSpec:{pageWidthMm,pageHeightMm,gutterMm,cutSizeMm,safeSizeMm,dpi},
          //     regions:[], totalWidthMm: pageWidthMm*2, totalHeightMm: pageHeightMm }
          const pageWidthMm = spread.pageWidthMm ?? 210;
          const pageHeightMm = spread.pageHeightMm ?? 297;
          params.set(
            'spec',
            JSON.stringify({
              version: 1,
              regionScope: 'inner',
              innerSpec: {
                pageWidthMm,
                pageHeightMm,
                gutterMm: spread.gutterMm ?? 10,
                cutSizeMm: spread.cutSizeMm ?? 3,
                safeSizeMm: spread.safeSizeMm ?? 5,
                dpi: spread.dpi ?? 150,
              },
              regions: [],
              totalWidthMm: pageWidthMm * 2,
              totalHeightMm: pageHeightMm,
            })
          );
        } else {
          // 표지(cover): 기존 동작 그대로(byte-identical).
          // regionScope/inner 필드를 제거해 레거시와 동일한 cover 전용 minimal spec 만 직렬화.
          const coverSpec: SpreadMinimalConfig = {
            coverWidthMm: spread.coverWidthMm,
            coverHeightMm: spread.coverHeightMm,
            wingEnabled: spread.wingEnabled,
            wingWidthMm: spread.wingWidthMm,
            initialSpineWidthMm: spread.initialSpineWidthMm,
            conversionMode: spread.conversionMode === 'flat-spread' ? 'flat-spread' : 'full',
          };
          params.set('spec', JSON.stringify(coverSpec));
        }
      } else {
        // 일반 타입은 width/height 전달
        params.set('width', config.width.toString());
        params.set('height', config.height.toString());
      }
    }

    if (accessToken) {
      params.set('token', accessToken);
    }

    return `${EDITOR_URL}/template?${params.toString()}`;
  }, [templateId, accessToken]);

  // PostMessage 핸들러
  useEffect(() => {
    const handleMessage = (event: MessageEvent<TemplateEditorMessage>) => {
      // 에디터 origin 확인
      // 상대 경로인 경우 현재 origin과 비교, 절대 URL인 경우 해당 host와 비교
      const isValidOrigin = (() => {
        if (event.origin.includes('localhost:3000')) return true;
        if (EDITOR_URL.startsWith('/')) {
          // 상대 경로: 같은 origin에서 로드됨
          return event.origin === window.location.origin;
        }
        try {
          return event.origin.includes(new URL(EDITOR_URL).host);
        } catch {
          return false;
        }
      })();

      if (!isValidOrigin) {
        return;
      }

      const { type, payload } = event.data;

      switch (type) {
        case 'TEMPLATE_READY':
          console.log('[TemplateEditor] Editor ready');
          setEditorLoading(false);
          setEditorReady(true);
          break;

        case 'TEMPLATE_SAVED':
          if (payload?.success) {
            message.success('템플릿이 저장되었습니다.');
            // 템플릿 목록 캐시 무효화
            queryClient.invalidateQueries({ queryKey: ['templates'] });
            navigate('/templates');
          } else {
            message.error(payload?.error || '템플릿 저장에 실패했습니다.');
          }
          break;

        case 'TEMPLATE_CLOSED':
          // 템플릿 목록 캐시 무효화 (변경사항이 있을 수 있음)
          queryClient.invalidateQueries({ queryKey: ['templates'] });
          navigate('/templates');
          break;

        default:
          break;
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [navigate, queryClient]);

  // 설정 모달 확인
  const handleConfigSubmit = async () => {
    try {
      const values = await form.validateFields();

      // spread 타입인 경우 추가 설정 모달 표시
      if (values.type === 'spread') {
        setTemplateConfig(values);
        setConfigModalVisible(false);
        setSpreadConfigModalVisible(true);
        spreadForm.setFieldsValue({
          coverStructure:
            spreadConfig?.conversionMode === 'flat-spread' ? 'fixed-spread' : 'split-variable',
        });
      } else {
        setTemplateConfig(values);
        setConfigModalVisible(false);
      }
    } catch (error) {
      console.error('Form validation failed:', error);
    }
  };

  // 스프레드 설정 모달 확인
  const handleSpreadConfigSubmit = async () => {
    try {
      const values = await spreadForm.validateFields();
      const regionScope: SpreadRegionScope = values.regionScope === 'inner' ? 'inner' : 'cover';
      if (regionScope === 'inner') {
        // 포토북 내지 펼침면(2-up): inner 필드만 권위.
        // getEditorUrl 이 regionScope==='inner' 분기에서 innerSpec/totals 를 구성한다.
        setSpreadConfig({
          regionScope: 'inner',
          // cover 필드는 타입 만족용(폼 initialValues 보존값) — inner 경로에서는 미사용
          coverWidthMm: values.pageWidthMm,
          coverHeightMm: values.pageHeightMm,
          wingEnabled: false,
          wingWidthMm: 0,
          pageWidthMm: values.pageWidthMm,
          pageHeightMm: values.pageHeightMm,
          gutterMm: values.gutterMm,
          cutSizeMm: values.cutSizeMm,
          safeSizeMm: values.safeSizeMm,
          dpi: values.dpi,
        });
      } else {
        // 표지(cover): 기존 동작 그대로(byte-identical) — cover 전용 minimal config.
        setSpreadConfig({
          regionScope: 'cover',
          conversionMode: values.coverStructure === 'fixed-spread' ? 'flat-spread' : 'full',
          coverWidthMm: values.coverWidthMm,
          coverHeightMm: values.coverHeightMm,
          wingEnabled: values.wingEnabled,
          wingWidthMm: values.wingWidthMm,
          initialSpineWidthMm: values.initialSpineWidthMm,
        });
      }
      setSpreadConfigModalVisible(false);
    } catch (error) {
      console.error('Spread form validation failed:', error);
    }
  };

  // 스프레드 설정 모달 취소
  const handleSpreadConfigCancel = () => {
    setSpreadConfigModalVisible(false);
    setConfigModalVisible(true); // 다시 기본 설정 모달로
  };

  // 설정 모달 취소
  const handleConfigCancel = () => {
    navigate('/templates');
  };

  // 뒤로가기
  const handleBack = () => {
    Modal.confirm({
      title: '에디터를 닫으시겠습니까?',
      content: '저장하지 않은 변경사항은 사라집니다.',
      okText: '닫기',
      cancelText: '취소',
      onOk: () => navigate('/templates'),
    });
  };

  return (
    <div style={{ height: '100vh', display: 'flex', flexDirection: 'column' }}>
      {/* 헤더 */}
      <div
        style={{
          height: 48,
          padding: '0 16px',
          display: 'flex',
          alignItems: 'center',
          borderBottom: '1px solid #f0f0f0',
          background: '#fff',
        }}
      >
        <Button
          type="text"
          icon={<ArrowLeftOutlined />}
          onClick={handleBack}
          style={{ marginRight: 16 }}
        >
          템플릿 목록
        </Button>
        <span style={{ fontWeight: 500 }}>
          {templateId ? '템플릿 편집' : '새 템플릿 생성'}
        </span>
        {templateConfig && (
          <span style={{ marginLeft: 16, color: '#888' }}>
            {templateConfig.type === 'spread'
              ? (spreadConfig ? (() => {
                  if (spreadConfig.regionScope === 'inner') {
                    const pw = spreadConfig.pageWidthMm ?? 210;
                    const ph = spreadConfig.pageHeightMm ?? 297;
                    return `내지펼침면 | ${pw * 2} × ${ph} mm (한 면 ${pw}×${ph})`;
                  }
                  const spec = normalizeSpreadSpec(spreadConfig);
                  const dims = computeSpreadDimensions(spec);
                  const coverKind = spreadConfig.conversionMode === 'flat-spread' ? '표지펼침면' : '표지3분할';
                  return `${coverKind} | ${dims.totalWidthMm} × ${dims.totalHeightMm} mm (한 면 ${spreadConfig.coverWidthMm}×${spreadConfig.coverHeightMm})`;
                })() : 'spread | 설정 중...')
              : `${templateConfig.type} | ${templateConfig.width} × ${templateConfig.height} mm`}
          </span>
        )}
      </div>

      {/* 에디터 iframe */}
      <div style={{ flex: 1, position: 'relative' }}>
        {/* 로딩 오버레이 */}
        {editorLoading && (
          <div
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: '#f5f5f5',
              zIndex: 10,
            }}
          >
            <Space direction="vertical" align="center">
              <Spin size="large" />
              <span>에디터를 로딩하는 중...</span>
            </Space>
          </div>
        )}

        {/* iframe - 설정이 완료되었거나 편집 모드일 때만 표시 */}
        {/* spread 타입은 spreadConfig까지 완료되어야 iframe 렌더링 */}
        {editTemplateLoaded && ((templateConfig && (templateConfig.type !== 'spread' || spreadConfig)) || templateId) && (
          <iframe
            ref={iframeRef}
            src={getEditorUrl(
              templateConfig || undefined,
              templateConfig?.type === 'spread' ? spreadConfig || undefined : undefined
            )}
            style={{
              width: '100%',
              height: '100%',
              border: 'none',
              visibility: editorReady ? 'visible' : 'hidden',
            }}
            title="Template Editor"
            allow="clipboard-read; clipboard-write"
          />
        )}
      </div>

      {/* 설정 모달 (새 템플릿 생성 시) */}
      <Modal
        title="새 템플릿 설정"
        open={configModalVisible}
        onOk={handleConfigSubmit}
        onCancel={handleConfigCancel}
        okText={selectedType === 'spread' ? '다음' : '에디터 열기'}
        cancelText="취소"
        maskClosable={false}
        closable={false}
      >
        <Form
          form={form}
          layout="vertical"
          initialValues={{
            name: '새 템플릿',
            type: 'page',
            width: 210,
            height: 297,
          }}
        >
          <Form.Item
            name="name"
            label="템플릿 이름"
            rules={[{ required: true, message: '템플릿 이름을 입력해주세요' }]}
          >
            <Input placeholder="템플릿 이름" />
          </Form.Item>

          <Form.Item
            name="type"
            label="템플릿 타입"
            rules={[{ required: true, message: '템플릿 타입을 선택해주세요' }]}
          >
            <Select onChange={(value: TemplateType) => {
              setSelectedType(value);
              if (value === 'spread' || form.getFieldValue('type') === 'spread') {
                form.resetFields(['width', 'height']);
              }
            }}>
              <Option value="page">내지 (Page)</Option>
              <Option value="cover">표지 (Cover)</Option>
              <Option value="spine">책등 (Spine)</Option>
              <Option value="wing">날개 (Wing)</Option>
              <Option value="spread">스프레드 (Spread) - 책모드용</Option>
              <Option value="endpaper">면지 (EndPaper) - 표지 안쪽/뒷표지 안쪽</Option>
            </Select>
          </Form.Item>

          {/* 판형 프리셋 픽커 — DB 정본(format_presets) 값 복사 주입.
              spread 는 여기서 선택만 보관 → 2차 스프레드 모달의 '프리셋 적용' 버튼이 사용. */}
          <Form.Item label="판형 프리셋">
            <FormatPresetSelect
              onApply={(payload) => {
                setPresetSelection(payload);
                injectPresetIntoForm(payload, dimensionBasis);
              }}
              onCustom={() => setPresetSelection(null)}
              currentWidthMm={presetSizeMm.width}
              currentHeightMm={presetSizeMm.height}
            />
            <Form.Item noStyle shouldUpdate={(prev, curr) => prev.type !== curr.type}>
              {({ getFieldValue }) =>
                getFieldValue('type') !== 'spread' && (
                  <div style={{ marginTop: 8 }}>
                    <Radio.Group
                      value={dimensionBasis}
                      size="small"
                      onChange={(e) => {
                        const basis = e.target.value as 'trim' | 'work';
                        setDimensionBasis(basis);
                        if (presetSelection) injectPresetIntoForm(presetSelection, basis);
                      }}
                    >
                      <Radio.Button value="trim">재단 (기본)</Radio.Button>
                      <Radio.Button value="work">작업 (재단 + 2×도련)</Radio.Button>
                    </Radio.Group>
                  </div>
                )
              }
            </Form.Item>
          </Form.Item>

          <Form.Item noStyle shouldUpdate={(prev, curr) => prev.type !== curr.type}>
            {({ getFieldValue }) =>
              getFieldValue('type') !== 'spread' && (
                <Space size="middle" style={{ display: 'flex' }}>
                  <Form.Item
                    name="width"
                    label="가로 (mm)"
                    rules={[{ required: true, message: '가로 크기를 입력해주세요' }]}
                  >
                    <InputNumber min={10} max={1000} style={{ width: 120 }} />
                  </Form.Item>

                  <Form.Item
                    name="height"
                    label="세로 (mm)"
                    rules={[{ required: true, message: '세로 크기를 입력해주세요' }]}
                  >
                    <InputNumber min={10} max={1000} style={{ width: 120 }} />
                  </Form.Item>
                </Space>
              )
            }
          </Form.Item>

          {/* 판형 정본은 DB(format_presets) — 이 화면에는 하드코딩 규격표를 두지 않는다.
              규격표는 '판형 관리' 화면 + 프리셋 픽커에서 다룬다. */}
          <div style={{ color: '#888', fontSize: 12, marginTop: 8 }}>
            판형은 위 프리셋에서 선택하거나 직접 입력하세요. (프리셋 주입은 재단 기준, 작업 = 재단 +
            사방 도련)
          </div>
        </Form>
      </Modal>

      {/* 스프레드 최소 설정 모달 */}
      <Modal
        title="스프레드 템플릿 설정"
        open={spreadConfigModalVisible}
        onOk={handleSpreadConfigSubmit}
        onCancel={handleSpreadConfigCancel}
        okText="에디터 열기"
        cancelText="뒤로"
        maskClosable={false}
        width={600}
      >
        <Form
          form={spreadForm}
          layout="vertical"
          initialValues={{
            regionScope: 'cover',
            coverStructure: 'split-variable',
            coverWidthMm: 210,
            coverHeightMm: 297,
            wingEnabled: true,
            wingWidthMm: 60,
            initialSpineWidthMm: undefined,
            // inner(포토북 내지 펼침면) 기본값 — regionScope==='inner' 일 때만 사용
            pageWidthMm: 210,
            pageHeightMm: 297,
            gutterMm: 10,
            cutSizeMm: 3,
            safeSizeMm: 5,
            dpi: 150,
          }}
        >
          <Form.Item
            name="regionScope"
            label="이 템플릿의 칸"
            extra="표지인가 내지인가. 책등 고정·가변이 아닙니다."
          >
            <Radio.Group>
              <Radio.Button value="cover">표지</Radio.Button>
              <Radio.Button value="inner">내지펼침면</Radio.Button>
            </Radio.Group>
          </Form.Item>

          {/* ── 표지(cover): 기존 폼 그대로(byte-identical) ── */}
          <Form.Item noStyle shouldUpdate={(prev, curr) => prev.regionScope !== curr.regionScope}>
            {({ getFieldValue }) =>
              (getFieldValue('regionScope') ?? 'cover') !== 'inner' && (
                <>
                  <Divider orientation="left">표지 구조</Divider>
                  <Form.Item
                    name="coverStructure"
                    extra="표지펼침면: 앞·등·뒤가 한 장, 책등 폭 고정(포토북 하드커버·페브릭·기성). 표지3분할: 뒷/등/앞(+날개), 내지 수에 따라 책등 구역만 가변."
                  >
                    <Radio.Group>
                      <Radio.Button value="split-variable">표지3분할 (책등 가변)</Radio.Button>
                      <Radio.Button value="fixed-spread">표지펼침면 (책등 고정)</Radio.Button>
                    </Radio.Group>
                  </Form.Item>

                  <Divider orientation="left">표지 크기</Divider>
                  <Space size="middle" style={{ display: 'flex' }}>
                    <Form.Item
                      name="coverWidthMm"
                      label="표지 가로 (mm)"
                      rules={[{ required: true, message: '표지 가로를 입력해주세요' }]}
                    >
                      <InputNumber min={50} max={1000} style={{ width: 150 }} />
                    </Form.Item>

                    <Form.Item
                      name="coverHeightMm"
                      label="표지 세로 (mm)"
                      rules={[{ required: true, message: '표지 세로를 입력해주세요' }]}
                    >
                      <InputNumber min={50} max={1000} style={{ width: 150 }} />
                    </Form.Item>
                  </Space>

                  {/* 1차 모달에서 보관한 판형 프리셋 → 표지 크기 주입(재단 기준).
                      ⚠️ spreadForm 은 1차 form 과 별도 Form 인스턴스 — 반드시 spreadForm.setFieldsValue. */}
                  {presetSelection && (
                    <Button
                      size="small"
                      onClick={() =>
                        spreadForm.setFieldsValue({
                          coverWidthMm: presetSelection.trimW,
                          coverHeightMm: presetSelection.trimH,
                        })
                      }
                    >
                      프리셋 적용 (재단 {presetSelection.trimW}×{presetSelection.trimH})
                    </Button>
                  )}

                  <Divider orientation="left">날개 설정</Divider>
                  <Form.Item
                    name="wingEnabled"
                    label="날개 포함"
                    valuePropName="checked"
                  >
                    <Switch checkedChildren="포함" unCheckedChildren="제외" />
                  </Form.Item>

                  <Form.Item noStyle shouldUpdate={(prev, curr) => prev.wingEnabled !== curr.wingEnabled}>
                    {({ getFieldValue: gv }) =>
                      gv('wingEnabled') && (
                        <Form.Item
                          name="wingWidthMm"
                          label="날개 너비 (mm)"
                          rules={[
                            { required: true, message: '날개 너비를 입력해주세요' },
                            { type: 'number', min: 30, max: 200, message: '30~200mm 사이로 입력해주세요' },
                          ]}
                        >
                          <InputNumber min={30} max={200} style={{ width: 150 }} />
                        </Form.Item>
                      )
                    }
                  </Form.Item>

                  <Divider orientation="left">책등 폭 (mm)</Divider>
                  <Form.Item noStyle shouldUpdate={(prev, curr) => prev.coverStructure !== curr.coverStructure}>
                    {({ getFieldValue: gv }) => {
                      const fixed = gv('coverStructure') === 'fixed-spread'
                      return (
                        <Form.Item
                          name="initialSpineWidthMm"
                          extra={
                            fixed
                              ? '표지펼침면: 이 값이 책등 폭입니다. 내지 수가 늘어도 변하지 않습니다.'
                              : '표지3분할: 저작 기준 폭. 고객이 내지를 늘리면 책등 구역만 이 값에서 다시 계산됩니다. 비우면 7.5mm.'
                          }
                        >
                          <InputNumber min={1} max={100} style={{ width: 150 }} placeholder={fixed ? '필수' : '자동(7.5)'} />
                        </Form.Item>
                      )
                    }}
                  </Form.Item>
                </>
              )
            }
          </Form.Item>

          {/* 내지펼침면: 상품이 펼침 편집일 때. 포토북 전용이 아님. */}
          <Form.Item noStyle shouldUpdate={(prev, curr) => prev.regionScope !== curr.regionScope}>
            {({ getFieldValue }) =>
              getFieldValue('regionScope') === 'inner' && (
                <>
                  <Divider orientation="left">한 면(page) 크기</Divider>
                  <Space size="middle" style={{ display: 'flex' }}>
                    <Form.Item
                      name="pageWidthMm"
                      label="한 면 가로 (mm)"
                      rules={[{ required: true, message: '한 면 가로를 입력해주세요' }]}
                    >
                      <InputNumber min={50} max={1000} style={{ width: 150 }} />
                    </Form.Item>

                    <Form.Item
                      name="pageHeightMm"
                      label="한 면 세로 (mm)"
                      rules={[{ required: true, message: '한 면 세로를 입력해주세요' }]}
                    >
                      <InputNumber min={50} max={1000} style={{ width: 150 }} />
                    </Form.Item>
                  </Space>

                  {/* 1차 모달에서 보관한 판형 프리셋 → 한 면(재단) + 블리드(도련) 주입.
                      ⚠️ spreadForm 은 1차 form 과 별도 Form 인스턴스 — 반드시 spreadForm.setFieldsValue. */}
                  {presetSelection && (
                    <Button
                      size="small"
                      onClick={() =>
                        spreadForm.setFieldsValue({
                          pageWidthMm: presetSelection.trimW,
                          pageHeightMm: presetSelection.trimH,
                          cutSizeMm: presetSelection.bleedMm,
                        })
                      }
                    >
                      프리셋 적용 (한 면 {presetSelection.trimW}×{presetSelection.trimH} · 블리드{' '}
                      {presetSelection.bleedMm}mm)
                    </Button>
                  )}

                  <Divider orientation="left">제본/여백</Divider>
                  <Space size="middle" style={{ display: 'flex' }}>
                    <Form.Item
                      name="gutterMm"
                      label="거터 (mm)"
                      extra="중앙 제본부 안전 밴드"
                      rules={[{ required: true, message: '거터를 입력해주세요' }]}
                    >
                      <InputNumber min={0} max={100} style={{ width: 140 }} />
                    </Form.Item>

                    <Form.Item
                      name="cutSizeMm"
                      label="블리드 (mm)"
                      extra="사방 재단 여백"
                      rules={[{ required: true, message: '블리드를 입력해주세요' }]}
                    >
                      <InputNumber min={0} max={50} style={{ width: 140 }} />
                    </Form.Item>

                    <Form.Item
                      name="safeSizeMm"
                      label="세이프 (mm)"
                      extra="안전 여백"
                      rules={[{ required: true, message: '세이프를 입력해주세요' }]}
                    >
                      <InputNumber min={0} max={50} style={{ width: 140 }} />
                    </Form.Item>
                  </Space>

                  <Divider orientation="left">해상도</Divider>
                  <Form.Item
                    name="dpi"
                    label="DPI"
                    rules={[{ required: true, message: 'DPI를 입력해주세요' }]}
                  >
                    <InputNumber min={72} max={600} style={{ width: 150 }} />
                  </Form.Item>

                  <div style={{ color: '#888', fontSize: 12, marginTop: 16 }}>
                    <strong>참고 (포토북 내지 펼침면):</strong>
                    <ul style={{ margin: '4px 0', paddingLeft: 20 }}>
                      <li>펼침면(2-up) = 한 면 × 2 (좌/우 면 + 중앙 거터)</li>
                      <li>펼침면 가로 = 한 면 가로 × 2, 세로 = 한 면 세로</li>
                      <li>거터는 중앙 제본부의 콘텐츠 회피 밴드입니다</li>
                    </ul>
                  </div>
                </>
              )
            }
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
};
