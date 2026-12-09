/**
 * 세션 버전 조회 — 실제 MariaDB 회귀 테스트(2026-12-09).
 *
 * 관계 조건(session.id) + select + order + take 1(findOne)을 함께 쓰면 TypeORM 이 DISTINCT 서브쿼리를 만들고
 * 바깥 ORDER BY 가 `distinctAlias.<엔티티>_created_at` 을 참조한다. select 에 createdAt 이 없으면 MariaDB 가
 * `Unknown column 'distinctAlias.EditSessionVersionEntity_created_at'` 로 실패한다(sqlite·mock 단위 테스트는 못 잡음).
 * 운영 증상: 내용이 있는 세션에서 관리자 「편집기 열기」가 503 STAFF_BASELINE_UNAVAILABLE.
 *
 * 실행: STORIGE_MARIADB_TEST_URL=mysql://root:pw@127.0.0.1:33306/storige_test npx jest edit-sessions.versions.mariadb
 * (빈 시험용 DB 를 가리켜야 한다 — 테이블을 지우고 다시 만든다). 변수가 없으면 건너뛴다.
 */
import { Logger } from '@nestjs/common';
import { DataSource, Repository } from 'typeorm';
import { EditSessionsService } from './edit-sessions.service';
import { EditSessionEntity, SessionMode } from './entities/edit-session.entity';
import { EditSessionVersionEntity } from './entities/edit-session-version.entity';
import { FileEntity } from '../files/entities/file.entity';

const URL = process.env.STORIGE_MARIADB_TEST_URL;
const describeDb = URL ? describe : describe.skip;

describeDb('세션 버전 조회 — MariaDB 실행', () => {
  let ds: DataSource;
  let sessions: Repository<EditSessionEntity>;
  let versions: Repository<EditSessionVersionEntity>;
  let service: EditSessionsService;

  beforeAll(async () => {
    ds = new DataSource({
      type: 'mariadb',
      url: URL,
      entities: [EditSessionEntity, EditSessionVersionEntity, FileEntity],
      synchronize: true,
      dropSchema: true,
    });
    await ds.initialize();
    sessions = ds.getRepository(EditSessionEntity);
    versions = ds.getRepository(EditSessionVersionEntity);
    service = new EditSessionsService(sessions, versions, {} as never, {} as never);
    const logger = (service as unknown as { logger: Logger }).logger;
    jest.spyOn(logger, 'log').mockImplementation(() => undefined);
    jest.spyOn(logger, 'warn').mockImplementation(() => undefined);
  });

  afterAll(async () => {
    if (ds?.isInitialized) await ds.destroy();
  });

  const makeSession = async (canvasData: unknown): Promise<EditSessionEntity> =>
    sessions.save(
      sessions.create({
        orderSeqno: 0,
        memberSeqno: 0,
        mode: SessionMode.BOTH,
        canvasData: canvasData as EditSessionEntity['canvasData'],
        metadata: null,
      }),
    );

  it('pinStaffBaseline: 첫 호출은 저장, 같은 내용 재호출은 중복 저장 없음, 내용이 바뀌면 새로 저장', async () => {
    const s = await makeSession([{ objects: [{ type: 'rect' }] }]);
    const first = await service.pinStaffBaseline(s.id);
    expect(first).not.toBeNull();
    // 이전 버전에서는 이 두 번째 호출(기존 staff-baseline 조회)이 Unknown column 으로 실패했다.
    await expect(service.pinStaffBaseline(s.id)).resolves.toBeNull();
    await sessions.update({ id: s.id }, { canvasData: [{ objects: [{ type: 'circle' }] }] as never });
    await expect(service.pinStaffBaseline(s.id)).resolves.not.toBeNull();
    expect(await versions.count({ where: { session: { id: s.id }, reason: 'staff-baseline' } })).toBe(2);
  });

  it('restore 중복 확인 조회: 가장 최근 스냅샷이 현재 상태와 같으면 restore 스냅샷을 쌓지 않는다', async () => {
    const current = [{ objects: [{ type: 'text' }] }];
    const s = await makeSession(current);
    await service.pinStaffBaseline(s.id); // 현재 상태와 같은 스냅샷 1건
    const fresh = await sessions.findOneOrFail({ where: { id: s.id } });
    // 이전 버전에서는 중복 확인 조회가 Unknown column 으로 실패(warn 후 삼킴)해 restore 스냅샷이 또 쌓였다.
    await expect(service.snapshotBeforeOverwrite(fresh, [{ objects: [] }], 0, 'restore')).resolves.toBeNull();
    expect(await versions.count({ where: { session: { id: s.id } } })).toBe(1);
  });
});
