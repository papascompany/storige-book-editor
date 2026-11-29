import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import { TemplateSet, TemplateSetItem } from './entities/template-set.entity';
import { TemplateSetLibraryCategory } from './entities/template-set-library-category.entity';
import { Template } from './entities/template.entity';
import { Product } from '../products/entities/product.entity';
import {
  CreateTemplateSetDto,
  UpdateTemplateSetDto,
  TemplateSetQueryDto,
  AddTemplateDto,
  ReorderTemplatesDto,
} from './dto/template-set.dto';
import { EditorMode, validatePrintTemplateAssembly } from '@storige/types';
import type { TemplateRef, PaginatedResponse, ProductProfile } from '@storige/types';
import {
  applySiteScope,
  assertSiteInScope,
  resolveScopedSiteId,
  TenantScope,
} from '../common/helpers/tenant-scope.helper';
import {
  isNearlySquare,
  isExactOrientationSwap,
  orientationNameSuffix,
  withOrientationSuffix,
  transformCanvasDataOrientation,
} from './orientation-derive.util';
// 표지 spread 면 단위 방향 파생
import {
  evaluateSpreadDeriveGate,
  transformSpreadCanvasDataOrientation,
} from './spread-orientation-derive.util';

@Injectable()
export class TemplateSetsService {
  private readonly logger = new Logger(TemplateSetsService.name);

  constructor(
    @InjectRepository(TemplateSet)
    private templateSetRepository: Repository<TemplateSet>,
    @InjectRepository(TemplateSetItem)
    private templateSetItemRepository: Repository<TemplateSetItem>,
    @InjectRepository(Template)
    private templateRepository: Repository<Template>,
    @InjectRepository(Product)
    private productRepository: Repository<Product>,
    @InjectRepository(TemplateSetLibraryCategory)
    private tslcRepository: Repository<TemplateSetLibraryCategory>,
  ) {}

  /** ④ 템플릿셋의 노출 라이브러리 카테고리 ID 목록 로드 (없으면 빈 배열 = 전역) */
  private async loadLibraryCategoryIds(templateSetId: string): Promise<string[]> {
    const rows = await this.tslcRepository.find({
      where: { templateSetId },
      order: { sortOrder: 'ASC' },
    });
    return rows.map((r) => r.libraryCategoryId);
  }

  /** ④ 템플릿셋의 라이브러리 카테고리 연결을 전량 교체(delete-then-insert) */
  private async setLibraryCategories(templateSetId: string, ids: string[]): Promise<void> {
    await this.tslcRepository.delete({ templateSetId });
    const unique = [...new Set((ids || []).filter(Boolean))];
    if (unique.length === 0) return;
    const rows = unique.map((libraryCategoryId, i) =>
      this.tslcRepository.create({ templateSetId, libraryCategoryId, sortOrder: i }),
    );
    await this.tslcRepository.save(rows);
  }

  /**
   * 템플릿셋 생성
   */
  async create(
    dto: CreateTemplateSetDto,
    scope?: TenantScope,
  ): Promise<TemplateSet> {
    const editorMode = dto.editorMode ?? EditorMode.SINGLE;
    // 사이트 운영자는 자기 site 소유로 강제(시스템 공유 NULL 생성 불가).
    const siteId = scope ? resolveScopedSiteId(scope, dto.siteId) : (dto.siteId ?? null);

    // v1.29 캘린더 스킨 — 참조 세트 사이트 검사(skins 없으면 조회 없음)
    await this.assertCalendarSkinSets(dto.productProfile, siteId);

    // 템플릿 유효성 검사
    if (dto.templates && dto.templates.length > 0) {
      await this.validateTemplates(dto.templates, dto.width, dto.height, editorMode);
    }

    // 썸네일 URL이 없으면 첫 번째 템플릿의 썸네일 사용
    let thumbnailUrl = dto.thumbnailUrl || null;
    if (!thumbnailUrl && dto.templates && dto.templates.length > 0) {
      thumbnailUrl = await this.getFirstTemplateThumbnail(dto.templates);
    }

    const templateSet = this.templateSetRepository.create({
      name: dto.name,
      siteId,
      thumbnailUrl,
      type: dto.type,
      width: dto.width,
      height: dto.height,
      canAddPage: dto.canAddPage ?? true,
      pageCountRange: dto.pageCountRange || [],
      pageStep: dto.pageStep ?? null, // 내지 증감 단위 (null=제약 없음)
      padToPageStep: dto.padToPageStep ?? false, // 첨부 내지 PDF 빈 페이지 배수 채움 (opt-in)
      templates: dto.templates || [],
      editorMode,
      // null = 모든 메뉴 노출(기본). admin 에서 명시적으로 배열을 보내면 화이트리스트로 작동.
      enabledMenus: dto.enabledMenus ?? null,
      categoryId: dto.categoryId || null,
      // 생성 시에도 인쇄 워크플로우/출력 설정 저장(이전엔 누락되어 entity 기본값으로만 저장됨)
      endpaperConfig: dto.endpaperConfig ?? null,
      pricing: dto.pricing ?? null, // 포토북 가격 메타
      coverEditable: dto.coverEditable ?? true,
      coverPreviewImage: dto.coverPreviewImage ?? null,
      // 커버 3종 메타 — 생성 시에도 영속(additive nullable)
      coverType: dto.coverType ?? null,
      coverConfig: dto.coverConfig ?? null,
      // 상품별 편집 모드 프로파일 — 미지정=null(기존 동작, additive nullable)
      productProfile: dto.productProfile ?? null,
      contentPdfEditable: dto.contentPdfEditable ?? true,
      pdfOutputMode: dto.pdfOutputMode ?? 'duplex-merged',
      colorMode: dto.colorMode ?? 'rgb',
      // 블리드 / 재단선 / 사이즈 검증 허용오차 (2026-06-10)
      bleedMm: dto.bleedMm ?? 3,
      cropMarkEnabled: dto.cropMarkEnabled ?? false,
      sizeToleranceMm: dto.sizeToleranceMm ?? 0.2,
      isDeleted: false,
      isActive: true,
    });

    const saved = await this.templateSetRepository.save(templateSet);
    // ④ 라이브러리 카테고리 연결(undefined면 미설정 = 전역 유지)
    if (dto.libraryCategoryIds !== undefined) {
      await this.setLibraryCategories(saved.id, dto.libraryCategoryIds);
    }
    saved.libraryCategoryIds = await this.loadLibraryCategoryIds(saved.id);
    return saved;
  }

