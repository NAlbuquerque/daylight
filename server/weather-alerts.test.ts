import { expect, it } from 'vitest';
import { readWeatherAlerts } from './weather-alerts';

it('shows active official alerts in severity order and excludes expired, future, and test messages', () => {
  const now = Date.parse('2026-12-04T12:00:00Z');
  const feature = (id: string, properties = {}) => ({
    id, properties: { event: 'Winter Weather Advisory', status: 'Actual', severity: 'Moderate',
      effective: '2026-12-04T11:00:00Z', expires: '2026-12-04T18:00:00Z', ...properties },
  });
  expect(readWeatherAlerts({ features: [
    feature('advisory'),
    feature('warning', { severity: 'Severe', event: 'Winter Storm Warning', instruction: 'Avoid travel.' }),
    feature('expired', { expires: '2026-12-04T11:00:00Z' }),
    feature('future', { effective: '2026-12-04T13:00:00Z' }),
    feature('test', { status: 'Test' }),
    feature('cancelled', { messageType: 'Cancel' }),
  ] }, now)).toMatchObject([
    { id: 'warning', event: 'Winter Storm Warning', instruction: 'Avoid travel.' },
    { id: 'advisory', severity: 'Moderate', endsAt: Date.parse('2026-12-04T18:00:00Z') },
  ]);
  expect(readWeatherAlerts({}, now)).toBeUndefined();
});

it('retains the event window and issuing office separately from bulletin expiration', () => {
  const sent = '2026-12-22T13:47:00-05:00';
  const expires = '2026-12-23T04:00:00-05:00';
  const onset = '2026-12-23T19:00:00-05:00';
  const ends = '2026-12-25T07:00:00-05:00';
  const feed = { features: [{ id: 'watch', properties: {
    status: 'Actual', messageType: 'Update', event: 'Flood Watch', severity: 'Severe',
    sent, effective: sent, expires, onset, ends, response: 'Prepare', urgency: 'Future',
    senderName: 'NWS Mount Holly NJ', areaDesc: 'Middlesex; Mercer',
  } }] };
  expect(readWeatherAlerts(feed, Date.parse(sent))).toMatchObject([{
    sentAt: Date.parse(sent), onsetAt: Date.parse(onset), eventEndsAt: Date.parse(ends), endsAt: Date.parse(expires),
    response: 'Prepare', urgency: 'Future', sender: 'NWS Mount Holly NJ', area: 'Middlesex; Mercer',
  }]);
  expect(readWeatherAlerts(feed, Date.parse(expires))).toEqual([]);
});
