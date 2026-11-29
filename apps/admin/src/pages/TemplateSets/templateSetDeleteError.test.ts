import { describe, expect, it } from 'vitest';
import { templateSetDeleteErrorText } from './templateSetDeleteError';

const inUse = (usage: Record<string, unknown>) => ({
  response: { data: { code: 'TEMPLATE_SET_IN_USE', message: '사용 중', usage } },
});

describe('templateSetDeleteErrorText', () => {
  it('캘린더 스킨 참조를 이름과 함께 알려 준다', () => {
    expect(
      templateSetDeleteErrorText(
        inUse({ products: 0, activeSessions: 0, skinOf: [{ id: 'cal-1', name: '2027 캘린더' }] }),
      ),
    ).toBe('템플릿셋을 삭제할 수 없습니다 — 사용 중: 캘린더 스킨으로 연결한 템플릿셋 1개(2027 캘린더)');
  });

  it('상품·세션·스킨을 함께 보여 주고 이름은 3개까지만 쓴다', () => {
    expect(
      templateSetDeleteErrorText(
        inUse({ products: 4, activeSessions: 2, productTitles: ['A', 'B', 'C', 'D'], skinOf: [] }),
      ),
    ).toBe('템플릿셋을 삭제할 수 없습니다 — 사용 중: 상품 4개(A, B, C 외 1개) · 진행 중 편집 세션 2건');
  });

  it('그 밖의 서버 오류는 서버 문구를 붙인다', () => {
    expect(templateSetDeleteErrorText({ response: { data: { message: ['권한이 없습니다'] } } })).toBe(
      '템플릿셋 삭제 실패 — 권한이 없습니다',
    );
  });

  it('응답이 없으면 기본 문구', () => {
    expect(templateSetDeleteErrorText(new Error('network'))).toBe('템플릿셋 삭제에 실패했습니다.');
  });
});
