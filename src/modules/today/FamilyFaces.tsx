import type { FamilyMember } from './events';
import './family.css';

export function FamilyFaces({ people, expanded = false }: { people?: FamilyMember[]; expanded?: boolean }) {
  if (!people?.length) return null;
  const names = people.map(person => person.name).join(', ');
  return <span className="family-faces" data-expanded={expanded} title={names} role="img" aria-label={names}>
    {people.slice(0, expanded ? people.length : 2).map(({ name, photo }, index) =>
      <span className="family-person" key={index}>
        <span className="family-face">{photo ? <img src={photo} alt="" /> :
          name.trim().split(/\s+/).slice(0, 2).map(part => Array.from(part)[0]).join('').toUpperCase() || '?'}</span>
        {expanded && name}
      </span>)}
    {!expanded && people.length > 2 && <span className="family-face">+{people.length - 2}</span>}
  </span>;
}
