import { familyEvents } from './familyEvents';
import mountains from '../assets/screen-saver/mountains.jpg';
import coast from '../assets/screen-saver/coast.jpg';
import { mealFixtures } from '../modules/meals/fixtures';
import { Sonos } from '../modules/sonos/Sonos';
import type { SonosControls, SonosFavoriteControls, SonosLayout } from '../modules/sonos/types';
import { LocalAccentChoices } from '../ui/AccentChoices';
import { AppearanceControl } from '../ui/AppearanceControl';
import { Select } from '../ui/Controls';
import { Workspace } from './Workspace';
import { useState } from 'react';
import { DashboardModuleView, type DashboardModuleData } from '../components/DashboardModuleView';
import { ModuleGrid, ModuleSlot } from '../components/ModuleLayout';
import { defaultConfiguration, moduleCatalog, moduleIds, sizesForModule, type ModuleId, type ModuleSize } from '../domain/dashboard';
import { LetterBoard } from '../modules/letter-board/LetterBoard';
import { defaultBoardMessage, type BoardSettings } from '../modules/letter-board/message';
import type { CountdownEventType } from '../modules/countdown/eventTypes';
import { sampleCalendars } from '../modules/today/events';
import { todayFixtures } from '../modules/today/fixtures';
import { defaultTodaySettings } from '../modules/today/settings';
import { TodaySettingsFields } from '../modules/today/TodaySettingsFields';
import './module-lab.css';

type Fixture = { label: string; data?: DashboardModuleData };
type Preview = ModuleId | 'letter-board';
const typical = { label: 'Typical day' };
function countdownFixture(eventType: CountdownEventType, title: string, startsAt: string, clock: Date, label = String(eventType)): Fixture {
  return { label, data: {
    clock,
    agenda: { status: 'ready', events: [] },
    calendars: sampleCalendars,
    upcoming: { status: 'ready', events: [{ id: eventType, calendar: 'family', eventType, title, startsAt }] },
  } };
}

