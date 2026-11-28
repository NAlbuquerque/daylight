import { defaultConfiguration, readDashboardConfiguration, type DashboardConfiguration } from '../domain/dashboard';

const key = 'home-calendar.dashboard.v1';

export function loadConfiguration(): DashboardConfiguration {
  try {
    const value = window.localStorage.getItem(key);
    if (!value) return defaultConfiguration;
    const configuration: unknown = JSON.parse(value);
    return readDashboardConfiguration(configuration) ?? defaultConfiguration;
  } catch {
    return defaultConfiguration;
  }
}

export function saveConfiguration(configuration: DashboardConfiguration): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(configuration));
  } catch {
    return;
  }
}
