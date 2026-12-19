import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { ErrV1, WorkerJobStatus } from '@storige/types';
import { Brackets, EntityManager, IsNull, LessThan, Not, Repository } from 'typeorm';
import { CurrentSitePayload } from '../auth/decorators/current-site.decorator';
import { isPartnerSessionPurgeEnabled, partnerSessionPurgeSites } from '../config/feature-flags';
import { FileEntity } from '../files/entities/file.entity';
import { FilesService } from '../files/files.service';
import { collectFileNameTokens } from '../files/editor-data-references';
import { PartnerApiException } from '../partner-api/http/partner-api.exceptions';
import {
  SessionPurgeRow,
  StaffDeletePurgeService,
  StaffPurgeSessionResult,
} from '../staff-edit-data/staff-delete-purge.service';
import {
  PartnerSessionPurgeDto,
  PartnerSessionPurgeStatusView,
  PartnerSessionPurgeView,
} from './dto/partner-session-purge.dto';
import {
  PartnerSessionPurgeCounts,
  PartnerSessionPurgeEntity,
} from './entities/partner-session-purge.entity';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 사진 후보 조회 시 IN 절 한 번에 넣는 이름 수 */
const NAME_CHUNK = 200;

/** 파기 기록 보존 기간 */
export const PURGE_RECORD_RETENTION_MS = 3 * 365 * 24 * 60 * 60 * 1000;

/** 파기를 막는 잡 상태 — 끝나면서 산출물을 다시 쓸 수 있다 */
const ACTIVE_JOB_STATUSES: ReadonlySet<string> = new Set([WorkerJobStatus.PENDING, WorkerJobStatus.PROCESSING]);

interface SessionRow {
  id: string;
  site_id: string | null;
  member_seqno: number | string | null;
  metadata: unknown;
}

/**
 * 파트너 세션 즉시 파기 (2026-12-19).
 *
 * POST /api/v1/sessions/:id/purge — 사이트 편집기 키 + 본문 memberSeqno 대조. 요청 안에서 바로 영구 삭제한다
 * (복구창 없음). 대상:
 *  - 세션 행·버전 행·세션 잡 행(StaffDeletePurgeService.purgeSessionWith 'immediate')
 *  - 세션 열·잡이 가리키는 파일(변환 전 원본·산출 PDF 포함), 그 파일의 파생 썸네일
 *  - 세션·버전 canvas 가 URL 로 쓰는 업로드 사진 중 다른 편집 데이터·세션·잡·책 자산이 쓰지 않는 것
 * 같은 트랜잭션에서 파기 기록(partner_session_purges)을 남기고, 저장소 객체 삭제 실패분은 기록에 남겨
 * 재시도 크론이 지운다.
 *
 * 범위 판정은 lock 과 같다(사이트 일치·launch env 일치, 런처 밖 세션은 live 키만). 삭제된 세션도 찾는다.
 * 회원 번호가 다르거나 게스트 세션이면 404 — 존재 여부를 드러내지 않는다.
 */
@Injectable()
export class PartnerSessionPurgeService {
  private readonly logger = new Logger(PartnerSessionPurgeService.name);
  private retrying = false;

  constructor(
    @InjectRepository(PartnerSessionPurgeEntity)
    private readonly purgeRepository: Repository<PartnerSessionPurgeEntity>,
    @InjectRepository(FileEntity)
    private readonly fileRepository: Repository<FileEntity>,
    private readonly staffPurge: StaffDeletePurgeService,
    private readonly filesService: FilesService,
  ) {}

  // ── 라우트 ────────────────────────────────────────────────────────────