  /**
   * 템플릿셋 목록 조회
   */
  async findAll(
    query: TemplateSetQueryDto,
    scope?: TenantScope,
  ): Promise<PaginatedResponse<TemplateSet>> {
    const {
      type,
      width,
      height,
      categoryId,
      isActive,
      includeDeleted = false,
      page = 1,
      pageSize = 20,
    } = query;

    const qb = this.templateSetRepository.createQueryBuilder('ts');

    // 소프트 삭제 필터
    if (!includeDeleted) {
      qb.andWhere('ts.isDeleted = :isDeleted', { isDeleted: false });
    }

    // 타입 필터
    if (type) {
      qb.andWhere('ts.type = :type', { type });
    }

    // 판형 필터
    if (width) {
      qb.andWhere('ts.width = :width', { width });
    }
    if (height) {
      qb.andWhere('ts.height = :height', { height });
    }

    // 카테고리 필터
    if (categoryId) {
      qb.andWhere('ts.categoryId = :categoryId', { categoryId });
    }

    // 활성 상태 필터
    if (isActive !== undefined) {
      qb.andWhere('ts.isActive = :isActive', { isActive });
    }

    // 템플릿셋=hybrid. includeNull=true → 시스템공유(site_id=NULL) 셋 + 자기 site.
    if (scope) applySiteScope(qb, 'ts', scope, { includeNull: true });

    // 테넌트 스위처 명시 필터. 스코프와 AND 교집합이라 비전역 사용자가
    // 타 site 값을 넣어도 빈 결과일 뿐 유출되지 않는다.
    if (query.siteId) {
      qb.andWhere('ts.siteId = :switcherSiteId', {
        switcherSiteId: query.siteId,
      });
    }

    // 정렬
    qb.orderBy('ts.createdAt', 'DESC');

    // 페이지네이션
    const skip = (page - 1) * pageSize;
    qb.skip(skip).take(pageSize);

    const [items, total] = await qb.getManyAndCount();

    return {
      items,
      total,
      page,
      pageSize,
    };
  }

  /**
   * 템플릿셋 상세 조회
   */
  async findOne(id: string, scope?: TenantScope): Promise<TemplateSet> {
    const templateSet = await this.templateSetRepository.findOne({
      where: { id, isDeleted: false },
      relations: ['category'],
    });

    if (!templateSet) {
      throw new NotFoundException(`템플릿셋을 찾을 수 없습니다: ${id}`);
    }

    // 상세 읽기 테넌트 격리(시스템 공유 NULL 은 열람 허용).
    if (scope) assertSiteInScope(scope, templateSet.siteId, { allowNull: true });

    // ④ 연결된 라이브러리 카테고리 populate
    templateSet.libraryCategoryIds = await this.loadLibraryCategoryIds(id);
    return templateSet;
  }

  /**
   * 템플릿셋과 템플릿 상세 정보 조회
   */
  async findOneWithTemplates(id: string): Promise<{
    templateSet: TemplateSet;
    templateDetails: Template[];
  }> {
    const templateSet = await this.findOne(id);

    // 템플릿 상세 정보 조회
    const templateIds = templateSet.templates.map((t) => t.templateId);
    const templateDetails = templateIds.length > 0
      ? await this.templateRepository.findByIds(templateIds)
      : [];

    // 순서대로 정렬
    const orderedTemplates = templateIds.map((id) =>
      templateDetails.find((t) => t.id === id),
    ).filter(Boolean) as Template[];

    // 누락 참조는 응답에서 제외(기존 동작 유지)하고 운영 추적용 경고만 남긴다.
    if (orderedTemplates.length < templateIds.length) {
      const foundIds = new Set<string>(templateDetails.map((t) => t.id));
      const missingIds = templateIds.filter((templateId) => !foundIds.has(templateId));
      this.logger.warn(
        `[template-sets] 참조 템플릿 누락 setId=${templateSet.id} ` +
          `missing=${missingIds.join(',')} (${missingIds.length}/${templateIds.length})`,
      );
    }

    return {
      templateSet,
      templateDetails: orderedTemplates,
    };
  }

