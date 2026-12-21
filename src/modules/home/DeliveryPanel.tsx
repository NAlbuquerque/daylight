import { Package, Check } from 'lucide-react';
import type { RegionalPreferences } from '../../domain/dashboard';
import { formatTime } from '../../lib/format';
import { Button } from '../../ui/Controls';
import { deliveryImage } from './camera';
import type { Delivery } from './types';

export function DeliveryPanel({ delivery, preferences, collect, failed, offline, open }: {
  delivery: Delivery; preferences: RegionalPreferences; collect: () => void; failed?: boolean; offline?: boolean; open?: () => void;
}) {
  const date = new Date(delivery.at);
  const photo = delivery.image && <img className="delivery-thumbnail" src={deliveryImage(delivery.at)} alt="Front door at delivery" />;
  return <div className="door-delivery">
    {photo && open ? <Button className="delivery-photo" aria-label="Open front-door camera" onClick={open}>
      {photo}
    </Button> : photo}
    <div><strong><Package size={22} aria-hidden="true" /> Package at the door</strong>
      <small>{offline && 'Last known · '}{date.toLocaleDateString(preferences.locale, {
        month: 'short', day: 'numeric', timeZone: preferences.timeZone,
      })} · {formatTime(date, preferences)}</small>
      {failed && <small role="alert">Could not update. Try again.</small>}
    </div>
    <Button onClick={collect}><Check size={18} aria-hidden="true" /> Mark collected</Button>
  </div>;
}
