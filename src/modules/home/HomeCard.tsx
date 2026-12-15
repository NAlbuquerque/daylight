import { Skeleton } from '../../ui/Skeleton';
import { ArrowUpRight } from 'lucide-react';
import { useId, useState } from 'react';
import type { RegionalPreferences } from '../../domain/dashboard';
import { Button } from '../../ui/Controls';
import { Panel } from '../../ui/Panel';
import { HomeSummary } from './HomeSummary';
import { homeStatus } from './presentation';
import type { HomeSettings } from './settings';
import type { HomeControls, HomeSnapshot, ThermostatHistory } from './types';
import './home.css';

export function HomeCard({ preferences, snapshot, settings, controls, onOpen, thermostatHistory }: {
  preferences: RegionalPreferences;
  snapshot?: HomeSnapshot;
  settings?: HomeSettings;
  controls?: HomeControls;
  onOpen?: () => void;
  thermostatHistory?: ThermostatHistory | null;
}) {
  const [showOpen, setShowOpen] = useState(false);
  const openId = useId();

  return (
    <Panel as="article" className="module indoor-home" data-openable={!!onOpen}>
      {onOpen && <Button className="ui-module-trigger indoor-home-reveal" variant="quiet"
        aria-label={showOpen ? 'Hide Home shortcut' : 'Show Home shortcut'} aria-expanded={showOpen} aria-controls={openId}
        onClick={() => setShowOpen(!showOpen)} />}
      <header>
        <h2>Climate &amp; lights</h2>
        {onOpen && <Button id={openId} className="indoor-home-open" shape="circle" variant="quiet" aria-label="Open Home app"
          inert={!showOpen} onClick={() => { setShowOpen(false); onOpen(); }}>
          <ArrowUpRight size={18} aria-hidden="true" />
        </Button>}
      </header>
      {snapshot?.status === 'ready' ? <>
        <HomeSummary snapshot={snapshot} preferences={preferences} settings={settings} controls={controls} thermostatHistory={thermostatHistory} />
        {controls?.error && <p className="indoor-home-status" role="alert">{controls.error}</p>}
      </> : !snapshot ? <Skeleton label="Loading devices" /> : <p className="indoor-home-status" role="status">{homeStatus(snapshot)}</p>}
    </Panel>
  );
}
