import { Logger } from '@nestjs/common';
import { StaffDeletePurgeService, STAFF_PURGE_BATCH } from './staff-delete-purge.service';

/**
 * 관리자 삭제 영구 삭제 (2026-11-25) — SQL 을 문자열로 받아 응답하는 가짜 EntityManager 로
 * 대상 선정·공유 파일 보존·삭제 순서·복구된 세션 건너뛰기를 확인한다.
 */
const S = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

type Row = Record<string, unknown>;
type Responder = (sql: string, params: unknown[]) => Row[] | { affectedRows: number };

function makeService(respond: Responder) {
  const queries: Array<{ sql: string; params: unknown[] }> = [];
  const query = jest.fn(async (sql: string, params: unknown[] = []) => {
    queries.push({ sql, params });
    return respond(sql, params);
  });
  const em = { query };
  const sessionRepository = {
    query,
    manager: { transaction: jest.fn(async (fn: (m: typeof em) => Promise<unknown>) => fn(em)) },
  };
  const files: Record<string, Row> = {};
  const fileRepository = {
    findOne: jest.fn(async (o: { where: { id: string } }) => files[o.where.id] ?? null),
  };
  const filesService = {
    hardDeleteEntity: jest.fn(async (_f: unknown) => ({ thumbnails: 0 })),
    removeJobImages: jest.fn(async (_dir: string, _jobId: string) => undefined),
  };
  const service = new StaffDeletePurgeService(sessionRepository as never, fileRepository as never, filesService as never);
  return { service, queries, files, filesService, sessionRepository };
}

