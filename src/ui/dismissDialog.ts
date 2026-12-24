// Keep the native modal and its contents mounted until the fade finishes.
export function dismissDialog(dialog: HTMLDialogElement | null) {
  if (!dialog?.open || dialog.hasAttribute('data-dismissing')) return;
  dialog.setAttribute('data-dismissing', '');
  const fade = dialog.getAnimations?.().find(animation =>
    'transitionProperty' in animation && animation.transitionProperty === 'opacity');
  const finish = () => {
    dialog.removeAttribute('data-dismissing');
    if (dialog.open) dialog.close();
  };
  if (fade) void fade.finished.then(finish, finish);
  else finish();
}
