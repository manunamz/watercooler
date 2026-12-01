// The social feed bar along the bottom: posts from Bluesky, Mastodon and feeds, scrolling
// sideways by themselves like a news ticker (hover to stop them). Each one can be opened, or brought up at the cooler,
// and a post someone is talking about says so.

import { NETWORKS } from '../../../shared/social';
import { proxied } from '../../net';
import type { Post } from '../../../shared/types';

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);
const safeUrl = (u: string) => (/^https?:\/\//i.test(u || '') ? u : '#');

function ago(ms: number) {
  const m = Math.max(0, Math.round((Date.now() - ms) / 60000));
  if (m < 1) return 'now';
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h}h` : `${Math.round(h / 24)}d`;
}
// (a number whatever the server sent, since it goes into the page as is)
const count = (raw: number) => { const n = Number(raw) || 0; return n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : `${n}`; };

export class FeedRail {
  onBringUp: (p: Post) => void;
  onOpen?: () => void;
  onClose?: () => void;
  onCollapse?: (collapsed: boolean) => void;
  posts: Post[];
  /** Post id to who's talking about it. */
  talking: Map<string, string>;
  el: HTMLElement;
  badge: HTMLElement;
  unseen: number;
  list: HTMLElement;
  scroller: HTMLElement;
  statusEl: HTMLElement;
  hold: boolean;
  pauseUntil = 0;
  rendered?: boolean;

  constructor(root: HTMLElement, { onBringUp, onOpen }: { onBringUp: (p: Post) => void; onOpen?: () => void }) {
    this.onBringUp = onBringUp;
    this.onOpen = onOpen;
    this.posts = [];
    this.talking = new Map();
    this.el = document.createElement('aside');
    this.el.className = 'feed-rail';
    this.el.setAttribute('aria-label', 'Social feed');
    this.el.innerHTML = `<header data-feed-fold role="button" tabindex="0" aria-expanded="true" title="Collapse or expand the feed"><span class="title"><span class="fold" aria-hidden="true">▾</span><b>📱 The feed</b></span><span class="badge" hidden></span><span class="status"></span><button data-feed-close aria-label="Hide the feed" title="Hide (F)">✕</button></header><div class="scroller"><div class="posts"></div></div>`;
    this.badge = this.el.querySelector<HTMLElement>('.badge')!;
    this.unseen = 0;
    // images that won't load just go
    this.el.addEventListener('error', (e) => { if ((e.target as Element).tagName === 'IMG') (e.target as Element).remove(); }, true);
    root.appendChild(this.el);
    this.list = this.el.querySelector<HTMLElement>('.posts')!;
    this.scroller = this.el.querySelector<HTMLElement>('.scroller')!;
    this.statusEl = this.el.querySelector<HTMLElement>('.status')!;
    this.el.addEventListener('click', (e) => {
      const target = e.target as Element;
      const b = target.closest<HTMLElement>('[data-bring]');
      if (b) { const p = this.posts.find((x) => x.id === b.dataset.bring); if (p) this.onBringUp(p); return; }
      if (target.closest('[data-feed-close]')) { this.onClose?.(); return; }
      if (target.closest('[data-feed-fold]')) { this.collapse(!this.collapsed); this.onCollapse?.(this.collapsed); return; }
      const a = target.closest('a[href]');
      if (a) this.onOpen?.();
    });
    this.el.querySelector<HTMLElement>('[data-feed-fold]')!.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && (e.target as Element).matches('[data-feed-fold]')) { e.preventDefault(); this.collapse(!this.collapsed); this.onCollapse?.(this.collapsed); }
    });
    // drift along slowly; stop while the pointer or focus is on it
    // (a mouse wheel scrolls it sideways)
    this.scroller.addEventListener('wheel', (e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { this.scroller.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
    this.hold = false;
    this.el.addEventListener('pointerenter', () => { this.hold = true; });
    this.el.addEventListener('pointerleave', () => { this.hold = false; });
    this.el.addEventListener('focusin', () => { this.hold = true; });
    this.el.addEventListener('focusout', () => { this.hold = false; });
    let last = performance.now(), carry = 0;
    const step = (t: number) => {
      const dt = Math.min(0.1, (t - last) / 1000); last = t;
      if (!this.hold && this.shown && !this.collapsed && !document.hidden) {
        carry += dt * 14;
        if (carry >= 1) {
          const px = Math.floor(carry); carry -= px;
          const max = this.scroller.scrollWidth - this.scroller.clientWidth;
          if (this.scroller.scrollLeft >= max - 1) { this.pauseUntil = t + 4000; this.scroller.scrollTo({ left: 0, behavior: 'smooth' }); }
          else if (!(this.pauseUntil > t)) this.scroller.scrollLeft += px;
        }
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  get shown() { return !this.el.hidden; }
  get collapsed() { return this.el.classList.contains('collapsed'); }
  /** Folds the rail down to its header (with a count of posts that came in meanwhile), or opens it. */
  collapse(on: boolean) {
    this.el.classList.toggle('collapsed', on);
    this.el.querySelector('[data-feed-fold]')!.setAttribute('aria-expanded', String(!on));
    if (!on) { this.unseen = 0; this.badge.hidden = true; }
  }
  show(on: boolean) { this.el.hidden = !on; document.body.classList.toggle('feed-open', on); }
  status(text: string) { this.statusEl.textContent = text || ''; }

  setPosts(posts: Post[]) {
    const fresh = new Set(posts.map((p) => p.id).filter((id) => !this.posts.some((p) => p.id === id)));
    if (this.collapsed && this.rendered && fresh.size) {
      this.unseen += fresh.size;
      this.badge.textContent = `${this.unseen} new`;
      this.badge.hidden = false;
    }
    this.posts = posts;
    this.list.innerHTML = posts.length ? posts.map((p) => this.card(p, fresh.has(p.id) && this.rendered)).join('') : '<p class="empty">Nothing in the feed yet. Add a source in Settings → News.</p>';
    this.rendered = true;
  }

  /** Marks the post someone has brought up at the cooler. */
  talkingAbout(id: string, name: string) {
    this.talking.set(id, name);
    const card = this.list.querySelector<HTMLElement>(`[data-post="${CSS.escape(id)}"]`);
    if (!card) return;
    card.classList.add('talked');
    card.querySelector('.talk')!.textContent = `💬 ${name} brought this up`;
    if (!this.hold) card.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }

  card(p: Post, isNew: boolean | undefined) {
    const net = NETWORKS[p.network] || NETWORKS.rss;
    const img = (u: string) => esc(proxied(u) || u);
    const talker = this.talking.get(p.id);
    return `<article class="post${isNew ? ' new' : ''}${talker ? ' talked' : ''}" data-post="${esc(p.id)}" data-net="${p.network}">
      <header>
        ${p.author.avatar ? `<img class="av" src="${img(p.author.avatar)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<span class="av none">${net.icon}</span>`}
        <span class="who"><b>${esc(p.author.name)}</b><span>${esc(p.author.handle)}</span></span>
        <span class="net" title="${net.name}">${net.icon}</span>
        <time>${ago(p.createdAt)}</time>
      </header>
      ${p.repostedBy ? `<div class="rt">↻ ${esc(p.repostedBy)} reposted</div>` : ''}
      <div class="body"><p>${p.link ? `<a class="headline" href="${esc(safeUrl(p.link))}" target="_blank" rel="noopener noreferrer">${esc(p.text)}</a>` : esc(p.text)}</p>${p.image ? `<img class="pic" src="${img(p.image)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}</div>
      <footer>
        ${p.network === 'breaking' ? `<span class="stats" title="${esc((p.outlets || []).join(', '))}">📰 ${(p.outlets || []).length} outlet${(p.outlets || []).length === 1 ? '' : 's'}</span>` : p.network === 'rss' ? '' : p.network === 'hn' || p.network === 'lobsters' ? `<span class="stats">▲ ${count(p.likes)} · 💬 ${count(p.replies)}</span>` : `<span class="stats">♥ ${count(p.likes)} · ↻ ${count(p.reposts)} · 💬 ${count(p.replies)}</span>`}
        <span class="spacer"></span>
        <a href="${esc(safeUrl(p.url))}" target="_blank" rel="noopener noreferrer" title="Open on ${net.name}">↗</a>
        <button data-bring="${esc(p.id)}" title="Bring it up at the cooler">💬 Bring up</button>
      </footer>
      <div class="talk">${talker ? `💬 ${esc(talker)} brought this up` : ''}</div>
    </article>`;
  }
}
