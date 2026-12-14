import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import {
  formatMs,
  type IssueRow,
  type ReportRow,
  type SessionAssetRow,
  type SessionRow,
  type TranscriptSegmentRow,
} from '@testlens/shared';

export interface ExportReportInput {
  session: SessionRow;
  report: ReportRow;
  issues: IssueRow[];
  assets: SessionAssetRow[];
  segments: TranscriptSegmentRow[];
}

export interface EmbeddedScreenshot {
  asset: SessionAssetRow;
  bytes: Uint8Array;
}

export function buildReportMarkdown(input: ExportReportInput): string {
  const { session, report, issues, assets, segments } = input;
  const screenshots = assets.filter((a) => a.kind === 'screenshot');
  const videos = assets.filter((a) => a.kind === 'analysis_video' || a.kind === 'recording');
  const audios = assets.filter((a) => a.kind === 'audio_chunk');

  const lines: string[] = [
    `# QA Report: ${session.title}`,
    '',
    `- **Session ID**: \`${session.id}\``,
    `- **Platform**: ${session.platform}`,
    `- **Date**: ${new Date(session.created_at).toISOString()}`,
    `- **Duration**: ${session.duration_sec !== null ? formatMs(session.duration_sec * 1000) : '00:00:00'}`,
    '',
    '## 1. Issue Summary',
    report.summary,
    '',
    '## 2. Bug and Error Detection',
    issues.length > 0
      ? issues
          .map(
            (i) =>
              `- **[${i.severity.toUpperCase()}]** (${formatMs(i.at_ms)}, confidence ${Math.round(
                i.confidence * 100,
              )}%) ${i.title} — _${i.status}_`,
          )
          .join('\n')
      : '_No bugs or errors detected._',
    '',
    '## 3. Screenshot References',
    screenshots.length > 0
      ? screenshots
          .map(
            (s) =>
              `- \`${formatMs(s.offset_ms)}\` — ${s.label || 'Screenshot'} (\`${s.storage_path}\`)`,
          )
          .join('\n')
      : '_No screenshot references._',
    '',
    '## 4. Video References',
    videos.length > 0
      ? videos
          .map((v) => `- \`${formatMs(v.offset_ms)}\` — ${v.kind} (\`${v.storage_path}\`)`)
          .join('\n')
      : '_No video references._',
    '',
    '## 5. Audio References',
    audios.length > 0 || segments.length > 0
      ? [
          ...audios.map(
            (a) => `- \`${formatMs(a.offset_ms)}\` — Audio chunk (\`${a.storage_path}\`)`,
          ),
          ...segments
            .slice(0, 20)
            .map(
              (seg) => `- \`${formatMs(seg.start_ms)}\`–\`${formatMs(seg.end_ms)}\`: ${seg.text}`,
            ),
        ].join('\n')
      : '_No audio references._',
    '',
    '## 6. Detailed Technical Analysis',
    report.technical_analysis,
    '',
    '## 7. Problem Explanations',
    issues.length > 0
      ? issues.map((i) => `### ${i.title} (${formatMs(i.at_ms)})\n${i.description}`).join('\n\n')
      : '_No problem explanations._',
    '',
    '## 8. Suggested Solutions',
    report.recommendations,
    '',
  ];

  return lines.join('\n');
}

function wrapText(text: string, maxChars = 90): string[] {
  const out: string[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    if (rawLine.length <= maxChars) {
      out.push(rawLine);
      continue;
    }
    const words = rawLine.split(' ');
    let current = '';
    for (const word of words) {
      if ((current + ' ' + word).trim().length > maxChars) {
        if (current) out.push(current);
        current = word;
      } else {
        current = current ? `${current} ${word}` : word;
      }
    }
    if (current) out.push(current);
  }
  return out;
}

export async function renderReportPdf(
  input: ExportReportInput,
  screenshots: EmbeddedScreenshot[],
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const pageWidth = 595;
  const pageHeight = 842;
  const margin = 48;
  let page = pdf.addPage([pageWidth, pageHeight]);
  let y = pageHeight - margin;

  const ensureSpace = (needed: number) => {
    if (y - needed < margin) {
      page = pdf.addPage([pageWidth, pageHeight]);
      y = pageHeight - margin;
    }
  };

  const drawHeading = (text: string, size = 14) => {
    ensureSpace(size + 14);
    page.drawText(text.slice(0, 100), {
      x: margin,
      y,
      size,
      font: bold,
      color: rgb(0.1, 0.14, 0.25),
    });
    y -= size + 8;
  };

  const drawBody = (text: string, size = 10) => {
    for (const line of wrapText(text, 88)) {
      ensureSpace(size + 4);
      // Strip non-WinAnsi characters safely for StandardFonts.Helvetica
      const safeLine = line.replace(/[^\x20-\x7E]/g, ' ');
      page.drawText(safeLine, {
        x: margin,
        y,
        size,
        font,
        color: rgb(0.15, 0.15, 0.18),
      });
      y -= size + 4;
    }
    y -= 6;
  };

  drawHeading(`TestLens AI Report: ${input.session.title}`, 18);
  drawBody(buildReportMarkdown(input), 10);

  const limitedShots = screenshots.slice(0, 10);
  if (limitedShots.length > 0) {
    drawHeading(`Evidence Screenshots (${limitedShots.length})`, 14);

    for (const shot of limitedShots) {
      try {
        const isPng =
          shot.bytes[0] === 0x89 &&
          shot.bytes[1] === 0x50 &&
          shot.bytes[2] === 0x4e &&
          shot.bytes[3] === 0x47;
        const img = isPng ? await pdf.embedPng(shot.bytes) : await pdf.embedJpg(shot.bytes);
        const maxW = pageWidth - margin * 2;
        const scale = Math.min(1, maxW / img.width, 240 / img.height);
        const w = img.width * scale;
        const h = img.height * scale;

        ensureSpace(h + 28);
        drawBody(
          `[${formatMs(shot.asset.offset_ms)}] ${shot.asset.label || shot.asset.storage_path}`,
          9,
        );
        page.drawImage(img, { x: margin, y: y - h, width: w, height: h });
        y -= h + 16;
      } catch {
        drawBody(
          `[${formatMs(shot.asset.offset_ms)}] (Unable to embed image: ${shot.asset.storage_path})`,
          9,
        );
      }
    }
  }

  return pdf.save();
}