  async purge(
    site: CurrentSitePayload | undefined,
    sessionId: string,
    dto: PartnerSessionPurgeDto,
    requestId?: string,
  ): Promise<PartnerSessionPurgeView> {
    const caller = this.assertCaller(site);
    if (!UUID.test(sessionId)) throw this.notFound(sessionId);
    const member = Number(dto.memberSeqno);

    const prior = await this.findRecord(caller.siteId, sessionId);
    if (prior) {
      if (Number(prior.memberSeqno) !== member) throw this.notFound(sessionId);
      return this.view(prior, 'alreadyPurged');
    }

    const session = await this.findSession(caller, sessionId);
    if (!session || Number(session.member_seqno ?? 0) !== member || !(member > 0)) {
      throw this.notFound(sessionId);
    }

    // 사진 — 이 세션·버전 canvas 가 쓰는 업로드 파일 중 다른 곳에서 쓰이지 않는 것
    const photoCandidates = await this.findPhotoCandidates(sessionId, caller.siteId, member);
    const photoIds: string[] = [];
    let photosShared = 0;
    if (photoCandidates.length > 0) {
      const elsewhere = await this.filesService.collectEditorReferencedNames(sessionId);
      for (const f of photoCandidates) {
        if (elsewhere.has(f.fileName)) photosShared++;
        else photoIds.push(f.id);
      }
    }
    const photoIdSet = new Set(photoIds);

    const reason = typeof dto.reason === 'string' && dto.reason.trim() ? dto.reason.trim() : null;
    const purgedAt = new Date();
    const holder: { record?: PartnerSessionPurgeEntity } = {};

    let result: StaffPurgeSessionResult;
    try {
      result = await this.staffPurge.purgeSessionWith(sessionId, {
        mode: 'immediate',
        extraFileIds: photoIds,
        adoptConvertJobs: { siteId: caller.siteId },
        guard: (em, id, jobs) => this.assertPurgeable(em, id, jobs),
        onRowsDeleted: async (em, r, fileIds) => {
          const planned = fileIds.filter((id) => photoIdSet.has(id)).length;
          const record = em.getRepository(PartnerSessionPurgeEntity).create({
            sessionId,
            siteId: caller.siteId,
            memberSeqno: member,
            purgedAt,
            reason,
            counts: {
              versions: r.versions,
              jobs: r.jobs,
              files: fileIds.length - planned,
              photos: planned,
              thumbnails: 0,
              sharedKept: r.sharedFilesKept + photosShared,
            },
            // 커밋 뒤 객체 삭제가 끝나면 비운다 — 그 사이 프로세스가 죽어도 재시도 크론이 이어 지운다
            pendingFileIds: fileIds.length > 0 ? fileIds : null,
            requestId: requestId ? requestId.slice(0, 64) : null,
          });
          await em.getRepository(PartnerSessionPurgeEntity).insert(record);
          holder.record = record;
        },
      });
    } catch (err) {
      if (err instanceof PartnerApiException) throw err;
      this.logger.error(`[partner-purge] session=${sessionId} site=${caller.siteId} 실패: ${(err as Error).message}`);
      throw err;
    }

    if (!result.purged || !holder.record) {
      // 그사이 다른 요청이 먼저 지웠다 — 그 기록으로 답한다
      const raced = await this.findRecord(caller.siteId, sessionId);
      if (raced && Number(raced.memberSeqno) === member) return this.view(raced, 'alreadyPurged');
      throw this.notFound(sessionId);
    }

    const saved = holder.record;
    saved.counts = { ...saved.counts, thumbnails: result.thumbnails };
    saved.pendingFileIds = result.failedFileIds.length > 0 ? result.failedFileIds : null;
    await this.purgeRepository.update(
      { sessionId },
      { counts: saved.counts, pendingFileIds: saved.pendingFileIds },
    );
    this.logger.log(
      `[partner-purge] session=${sessionId} site=${caller.siteId} 버전 ${saved.counts.versions} · 잡 ${saved.counts.jobs} · 파일 ${saved.counts.files} · 사진 ${saved.counts.photos} · 썸네일 ${saved.counts.thumbnails} · 공유 유지 ${saved.counts.sharedKept} · 재시도 ${saved.pendingFileIds?.length ?? 0}`,
    );
    return this.view(saved, 'purged');
  }

