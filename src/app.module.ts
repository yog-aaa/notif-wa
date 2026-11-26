import { Module } from '@nestjs/common';
import { ApiController } from './nest/api.controller';
import { PanelController, PanelAuthController } from './nest/panel.controller';
import { PanelGuard, AppGuard } from './nest/guards';

/** Root module: controllers handle HTTP; the existing helpers own delivery logic. */
@Module({ controllers: [ApiController, PanelAuthController, PanelController], providers: [PanelGuard, AppGuard] })
export class AppModule {}
