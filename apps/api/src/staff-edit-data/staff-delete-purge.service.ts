import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { EditSessionEntity } from '../edit-sessions/entities/edit-session.entity';
import { FileEntity, REPLACED_IN_SESSION_METADATA_KEY } from '../files/entities/file.entity';
import { FilesService, JobImageDir } from '../files/files.service';

/** 1회 처리 세션 수 — 남은 건은 다음 시각에 이어서 처리한다 */
export const STAFF_PURGE_BATCH = 50;

type IdRow = Record<string, unknown>;

function ids(rows: IdRow[], keys: string[]): string[] {
  const out = new Set<string>();
  for (const row of rows) {
    for (const k of keys) {
      const v = row[k];
      if (typeof v === 'string' && v.length > 0) out.add(v);
    }
  }
  return Array.from(out);
}

export interface StaffPurgeSessionResult {
  sessionId: string;
  purged: boolean;
  jobs: number;
  versions: number;
  /** 지운 세션 열·잡 파일 수(사진 제외) */
  files: number;
  /** 지운 사진 수(extraFileIds 중) */
  photos: number;
  /** 지운 파생 썸네일 파일 수 */
  thumbnails: number;
  sharedFilesKept: number;
  /** 행은 지웠지만 저장소 객체 삭제에 실패한 파일 id — 호출부가 재시도 대상으로 남긴다 */
  failedFileIds: string[];
}

/** 세션 파기 공통 옵션 */
export interface SessionPurgeOptions {
  /** 'due' = purge_after 가 지난 관리자 삭제분만(크론). 'immediate' = 삭제 여부와 상관없이 지금 */
  mode: 'due' | 'immediate';
  /** 세션 열·잡 밖에서 찾은 파일(편집기 사진) — 열·잡 파일과 같은 공유 판정을 한 번 더 거친다 */
  extraFileIds?: string[];
  /** 세션 행을 잠근 직후, 지우기 전에 부른다. 던지면 트랜잭션 전체가 되돌아간다 */
  guard?: (em: EntityManager, sessionId: string, jobRows: IdRow[]) => Promise<void>;
  /** 행을 지운 뒤 같은 트랜잭션에서 부른다(삭제 기록 INSERT 용) */
  onRowsDeleted?: (em: EntityManager, result: StaffPurgeSessionResult, fileIds: string[]) => Promise<void>;
  /**
   * 세션에 연결되지 않은 변환(CONVERT) 잡도 세션 소속으로 본다 — 이 세션의 파일을 산출물로 만든 잡이고
   * 잡 사이트가 siteId 와 같을 때만. 그 잡 행을 함께 지우고, 잡의 원본 파일도 공유 판정을 거쳐 지운다.
   * (고객이 올린 PDF 의 변환 잡은 세션 id 없이 만들어진다 — 이 옵션이 없으면 그 잡이 「다른 잡」으로 남아
   * 변환본·원본이 공유 파일로 보존된다)
   * 다시 완료해 세션에서 끊긴 이전 변환 잡은 잡 옵션의 세션 id 로 찾는다.
   * 이렇게 모은 파일을 읽기만 한 미연결 잡(검증·미리보기·배경 제거)도 함께 지운다 — 남으면 그 파일이
   * 「다른 잡이 쓰는 파일」로 보존된다.
   * 세션 열에서는 빠졌지만 이 세션의 것으로 적힌 파일(다시 완료하기 전 편집기 PDF, 바꾼 첨부 PDF)도 같은 사이트에서 찾는다.
   * 'session-site' = 잠근 세션 행의 사이트를 쓴다. 사이트가 비어 있으면 찾지 않는다.
   */
  adoptConvertJobs?: { siteId: string } | 'session-site';
}

/** 파일 1개를 읽어 결과만 내는 잡 — 세션 id 없이 만들어질 수 있다 */
const READER_JOB_TYPES = ['VALIDATE', 'RENDER_PAGES', 'CUTOUT'];

/** 잡 id 이름의 폴더에 이미지를 만드는 잡 → 저장소 폴더 */
const JOB_IMAGE_DIRS: Record<string, JobImageDir> = { RENDER_PAGES: 'content-pdf-guides', CUTOUT: 'cutouts' };

/** 변환 잡 연쇄(원본 → 변환 → 재변환) 추적 상한 */
const CONVERT_ADOPT_DEPTH = 3;

export type { IdRow as SessionPurgeRow };