describe('StaffDeletePurgeService', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it('대상 조회: 삭제 상태 + purge_after 가 있고 지난 세션만, 배치 상한', async () => {
    const { service, queries } = makeService(() => [{ id: S }]);
    const now = new Date();
    await expect(service.findDue(now, STAFF_PURGE_BATCH)).resolves.toEqual([S]);
    const q = queries[0];
    expect(q.sql).toContain('deleted_at IS NOT NULL');
    expect(q.sql).toContain('purge_after IS NOT NULL');
    expect(q.sql).toContain('purge_after <= ?');
    expect(q.params).toEqual([now, STAFF_PURGE_BATCH]);
  });

  it('세션만 쓰던 파일은 지우고, 다른 세션·잡·책 자산이 쓰는 파일은 남긴다. 잡 → 버전 → 세션 순서', async () => {
    const h = makeService((sql) => {
      if (sql.startsWith('SELECT id, cover_file_id')) {
        return [{ id: S, cover_file_id: 'f-cover', content_file_id: 'f-shared-session', content_pdf_file_id: null }];
      }
      if (sql.startsWith('SELECT id, status, file_id')) {
        return [
          { id: 'j-1', file_id: 'f-cover', output_file_id: 'f-out', pdf_file_id: null },
          { id: 'j-2', file_id: 'f-shared-job', output_file_id: 'f-book', pdf_file_id: null },
        ];
      }
      if (sql.startsWith('SELECT cover_file_id')) return [{ cover_file_id: null, content_file_id: 'f-shared-session', content_pdf_file_id: null }];
      if (sql.startsWith('SELECT file_id, output_file_id')) return [{ file_id: 'f-shared-job', output_file_id: null, pdf_file_id: null }];
      if (sql.startsWith('SELECT file_id FROM book_assets')) return [{ file_id: 'f-book' }];
      if (sql.startsWith('SELECT output_file_id FROM book_finalizations')) return [];
      if (sql.startsWith('DELETE FROM worker_jobs')) return { affectedRows: 2 };
      if (sql.startsWith('DELETE FROM file_edit_session_versions')) return { affectedRows: 3 };
      if (sql.startsWith('DELETE FROM file_edit_sessions')) return { affectedRows: 1 };
      throw new Error(`unexpected sql: ${sql}`);
    });
    h.files['f-cover'] = { id: 'f-cover' };
    h.files['f-out'] = { id: 'f-out' };

    const r = await h.service.purgeSession(S);

    expect(r).toEqual({
      sessionId: S,
      purged: true,
      jobs: 2,
      versions: 3,
      files: 2,
      photos: 0,
      thumbnails: 0,
      sharedFilesKept: 3,
      failedFileIds: [],
    });
    const deleted = h.filesService.hardDeleteEntity.mock.calls.map((c) => (c as unknown as [Row])[0].id);
    expect(deleted.sort()).toEqual(['f-cover', 'f-out']);
    const order = h.queries.filter((q) => q.sql.startsWith('DELETE')).map((q) => q.sql.split(' ')[2]);
    expect(order).toEqual(['worker_jobs', 'file_edit_session_versions', 'file_edit_sessions']);
    const otherJobs = h.queries.find((q) => q.sql.startsWith('SELECT file_id, output_file_id'));
    expect(otherJobs?.sql).toContain('AND id NOT IN (?,?)');
    expect(otherJobs?.params.slice(-2)).toEqual(['j-1', 'j-2']);
  });

  it('그사이 복구된 세션(조건 재확인 0행)은 아무것도 지우지 않는다', async () => {
    const h = makeService((sql) => {
      if (sql.startsWith('SELECT id, cover_file_id')) return [];
      throw new Error(`unexpected sql: ${sql}`);
    });
    await expect(h.service.purgeSession(S)).resolves.toMatchObject({ purged: false, files: 0 });
    expect(h.filesService.hardDeleteEntity).not.toHaveBeenCalled();
    expect(h.queries.some((q) => q.sql.startsWith('DELETE'))).toBe(false);
  });

  it('잡·파일 없는 세션: 버전·세션 행만 지운다', async () => {
    const h = makeService((sql) => {
      if (sql.startsWith('SELECT id, cover_file_id')) return [{ id: S, cover_file_id: null, content_file_id: null, content_pdf_file_id: null }];
      if (sql.startsWith('SELECT id, status, file_id')) return [];
      if (sql.startsWith('DELETE FROM file_edit_session_versions')) return { affectedRows: 0 };
      if (sql.startsWith('DELETE FROM file_edit_sessions')) return { affectedRows: 1 };
      throw new Error(`unexpected sql: ${sql}`);
    });
    await expect(h.service.purgeSession(S)).resolves.toEqual({
      sessionId: S,
      purged: true,
      jobs: 0,
      versions: 0,
      files: 0,
      photos: 0,
      thumbnails: 0,
      sharedFilesKept: 0,
      failedFileIds: [],
    });
  });

  it.each([
    ['사이트가 있으면 같은 사이트의 미연결 변환 잡과 원본까지 지운다', 'site-a', { jobs: 1, files: 2 }],
    ['사이트가 비어 있으면 변환 잡을 찾지 않는다', null, { jobs: 0, files: 1 }],
  ])('관리자 영구 삭제: 세션 %s', async (_name, siteId, expected) => {
    const h = makeService((sql, params) => {
      if (sql.startsWith('SELECT id, cover_file_id')) {
        expect(sql).toContain('purge_after <= ?');
        return [{ id: S, cover_file_id: 'f-cover', content_file_id: null, content_pdf_file_id: null, site_id: siteId }];
      }
      if (sql.includes("job_type = 'CONVERT'")) {
        expect(params[0]).toBe('site-a');
        return params.includes('f-cover') ? [{ id: 'j-conv', status: 'COMPLETED', file_id: 'f-orig', output_file_id: 'f-cover' }] : [];
      }
      if (sql.startsWith('DELETE')) return { affectedRows: 1 };
      return [];
    });
    for (const id of ['f-cover', 'f-orig']) h.files[id] = { id };
    await expect(h.service.purgeSession(S)).resolves.toMatchObject({ purged: true, sharedFilesKept: 0, ...expected });
    expect(h.queries.some((q) => q.sql.includes("job_type = 'CONVERT'"))).toBe(siteId !== null);
  });

  it('주기 실행: 한 세션이 실패해도 다음 세션을 계속 처리한다', async () => {
    const h = makeService(() => []);
    jest.spyOn(h.service, 'findDue').mockResolvedValue(['s-1', 's-2']);
    const purge = jest
      .spyOn(h.service, 'purgeSession')
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce({
        sessionId: 's-2',
        purged: true,
        jobs: 0,
        versions: 0,
        files: 0,
        photos: 0,
        thumbnails: 0,
        sharedFilesKept: 0,
        failedFileIds: [],
      });
    await h.service.purgeExpired();
    expect(purge).toHaveBeenCalledTimes(2);
  });

  describe('purgeSessionWith — 즉시 파기(파트너)', () => {
    const plain = (respond: Responder) =>
      makeService((sql, params) => {
        if (sql.startsWith('SELECT id, cover_file_id')) {
          // 즉시 모드는 삭제 상태·기한 조건 없이 세션을 잠근다
          expect(sql).not.toContain('purge_after');
          return [{ id: S, cover_file_id: 'f-cover', content_file_id: null, content_pdf_file_id: null }];
        }
        if (sql.startsWith('DELETE FROM file_edit_session_versions')) return { affectedRows: 1 };
        if (sql.startsWith('DELETE FROM file_edit_sessions')) return { affectedRows: 1 };
        return respond(sql, params);
      });

    it('사진(extraFileIds)도 공유 판정을 거쳐 지우고, 썸네일 수를 더하고, 객체 실패는 failedFileIds 로 돌려준다', async () => {
      const h = plain((sql) => {
        if (sql.startsWith('SELECT id, status, file_id')) return [];
        if (sql.includes('FROM file_edit_sessions WHERE id <> ?')) return [{ cover_file_id: 'p-shared' }];
        return [];
      });
      h.files['f-cover'] = { id: 'f-cover' };
      h.files['p-1'] = { id: 'p-1' };
      h.files['p-bad'] = { id: 'p-bad' };
      h.filesService.hardDeleteEntity.mockImplementation(async (f: unknown) => {
        if ((f as Row).id === 'p-bad') throw new Error('r2 down');
        return { thumbnails: (f as Row).id === 'f-cover' ? 2 : 0 };
      });
      const onRowsDeleted = jest.fn(async () => undefined);
      const r = await h.service.purgeSessionWith(S, {
        mode: 'immediate',
        extraFileIds: ['p-1', 'p-shared', 'p-bad'],
        onRowsDeleted,
      });
      expect(r).toEqual(
        expect.objectContaining({ purged: true, files: 1, photos: 1, thumbnails: 2, sharedFilesKept: 1, failedFileIds: ['p-bad'] }),
      );
      // 기록 콜백은 행 삭제 뒤 같은 트랜잭션에서, 지울 파일 목록(공유 제외)과 함께 불린다
      expect(onRowsDeleted).toHaveBeenCalledWith(expect.anything(), expect.anything(), ['f-cover', 'p-1', 'p-bad']);
    });

    it('adoptConvertJobs — 세션 파일을 만든 미연결 변환 잡(같은 사이트)을 함께 지우고 원본까지 지운다', async () => {
      const convertQueries: Array<{ sql: string; params: unknown[] }> = [];
      const h = plain((sql, params) => {
        if (sql.startsWith('SELECT id, status, file_id')) {
          if (sql.includes("job_type = 'CONVERT'")) {
            convertQueries.push({ sql, params });
            // 1단계: 세션 파일 f-cover 를 만든 변환 잡 → 원본 f-orig. 2단계: f-orig 를 만든 잡 없음
            return params.includes('f-cover') ? [{ id: 'j-conv', status: 'COMPLETED', file_id: 'f-orig', output_file_id: 'f-cover' }] : [];
          }
          return [];
        }
        if (sql.startsWith('DELETE FROM worker_jobs')) return { affectedRows: 1 };
        return [];
      });
      for (const id of ['f-cover', 'f-orig']) h.files[id] = { id };
      const r = await h.service.purgeSessionWith(S, { mode: 'immediate', adoptConvertJobs: { siteId: 'site-a' } });

      expect(convertQueries[0].sql).toContain('edit_session_id IS NULL AND session_id IS NULL');
      expect(convertQueries[0].params[0]).toBe('site-a');
      expect(convertQueries[1].params).toEqual(['site-a', 'f-orig']);
      const del = h.queries.find((q) => q.sql.startsWith('DELETE FROM worker_jobs'));
      expect(del?.params).toEqual(['j-conv']);
      // 변환 잡은 「다른 잡」이 아니다 — 공유 판정에서 빠진다
      const sharedJobs = h.queries.find((q) => q.sql.startsWith('SELECT file_id, output_file_id, pdf_file_id FROM worker_jobs'));
      expect(sharedJobs?.sql).toContain('AND id NOT IN (?)');
      expect(r).toEqual(expect.objectContaining({ jobs: 1, files: 2, sharedFilesKept: 0 }));
    });

    it('adoptConvertJobs 가 찾은 처리 중 변환 잡도 guard 에 넘긴다', async () => {
      const h = plain((sql) =>
        sql.includes("job_type = 'CONVERT'") ? [{ id: 'j-conv', status: 'PROCESSING', file_id: 'f-orig', output_file_id: 'f-cover' }] : [],
      );
      const guard = jest.fn(async (_em: unknown, _id: string, jobs: Row[]) => {
        if (jobs.some((j) => j.status === 'PROCESSING')) throw new Error('blocked');
      });
      await expect(
        h.service.purgeSessionWith(S, { mode: 'immediate', adoptConvertJobs: { siteId: 'site-a' }, guard }),
      ).rejects.toThrow('blocked');
      expect(h.queries.some((q) => q.sql.startsWith('DELETE'))).toBe(false);
    });

    it('다른 세션도 쓰는 변환본의 잡은 데려오지 않는다 — 잡과 원본이 남는다', async () => {
      const h = plain((sql) => {
        if (sql.includes("job_type = 'CONVERT'")) return [{ id: 'j-conv', status: 'COMPLETED', file_id: 'f-orig', output_file_id: 'f-cover' }];
        if (sql.includes('FROM file_edit_sessions WHERE id <> ?')) return [{ content_file_id: 'f-cover' }];
        return [];
      });
      h.files['f-orig'] = { id: 'f-orig' };
      const r = await h.service.purgeSessionWith(S, { mode: 'immediate', adoptConvertJobs: { siteId: 'site-a' } });
      expect(r).toEqual(expect.objectContaining({ purged: true, jobs: 0, files: 0, sharedFilesKept: 1 }));
      expect(h.queries.some((q) => q.sql.startsWith('DELETE FROM worker_jobs'))).toBe(false);
      expect(h.filesService.hardDeleteEntity).not.toHaveBeenCalled();
    });

    /** 다시 완료한 세션: 지금 파일 f-cover(j-new), 이전 원본 f-old(j-old), 원본을 읽은 검증·미리보기 잡 */
    const recompleted = (usedElsewhere: string[] = []) =>
      plain((sql, params) => {
        if (sql.startsWith("SELECT id FROM worker_jobs WHERE job_type = 'CONVERT'")) {
          expect(params).toEqual(['site-a', S]);
          return [{ id: 'j-old' }];
        }
        if (sql.includes('WHERE id IN (?) FOR UPDATE')) {
          return [{ id: 'j-old', job_type: 'CONVERT', status: 'COMPLETED', file_id: 'f-old', output_file_id: 'f-old-out' }];
        }
        if (sql.includes("job_type = 'CONVERT'")) return [];
        if (sql.includes('job_type IN (?,?,?)')) {
          return [
            { id: 'j-val', job_type: 'VALIDATE', status: 'COMPLETED', file_id: 'f-old' },
            { id: 'j-render', job_type: 'RENDER_PAGES', status: 'COMPLETED', file_id: 'f-old-out' },
            { id: 'j-cut', job_type: 'CUTOUT', status: 'COMPLETED', file_id: 'p-1' },
          ].filter((j) => params.includes(j.file_id));
        }
        if (sql.includes('FROM file_edit_sessions WHERE id <> ?')) return usedElsewhere.map((f) => ({ cover_file_id: f }));
        if (sql.startsWith('DELETE FROM worker_jobs')) return { affectedRows: params.length };
        return [];
      });

    it('다시 완료하기 전의 변환 잡과, 파일을 읽은 검증·미리보기·배경 제거 잡과 이미지 폴더까지 지운다', async () => {
      const h = recompleted();
      for (const id of ['f-cover', 'f-old', 'f-old-out', 'p-1']) h.files[id] = { id };
      const r = await h.service.purgeSessionWith(S, {
        mode: 'immediate',
        extraFileIds: ['p-1'],
        adoptConvertJobs: { siteId: 'site-a' },
      });
      expect(r).toEqual(expect.objectContaining({ jobs: 4, files: 3, photos: 1, sharedFilesKept: 0 }));
      const readers = h.queries.find((q) => q.sql.includes('job_type IN (?,?,?)'));
      expect(readers?.sql).toContain('edit_session_id IS NULL AND session_id IS NULL');
      expect(readers?.sql).toContain('(site_id = ? OR site_id IS NULL)');
      expect(h.filesService.removeJobImages.mock.calls).toEqual([
        ['content-pdf-guides', 'j-render'],
        ['cutouts', 'j-cut'],
      ]);
    });

    it('책 확정 기록이 가리키는 검증 잡은 남긴다', async () => {
      const h = plain((sql) => {
        if (sql.includes('job_type IN (?,?,?)')) return [{ id: 'j-val', job_type: 'VALIDATE', status: 'COMPLETED', file_id: 'f-cover' }];
        if (sql.startsWith('SELECT validate_job_id FROM book_finalizations')) return [{ validate_job_id: 'j-val' }];
        if (sql.startsWith('SELECT file_id, output_file_id')) return [{ file_id: 'f-cover' }];
        return [];
      });
      const r = await h.service.purgeSessionWith(S, { mode: 'immediate', adoptConvertJobs: { siteId: 'site-a' } });
      expect(r).toEqual(expect.objectContaining({ jobs: 0, files: 0, sharedFilesKept: 1 }));
      expect(h.queries.some((q) => q.sql.startsWith('DELETE FROM worker_jobs'))).toBe(false);
    });

    it('다른 세션도 쓰는 파일은 그 파일을 읽은 잡을 찾지 않는다', async () => {
      const h = recompleted(['f-old']);
      h.files['f-cover'] = { id: 'f-cover' };
      const r = await h.service.purgeSessionWith(S, { mode: 'immediate', adoptConvertJobs: { siteId: 'site-a' } });
      const readers = h.queries.find((q) => q.sql.includes('job_type IN (?,?,?)'));
      expect(readers?.params).not.toContain('f-old');
      expect(r.sharedFilesKept).toBe(1);
      const deleted = h.filesService.hardDeleteEntity.mock.calls.map((c) => (c[0] as Row).id);
      expect(deleted).not.toContain('f-old');
    });

    it('이미지 폴더를 지우지 못하면 던져서 행 삭제를 되돌리고, 파일은 건드리지 않는다', async () => {
      const h = recompleted();
      h.files['f-cover'] = { id: 'f-cover' };
      h.filesService.removeJobImages.mockRejectedValue(new Error('EACCES'));
      await expect(
        h.service.purgeSessionWith(S, { mode: 'immediate', adoptConvertJobs: { siteId: 'site-a' } }),
      ).rejects.toThrow('EACCES');
      expect(h.filesService.hardDeleteEntity).not.toHaveBeenCalled();
    });

    describe('세션 열에서 빠진 파일(파일 metadata 의 세션 id)', () => {
      const detached = (usedElsewhere: string[] = []) =>
        plain((sql, params) => {
          if (sql.startsWith('SELECT id FROM files')) return [{ id: 'f-cover' }, { id: 'f-prev' }, { id: 'f-fixed' }];
          if (sql.includes("job_type = 'CONVERT'") && sql.includes('output_file_id IN')) {
            return params.includes('f-fixed') ? [{ id: 'j-fix', job_type: 'CONVERT', status: 'COMPLETED', file_id: 'f-upload', output_file_id: 'f-fixed' }] : [];
          }
          if (sql.includes('job_type IN (?,?,?)')) {
            return [{ id: 'j-val', job_type: 'VALIDATE', status: 'COMPLETED', file_id: 'f-upload' }].filter((j) => params.includes(j.file_id));
          }
          if (sql.includes('FROM file_edit_sessions WHERE id <> ?')) return usedElsewhere.map((f) => ({ content_pdf_file_id: f }));
          if (sql.startsWith('DELETE FROM worker_jobs')) return { affectedRows: params.length };
          return [];
        });
      const deletedIds = (h: ReturnType<typeof detached>) => h.filesService.hardDeleteEntity.mock.calls.map((c) => (c[0] as Row).id).sort();

      it('이전 편집기 PDF 와 바꾼 첨부 PDF 를, 보정 전 원본과 그 잡까지 지운다', async () => {
        const h = detached();
        for (const id of ['f-cover', 'f-prev', 'f-fixed', 'f-upload']) h.files[id] = { id };
        const r = await h.service.purgeSessionWith(S, { mode: 'immediate', adoptConvertJobs: { siteId: 'site-a' } });
        expect(r).toEqual(expect.objectContaining({ jobs: 2, files: 4, sharedFilesKept: 0 }));
        expect(deletedIds(h)).toEqual(['f-cover', 'f-fixed', 'f-prev', 'f-upload']);
        const q = h.queries.find((x) => x.sql.startsWith('SELECT id FROM files'));
        expect(q?.sql).toContain('WHERE site_id = ? AND (');
        expect(q?.sql).toContain("'$.replacedInSessionId'");
        expect(q?.params).toEqual(['site-a', S, S]);
      });

      it('다른 세션이 쓰고 있으면 남긴다', async () => {
        const h = detached(['f-prev', 'f-fixed']);
        for (const id of ['f-cover', 'f-prev', 'f-fixed', 'f-upload']) h.files[id] = { id };
        const r = await h.service.purgeSessionWith(S, { mode: 'immediate', adoptConvertJobs: { siteId: 'site-a' } });
        expect(r).toEqual(expect.objectContaining({ jobs: 0, sharedFilesKept: 2 }));
        expect(deletedIds(h)).toEqual(['f-cover']);
      });

      it('사이트를 모르면 찾지 않는다', async () => {
        const h = detached();
        await h.service.purgeSessionWith(S, { mode: 'immediate', adoptConvertJobs: 'session-site' });
        expect(h.queries.some((x) => x.sql.startsWith('SELECT id FROM files'))).toBe(false);
      });
    });

    it('옵션이 없으면 변환 잡을 찾지 않는다', async () => {
      const h = plain(() => []);
      await h.service.purgeSessionWith(S, { mode: 'immediate' });
      expect(h.queries.some((q) => q.sql.includes("job_type = 'CONVERT'"))).toBe(false);
    });

    it('guard 가 던지면 아무 행도 지우지 않는다', async () => {
      const h = plain((sql) => {
        if (sql.startsWith('SELECT id, status, file_id')) return [{ id: 'j-1', status: 'PROCESSING', file_id: null }];
        return [];
      });
      await expect(
        h.service.purgeSessionWith(S, {
          mode: 'immediate',
          guard: async () => {
            throw new Error('blocked');
          },
        }),
      ).rejects.toThrow('blocked');
      expect(h.queries.some((q) => q.sql.startsWith('DELETE'))).toBe(false);
    });

    it('세션 행이 없으면(이미 파기) purged=false, 콜백 미호출', async () => {
      const h = makeService(() => []);
      const onRowsDeleted = jest.fn();
      const r = await h.service.purgeSessionWith(S, { mode: 'immediate', onRowsDeleted });
      expect(r.purged).toBe(false);
      expect(onRowsDeleted).not.toHaveBeenCalled();
    });
  });
});
