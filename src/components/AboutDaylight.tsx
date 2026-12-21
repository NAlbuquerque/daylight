import { version } from '../../package.json';

export function AboutDaylight({ installedVersion = version }: { installedVersion?: string }) {
  return <div className="daylight-about">
    <img src="/assets/horizon.svg" alt="" />
    <strong>Daylight</strong>
    <span>Version {installedVersion.replace(/^v/, '')}</span>
    <span>Created by Nuno Albuquerque</span>
  </div>;
}
