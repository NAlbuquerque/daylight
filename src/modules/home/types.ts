type HomeDevice = { id: string; name: string; room?: string };

export type HomeReading = HomeDevice & {
  kind: 'temperature' | 'humidity' | 'thermostat';
  value: number | null;
  target?: number | null;
  mode?: string;
};

export type HomeLight = HomeDevice & { on: boolean | null };

export type HomeSnapshot =
  | { status: 'ready'; readings: HomeReading[]; lights: HomeLight[] }
  | { status: 'unconfigured' | 'offline' | 'wall-only' };

export interface HomeControls {
  pending: boolean;
  error: string;
  setLights: (ids: string[], on: boolean) => Promise<void>;
}
