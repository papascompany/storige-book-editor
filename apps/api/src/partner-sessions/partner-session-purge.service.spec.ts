import { Logger } from '@nestjs/common';
import { ErrV1 } from '@storige/types';
import { PartnerApiException } from '../partner-api/http/partner-api.exceptions';
import { PartnerSessionPurgeService, PURGE_RECORD_RETENTION_MS } from './partner-session-purge.service';

/**
 * 파트너 세션 즉시 파기(2026-12-19) — 사진 판정·거부(409)·재시도·보존 정리.
 * 라우트·게이트·멱등은 partner-sessions.v1.http.spec ⑦ 이 실스택으로 확인한다.
 */
const SITE = 'site-a';
const SID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const site = { siteId: SITE, siteName: 'A', role: 'editor' as const, apiKey: 'k' };

type Row = Record<string, unknown>;

function harness(opts: {
  canvas?: unknown;
  versions?: unknown[];
  photoRows?: Row[];
  elsewhere?: string[];
  jobRows?: Row[];
  books?: Row[];
} = {}) {
  const records = new Map<string, Row>();
  const qbCalls: Array<{ sql: string; params?: Row }> = [];
  const qb = {
    withDeleted: () => qb,
    where: (sql: string, params?: Row) => {
      qbCalls.push({ sql, params });
      return qb;
    },
    andWhere: (sql: unknown, params?: Row) => {
      qbCalls.push({ sql: String(sql), params });
      return qb;
    },
    getMany: async () => opts.photoRows ?? [],
  };
  const query = jest.fn(async (sql: string, params: unknown[]) => {
    if (sql.startsWith('SELECT id, site_id, member_seqno, metadata')) {
      return [{ id: params[0], site_id: SITE, member_seqno: 77, metadata: null }];
    }
    if (sql.startsWith('SELECT canvas_data AS c FROM file_edit_sessions')) return [{ c: opts.canvas ?? null }];
    if (sql.startsWith('SELECT canvas_data AS c FROM file_edit_session_versions')) {
      return (opts.versions ?? []).map((c) => ({ c }));
    }
    return [];
  });
  const purgeRepository = {
    findOne: jest.fn(async (o: { where: { sessionId: string } }) => records.get(o.where.sessionId) ?? null),
    update: jest.fn(async (w: { sessionId: string }, patch: Row) => Object.assign(records.get(w.sessionId) ?? {}, patch)),
    find: jest.fn(async () => Array.from(records.values()).filter((r) => r.pendingFileIds)),
    delete: jest.fn(async () => ({ affected: 3 })),
    manager: { query },
  };
  const fileRepository = {
    createQueryBuilder: () => qb,
    findOne: jest.fn(async (o: { where: { id: string } }) => ({ id: o.where.id })),
  };
  const emQuery = jest.fn(async (sql: string) => (sql.startsWith('SELECT id FROM books') ? opts.books ?? [] : []));
  const em = {
    query: emQuery,
    getRepository: () => ({
      create: (v: Row) => ({ ...v }),
      insert: async (v: Row) => {
        records.set(String(v.sessionId), v);
      },
    }),
  };
  const staffPurge = {
    purgeSessionWith: jest.fn(
      async (
        id: string,
        o: {
          extraFileIds?: string[];
          guard?: (e: unknown, id: string, jobs: Row[]) => Promise<void>;
          onRowsDeleted?: (e: unknown, r: Row, ids: string[]) => Promise<void>;
        },
      ) => {
        await o.guard?.(em, id, opts.jobRows ?? []);
        const fileIds = ['f-cover', ...(o.extraFileIds ?? [])];
        const r = {
          sessionId: id,
          purged: true,
          jobs: 1,
          versions: 2,
          files: 1,
          photos: o.extraFileIds?.length ?? 0,
          thumbnails: 4,
          sharedFilesKept: 1,
          failedFileIds: [] as string[],
        };
        await o.onRowsDeleted?.(em, r, fileIds);
        return r;
      },
    ),
  };
  const filesService = {
    collectEditorReferencedNames: jest.fn(async () => new Set(opts.elsewhere ?? [])),
    hardDeleteEntity: jest.fn(async () => ({ thumbnails: 1 })),
  };
  const service = new PartnerSessionPurgeService(
    purgeRepository as never,
    fileRepository as never,
    staffPurge as never,
    filesService as never,
  );
  return { service, records, staffPurge, filesService, qbCalls, purgeRepository, emQuery };
}