  /**
   * 템플릿셋 수정
   */
  async update(
    id: string,
    dto: UpdateTemplateSetDto,
    scope?: TenantScope,
  ): Promise<TemplateSet> {
    const templateSet = await this.findOne(id);
    if (scope) {
      // 행 소유권 + (siteId 재배정 시) 대상 site 권한 — null 재배정(공유 전환)은 전역 전용.
      assertSiteInScope(scope, templateSet.siteId);
      if (dto.siteId !== undefined) assertSiteInScope(scope, dto.siteId);
    }

    // v1.29 캘린더 스킨 — 프로파일을 바꾸면 새 프로파일을, 사이트만 바꾸면 기존 프로파일을 새 사이트 기준으로 검사
    // (skins 없으면 조회 없음 — 종전 저장 경로 그대로)
    const nextSiteId = dto.siteId !== undefined ? (dto.siteId ?? null) : templateSet.siteId;
    if (dto.productProfile !== undefined) {
      await this.assertCalendarSkinSets(dto.productProfile, nextSiteId);
    } else if (nextSiteId !== templateSet.siteId) {
      await this.assertCalendarSkinSets(templateSet.productProfile, nextSiteId);
    }
    // 역검사: 이 세트를 스킨으로 쓰는 다른 세트가 있으면, 그 세트들과 다른 사이트로 옮기지 못한다
    // (공유=null 로 바꾸는 것은 어느 사이트에서도 유효하므로 허용).
    if (nextSiteId !== templateSet.siteId && nextSiteId !== null) {
      const referrers = await this.findCalendarSkinReferrers(id);
      const blocked = referrers.filter((ref) => (ref.siteId ?? null) !== nextSiteId);
      if (blocked.length > 0) {
        throw new BadRequestException(
          `이 템플릿셋을 캘린더 스킨으로 쓰는 다른 사이트의 템플릿셋이 있어 사이트를 바꿀 수 없습니다: ${blocked
            .map((ref) => ref.name)
            .join(', ')}`,
        );
      }
    }

    const editorMode = dto.editorMode ?? templateSet.editorMode;

    // 템플릿 유효성 검사
    if (dto.templates) {
      const width = dto.width ?? templateSet.width;
      const height = dto.height ?? templateSet.height;
      await this.validateTemplates(dto.templates, width, height, editorMode);
    }

    // 템플릿 목록이 변경되었고 썸네일이 없으면 첫 번째 템플릿의 썸네일 사용
    let thumbnailUrl = dto.thumbnailUrl ?? templateSet.thumbnailUrl;
    const templates = dto.templates ?? templateSet.templates;
    if (!thumbnailUrl && templates && templates.length > 0) {
      thumbnailUrl = await this.getFirstTemplateThumbnail(templates);
    }

    // 업데이트 (libraryCategoryIds 는 컬럼이 아니므로 save 가 무시 — 조인은 아래에서 처리)
    Object.assign(templateSet, {
      ...dto,
      thumbnailUrl,
    });

    const saved = await this.templateSetRepository.save(templateSet);
    // ④ 라이브러리 카테고리 연결 교체(undefined면 기존 유지)
    if (dto.libraryCategoryIds !== undefined) {
      await this.setLibraryCategories(saved.id, dto.libraryCategoryIds);
    }
    saved.libraryCategoryIds = await this.loadLibraryCategoryIds(saved.id);
    return saved;
  }

