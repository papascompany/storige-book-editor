import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TemplatesService } from './templates.service';
import { TemplatesController } from './templates.controller';
import { TemplateSetsService } from './template-sets.service';
import { TemplateSetsController } from './template-sets.controller';
import { CategoriesService } from './categories.service';
import { CategoriesController } from './categories.controller';
import { ProductTemplateSetsService } from './product-template-sets.service';
import { ProductTemplateSetsController } from './product-template-sets.controller';
import { FormatPresetsService } from './format-presets.service';
import { FormatPresetsController } from './format-presets.controller';
import { Template } from './entities/template.entity';
import { FormatPreset } from './entities/format-preset.entity';
import { Category } from './entities/category.entity';
import { TemplateSet, TemplateSetItem } from './entities/template-set.entity';
import { TemplateSetLibraryCategory } from './entities/template-set-library-category.entity';
import { ProductTemplateSet } from './entities/product-template-set.entity';
import { Product } from '../products/entities/product.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Template,
      Category,
      TemplateSet,
      TemplateSetItem,
      TemplateSetLibraryCategory,
      ProductTemplateSet,
      Product,
      FormatPreset,
    ]),
  ],
  controllers: [
    TemplatesController,
    TemplateSetsController,
    CategoriesController,
    ProductTemplateSetsController,
    FormatPresetsController,
  ],
  providers: [
    TemplatesService,
    TemplateSetsService,
    CategoriesService,
    ProductTemplateSetsService,
    FormatPresetsService,
  ],
  exports: [
    TemplatesService,
    TemplateSetsService,
    CategoriesService,
    ProductTemplateSetsService,
    FormatPresetsService,
  ],
})
export class TemplatesModule {}