describe('PartnerSessionPurgeService', () => {
  beforeEach(() => {
    process.env.PARTNER_SESSION_PURGE_ENABLED = 'true';
    process.env.PARTNER_SESSION_PURGE_SITES = SITE;
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    delete process.env.PARTNER_SESSION_PURGE_ENABLED;
    delete process.env.PARTNER_SESSION_PURGE_SITES;
    jest.restoreAllMocks();
  });

  it('세션·버전 canvas 의 업로드 사진 중 다른 곳에서 쓰지 않는 것만 extraFileIds 로 넘긴다', async () => {
    const h = harness({
      canvas: '{"src":"https://api.example/storage/uploads/aaaa1111-mine.jpg"}',
      versions: [{ objects: [{ src: '/storage/uploads/bbbb2222-shared.png' }] }],
      photoRows: [
        { id: 'p-mine', fileName: 'aaaa1111-mine.jpg' },
        { id: 'p-shared', fileName: 'bbbb2222-shared.png' },
      ],
      elsewhere: ['bbbb2222-shared.png'],
    });
    const v = await h.service.purge(site, SID, { memberSeqno: 77 });

    expect(h.filesService.collectEditorReferencedNames).toHaveBeenCalledWith(SID);
    expect(h.staffPurge.purgeSessionWith).toHaveBeenCalledWith(
      SID,
      expect.objectContaining({ mode: 'immediate', extraFileIds: ['p-mine'], adoptConvertJobs: { siteId: SITE } }),
    );
    // 사진 후보 조회는 업로드 경로·사이트(NULL 또는 호출 사이트)·회원(NULL 또는 세션 회원)으로 좁힌다
    const where = h.qbCalls.map((c) => c.sql).join(' | ');
    expect(where).toContain('f.file_name IN (:...chunk)');
    expect(where).toContain('f.file_path LIKE :uploads');
    expect(h.qbCalls[0].params).toEqual({ chunk: expect.arrayContaining(['aaaa1111-mine.jpg', 'bbbb2222-shared.png']) });

    expect(v.state).toBe('purged');
    // 공유 유지 = 열·잡 공유(1) + 다른 곳에서 쓰는 사진(1). 썸네일은 커밋 뒤 실제 지운 수로 갱신된다
    expect(v.counts).toEqual({ versions: 2, jobs: 1, files: 1, photos: 1, thumbnails: 4, sharedKept: 2 });
    expect(v.pendingObjects).toBe(0);
    expect(h.records.get(SID)).toEqual(expect.objectContaining({ siteId: SITE, memberSeqno: 77, pendingFileIds: null }));
  });

  it('사진이 없으면 편집 데이터 전체 스캔을 하지 않는다', async () => {
    const h = harness({ canvas: '{"objects":[]}' });
    await h.service.purge(site, SID, { memberSeqno: 77 });
    expect(h.filesService.collectEditorReferencedNames).not.toHaveBeenCalled();
  });

  it.each([
    ['책에 연결된 세션', { books: [{ id: 'b-1' }] }],
    ['처리 중인 잡이 있는 세션', { jobRows: [{ id: 'j-1', status: 'PROCESSING' }] }],
    ['대기 중인 잡이 있는 세션', { jobRows: [{ id: 'j-1', status: 'PENDING' }] }],
  ])('%s — 409 ERR_SESSION_PURGE_BLOCKED, 기록 없음', async (_label, o) => {
    const h = harness(o);
    const err = await h.service.purge(site, SID, { memberSeqno: 77 }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(PartnerApiException);
    expect((err as PartnerApiException).getStatus()).toBe(409);
    expect((err as PartnerApiException).errorCode).toBe(ErrV1.ERR_SESSION_PURGE_BLOCKED);
    expect(h.records.size).toBe(0);
  });

  it('완료·실패한 잡만 있으면 파기한다', async () => {
    const h = harness({ jobRows: [{ id: 'j-1', status: 'COMPLETED' }, { id: 'j-2', status: 'FAILED' }] });
    await expect(h.service.purge(site, SID, { memberSeqno: 77 })).resolves.toEqual(
      expect.objectContaining({ state: 'purged' }),
    );
  });

  it('UUID 가 아닌 id 는 DB 를 보지 않고 404', async () => {
    const h = harness();
    const err = await h.service.purge(site, 'not-a-uuid', { memberSeqno: 77 }).catch((e: unknown) => e);
    expect((err as PartnerApiException).getStatus()).toBe(404);
    expect(h.purgeRepository.findOne).not.toHaveBeenCalled();
  });

  it('재시도 크론 — 남은 파일을 지우고 성공분을 비운다, 실패분은 남긴다', async () => {
    const h = harness();
    h.records.set(SID, { sessionId: SID, counts: { thumbnails: 1 }, pendingFileIds: ['f-ok', 'f-bad'] });
    h.filesService.hardDeleteEntity.mockImplementation(async (f?: unknown) => {
      if ((f as Row).id === 'f-bad') throw new Error('r2 down');
      return { thumbnails: 2 };
    });
    await h.service.retryPendingObjects();
    expect(h.records.get(SID)).toEqual(
      expect.objectContaining({ pendingFileIds: ['f-bad'], counts: { thumbnails: 3 } }),
    );
  });

  it('보존 정리 — 3년 지난, 재시도 대기 없는 기록만 지운다', async () => {
    const h = harness();
    const now = new Date('2030-01-01T00:00:00Z');
    await expect(h.service.expireRecords(now)).resolves.toBe(3);
    const where = h.purgeRepository.delete.mock.calls[0] as unknown as [Row];
    const cutoff = (where[0].purgedAt as { value: Date }).value;
    expect(cutoff.getTime()).toBe(now.getTime() - PURGE_RECORD_RETENTION_MS);
    expect(JSON.stringify(where[0].pendingFileIds)).toContain('isNull');
  });
});
