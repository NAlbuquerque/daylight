import { Skeleton } from '../../ui/Skeleton';
import { Moon, Sun, Sunrise, Utensils } from 'lucide-react';
import type { ModuleSize } from '../../domain/moduleCatalog';
import { Panel } from '../../ui/Panel';
import { mealSlots, type MealPlan } from './plan';
import './meals.css';

const icons = { Breakfast: Sunrise, Lunch: Sun, Dinner: Moon };

export function MealsCard({ plan, size, locale }: { plan?: MealPlan; size: ModuleSize; locale: string }) {
  const wide = size === 'wide';
  const days = plan && 'days' in plan ? plan.days : undefined;
  const title = <h2><Utensils size={17} aria-hidden="true" />Meals</h2>;
  return <Panel as="article" className="module meals" aria-label="Meals">
    {!days && <>{title}{plan && 'message' in plan ? <p role="status">{plan.message}</p> : <Skeleton label="Loading meals" />}</>}
    {plan && 'stale' in plan && plan.stale && <p role="status">Meals may be out of date.</p>}
    {days && <div className="meal-week" key={days[0].date.toString()} tabIndex={0} data-touch-scroll=""
      role="region" aria-label="Seven-day meal plan">
      {wide ? <table>
        <thead><tr><th scope="col">{title}</th>{mealSlots.map((slot) => {
          const Icon = icons[slot];
          return <th scope="col" key={slot}><span><Icon aria-hidden="true" size={16} />{slot}</span></th>;
        })}</tr></thead>
        <tbody>{days.map((day, index) => <tr key={day.date.toString()} aria-current={index === 0 ? 'date' : undefined}>
          <th scope="row"><time dateTime={day.date.toString()}>
            {index === 0 ? 'Today' : day.date.toLocaleString(locale, { weekday: 'short', month: 'short', day: 'numeric' })}
          </time></th>
          {mealSlots.map((slot) => <td key={slot}>{day[slot].join(' · ')}</td>)}
        </tr>)}</tbody>
      </table> : <>
        {title}
        <ol>{days.map((day, index) => <li key={day.date.toString()} aria-current={index === 0 ? 'date' : undefined}>
          <time dateTime={day.date.toString()}>{index === 0 ? 'Today' : day.date.toLocaleString(locale, {
            weekday: 'short', month: 'short', day: 'numeric',
          })}</time>
          {mealSlots.map((slot) => {
            if (!day[slot].length) return null;
            const Icon = icons[slot];
            return <div className="meal-entry" key={slot} data-slot={slot}>
              <Icon role="img" aria-label={slot} size="1em"><title>{slot}</title></Icon>
              <span>{day[slot].join(' · ')}</span>
            </div>;
          })}
        </li>)}</ol>
      </>}
    </div>}
  </Panel>;
}
