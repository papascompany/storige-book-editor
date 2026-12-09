/**
 * 파트너 세션 잠금(2026-12-09) — metadata.lock 이 있으면 고객(소유자·게스트)의 저장·완료·삭제·버전 복원은
 * 409 SESSION_LOCKED. 운영자·staff 경로는 잠금과 무관. 고객 PATCH 로 잠금 키를 쓰거나 지울 수 없다.
 * 잠기지 않은 완료 세션은 종전대로 다시 저장·완료할 수 있다(오너 결정: 관리자 다운로드 전까지 수정 허용).
 */
import 'reflect-metadata';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { HttpException } from '@nestjs/common';
import { EditSessionsService, StaffCallerContext, mergeSessionMetadata } from './edit-sessions.service';
import { EditSessionEntity, SessionStatus } from './entities/edit-session.entity';
import { EditSessionVersionEntity } from './entities/edit-session-version.entity';
import { WorkerJobsService } from '../worker-jobs/worker-jobs.service';
import { TemplateSetsService } from '../templates/template-sets.service';
import { FileEntity } from '../files/entities/file.entity';
import { PartnerOperatorAuditWriter } from '../auth/partner-operator/partner-operator-audit.writer';
import type { PartnerOperatorGrant } from '../auth/partner-operator/partner-operator.types';
import { sessionLockOf } from './session-lock';

const SITE_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const MEMBER = '11111111-1111-4111-8111-111111111111';
const GUEST = '33333333-3333-4333-8333-333333333333';
const VERSION_ID = '55555555-5555-4555-8555-555555555555';
const ACTOR = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const LOCK = { at: '2026-12-09T03:00:00.000Z', by: 'partner', reason: '다운로드' };

async function httpError(p: Promise<unknown>): Promise<{ status: number; body: Record<string, unknown> }> {
  try {
    await p;
  } catch (e) {
    if (e instanceof HttpException) return { status: e.getStatus(), body: e.getResponse() as Record<string, unknown> };
    throw e;
  }
  throw new Error('expected rejection');
}

const session = (id: string, extra: Partial<EditSessionEntity> = {}): EditSessionEntity =>
  ({
    id,
    memberSeqno: 777,
    orderSeqno: 5,
    guestToken: null,
    guestExpiresAt: null,
    siteId: SITE_A,
    status: SessionStatus.COMPLETE,
    canvasData: [{ page: 1 }],
    metadata: { theme: 'x' },
    contentPdfFileId: null,
    contentPdfMode: null,
    coverFileId: null,
    contentFileId: null,
    templateSetId: null,
    mode: 'both',
    createdAt: new Date(),
    ...extra,
  }) as unknown as EditSessionEntity;

const staffCtx = (): StaffCallerContext => ({ userId: ACTOR, global: true, siteIds: [], canDelete: true });
const opGrant = (): PartnerOperatorGrant => ({
  grantId: '44444444-4444-4444-8444-444444444444',
  operatorId: 'op-1',
  operatorName: '운영자',
  siteId: SITE_A,
  sessionIds: [MEMBER],
  capabilities: ['edit', 'delete'],
  grantExpiresAt: Math.floor(Date.now() / 1000) + 3600,
});

