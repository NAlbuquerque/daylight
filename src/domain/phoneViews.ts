const phoneViews = new Set(['manage', 'edit', 'video', 'upload', 'album']);

export function isPhoneLink(query: URLSearchParams) {
  const views = query.getAll('view');
  return views.length === 1 && phoneViews.has(views[0]);
}