const fixtures: Record<ModuleId, Record<string, Fixture>> = {
  word: {
    typical: { label: 'Illustrated', data: { word: 'flabbergasted' } },
    long: { label: 'Long word', data: { word: 'higgledy-piggledy' } },
  },
  photos: {
    typical: { label: 'Photo rotation', data: { photos: { ids: [coast, mountains], imageUrl: id => id } } },
    waiting: { label: 'Party · Waiting for photos', data: { photos: { party: { started: 1, theme: 'nye-2027', photos: [] } } } },
    party: { label: 'Party · Guest upload', data: { photos: { imageUrl: id => id, party: {
      started: 1, theme: 'nye-2027', photos: [{ id: mountains, number: 18, message: 'The midnight crew!', awards: [] }],
    } } } },
    empty: { label: 'Empty', data: { photos: { ids: [] } } },
  },
  meals: mealFixtures,
  clock: { typical: { ...typical, data: { clock: new Date('2026-12-06T07:42:00-05:00') } } },
  'time-weather': {
    typical: { label: 'Sample forecast', data: { clock: new Date('2026-12-06T07:42:00-05:00') } },
    sunrise: { label: 'Sunrise', data: { clock: new Date('2026-12-06T06:00:00-05:00') } },
    sunset: { label: 'Near sunset', data: { clock: new Date('2026-12-06T17:40:00-05:00') } },
    rain: { label: 'Rain', data: { clock: new Date('2026-12-06T12:00:00-05:00'), weather: { status: 'ready', condition: 'rain', current: 10, high: 14 } } },
    snow: { label: 'Snow', data: { clock: new Date('2026-12-06T16:00:00-05:00'), weather: { status: 'ready', condition: 'snow', current: -4, high: -1 } } },
    night: { label: 'Night', data: { clock: new Date('2026-12-13T23:00:00-05:00') } },
    offline: { label: 'Offline', data: { weather: { status: 'offline' } } },
  },
  weather: {
    typical: { label: 'Sunny', data: { clock: new Date('2026-12-06T15:00:00-05:00') } },
    cloudy: { label: 'Cloudy', data: { weather: { status: 'ready', condition: 'cloudy', current: 14, high: 16 } } },
    rain: { label: 'Rain', data: { weather: { status: 'ready', condition: 'rain', current: 11, high: 14 } } },
    snow: { label: 'Snow', data: { weather: { status: 'ready', condition: 'snow', current: -4, high: -1 } } },
    storm: { label: 'Thunderstorms', data: { weather: { status: 'ready', condition: 'storm', current: 21, high: 25 } } },
    beforeHandoff: { label: '6:15 PM • 25% revealed', data: { clock: new Date('2026-12-06T18:15:00-05:00') } },
    halfwayHandoff: { label: '7:30 PM • 50% revealed', data: { clock: new Date('2026-12-06T19:30:00-05:00') } },
    afterHandoff: { label: '7:31 PM • Tomorrow', data: { clock: new Date('2026-12-06T19:31:00-05:00') } },
    offline: { label: 'Offline', data: { weather: { status: 'offline' } } },
  },
  agenda: { ...Object.fromEntries(Object.entries(todayFixtures).map(([key, fixture]) => {
    const travel = 'travel' in fixture ? fixture.travel : undefined;
    return [key, {
      label: fixture.label,
      data: { agenda: fixture.data, travel: travel?.estimate, clock: travel?.clock },
    }];
  })),
    school: { label: 'A/B school schedule', data: {
      agenda: { status: 'ready', events: todayFixtures.typical.data.events.slice(1) },
      clock: new Date('2027-01-28T07:00:00-05:00'),
      week: { fromDate: '2027-01-29', events: [], school: { id: 'school', events: [
        { startsAt: '2027-01-28', title: 'A Day - Early Dismissal (PLC)' },
        { startsAt: '2027-01-29', title: 'B Day' },
      ] } },
    } },
    family: { label: 'Family profiles', data: {
      agenda: { status: 'ready', events: familyEvents },
      clock: new Date('2026-12-06T07:00:00-05:00'),
    } },
    week: { label: 'Typical day · Upcoming events', data: {
      agenda: todayFixtures.typical.data,
      clock: new Date('2026-12-06T12:00:00-05:00'),
      week: { fromDate: '2026-12-07', events: [
        { id: 'week-monday', calendar: 'school', startsAt: '2026-12-07T08:00:00-05:00', title: 'School — B Day' },
        { id: 'week-tuesday', calendar: 'family', startsAt: '2026-12-08T17:30:00-05:00', title: 'Dinner with family' },
        { id: 'week-wednesday', calendar: 'sports', startsAt: '2026-12-09T16:00:00-05:00', title: 'Swim practice' },
        { id: 'week-thursday', calendar: 'school', startsAt: '2026-12-10T14:30:00-05:00', title: 'Winter concert' },
        { id: 'week-friday', calendar: 'family', startsAt: '2026-12-11T18:00:00-05:00', title: 'Movie night' },
        { id: 'week-saturday', calendar: 'sports', startsAt: '2026-12-12T10:00:00-05:00', title: 'Softball practice' },
        { id: 'week-sunday', calendar: 'family', startsAt: '2026-12-13', allDay: true, title: 'Family day' },
      ] },
    } },
    evening: { label: 'Evening · Tomorrow preview', data: {
      agenda: todayFixtures.typical.data,
      clock: new Date('2026-12-06T18:10:00-05:00'),
      week: { fromDate: '2026-12-07', events: [
        { id: 'tomorrow-school', calendar: 'school', startsAt: '2026-12-07T08:00:00-05:00', title: 'School' },
        { id: 'tomorrow-dinner', calendar: 'family', startsAt: '2026-12-07T18:00:00-05:00', title: 'Dinner with family' },
        { id: 'later-practice', calendar: 'sports', startsAt: '2026-12-10T16:00:00-05:00', title: 'Practice' },
      ] },
    } },
  },
  home: {
    typical: { ...typical, data: { home: {
      status: 'ready',
      readings: [
        { id: 'climate.hall', name: 'Hallway Nest', kind: 'thermostat', room: 'Hallway', value: 20.6, target: 21.1, mode: 'heating' },
        { id: 'sensor.hall_humidity', name: 'Hall humidity', kind: 'humidity', value: 46 },
      ],
      lights: [],
    }, thermostatHistory: {
      end: Date.parse('2026-12-05T10:00:00-05:00'),
      activity: [
        { start: Date.parse('2026-12-05T06:10:00-05:00'), end: Date.parse('2026-12-05T07:45:00-05:00'), action: 'heating' },
        { start: Date.parse('2026-12-05T09:00:00-05:00'), end: Date.parse('2026-12-05T10:00:00-05:00'), action: 'heating' },
      ],
      temperatures: [68, 67.9, 67.7, 67.4, 67.4, 67.1, 66.8, 66.6, 66.5, 66.6, 67.2, 67.6, 68.2, 68.4, 68.3, 68.8, 69]
        .map((fahrenheit) => (fahrenheit - 32) / 1.8),
    } } },
    offline: { label: 'Offline', data: { home: { status: 'offline' } } },
    unconfigured: { label: 'Not configured', data: { home: { status: 'unconfigured' } } },
  },
  sonos: {
    favorites: { label: 'Favorites', data: { sonos: {
      status: 'ready', rooms: ['Kitchen'], transport: 'STOPPED', title: '', artist: '', trackKey: 'sample-favorite',
      progress: { elapsed: 0, duration: 255 },
    } } },
    typical: { label: 'Playing', data: { sonos: {
      status: 'ready', rooms: ['Kitchen', 'Living Room'], transport: 'PLAYING', title: 'Sunday Morning', artist: 'Sample artist',
      trackKey: 'sample-track', progress: { elapsed: 45, duration: 255 },
    } } },
    advertisement: { label: 'Advertisements', data: { sonos: {
      status: 'ready', rooms: ['Kitchen'], transport: 'PLAYING', title: 'Advertisements', artist: '',
    } } },
    untitled: { label: 'Playing without track details', data: { sonos: {
      status: 'ready', rooms: ['Kitchen'], transport: 'PLAYING', title: '', artist: '',
    } } },
    offline: { label: 'Unavailable', data: { sonos: { status: 'unavailable' } } },
  },
  countdown: { typical: { label: 'Birthday, Christmas, and New Year', data: {
    clock: new Date('2026-12-06T15:00:00-05:00'),
    agenda: { status: 'ready', events: [] },
    calendars: sampleCalendars,
    upcoming: { status: 'ready', events: [
      { id: 'birthday', calendar: 'family', title: 'Alex’s birthday', eventType: 'Birthday', startsAt: '2026-12-19' },
      { id: 'christmas', calendar: 'family', title: 'Christmas', eventType: 'Christmas', startsAt: '2026-12-25' },
      { id: 'new-year', calendar: 'family', title: 'New Year’s Eve', eventType: 'New Year’s', startsAt: '2026-12-31' },
    ] },
  } },
    birthdayToday: countdownFixture('Birthday', 'Alex’s birthday', '2026-12-19',
      new Date('2026-12-19T12:00:00-05:00'), 'Birthday today'),
    christmasToday: countdownFixture('Christmas', 'Christmas', '2026-12-25',
      new Date('2026-12-25T12:00:00-05:00'), 'Christmas today'),
    newYearToday: countdownFixture('New Year’s', 'New Year’s Day', '2027-01-01',
      new Date('2027-01-01T12:00:00-05:00'), 'New Year’s Day today'),
    halloweenToday: countdownFixture('Halloween', 'Halloween', '2026-10-31',
      new Date('2026-10-31T12:00:00-04:00'), 'Halloween today'),
    valentinesToday: countdownFixture('Valentine’s Day', 'Valentine’s Day', '2027-02-14',
      new Date('2027-02-14T12:00:00-05:00'), 'Valentine’s Day today'),
    finalHours: countdownFixture('Birthday', 'Alex’s birthday party', '2026-12-19T17:05:00-05:00',
      new Date('2026-12-19T15:00:00-05:00'), '2 hours, 5 minutes left'),
    finalMinutes: countdownFixture('Birthday', 'Alex’s birthday party', '2026-12-19T15:12:34-05:00',
      new Date('2026-12-19T15:00:00-05:00'), '12 minutes, 34 seconds left'),
    finalSeconds: countdownFixture('Birthday', 'Alex’s birthday party', '2026-12-19T15:00:24-05:00',
      new Date('2026-12-19T15:00:00-05:00'), '24 seconds left'),
    christmas: countdownFixture('Christmas', 'Christmas', '2026-12-25', new Date('2026-12-18T12:00:00-05:00')),
    newYear: countdownFixture('New Year’s', 'New Year’s Eve', '2026-12-31', new Date('2026-12-24T12:00:00-05:00')),
    halloween: countdownFixture('Halloween', 'Halloween', '2026-10-31', new Date('2026-10-24T12:00:00-04:00')),
    valentine: countdownFixture('Valentine’s Day', 'Valentine’s Day', '2027-02-14', new Date('2027-02-07T12:00:00-05:00')),
  },
};
const sizeLabels: Record<ModuleSize, string> = { small: 'Small', medium: 'Medium', tall: 'Tall (2 rows)', wide: 'Wide' };
const { regionalPreferences } = defaultConfiguration;

