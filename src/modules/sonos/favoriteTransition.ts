export function transferFavoriteRecord(stage: HTMLElement, button: HTMLButtonElement) {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const source = button.querySelector<HTMLElement>('.sonos-favorite-disc');
  const sleeve = button.querySelector<HTMLElement>('.sonos-favorite-sleeve');
  const platter = stage.querySelector<HTMLElement>('.sonos-vinyl-disc');
  const arm = stage.querySelector<HTMLElement>('.sonos-vinyl-arm');
  if (!source?.animate || !sleeve || !platter || !arm) return;
  const origin = stage.getBoundingClientRect();
  const start = source.getBoundingClientRect();
  const end = platter.getBoundingClientRect();
  if (!start.width || !end.width || !button.isConnected) return;

  const flight = document.createElement('div');
  flight.className = 'sonos-favorite-flight';
  flight.setAttribute('aria-hidden', 'true');
  function copy(element: HTMLElement) {
    const box = element.getBoundingClientRect();
    const clone = element.cloneNode(true) as HTMLElement;
    Object.assign(clone.style, { left: `${box.left - origin.left}px`, top: `${box.top - origin.top}px`, width: `${box.width}px`, height: `${box.height}px` });
    flight.append(clone);
    return clone;
  }
  const record = copy(source);
  const cover = copy(sleeve);
  stage.append(flight);

  const x = end.left - start.left + (end.width - start.width) / 2;
  const y = end.top - start.top + (end.height - start.height) / 2;
  const scale = end.width / start.width;
  const slide = Math.max(4, Math.min(start.width * .57, origin.right - start.right - 4));
  const lift = start.top - origin.top < start.height ? 8 : -18;
  const duration = 850;
  const options: KeyframeAnimationOptions = { duration, fill: 'both' };
  const recordMotion = record.animate([
    { offset: 0, transform: 'translate(0, 0)', easing: 'ease-out' },
    { offset: .23, transform: `translateX(${slide}px)`, easing: 'ease-in-out' },
    { offset: .52, transform: `translate(${(x + slide) / 2}px, ${y / 2 + lift}px) perspective(450px) rotateX(105deg) rotateZ(-18deg) scale(${(1 + scale) / 2})`, easing: 'ease-out' },
    { offset: .91, transform: `translate(${x}px, ${y - 4}px) perspective(450px) rotateX(360deg) scale(${scale})`, easing: 'ease-in' },
    { offset: 1, transform: `translate(${x}px, ${y}px) perspective(450px) rotateX(360deg) scale(${scale})` },
  ], options);
  const coverMotion = cover.animate([{ opacity: 1 }, { opacity: 1, offset: .22 }, { opacity: 0, offset: .55 }, { opacity: 0 }], options);
  const playerMotion = stage.querySelector('.sonos-now-playing')?.animate([
    { opacity: 0 }, { opacity: 0, offset: .18 }, { opacity: 1, offset: .7 }, { opacity: 1 },
  ], { duration });
  const armMotion = arm.animate([
    { transform: 'rotate(0deg)' }, { transform: 'rotate(0deg)', offset: .84 }, { transform: getComputedStyle(arm).transform },
  ], { duration: 1000 });
  const platterMotion = platter.animate([{ opacity: 0 }, { opacity: 0 }], { duration });
  void recordMotion.finished.then(() => flight.remove(), () => flight.remove());
  return () => {
    for (const animation of [recordMotion, coverMotion, playerMotion, armMotion, platterMotion]) animation?.cancel();
    flight.remove();
  };
}

export function transferFavoriteArtwork(stage: HTMLElement, button: HTMLButtonElement) {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const sleeve = button.querySelector<HTMLElement>('.sonos-favorite-sleeve');
  const artwork = stage.querySelector<HTMLElement>('.sonos-card-media .sonos-art');
  if (!sleeve?.animate || !artwork || !button.isConnected) return;

  const origin = stage.getBoundingClientRect();
  const start = sleeve.getBoundingClientRect();
  const end = artwork.getBoundingClientRect();
  if (!start.width || !end.width) return;

  const flight = document.createElement('div');
  flight.className = 'sonos-favorite-flight';
  flight.setAttribute('aria-hidden', 'true');
  const cover = sleeve.cloneNode(true) as HTMLElement;
  Object.assign(cover.style, {
    left: `${start.left - origin.left}px`,
    top: `${start.top - origin.top}px`,
    width: `${start.width}px`,
    height: `${start.height}px`,
    transformOrigin: 'top left',
  });
  flight.append(cover);
  stage.append(flight);

  const duration = 380;
  const transform = `translate(${end.left - start.left}px, ${end.top - start.top}px) scale(${end.width / start.width})`;
  const coverMotion = cover.animate([
    { transform: 'translate(0, 0)', opacity: 1, easing: 'cubic-bezier(.22, .7, .25, 1)' },
    { transform, opacity: 1, offset: .8 },
    { transform, opacity: 0 },
  ], { duration });
  const artworkMotion = artwork.animate([
    { opacity: 0 }, { opacity: 0, offset: .7 }, { opacity: 1 },
  ], { duration });
  void coverMotion.finished.then(() => flight.remove(), () => flight.remove());
  return () => {
    coverMotion.cancel();
    artworkMotion.cancel();
    flight.remove();
  };
}
