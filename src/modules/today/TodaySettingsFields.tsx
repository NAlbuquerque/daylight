import { Input, Select } from '../../ui/Controls';
import { SettingChoices } from '../../ui/SettingChoices';
import { calendarPreference, countdownCalendarMode, sampleCalendars, type CalendarInfo } from './events';
import { todayEventLimits, type CalendarPreference, type TodaySettings } from './settings';
import './settings.css';

const eventLimitOptions = todayEventLimits.map((value) => ({ value, label: String(value) }));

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
      <label>
        <span>Header theme</span>
        <Select value={value.headerTheme ?? 'americana'} onChange={(event) =>
          onChange({ ...value, headerTheme: event.currentTarget.value === 'none' ? 'none' : 'americana' })}>
          <option value="americana">Americana</option>
          <option value="none">None</option>
        </Select>
      </label>
      <fieldset>
        <legend>{calendars === sampleCalendars ? 'Sample calendars' : 'Show in Calendar'}</legend>
        {calendars.length ? <ul className="today-calendar-settings">{calendars.map((calendar) => {
          const { id, label } = calendar;
          const preference = calendarPreference(calendar, value);
          return (
            <li className="today-calendar-setting" key={id}>
              <label>
                <Input type="checkbox" checked={preference.enabled} onChange={(event) => {
                  updateCalendar(id, {
                    ...preference,
                    enabled: event.currentTarget.checked,
                    countdown: countdownCalendarMode(preference, calendar.dedicatedCountdown),
                  });
                }} />
                <span>{label}</span>
              </label>
              <Input type="color" className="today-calendar-color" aria-label={`${label} color`} value={preference.color}
                onInput={(event) => updateCalendar(id, { ...preference, color: event.currentTarget.value })} />
            </li>
          );
        })}</ul> : <p>No calendars available.</p>}
      </fieldset>
      <SettingChoices label="Today event limit" value={value.eventLimit} options={eventLimitOptions}
        onChange={(eventLimit) => onChange({ ...value, eventLimit })} />
      <fieldset>
        <legend>Event details</legend>
        <label>
          <Input type="checkbox" checked={value.showLocations}
            onChange={(event) => onChange({ ...value, showLocations: event.currentTarget.checked })} />
          <span>Show locations</span>
        </label>
        <label>
          <Input type="checkbox" checked={value.showTravelEstimates !== false}
            onChange={(event) => onChange({ ...value, showTravelEstimates: event.currentTarget.checked })} />
          <span>Show travel estimates</span>
        </label>
      </fieldset>
    </div>
  );
}
