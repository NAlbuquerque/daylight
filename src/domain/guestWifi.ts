export const guestWifiEndpoint = '/api/guest-wifi';
export type WifiSettings = { revision: number; ssid: string; showOnWall: boolean };
export type WifiCode = { ssid: string; rows: string[] };