describe('EditSessionsService — 파트너 세션 잠금', () => {
  let service: EditSessionsService;
  let table: Record<string, EditSessionEntity>;
  const sessionRepo = {
    findOne: jest.fn(),
    save: jest.fn(),
    update: jest.fn(),
    softDelete: jest.fn(),
    create: jest.fn(),
    find: jest.fn(),
    createQueryBuilder: jest.fn(),
    manager: { createQueryBuilder: jest.fn(), query: jest.fn().mockResolvedValue([]) },
  };
  const versionRepo = {
    find: jest.fn().mockResolvedValue([]),
    findOne: jest.fn(),
    create: jest.fn((v: Record<string, unknown>) => ({ id: 'ver', ...v })),
    save: jest.fn(async (v: Record<string, unknown>) => v),
    delete: jest.fn(),
  };
  const audit = { recordOrThrow: jest.fn(), recordBestEffort: jest.fn() };

  const lockRow = (id: string) => {
    table[id] = { ...table[id], metadata: { ...(table[id].metadata ?? {}), lock: LOCK } } as EditSessionEntity;
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    table = {
      [MEMBER]: session(MEMBER),
      [GUEST]: session(GUEST, { memberSeqno: 0, guestToken: 'g-token', guestExpiresAt: new Date(Date.now() + 3600_000) }),
    };
    sessionRepo.findOne.mockImplementation(async (opts: { where: { id: string } }) => {
      const s = table[opts.where.id];
      return s ? { ...s, metadata: s.metadata ? { ...s.metadata } : s.metadata } : null;
    });
    sessionRepo.save.mockImplementation(async (s: EditSessionEntity) => s);
    sessionRepo.update.mockImplementation(async (id: string, patch: Partial<EditSessionEntity>) => {
      table[id] = { ...table[id], ...patch } as EditSessionEntity;
      return { affected: 1 };
    });
    sessionRepo.softDelete.mockResolvedValue({ affected: 1 });
    versionRepo.findOne.mockResolvedValue({ id: VERSION_ID, sessionId: MEMBER, canvasData: [{ page: 9 }] });
    audit.recordOrThrow.mockResolvedValue(undefined);
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EditSessionsService,
        { provide: getRepositoryToken(EditSessionEntity), useValue: sessionRepo },
        { provide: getRepositoryToken(EditSessionVersionEntity), useValue: versionRepo },
        { provide: WorkerJobsService, useValue: { createValidationJob: jest.fn().mockResolvedValue({ id: 'j' }) } },
        { provide: TemplateSetsService, useValue: { findOneWithTemplates: jest.fn(), findOne: jest.fn() } },
        { provide: getRepositoryToken(FileEntity), useValue: { findOne: jest.fn() } },
        { provide: PartnerOperatorAuditWriter, useValue: audit },
      ],
    }).compile();
    service = module.get(EditSessionsService);
  });

  it('잠기지 않은 완료 세션: 소유자 재저장(editing 복귀)·재완료 허용 — 종전 동작 유지', async () => {
    const saved = await service.update(MEMBER, { canvasData: [{ x: 1 }], status: SessionStatus.EDITING } as never, 777, { siteId: SITE_A });
    expect(saved.status).toBe(SessionStatus.EDITING);
    const done = await service.complete(MEMBER, 777, { siteId: SITE_A });
    expect(done.status).toBe(SessionStatus.COMPLETE);
  });

  it('잠긴 세션: 소유자 저장·완료·삭제·버전 복원 → 409 SESSION_LOCKED, 저장 없음', async () => {
    lockRow(MEMBER);
    for (const p of [
      service.update(MEMBER, { canvasData: [{ x: 1 }] }, 777, { siteId: SITE_A }),
      service.complete(MEMBER, 777, { siteId: SITE_A }),
      service.delete(MEMBER, 777, { siteId: SITE_A }),
      service.restoreVersion(MEMBER, VERSION_ID, 777),
    ]) {
      const r = await httpError(p);
      expect(r.status).toBe(409);
      expect(r.body.code).toBe('SESSION_LOCKED');
      expect((r.body.details as { lockedAt: string }).lockedAt).toBe(LOCK.at);
    }
    expect(sessionRepo.save).not.toHaveBeenCalled();
    expect(sessionRepo.softDelete).not.toHaveBeenCalled();
  });

  it('잠긴 게스트 세션: 게스트 저장도 409', async () => {
    lockRow(GUEST);
    const r = await httpError(service.update(GUEST, { canvasData: [] }, 0, { siteId: SITE_A }, { guestVerified: true } as never));
    expect(r.status).toBe(409);
  });

  it('잠긴 세션: 운영자·staff 경로는 잠금과 무관(저장·완료), 저장 후에도 잠금 유지', async () => {
    lockRow(MEMBER);
    await service.update(MEMBER, { metadata: { note: 'op' } }, 0, { partnerOperator: opGrant() });
    await service.complete(MEMBER, 0, { role: 'ADMIN', staff: staffCtx() });
    await service.restoreVersion(MEMBER, VERSION_ID, 0, null, { bypassLock: true });
    const savedMetas = sessionRepo.save.mock.calls
      .map((c) => (c[0] as { metadata?: Record<string, unknown> }).metadata)
      .filter((m): m is Record<string, unknown> => !!m);
    expect(savedMetas.length).toBeGreaterThan(0);
    for (const m of savedMetas) expect(sessionLockOf(m)?.at).toBe(LOCK.at);
  });

  it('처리 도중 잠금(저장 직전 재확인): 읽을 때 안 잠겼어도 저장 직전 DB 에 잠금이 있으면 409', async () => {
    let calls = 0;
    sessionRepo.findOne.mockImplementation(async (opts: { where: { id: string } }) => {
      calls += 1;
      const s = table[opts.where.id];
      // 첫 조회(findById)는 잠금 전, 그 뒤(저장 직전 재확인)는 잠금 후
      return calls === 1 ? { ...s } : { ...s, metadata: { ...(s.metadata ?? {}), lock: LOCK } };
    });
    const r = await httpError(service.update(MEMBER, { canvasData: [{ x: 2 }] }, 777, { siteId: SITE_A }));
    expect(r.body.code).toBe('SESSION_LOCKED');
    expect(sessionRepo.save).not.toHaveBeenCalled();
  });

  it('클라이언트 PATCH 로 lock 키를 쓰거나 지울 수 없다(서버 소유 키)', () => {
    expect(mergeSessionMetadata({ lock: LOCK, a: 1 }, { lock: null, a: 2 })).toEqual({ lock: LOCK, a: 2 });
    expect(mergeSessionMetadata({ a: 1 }, { lock: LOCK })).toEqual({ a: 1 });
  });

  it('setPartnerLock: 잠금(사유 기록)·멱등·해제', async () => {
    const first = await service.setPartnerLock(MEMBER, { reason: '인쇄 파일 수령' });
    expect(first?.reason).toBe('인쇄 파일 수령');
    expect(sessionLockOf(table[MEMBER].metadata)?.at).toBe(first?.at);
    expect((table[MEMBER].metadata as Record<string, unknown>).theme).toBe('x');
    sessionRepo.update.mockClear();
    const again = await service.setPartnerLock(MEMBER, { reason: '다른 사유' });
    expect(again).toEqual(first);
    expect(sessionRepo.update).not.toHaveBeenCalled();
    expect(await service.setPartnerLock(MEMBER, null)).toBeNull();
    expect(sessionLockOf(table[MEMBER].metadata)).toBeNull();
    expect((table[MEMBER].metadata as Record<string, unknown>).theme).toBe('x');
    // 해제 후 소유자 저장 다시 허용
    await expect(service.update(MEMBER, { canvasData: [{ x: 3 }] }, 777, { siteId: SITE_A })).resolves.toBeDefined();
  });
});
