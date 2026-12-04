import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseInterceptors,
} from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  SHORT_LINK_CODE_PATTERN,
  SHORT_LINK_URL_LIMIT,
  type ShortLinkCreateBody,
  type ShortLinkUpdateBody,
  type ShortLinkView,
} from '@taskin/contracts';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import type { Request, Response } from 'express';
import { Public } from '../../platform/http/public.js';
import { RequireCsrf } from '../auth/guards.js';
import { requireRole } from './admin-roles.guard.js';
import { NoStoreInterceptor } from './platform-admin.controller.js';
import { CurrentPlatformAdmin, type PlatformAdmin } from './platform-admin.guard.js';
import { ShortLinksService } from './short-links.service.js';

class ShortLinkViewDto implements ShortLinkView {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() code!: string;
  @ApiProperty({ format: 'uri' }) targetUrl!: string;
  @ApiProperty({ type: String, nullable: true }) title!: string | null;
  @ApiProperty({ type: String, nullable: true }) description!: string | null;
  @ApiProperty({ type: 'integer', minimum: 0 }) clicks!: number;
  @ApiProperty() isActive!: boolean;
  @ApiProperty({ type: String, format: 'uuid', nullable: true }) createdBy!: string | null;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
}

class ShortLinkPageDto {
  @ApiProperty({ type: [ShortLinkViewDto] }) items!: ShortLinkViewDto[];
  @ApiProperty() hasMore!: boolean;
}

class ShortLinkMetadataDto {
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 160 })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  title?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string | null;
}

class CreateShortLinkDto extends ShortLinkMetadataDto implements ShortLinkCreateBody {
  @ApiProperty({ format: 'uri', maxLength: SHORT_LINK_URL_LIMIT })
  @IsString()
  @MaxLength(SHORT_LINK_URL_LIMIT)
  targetUrl!: string;

  @ApiPropertyOptional({ pattern: SHORT_LINK_CODE_PATTERN.source })
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @Matches(SHORT_LINK_CODE_PATTERN)
  code?: string;
}

class UpdateShortLinkDto extends ShortLinkMetadataDto implements ShortLinkUpdateBody {
  @ApiPropertyOptional({ format: 'uri', maxLength: SHORT_LINK_URL_LIMIT })
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @MaxLength(SHORT_LINK_URL_LIMIT)
  targetUrl?: string;

  @ApiPropertyOptional()
  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  isActive?: boolean;
}

class ShortLinkFiltersDto {
  @ApiPropertyOptional({ maxLength: 160 })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  q?: string;

  @ApiPropertyOptional({ enum: ['active', 'inactive'] })
  @IsOptional()
  @IsIn(['active', 'inactive'])
  status?: 'active' | 'inactive';

  @ApiPropertyOptional({ type: 'integer', minimum: 1, maximum: 10000 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10000)
  page?: number;
}

@ApiTags('platform-admin-short-links')
@Controller('admin/short-links')
@requireRole('SUPER_ADMIN', 'ADMIN')
@UseInterceptors(NoStoreInterceptor)
export class AdminShortLinksController {
  constructor(private readonly links: ShortLinksService) {}

  @Get()
  @ApiResponse({ status: 200, type: ShortLinkPageDto })
  list(@CurrentPlatformAdmin() admin: PlatformAdmin, @Query() filters: ShortLinkFiltersDto) {
    return this.links.list(admin, filters);
  }

  @Get(':id')
  @ApiResponse({ status: 200, type: ShortLinkViewDto })
  get(@CurrentPlatformAdmin() admin: PlatformAdmin, @Param('id', ParseUUIDPipe) id: string) {
    return this.links.get(admin, id);
  }

  @Post()
  @RequireCsrf()
  @ApiResponse({ status: 201, type: ShortLinkViewDto })
  create(@CurrentPlatformAdmin() admin: PlatformAdmin, @Body() body: CreateShortLinkDto) {
    return this.links.create(admin, body);
  }

  @Patch(':id')
  @RequireCsrf()
  @ApiResponse({ status: 200, type: ShortLinkViewDto })
  update(
    @CurrentPlatformAdmin() admin: PlatformAdmin,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateShortLinkDto,
  ) {
    return this.links.update(admin, id, body);
  }

  @Delete(':id')
  @RequireCsrf()
  @HttpCode(204)
  @ApiResponse({ status: 204 })
  delete(@CurrentPlatformAdmin() admin: PlatformAdmin, @Param('id', ParseUUIDPipe) id: string) {
    return this.links.delete(admin, id);
  }
}

@ApiTags('public-short-links')
@Controller('public/short-links')
@Public()
export class PublicShortLinksController {
  constructor(private readonly links: ShortLinksService) {}

  @Get(':code')
  @Header('Cache-Control', 'no-store')
  @Header('Referrer-Policy', 'no-referrer')
  @ApiResponse({ status: 302, description: 'Redirects to the destination of an active short link' })
  @ApiResponse({ status: 404, description: 'Short link unavailable' })
  async redirect(@Param('code') code: string, @Req() request: Request, @Res() response: Response) {
    response.redirect(302, await this.links.resolve(code, request.method === 'GET'));
  }
}