/**
 * 관리자 삭제 영구 삭제 (2026-11-25).
 *
 * 대상은 관리자가 편집데이터관리에서 지운 세션 중 purge_after(삭제 + 48h)가 지난 것뿐이다.
 * 보관 중인 세션이나 고객이 지운 세션(purge_after NULL)은 건드리지 않는다 — 자동 보존기간 삭제가 아니다.
 *
 * 세션 1건마다:
 *  1) 그 세션의 워커 잡(세션 id 없이 만들어진 변환·검증·미리보기 잡 포함)을 찾고, 세션·잡이 가리키는 파일 id 를 모은다.
 *  2) 다른 세션(삭제분 포함)·다른 잡·책 자산이 함께 쓰는 파일은 남긴다.
 *  3) 트랜잭션: 잡 → 버전 → 세션 행 삭제. 세션 삭제 직전에 조건(삭제 상태·기한 경과)을 다시 확인해
 *     그사이 복구된 세션은 건너뛴다.
 *  4) 커밋 뒤 그 세션만 쓰던 파일의 저장소 객체(R2/로컬)와 files 행을 지운다(FilesService.hardDeleteEntity).
 */
@Injectable()
export class StaffDeletePurgeService {
  private readonly logger = new Logger(StaffDeletePurgeService.name);
  /** 재진입 가드 — 한 배치가 1시간을 넘기면 다음 사이클은 건너뛴다 */
  private running = false;

  constructor(
    @InjectRepository(EditSessionEntity)
    private readonly sessionRepository: Repository<EditSessionEntity>,
    @InjectRepository(FileEntity)
    private readonly fileRepository: Repository<FileEntity>,
    private readonly filesService: FilesService,
  ) {}

  @Cron('23 * * * *')
  async purgeExpired(): Promise<void> {
    if (this.running) {
      this.logger.warn('[staff-purge] 이전 실행 진행 중 — 이번 사이클 skip');
      return;
    }
    this.running = true;
    try {
      const due = await this.findDue(new Date(), STAFF_PURGE_BATCH);
      if (due.length === 0) return;
      this.logger.log(`[staff-purge] 복구 기한이 지난 관리자 삭제 세션 ${due.length}건 영구 삭제 시작`);
      let purged = 0;
      let failed = 0;
      for (const id of due) {
        try {
          const r = await this.purgeSession(id);
          if (r.purged) {
            purged++;
            this.logger.log(
              `[staff-purge] session=${id} 잡 ${r.jobs} · 버전 ${r.versions} · 파일 ${r.files} 삭제(공유 파일 ${r.sharedFilesKept} 유지)`,
            );
          }
        } catch (err) {
          failed++;
          this.logger.error(`[staff-purge] session=${id} 실패: ${(err as Error).message}`);
        }
      }
      this.logger.log(`[staff-purge] 완료 — 영구 삭제 ${purged} / 실패 ${failed}`);
    } catch (err) {
      this.logger.error(`[staff-purge] 대상 조회 실패: ${(err as Error).message}`);
    } finally {
      this.running = false;
    }
  }

  /** purge_after 가 지난 관리자 삭제 세션 id (오래된 순) */
  async findDue(now: Date, limit: number): Promise<string[]> {
    const rows: IdRow[] = await this.sessionRepository.query(
      'SELECT id FROM file_edit_sessions WHERE deleted_at IS NOT NULL AND purge_after IS NOT NULL AND purge_after <= ? ORDER BY purge_after ASC LIMIT ?',
      [now, limit],
    );
    return ids(rows, ['id']);
  }

  async purgeSession(sessionId: string): Promise<StaffPurgeSessionResult> {
    const result = await this.purgeSessionWith(sessionId, { mode: 'due', adoptConvertJobs: 'session-site' });
    if (result.failedFileIds.length > 0) {
      // 관리자 경로는 재시도 저장소가 없다 — 남은 객체는 고아 정리가 회수한다
      this.logger.warn(
        `[staff-purge] session=${sessionId} 파일 ${result.failedFileIds.length}건 객체 삭제 실패(행은 삭제됨)`,
      );
    }
    return result;
  }

