import { Logger } from '@nestjs/common';
import { EditSessionsService } from './edit-sessions.service';
import { SessionStatus } from './entities/edit-session.entity';

/** 첨부 PDF 를 바꾸거나 빼면 이전 파일 행에 세션 id 를 적는다 — 영구 삭제가 그 표시로 파일을 찾는다 */
describe('EditSessionsService.update — 교체된 첨부 PDF 표시', () => {
  const make = (session: Record<string, unknown> = {}) => {
    const row = {
      id: 'sess-1',
      siteId: 'site-a',
      memberSeqno: 7,
      guestToken: null,
      status: SessionStatus.EDITING,
      metadata: null,
      contentPdfFileId: 'pdf-old',
      contentPdfMode: 'underlay',
      ...session,
    };
    const calls: string[] = [];
    const sessionRepository = {
      findOne: jest.fn(async () => row),
      save: jest.fn(async (s: unknown) => {
        calls.push('save');
        return s;
      }),
      manager: { query: jest.fn(async () => []) },
    };
    const fileRepository = {
      query: jest.fn(async (_sql: string, _params: unknown[]) => {
        calls.push('mark');
      }),
    };
    const service = new EditSessionsService(
      sessionRepository as never,
      {} as never,
      {} as never,
      { findOne: jest.fn() } as never,
      fileRepository as never,
    );
    return { service, sessionRepository, fileRepository, calls };
  };

  beforeEach(() => {
    for (const m of ['log', 'warn', 'error'] as const) jest.spyOn(Logger.prototype, m).mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it.each([
    ['다른 PDF 로 바꾸면', 'pdf-new'],
    ['PDF 를 빼면', null],
  ])('%s 저장 전에 이전 파일에 같은 사이트 조건으로 적는다', async (_name, next) => {
    const h = make();
    await h.service.update('sess-1', { contentPdfFileId: next } as never, 7);
    expect(h.calls).toEqual(['mark', 'save']);
    const [sql, params] = h.fileRepository.query.mock.calls[0];
    expect(sql).toContain("'$.replacedInSessionId'");
    expect(sql).toContain('WHERE id = ? AND site_id = ?');
    expect(params).toEqual(['sess-1', 'pdf-old', 'site-a']);
  });

  it.each([
    ['같은 PDF 를 다시 저장', {}, { contentPdfFileId: 'pdf-old' }],
    ['PDF 와 무관한 저장', {}, { contentPdfPageCount: 8 }],
    ['처음 첨부', { contentPdfFileId: null }, { contentPdfFileId: 'pdf-new' }],
    ['사이트가 없는 세션', { siteId: null }, { contentPdfFileId: 'pdf-new' }],
  ])('%s — 적지 않는다', async (_name, session, dto) => {
    const h = make(session);
    await h.service.update('sess-1', dto as never, 7);
    expect(h.calls).toEqual(['save']);
  });

  it('표시에 실패해도 고객 저장은 계속한다', async () => {
    const h = make();
    h.fileRepository.query.mockRejectedValue(new Error('db down'));
    await expect(h.service.update('sess-1', { contentPdfFileId: 'pdf-new' } as never, 7)).resolves.toMatchObject({
      contentPdfFileId: 'pdf-new',
    });
    expect(h.sessionRepository.save).toHaveBeenCalled();
  });
});
