import { Body, Controller, Get, Param, ParseBoolPipe, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiConflictResponse, ApiCreatedResponse, ApiOkResponse, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { AuthedRequest } from '../auth/auth.guard.js';
import { CategoriesDto, CategoryDto, CreateCategoryDto, UpdateCategoryDto } from './categories.dto.js';
import { CategoriesService } from './categories.service.js';

// API categories(3). 설정 18번 '카테고리' + 챌린지 만들기 13번에서 고르기.
@ApiTags('categories')
@ApiBearerAuth()
@Controller('categories')
export class CategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @Get()
  @ApiQuery({ name: 'includeHidden', required: false, type: Boolean })
  @ApiOkResponse({ type: CategoriesDto })
  list(@Req() req: AuthedRequest, @Query('includeHidden', new ParseBoolPipe({ optional: true })) includeHidden?: boolean): Promise<CategoriesDto> {
    return this.categories.list(req.user.id, includeHidden === true);
  }

  @Post()
  @ApiCreatedResponse({ type: CategoryDto })
  @ApiConflictResponse({ description: 'CATEGORY_TAKEN — 같은 대분류 안에 같은 이름' })
  create(@Req() req: AuthedRequest, @Body() body: CreateCategoryDto): Promise<CategoryDto> {
    return this.categories.create(req.user.id, body);
  }

  @Patch(':id')
  @ApiOkResponse({ type: CategoryDto })
  @ApiConflictResponse({ description: 'CATEGORY_TAKEN' })
  update(@Req() req: AuthedRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body() body: UpdateCategoryDto): Promise<CategoryDto> {
    return this.categories.update(req.user.id, id, body);
  }
}
