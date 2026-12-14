import { z } from 'zod';
import {
  AppError,
  type IssueRow,
  type ReportRow,
  type SessionAssetRow,
  type SessionRow,
  type TranscriptSegmentRow,
} from '@testlens/shared';
import { route } from '@/lib/api/handler';
import {
  buildReportMarkdown,
  renderReportPdf,
  type EmbeddedScreenshot,
} from '@/lib/reports/export';

const uuidSchema = z.string().uuid('Invalid report id');

const exportQuerySchema = z.object({
  format: z.enum(['md', 'pdf']).default('md'),
});

export const GET = route(
  {
    querySchema: exportQuerySchema,
    rateLimit: {
      keyPrefix: 'report_export',
      max: 30,
      windowSec: 3600,
    },
  },
  async ({ supabase, params, query }) => {
    const reportId = uuidSchema.parse(params['id']);

    // Support looking up by report.id OR session_id for convenience, RLS-scoped.
    const { data: report } = await supabase
      .from('reports')
      .select('*')
      .or(`id.eq.${reportId},session_id.eq.${reportId}`)
      .limit(1)
      .maybeSingle<ReportRow>();

    if (!report) {
      throw new AppError('NOT_FOUND', 'Report not found');
    }

    const [{ data: session }, { data: issues }, { data: assets }, { data: segments }] =
      await Promise.all([
        supabase.from('sessions').select('*').eq('id', report.session_id).single<SessionRow>(),
        supabase
          .from('issues')
          .select('*')
          .eq('session_id', report.session_id)
          .order('at_ms', { ascending: true })
          .returns<IssueRow[]>(),
        supabase
          .from('session_assets')
          .select('*')
          .eq('session_id', report.session_id)
          .order('offset_ms', { ascending: true })
          .returns<SessionAssetRow[]>(),
        supabase
          .from('transcript_segments')
          .select('*')
          .eq('session_id', report.session_id)
          .order('start_ms', { ascending: true })
          .returns<TranscriptSegmentRow[]>(),
      ]);

    if (!session) {
      throw new AppError('NOT_FOUND', 'Session not found');
    }

    const input = {
      session,
      report,
      issues: issues ?? [],
      assets: assets ?? [],
      segments: segments ?? [],
    };

    if (query.format === 'md') {
      const markdown = buildReportMarkdown(input);
      return {
        format: 'md',
        filename: `testlens-report-${session.id}.md`,
        markdown,
      };
    }

    // PDF export: embed up to 10 screenshots
    const screenshotAssets = (assets ?? []).filter((a) => a.kind === 'screenshot').slice(0, 10);

    const embedded: EmbeddedScreenshot[] = [];
    for (const asset of screenshotAssets) {
      const { data: blob } = await supabase.storage
        .from('screenshots')
        .download(asset.storage_path);
      if (blob) {
        embedded.push({
          asset,
          bytes: new Uint8Array(await blob.arrayBuffer()),
        });
      }
    }

    const pdfBytes = await renderReportPdf(input, embedded);
    const storagePath = `${session.org_id}/${session.id}/report_pdf/report-${report.id}.pdf`;

    const { error: uploadErr } = await supabase.storage
      .from('reports')
      .upload(storagePath, pdfBytes, {
        contentType: 'application/pdf',
        upsert: true,
      });

    if (uploadErr) {
      throw new AppError('INTERNAL_ERROR', 'Failed to store PDF report');
    }

    const { data: signed, error: signErr } = await supabase.storage
      .from('reports')
      .createSignedUrl(storagePath, 300);

    if (signErr || !signed) {
      throw new AppError('INTERNAL_ERROR', 'Failed to sign PDF report URL');
    }

    return {
      format: 'pdf',
      storagePath,
      signedUrl: signed.signedUrl,
      expiresInSec: 300,
    };
  },
);
