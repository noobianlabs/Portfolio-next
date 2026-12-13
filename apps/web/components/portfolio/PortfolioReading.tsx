import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { MouseEvent, ReactNode } from 'react';
import { embeddedContext, filterForLinkedProject, initialReadingAnchor, mountPortfolioBridge, matchesProjectFilter, projectFromHash, shouldRealignReadingAnchor } from './discovery.mjs';
import { publicProjects } from './projects';
import type { ProjectFilter } from './projects';
import styles from '../../styles/Portfolio.module.css';

const subscribeHydration = () => () => {};
const getEnhancedSnapshot = () => true;
const getServerSnapshot = () => false;
const subscribeHash = (onChange: () => void) => {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
};
const getHashSnapshot = () => window.location.hash;
const getServerHashSnapshot = () => '';
function getEmbeddedSnapshot() {
  let parentHref = null;
  try { parentHref = window.parent !== window ? window.parent.location.href : null; } catch { /* Cross-origin parents are not trusted. */ }
  return Boolean(embeddedContext({ href: window.location.href, parentHref, isFramed: window.parent !== window }));
}

const filters: readonly { value: ProjectFilter; label: string }[] = [
  { value: 'all', label: 'All categories' },
  { value: 'engineering', label: 'Engineering' },
  { value: 'community', label: 'Community & advocacy' },
];

function DecorativeArrow({ down = false }: { down?: boolean }) {
  return (
    <svg width="1em" height="1em" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" style={{ verticalAlign: '-0.125em' }}>
      <path d={down ? 'M4 4l8 8M4 12h8V4' : 'M4 12l8-8M4 4h8v8'} />
    </svg>
  );
}

function ExternalLink({ href, children, className, context }: { href: string; children: ReactNode; className?: string; context?: string }) {
  return <a href={href} target="_blank" rel="noopener noreferrer" className={className}>{children} <span aria-hidden="true"><DecorativeArrow /></span><span className={styles.srOnly}>{`${context ? ` for ${context}` : ""} (opens in a new tab)`}</span></a>;
}

