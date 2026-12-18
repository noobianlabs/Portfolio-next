/** @template {{id: string}} T @param {string} hash @param {readonly T[]} projects */
export function projectFromHash(hash, projects) {
  let id;
  try {
    id = decodeURIComponent(hash.replace(/^#/, ''));
  } catch {
    return null;
  }
  // A fragment is data, never a CSS selector.
  return projects.find(project => project.id === id) || null;
}

/** @param {{group: string}} project @param {string} filter */
export function matchesProjectFilter(project, filter) {
  return filter === 'all' || project.group === filter;
}

/**
 * @template {string} F
 * @param {{group: string}} project
 * @param {F} filter
 * @returns {F | 'all'}
 */
export function filterForLinkedProject(project, filter) {
  return matchesProjectFilter(project, filter) ? filter : 'all';
}

/**
 * Only the same-origin room may receive readiness and Escape messages.
 * @param {{href: string, parentHref: string | null, isFramed: boolean}} input
 */
export function embeddedContext({ href, parentHref, isFramed }) {
  if (!isFramed || !parentHref) return null;
  try {
    const current = new URL(href);
    const parent = new URL(parentHref);
    const params = current.searchParams;
    const attempt = params.get('_studioAttempt');
    if (current.origin !== parent.origin || parent.pathname !== '/studio-runtime/index.html') return null;
    if (params.getAll('embedded').length !== 1 || params.get('embedded') !== '1') return null;
    if (params.getAll('_studioAttempt').length !== 1 || !attempt || !/^\d+$/.test(attempt)) return null;
    return { origin: current.origin, attempt };
  } catch {
    return null;
  }
}

/**
 * Mount only from a React effect: server HTML stays useful without claiming that
 * the interactive view is ready. Cleanup supports navigation and Strict Mode.
 * @param {{page: HTMLElement, window: Window}} input
 */
export function mountPortfolioBridge({ page, window }) {
  let parentHref = null;
  try {
    if (window.parent !== window) parentHref = window.parent.location.href;
  } catch {
    // A cross-origin frame is not a trusted studio host.
  }
  const context = embeddedContext({ href: window.location.href, parentHref, isFramed: window.parent !== window });
  page.setAttribute('data-portfolio-ready', '1');
  if (context) window.parent.postMessage({ type: 'studio:portfolio-ready', attempt: context.attempt }, context.origin);

  /** @param {KeyboardEvent} event */
  function closeOnEscape(event) {
    if (event.key !== 'Escape' || event.defaultPrevented || !context) return;
    window.parent.postMessage({ type: 'studio:close-computer', attempt: context.attempt }, context.origin);
  }
  window.addEventListener('keydown', closeOnEscape);
  return {
    embedded: Boolean(context),
    cleanup() {
      window.removeEventListener('keydown', closeOnEscape);
      page.removeAttribute('data-portfolio-ready');
    },
  };
}

// Sections after the initially hidden filters can move during hydration.
// Do not rewrite Back/Forward restoration, reloaded scroll, or project notes.
export function initialReadingAnchor(hash, navigationType) {
  if (navigationType !== 'navigate') return null
  return ['#about', '#extendo-work-sample', '#contact'].includes(hash) ? hash.slice(1) : null
}
export function shouldRealignReadingAnchor(current, previousDestination, destination) {
  if (![current, previousDestination, destination].every(Number.isFinite)) return false
  if (Math.abs(previousDestination - destination) <= 2 || Math.abs(current - destination) <= 2) return false
  return current === 0 || Math.abs(current - previousDestination) <= 2
}
