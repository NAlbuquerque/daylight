import { deliveryImage } from './camera';
import { formatTime } from '../../lib/format';
import { Skeleton } from '../../ui/Skeleton';
import { ArrowUpRight, Package } from 'lucide-react';
import { useId, useState } from 'react';
import type { RegionalPreferences } from '../../domain/dashboard';
import { Button } from '../../ui/Controls';
import { Panel } from '../../ui/Panel';
import { HomeSummary } from './HomeSummary';
import { homeStatus } from './presentation';
import type { HomeSettings } from './settings';
import type { DoorControls, HomeControls, HomeSnapshot, ThermostatHistory } from './types';
import './home.css';

export function HomeCard({ door, preferences, snapshot, settings, controls, onOpen, thermostatHistory }: {
  door?: Pick<DoorControls, 'status' | 'open'>;
  preferences: RegionalPreferences;
  snapshot?: HomeSnapshot;
  settings?: HomeSettings;
  controls?: HomeControls;
  onOpen?: () => void;
  thermostatHistory?: ThermostatHistory | null;
}) {
  const [showOpen, setShowOpen] = useState(false);
  const delivery = door?.status.delivery;
  const openId = useId();

  return (
    <Panel as="article" className="module indoor-home" data-openable={!!onOpen}>
      {onOpen && <Button className="ui-module-trigger indoor-home-reveal" variant="quiet"
        aria-label={showOpen ? 'Hide Home shortcut' : 'Show Home shortcut'} aria-expanded={showOpen} aria-controls={openId}
        onClick={() => setShowOpen(!showOpen)} />}
      <header>
        {delivery ? <Button className="home-package" onClick={door?.open} aria-label="Package at the front door. Open camera">
          {delivery.image && <img alt="" src={deliveryImage(delivery.at)} />}
          <Package size={22} aria-hidden="true" /><span>{door?.status.offline ? 'Last known' : 'Package'} <time>{formatTime(new Date(delivery.at), preferences)}</time></span>
        </Button> : <h2>{snapshot?.status === 'ready' && !snapshot.lights.length ? 'Climate' : 'Climate & lights'}</h2>}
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
