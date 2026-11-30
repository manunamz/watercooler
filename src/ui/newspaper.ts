// The paper on top of the cooler, opened up: a front page and section pages
// you can flip through; every story opens the original in a new tab.

import { editionMarkdown, downloadText } from '../news/markdown.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function ago(ms) {
  if (!ms) return '';
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h}h ago` : `${Math.round(h / 24)}d ago`;
}

function safeUrl(u) { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : '#'; } catch { return '#'; } }

export class Newspaper {
  declare audio: any;
  declare edition: any;
  declare flipping: any;
  declare onBringUp: any;
  declare onClose: any;
  declare onRefresh: any;
  declare page: any;
  declare pages: any;
  declare root: any;
  declare sheet: any;
  declare skin: any;
  declare stage: any;

  constructor({ root, audio, onBringUp, onClose, onRefresh, skin }) {
    this.root = root; this.audio = audio; this.onBringUp = onBringUp; this.onClose = onClose; this.onRefresh = onRefresh;
    this.skin = skin;
    this.page = 0; this.pages = [];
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
        <div class="paper-hint">← → to turn pages · click a headline to read it · 💬 to bring it up at the cooler</div>
      </div>`;
    this.sheet = root.querySelector('.sheet');
    this.stage = root.querySelector('.paper-stage');
    root.addEventListener('click', (e) => {
      const t = e.target.closest('[data-close],[data-prev],[data-next],[data-md],[data-refresh],[data-bring],[data-goto]');
      if (!t) return;
      if (t.hasAttribute('data-close')) this.close();
      else if (t.hasAttribute('data-prev')) this.flip(-1);
      else if (t.hasAttribute('data-next')) this.flip(1);
      else if (t.hasAttribute('data-md')) this.download();
      else if (t.hasAttribute('data-refresh')) this.onRefresh?.();
      else if (t.hasAttribute('data-goto')) this.go(+t.dataset.goto);
      else if (t.hasAttribute('data-bring')) {
        const a = this.edition.articles.find((x) => x.id === t.dataset.bring);
        if (a) { this.close(); this.onBringUp?.(a); }
      }
    });
    this.sheet.addEventListener('click', (e) => {
      // turn pages by clicking the outer margins
      if (e.target.closest('a,button')) return;
      const r = this.sheet.getBoundingClientRect();
      if (e.clientX > r.right - 50) this.flip(1); else if (e.clientX < r.left + 50) this.flip(-1);
    });
    window.addEventListener('keydown', (e) => {
      if (!this.isOpen) return;
      if (e.key === 'Escape') this.close();
      if (e.key === 'ArrowRight') this.flip(1);
      if (e.key === 'ArrowLeft') this.flip(-1);
    });
    let sx = null;
    this.stage.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; }, { passive: true });
    this.stage.addEventListener('touchend', (e) => { if (sx === null) return; const dx = e.changedTouches[0].clientX - sx; if (Math.abs(dx) > 60) this.flip(dx < 0 ? 1 : -1); sx = null; });
  }

  get isOpen() { return this.root.classList.contains('open'); }

  setSkin(s) { this.skin = s; this.root.dataset.skin = s; }

  setEdition(edition) {
    this.edition = edition;
    this.pages = this.layout(edition);
    this.page = Math.min(this.page, this.pages.length - 1);
    if (this.isOpen) this.render();
  }

  open() {
    if (!this.edition) return;
    this.root.classList.add('open');
    this.audio.paper();
    this.render();
    this.root.querySelector('[data-next]').focus({ preventScroll: true });
  }

  /** Opens the paper at a story: its own page (a section page over the front's briefs), scrolled to and lit up. */
  openStory(id) {
    if (!this.edition) return false;
    const has = (p, full) => (full ? [p.lead, ...(p.seconds || []), ...(p.stories || [])] : p.briefs || []).some((a) => a?.id === id);
    let n = this.pages.findIndex((p) => has(p, true));
    if (n < 0) n = this.pages.findIndex((p) => has(p, false));
    if (n < 0) return false;
    this.page = n;
    if (!this.isOpen) this.open(); else this.render();
    const el = this.sheet.querySelector(`[data-story="${CSS.escape(id)}"]`) || [...this.sheet.querySelectorAll('.briefs a')].find((a) => a.closest('li') && this.pages[n].briefs?.some((b) => b.id === id && a.textContent === b.title));
    if (el) {
      el.scrollIntoView({ block: 'center' });
      el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
    }
    return true;
  }

  close() {
    if (!this.isOpen) return;
    this.root.classList.remove('open');
    this.audio.paper();
    this.onClose?.();
  }

  download() {
    const md = editionMarkdown(this.edition);
    downloadText(`watercooler-gazette-${new Date(this.edition.fetchedAt).toISOString().slice(0, 10)}.md`, md);
  }

  layout(ed) {
    const arts = ed.articles;
    const pages: any[] = [{ kind: 'front', lead: arts[0], seconds: arts.slice(1, 5), briefs: arts.slice(5, 9) }];
    const rest = arts.slice(5);
    const bySec = new Map();
    for (const a of rest) { if (!bySec.has(a.section)) bySec.set(a.section, []); bySec.get(a.section).push(a); }
    for (const [sec, list] of bySec) for (let i = 0; i < list.length; i += 5) pages.push({ kind: 'section', section: sec, stories: list.slice(i, i + 5), cont: i > 0 });
    // index on the front
    pages[0].index = pages.slice(1).map((p, i) => (p.cont ? null : { section: p.section, page: i + 1 })).filter(Boolean);
    return pages;
  }

  img(a, cls = '') {
    if (!a.image) return '';
    const direct = safeUrl(a.image);
    return `<a class="img ${cls}" href="${esc(safeUrl(a.url))}" target="_blank" rel="noopener noreferrer"><img loading="lazy" referrerpolicy="no-referrer" alt="" src="${esc(a.imageProxy || direct)}" onerror="if(this.dataset.f){this.closest('.img').remove()}else{this.dataset.f=1;this.src='${esc(direct)}'}"></a>`;
  }

  story(a, size = 'm') {
    const url = esc(safeUrl(a.url));
    const cov = a.coverage?.length > 1 ? ` · ${a.coverage.length} outlets` : '';
    const hn = a.points ? ` · ▲${a.points}${a.comments ? ` · <a href="${esc(safeUrl(a.comments))}" target="_blank" rel="noopener noreferrer">${a.commentCount || 0} comments</a>` : ''}` : '';
    return `<article class="story s-${size}" data-story="${esc(a.id)}">
      ${this.img(a, size === 'l' ? 'big' : '')}
      <h3><a href="${url}" target="_blank" rel="noopener noreferrer">${esc(a.title)}</a></h3>
      <div class="meta">${esc(a.source)}${a.published ? ` · ${ago(a.published)}` : ''}${cov}${hn}</div>
      ${a.summary ? `<p>${esc(a.summary)}</p>` : ''}
      <div class="acts"><a href="${url}" target="_blank" rel="noopener noreferrer">Read at ${esc(a.source)} ↗</a><button data-bring="${esc(a.id)}" title="Bring it up at the cooler">💬 Bring it up</button></div>
    </article>`;
  }

  pageHtml(p, n) {
    const d = new Date(this.edition.fetchedAt || Date.now());
    const date = d.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
    const name = this.skin === 'fine' ? 'The Watercooler Gazette' : 'The Watercooler Gazette';
    const motto = this.skin === 'fine' ? '“Everything is fine.” — est. this morning' : this.skin === 'sf' ? 'All the news that’s fit to discuss over cucumber water' : 'All the news that’s fit to discuss by the water cooler';
    if (p.kind === 'front') {
      return `
        <header class="mast">
          <div class="ear l">${esc(this.edition.sources.slice(0, 4).join(' · '))}</div>
          <h1>${name}</h1>
          <div class="ear r">Free · refills too</div>
          <div class="dateline"><span>${esc(date)}</span><span>${esc(motto)}</span><span>${this.edition.articles.length} stories</span></div>
        </header>
        <div class="front">
          <div class="lead">${this.story(p.lead, 'l')}</div>
          <div class="cols">${p.seconds.map((a) => this.story(a, 'm')).join('')}</div>
          <aside class="index">
            <h4>Inside</h4>
            <ul>${p.index.map((x) => `<li><button data-goto="${x.page}">${esc(x.section)} <span>p.${x.page + 1}</span></button></li>`).join('')}</ul>
            <h4>Briefly</h4>
            <ul class="briefs">${p.briefs.map((a) => `<li><a href="${esc(safeUrl(a.url))}" target="_blank" rel="noopener noreferrer">${esc(a.title)}</a></li>`).join('')}</ul>
          </aside>
        </div>
        <footer class="folio">Page 1</footer>`;
    }
    const [first, ...others] = p.stories;
    return `
      <header class="runhead"><span>${name}</span><span>${esc(date)}</span></header>
      <h2 class="section">${esc(p.section)}${p.cont ? ' <em>(continued)</em>' : ''}</h2>
      <div class="secpage">
        <div class="lead">${this.story(first, 'l')}</div>
        <div class="cols">${others.map((a) => this.story(a, 'm')).join('')}</div>
      </div>
      <footer class="folio">Page ${n + 1}</footer>`;
  }

  render() {
    this.sheet.innerHTML = this.pageHtml(this.pages[this.page], this.page);
    this.root.querySelector('.pnum').textContent = `Page ${this.page + 1} of ${this.pages.length}`;
    this.root.querySelector('[data-prev]').disabled = this.page === 0;
    this.root.querySelector('[data-next]').disabled = this.page >= this.pages.length - 1;
    this.sheet.scrollTop = 0;
  }

  go(n) { if (n === this.page || n < 0 || n >= this.pages.length) return; this.flip(n > this.page ? 1 : -1, n); }

  flip(dir, to = this.page + dir) {
    if (to < 0 || to >= this.pages.length || this.flipping) return;
    this.flipping = true;
    this.audio.paper();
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
    leaf.querySelector('.face').scrollTop = 0;
    this.stage.appendChild(leaf);
    const done = () => { leaf.remove(); if (dir < 0) this.render(); this.flipping = false; };
    if (reduce) { done(); return; }
    leaf.addEventListener('animationend', done, { once: true });
    setTimeout(() => { if (leaf.isConnected) done(); }, 1200);
  }
}
