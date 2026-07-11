import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Request,
  UseGuards,
} from '@nestjs/common';
import type { Request as ExpressRequest } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PoliciesService } from './policies.service';

type PolicyRequest = ExpressRequest & {
  user: {
    userId: string;
    ecoleId?: string | null;
    roles?: string[];
  };
};

@Controller('api/v1/policies')
@UseGuards(JwtAuthGuard)
export class PoliciesController {
  constructor(private readonly policiesService: PoliciesService) {}

  @Get('required/me')
  requiredForMe(@Request() req: PolicyRequest) {
    return this.policiesService.getRequiredForUser({
      userId: req.user.userId,
      ecoleId: req.user.ecoleId ?? null,
      roles: req.user.roles ?? [],
    });
  }

  @Post('accept')
  @HttpCode(HttpStatus.OK)
  accept(
    @Request() req: PolicyRequest,
    @Body()
    body: {
      policyIds?: string[];
      locale?: string;
      source?: string;
    },
  ) {
    return this.policiesService.acceptRequired({
      userId: req.user.userId,
      ecoleId: req.user.ecoleId ?? null,
      roles: req.user.roles ?? [],
      policyIds: body.policyIds ?? [],
      locale: body.locale ?? 'fr',
      source: body.source ?? 'web',
      ipAddress: req.ip,
      userAgent: req.get('user-agent') ?? null,
    });
  }
}
