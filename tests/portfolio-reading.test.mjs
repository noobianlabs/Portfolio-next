import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const behaviorURL = new URL('../apps/web/components/portfolio/discovery.mjs', import.meta.url);
const behavior = existsSync(behaviorURL) ? await import(behaviorURL) : {};
const projects = [
  { id: 'habibi-tech', group: 'community' },
  { id: 'cvs-health', group: 'engineering' },
];

// Removing URI decoding or interpolating selectors would break these assertions.
test('project fragments resolve exact known ids and safely ignore malformed or unknown values', () => {
  assert.equal(typeof behavior.projectFromHash, 'function', 'the reading-page fragment resolver is implemented');
  assert.equal(behavior.projectFromHash('#cvs-health', projects), projects[1]);
  assert.equal(behavior.projectFromHash('#habibi%2Dtech', projects), projects[0]);
  for (const hash of ['', '#', '#unknown', '#%E0%A4%A', '#[id="cvs-health"]']) {
    assert.equal(behavior.projectFromHash(hash, projects), null);
  }
});

test('filters retain every project by default and select only the requested public category', () => {
  assert.equal(typeof behavior.matchesProjectFilter, 'function', 'the reading-page filter is implemented');
  assert.deepEqual(projects.filter(project => behavior.matchesProjectFilter(project, 'all')), projects);
  assert.deepEqual(projects.filter(project => behavior.matchesProjectFilter(project, 'engineering')), [projects[1]]);
  assert.deepEqual(projects.filter(project => behavior.matchesProjectFilter(project, 'community')), [projects[0]]);
});

test('opening project notes preserves a compatible filter and resets one that hides the linked project', () => {
  const { filterForLinkedProject } = behavior;
  assert.equal(filterForLinkedProject(projects[0], 'community'), 'community');
  assert.equal(filterForLinkedProject(projects[1], 'engineering'), 'engineering');
  assert.equal(filterForLinkedProject(projects[0], 'engineering'), 'all');
  assert.equal(filterForLinkedProject(projects[1], 'community'), 'all');
  assert.equal(filterForLinkedProject(projects[0], 'all'), 'all');
  const ui = readFileSync(new URL('../apps/web/components/portfolio/PortfolioReading.tsx', import.meta.url), 'utf8');
  assert.match(ui, /setFilter\(current => filterForLinkedProject\(project, current\)\)/);
});

test('embedded context requires the expected same-origin host and unique nonempty attempt token', () => {
  assert.equal(typeof behavior.embeddedContext, 'function', 'the embedded context verifier is implemented');
  const valid = {
    href: 'https://portfolio.example/portfolio?embedded=1&_studioAttempt=7',
    parentHref: 'https://portfolio.example/studio-runtime/index.html',
    isFramed: true,
  };
  assert.deepEqual(behavior.embeddedContext(valid), { origin: 'https://portfolio.example', attempt: '7' });
  for (const override of [
    { isFramed: false },
    { parentHref: 'https://untrusted.example/studio-runtime/index.html' },
    { parentHref: 'https://portfolio.example/unrelated' },
    { parentHref: null },
    { href: 'https://portfolio.example/portfolio?embedded=1' },
    { href: 'https://portfolio.example/portfolio?embedded=1&_studioAttempt=' },
    { href: 'https://portfolio.example/portfolio?embedded=1&embedded=1&_studioAttempt=7' },
    { href: 'https://portfolio.example/portfolio?embedded=1&_studioAttempt=7&_studioAttempt=8' },
    { href: 'https://portfolio.example/portfolio?embedded=0&_studioAttempt=7' },
  ]) assert.equal(behavior.embeddedContext({ ...valid, ...override }), null);
});

