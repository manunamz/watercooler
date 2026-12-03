// The paper on top of the cooler, opened up: a front page and section pages you can flip through,
// each a lead story across the page over a row of columns; every story opens the original in a new tab.

import { editionMarkdown } from '../../../shared/markdown';
import type { Audio } from '../../sound/audio';
import { rustle } from './sound';
import type { Article, Edition, SkinId } from '../../../shared/types';

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);

function ago(ms: number | undefined) {
  if (!ms) return '';
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h}h ago` : `${Math.round(h / 24)}d ago`;
}

function safeUrl(u: string | undefined) { try { const x = new URL(u!); return /^https?:$/.test(x.protocol) ? x.href : '#'; } catch { return '#'; } }

interface FrontPage {
  kind: 'front';
  lead: Article;
  seconds: Article[];
  briefs: Article[];
  /** Where each section starts. */
  index: { section: string | undefined; page: number }[];
}

interface SectionPage {
  kind: 'section';
  section: string | undefined;
  stories: Article[];
  /** A section's second page or later. */
  cont: boolean;
}

type Page = FrontPage | SectionPage;

export interface NewspaperDeps {
  root: HTMLElement;
  audio: Audio;
  skin: SkinId;
  onBringUp?: (a: Article) => void;
  onClose?: () => void;
  onRefresh?: () => void;
}

/** Saves `text` as a file called `name`. */
function downloadText(name: string, text: string, type = 'text/markdown') {
  const blob = new Blob([text], { type: `${type};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export class Newspaper {
  root: HTMLElement;
  audio: Audio;
  onBringUp?: (a: Article) => void;
  onClose?: () => void;
  onRefresh?: () => void;
  skin: SkinId;
  page: number;
  pages: Page[];
  edition?: Edition;
  sheet: HTMLElement;
  stage: HTMLElement;
  flipping?: boolean;

  constructor({ root, audio, onBringUp, onClose, onRefresh, skin }: NewspaperDeps) {
    this.root = root; this.audio = audio; this.onBringUp = onBringUp; this.onClose = onClose; this.onRefresh = onRefresh;
    this.skin = skin;
    this.page = 0; this.pages = [];
    // a photo that won't load tries the publisher's own copy, then goes (no inline handlers, so no
    // feed-supplied URL ever ends up inside script)
    root.addEventListener('error', (e) => {
      const img = e.target as HTMLImageElement;
      if (img.tagName !== 'IMG') return;
      if (!img.dataset.f && img.dataset.direct && img.src !== img.dataset.direct) { img.dataset.f = '1'; img.src = img.dataset.direct; } else img.closest('.img')?.remove();
    }, true);
    root.innerHTML = `
      <div class="paper-backdrop" data-close></div>
      <div class="paper-wrap" role="dialog" aria-label="Today's newspaper">
        <div class="paper-bar">
          <span class="pnum"></span>
          <span class="spacer"></span>
          <button class="pbtn wide" data-refresh title="Fetch the latest stories">↻ Refresh</button>
          <button class="pbtn wide" data-md title="Download as markdown">⤓ Markdown</button>
          <button class="pbtn" data-close aria-label="Close">✕</button>
        </div>
        <div class="paper-stage"><div class="sheet"></div>
          <button class="turn prev" data-prev aria-label="Previous page"><span><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg></span></button>
          <button class="turn next" data-next aria-label="Next page"><span><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg></span></button>
        </div>
        <div class="paper-hint">← → to turn pages · click a headline to read it · 💬 to bring it up in the chat</div>
      </div>`;
    this.sheet = root.querySelector<HTMLElement>('.sheet')!;
    this.stage = root.querySelector<HTMLElement>('.paper-stage')!;
    root.addEventListener('click', (e) => {
      const t = (e.target as Element).closest<HTMLElement>('[data-close],[data-prev],[data-next],[data-md],[data-refresh],[data-bring],[data-goto]');
      if (!t) return;
      if (t.hasAttribute('data-close')) this.close();
      else if (t.hasAttribute('data-prev')) this.flip(-1);
      else if (t.hasAttribute('data-next')) this.flip(1);
      else if (t.hasAttribute('data-md')) this.download();
      else if (t.hasAttribute('data-refresh')) this.onRefresh?.();
      else if (t.hasAttribute('data-goto')) this.go(+t.dataset.goto!);
      else if (t.hasAttribute('data-bring')) {
        const a = this.edition!.articles.find((x) => x.id === t.dataset.bring);
        if (a) { this.close(); this.onBringUp?.(a); }
      }
    });
    this.sheet.addEventListener('click', (e) => {
      // turn pages by clicking the outer margins
      if ((e.target as Element).closest('a,button')) return;
      const r = this.sheet.getBoundingClientRect();
      if (e.clientX > r.right - 50) this.flip(1); else if (e.clientX < r.left + 50) this.flip(-1);
    });
    let sx: number | null = null;
    this.stage.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; }, { passive: true });
    this.stage.addEventListener('touchend', (e) => { if (sx === null) return; const dx = e.changedTouches[0].clientX - sx; if (Math.abs(dx) > 60) this.flip(dx < 0 ? 1 : -1); sx = null; });
  }

  get isOpen() { return this.root.classList.contains('open'); }

  /** Keys while it's open: Escape closes it, the arrows turn pages. */
  key(e: KeyboardEvent) {
    if (!this.isOpen) return;
    if (e.key === 'Escape') this.close();
    if (e.key === 'ArrowRight') this.flip(1);
    if (e.key === 'ArrowLeft') this.flip(-1);
  }

  setSkin(s: SkinId) { this.skin = s; this.root.dataset.skin = s; }

  setEdition(edition: Edition) {
    this.edition = edition;
    this.pages = this.layout(edition);
    this.page = Math.min(this.page, this.pages.length - 1);
    if (this.isOpen) this.render();
  }

  open() {
    if (!this.edition) return;
    this.root.classList.add('open');
    rustle(this.audio);
    this.render();
    this.root.querySelector<HTMLElement>('[data-next]')!.focus({ preventScroll: true });
  }

  /** Opens the paper at a story: its own page (a section page over the front's briefs), scrolled to and lit up. */
  openStory(id: string) {
    if (!this.edition) return false;
    const has = (p: Page, full: boolean) => (full ? (p.kind === 'front' ? [p.lead, ...p.seconds] : p.stories) : p.kind === 'front' ? p.briefs : []).some((a) => a?.id === id);
    let n = this.pages.findIndex((p) => has(p, true));
    if (n < 0) n = this.pages.findIndex((p) => has(p, false));
    if (n < 0) return false;
    this.page = n;
    if (!this.isOpen) this.open(); else this.render();
    const page = this.pages[n];
    const el = this.sheet.querySelector<HTMLElement>(`[data-story="${CSS.escape(id)}"]`) || [...this.sheet.querySelectorAll<HTMLElement>('.briefs a')].find((a) => a.closest('li') && page.kind === 'front' && page.briefs.some((b) => b.id === id && a.textContent === b.title));
    if (el) {
      el.scrollIntoView({ block: 'center' });
      el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
    }
    return true;
  }

  close() {
    if (!this.isOpen) return;
    this.root.classList.remove('open');
    rustle(this.audio);
    this.onClose?.();
  }

  download() {
    const ed = this.edition!;
    const md = editionMarkdown(ed);
    downloadText(`watercooler-gazette-${new Date(ed.fetchedAt).toISOString().slice(0, 10)}.md`, md);
  }

  layout(ed: Edition): Page[] {
    const arts = ed.articles;
    const front: FrontPage = { kind: 'front', lead: arts[0], seconds: arts.slice(1, 5), briefs: arts.slice(5, 9), index: [] };
    const pages: Page[] = [front];
    const rest = arts.slice(5);
    const bySec = new Map<string | undefined, Article[]>();
    for (const a of rest) { if (!bySec.has(a.section)) bySec.set(a.section, []); bySec.get(a.section)!.push(a); }
    for (const [sec, list] of bySec) for (let i = 0; i < list.length; i += 5) pages.push({ kind: 'section', section: sec, stories: list.slice(i, i + 5), cont: i > 0 });
    // index on the front
    front.index = (pages.slice(1) as SectionPage[]).map((p, i) => (p.cont ? null : { section: p.section, page: i + 1 })).filter((x) => x !== null);
    return pages;
  }

  img(a: Article, cls = '') {
    if (!a.image) return '';
    const direct = safeUrl(a.image);
    return `<a class="img ${cls}" href="${esc(safeUrl(a.url))}" target="_blank" rel="noopener noreferrer"><img loading="lazy" referrerpolicy="no-referrer" alt="" src="${esc(a.imageProxy || direct)}" data-direct="${esc(direct)}"></a>`;
  }

  story(a: Article, size = 'm') {
    const url = esc(safeUrl(a.url));
    // the headline opens the article; "Read at" opens it where it was found (an aggregator's own
    // discussion page, such as Hacker News), when there is one
    const readAt = a.discussion ? esc(safeUrl(a.discussion)) : url;
    const cov = a.coverage?.length > 1 ? ` · ${a.coverage.length} outlets` : '';
    const hn = a.points ? ` · ▲${a.points}${a.comments ? ` · <a href="${esc(safeUrl(a.comments))}" target="_blank" rel="noopener noreferrer">${a.commentCount || 0} comments</a>` : ''}` : '';
    return `<article class="story s-${size}" data-story="${esc(a.id)}">
      ${this.img(a, size === 'l' ? 'big' : '')}
      <div class="text">
        <h3><a href="${url}" target="_blank" rel="noopener noreferrer">${esc(a.title)}</a></h3>
        <div class="meta">${esc(a.source)}${a.published ? ` · ${ago(a.published)}` : ''}${cov}${hn}</div>
        ${a.summary ? `<p>${esc(a.summary)}</p>` : ''}
        <div class="acts"><a href="${readAt}" target="_blank" rel="noopener noreferrer">Read at ${esc(a.source)} ↗</a><button data-bring="${esc(a.id)}" title="Bring it up in the chat box, to add to before you say it">💬 Bring it up</button></div>
      </div>
    </article>`;
  }

  pageHtml(p: Page, n: number) {
    const ed = this.edition!;
    const d = new Date(ed.fetchedAt || Date.now());
    const date = d.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
    const name = this.skin === 'fine' ? 'The Watercooler Gazette' : 'The Watercooler Gazette';
    const motto = this.skin === 'fine' ? '“Everything is fine.” — est. this morning' : this.skin === 'sf' ? 'All the news that’s fit to discuss over cucumber water' : 'All the news that’s fit to discuss by the water cooler';
    if (p.kind === 'front') {
      return `
        <header class="mast">
          <div class="ear l">${esc(ed.sources.slice(0, 4).join(' · '))}</div>
          <h1>${name}</h1>
          <div class="ear r">Free · refills too</div>
          <div class="dateline"><span>${esc(date)}</span><span>${esc(motto)}</span><span>${ed.articles.length} stories</span></div>
        </header>
        ${p.index.length ? `<nav class="inside"><b>Inside</b>${p.index.map((x) => `<button data-goto="${x.page}">${esc(x.section)} <span>p.${x.page + 1}</span></button>`).join('')}</nav>` : ''}
        <div class="spread">
          <div class="lead">${this.story(p.lead, 'l')}</div>
          ${p.seconds.length ? `<div class="cols">${p.seconds.map((a) => this.story(a, 'm')).join('')}</div>` : ''}
          ${p.briefs.length ? `<section class="briefly"><h4>Briefly</h4><ul class="briefs">${p.briefs.map((a) => `<li><a href="${esc(safeUrl(a.url))}" target="_blank" rel="noopener noreferrer">${esc(a.title)}</a></li>`).join('')}</ul></section>` : ''}
        </div>
        <footer class="folio">Page 1</footer>`;
    }
    const [first, ...others] = p.stories;
    return `
      <header class="runhead"><span>${name}</span><span>${esc(date)}</span></header>
      <h2 class="section">${esc(p.section)}${p.cont ? ' <em>(continued)</em>' : ''}</h2>
      <div class="spread">
        <div class="lead">${this.story(first, 'l')}</div>
        ${others.length ? `<div class="cols">${others.map((a) => this.story(a, 'm')).join('')}</div>` : ''}
      </div>
      <footer class="folio">Page ${n + 1}</footer>`;
  }

  render() {
    this.sheet.innerHTML = this.pageHtml(this.pages[this.page], this.page);
    this.root.querySelector('.pnum')!.textContent = `Page ${this.page + 1} of ${this.pages.length}`;
    this.root.querySelector<HTMLButtonElement>('[data-prev]')!.disabled = this.page === 0;
    this.root.querySelector<HTMLButtonElement>('[data-next]')!.disabled = this.page >= this.pages.length - 1;
    this.sheet.scrollTop = 0;
  }

  go(n: number) { if (n === this.page || n < 0 || n >= this.pages.length) return; this.flip(n > this.page ? 1 : -1, n); }

  flip(dir: number, to = this.page + dir) {
    if (to < 0 || to >= this.pages.length || this.flipping) return;
    this.flipping = true;
    rustle(this.audio);
    const leaf = document.createElement('div');
    leaf.className = `leaf ${dir > 0 ? 'fwd' : 'back'}`;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (dir > 0) {
      leaf.innerHTML = `<div class="face">${this.sheet.innerHTML}</div>`;
      this.page = to; this.render();
    } else {
      this.page = to;
      leaf.innerHTML = `<div class="face">${this.pageHtml(this.pages[to], to)}</div>`;
    }
    leaf.querySelector('.face')!.scrollTop = 0;
    this.stage.appendChild(leaf);
    const done = () => { leaf.remove(); if (dir < 0) this.render(); this.flipping = false; };
    if (reduce) { done(); return; }
    leaf.addEventListener('animationend', done, { once: true });
    setTimeout(() => { if (leaf.isConnected) done(); }, 1200);
  }
}