  /**
   * 세션 1건 영구 삭제 — 관리자 크론과 파트너 즉시 파기가 함께 쓴다.
   * 행은 한 트랜잭션에서 지우고, 파일 객체는 커밋 뒤에 지운다(실패는 failedFileIds 로 돌려준다).
   */
  async purgeSessionWith(sessionId: string, opts: SessionPurgeOptions): Promise<StaffPurgeSessionResult> {
    const result: StaffPurgeSessionResult = {
      sessionId,
      purged: false,
      jobs: 0,
      versions: 0,
      files: 0,
      photos: 0,
      thumbnails: 0,
      sharedFilesKept: 0,
      failedFileIds: [],
    };
    const extra = new Set(opts.extraFileIds ?? []);

    const exclusiveFileIds = await this.sessionRepository.manager.transaction(async (em) => {
      const sessionRows: IdRow[] =
        opts.mode === 'due'
          ? await em.query(
              'SELECT id, cover_file_id, content_file_id, content_pdf_file_id, site_id FROM file_edit_sessions WHERE id = ? AND deleted_at IS NOT NULL AND purge_after IS NOT NULL AND purge_after <= ? FOR UPDATE',
              [sessionId, new Date()],
            )
          : await em.query(
              'SELECT id, cover_file_id, content_file_id, content_pdf_file_id, site_id FROM file_edit_sessions WHERE id = ? FOR UPDATE',
              [sessionId],
            );
      if (sessionRows.length === 0) return null; // 복구됐거나 이미 지워짐

      const jobRows: IdRow[] = await em.query(
        'SELECT id, status, file_id, output_file_id, pdf_file_id, job_type FROM worker_jobs WHERE edit_session_id = ? OR session_id = ?',
        [sessionId, sessionId],
      );
      const adoptSiteId =
        opts.adoptConvertJobs === 'session-site'
          ? (ids(sessionRows, ['site_id'])[0] ?? null)
          : (opts.adoptConvertJobs?.siteId ?? null);
      const sessionFileIds = ids(sessionRows, ['cover_file_id', 'content_file_id', 'content_pdf_file_id']);
      if (adoptSiteId) {
        sessionFileIds.push(...(await this.findDetachedFiles(em, sessionId, adoptSiteId, sessionFileIds)));
        jobRows.push(
          ...(await this.findAdoptableConvertJobs(
            em,
            sessionId,
            adoptSiteId,
            jobRows,
            sessionFileIds,
          )),
        );
        jobRows.push(
          ...(await this.findUnlinkedReaderJobs(em, sessionId, adoptSiteId, jobRows, [
            ...sessionFileIds,
            ...ids(jobRows, ['file_id', 'output_file_id', 'pdf_file_id']),
            ...extra,
          ])),
        );
      }
      if (opts.guard) await opts.guard(em, sessionId, jobRows);

      const jobIds = ids(jobRows, ['id']);
      const candidates = Array.from(
        new Set([
          ...sessionFileIds,
          ...ids(jobRows, ['file_id', 'output_file_id', 'pdf_file_id']),
          ...extra,
        ]),
      );
      const shared = await this.sharedFileIds(em, sessionId, jobIds, candidates);

      if (jobIds.length > 0) {
        const r = await em.query(`DELETE FROM worker_jobs WHERE id IN (${jobIds.map(() => '?').join(',')})`, jobIds);
        result.jobs = affected(r);
      }
      const v = await em.query('DELETE FROM file_edit_session_versions WHERE session_id = ?', [sessionId]);
      result.versions = affected(v);
      await em.query('DELETE FROM file_edit_sessions WHERE id = ?', [sessionId]);
      result.purged = true;
      result.sharedFilesKept = shared.size;
      const exclusive = candidates.filter((id) => !shared.has(id));
      if (opts.onRowsDeleted) await opts.onRowsDeleted(em, result, exclusive);
      // 이미지 폴더는 잡 id 로만 찾을 수 있다 — 커밋 전에 지워, 실패하면 행도 되돌려 다음에 다시 시도한다
      for (const job of jobRows) {
        const dir = JOB_IMAGE_DIRS[String(job.job_type)];
        if (dir) await this.filesService.removeJobImages(dir, String(job.id));
      }
      return exclusive;
    });

    if (!exclusiveFileIds) return result;

    for (const fileId of exclusiveFileIds) {
      try {
        const file = await this.fileRepository.findOne({ where: { id: fileId }, withDeleted: true });
        if (!file) continue;
        const r = await this.filesService.hardDeleteEntity(file);
        result.thumbnails += r.thumbnails;
        if (extra.has(fileId)) result.photos++;
        else result.files++;
      } catch (err) {
        result.failedFileIds.push(fileId);
        this.logger.error(`[session-purge] session=${sessionId} file=${fileId} 객체 삭제 실패: ${(err as Error).message}`);
      }
    }
    return result;
  }

