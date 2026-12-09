import { Body, Controller, Delete, Post, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { DevicesService } from './devices.service';
import { RegisterPushTokenDto } from './devices.dto';

@Controller('devices')
@UseGuards(JwtAuthGuard)
export class DevicesController {
  constructor(private readonly devicesSvc: DevicesService) {}

  @Post('push-token')
  async register(@Req() req: any, @Body() dto: RegisterPushTokenDto) {
    await this.devicesSvc.registerToken(
      req.user.userId,
      req.user.ecoleId,
      dto.fcmToken,
      dto.platform,
    );
    return { ok: true };
  }

  @Delete('push-token')
  async remove(@Req() req: any, @Body() dto: { fcmToken: string }) {
    await this.devicesSvc.removeToken(req.user.userId, dto.fcmToken);
    return { ok: true };
  }
}
