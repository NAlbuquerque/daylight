export type WallAudio = {
  audio?: { volume: number; muted: boolean };
  devices?: { address: string; name: string; connected: boolean }[];
  error?: string;
};