  /**
   * 세션 열에서 빠진 이 세션의 파일 — 같은 사이트에서 파일 metadata 의 세션 id 로 찾는다.
   *  - 편집기·워커가 만든 PDF(editSessionId): 변환 없이 다시 완료했거나 올린 뒤 완료하지 않은 것
   *  - 고객이 바꾸거나 뺀 첨부 PDF(replacedInSessionId)
   * 다른 곳에서도 쓰는지는 호출부의 공유 판정이 가른다.
   */
  private async findDetachedFiles(
    em: EntityManager,
    sessionId: string,
    siteId: string,
    known: string[],
  ): Promise<string[]> {
    const rows: IdRow[] = await em.query(
      `SELECT id FROM files WHERE site_id = ? AND ((JSON_UNQUOTE(JSON_EXTRACT(metadata, '$.editSessionId')) = ? AND (JSON_UNQUOTE(JSON_EXTRACT(metadata, '$.generatedBy')) = 'editor' OR JSON_UNQUOTE(JSON_EXTRACT(metadata, '$.generatedBy')) LIKE 'worker-%')) OR JSON_UNQUOTE(JSON_EXTRACT(metadata, '$.${REPLACED_IN_SESSION_METADATA_KEY}')) = ?)`,
      [siteId, sessionId, sessionId],
    );
    return ids(rows, ['id']).filter((id) => !known.includes(id));
  }

  /**
   * 세션 파일(과 이미 찾은 잡의 파일)을 산출물로 만든, 세션 미연결 변환 잡 — 같은 사이트만.
   * 다른 세션(삭제분 포함)도 쓰는 산출물의 잡은 데려오지 않는다 — 그 세션이 원본을 잃지 않게 남긴다.
   * 찾은 잡의 원본으로 다시 찾는다(연쇄 변환). 행을 잠가 동시 삭제·재사용과 겹치지 않게 한다.
   */
  private async findAdoptableConvertJobs(
    em: EntityManager,
    sessionId: string,
    siteId: string,
    known: IdRow[],
    sessionFileIds: string[],
  ): Promise<IdRow[]> {
    const seen = new Set(ids(known, ['id']));
    const adopted: IdRow[] = [];
    const adopt = async (rows: IdRow[]): Promise<IdRow[]> => {
      const found = rows.filter((r) => typeof r.id === 'string' && !seen.has(r.id));
      const elsewhere = await this.usedByOtherSessions(em, sessionId, ids(found, ['output_file_id']));
      const fresh = found.filter((r) => !elsewhere.has(String(r.output_file_id)));
      for (const r of fresh) seen.add(String(r.id));
      adopted.push(...fresh);
      return fresh;
    };

    // 이 세션을 완료할 때 만든 변환 잡(다시 완료하기 전 것 포함). 조건에 색인이 없어 먼저 잠그지 않고 찾는다
    const byOption = ids(
      await em.query(
        `SELECT id FROM worker_jobs WHERE job_type = 'CONVERT' AND edit_session_id IS NULL AND session_id IS NULL AND site_id = ? AND JSON_UNQUOTE(JSON_EXTRACT(options, '$.editSessionId')) = ?`,
        [siteId, sessionId],
      ),
      ['id'],
    );
    const completed =
      byOption.length > 0
        ? await adopt(
            await em.query(
              `SELECT id, status, file_id, output_file_id, pdf_file_id, job_type FROM worker_jobs WHERE id IN (${byOption.map(() => '?').join(',')}) FOR UPDATE`,
              byOption,
            ),
          )
        : [];

    let frontier = Array.from(
      new Set([
        ...sessionFileIds,
        ...ids(known, ['file_id', 'output_file_id', 'pdf_file_id']),
        ...ids(completed, ['file_id']),
      ]),
    );
    for (let depth = 0; depth < CONVERT_ADOPT_DEPTH && frontier.length > 0; depth++) {
      const rows: IdRow[] = await em.query(
        `SELECT id, status, file_id, output_file_id, pdf_file_id, job_type FROM worker_jobs WHERE job_type = 'CONVERT' AND edit_session_id IS NULL AND session_id IS NULL AND site_id = ? AND output_file_id IN (${frontier.map(() => '?').join(',')}) FOR UPDATE`,
        [siteId, ...frontier],
      );
      frontier = ids(await adopt(rows), ['file_id']);
    }
    return adopted;
  }