  async status(site: CurrentSitePayload | undefined, sessionId: string): Promise<PartnerSessionPurgeStatusView> {
    const caller = this.assertCaller(site);
    const record = UUID.test(sessionId) ? await this.findRecord(caller.siteId, sessionId) : null;
    if (!record) return { sessionId, state: 'none' };
    const v = this.view(record, 'purged');
    return { sessionId, state: 'purged', purgedAt: v.purgedAt, counts: v.counts, pendingObjects: v.pendingObjects };
  }

  // ── 크론 ─────────────────────────────────────────────────────────────

  /** 저장소 객체 삭제 재시도 — 매시 41분 */
  @Cron('41 * * * *')
  async retryPendingObjects(): Promise<void> {
    if (this.retrying) return;
    this.retrying = true;
    try {
      const rows = await this.purgeRepository.find({ where: { pendingFileIds: Not(IsNull()) }, take: 50 });
      for (const row of rows) {
        const left: string[] = [];
        let thumbnails = 0;
        for (const fileId of row.pendingFileIds ?? []) {
          try {
            const file = await this.fileRepository.findOne({ where: { id: fileId }, withDeleted: true });
            if (file) thumbnails += (await this.filesService.hardDeleteEntity(file)).thumbnails;
          } catch (err) {
            left.push(fileId);
            this.logger.warn(`[partner-purge] 재시도 실패 session=${row.sessionId} file=${fileId}: ${(err as Error).message}`);
          }
        }
        await this.purgeRepository.update(
          { sessionId: row.sessionId },
          {
            pendingFileIds: left.length > 0 ? left : null,
            counts: { ...row.counts, thumbnails: (row.counts?.thumbnails ?? 0) + thumbnails },
          },
        );
      }
    } catch (err) {
      this.logger.error(`[partner-purge] 재시도 조회 실패: ${(err as Error).message}`);
    } finally {
      this.retrying = false;
    }
  }

  /** 보존 기간(3년)이 지난 파기 기록 삭제 — 매일 04:51 */
  @Cron('51 4 * * *')
  async expireRecords(now: Date = new Date()): Promise<number> {
    try {
      const r = await this.purgeRepository.delete({
        purgedAt: LessThan(new Date(now.getTime() - PURGE_RECORD_RETENTION_MS)),
        pendingFileIds: IsNull(),
      });
      return r.affected ?? 0;
    } catch (err) {
      this.logger.error(`[partner-purge] 기록 보존 정리 실패: ${(err as Error).message}`);
      return 0;
    }
  }

  // ── 내부 ─────────────────────────────────────────────────────────────

  private assertCaller(site: CurrentSitePayload | undefined): CurrentSitePayload {
    if (!isPartnerSessionPurgeEnabled() || (site?.siteId && !partnerSessionPurgeSites().has(site.siteId))) {
      throw new PartnerApiException(
        ErrV1.ERR_SERVICE_UNAVAILABLE,
        503,
        '세션 파기 기능이 이 사이트에 열려 있지 않습니다',
      );
    }
    if (!site?.siteId || site.role !== 'editor') {
      throw new PartnerApiException(ErrV1.ERR_FORBIDDEN, 403, '사이트 편집기 키만 호출할 수 있습니다');
    }
    return site;
  }

  private notFound(sessionId: string): PartnerApiException {
    return new PartnerApiException(ErrV1.ERR_NOT_FOUND, 404, `세션 '${sessionId}' 을(를) 찾을 수 없습니다`);
  }

  private async findRecord(siteId: string, sessionId: string): Promise<PartnerSessionPurgeEntity | null> {
    const row = await this.purgeRepository.findOne({ where: { sessionId } });
    return row && row.siteId === siteId ? row : null;
  }