test('reading route exists with server-rendered content and scoped styles', () => {
  const route = new URL('../apps/web/pages/portfolio.tsx', import.meta.url);
  assert.ok(existsSync(route), 'the native Next reading route exists');
  const source = readFileSync(route, 'utf8');
  assert.match(source, /PortfolioReading/);
  assert.doesNotMatch(source, /ssr:\s*false|dangerouslySetInnerHTML/);
  assert.ok(existsSync(new URL('../apps/web/styles/Portfolio.module.css', import.meta.url)));
});

// Only styles and TS loading are adapted; the page uses real React server rendering.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
require.extensions['.css'] = (module) => {
  module.exports = new Proxy({}, { get: (_, key) => key === '__esModule' ? false : String(key) });
};
for (const extension of ['.ts', '.tsx']) {
  require.extensions[extension] = (module, filename) => {
    const result = ts.transpileModule(readFileSync(filename, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
      fileName: filename,
    });
    module._compile(result.outputText, filename);
  };
}

const componentPath = fileURLToPath(new URL('../apps/web/components/portfolio/PortfolioReading.tsx', import.meta.url));
const Component = existsSync(componentPath) ? require(componentPath).default : null;
function renderReadingPage() {
  assert.equal(typeof Component, 'function', 'a native server-rendered reading component is implemented');
  return renderToStaticMarkup(React.createElement(Component));
}