export function ModuleLab() {
  const [preview, setPreview] = useState<Preview>('weather');
  const [scenario, setScenario] = useState('typical');
  const [packageWaiting, setPackageWaiting] = useState(false);
  const [previewWidth, setPreviewWidth] = useState('620');
  const [todaySettings, setTodaySettings] = useState<typeof defaultTodaySettings>({
    ...defaultTodaySettings, calendarPreferences: { school: { enabled: true, school: true, color: sampleCalendars[0].color } },
  });
  const [board, setBoard] = useState<BoardSettings>({ message: defaultBoardMessage, style: 'felt' });
  const [sonosVolume, setSonosVolume] = useState(65);
  const [sonosMuted, setSonosMuted] = useState(false);
  const [sonosPlaying, setSonosPlaying] = useState(true);
  const [sampleFavorite, setSampleFavorite] = useState('');
  const [sonosLayout, setSonosLayout] = useState<SonosLayout>('compact');
  const [sonosPosition, setSonosPosition] = useState<number>();
  const moduleId = preview === 'letter-board' ? null : preview;
  const neighbors = moduleIds.filter((id) => id !== moduleId).slice(0, 2);

  const data = moduleId ? fixtures[moduleId][scenario].data : undefined;
  const sonos = data?.sonos;
  const previewSonos = sonos?.status === 'ready'
    ? { ...sonos, volume: sonosVolume, muted: sonosMuted, title: sonos.transport === 'STOPPED' ? sampleFavorite : sonos.title,
      transport: sonosPlaying && (sonos.transport !== 'STOPPED' || sampleFavorite) ? 'PLAYING' : 'PAUSED_PLAYBACK',
      progress: sonos.progress && sonosPosition !== undefined ? { ...sonos.progress, elapsed: sonosPosition } : sonos.progress }
    : sonos;
  const sonosControls: SonosControls = {
    pending: false,
    error: '',
    async send(command) {
      if (typeof command === 'object') {
        if ('volume' in command) setSonosVolume(command.volume);
        else if ('mute' in command) setSonosMuted(command.mute);
        else if ('seek' in command) setSonosPosition(command.seek);
      }
      if (command === 'Play' || command === 'Pause') setSonosPlaying(command === 'Play');
    },
  };
  const favoriteControls: SonosFavoriteControls = {
    list: { status: 'ready', items: ['Blue Hour', 'Sunday Soul', 'Morning Light', 'Soft Focus', 'Golden Hour', 'After Hours',
      'High Desert', 'Kitchen Disco', 'Something Quiet', 'Bossa Cafe', 'Coastal Drive', 'Rain Check']
      .map((title) => ({ id: title, title, playable: true, queueable: true })) },
    async enqueue() { return true; },
    async play(id) {
      setSampleFavorite(id);
      setSonosPlaying(true);
      return true;
    },
  };

  return (
    <Workspace controls={<>
      <section className="dev-section dev-fields">
        <label>Module
          <Select value={preview} onChange={(event) => {
            setPreview(event.currentTarget.value as Preview);
            setScenario('typical');
          }}>
            {moduleIds.map((id) => <option key={id} value={id}>{moduleCatalog[id].label}</option>)}
            <option value="letter-board">Letter board</option>
          </Select>
        </label>
        {moduleId ? <label>Sample data
          <Select value={scenario} onChange={(event) => setScenario(event.target.value)}>
            {Object.entries(fixtures[moduleId]).map(([key, fixture]) => (
              <option key={key} value={key}>{fixture.label}</option>
            ))}
          </Select>
        </label> : null}
        <label>Preview width
          <Select value={previewWidth} onChange={(event) => setPreviewWidth(event.target.value)}>
            <option value="620">Standard (620 px)</option>
            <option value="380">Compact (380 px)</option>
          </Select>
        </label>
        {moduleId === 'sonos' && <label>Sonos layout
          <Select value={sonosLayout} onChange={(event) => setSonosLayout(event.target.value === 'vinyl' ? 'vinyl' : 'compact')}>
            <option value="compact">Compact</option>
            <option value="vinyl">Vinyl</option>
          </Select>
        </label>}
      </section>
      {moduleId === 'agenda' ? (
        <section className="dev-section">
          <TodaySettingsFields value={todaySettings} onChange={setTodaySettings} />
        </section>
      ) : null}
      <section className="dev-section">
        {moduleId === 'home' && <label><input type="checkbox" checked={packageWaiting}
          onChange={event => setPackageWaiting(event.target.checked)} /> Package waiting</label>}
        <AppearanceControl />
        <LocalAccentChoices />
        <p>Sample edits stay in this preview.</p>
      </section>
    </>}>
      <div className="module-lab">
        {moduleId === 'sonos' && <section aria-labelledby="lab-sonos-app">
          <h2 id="lab-sonos-app">Full Sonos player</h2>
          <Sonos state={previewSonos} {...sonosControls} favorites={scenario === 'favorites' ? favoriteControls : undefined} />
        </section>}
        {moduleId ? (
        <div className="module-lab-previews" data-preview-width={previewWidth}>
          {sizesForModule(moduleId).map((size) => (
            <section key={size} aria-labelledby={`lab-${size}`}>
              <h2 id={`lab-${size}`}>{moduleId === 'photos' && size === 'wide' ? 'Wide (2 rows)' : sizeLabels[size]}</h2>
              <div className="wall-preview module-lab-stage">
                <ModuleGrid>
                  <ModuleSlot size={size} data-module-id={moduleId}>
                    <div className="module-content"><div>
                      <DashboardModuleView id={moduleId} size={size} preferences={regionalPreferences}
                        data={moduleId === 'sonos' ? { sonos: previewSonos } : data} moduleSettings={{ agenda: todaySettings, sonos: { layout: sonosLayout } }}
                        frontDoor={moduleId === 'home' && packageWaiting ? {
                          status: { sensors: {}, delivery: { at: Date.UTC(2026, 11, 6, 17, 34), image: false } },
                          open: () => setPackageWaiting(false),
                        } : undefined}
                        sonosControls={moduleId === 'sonos' ? sonosControls : undefined}
                        onOpenSonos={() => document.getElementById('lab-sonos-app')?.scrollIntoView()} />
                    </div></div>
                  </ModuleSlot>
                  {size === 'tall' ? neighbors.map((id) => (
                    <ModuleSlot size="small" key={id}>
                      <div className="module-content" inert>
                        <div><DashboardModuleView id={id} size="small" preferences={regionalPreferences} data={fixtures[id].typical.data} /></div>
                      </div>
                    </ModuleSlot>
                  )) : null}
                </ModuleGrid>
              </div>
            </section>
          ))}
        </div>
        ) : (
          <div className="module-lab-previews module-lab-board" data-preview-width={previewWidth}>
            <LetterBoard as="section" settings={board} canEdit onChange={setBoard} />
          </div>
        )}
      </div>
    </Workspace>
  );
}
