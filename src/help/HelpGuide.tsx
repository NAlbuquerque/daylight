import { guideTopics } from './guide';
import './guide.css';

export function HelpGuide() {
  return (
    <ul className="help-guide-topics" role="list">
      {guideTopics.map((topic) => (
        <li key={topic.id}>
          <h3>{topic.title}</h3>
          <p>{topic.summary}</p>
        </li>
      ))}
    </ul>
  );
}