  /** 삭제분 포함 세션 — 사이트·env 범위 밖이면 null(lock 의 findSessionForSite 와 같은 규칙) */
  private async findSession(site: CurrentSitePayload, sessionId: string): Promise<SessionRow | null> {
    const rows: SessionRow[] = await this.purgeRepository.manager.query(
      'SELECT id, site_id, member_seqno, metadata FROM file_edit_sessions WHERE id = ?',
      [sessionId],
    );
    const row = rows[0];
    if (!row || !row.site_id || row.site_id !== site.siteId) return null;
    const callerEnv = site.env === 'test' ? 'test' : 'live';
    const launch = parseJson(row.metadata)?.launch as { env?: unknown } | undefined;
    if (!launch) return callerEnv === 'live' ? row : null;
    return launch.env === callerEnv ? row : null;
  }

  /** 세션·버전 canvas 의 업로드 URL 이름 → files 행(사이트 NULL 또는 호출 사이트, 회원 NULL 또는 세션 회원) */
  private async findPhotoCandidates(sessionId: string, siteId: string, member: number): Promise<FileEntity[]> {
    const names = new Set<string>();
    const sources: Array<Array<{ c: unknown }>> = [
      await this.purgeRepository.manager.query('SELECT canvas_data AS c FROM file_edit_sessions WHERE id = ?', [sessionId]),
      await this.purgeRepository.manager.query(
        'SELECT canvas_data AS c FROM file_edit_session_versions WHERE session_id = ?',
        [sessionId],
      ),
    ];
    for (const rows of sources) for (const r of rows) collectFileNameTokens(r.c, names);
    if (names.size === 0) return [];

    const all = Array.from(names);
    const out: FileEntity[] = [];
    for (let i = 0; i < all.length; i += NAME_CHUNK) {
      const chunk = all.slice(i, i + NAME_CHUNK);
      const found = await this.fileRepository
        .createQueryBuilder('f')
        .withDeleted()
        .where('f.file_name IN (:...chunk)', { chunk })
        .andWhere('f.file_path LIKE :uploads', { uploads: '%/uploads/%' })
        .andWhere(new Brackets((b) => b.where('f.site_id IS NULL').orWhere('f.site_id = :siteId', { siteId })))
        .andWhere(
          new Brackets((b) => b.where('f.member_seqno IS NULL').orWhere('f.member_seqno = :member', { member })),
        )
        .getMany();
      out.push(...found);
    }
    return out;
  }

  /** 책에 연결된 세션·처리 중인 잡이 있는 세션은 파기하지 않는다(409) */
  private async assertPurgeable(em: EntityManager, sessionId: string, jobs: SessionPurgeRow[]): Promise<void> {
    const books: unknown[] = await em.query('SELECT id FROM books WHERE edit_session_id = ? LIMIT 1', [sessionId]);
    const active = jobs.some((j) => ACTIVE_JOB_STATUSES.has(String(j.status ?? '')));
    if (books.length > 0 || active) {
      throw new PartnerApiException(
        ErrV1.ERR_SESSION_PURGE_BLOCKED,
        409,
        books.length > 0
          ? '책에 연결된 세션은 파기할 수 없습니다'
          : '처리 중인 작업이 있어 지금은 파기할 수 없습니다(작업이 끝난 뒤 다시 요청)',
      );
    }
  }

  private view(r: PartnerSessionPurgeEntity, state: PartnerSessionPurgeView['state']): PartnerSessionPurgeView {
    const c = (r.counts ?? {}) as Partial<PartnerSessionPurgeCounts>;
    return {
      sessionId: r.sessionId,
      state,
      purgedAt: new Date(r.purgedAt).toISOString(),
      counts: {
        versions: c.versions ?? 0,
        jobs: c.jobs ?? 0,
        files: c.files ?? 0,
        photos: c.photos ?? 0,
        thumbnails: c.thumbnails ?? 0,
        sharedKept: c.sharedKept ?? 0,
      },
      pendingObjects: r.pendingFileIds?.length ?? 0,
    };
  }
}

function parseJson(v: unknown): Record<string, unknown> | null {
  if (v && typeof v === 'object') return v as Record<string, unknown>;
  if (typeof v !== 'string' || !v) return null;
  try {
    const parsed: unknown = JSON.parse(v);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
