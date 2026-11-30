import type { ModuleId } from './moduleCatalog.ts';

export type ActivitySource = ModuleId | 'letter-board' | 'system';
export type LogLevel = 'info' | 'warning' | 'error';
export type EventLifetime = 'momentary' | 'permanent';

export interface LogEntry {
  id: number;
  source: ActivitySource;
  message: string;
  level: LogLevel;
  createdAt: number;
}

export interface ModuleEvent {
  id: number;
  source: ActivitySource;
  message: string;
  lifetime: EventLifetime;
  createdAt: number;
  dismissedAt: number | null;
}

export interface ActivitySnapshot {
  logs: LogEntry[];
  events: ModuleEvent[];
  requiresPin: boolean;
}
