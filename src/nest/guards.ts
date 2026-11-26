import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
const { getPanelUser, getApplication, parseCookies } = require('../auth');

/** Rechecks SIAM access on every panel request so a revoked ALL access takes effect. */
@Injectable()
export class PanelGuard implements CanActivate {
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    req.panelUser = await getPanelUser(parseCookies(req.headers.cookie).wa_panel);
    if (!req.panelUser) throw new UnauthorizedException('Silakan login');
    return true;
  }
}

/** API keys are per application and never authorize another application's jobs. */
@Injectable()
export class AppGuard implements CanActivate {
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    req.application = await getApplication(req.get('x-api-key'));
    if (!req.application) throw new UnauthorizedException('API key tidak valid');
    return true;
  }
}
