import { Button } from '../ui/Controls';
import { DialogPanel } from '../ui/Panel';
import type { Ref } from 'react';
import { guideTopics } from './guide';
import './guide.css';

export function HelpGuide({ dialogRef }: { dialogRef: Ref<HTMLDialogElement> }) {
  return (
    <DialogPanel className="help-guide" ref={dialogRef} aria-labelledby="help-guide-title">
      <header className="help-guide-header">
        <h2 id="help-guide-title">Features at a glance</h2>
        <form method="dialog"><Button type="submit">Close</Button></form>
      </header>
      <ul className="help-guide-topics" role="list">
        {guideTopics.map((topic) => (
          <li key={topic.id}>
            <h3>{topic.title}</h3>
            <p>{topic.summary}</p>
          </li>
        ))}
      </ul>
    </DialogPanel>
  );
}
