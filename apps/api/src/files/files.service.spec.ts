import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { FilesService } from './files.service';
import { FileEntity, FileType } from './entities/file.entity';
import { ObjectStorageService } from '../storage/object-storage.service';
import { FILE_UPLOAD_MAX_BYTES } from './files.constants';
import { promises as fsp } from 'fs';
import * as os from 'os';
import * as nodePath from 'path';

/**
 * Phase 0 안전판 회귀 스펙 (2026-07-03) — files 모듈 첫 스펙.
 * 커버:
 *  1) P0-3 thumbnail 테넌트 격리 — generateThumbnail/getThumbnailBuffer 가 assertSiteAccess 를
 *     mimeType 검사보다 먼저 강제하는지(타 테넌트 404 / NULL·worker·정합 통과).
 *  2) P0 findExpired 무중단 가드 — 미완결 주문(편집세션 status<>'complete') 파일 제외를 위한
 *     NOT EXISTS(file_edit_sessions) 조인이 쿼리에 포함되는지(가드 실수 제거 방지).
 */
describe('FilesService (Phase 0 safety net)', () => {
  let service: FilesService;
  let fileRepository: jest.Mocked<Repository<FileEntity>>;
  let objectStorage: jest.Mocked<ObjectStorageService>;

  // 비-PDF 파일: assertSiteAccess 를 통과하면 mimeType 검사에서 BadRequestException 이 난다.
  // → NotFoundException(격리 차단) 과 BadRequestException(격리 통과) 로 결과를 구분할 수 있다.
  const fileWithSite = (siteId: string | null): FileEntity =>
    ({
      id: '11111111-1111-1111-1111-111111111111',
      siteId,
      mimeType: 'image/png', // 비-PDF → 격리 통과 시 mimeType 검사로 이어짐
      fileName: 'x.png',
      fileType: FileType.OTHER,
    }) as FileEntity;

  const mockQueryBuilder = {
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    addOrderBy: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    take: jest.fn().mockReturnThis(),
    getMany: jest.fn().mockResolvedValue([]),
  };
  /** 편집 데이터 스캔(manager.query) — 테이블 이름 → 그 테이블의 행 */
  let editorRows: Record<string, Array<Record<string, unknown>>> = {};
  const managerQuery = jest.fn(async (sql: string, params?: unknown[]) => {
    // 편집 데이터 스캔만 흉내 낸다 — 그 밖의 raw 쿼리(보관기간 사이트 조회 등)는 빈 결과(종전 'manager 없음'과 같은 보호 없음)
    if (!Array.isArray(params) || !sql.includes('WHERE id > ? ORDER BY id ASC')) return [];
    const table = /FROM (\w+)/.exec(sql)?.[1] ?? '';
    const after = String(params[0]);
    return (editorRows[table] ?? []).filter((r) => String(r.id) > after).slice(0, Number(params[1]));
  });

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        FilesService,
        {
          provide: getRepositoryToken(FileEntity),
          useValue: {
            findOne: jest.fn(),
            save: jest.fn(),
            update: jest.fn(),
            restore: jest.fn(),
            createQueryBuilder: jest.fn().mockReturnValue(mockQueryBuilder),
            manager: { query: managerQuery },
          },
        },
        {
          provide: ConfigService,
          useValue: { get: jest.fn((_k: string, d?: unknown) => d) },
        },
        {
          provide: ObjectStorageService,
          useValue: { get: jest.fn(), put: jest.fn(), delete: jest.fn() },
        },
      ],
    }).compile();

    service = module.get<FilesService>(FilesService);
    fileRepository = module.get(getRepositoryToken(FileEntity));
    objectStorage = module.get(ObjectStorageService);
    jest.clearAllMocks();
  });

  describe('삭제·만료 예약 — 소유 사이트 대조', () => {
    const storedFile = (siteId: string | null, status: FileEntity['status'] = 'ready'): FileEntity =>
      ({ ...fileWithSite(siteId), status, storageBackend: 's3', storageKey: 'uploads/x.pdf' }) as FileEntity;
    const later = new Date('2027-01-01T00:00:00Z');
    const actions: Array<[string, (caller?: { siteId?: string; role?: string }) => Promise<unknown>]> = [
      ['hardDelete', (caller) => service.hardDelete('id', caller)],
      ['setExpiry(날짜)', (caller) => service.setExpiry('id', later, caller)],
      ['setExpiry(null)', (caller) => service.setExpiry('id', null, caller)],
    ];
    let removeEntity: jest.SpyInstance;

    beforeEach(() => {
      removeEntity = jest.spyOn(service, 'hardDeleteEntity').mockResolvedValue({ thumbnails: 0 });
    });
    const touched = () => removeEntity.mock.calls.length + fileRepository.save.mock.calls.length;

    describe.each(actions)('%s', (_name, run) => {
      it('소유 사이트가 NULL 인 확정 파일은 403 FILE_SITE_UNASSIGNED — 아무것도 바꾸지 않는다', async () => {
        fileRepository.findOne.mockResolvedValue(storedFile(null));
        const err = await run({ siteId: 'site-A', role: 'editor' }).catch((e: unknown) => e);
        expect(err).toBeInstanceOf(ForbiddenException);
        expect((err as ForbiddenException).getResponse()).toMatchObject({ code: 'FILE_SITE_UNASSIGNED' });
        expect(touched()).toBe(0);
      });

      it('다른 사이트 파일은 종전대로 404', async () => {
        fileRepository.findOne.mockResolvedValue(storedFile('site-A'));
        await expect(run({ siteId: 'site-B' })).rejects.toThrow(NotFoundException);
        expect(touched()).toBe(0);
      });

      it('자기 사이트 파일은 처리한다', async () => {
        fileRepository.findOne.mockResolvedValue(storedFile('site-A'));
        await run({ siteId: 'site-A' });
        expect(touched()).toBe(1);
      });

      it.each(['pending', 'failed'] as const)('업로드 %s 파일은 사이트가 NULL 이어도 처리한다', async (status) => {
        fileRepository.findOne.mockResolvedValue(storedFile(null, status));
        await run({ siteId: 'site-A' });
        expect(touched()).toBe(1);
      });

      it.each([
        ['worker 역할', { siteId: 'site-A', role: 'worker' }],
        ['내부 호출(caller 없음)', undefined],
      ])('%s 은 대조하지 않는다', async (_label, caller) => {
        fileRepository.findOne.mockResolvedValue(storedFile(null));
        await run(caller);
        expect(touched()).toBe(1);
      });
    });
  });

  describe('thumbnail 테넌트 격리 (P0-3)', () => {
    it('타 테넌트(site 불일치)는 404 — GS 래스터화 이전에 차단', async () => {
      fileRepository.findOne.mockResolvedValue(fileWithSite('site-A'));
      await expect(
        service.getThumbnailBuffer('id', 1, 200, { siteId: 'site-B' }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('정합 site 는 격리 통과 (이후 비-PDF 이므로 400)', async () => {
      fileRepository.findOne.mockResolvedValue(fileWithSite('site-A'));
      await expect(
        service.generateThumbnail('id', 1, 200, { siteId: 'site-A' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('NULL-siteId(레거시/공유)는 어떤 caller 든 격리 통과 (이후 400)', async () => {
      fileRepository.findOne.mockResolvedValue(fileWithSite(null));
      await expect(
        service.generateThumbnail('id', 1, 200, { siteId: 'site-B' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('worker 역할(내부 WORKER_API_KEY)은 site 무관 격리 통과 (이후 400)', async () => {
      fileRepository.findOne.mockResolvedValue(fileWithSite('site-A'));
      await expect(
        service.generateThumbnail('id', 1, 200, { role: 'worker' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('caller 미지정(내부 호출)은 격리 검사 생략 (이후 400)', async () => {
      fileRepository.findOne.mockResolvedValue(fileWithSite('site-A'));
      await expect(service.generateThumbnail('id', 1, 200)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });
  });

  describe('findExpired 무중단 가드 (미완결 주문 제외)', () => {
    it('미완결 주문(편집세션 status<>complete) 제외를 위한 NOT EXISTS 조인이 쿼리에 포함된다', async () => {
      await service.findExpired(50);
      const guardClause = mockQueryBuilder.andWhere.mock.calls
        .map((c) => String(c[0]))
        .find((sql) => sql.includes('NOT EXISTS'));
      expect(guardClause).toBeDefined();
      expect(guardClause).toContain('file_edit_sessions');
      expect(guardClause).toContain("s.status <> 'complete'");
      // order_seqno 단독 가드로 회귀하지 않았는지(세션 조인 방식 유지) 확인
      expect(guardClause).toContain('s.order_seqno = f.order_seqno');
    });

    it('만료 조건(expires_at NOT NULL AND < now)은 유지된다', async () => {
      await service.findExpired();
      const wheres = [
        ...mockQueryBuilder.where.mock.calls,
        ...mockQueryBuilder.andWhere.mock.calls,
      ].map((c) => String(c[0]));
      expect(wheres.some((s) => s.includes('expires_at IS NOT NULL'))).toBe(true);
      expect(wheres.some((s) => s.includes('expires_at < :now'))).toBe(true);
    });
  });

  /**
   * 고아 판정 역참조 — compose-mixed options JSON (2026-08-13).
   *
   * 배경: compose-mixed 자동조립(assembleFromSession)은 파일참조를 **file_url 이 아니라**
   *   `api://<fileId>`(s3 백엔드) 또는 `file_path`(local) 로 싣는다
   *   (worker-jobs.service.ts:190-192 toWorkerInputUrl). 종전 절은 file_url 하고만 비교해
   *   자동조립 잡이 물고 있는 표지/내지/면지 파일을 전부 miss → **고아 오판·삭제 위험**.
   *
   * ⚠️ 방향: 이 절은 `NOT EXISTS` 안에 OR 로 들어간다 = 참조가 하나라도 걸리면 후보에서 제외.
   *   즉 매칭 형식을 늘리는 것은 항상 '덜 지우는' 보수적 방향이다. 아래 테스트는
   *   (a) NOT EXISTS 방향, (b) 4개 옵션 키 × URL 표기 5종 대조를 잠근다.
   */
  describe('findOrphanCandidates — compose-mixed 역참조 (데이터손실 방지)', () => {
    /** worker_jobs NOT EXISTS 절을 공백 정규화해 반환 */
    const workerJobClause = async (): Promise<string> => {
      await service.findOrphanCandidates(24, 30, 200);
      const clause = mockQueryBuilder.andWhere.mock.calls
        .map((c) => String(c[0]))
        .find((sql) => sql.includes('worker_jobs'));
      expect(clause).toBeDefined();
      return (clause as string).replace(/\s+/g, ' ').trim();
    };

    it('worker_jobs 역참조는 NOT EXISTS 방향이다 — 참조가 걸리면 고아가 아니다', async () => {
      const sql = await workerJobClause();
      expect(sql.startsWith('NOT EXISTS (')).toBe(true);
      expect(sql).toContain('SELECT 1 FROM worker_jobs w');
    });

    it.each(['coverUrl', 'contentPdfUrl', 'contentUrl'])(
      '스칼라 옵션 $.%s 가 api://<id> · file_path · file_url · s3://<key> · %%/<key> 전부와 대조된다',
      async (key) => {
        const sql = await workerJobClause();
        const expr = `JSON_VALUE(w.options, '$.${key}')`;
        // 자동조립(s3) — 이번 수정의 핵심. 종전엔 이 형식이 없어 전량 miss 였다.
        expect(sql).toContain(`${expr} = CONCAT('api://', f.id)`);
        // 자동조립(local)
        expect(sql).toContain(`${expr} = f.file_path`);
        // 외부 파트너 직접 호출(공개 URL) — 기존 규약 유지(회귀 방지)
        expect(sql).toContain(`${expr} = f.file_url`);
        // storage_key 기반 2종은 NULL 가드와 함께여야 한다(NULL substring 매칭 사고 방지)
        expect(sql).toContain(
          `(f.storage_key IS NOT NULL AND ${expr} = CONCAT('s3://', f.storage_key))`,
        );
        expect(sql).toContain(
          `(f.storage_key IS NOT NULL AND ${expr} LIKE CONCAT('%/', f.storage_key))`,
        );
      },
    );

    it.each(['frontEndpaperUrls', 'backEndpaperUrls'])(
      '배열 옵션 $.%s 는 원소 단위(JSON_CONTAINS/JSON_SEARCH)로 5종 전부와 대조된다',
      async (key) => {
        const sql = await workerJobClause();
        const doc = `JSON_EXTRACT(w.options, '$.${key}')`;
        expect(sql).toContain(`JSON_CONTAINS(${doc}, JSON_QUOTE(CONCAT('api://', f.id)))`);
        expect(sql).toContain(`JSON_CONTAINS(${doc}, JSON_QUOTE(f.file_path))`);
        expect(sql).toContain(`JSON_CONTAINS(${doc}, JSON_QUOTE(f.file_url))`);
        expect(sql).toContain(
          `(f.storage_key IS NOT NULL AND JSON_CONTAINS(${doc}, JSON_QUOTE(CONCAT('s3://', f.storage_key))))`,
        );
        expect(sql).toContain(
          `(f.storage_key IS NOT NULL AND JSON_SEARCH(${doc}, 'one', CONCAT('%/', f.storage_key)) IS NOT NULL)`,
        );
      },
    );

    it('기존 역참조(컬럼 3종 · 입력 URL · id 기반 JSON 경로)는 유지된다', async () => {
      const sql = await workerJobClause();
      for (const frag of [
        'w.file_id = f.id',
        'w.output_file_id = f.id',
        'w.pdf_file_id = f.id',
        "w.input_file_url = CONCAT('api://', f.id)",
        "JSON_VALUE(w.options, '$.spreadPdfFileId') = f.id",
        "JSON_VALUE(w.options, '$.pdfFileId') = f.id",
        "JSON_CONTAINS(JSON_EXTRACT(w.options, '$.contentPdfFileIds'), JSON_QUOTE(f.id))",
      ]) {
        expect(sql).toContain(frag);
      }
    });

    /**
     * synthesis(createSynthesisJob) 내지 역참조 — 2026-08-13 추가.
     *
     * 이 잡은 **표지만** 컬럼에 남긴다(worker-jobs.service.ts:1086-1087
     * fileId=coverFileId · inputFileUrl=coverUrl). 내지는 options.contentFileId /
     * options.contentUrl 에만 존재하므로(:1093-1096), 이 경로가 빠지면 게스트 세션
     * 하드 DELETE + grace 경과 후 **내지만** 고아로 오판·삭제된다(표지는 생존).
     */
    it('synthesis 잡의 내지·표지 id 경로($.contentFileId·$.coverFileId)가 역참조된다', async () => {
      const sql = await workerJobClause();
      expect(sql).toContain("JSON_VALUE(w.options, '$.contentFileId') = f.id");
      expect(sql).toContain("JSON_VALUE(w.options, '$.coverFileId') = f.id");
    });

    it('edit_session 참조 절(3컬럼)도 NOT EXISTS 로 유지된다', async () => {
      await service.findOrphanCandidates(24, 30, 200);
      const clause = mockQueryBuilder.andWhere.mock.calls
        .map((c) => String(c[0]).replace(/\s+/g, ' ').trim())
        .find((sql) => sql.includes('file_edit_sessions'));
      expect(clause).toBeDefined();
      expect(clause?.startsWith('NOT EXISTS (')).toBe(true);
      expect(clause).toContain('s.cover_file_id = f.id');
      expect(clause).toContain('s.content_file_id = f.id');
      expect(clause).toContain('s.content_pdf_file_id = f.id');
    });
  });

  describe('findOrphanCandidates — 편집 데이터 안의 URL 참조(편집기 사진)', () => {
    const file = (id: string, fileName: string) => ({ id, fileName }) as FileEntity;
    beforeEach(() => {
      editorRows = {};
      managerQuery.mockClear();
      mockQueryBuilder.getMany.mockReset();
    });

    it('canvasData 가 /storage/uploads/<이름> 으로 쓰는 사진은 후보에서 빠진다 — 삭제 세션·버전·템플릿 포함', async () => {
      editorRows = {
        file_edit_sessions: [
          { id: 'a', c0: '{"src":"https://api.example/storage/uploads/aaaa1111-photo.jpg?v=2"}', c1: null },
        ],
        file_edit_session_versions: [{ id: 'v', c0: [{ objects: [{ src: '/storage/uploads/bbbb2222-photo.png' }] }] }],
        templates: [{ id: 't', c0: '"/storage/uploads/cccc3333-bg.webp"' }],
      };
      mockQueryBuilder.getMany.mockResolvedValueOnce([
        file('1', 'aaaa1111-photo.jpg'),
        file('2', 'bbbb2222-photo.png'),
        file('3', 'cccc3333-bg.webp'),
        file('4', 'dddd4444-orphan.jpg'),
      ]);
      const out = await service.findOrphanCandidates(24, 30, 200);
      expect(out.map((f) => f.id)).toEqual(['4']);
      // 다섯 테이블을 id 순으로 나눠 읽는다(삭제 여부 조건 없음)
      const tables = managerQuery.mock.calls.map((c) => /FROM (\w+)/.exec(String(c[0]))?.[1]);
      expect(new Set(tables)).toEqual(
        new Set(['file_edit_sessions', 'file_edit_session_versions', 'edit_sessions', 'edit_session_versions', 'templates']),
      );
      for (const [sql] of managerQuery.mock.calls) {
        expect(String(sql)).toContain('WHERE id > ? ORDER BY id ASC LIMIT ?');
        expect(String(sql)).not.toMatch(/deleted_at/);
      }
    });

    it('판정할 수 없는 이름(점 없음·8자 미만·허용 밖 글자)은 남긴다', async () => {
      mockQueryBuilder.getMany.mockResolvedValueOnce([
        file('1', 'noextension1234'),
        file('2', 'a.jpg'),
        file('3', '한글이름사진파일.jpg'),
        file('4', 'eeee5555-orphan.jpg'),
      ]);
      const out = await service.findOrphanCandidates(24, 30, 200);
      expect(out.map((f) => f.id)).toEqual(['4']);
    });

    it('앞 페이지가 전부 참조 파일이면 다음 페이지를 이어 본다(배치를 막지 않게)', async () => {
      editorRows = { file_edit_sessions: [{ id: 'a', c0: 'x/storage/uploads/ffff0001-a.jpg x/storage/uploads/ffff0002-b.jpg', c1: null }] };
      mockQueryBuilder.getMany
        .mockResolvedValueOnce([file('1', 'ffff0001-a.jpg'), file('2', 'ffff0002-b.jpg')])
        .mockResolvedValueOnce([file('3', 'ffff0003-c.jpg')]);
      const out = await service.findOrphanCandidates(24, 30, 2);
      expect(out.map((f) => f.id)).toEqual(['3']);
      expect(mockQueryBuilder.skip).toHaveBeenNthCalledWith(1, 0);
      expect(mockQueryBuilder.skip).toHaveBeenNthCalledWith(2, 2);
    });

    it('SQL 후보가 없으면 편집 데이터를 읽지 않는다', async () => {
      mockQueryBuilder.getMany.mockResolvedValueOnce([]);
      expect(await service.findOrphanCandidates(24, 30, 200)).toEqual([]);
      expect(managerQuery).not.toHaveBeenCalled();
    });
  });

  describe('restore — deleted_at + expires_at 동시 해제 (O18)', () => {
    const FILE_ID = '22222222-2222-2222-2222-222222222222';
    const pastExpiry = new Date('2026-01-01T00:00:00Z');

    it('소프트삭제 + 과거 expires_at 파일은 두 컬럼을 단일 UPDATE 로 NULL 처리하고 활성 엔티티를 반환', async () => {
      const deleted = {
        id: FILE_ID,
        deletedAt: new Date('2026-09-28T00:00:00Z'),
        expiresAt: pastExpiry,
      } as FileEntity;
      const active = { id: FILE_ID, deletedAt: null, expiresAt: null } as FileEntity;
      fileRepository.findOne
        .mockResolvedValueOnce(deleted) // withDeleted 조회
        .mockResolvedValueOnce(active); // findById 재조회
      fileRepository.update.mockResolvedValue({ affected: 1, raw: [], generatedMaps: [] });

      const result = await service.restore(FILE_ID);

      expect(fileRepository.findOne).toHaveBeenNthCalledWith(1, {
        where: { id: FILE_ID },
        withDeleted: true,
      });
      expect(fileRepository.update).toHaveBeenCalledTimes(1);
      expect(fileRepository.update).toHaveBeenCalledWith(
        { id: FILE_ID },
        { deletedAt: null, expiresAt: null },
      );
      // deleted_at 만 지우는 TypeORM restore() 경로로 회귀하지 않음
      expect(fileRepository.restore).not.toHaveBeenCalled();
      expect(result).toBe(active);
      expect(result.deletedAt).toBeNull();
      expect(result.expiresAt).toBeNull();
    });

    it('이미 활성 파일은 멱등 반환 — UPDATE 없음, 예약된 expires_at 유지', async () => {
      const scheduled = { id: FILE_ID, deletedAt: null, expiresAt: pastExpiry } as FileEntity;
      fileRepository.findOne.mockResolvedValueOnce(scheduled);

      const result = await service.restore(FILE_ID);

      expect(result).toBe(scheduled);
      expect(result.expiresAt).toBe(pastExpiry);
      expect(fileRepository.update).not.toHaveBeenCalled();
      expect(fileRepository.restore).not.toHaveBeenCalled();
      expect(fileRepository.findOne).toHaveBeenCalledTimes(1);
    });

    it('없는(purge 된) 파일은 FILE_NOT_FOUND 404', async () => {
      fileRepository.findOne.mockResolvedValueOnce(null);

      const err: unknown = await service.restore(FILE_ID).catch((e: unknown) => e);

      expect(err).toBeInstanceOf(NotFoundException);
      expect((err as NotFoundException).getResponse()).toMatchObject({
        code: 'FILE_NOT_FOUND',
        details: { fileId: FILE_ID },
      });
      expect(fileRepository.update).not.toHaveBeenCalled();
    });
  });

  describe('uploadFile 크기 상한', () => {
    it('상한(100MB)을 1바이트 넘으면 FILE_TOO_LARGE(maxSize 숫자)로 거부하고 저장하지 않는다', async () => {
      const size = FILE_UPLOAD_MAX_BYTES + 1;
      const file = {
        fieldname: 'file',
        originalname: 'x.pdf',
        encoding: '7bit',
        mimetype: 'application/pdf',
        size,
        buffer: Buffer.alloc(0),
      } as Express.Multer.File;

      const error: unknown = await service
        .uploadFile(file, FileType.OTHER)
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(BadRequestException);
      expect((error as BadRequestException).getResponse()).toEqual({
        code: 'FILE_TOO_LARGE',
        message: '파일 크기가 100MB를 초과합니다.',
        details: { size, maxSize: 104857600 },
      });
      expect(objectStorage.put).not.toHaveBeenCalled();
    });

    it('STORAGE_MAX_FILE_SIZE env 값은 무시하고 상수 상한으로 검증한다', async () => {
      const put = jest.fn().mockResolvedValue({ backend: 'local' });
      const create = jest.fn((e: Partial<FileEntity>) => e as FileEntity);
      const save = jest.fn((e: FileEntity) => Promise.resolve(e));
      const module: TestingModule = await Test.createTestingModule({
        providers: [
          FilesService,
          {
            provide: getRepositoryToken(FileEntity),
            useValue: { create, save },
          },
          {
            provide: ConfigService,
            useValue: {
              get: jest.fn((key: string, defaultValue?: unknown) =>
                key === 'STORAGE_MAX_FILE_SIZE' ? '1' : defaultValue,
              ),
            },
          },
          {
            provide: ObjectStorageService,
            useValue: { get: jest.fn(), put, delete: jest.fn() },
          },
        ],
      }).compile();
      const envService = module.get<FilesService>(FilesService);
      const file = {
        fieldname: 'file',
        originalname: 'x.pdf',
        encoding: '7bit',
        mimetype: 'application/pdf',
        size: FILE_UPLOAD_MAX_BYTES,
        buffer: Buffer.alloc(0),
      } as Express.Multer.File;

      const saved = await envService.uploadFile(file, FileType.OTHER);

      expect(put).toHaveBeenCalledTimes(1);
      expect(save).toHaveBeenCalledTimes(1);
      expect(saved.fileSize).toBe(FILE_UPLOAD_MAX_BYTES);
    });
  });
});

describe('FilesService.unlinkDerivedThumbnails — 파생 썸네일 삭제', () => {
  let dir: string;
  let service: FilesService;

  beforeEach(async () => {
    dir = await fsp.mkdtemp(nodePath.join(os.tmpdir(), 'thumbs-'));
    service = Object.create(FilesService.prototype) as FilesService;
    (service as unknown as { thumbnailPath: string }).thumbnailPath = dir;
  });
  afterEach(async () => {
    await fsp.rm(dir, { recursive: true, force: true });
  });

  it('같은 이름의 _p<n>_w<n>.png 만 지우고 다른 파일은 남긴다', async () => {
    const base = 'aaaa1111-2222-photo';
    const mine = [`${base}_p1_w200.png`, `${base}_p12_w800.png`];
    const keep = [`${base}_p1_w200.jpg`, `${base}x_p1_w200.png`, `other_p1_w200.png`, `${base}_p1.png`];
    for (const n of [...mine, ...keep]) await fsp.writeFile(nodePath.join(dir, n), '');

    await expect(service.unlinkDerivedThumbnails(`${base}.pdf`)).resolves.toBe(2);
    expect((await fsp.readdir(dir)).sort()).toEqual([...keep].sort());
  });

  it('짧거나 경로 문자가 섞인 이름·폴더 없음은 0 (예외 없음)', async () => {
    await expect(service.unlinkDerivedThumbnails('../x.png')).resolves.toBe(0);
    await expect(service.unlinkDerivedThumbnails(null)).resolves.toBe(0);
    (service as unknown as { thumbnailPath: string }).thumbnailPath = nodePath.join(dir, 'missing');
    await expect(service.unlinkDerivedThumbnails('aaaa1111-photo.jpg')).resolves.toBe(0);
  });
});
