/**
 * 템플릿셋 삭제 실패 안내 문구 — 순수 함수.
 *
 * 서버는 사용 중인 세트 삭제를 `TEMPLATE_SET_IN_USE` 로 막고 `usage` 에 무엇이 쓰는지 담는다
 * (상품·진행 중 편집 세션·캘린더 스킨으로 연결한 다른 세트). 종전 화면은 이를 버리고
 * "삭제에 실패했습니다"만 보여 줘, 운영자가 무엇을 먼저 정리해야 하는지 알 수 없었다.
 */
interface TemplateSetInUseUsage {
  products?: number;
  activeSessions?: number;
  productTitles?: string[];
  skinOf?: Array<{ id: string; name: string }>;
}

interface ServerErrorBody {
  code?: string;
  message?: string | string[];
  usage?: TemplateSetInUseUsage;
}

const NAME_PREVIEW_MAX = 3;

function previewNames(names: string[]): string {
  const shown = names.slice(0, NAME_PREVIEW_MAX).join(', ');
  return names.length > NAME_PREVIEW_MAX ? `${shown} 외 ${names.length - NAME_PREVIEW_MAX}개` : shown;
}

export function templateSetDeleteErrorText(error: unknown): string {
  const body = (error as { response?: { data?: ServerErrorBody } })?.response?.data;
  if (body?.code === 'TEMPLATE_SET_IN_USE' && body.usage) {
    const parts: string[] = [];
    const { products = 0, activeSessions = 0, productTitles = [], skinOf = [] } = body.usage;
    if (products > 0) {
      parts.push(productTitles.length > 0 ? `상품 ${products}개(${previewNames(productTitles)})` : `상품 ${products}개`);
    }
    if (activeSessions > 0) parts.push(`진행 중 편집 세션 ${activeSessions}건`);
    if (skinOf.length > 0) {
      parts.push(`캘린더 스킨으로 연결한 템플릿셋 ${skinOf.length}개(${previewNames(skinOf.map((s) => s.name))})`);
    }
    if (parts.length > 0) return `템플릿셋을 삭제할 수 없습니다 — 사용 중: ${parts.join(' · ')}`;
  }
  const msg = body?.message;
  const detail = Array.isArray(msg) ? msg.filter(Boolean).join(' / ') : typeof msg === 'string' ? msg.trim() : '';
  return detail ? `템플릿셋 삭제 실패 — ${detail}` : '템플릿셋 삭제에 실패했습니다.';
}
