import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseInterceptors,
} from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsObject,
  IsString,
  Length,
  Max,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import {
  SUPPORT_ATTACHMENT_MAX_BYTES,
  SUPPORT_ATTACHMENT_TYPES,
  SUPPORT_CATEGORIES,
  SUPPORT_PRIORITIES,
  type SupportAttachmentBody,
  type SupportTicketBody,
} from '@taskin/contracts';
import { Idempotent } from '../../platform/http/idempotency.js';
import type { AuthPrincipal } from '../../platform/http/request.js';
import { Authenticated, CurrentAuth, RequireCsrf } from '../auth/guards.js';
import { requireRole } from '../platform-admin/admin-roles.guard.js';
import { NoStoreInterceptor } from '../platform-admin/platform-admin.controller.js';
import { CurrentPlatformAdmin, type PlatformAdmin } from '../platform-admin/platform-admin.guard.js';
import { SupportService } from './support.service.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

class SupportReplyDto {
  @ApiProperty({ minLength: 1, maxLength: 4000 })
  @Transform(trim)
  @IsString()
  @Length(1, 4000)
  readonly message!: string;
}

class SupportAttachmentDto implements SupportAttachmentBody {
  @ApiProperty({ maxLength: 180 }) @Transform(trim) @IsString() @Length(1, 180) readonly filename!: string;
  @ApiProperty({ enum: SUPPORT_ATTACHMENT_TYPES })
  @IsIn(SUPPORT_ATTACHMENT_TYPES)
  readonly mediaType!: SupportAttachmentBody['mediaType'];
  @ApiProperty({ format: 'byte' })
  @IsString()
  @Length(4, Math.ceil(SUPPORT_ATTACHMENT_MAX_BYTES / 3) * 4)
  readonly data!: string;
}

class SupportCreateDto extends SupportReplyDto implements SupportTicketBody {
  @ApiProperty({ minLength: 1, maxLength: 140 })
  @Transform(trim)
  @IsString()
  @Length(1, 140)
  readonly subject!: string;
  @ApiProperty({ enum: SUPPORT_CATEGORIES })
  @IsIn(SUPPORT_CATEGORIES)
  readonly category!: SupportTicketBody['category'];
  @ApiProperty({ enum: SUPPORT_PRIORITIES })
  @IsIn(SUPPORT_PRIORITIES)
  readonly priority!: SupportTicketBody['priority'];
  @ApiPropertyOptional({ type: SupportAttachmentDto })
  @ValidateIf((_, value) => value !== undefined)
  @IsObject()
  @ValidateNested()
  @Type(() => SupportAttachmentDto)
  readonly attachment?: SupportAttachmentDto;
}

class SupportPageDto {
  @ApiPropertyOptional({ type: 'integer', minimum: 1, maximum: 10000, default: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10000)
  readonly page: number = 1;
}

class StaffStatusDto {
  @ApiProperty({ enum: ['reviewing', 'closed'] }) @IsIn(['reviewing', 'closed']) readonly status!:
    'reviewing' | 'closed';
}

const customer = ({ userId }: AuthPrincipal) => ({ userId, staff: false });
const staff = ({ userId }: PlatformAdmin) => ({ userId, staff: true });

@ApiTags('support')
@Authenticated()
@Controller('support/tickets')
export class SupportController {
  constructor(private readonly service: SupportService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@CurrentAuth() auth: AuthPrincipal, @Query() query: SupportPageDto) {
    return this.service.list(customer(auth), query.page);
  }

  @Post()
  @Idempotent()
  create(@CurrentAuth() auth: AuthPrincipal, @Body() dto: SupportCreateDto) {
    return this.service.create(customer(auth), dto);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  get(@CurrentAuth() auth: AuthPrincipal, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.get(customer(auth), id);
  }

  @Get(':id/attachment')
  @Header('Cache-Control', 'no-store')
  attachment(@CurrentAuth() auth: AuthPrincipal, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.getAttachment(customer(auth), id);
  }

  @Post(':id/replies')
  @Idempotent()
  reply(
    @CurrentAuth() auth: AuthPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SupportReplyDto,
  ) {
    return this.service.reply(customer(auth), id, dto.message);
  }

  @Post(':id/close')
  @HttpCode(200)
  close(@CurrentAuth() auth: AuthPrincipal, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.setStatus(customer(auth), id, 'closed');
  }
}

@ApiTags('platform-admin-support')
@Controller('admin/support/tickets')
@requireRole('SUPER_ADMIN', 'ADMIN')
@UseInterceptors(NoStoreInterceptor)
export class AdminSupportController {
  constructor(private readonly service: SupportService) {}

  @Get()
  list(@CurrentPlatformAdmin() auth: PlatformAdmin, @Query() query: SupportPageDto) {
    return this.service.list(staff(auth), query.page);
  }

  @Get(':id')
  get(@CurrentPlatformAdmin() auth: PlatformAdmin, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.get(staff(auth), id);
  }

  @Get(':id/attachment')
  attachment(@CurrentPlatformAdmin() auth: PlatformAdmin, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.getAttachment(staff(auth), id);
  }

  @Post(':id/replies')
  @RequireCsrf()
  @Idempotent()
  reply(
    @CurrentPlatformAdmin() auth: PlatformAdmin,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SupportReplyDto,
  ) {
    return this.service.reply(staff(auth), id, dto.message);
  }

  @Patch(':id/status')
  @RequireCsrf()
  status(
    @CurrentPlatformAdmin() auth: PlatformAdmin,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: StaffStatusDto,
  ) {
    return this.service.setStatus(staff(auth), id, dto.status);
  }
}
