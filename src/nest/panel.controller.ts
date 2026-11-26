import { Body, Controller, Get, HttpCode, HttpException, Param, Post, Req, Res, UseGuards } from '@nestjs/common';
import * as QRCode from 'qrcode';
import { PanelGuard } from './guards';
const { db } = require('../db');
const { login, logout, token, digest } = require('../auth');
const { jobSummary } = require('../jobs');
const { state } = require('../whatsapp');

/** Login is separate because it is the only panel route without a session. */
@Controller('panel')
export class PanelAuthController {
  @Post('login') @HttpCode(200)
  async login(@Req() req: any, @Res() res: any) { await login(req, res); }
}

/** Operator routes. The guard verifies the SIAM user still has ALL access. */
@Controller('panel')
@UseGuards(PanelGuard)
export class PanelController {
  @Post('logout') @HttpCode(200)
  async logout(@Req() req: any, @Res() res: any) { await logout(req, res); }

  @Get('me') me(@Req() req: any) { return { user: req.panelUser }; }

  @Get('status')
  async status() {
    const { ready, phase, detail, qr } = state;
    return { ready, phase, detail, qr: qr ? await QRCode.toDataURL(qr) : null };
  }

  @Get('applications')
  async applications() {
    const [rows] = await db.execute('SELECT id, name, created_at, revoked_at FROM applications ORDER BY id DESC');
    return { applications: rows };
  }

  @Post('applications')
  async createApplication(@Body() body: any) {
    const name = String(body?.name || '').trim();
    if (!/^[\p{L}\p{N} _.-]{2,100}$/u.test(name)) throw new HttpException('Nama aplikasi tidak valid', 400);
    const key = token();
    const [result] = await db.execute('INSERT INTO applications (name, key_hash) VALUES (?, ?)', [name, digest(key)]);
    return { id: result.insertId, name, api_key: key };
  }

  @Post('applications/:id/revoke') @HttpCode(200)
  async revoke(@Param('id') id: string) {
    await db.execute('UPDATE applications SET revoked_at = UTC_TIMESTAMP() WHERE id = ? AND revoked_at IS NULL', [id]);
    return { success: true };
  }

  @Get('jobs')
  async jobs() {
    const [rows] = await db.execute(`SELECT j.id, j.request_id, j.total, j.created_at, a.name AS application,
      SUM(r.status = 'queued') AS queued, SUM(r.status = 'sending') AS sending,
      SUM(r.status = 'sent') AS sent, SUM(r.status = 'failed') AS failed,
      SUM(r.status = 'needs_review') AS needs_review
      FROM jobs j JOIN applications a ON a.id = j.application_id JOIN recipients r ON r.job_id = j.id
      GROUP BY j.id ORDER BY j.created_at DESC LIMIT 100`);
    return { jobs: rows };
  }

  @Get('jobs/:id')
  async job(@Param('id') id: string) {
    const job = await jobSummary(id);
    if (!job) throw new HttpException('Pekerjaan tidak ditemukan', 404);
    return { job };
  }

  @Get('jobs/:id/recipients')
  async recipients(@Param('id') id: string) {
    const [rows] = await db.execute('SELECT id, phone, status, reason_code, reason_detail, attempts, ack, updated_at FROM recipients WHERE job_id = ? ORDER BY id LIMIT 200', [id]);
    return { recipients: rows };
  }

  /** An uncertain send is never retried without an operator decision. */
  @Post('recipients/:id/resolve') @HttpCode(200)
  async resolve(@Req() req: any, @Param('id') id: string, @Body() body: any) {
    const action = body?.action;
    if (!['mark_sent', 'retry'].includes(action)) throw new HttpException('Tindakan tidak valid', 400);
    const status = action === 'retry' ? 'queued' : 'sent';
    const reason = action === 'retry' ? 'manual_retry' : 'manual_confirmed';
    const [result] = await db.execute("UPDATE recipients SET status = ?, reason_code = ?, reason_detail = ?, next_attempt_at = NULL WHERE id = ? AND status = 'needs_review'", [status, reason, `Operator SIAM ${req.panelUser.id}`, id]);
    if (!result.affectedRows) throw new HttpException('Item tidak lagi membutuhkan pemeriksaan', 409);
    await db.execute('INSERT INTO delivery_attempts (recipient_id, attempt_number, outcome, detail) SELECT id, attempts, ?, ? FROM recipients WHERE id = ?', [reason, `Operator SIAM ${req.panelUser.id}`, id]);
    return { success: true };
  }
}