test('SSR exposes exactly the six public projects, native disclosure notes, and source caveats without JavaScript', () => {
  const html = renderReadingPage();
  assert.equal((html.match(/<article\b/g) || []).length, 6);
  const allowedIds = ['habibi-tech', 'cvs-health', 'for-our-liberation', 'ibm-maximo', 'sudanese-resistance-front', 'interactive-portfolio'];
  assert.deepEqual(Array.from(html.matchAll(/<article[^>]*id="([^"]+)"/g), match => match[1]), allowedIds);
  assert.equal((html.match(/<details\b/g) || []).length, 6);
  assert.equal((html.match(/<summary\b/g) || []).length, 6);
  assert.doesNotMatch(html, /<article[^>]*hidden/);
  assert.match(html, /id="project-filters"[^>]*hidden=""/);
  assert.match(html, /Proof of concept/);
  assert.match(html, /Prototype contributions/);
  assert.match(html, /Source links are on each card/);
  const allowedExternalSources = new Set([
    'https://github.com/noobianlabs/Portfolio-next/blob/main/apps/desktop/content/experience/habibi-tech.md',
    'https://github.com/noobianlabs/Portfolio-next/blob/main/apps/desktop/content/experience/cvs-health.md',
    'https://github.com/noobianlabs/Portfolio-next/blob/main/apps/desktop/content/experience/for-our-liberation.md',
    'https://www.thewordischange.com/events/black-august-community-town-hall-with-for-our-liberation',
    'https://github.com/noobianlabs/Portfolio-next/blob/main/apps/desktop/content/experience/ibm-intern.md',
    'https://github.com/noobianlabs/Portfolio-next/blob/main/apps/desktop/applications/About/Projects.tsx#L284-L309',
    'https://github.com/noobianlabs/Portfolio-next/blob/main/README.md',
    'https://github.com/noobianlabs/Portfolio-next',
    'https://github.com/noobianlabs',
    'https://github.com/noobianlabs/extendo/pull/7',
    'https://github.com/noobianlabs/extendo/blob/c7ba066d585afe3c0530f69517beca6baaa69cba/packages/git/src/index.test.ts#L567-L587',
    'https://github.com/noobianlabs/extendo/blob/c7ba066d585afe3c0530f69517beca6baaa69cba/packages/git/src/index.test.ts#L458-L476',
    'https://chuffed.org/fundraiser/sudaneseresistancefront',
    'https://www.rhizomedc.org/new-events/2026/11/13/farmers-supporting-farmers-market',
    'https://desktop-production-33b7.up.railway.app/',
  ]);
  const externalLinks = Array.from(html.matchAll(/href="(https?:[^"]+)"/g), match => match[1]);
  assert.deepEqual(new Set(externalLinks), allowedExternalSources);
  assert.equal((html.match(/<(?:img|iframe|video|audio)\b/g) || []).length, 0);
  assert.doesNotMatch(html, /private preview|private studio|owner.only/i);
});

test('SSR links to isolated studio and original homepage, retains public contact and framework credits', () => {
  const html = renderReadingPage();
  assert.match(html, /href="\/studio"/);
  assert.match(html, /href="\/"/);
  assert.match(html, /mailto:noobianlabs@gmail\.com/);
  assert.match(html, /Joey de Ruiter/);
  assert.match(html, /Henry Heffernan/);
  assert.doesNotMatch(html, /data-portfolio-ready="1"/);
  assert.match(html, /href="#projects"/);
});

test('native Next head deduplicates the legacy viewport without disabling zoom, and labels preview metadata honestly', () => {
  const pagePath = fileURLToPath(new URL('../apps/web/pages/portfolio.tsx', import.meta.url));
  assert.ok(existsSync(pagePath));
  const Page = require(pagePath).default;
  const Head = require('next/head').default;
  const { HeadManagerContext } = require('next/dist/shared/lib/head-manager-context.shared-runtime');
  let head = [];
  const manager = { mountedInstances: new Set(), updateHead(value) { head = value; } };
  renderToStaticMarkup(React.createElement(HeadManagerContext.Provider, { value: manager },
    React.createElement(Head, null, React.createElement('meta', { name: 'viewport', content: 'width=device-width, initial-scale=1, maximum-scale=1' })),
    React.createElement(Page),
  ));
  const viewports = head.filter(item => item.type === 'meta' && item.props.name === 'viewport');
  assert.equal(viewports.length, 1);
  assert.equal(viewports[0].props.content, 'width=device-width, initial-scale=1');
  const robots = head.find(item => item.type === 'meta' && item.props.name === 'robots');
  assert.equal(robots.props.content, 'noindex, nofollow');
  const description = head.find(item => item.type === 'meta' && item.props.name === 'description').props.content;
  assert.match(description, /development preview.*public portfolio content/i);
  assert.doesNotMatch(description, /private|owner.only/i);
});

function frameFixture({ framed = true, parentHref = 'https://portfolio.example/studio-runtime/index.html' } = {}) {
  const events = new EventTarget();
  const attributes = new Map();
  const sent = [];
  const page = {
    setAttribute(name, value) { attributes.set(name, value); },
    removeAttribute(name) { attributes.delete(name); },
  };
  const window = {
    location: { href: 'https://portfolio.example/portfolio?embedded=1&_studioAttempt=7' },
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
  };
  window.parent = framed ? {
    location: { href: parentHref },
    postMessage(data, origin) { sent.push({ data, origin, marker: attributes.get('data-portfolio-ready') }); },
  } : window;
  function key(key, prevented = false) {
    const event = new Event('keydown', { cancelable: true });
    Object.defineProperty(event, 'key', { value: key });
    if (prevented) event.preventDefault();
    events.dispatchEvent(event);
  }
  return { page, window, attributes, sent, key };
}

test('mount readiness is marked before messaging, and Escape reaches only the expected room origin', () => {
  assert.equal(typeof behavior.mountPortfolioBridge, 'function', 'the lifecycle-safe frame bridge is implemented');
  const fixture = frameFixture();
  const bridge = behavior.mountPortfolioBridge(fixture);
  assert.equal(bridge.embedded, true);
  assert.deepEqual(fixture.sent, [{ data: { type: 'studio:portfolio-ready', attempt: '7' }, origin: 'https://portfolio.example', marker: '1' }]);
  fixture.key('Enter');
  fixture.key('Escape', true);
  assert.equal(fixture.sent.length, 1);
  fixture.key('Escape');
  assert.deepEqual(fixture.sent[1], { data: { type: 'studio:close-computer', attempt: '7' }, origin: 'https://portfolio.example', marker: '1' });
  bridge.cleanup();
});

test('cleanup removes the live marker and Escape listener, including a Strict Mode remount', () => {
  assert.equal(typeof behavior.mountPortfolioBridge, 'function', 'the lifecycle-safe frame bridge is implemented');
  const fixture = frameFixture();
  const first = behavior.mountPortfolioBridge(fixture);
  first.cleanup();
  assert.equal(fixture.attributes.has('data-portfolio-ready'), false);
  fixture.key('Escape');
  assert.equal(fixture.sent.length, 1);
  const second = behavior.mountPortfolioBridge(fixture);
  fixture.key('Escape');
  assert.equal(fixture.sent.filter(message => message.data.type === 'studio:close-computer').length, 1);
  second.cleanup();
  assert.equal(fixture.attributes.has('data-portfolio-ready'), false);
});

test('standalone and untrusted embedding are readable but never send frame commands', () => {
  assert.equal(typeof behavior.mountPortfolioBridge, 'function', 'the lifecycle-safe frame bridge is implemented');
  for (const options of [{ framed: false }, { parentHref: 'https://untrusted.example/studio-runtime/index.html' }, { parentHref: 'https://portfolio.example/unrelated' }]) {
    const fixture = frameFixture(options);
    const bridge = behavior.mountPortfolioBridge(fixture);
    assert.equal(bridge.embedded, false);
    assert.equal(fixture.attributes.get('data-portfolio-ready'), '1');
    fixture.key('Escape');
    assert.deepEqual(fixture.sent, []);
    bridge.cleanup();
  }
});

function assertDecorativeVector(anchor) {
  const marks = [...anchor.matchAll(/<svg\b([^>]*)>([\s\S]*?)<\/svg>/g)];
  assert.equal(marks.length, 1, 'the decorative direction mark renders without a font glyph');
  const [, attributes, drawing] = marks[0];
  assert.match(attributes, /aria-hidden="true"/, 'decoration must not change the accessible link name');
  assert.match(attributes, /focusable="false"/, 'decoration must not add a keyboard stop');
  assert.doesNotMatch(attributes, /tabindex=/i);
  assert.match(attributes, /viewBox="[^"]+"/);
  assert.match(attributes + drawing, /stroke="currentColor"/);
  assert.match(drawing, /<path\b[^>]*\bd="[^"]*\d[^"]*"/, 'the direction mark has nonempty path geometry');
  assert.doesNotMatch(drawing, /<(?:text|image|use)\b/, 'the mark is self-contained vector geometry');
  assert.doesNotMatch(anchor, /[↗↘]/);
}

test('external links retain labels and destinations with font-independent decorative arrows', () => {
  const html = renderReadingPage();
  const links = [...html.matchAll(/<a\b[^>]*target="_blank"[^>]*>[\s\S]*?<\/a>/g)].map(match => match[0]);
  assert.equal(links.length, 16);
  for (const link of links) {
    assert.match(link, /href="https:\/\/[^"]+"/);
    assert.match(link, /rel="noopener noreferrer"/);
    assert.match(link, /\(opens in a new tab\)/);
    assertDecorativeVector(link);
  }
});

test('project links keep exact fragments and visible titles without font-dependent direction marks', () => {
  const html = renderReadingPage();
  const links = [...html.matchAll(/<article\b[^>]*data-project-group[^>]*>[\s\S]*?<h3\b[^>]*>([\s\S]*?)<\/h3>[\s\S]*?<\/article>/g)].map(match => match[1]);
  const ids = ['habibi-tech', 'cvs-health', 'for-our-liberation', 'ibm-maximo', 'sudanese-resistance-front', 'interactive-portfolio'];
  const titles = ['Habibi Tech demos', 'CVS AI/ML prototypes', 'For Our Liberation', 'IBM Maximo', 'Sudanese Resistance Front', 'A portfolio you can inhabit'];
  assert.equal(links.length, ids.length);
  links.forEach((link, index) => {
    assert.ok(link.includes('href="#' + ids[index] + '"'));
    assert.equal(link.replace(/<[^>]+>/g, '').trim(), titles[index], 'the exact project title remains visible text');
    assertDecorativeVector(link);
  });
});

test('each distinct source has one keyboard stop per project and names its project', () => {
  const html = renderReadingPage();
  const titles = ['Habibi Tech', 'CVS Health', 'For Our Liberation', 'IBM Maximo', 'Sudanese Resistance Front', 'Interactive portfolio'];
  const expectedCounts = [1, 1, 2, 1, 2, 2];
  const articles = [...html.matchAll(/<article\b[^>]*>([\s\S]*?)<\/article>/g)];
  assert.equal(articles.length, titles.length);
  articles.forEach(([, article], i) => {
    const links = [...article.matchAll(/<a\b[^>]*href="(https:\/\/[^"]+)"[^>]*target="_blank"[^>]*>[\s\S]*?<\/a>/g)];
    assert.equal(links.length, expectedCounts[i]);
    assert.equal(new Set(links.map(link => link[1])).size, links.length, 'source destinations must not repeat inside a card');
    for (const [link] of links) {
      assert.ok(link.includes(' for ' + titles[i] + ' (opens in a new tab)'), 'the screen-reader text identifies ' + titles[i]);
    }
  });
});

test('Skip to projects has a named, natively focusable fragment target outside the regular tab order', () => {
  const html = renderReadingPage();
  assert.match(html, /<a [^>]*href="#projects"[^>]*>Skip to projects<\/a>/);
  const section = html.match(/<section\b[^>]*\bid="projects"[^>]*>/)?.[0] || '';
  assert.match(section, /\btabindex="-1"/);
  assert.match(section, /\baria-labelledby="projects-heading"/);
});

test('Selected Work links directly to the keyboard-focusable open-source sample', () => {
  const html = renderReadingPage();
  const selected = /<section\b[^>]*id="projects"[^>]*>([\s\S]*?)<\/section>/.exec(html)?.[1] ?? '';
  assert.match(selected, /<a\b[^>]*href="#extendo-work-sample"[^>]*>See an open-source work sample<\/a>/);
  const sample = /<section\b[^>]*id="extendo-work-sample"[^>]*>/.exec(html)?.[0] ?? '';
  assert.match(sample, /tabindex="-1"/);
  assert.match(sample, /aria-labelledby="extendo-work-sample-heading"/);
});

test('the reader links to the public Extendo review sample without embedding media', () => {
  const html = renderReadingPage();
  const sample = /<section\b[^>]*id="extendo-work-sample"[^>]*>([\s\S]*?)<\/section>/.exec(html)?.[1];
  assert.ok(sample, 'the work sample needs a stable shareable anchor');
  assert.match(sample, /Extendo/);
  assert.match(sample, /https:\/\/github\.com\/noobianlabs\/extendo\/pull\/7/);
  assert.match(sample, /Read the Extendo pull request and demo notes/);
  assert.ok(sample.indexOf("Read the Extendo pull request and demo notes") < sample.indexOf("<dt>Problem</dt>"), "work sample sources come before the prose");
  assert.match(sample, /<h3[^>]*id="extendo-work-sample-heading"[^>]*>Extendo: reviewing changes after a merge<\/h3>/);
  assert.match(sample, /<dt>Problem<\/dt>[\s\S]*?<dt>Design choice<\/dt>[\s\S]*?<dt>Verification<\/dt>/);
  assert.match(sample, /compares against the commit where the worker started/);
  assert.match(sample, /asserts the same review before and after merging/);
  assert.match(sample, /href="https:\/\/github\.com\/noobianlabs\/extendo\/blob\/c7ba066d585afe3c0530f69517beca6baaa69cba\/packages\/git\/src\/index\.test\.ts#L567-L587"/);
  assert.doesNotMatch(sample, /<(?:iframe|video)|akhbot|chatgpt\.site/i);
});

test('the print stylesheet spells out the Extendo work sample URL', () => {
  const css = readFileSync(new URL('../apps/web/styles/Portfolio.module.css', import.meta.url), 'utf8');
  const print = css.split('@media print {')[1] ?? '';
  assert.match(print, /:global\(#extendo-work-sample\)\s+a\[href\^="https:\/\/"\]::after[^{}]*\{[^{}]*content:[^;]*attr\(href\)/,
    'the paper reader must provide the public PR URL, not only its link label');
});

test('the Sudanese Resistance Front project links to the farmer-led We Must Plant campaign', () => {
  const html = renderReadingPage();
  const project = /<article\b[^>]*id="sudanese-resistance-front"[^>]*>([\s\S]*?)<\/article>/.exec(html)?.[1];
  assert.ok(project, 'the project card remains in the public reading view');
  const visible = project.split('<details')[0];
  assert.match(visible, /Gezira and Managil Farmers Alliance/);
  assert.match(visible, /href="https:\/\/chuffed\.org\/fundraiser\/sudaneseresistancefront"[^>]*>We Must Plant campaign/);
  assert.match(project, /href="https:\/\/chuffed\.org\/fundraiser\/sudaneseresistancefront"[^>]*>We Must Plant campaign/);
});

test('the introduction treats organizing as core work and the About section points to its evidence', () => {
  const html = renderReadingPage();
  assert.match(html, /I’m Abdullah, a community organizer, software engineer, and developer advocate/);
  const about = /<section\b[^>]*\bid="about"[^>]*>([\s\S]*?)<\/section>/.exec(html)?.[1] || '';
  assert.match(about, /Community organizing is central to my work/);
  assert.doesNotMatch(about, /Beyond the code/);
  assert.match(about, /href="#sudanese-resistance-front"[^>]*>Sudanese Resistance Front/);
  assert.match(about, /href="#for-our-liberation"[^>]*>For Our Liberation/);
  assert.ok(about.indexOf('href="#for-our-liberation"') < about.indexOf('I studied computer science'));
});

test('the For Our Liberation card distinguishes my role record from a public listing about the collective', () => {
  const html = renderReadingPage();
  const project = /<article\b[^>]*\bid="for-our-liberation"[^>]*>[\s\S]*?<\/article>/.exec(html)?.[0] || '';
  assert.match(project, /href="https:\/\/github\.com\/noobianlabs\/Portfolio-next\/blob\/main\/apps\/desktop\/content\/experience\/for-our-liberation\.md"/);
  assert.match(project, /The Word Is Change listed a 2024 Brooklyn town hall with the collective/);
  assert.match(project, /href="https:\/\/www\.thewordischange\.com\/events\/black-august-community-town-hall-with-for-our-liberation"[^>]*>Brooklyn town hall listing \(2024\)/);
  assert.doesNotMatch(project, /I (?:led|organized|coordinated|spoke at|attended) the town hall/);
});

test('native section links do not start a smooth scroll toward the pre-hydration position', () => {
  const css = readFileSync(new URL('../apps/web/styles/Portfolio.module.css', import.meta.url), 'utf8');
  const page = /\.page\s*\{([^}]+)\}/.exec(css)?.[1] || '';
  assert.match(page, /(?:^|[;\s])scroll-behavior:\s*auto\s*;/);
  assert.doesNotMatch(page, /(?:^|[;\s])scroll-behavior:\s*smooth\s*;/);
  const ui = readFileSync(new URL('../apps/web/components/portfolio/PortfolioReading.tsx', import.meta.url), 'utf8');
  assert.match(ui, /scrollIntoView\(\{ behavior: window\.matchMedia\('\(prefers-reduced-motion: reduce\)'\)\.matches \? 'auto' : 'smooth'/);
});

test('initial fragment repair applies only to fresh About, work-sample, or Contact links', () => {
  assert.equal(behavior.initialReadingAnchor('#about', 'navigate'), 'about');
  assert.equal(behavior.initialReadingAnchor('#extendo-work-sample', 'navigate'), 'extendo-work-sample');
  assert.equal(behavior.initialReadingAnchor('#contact', 'navigate'), 'contact');
  for (const [hash, mode] of [['#contact', 'back_forward'], ['#contact', 'reload'], ['#about', 'back_forward'], ['#about', 'reload'], ['#about', undefined], ['#projects', 'navigate'], ['#for-our-liberation', 'navigate'], ['', 'navigate']]) {
    assert.equal(behavior.initialReadingAnchor(hash, mode), null);
  }
});

test('initial fragment repair only moves a reader at the old destination or not yet scrolled', () => {
  const can = behavior.shouldRealignReadingAnchor;
  for (const old of [3860, 3860.4, 0]) assert.equal(can(old, 3860, 4009), true);
  for (const old of [3600, 4010, 3900]) assert.equal(can(old, 3860, 4009), false);
  assert.equal(can(3860, 3860, 3860.4), false);
  assert.equal(can(0, NaN, 4009), false);
  const ui = readFileSync(new URL('../apps/web/components/portfolio/PortfolioReading.tsx', import.meta.url), 'utf8');
  assert.match(ui, /initialReadingAnchor\(window\.location\.hash, navigation\?\.type\)/);
  assert.match(ui, /if \(!entry \|\| window\.location\.hash !== entry\.hash\) return/);
  assert.match(ui, /if \(initialAnchor\.current === entry\) initialAnchor\.current = null/);
});

test('the work sample links separately to the conflicting-merge safety test', () => {
  const html = renderReadingPage();
  const sample = /<section\b[^>]*id="extendo-work-sample"[^>]*>([\s\S]*?)<\/section>/.exec(html)?.[1] ?? '';
  assert.match(sample, /href="https:\/\/github\.com\/noobianlabs\/extendo\/blob\/c7ba066d585afe3c0530f69517beca6baaa69cba\/packages\/git\/src\/index\.test\.ts#L458-L476"[^>]*>Read the conflicting-merge test(?:\s*<span\b|<\/a>)/);
});

test('About names Palaver’s food sovereignty work and links a public source', () => {
  const html = renderReadingPage();
  const about = html.slice(html.indexOf('id="about"'), html.indexOf('id="extendo-work-sample"'));
  assert.match(about, /Palaver Collective/);
  assert.match(about, /href="https:\/\/www\.rhizomedc\.org\/new-events\/2026\/11\/13\/farmers-supporting-farmers-market"[^>]*>Seeds of Solidarity/);
  assert.match(about, /supporting farm workers and food sovereignty/);
});

test('paper copies spell out About source URLs without printing internal fragments', () => {
  const css = readFileSync(new URL('../apps/web/styles/Portfolio.module.css', import.meta.url), 'utf8');
  const print = css.slice(css.indexOf('@media print'));
  assert.match(print, /\.aboutCopy\s*>\s*p\s+a\[href\^="https:\/\/"\]::after[^{}]*\{[^{}]*content:[^;]*attr\(href\)/);
  assert.doesNotMatch(print, /\.aboutCopy\s*>\s*p\s+a::after/);
});

test('every internal reader jump has exactly one server-rendered destination', () => {
  const html = renderReadingPage();
  const jumps = new Set(Array.from(html.matchAll(/<a\b[^>]*\shref="#([^"]+)"/g), match => match[1]));
  const ids = Array.from(html.matchAll(/<[^>]+\sid="([^"]+)"/g), match => match[1]);
  assert.ok(jumps.size > 0, 'the reader exposes internal jump links');
  for (const fragment of jumps) {
    assert.equal(ids.filter(id => id === fragment).length, 1, `jump #${fragment} needs exactly one target`);
  }
});