  /**
   * 캘린더 스킨 역참조 — 프로파일 `calendar.skins[].templateSetId` 로 이 세트를 가리키는 다른 활성 세트.
   * JSON 컬럼을 id 문자열로 먼저 좁힌 뒤(LIKE) 실제 skins 배열로 다시 거른다.
   */
  private async findCalendarSkinReferrers(
    id: string,
  ): Promise<Array<{ id: string; name: string; siteId: string | null }>> {
    const pattern = `%${id.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    const rows = await this.templateSetRepository
      .createQueryBuilder('ts')
      .select(['ts.id', 'ts.name', 'ts.siteId', 'ts.productProfile'])
      .where('ts.isDeleted = :deleted', { deleted: false })
      .andWhere('ts.id != :id', { id })
      .andWhere('ts.productProfile LIKE :pattern', { pattern })
      .getMany();
    return rows
      .filter((row) => {
        const skins = row.productProfile?.calendar?.skins;
        return Array.isArray(skins) && skins.some((skin) => skin?.templateSetId === id);
      })
      .map((row) => ({ id: row.id, name: row.name, siteId: row.siteId ?? null }));
  }

  /**
   * 캘린더 스킨(v1.29) 참조 세트 사이트 검사 — 프로파일 `calendar.skins[].templateSetId` 가 가리키는 세트가
   * 있고(소프트 삭제 제외) 그 siteId 가 기준 세트와 같거나 null(공유)이어야 한다. 아니면 400.
   * 없는 세트와 다른 사이트 세트, 두 경우를 같은 문구로 거부한다.
   * skins 가 없으면 조회하지 않는다. 구조 호환(레이아웃·판형·사진틀 수 등)은 admin·편집기의
   * `checkCalendarSkinCompatibility` 가 맡는다.
   */
  private async assertCalendarSkinSets(
    profile: ProductProfile | null | undefined,
    baseSiteId: string | null,
  ): Promise<void> {
    const skins = profile?.calendar?.skins;
    if (!Array.isArray(skins) || skins.length === 0) return;
    const ids = [...new Set(skins.map((skin) => skin.templateSetId))];
    const rows = await this.templateSetRepository.find({
      where: { id: In(ids), isDeleted: false },
      select: { id: true, siteId: true },
    });
    const siteById = new Map<string, string | null>(rows.map((row) => [row.id, row.siteId ?? null]));
    skins.forEach((skin, i) => {
      const found = siteById.has(skin.templateSetId);
      const skinSiteId = siteById.get(skin.templateSetId) ?? null;
      if (!found || (skinSiteId !== null && skinSiteId !== baseSiteId)) {
        throw new BadRequestException(
          `calendar.skins[${i}].templateSetId 는 같은 사이트 또는 공유(사이트 없음) 템플릿셋을 가리켜야 합니다`,
        );
      }
    });
  }

  /**
   * 템플릿셋 삭제 (소프트 삭제) — 사용 중이면 차단
   *
   * 사용 여부 체크:
   * 1. products 테이블 — templateSetId FK 참조 중인 상품 (RelationId 기반)
   * 2. edit_sessions 테이블 — templateSetId 사용 중인 active 세션
   * 3. 다른 템플릿셋의 캘린더 스킨(productProfile.calendar.skins) 참조
   *
   * 어느 하나라도 > 0이면 BadRequestException, usage 카운트와 상품 ID 반환.
   * 운영 중 잘못된 삭제로 FK 위반/주문 깨짐을 방지.
   */
  async remove(
    id: string,
    scope?: TenantScope,
  ): Promise<{ affected: number; usedByProducts: string[] }> {
    const templateSet = await this.findOne(id);
    if (scope) assertSiteInScope(scope, templateSet.siteId);

    // 1. 이 템플릿셋을 사용 중인 상품 (활성 상품만)
    //    Product entity는 title + isActive (isDeleted 없음, name 대신 title)
    const usingProducts = await this.productRepository
      .createQueryBuilder('product')
      .leftJoin('product.templateSet', 'ts')
      .where('ts.id = :id', { id })
      .andWhere('product.isActive = :active', { active: true })
      .select(['product.id', 'product.title'])
      .getMany();

    // 2. 이 템플릿셋을 참조하는 활성 edit_sessions (legacy editor 모듈 테이블)
    //    소프트 삭제된 세션은 제외
    const activeSessionCount = await this.templateSetRepository.manager
      .createQueryBuilder()
      .select('COUNT(*)', 'cnt')
      .from('edit_sessions', 'es')
      .where('es.template_set_id = :id', { id })
      .andWhere("es.status != 'submitted'") // 완료된 세션은 자료 보존
      .getRawOne<{ cnt: string }>();

    const activeSessions = Number(activeSessionCount?.cnt ?? 0);
    const usedByProducts = usingProducts.map((p) => p.id);

    // 3. 이 템플릿셋을 캘린더 스킨으로 쓰는 다른 활성 템플릿셋
    const skinReferrers = await this.findCalendarSkinReferrers(id);

    if (usingProducts.length > 0 || activeSessions > 0 || skinReferrers.length > 0) {
      throw new BadRequestException({
        code: 'TEMPLATE_SET_IN_USE',
        message: '이 템플릿셋은 사용 중입니다. 먼저 상품/편집 세션/캘린더 스킨 연결을 정리하세요.',
        usage: {
          products: usingProducts.length,
          activeSessions,
          productIds: usedByProducts,
          productTitles: usingProducts.map((p) => p.title),
          skinOf: skinReferrers.map((ref) => ({ id: ref.id, name: ref.name })),
        },
      });
    }

    templateSet.isDeleted = true;
    templateSet.isActive = false;
    await this.templateSetRepository.save(templateSet);

    return { affected: 1, usedByProducts };
  }

  /**
   * 템플릿셋 복제
   */
  async copy(id: string, scope?: TenantScope): Promise<TemplateSet> {
    const original = await this.findOne(id);
    // 시스템 공유 세트의 복제는 허용(큐레이션 플로우: 공유 풀 → 자기 site 사본).
    if (scope) assertSiteInScope(scope, original.siteId, { allowNull: true });
    // 사이트 운영자 사본은 자기 site 소유, 전역 admin 은 원본 소유 유지.
    const copySiteId =
      scope && !scope.isGlobal ? resolveScopedSiteId(scope) : original.siteId;

    const copy = this.templateSetRepository.create({
      name: `${original.name} (복사본)`,
      siteId: copySiteId,
      thumbnailUrl: original.thumbnailUrl,
      type: original.type,
      width: original.width,
      height: original.height,
      canAddPage: original.canAddPage,
      pageCountRange: original.pageCountRange,
      pageStep: original.pageStep,
      padToPageStep: original.padToPageStep,
      // templates 는 원본과 같은 템플릿을 공유 참조한다(템플릿 행은 복제하지 않음).
      templates: original.templates,
      editorMode: original.editorMode,
      enabledMenus: original.enabledMenus,
      endpaperConfig: original.endpaperConfig,
      coverEditable: original.coverEditable,
      coverPreviewImage: original.coverPreviewImage,
      contentPdfEditable: original.contentPdfEditable,
      pdfOutputMode: original.pdfOutputMode,
      colorMode: original.colorMode,
      bleedMm: original.bleedMm,
      cropMarkEnabled: original.cropMarkEnabled,
      sizeToleranceMm: original.sizeToleranceMm,
      pricing: original.pricing,
      coverType: original.coverType,
      coverConfig: original.coverConfig,
      productProfile: original.productProfile,
      description: original.description,
      categoryId: original.categoryId,
      productSpecs: original.productSpecs,
      // 사본은 방향 페어에 속하지 않는다 — 비페어 세트는 자기 자신이 기본.
      pairedTemplateSetId: null,
      isOrientationDefault: true,
      isDeleted: false,
      // 활성 상태는 원본을 승계한다(비활성 원본의 사본이 검수 전에 노출되지 않도록).
      isActive: original.isActive,
    });

    const saved = await this.templateSetRepository.save(copy);
    // ④ 라이브러리 카테고리 연결도 원본과 같게 복사한다(빈 배열 = 전역 노출 유지).
    const libraryCategoryIds = original.libraryCategoryIds ?? [];
    if (libraryCategoryIds.length > 0) {
      await this.setLibraryCategories(saved.id, libraryCategoryIds);
    }
    saved.libraryCategoryIds = await this.loadLibraryCategoryIds(saved.id);
    return saved;
  }

  /**
   * 연결된 상품 목록 조회
   */
  async getProducts(id: string): Promise<Product[]> {
    await this.findOne(id); // 존재 확인

    return this.productRepository.find({
      where: { templateSetId: id },
      select: ['id', 'title', 'productId', 'isActive', 'createdAt'],
      order: { title: 'ASC' },
    });
  }

  /**
   * 템플릿셋에 템플릿 추가
   */
  async addTemplate(
    id: string,
    dto: AddTemplateDto,
    scope?: TenantScope,
  ): Promise<TemplateSet> {
    const templateSet = await this.findOne(id);
    if (scope) assertSiteInScope(scope, templateSet.siteId);

    // 템플릿 존재 확인
    const template = await this.templateRepository.findOne({
      where: { id: dto.templateId, isDeleted: false },
    });

    if (!template) {
      throw new NotFoundException(`템플릿을 찾을 수 없습니다: ${dto.templateId}`);
    }

    // 판형 검사 (cover, page 타입만)
    if (['cover', 'page'].includes(template.type)) {
      if (template.width !== templateSet.width || template.height !== templateSet.height) {
        throw new BadRequestException(
          `템플릿 판형이 템플릿셋과 일치하지 않습니다. ` +
          `템플릿: ${template.width}x${template.height}, 템플릿셋: ${templateSet.width}x${templateSet.height}`,
        );
      }
    }

    // 템플릿 추가
    const newRef: TemplateRef = {
      templateId: dto.templateId,
      required: dto.required ?? false,
    };

    const templates = [...templateSet.templates];
    const position = dto.position ?? templates.length;
    templates.splice(position, 0, newRef);

    templateSet.templates = templates;
    return this.templateSetRepository.save(templateSet);
  }

  /**
   * 템플릿셋에서 템플릿 제거
   */
  async removeTemplate(
    id: string,
    templateId: string,
    scope?: TenantScope,
  ): Promise<TemplateSet> {
    const templateSet = await this.findOne(id);
    if (scope) assertSiteInScope(scope, templateSet.siteId);

    templateSet.templates = templateSet.templates.filter(
      (t) => t.templateId !== templateId,
    );

    return this.templateSetRepository.save(templateSet);
  }

  /**
   * 템플릿 순서 변경
   */
  async reorderTemplates(
    id: string,
    dto: ReorderTemplatesDto,
    scope?: TenantScope,
  ): Promise<TemplateSet> {
    const templateSet = await this.findOne(id);
    if (scope) assertSiteInScope(scope, templateSet.siteId);

    // 모든 템플릿 ID가 유효한지 확인
    const existingIds = new Set(templateSet.templates.map((t) => t.templateId));
    const newIds = new Set(dto.templates.map((t) => t.templateId));

    // 동일한 템플릿들인지 확인
    if (existingIds.size !== newIds.size) {
      throw new BadRequestException('템플릿 목록이 일치하지 않습니다.');
    }

    for (const id of existingIds) {
      if (!newIds.has(id)) {
        throw new BadRequestException(`누락된 템플릿: ${id}`);
      }
    }

    templateSet.templates = dto.templates;
    return this.templateSetRepository.save(templateSet);
  }

  /**
   * 같은 판형의 템플릿셋 조회 (템플릿셋 교체용)
   */
  async findCompatible(
    width: number,
    height: number,
    type?: string,
    scope?: TenantScope,
  ): Promise<TemplateSet[]> {
    const qb = this.templateSetRepository.createQueryBuilder('ts');

    qb.where('ts.isDeleted = :isDeleted', { isDeleted: false })
      .andWhere('ts.isActive = :isActive', { isActive: true })
      .andWhere('ts.width = :width', { width })
      .andWhere('ts.height = :height', { height });

    if (type) {
      qb.andWhere('ts.type = :type', { type });
    }

    // hybrid. includeNull=true → 시스템공유 + 자기 site (편집기 '셋 교체'용).
    if (scope) applySiteScope(qb, 'ts', scope, { includeNull: true });

    qb.orderBy('ts.name', 'ASC');

    return qb.getMany();
  }

  /**
   * 템플릿 유효성 검사
   */
  private async validateTemplates(
    templates: TemplateRef[],
    width: number,
    height: number,
    editorMode: EditorMode = EditorMode.SINGLE,
  ): Promise<void> {
    const templateDetails: Template[] = [];

    for (const ref of templates) {
      const template = await this.templateRepository.findOne({
        where: { id: ref.templateId, isDeleted: false },
      });

      if (!template) {
        throw new NotFoundException(`템플릿을 찾을 수 없습니다: ${ref.templateId}`);
      }

      templateDetails.push(template);

      // cover, page 타입만 판형 검사
      if (['cover', 'page'].includes(template.type)) {
        if (template.width !== width || template.height !== height) {
          throw new BadRequestException(
            `템플릿 "${template.name}" 판형이 일치하지 않습니다. ` +
            `템플릿: ${template.width}x${template.height}, 템플릿셋: ${width}x${height}`,
          );
        }
      }
    }

    // editorMode별 템플릿 구성 검증
    if (editorMode === EditorMode.BOOK) {
      this.validateBookModeTemplates(templateDetails);
    } else {
      this.validateSingleModeTemplates(templateDetails);
    }
  }

  /**
   * 책모드 템플릿 구성 검증.
   * 표지 0~n(같은 구조) + 내지낱장 n 또는 내지펼침면 n. 스프레드 1개·PAGE 강제 없음.
   */
  private validateBookModeTemplates(templates: Template[]): void {
    const err = validatePrintTemplateAssembly(templates);
    if (err) throw new BadRequestException(err);
  }

  /**
   * 단일모드 템플릿 구성 검증
   * - SPREAD 타입 불허
   */
  private validateSingleModeTemplates(templates: Template[]): void {
    const spreadTemplates = templates.filter((t) => t.type === 'spread');

    if (spreadTemplates.length > 0) {
      throw new BadRequestException(
        'editorMode=single일 때 SPREAD 타입 템플릿은 허용되지 않습니다.',
      );
    }
  }

  // ─────────────────────────────────────────────────────
  // 방향(orientation) 페어링 + 파생
  // 마이그레이션: apps/api/migrations/20260714_add_orientation_pair.sql
  // 불변식: 대칭 저장(양쪽이 서로를 가리킴) / 짝 중 is_orientation_default 정확히 1개.
  // 일반 PUT update 경로로는 두 필드를 설정할 수 없다(DTO 미노출 + forbidNonWhitelisted).
  // ─────────────────────────────────────────────────────

  /**
   * 페어링 기하 규칙 검증 — admin 헬퍼(formatPresetHelpers ±0.01mm)와 동일 시맨틱.
   * 존재/비삭제는 호출측 findOne 이 보장, 여기서는 정사각·정확 W↔H 스왑만 본다.
   */
  private assertOrientationPairGeometry(a: TemplateSet, b: TemplateSet): void {
    if (isNearlySquare(a.width, a.height) || isNearlySquare(b.width, b.height)) {
      throw new BadRequestException({
        code: 'ORIENTATION_PAIR_SQUARE',
        message: '정사각 판형은 방향 페어링이 무의미합니다(W↔H 스왑해도 동일).',
      });
    }
    if (!isExactOrientationSwap(a.width, a.height, b.width, b.height)) {
      throw new BadRequestException({
        code: 'ORIENTATION_PAIR_DIM_MISMATCH',
        message:
          `페어링은 같은 재단 규격의 정확 W↔H 스왑(±0.01mm)만 허용합니다. ` +
          `${a.width}x${a.height} ↔ ${b.width}x${b.height}`,
      });
    }
  }

  /**
   * 방향 페어링 — 대칭 저장(트랜잭션). :id 쪽이 기본 방향(default)이 된다.
   * 이미 서로 페어인 두 세트의 재호출은 멱등(default 재단언).
   */
  async pair(
    id: string,
    pairedTemplateSetId: string,
    scope?: TenantScope,
  ): Promise<{ success: true; data: TemplateSet }> {
    if (id === pairedTemplateSetId) {
      throw new BadRequestException({
        code: 'ORIENTATION_PAIR_SELF',
        message: '자기 자신과는 페어링할 수 없습니다.',
      });
    }

    const target = await this.findOne(id);
    const partner = await this.findOne(pairedTemplateSetId);
    // 양쪽 모두 변경되므로 양쪽 소유권 필요(크로스 테넌트 페어 금지).
    if (scope) {
      assertSiteInScope(scope, target.siteId);
      assertSiteInScope(scope, partner.siteId);
    }

    if (target.pairedTemplateSetId && target.pairedTemplateSetId !== partner.id) {
      throw new ConflictException({
        code: 'ORIENTATION_ALREADY_PAIRED',
        message: `이미 다른 세트와 페어링되어 있습니다: ${target.pairedTemplateSetId}. 먼저 해제하세요.`,
      });
    }
    if (partner.pairedTemplateSetId && partner.pairedTemplateSetId !== target.id) {
      throw new ConflictException({
        code: 'ORIENTATION_ALREADY_PAIRED',
        message: `상대 세트가 이미 다른 세트와 페어링되어 있습니다: ${partner.pairedTemplateSetId}. 먼저 해제하세요.`,
      });
    }

    this.assertOrientationPairGeometry(target, partner);

    await this.templateSetRepository.manager.transaction(async (manager) => {
      await manager.update(TemplateSet, target.id, {
        pairedTemplateSetId: partner.id,
        isOrientationDefault: true,
      });
      await manager.update(TemplateSet, partner.id, {
        pairedTemplateSetId: target.id,
        isOrientationDefault: false,
      });
    });

    target.pairedTemplateSetId = partner.id;
    target.isOrientationDefault = true;
    return { success: true, data: target };
  }

  /**
   * 방향 페어링 해제 — 양쪽 모두 NULL + default 원복(비페어 세트는 자기 자신이 기본).
   */
  async unpair(
    id: string,
    scope?: TenantScope,
  ): Promise<{ success: true; data: TemplateSet }> {
    const target = await this.findOne(id);
    if (scope) assertSiteInScope(scope, target.siteId);

    if (!target.pairedTemplateSetId) {
      throw new BadRequestException({
        code: 'ORIENTATION_NOT_PAIRED',
        message: '페어링되어 있지 않은 템플릿셋입니다.',
      });
    }

    const partnerId = target.pairedTemplateSetId;
    // 상대쪽 행도 변경되므로 소유권 확인(행이 이미 없으면 검사 불필요 — 아래 update 무해).
    if (scope && !scope.isGlobal) {
      const partner = await this.templateSetRepository.findOne({
        where: { id: partnerId },
      });
      if (partner) assertSiteInScope(scope, partner.siteId);
    }
    await this.templateSetRepository.manager.transaction(async (manager) => {
      await manager.update(TemplateSet, id, {
        pairedTemplateSetId: null,
        isOrientationDefault: true,
      });
      // 대칭 불변식상 상대는 반드시 나를 가리킨다 — 함께 해제(행이 없어도 affected 0 무해)
      await manager.update(TemplateSet, partnerId, {
        pairedTemplateSetId: null,
        isOrientationDefault: true,
      });
    });

    target.pairedTemplateSetId = null;
    target.isOrientationDefault = true;
    return { success: true, data: target };
  }

  /**
   * 방향 노출 기본 세팅 — :id 를 default 로, 짝 반대쪽은 자동 해제(트랜잭션).
   * 비페어 세트에도 허용(자기 자신 true 재단언 — 무해).
   */
  async setOrientationDefault(
    id: string,
    scope?: TenantScope,
  ): Promise<{ success: true; data: TemplateSet }> {
    const target = await this.findOne(id);
    if (scope) assertSiteInScope(scope, target.siteId);
    // 짝 세트도 default 해제 변경되므로 소유권 확인.
    if (scope && !scope.isGlobal && target.pairedTemplateSetId) {
      const partner = await this.templateSetRepository.findOne({
        where: { id: target.pairedTemplateSetId },
      });
      if (partner) assertSiteInScope(scope, partner.siteId);
    }

    await this.templateSetRepository.manager.transaction(async (manager) => {
      await manager.update(TemplateSet, id, { isOrientationDefault: true });
      if (target.pairedTemplateSetId) {
        await manager.update(TemplateSet, target.pairedTemplateSetId, {
          isOrientationDefault: false,
        });
      }
    });

    target.isOrientationDefault = true;
    return { success: true, data: target };
  }

  /**
   * 반대 방향 세트 파생.
   *
   * - 판형 W↔H 스왑 + 설정(bleedMm·sizeToleranceMm·cropMarkEnabled·pageCountRange·
   *   editorMode·enabledMenus·pricing 등) 복사, 이름 ' (가로)'/' (세로)' 접미.
   * - is_active=0 초안 — 사람 검수 후 활성.
   * - page류 템플릿만 복제·변환(위치만 축별 비율 재배치 — orientation-derive.util).
   *   includeCover 명시 시 spread(full)만 면 단위 변환 이월
   *   (spread-orientation-derive.util) — flat 계열·inner·spec 없음은 skip(meta 사유 안내,
   *   파생 전체를 중단하지 않음). spine/wing/cover/endpaper 별도 type 은 계속 미이월.
   *   ⚠️ includeCover 미지정 시 editorMode=book 파생 초안은 SPREAD 없이 시작 — 활성 전
   *   표지 저작 필요(create/update 의 validateBookModeTemplates 는 DTO 경로 전용).
   * - 생성 즉시 원본과 대칭 페어링(원본 default 유지). 이미 짝이 있으면 409.
   */
  async deriveOrientation(
    id: string,
    options?: { includeCover?: boolean },
    scope?: TenantScope,
  ): Promise<{
    success: true;
    data: TemplateSet;
    meta?: {
      coverDerived: number;
      coverSkipped: Array<{ templateId: string; reason: string }>;
      coverReviewNotes: string[];
    };
  }> {
    const includeCover = options?.includeCover === true;
    const original = await this.findOne(id);
    // 파생은 원본에 페어링을 기록(원본 변조)하므로 쓰기 소유권 필요.
    // 파생 세트/템플릿 siteId 는 아래 트랜잭션에서 original/tpl 의 siteId 를 승계.
    if (scope) assertSiteInScope(scope, original.siteId);

    if (original.pairedTemplateSetId) {
      throw new ConflictException({
        code: 'ORIENTATION_ALREADY_PAIRED',
        message: `이미 방향 짝이 있는 템플릿셋입니다: ${original.pairedTemplateSetId}`,
      });
    }
    if (isNearlySquare(original.width, original.height)) {
      throw new BadRequestException({
        code: 'ORIENTATION_DERIVE_SQUARE',
        message: '정사각 판형은 방향 파생이 무의미합니다(W↔H 스왑해도 동일).',
      });
    }

    const newWidth = original.height;
    const newHeight = original.width;
    const suffix = orientationNameSuffix(newWidth, newHeight);

    // 원본 구성 템플릿 로드 (templates JSON 순서 보존)
    const refs = original.templates || [];
    const refIds = refs.map((r) => r.templateId);
    const found = refIds.length > 0 ? await this.templateRepository.findByIds(refIds) : [];
    const byId = new Map(found.map((t) => [t.id, t] as const));

    // 참조 무결성 — 셋이 가리키는 템플릿이 사라졌으면 파생 중단(부분 파생 방지)
    const missing = refs.filter((ref) => !byId.has(ref.templateId));
    if (missing.length > 0) {
      throw new NotFoundException(
        `템플릿셋이 참조하는 템플릿을 찾을 수 없습니다: ${missing.map((m) => m.templateId).join(', ')}`,
      );
    }

    // includeCover 결과 수집(응답 meta, includeCover 시에만 노출)
    const coverSkipped: Array<{ templateId: string; reason: string }> = [];
    const coverReviewNotes: string[] = [];
    let coverDerived = 0;

    const derived = await this.templateSetRepository.manager.transaction(async (manager) => {
      // 1) page류 템플릿 복제·변환 — spread/spine/wing/endpaper/cover류 제외
      const newRefs: TemplateRef[] = [];
      for (const ref of refs) {
        const tpl = byId.get(ref.templateId);
        if (!tpl) continue;

        // 표지 spread — includeCover 명시 시에만(기본 off = 현행 거동).
        // 게이트 skip 은 파생 중단이 아님: 표지만 빠진 초안 + meta 사유 안내
        // (표지 변환 불가가 내지 파생 전체를 막을 이유가 없음 — 현행보다 항상 같거나 나음).
        if (tpl.type === 'spread' && includeCover) {
          const spreadConfig = tpl.spreadConfig;
          const gate = evaluateSpreadDeriveGate(spreadConfig);
          if (!gate.ok || !spreadConfig) {
            coverSkipped.push({
              templateId: tpl.id,
              reason: gate.ok ? 'SPREAD_SPEC_MISSING' : gate.reason,
            });
            continue;
          }
          const r = transformSpreadCanvasDataOrientation(tpl.canvasData, spreadConfig);
          const newTemplate = this.templateRepository.create({
            id: uuidv4(),
            name: withOrientationSuffix(tpl.name, suffix),
            thumbnailUrl: null, // 방향 오도 방지 (page 와 동일)
            type: tpl.type, // = 'spread' (분기 가드로 보장)
            width: r.widthMm, // spread 총치수(mm)
            height: r.heightMm,
            editable: tpl.editable,
            deleteable: tpl.deleteable,
            canvasData: r.canvasData,
            spreadConfig: r.spreadConfig, // ★ 원본 복사 아님 — 파생본(spec·regions 재계산)
            isDeleted: false,
            categoryId: tpl.categoryId,
            editCode: null, // unique 컬럼 — 복제 금지 (page 와 동일)
            templateCode: null,
            isActive: true,
            createdBy: tpl.createdBy,
            siteId: tpl.siteId,
          });
          await manager.save(Template, newTemplate);
          newRefs.push({ templateId: newTemplate.id, required: ref.required });
          coverDerived += 1;
          coverReviewNotes.push(...r.reviewNotes.map((n) => `${tpl.id}: ${n}`));
          continue;
        }

        if (tpl.type !== 'page') continue; // spine/wing/cover/endpaper 등 계속 skip

        // canvasData top-level width/height(mm)가 정본 — 없으면 템플릿 행 치수로 폴백.
        // (page 캔버스는 재단 또는 작업(재단+2×bleed) 치수일 수 있으나 W↔H 스왑은 양쪽 모두 정확.)
        const oldWmm =
          typeof tpl.canvasData?.width === 'number' && tpl.canvasData.width > 0
            ? tpl.canvasData.width
            : tpl.width;
        const oldHmm =
          typeof tpl.canvasData?.height === 'number' && tpl.canvasData.height > 0
            ? tpl.canvasData.height
            : tpl.height;

        const newTemplate = this.templateRepository.create({
          id: uuidv4(),
          name: withOrientationSuffix(tpl.name, suffix),
          thumbnailUrl: null, // 방향이 다른 원본 썸네일 오도 방지
          type: tpl.type,
          width: tpl.height,
          height: tpl.width,
          editable: tpl.editable,
          deleteable: tpl.deleteable,
          canvasData: transformCanvasDataOrientation(tpl.canvasData, {
            oldWmm,
            oldHmm,
            newWmm: oldHmm,
            newHmm: oldWmm,
          }),
          spreadConfig: tpl.spreadConfig,
          isDeleted: false,
          categoryId: tpl.categoryId,
          editCode: null, // unique 컬럼 — 복제 금지
          templateCode: null, // unique 컬럼 — 복제 금지
          isActive: true, // 복제 템플릿 is_active=1
          createdBy: tpl.createdBy,
          siteId: tpl.siteId,
        });
        await manager.save(Template, newTemplate);
        newRefs.push({ templateId: newTemplate.id, required: ref.required });
      }

      // 2) 새 세트 — 판형 스왑 + 설정 복사, templates JSON 은 복제된 id 로 재작성
      const newSet = this.templateSetRepository.create({
        id: uuidv4(),
        name: withOrientationSuffix(original.name, suffix),
        thumbnailUrl: null,
        type: original.type,
        width: newWidth,
        height: newHeight,
        canAddPage: original.canAddPage,
        pageCountRange: original.pageCountRange,
        pageStep: original.pageStep,
        padToPageStep: original.padToPageStep,
        templates: newRefs,
        editorMode: original.editorMode,
        enabledMenus: original.enabledMenus,
        endpaperConfig: original.endpaperConfig,
        coverEditable: original.coverEditable,
        coverPreviewImage: original.coverPreviewImage,
        contentPdfEditable: original.contentPdfEditable,
        pdfOutputMode: original.pdfOutputMode,
        colorMode: original.colorMode,
        bleedMm: original.bleedMm,
        cropMarkEnabled: original.cropMarkEnabled,
        sizeToleranceMm: original.sizeToleranceMm,
        pricing: original.pricing,
        coverType: original.coverType,
        coverConfig: original.coverConfig,
        productProfile: original.productProfile,
        description: original.description,
        categoryId: original.categoryId,
        productSpecs: original.productSpecs,
        siteId: original.siteId,
        isDeleted: false,
        isActive: false, // 초안 — 사람 검수 후 활성
        pairedTemplateSetId: original.id,
        isOrientationDefault: false, // 원본이 default 유지
      });
      await manager.save(TemplateSet, newSet);

      // 3) 대칭 페어링 — 원본에 상대 ID 기록(원본 default 유지)
      await manager.update(TemplateSet, original.id, {
        pairedTemplateSetId: newSet.id,
        isOrientationDefault: true,
      });

      return newSet;
    });

    // includeCover 시에만 meta 노출 — 미지정 응답은 기존과 byte-호환
    if (includeCover) {
      return {
        success: true,
        data: derived,
        meta: { coverDerived, coverSkipped, coverReviewNotes },
      };
    }
    return { success: true, data: derived };
  }

  /**
   * 첫 번째 템플릿의 썸네일 URL 가져오기
   */
  private async getFirstTemplateThumbnail(
    templates: TemplateRef[],
  ): Promise<string | null> {
    if (!templates || templates.length === 0) {
      return null;
    }

    const firstTemplateId = templates[0].templateId;
    const template = await this.templateRepository.findOne({
      where: { id: firstTemplateId, isDeleted: false },
      select: ['thumbnailUrl'],
    });

    return template?.thumbnailUrl || null;
  }

  /**
   * 모든 템플릿셋의 썸네일 URL 일괄 업데이트
   * 썸네일이 없는 템플릿셋에 대해 첫 번째 템플릿의 썸네일을 설정
   */
  async updateAllThumbnails(): Promise<{ updated: number; total: number }> {
    // 모든 템플릿셋 조회 (삭제되지 않은 것만)
    const templateSets = await this.templateSetRepository.find({
      where: { isDeleted: false },
    });

    let updatedCount = 0;

    for (const templateSet of templateSets) {
      // 썸네일이 없고 템플릿이 있는 경우에만 업데이트
      if (!templateSet.thumbnailUrl && templateSet.templates && templateSet.templates.length > 0) {
        const thumbnailUrl = await this.getFirstTemplateThumbnail(templateSet.templates);
        if (thumbnailUrl) {
          templateSet.thumbnailUrl = thumbnailUrl;
          await this.templateSetRepository.save(templateSet);
          updatedCount++;
        }
      }
    }

    return {
      updated: updatedCount,
      total: templateSets.length,
    };
  }
}