  /**
   * 지울 파일을 읽기만 한 세션 미연결 잡 — 같은 사이트이거나 사이트가 기록되지 않은 것만.
   * 다른 세션도 쓰는 파일의 잡과 책 확정 기록이 가리키는 잡은 남긴다(그 파일도 공유로 남는다).
   */
  private async findUnlinkedReaderJobs(
    em: EntityManager,
    sessionId: string,
    siteId: string,
    known: IdRow[],
    fileIds: string[],
  ): Promise<IdRow[]> {
    const unique = Array.from(new Set(fileIds));
    const elsewhere = await this.usedByOtherSessions(em, sessionId, unique);
    const mine = unique.filter((id) => !elsewhere.has(id));
    if (mine.length === 0) return [];
    const rows: IdRow[] = await em.query(
      `SELECT id, status, file_id, output_file_id, pdf_file_id, job_type FROM worker_jobs WHERE job_type IN (${READER_JOB_TYPES.map(() => '?').join(',')}) AND edit_session_id IS NULL AND session_id IS NULL AND (site_id = ? OR site_id IS NULL) AND file_id IN (${mine.map(() => '?').join(',')}) FOR UPDATE`,
      [...READER_JOB_TYPES, siteId, ...mine],
    );
    const jobIds = ids(rows, ['id']);
    if (jobIds.length === 0) return [];
    // 두 테이블의 문자 정렬이 달라 열끼리 비교하면 오류가 난다 — 값으로 따로 찾는다
    const inBooks = ids(
      await em.query(
        `SELECT validate_job_id FROM book_finalizations WHERE validate_job_id IN (${jobIds.map(() => '?').join(',')})`,
        jobIds,
      ),
      ['validate_job_id'],
    );
    const skip = new Set([...ids(known, ['id']), ...inBooks]);
    return rows.filter((r) => typeof r.id === 'string' && !skip.has(r.id));
  }

  /** 파일 중 다른 세션(삭제분 포함)의 표지·내지로 쓰이는 것 */
  private async usedByOtherSessions(em: EntityManager, sessionId: string, fileIds: string[]): Promise<Set<string>> {
    if (fileIds.length === 0) return new Set();
    const inList = fileIds.map(() => '?').join(',');
    const rows: IdRow[] = await em.query(
      `SELECT cover_file_id, content_file_id, content_pdf_file_id FROM file_edit_sessions WHERE id <> ? AND (cover_file_id IN (${inList}) OR content_file_id IN (${inList}) OR content_pdf_file_id IN (${inList}))`,
      [sessionId, ...fileIds, ...fileIds, ...fileIds],
    );
    return new Set(ids(rows, ['cover_file_id', 'content_file_id', 'content_pdf_file_id']).filter((id) => fileIds.includes(id)));
  }

  /** 후보 파일 중 이 세션·잡 밖에서도 쓰이는 것 — 다른 세션(삭제분 포함)·다른 잡·책 자산 */
  private async sharedFileIds(
    em: EntityManager,
    sessionId: string,
    jobIds: string[],
    candidates: string[],
  ): Promise<Set<string>> {
    if (candidates.length === 0) return new Set();
    const shared = await this.usedByOtherSessions(em, sessionId, candidates);
    const inList = candidates.map(() => '?').join(',');
    const keep = (rows: IdRow[], keys: string[]): void => {
      for (const id of ids(rows, keys)) if (candidates.includes(id)) shared.add(id);
    };

    const notMine = jobIds.length > 0 ? ` AND id NOT IN (${jobIds.map(() => '?').join(',')})` : '';
    keep(
      await em.query(
        `SELECT file_id, output_file_id, pdf_file_id FROM worker_jobs WHERE (file_id IN (${inList}) OR output_file_id IN (${inList}) OR pdf_file_id IN (${inList}))${notMine}`,
        [...candidates, ...candidates, ...candidates, ...jobIds],
      ),
      ['file_id', 'output_file_id', 'pdf_file_id'],
    );

    keep(await em.query(`SELECT file_id FROM book_assets WHERE file_id IN (${inList})`, candidates), ['file_id']);
    keep(
      await em.query(`SELECT output_file_id FROM book_finalizations WHERE output_file_id IN (${inList})`, candidates),
      ['output_file_id'],
    );
    return shared;
  }
}

/** mysql2 DELETE 결과의 affectedRows (TypeORM query 반환 형태가 드라이버마다 달라 방어적으로 읽는다) */
function affected(result: unknown): number {
  if (result && typeof result === 'object') {
    const rec = result as Record<string, unknown>;
    if (typeof rec.affectedRows === 'number') return rec.affectedRows;
    if (Array.isArray(result) && result.length > 1 && typeof result[1] === 'number') return result[1];
  }
  return 0;
}
