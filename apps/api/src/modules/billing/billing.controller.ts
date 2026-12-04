import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiProperty, ApiTags } from '@nestjs/swagger';
import {
  PAYMENT_TRANSACTION_STATUSES,
  TEAM_PACKAGE_CYCLES,
  TEAM_PACKAGE_SEATS,
  type CreatePaymentBody,
  type PaymentCheckoutView,
  type PaymentTransactionStatus,
  type TeamPackageCycle,
  type TeamPackageSeats,
} from '@taskin/contracts';
import type { Response } from 'express';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Matches, Min } from 'class-validator';
import { ApiError } from '../../platform/http/api-error.js';
import { Idempotent } from '../../platform/http/idempotency.js';
import { Public } from '../../platform/http/public.js';
import type { AuthPrincipal } from '../../platform/http/request.js';
import { Authenticated, CurrentAuth } from '../auth/guards.js';
import { BillingService } from './billing.service.js';

class CheckoutDto implements CreatePaymentBody {
  @ApiProperty()
  @IsString()
  @Matches(/^[a-z0-9-]{1,32}$/)
  readonly planId!: string;

  @ApiProperty({ required: false, enum: TEAM_PACKAGE_SEATS })
  @IsOptional()
  @IsIn(TEAM_PACKAGE_SEATS)
  readonly seats?: TeamPackageSeats;

  @ApiProperty({ required: false, enum: TEAM_PACKAGE_CYCLES })
  @IsOptional()
  @IsIn(TEAM_PACKAGE_CYCLES)
  readonly cycle?: TeamPackageCycle;

  @ApiProperty({ required: false, minimum: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  readonly expectedAmount?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsBoolean()
  readonly expectedSandbox?: boolean;
}

class PaymentCheckoutDto implements PaymentCheckoutView {
  @ApiProperty({ format: 'uuid' })
  readonly transactionId!: string;

  @ApiProperty()
  readonly authority!: string;

  @ApiProperty({ format: 'uri' })
  readonly paymentUrl!: string;

  @ApiProperty({ type: 'integer', minimum: 1 })
  readonly amount!: number;

  @ApiProperty({ enum: ['IRR'] })
  readonly currency!: 'IRR';
}

class PaymentSettlementDto {
  @ApiProperty({ enum: PAYMENT_TRANSACTION_STATUSES })
  readonly status!: PaymentTransactionStatus;
}

@ApiTags('billing')
@Controller()
export class BillingController {
  constructor(private readonly billing: BillingService) {}

  @Authenticated()
  @Idempotent()
  @ApiCreatedResponse({ type: PaymentCheckoutDto })
  @Post('workspaces/:workspaceId/billing/payments')
  checkout(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @CurrentAuth() auth: AuthPrincipal,
    @Body() body: CheckoutDto,
  ) {
    return this.billing.checkout(workspaceId, auth.userId, body);
  }

  @Authenticated()
  @Header('Cache-Control', 'no-store')
  @Get('workspaces/:workspaceId/billing/offer')
  offer(@Param('workspaceId', ParseUUIDPipe) workspaceId: string, @CurrentAuth() auth: AuthPrincipal) {
    return this.billing.offer(workspaceId, auth.userId);
  }

  @Authenticated()
  @Header('Cache-Control', 'no-store')
  @Get('workspaces/:workspaceId/billing/offers')
  offers(@Param('workspaceId', ParseUUIDPipe) workspaceId: string, @CurrentAuth() auth: AuthPrincipal) {
    return this.billing.offers(workspaceId, auth.userId);
  }

  @Authenticated()
  @Header('Cache-Control', 'no-store')
  @Get('workspaces/:workspaceId/billing/payments/:transactionId')
  status(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Param('transactionId', ParseUUIDPipe) transactionId: string,
    @CurrentAuth() auth: AuthPrincipal,
  ) {
    return this.billing.status(workspaceId, auth.userId, transactionId);
  }

  @Authenticated()
  @Post('workspaces/:workspaceId/billing/payments/:transactionId/verify')
  @HttpCode(200)
  @ApiOkResponse({ type: PaymentSettlementDto })
  verify(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Param('transactionId', ParseUUIDPipe) transactionId: string,
    @CurrentAuth() auth: AuthPrincipal,
  ) {
    return this.billing.verify(workspaceId, auth.userId, transactionId);
  }

  @Public()
  @ApiOkResponse({ type: PaymentSettlementDto })
  @Get('billing/zibal/callback')
  @Header('Cache-Control', 'no-store')
  @Header('Referrer-Policy', 'no-referrer')
  async callback(
    @Query('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Query('transactionId', new ParseUUIDPipe({ version: '4' })) transactionId: string,
    @Query('signature') signature: string,
    @Query('trackId') trackId: string,
    @Query('success') success: string,
    @Query('returnToApp') returnToApp: unknown,
    @Res() response: Response,
  ) {
    response.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
    // Zibal also appends optional fields, which are deliberately ignored.
    if (
      typeof signature !== 'string' ||
      !/^[a-f0-9]{64}$/.test(signature) ||
      typeof trackId !== 'string' ||
      !/^[1-9]\d{0,15}$/.test(trackId) ||
      (success !== '0' && success !== '1')
    )
      throw new BadRequestException('Invalid Zibal callback');
    try {
      const settlement = await this.billing.callback(workspaceId, transactionId, signature, trackId, success);
      if (returnToApp !== '1') {
        response.json(settlement);
        return;
      }
    } catch (error) {
      // The authenticated result page keeps the transaction recoverable after a verification outage.
      if (
        returnToApp !== '1' ||
        !(error instanceof ApiError) ||
        (error.code !== 'PAYMENT_FAILED' && error.code !== 'PAYMENT_UNAVAILABLE')
      )
        throw error;
    }
    response.redirect(303, this.billing.browserReturnUrl(workspaceId, transactionId));
  }
}
