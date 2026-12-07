import { useState, type FormEvent } from 'react';
import { youtubeVideoId } from '../domain/youtube';
import { Button, Input } from '../ui/Controls';
import { Panel } from '../ui/Panel';

export function SendWallVideo({ onLocked }: { onLocked: () => void }) {
  const [url, setUrl] = useState('');
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;
    if (!youtubeVideoId(url)) {
      setMessage('Paste a YouTube video link.');
      return;
    }
    setSending(true);
    setMessage('');
    try {
      const response = await fetch('/api/wall-video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
        signal: AbortSignal.timeout(5000),
      });
      if (response.status === 401) { onLocked(); return; }
      if (!response.ok) {
        const result = await response.json();
        setMessage(result.error || 'Could not send the video.');
        return;
      }
      setUrl('');
      setMessage('Sent to the wall.');
    } catch {
      setMessage('Could not confirm delivery. Check your connection to Daylight.');
    } finally {
      setSending(false);
    }
  }

  return <Panel as="section" className="phone-console-panel" aria-labelledby="send-wall-video">
    <h2 id="send-wall-video">Send to wall</h2>
    <form className="phone-wall-video" onSubmit={(event) => void submit(event)}>
      <label htmlFor="wall-video-link">YouTube link</label>
      <Input id="wall-video-link" type="url" autoComplete="off" required disabled={sending} value={url}
        onChange={(event) => { setUrl(event.target.value); setMessage(''); }} />
      <Button type="submit" variant="primary" disabled={sending}>{sending ? 'Sending…' : 'Send video'}</Button>
    </form>
    {message && <p role="status">{message}</p>}
  </Panel>;
}
