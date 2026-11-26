import { Body, Controller, Get, HttpCode, HttpException, Param, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { AppGuard } from './guards';
const { db } = require('../db');
const { prepare, createJob, jobSummary } = require('../jobs');

const requests = new Map<number, { started: number; count: number }>();

/** Server-to-server API. AISnet sends one request for a batch and polls its job ID. */
@Controller('api')
@UseGuards(AppGuard)
export class ApiController {
  private limit(applicationId: number) {
    const now = Date.now();
    const entry = requests.get(applicationId) || { started: now, count: 0 };
    if (now - entry.started >= 60_000) { entry.started = now; entry.count = 0; }
    entry.count++; requests.set(applicationId, entry);
    if (entry.count > 120) throw new HttpException('Batas request per menit terlampaui', 429);
  }

  private async submit(req: any, body: any, single: boolean) {
    this.limit(req.application.id);
    try { return await createJob(req.application, prepare(body, single)); }
    catch (error: any) { if (error.status) throw new HttpException(error.message, error.status); throw error; }
  }

  @Post('messages') @HttpCode(202)
  async message(@Req() req: any, @Body() body: any, @Res({ passthrough: true }) res: Response) {
    const result = await this.submit(req, body, true);
    if (result.existing) res.status(200);
    return result;
  }

  @Post('batches') @HttpCode(202)
  async batch(@Req() req: any, @Body() body: any, @Res({ passthrough: true }) res: Response) {
    const result = await this.submit(req, body, false);
    if (result.existing) res.status(200);
    return result;
  }

  @Get('jobs/:id')
  async job(@Req() req: any, @Param('id') id: string) {
    const job = await jobSummary(id, req.application.id);
    if (!job) throw new HttpException('Pekerjaan tidak ditemukan', 404);
    return { job };
  }

  @Get('jobs/:id/recipients')
  async recipients(@Req() req: any, @Param('id') id: string, @Query('page') pageValue?: string) {
    const [owned] = await db.execute('SELECT id FROM jobs WHERE id = ? AND application_id = ? LIMIT 1', [id, req.application.id]);
    if (!owned.length) throw new HttpException('Pekerjaan tidak ditemukan', 404);
    const page = Math.max(1, Math.min(100000, Number(pageValue) || 1));
    const [rows] = await db.query('SELECT phone, status, reason_code, reason_detail, attempts, updated_at FROM recipients WHERE job_id = ? ORDER BY id LIMIT 100 OFFSET ?', [id, (page - 1) * 100]);
    return { page, recipients: rows };
  }
}
