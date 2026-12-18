import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { StorageService } from './storage.service';
import { StorageController } from './storage.controller';
import { FilesModule } from '../files/files.module';
import { OptionalShopJwtGuard } from '../auth/guards/optional-shop-jwt.guard';

@Module({
  // upload-public 업로드를 files 테이블에 정식 등록하기 위해 FilesService 주입
  // (fileId 소비 라우트 — validate/fix-bleed — 가 findById 로 해석 가능해야 함)
  imports: [
    FilesModule,
    // upload-public 소유 스탬프 — OptionalShopJwtGuard 가 shop-session·운영자 토큰 **서명을 검증**하는 데
    // 쓴다. AuthModule 이 JwtModule 을 export 하지 않으므로 같은 JWT_SECRET 으로 자체 등록한다
    // (worker-jobs·edit-sessions 모듈 선례). 미설정이면 verify 가 실패 → 스탬프 없이 NULL.
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>('JWT_SECRET'),
      }),
    }),
  ],
  controllers: [StorageController],
  // ⚠️ route-scoped 가드는 providers 에 없으면 요청 시점에 생성이 실패한다
  providers: [StorageService, OptionalShopJwtGuard],
  exports: [StorageService],
})
export class StorageModule {}
