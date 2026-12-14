'use client';

import ReactMarkdown from 'react-markdown';
import rehypeSanitize from 'rehype-sanitize';
import {
  SEVERITY_ORDER,
  type IssueEvidenceRow,
  type IssueRow,
  type IssueStatus,
  type ReportRow,
} from '@testlens/shared';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { IssueCard } from './IssueCard';

interface ReportViewerProps {
  report: ReportRow | null;
  issues: IssueRow[];
  evidenceByIssue: Record<string, IssueEvidenceRow[]>;
  onIssueStatusChanged?: (issueId: string, nextStatus: IssueStatus) => void;
}

export function ReportViewer({
  report,
  issues,
  evidenceByIssue,
  onIssueStatusChanged,
}: ReportViewerProps) {
  const rankedIssues = [...issues].sort((a, b) => {
    const rankDiff = SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity);
    return rankDiff !== 0 ? rankDiff : a.at_ms - b.at_ms;
  });

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Issue Summary</CardTitle>
        </CardHeader>
        <CardContent className="prose prose-sm max-w-none text-text dark:prose-invert">
          {report ? (
            <ReactMarkdown rehypePlugins={[rehypeSanitize]}>{report.summary}</ReactMarkdown>
          ) : (
            <p className="text-muted">No summary available yet.</p>
          )}
        </CardContent>
      </Card>

      <section aria-labelledby="ranked-issues-heading" className="space-y-3">
        <h3 id="ranked-issues-heading" className="text-base font-semibold">
          Ranked Issues ({rankedIssues.length})
        </h3>
        {rankedIssues.length === 0 ? (
          <p className="text-sm text-muted">No issues detected in this session.</p>
        ) : (
          <div className="space-y-4">
            {rankedIssues.map((issue) => (
              <IssueCard
                key={issue.id}
                issue={issue}
                evidence={evidenceByIssue[issue.id] ?? []}
                onStatusChanged={onIssueStatusChanged}
              />
            ))}
          </div>
        )}
      </section>

      {report ? (
        <>
          <Card>
            <CardHeader>
              <CardTitle>Technical Analysis</CardTitle>
            </CardHeader>
            <CardContent className="prose prose-sm max-w-none text-text dark:prose-invert">
              <ReactMarkdown rehypePlugins={[rehypeSanitize]}>
                {report.technical_analysis}
              </ReactMarkdown>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Recommendations</CardTitle>
            </CardHeader>
            <CardContent className="prose prose-sm max-w-none text-text dark:prose-invert">
              <ReactMarkdown rehypePlugins={[rehypeSanitize]}>
                {report.recommendations}
              </ReactMarkdown>
            </CardContent>
          </Card>
        </>
      ) : null}
    </div>
  );
}
