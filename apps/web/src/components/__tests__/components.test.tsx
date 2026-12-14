// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ColumnDef } from '@tanstack/react-table';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AnalysisJobRow, IssueRow, JobStepRow } from '@testlens/shared';
import { DataTable } from '@/components/domain/DataTable';
import { StartSessionDialog } from '@/components/domain/StartSessionDialog';
import { AnalysisProgress } from '@/components/session/AnalysisProgress';
import { IssueCard } from '@/components/session/IssueCard';

const mockRefresh = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mockRefresh, push: vi.fn() }),
}));

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    channel: () => ({
      on: function () {
        return this;
      },
      subscribe: () => ({}),
    }),
    removeChannel: vi.fn(),
  }),
}));

function renderWithQuery(ui: ReactNode) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe('Web UI components', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('StartSessionDialog requires consent and submits valid session', async () => {
    const fetchMock = vi.fn((url: string) => {
      if (url === '/api/projects') {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              ok: true,
              data: [
                {
                  id: '11111111-1111-4111-8111-111111111111',
                  org_id: '00000000-0000-0000-0000-000000000001',
                  name: 'Demo Project',
                  slug: 'demo-project',
                  created_at: new Date().toISOString(),
                },
              ],
            }),
            { status: 200 },
          ),
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            ok: true,
            data: { id: '22222222-2222-4222-8222-222222222222' },
          }),
          { status: 201 },
        ),
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    renderWithQuery(<StartSessionDialog />);

    fireEvent.click(screen.getByRole('button', { name: /start session/i }));

    await waitFor(() => {
      expect(screen.getByLabelText(/meeting url/i)).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/meeting url/i), {
      target: { value: 'https://meet.google.com/abc-defg-hij' },
    });
    fireEvent.change(screen.getByLabelText(/session title/i), {
      target: { value: 'Checkout QA Run' },
    });

    // Submit without consent -> validation error
    fireEvent.click(screen.getByRole('button', { name: /create & launch/i }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument();
    });

    // Check consent and submit
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /create & launch/i }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/sessions',
        expect.objectContaining({ method: 'POST' }),
      );
    });
  });

  it('IssueCard renders details, dispatches seek event, and updates status', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          data: {
            id: 'issue-1',
            status: 'confirmed',
          },
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const seekHandler = vi.fn();
    window.addEventListener('seek', seekHandler);

    const issue: IssueRow = {
      id: 'issue-1',
      session_id: 'session-1',
      report_id: null,
      org_id: 'org-1',
      title: 'Checkout button unresponsive',
      description: 'Clicking Pay Now does nothing when cart has 2 items.',
      severity: 'high',
      status: 'open',
      confidence: 0.92,
      at_ms: 65000,
      steps_to_reproduce: ['Add 2 items', 'Click Pay Now'],
      suggested_fix: 'Attach onClick handler',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const onStatusChanged = vi.fn();
    renderWithQuery(<IssueCard issue={issue} evidence={[]} onStatusChanged={onStatusChanged} />);

    expect(screen.getByText('Checkout button unresponsive')).toBeInTheDocument();
    expect(screen.getByText('Confidence 92%')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /00:01:05/i }));
    expect(seekHandler).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /confirm/i }));
    await waitFor(() => {
      expect(onStatusChanged).toHaveBeenCalledWith('issue-1', 'confirmed');
    });

    window.removeEventListener('seek', seekHandler);
  });

  it('DataTable renders rows, sorts, and handles row clicks', () => {
    interface Row {
      id: string;
      name: string;
    }
    const columns: ColumnDef<Row, unknown>[] = [{ accessorKey: 'name', header: 'Name' }];
    const onRowClick = vi.fn();
    render(
      <DataTable
        columns={columns}
        data={[
          { id: '1', name: 'Beta' },
          { id: '2', name: 'Alpha' },
        ]}
        onRowClick={onRowClick}
      />,
    );

    expect(screen.getByText('Beta')).toBeInTheDocument();
    expect(screen.getByText('Alpha')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /name/i }));
    fireEvent.click(screen.getByText('Alpha'));
    expect(onRowClick).toHaveBeenCalledWith({ id: '2', name: 'Alpha' });
  });

  it('AnalysisProgress renders step labels and retries failed jobs', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ ok: true, data: {} }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const initialJob: AnalysisJobRow = {
      id: 'job-1',
      session_id: 'session-1',
      org_id: 'org-1',
      status: 'failed',
      progress_pct: 40,
      last_error: 'Worker timeout',
      started_at: null,
      completed_at: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    const initialSteps: JobStepRow[] = [
      {
        id: 'step-1',
        job_id: 'job-1',
        session_id: 'session-1',
        org_id: 'org-1',
        step_name: 'transcribe',
        step_order: 1,
        status: 'done',
        attempts: 1,
        max_attempts: 3,
        cursor: {},
        last_error: null,
        locked_at: null,
        started_at: null,
        completed_at: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      {
        id: 'step-2',
        job_id: 'job-1',
        session_id: 'session-1',
        org_id: 'org-1',
        step_name: 'frames',
        step_order: 2,
        status: 'failed',
        attempts: 3,
        max_attempts: 3,
        cursor: {},
        last_error: 'Timeout',
        locked_at: null,
        started_at: null,
        completed_at: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    ];

    render(
      <AnalysisProgress
        sessionId="session-1"
        initialJob={initialJob}
        initialSteps={initialSteps}
      />,
    );

    expect(screen.getByText('Transcribing meeting audio')).toBeInTheDocument();
    expect(screen.getByText('Analyzing video keyframes')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /retry analysis/i }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith('/api/sessions/session-1/analyze', {
        method: 'POST',
      });
    });
  });
});
