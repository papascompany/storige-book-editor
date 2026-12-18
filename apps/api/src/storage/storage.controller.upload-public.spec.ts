import { Test } from '@nestjs/testing';
import { ExecutionContext } from '@nestjs/common';
import type { DynamicModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { StorageController, publicUploadOwner } from './storage.controller';
import { StorageModule } from './storage.module';
import { OptionalShopJwtGuard } from '../auth/guards/optional-shop-jwt.guard';
import { StorageService } from './storage.service';
import { FilesService } from '../files/files.service';
import { FileType } from '../files/entities/file.entity';

// upload-public → files 테이블 정식 등록 계약 (2026-07-13 E2E 적발 균열 잠금)
// 종전: 물리 파일명 uuid 만 반환 → validate/fix-bleed 의 findById 가 FILE_NOT_FOUND.
// 현재: registerExternalFile 로 등록하고 응답 id = DB 레코드 id.
describe('StorageController POST /storage/upload-public — files 등록 계약', () => {
  let controller: StorageController;
  const saveFile = jest.fn();
  const registerExternalFile = jest.fn();

  beforeEach(async () => {
    jest.clearAllMocks();
    const moduleRef = await Test.createTestingModule({
      controllers: [StorageController],
      providers: [
        { provide: StorageService, useValue: { saveFile } },
        { provide: FilesService, useValue: { registerExternalFile } },
        // 라우트 가드(OptionalShopJwtGuard)의 의존성 — 이 describe 는 핸들러만 직접 부른다
        { provide: JwtService, useValue: { verify: jest.fn() } },
      ],
    }).compile();
    controller = moduleRef.get(StorageController);
  });

  const multerFile = (over: Partial<Express.Multer.File> = {}): Express.Multer.File =>
    ({
      originalname: 'inner.pdf',
      mimetype: 'application/pdf',
      size: 468,
      buffer: Buffer.from('%PDF-1.4'),
      ...over,
    }) as Express.Multer.File;

  it('PDF 업로드를 files 에 등록하고 응답 id 를 DB 레코드 id 로 반환한다', async () => {
    saveFile.mockResolvedValue({
      id: 'physical-uuid',
      originalName: 'inner.pdf',
      filename: 'physical-uuid.pdf',
      path: '/app/storage/uploads/physical-uuid.pdf',
      url: '/storage/uploads/physical-uuid.pdf',
      mimetype: 'application/pdf',
      size: 468,
    });
    registerExternalFile.mockResolvedValue({ id: 'db-record-id' });

    const res = await controller.uploadFilePublic(multerFile());

    expect(saveFile).toHaveBeenCalledWith(expect.anything(), 'uploads');
    expect(registerExternalFile).toHaveBeenCalledWith('/storage/uploads/physical-uuid.pdf', {
      fileType: FileType.CONTENT,
      mimeType: 'application/pdf',
      originalName: 'inner.pdf',
      // 토큰 없는 호출 — 종전처럼 소유 스탬프 없음
      siteId: null,
      memberSeqno: null,
    });
    // 응답 id = files 레코드 id (validate/fix-bleed 의 findById 로 해석 가능해야 함)
    expect(res.id).toBe('db-record-id');
    expect(res.url).toBe('/storage/uploads/physical-uuid.pdf');
  });

  it('비-PDF(이미지) 업로드는 FileType.OTHER 로 등록한다', async () => {
    saveFile.mockResolvedValue({
      id: 'img-physical',
      originalName: 'photo.png',
      filename: 'img-physical.png',
      path: '/app/storage/uploads/img-physical.png',
      url: '/storage/uploads/img-physical.png',
      mimetype: 'image/png',
      size: 100,
    });
    registerExternalFile.mockResolvedValue({ id: 'img-db-id' });

    const res = await controller.uploadFilePublic(
      multerFile({ originalname: 'photo.png', mimetype: 'image/png' }),
    );

    expect(registerExternalFile).toHaveBeenCalledWith(
      '/storage/uploads/img-physical.png',
      expect.objectContaining({ fileType: FileType.OTHER, mimeType: 'image/png' }),
    );
    expect(res.id).toBe('img-db-id');
  });

  it('파일 미제공 시 400 — 등록 미호출', async () => {
    await expect(
      controller.uploadFilePublic(undefined as unknown as Express.Multer.File),
    ).rejects.toThrow('No file provided');
    expect(registerExternalFile).not.toHaveBeenCalled();
  });

  describe('소유 스탬프 — 검증된 토큰의 사이트·회원만', () => {
    const SITE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const img = () => multerFile({ originalname: 'photo.jpg', mimetype: 'image/jpeg' });
    beforeEach(() => {
      saveFile.mockResolvedValue({ url: '/storage/uploads/p.jpg' });
      registerExternalFile.mockResolvedValue({ id: 'db-id' });
    });

    it('shop-session 이면 사이트와 회원 번호를 기록한다', async () => {
      await controller.uploadFilePublic(img(), { source: 'shop', siteId: SITE, userId: '1234' });
      expect(registerExternalFile).toHaveBeenCalledWith(
        '/storage/uploads/p.jpg',
        expect.objectContaining({ siteId: SITE, memberSeqno: 1234 }),
      );
    });

    it('운영자 액세스 토큰이면 사이트만 기록한다(회원 번호 없음)', async () => {
      await controller.uploadFilePublic(img(), { source: 'partner_operator', siteId: SITE, userId: 'po:7' });
      expect(registerExternalFile).toHaveBeenCalledWith(
        '/storage/uploads/p.jpg',
        expect.objectContaining({ siteId: SITE, memberSeqno: null }),
      );
    });

    it('토큰 없음·admin JWT·사이트 없는 토큰은 종전처럼 NULL', async () => {
      for (const user of [undefined, { source: 'admin', siteId: SITE, userId: '1' }, { source: 'shop', userId: '5' }]) {
        registerExternalFile.mockClear();
        await controller.uploadFilePublic(img(), user);
        expect(registerExternalFile).toHaveBeenCalledWith(
          '/storage/uploads/p.jpg',
          expect.objectContaining({ siteId: null, memberSeqno: null }),
        );
      }
    });

    it('회원 번호는 양의 정수 문자열일 때만 — 그 밖이면 사이트만', () => {
      for (const userId of ['0', '-3', '12a', '', '01', '99999999999999999', undefined]) {
        expect(publicUploadOwner({ source: 'shop', siteId: SITE, userId })).toEqual({ siteId: SITE, memberSeqno: null });
      }
    });
  });

  describe('StorageModule 실배선 — 가드 DI', () => {
    const imports = (Reflect.getMetadata('imports', StorageModule) ?? []) as unknown[];
    const providers = (Reflect.getMetadata('providers', StorageModule) ?? []) as unknown[];

    it('OptionalShopJwtGuard 를 providers 에, JwtModule 을 imports 에 둔다', () => {
      expect(providers).toContain(OptionalShopJwtGuard);
      expect(imports.find((m) => (m as DynamicModule)?.module === JwtModule)).toBeDefined();
    });

    it('선언된 JwtModule 배선(JWT_SECRET)으로 만든 가드가 서명을 검증해 사이트를 복원한다', async () => {
      const prev = process.env.JWT_SECRET;
      process.env.JWT_SECRET = 'storage-wiring-secret';
      try {
        const jwtDynamic = imports.find((m) => (m as DynamicModule)?.module === JwtModule) as DynamicModule;
        const ref = await Test.createTestingModule({
          imports: [ConfigModule.forRoot({ ignoreEnvFile: true }), jwtDynamic],
          providers: [OptionalShopJwtGuard],
        }).compile();
        const guard = ref.get(OptionalShopJwtGuard);
        const jwt = ref.get(JwtService);
        const run = (authorization: string) => {
          const req: Record<string, unknown> = { headers: { authorization } };
          const ctx = { switchToHttp: () => ({ getRequest: () => req }) } as unknown as ExecutionContext;
          expect(guard.canActivate(ctx)).toBe(true);
          return req.user as { siteId?: string; userId?: string } | undefined;
        };
        const good = jwt.sign({ sub: '42', source: 'shop', siteId: SITE_W });
        expect(run(`Bearer ${good}`)).toEqual(expect.objectContaining({ siteId: SITE_W, userId: '42' }));
        const forged = new JwtService({ secret: 'other' }).sign({ sub: '42', source: 'shop', siteId: SITE_W });
        expect(run(`Bearer ${forged}`)).toBeUndefined();
      } finally {
        if (prev === undefined) delete process.env.JWT_SECRET;
        else process.env.JWT_SECRET = prev;
      }
    });
  });
});

const SITE_W = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
