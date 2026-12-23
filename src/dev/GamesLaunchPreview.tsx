import { GamesLauncher } from '../components/GamesLauncher';
import type { AdminControls } from '../components/useAdminAccess';
import '../components/wall-apps.css';
import '../help/guide.css';

const previewAdmin: AdminControls = {
  configured: true,
  unlocked: true,
  authorize: action => action(),
  requestUnlock: () => {},
  error: '',
  lock: () => {},
};

export function GamesLaunchPreview() {
  return <main className="app">
    <h1>Games preview</h1>
    <p>Sample library data. No Raspberry Pi power requests will be sent.</p>
    <GamesLauncher admin={previewAdmin} active initiallyOpen />
  </main>;
}
