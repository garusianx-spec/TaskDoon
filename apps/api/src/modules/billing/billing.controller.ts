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
} from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiProperty, ApiTags } from '@nestjs/swagger';
import {
  PAYMENT_TRANSACTION_STATUSES,
  type CreatePaymentBody,
  type PaymentCheckoutView,
  type PaymentTransactionStatus,
} from '@taskin/contracts';
import { IsString, Matches } from 'class-validator';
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
    return this.billing.checkout(workspaceId, auth.userId, body.planId);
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
  callback(
    @Query('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Query('transactionId', new ParseUUIDPipe({ version: '4' })) transactionId: string,
    @Query('signature') signature: string,
    @Query('trackId') trackId: string,
    @Query('success') success: string,
  ) {
    // Zibal also appends optional fields, which are deliberately ignored.
    if (
      typeof signature !== 'string' ||
      !/^[a-f0-9]{64}$/.test(signature) ||
      typeof trackId !== 'string' ||
      !/^[1-9]\d{0,15}$/.test(trackId) ||
      (success !== '0' && success !== '1')
    )
      throw new BadRequestException('Invalid Zibal callback');
    return this.billing.callback(workspaceId, transactionId, signature, trackId, success);
  }
}
