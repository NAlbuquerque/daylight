import { Input, Select } from '../../ui/Controls';
import { calendarPreference, sampleCalendars, type CalendarInfo } from './events';
import { todayEventLimits, type CalendarPreference, type TodaySettings } from './settings';
import './settings.css';

export function TodaySettingsFields({ value, onChange, calendars = sampleCalendars }: {
  value: TodaySettings;
  calendars?: readonly CalendarInfo[];
  onChange: (settings: TodaySettings) => void;
}) {
  function updateCalendar(id: string, preference: CalendarPreference) {
    onChange({ ...value, calendarPreferences: { ...value.calendarPreferences, [id]: preference } });
  }

  return (
    <div className="today-settings-fields">
      <fieldset>
        <legend>{calendars === sampleCalendars ? 'Sample calendars' : 'Calendars'}</legend>
        {calendars.length ? calendars.map((calendar) => {
          const { id, label } = calendar;
          const preference = calendarPreference(calendar, value);
          return (
            <div className="today-calendar-setting" key={id}>
              <label>
                <Input type="checkbox" checked={preference.enabled} onChange={(event) => {
                  updateCalendar(id, { ...preference, enabled: event.currentTarget.checked });
                }} />
                {label}
              </label>
              <Input type="color" aria-label={`${label} color`} value={preference.color}
                onInput={(event) => updateCalendar(id, { ...preference, color: event.currentTarget.value })} />
            </div>
          );
        }) : <p>No calendars available.</p>}
      </fieldset>
      <label>
        Maximum events for Today
        <Select value={value.eventLimit} onChange={(event) => {
          const limit = todayEventLimits.find((option) => String(option) === event.currentTarget.value);
          if (limit) onChange({ ...value, eventLimit: limit });
        }}>
          {todayEventLimits.map((limit) => <option key={limit} value={limit}>{limit}</option>)}
        </Select>
      </label>
      <label>
        <Input type="checkbox" checked={value.showLocations}
          onChange={(event) => onChange({ ...value, showLocations: event.currentTarget.checked })} />
        Show locations
      </label>
      <label>
        <Input type="checkbox" checked={value.showTravelEstimates !== false}
          onChange={(event) => onChange({ ...value, showTravelEstimates: event.currentTarget.checked })} />
        Show travel estimates
      </label>
    </div>
  );
}