export default function PortfolioReading() {
  const root = useRef<HTMLDivElement>(null);
  const enhanced = useSyncExternalStore(subscribeHydration, getEnhancedSnapshot, getServerSnapshot);
  const embedded = useSyncExternalStore(subscribeHydration, getEmbeddedSnapshot, getServerSnapshot);
  const [filter, setFilter] = useState<ProjectFilter>('all');
  const [reveal, setReveal] = useState<{ id: string } | null>(null);
  const hash = useSyncExternalStore(subscribeHash, getHashSnapshot, getServerHashSnapshot);
  const initialProject = projectFromHash(hash, publicProjects);
  const revealTarget = reveal ?? initialProject;

  const initialAnchor = useRef<{ hash: string; target: HTMLElement; destination: number } | null>(null);
  useLayoutEffect(() => {
    const page = root.current;
    if (!page || embedded) return;
    // Clamp the browser's original scroll destination to this reader's scroll range.
    const destinationOf = (target: HTMLElement) => {
      const padding = parseFloat(getComputedStyle(page).scrollPaddingTop) || 0;
      const top = target.getBoundingClientRect().top - page.getBoundingClientRect().top;
      return Math.max(0, Math.min(page.scrollHeight - page.clientHeight, page.scrollTop + top - padding));
    };
    if (!enhanced) {
      const navigation = window.performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
      const id = initialReadingAnchor(window.location.hash, navigation?.type);
      const target = id ? page.querySelector<HTMLElement>(`#${id}`) : null;
      if (!target) return;
      const controller = new AbortController();
      const entry = { hash: window.location.hash, target, destination: destinationOf(target) };
      initialAnchor.current = entry;
      const cancel = () => { if (initialAnchor.current === entry) initialAnchor.current = null; controller.abort(); };
      for (const event of ['pointerdown', 'keydown', 'touchstart', 'wheel', 'hashchange', 'popstate']) {
        window.addEventListener(event, cancel, { capture: true, passive: true, signal: controller.signal });
      }
      return () => {
        // This cleanup also runs just before the enhanced layout effect, which
        // consumes the snapshot synchronously. Remove the listeners, not the snapshot.
        controller.abort();
      };
    }
    const entry = initialAnchor.current;
    initialAnchor.current = null;
    if (!entry || window.location.hash !== entry.hash) return;
    const destination = destinationOf(entry.target);
    if (shouldRealignReadingAnchor(page.scrollTop, entry.destination, destination)) {
      page.scrollTo({ top: destination, behavior: 'instant' });
    }
  }, [embedded, enhanced]);

  const revealHash = useCallback(() => {
    const project = projectFromHash(window.location.hash, publicProjects);
    if (!project) return;
    // Reset only when the selected category would hide the link's destination.
    setFilter(current => filterForLinkedProject(project, current));
    setReveal({ id: project.id });
  }, []);

  useEffect(() => {
    const page = root.current;
    if (!page) return;
    window.addEventListener('hashchange', revealHash);

    const bridge = mountPortfolioBridge({ page, window });
    return () => {
      window.removeEventListener('hashchange', revealHash);
      bridge.cleanup();
    };
  }, [revealHash]);

  useEffect(() => {
    if (!revealTarget) return;
    // Wait until React has made the linked article visible before focusing it.
    const article = root.current?.querySelectorAll<HTMLElement>('article[data-project-group]');
    const card = Array.from(article || []).find(item => item.id === revealTarget.id);
    if (!card) return;
    const details = card.querySelector('details');
    if (details) details.open = true;
    details?.querySelector('summary')?.focus({ preventScroll: true });
    card.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  }, [revealTarget]);

  function reopenCurrentHash(event: MouseEvent<HTMLAnchorElement>) {
    if (event.defaultPrevented || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (window.location.hash !== event.currentTarget.getAttribute('href')) return;
    event.preventDefault();
    revealHash();
  }

  const visibleCount = publicProjects.filter(project => matchesProjectFilter(project, filter)).length;

  return (
    <div ref={root} className={`${styles.page}${embedded ? ` ${styles.embedded}` : ''}`}>
      <a className={styles.skip} href="#projects">Skip to projects</a>
      <header className={styles.topbar}>
        <p className={styles.printContext}>Development preview · public portfolio content</p>
        <a className={styles.identity} href="#home">AS<span>Abdullah Saleh</span></a>
        <span className={styles.location}>Brooklyn, NY</span>
        {!embedded && <a className={styles.roomLink} href="/studio">Enter the studio</a>}
      </header>
      <main>
        <section id="home" className={styles.intro} aria-labelledby="portfolio-heading">
          <div>
            <p className={styles.eyebrow}>SOFTWARE · COMMUNITY · PRACTICE</p>
            <h1 id="portfolio-heading">People <span>&gt;</span> profit.</h1>
            <p className={styles.lede}>I’m Abdullah, a community organizer, software engineer, and developer advocate based in Brooklyn. I build tools that help people do their work together.</p>
          </div>
          <div className={styles.indexCard}>
            <span className={styles.eyebrow}>ON THIS DESK</span>
            <p>Tools to learn with.<br />Systems to build on.<br />Work that brings people together.</p>
            <a href="#projects">Explore selected work</a>
          </div>
        </section>
        <nav aria-label="Portfolio sections" className={styles.sectionNav}>
          <a href="#projects">01 / Projects</a><a href="#about">02 / About</a><a href="#contact">03 / Contact</a>
        </nav>
        <section id="projects" tabIndex={-1} className={styles.work} aria-labelledby="projects-heading">
          <div className={styles.sectionHeading}>
            <p className={styles.eyebrow}>01 / SELECTED WORK</p>
            <h2 id="projects-heading">From ideas<br /> to practice.</h2>
            <p className={styles.workGuide}>Engineering, advocacy, and community work. Source links are on each card. Open the project notes for scope and contribution.<br /><a href="#extendo-work-sample">See an open-source work sample</a></p>
          </div>
          <div className={styles.projects}>
            <div id="project-filters" className={styles.filters} hidden={!enhanced}>
              <div className={styles.filterButtons} role="group" aria-label="Filter selected work">
                {filters.map(item => <button key={item.value} type="button" onClick={() => setFilter(item.value)} aria-pressed={filter === item.value}>{item.label}</button>)}
              </div>
              <p id="project-count" className={styles.projectCount} role="status" aria-live="polite" aria-atomic="true">{visibleCount} projects</p>
            </div>
            {publicProjects.map((project, index) => (
              <article key={project.id} id={project.id} className={styles.project} data-project-group={project.group} hidden={!matchesProjectFilter(project, filter)} aria-labelledby={`${project.id}-heading`}>
                <div className={styles.projectIdentity}>
                  <div className={styles.projectMeta}><span>{String(index + 1).padStart(2, '0')}</span><span>{project.category}</span></div>
                  <h3 id={`${project.id}-heading`}><a className={styles.projectTitleLink} href={`#${project.id}`} onClick={reopenCurrentHash}>{project.title} <span className={styles.projectLinkMark} aria-hidden="true"><DecorativeArrow down /></span></a></h3>
                  <p className={styles.workType}><span>{project.status}</span><ExternalLink href={project.source} context={project.noteTitle}>{project.sourceLabel || 'Source notes'}</ExternalLink></p>
                </div>
                <div className={styles.projectBody}>
                  <p>{project.summary}</p>
                  <p className={styles.tags}>{project.tags}</p>
                  <details className={styles.projectNotes}>
                    <summary>Read project notes<span className={styles.srOnly}>: {project.noteTitle}</span></summary>
                    <div className={styles.projectNoteContent}>
                      <p className={styles.noteRole}>{project.role}</p>
                      {project.notes.map(note => <p key={note}>{note}</p>)}
                      {project.extraSource && <p><ExternalLink href={project.extraSource.href} context={project.noteTitle}>{project.extraSource.label}</ExternalLink></p>}
                    </div>
                  </details>
                </div>
              </article>
            ))}
          </div>
        </section>
        <section id="about" className={styles.about} aria-labelledby="about-heading">
          <p className={styles.eyebrow}>02 / ABOUT</p>
          <h2 id="about-heading">Build useful things.<br />Share what you learn.</h2>
          <div className={styles.aboutCopy}>
            <p>Community organizing is central to my work. It shapes what I build and what I ask of technology: can people understand it, shape it together, and put it to use on their own terms?</p>
            <p>I organize with Palaver Collective, including through <ExternalLink href="https://www.rhizomedc.org/new-events/2026/11/13/farmers-supporting-farmers-market">Seeds of Solidarity</ExternalLink>, a coalition effort supporting farm workers and food sovereignty.</p>
            <p>I’ve organized with We Are STEM and <a href="#for-our-liberation" onClick={reopenCurrentHash}>For Our Liberation</a>, and contributed to community-led initiatives including the <a href="#sudanese-resistance-front" onClick={reopenCurrentHash}>Sudanese Resistance Front</a>, Awlad Al Neel, and People &gt; Profit.</p>
            <p>I studied computer science at Brooklyn College, CUNY, graduating in 2023. My experience includes data science at IBM, software engineering at CVS Health, and developer advocacy at Habibi Tech.</p>
            <section id="extendo-work-sample" tabIndex={-1} className={styles.workSample} aria-labelledby="extendo-work-sample-heading">
              <p className={styles.eyebrow}>OPEN-SOURCE WORK SAMPLE</p>
              <h3 id="extendo-work-sample-heading">Extendo: reviewing changes after a merge</h3>
              <div className={styles.sampleLinks}>
                <ExternalLink href="https://github.com/noobianlabs/extendo/pull/7">Read the Extendo pull request and demo notes</ExternalLink>
                <ExternalLink href="https://github.com/noobianlabs/extendo/blob/c7ba066d585afe3c0530f69517beca6baaa69cba/packages/git/src/index.test.ts#L567-L587">Read the before-and-after test</ExternalLink>
                <ExternalLink href="https://github.com/noobianlabs/extendo/blob/c7ba066d585afe3c0530f69517beca6baaa69cba/packages/git/src/index.test.ts#L458-L476">Read the conflicting-merge test</ExternalLink>
              </div>
              <dl>
                <dt>Problem</dt>
                <dd>After an AI worker’s branch merged, the usual Git comparison could show a blank review. The code was still there, but the original difference no longer showed up.</dd>
                <dt>Design choice</dt>
                <dd>Extendo compares against the commit where the worker started. That keeps the review available after the merge. A conflicting merge is refused without moving the target branch.</dd>
                <dt>Verification</dt>
                <dd>A test uses a real Git repository and asserts the same review before and after merging. It also checks that Git’s usual comparison shows nothing after the merge.</dd>
              </dl>
            </section>
          </div>
        </section>
        <section id="contact" className={styles.contact} aria-labelledby="contact-heading">
          <p className={styles.eyebrow}>03 / GET IN TOUCH</p>
          <h2 id="contact-heading">Let’s make<br />something useful.</h2>
          <a className={styles.email} href="mailto:noobianlabs@gmail.com">noobianlabs@gmail.com</a>
          <div className={styles.contactLinks}>
            <ExternalLink href="https://github.com/noobianlabs">GitHub</ExternalLink>
            <a href="/" target={embedded ? '_top' : undefined}>Original portfolio</a>
            <ExternalLink href="https://desktop-production-33b7.up.railway.app/">Original desktop</ExternalLink>
          </div>
        </section>
      </main>
      <footer className={styles.footer}>
        <span>Abdullah Saleh · People &gt; Profit</span>
        <a href="#home">Back to top <span aria-hidden="true">↑</span></a>
        <ExternalLink href="https://github.com/noobianlabs/Portfolio-next">Portfolio source &amp; credits</ExternalLink>
      </footer>
    </div>
  );
}
