export type Phase =
  | 'idle'
  | 'ready'
  | 'recording'
  | 'paused'
  | 'stopping'
  | 'uploading'
  | 'analysing'
  | 'done'
  | 'error';

export const ALLOWED_TRANSITIONS: Record<Phase, readonly Phase[]> = {
  idle: ['ready', 'error'],
  ready: ['recording', 'idle', 'error'],
  recording: ['paused', 'stopping', 'error'],
  paused: ['recording', 'stopping', 'error'],
  stopping: ['uploading', 'error'],
  uploading: ['analysing', 'done', 'error'],
  analysing: ['done', 'error'],
  done: ['idle', 'ready'],
  error: ['idle', 'ready'],
};

export interface DesktopState {
  phase: Phase;
  sessionId: string | null;
  meetingUrl: string | null;
  sourceId: string | null;
  uploadProgressPct: number;
  errorMessage: string | null;
}

export class DesktopStore {
  private state: DesktopState = {
    phase: 'idle',
    sessionId: null,
    meetingUrl: null,
    sourceId: null,
    uploadProgressPct: 0,
    errorMessage: null,
  };

  private listeners = new Set<(state: DesktopState) => void>();

  getState(): DesktopState {
    return { ...this.state };
  }

  canTransition(to: Phase): boolean {
    return ALLOWED_TRANSITIONS[this.state.phase].includes(to);
  }

  transition(to: Phase, patch: Partial<Omit<DesktopState, 'phase'>> = {}): DesktopState {
    if (!this.canTransition(to)) {
      throw new Error(`Illegal phase transition: ${this.state.phase} -> ${to}`);
    }

    this.state = {
      ...this.state,
      ...patch,
      phase: to,
    };

    for (const listener of this.listeners) {
      listener(this.getState());
    }

    return this.getState();
  }

  subscribe(listener: (state: DesktopState) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  reset(): void {
    this.state = {
      phase: 'idle',
      sessionId: null,
      meetingUrl: null,
      sourceId: null,
      uploadProgressPct: 0,
      errorMessage: null,
    };
  }
}

export const desktopStore = new DesktopStore();
