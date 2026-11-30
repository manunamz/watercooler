/**
 * Today's paper: fetched at boot, again every five minutes (it's cached for as long as Settings →
 * News says), and whenever its sources or ranking change. Each new edition goes out on `ctx.events`
 * ('edition'). Also the public hook for news strategies of your own (`window.watercooler`, see the
 * README).
 */
import { CLUSTERERS, RANKERS, registerClusterer, registerRanker } from '../../../shared/rank';
import type { Article, Edition } from '../../../shared/types';
import type { Ctx } from '../../core/context';
import type { Parts } from '../../core/parts';
import { loadEdition } from './edition';

declare global {
  interface Window {
    /** Register a ranker or a clusterer, then pick it in Settings → News. */
    watercooler?: { news: { registerRanker: typeof registerRanker; registerClusterer: typeof registerClusterer; rankers: typeof RANKERS; clusterers: typeof CLUSTERERS; refresh(): void } };
  }
}

export function installNews(ctx: Ctx, parts: Pick<Parts, 'hud' | 'title'>) {
  const s = ctx.settings;
  let edition: Edition | null = null;
  let busy = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  async function refresh(force = false) {
    const { hud, title } = parts;
    if (busy) return;
    busy = true;
    hud.setNewsStatus('Fetching the news…');
    title.status('Fetching today’s news…');
    try {
      const ed = (edition = await loadEdition(s.news, { force, onStatus: (t) => { hud.setNewsStatus(t); title.status(t); } }));
      ctx.events.emit('edition', ed);
      hud.setSuggestions(ed.articles);
      const mins = Math.round((Date.now() - ed.fetchedAt) / 60000);
      hud.setNewsStatus(`${ed.articles.length} stories · ${mins < 1 ? 'just updated' : `updated ${mins}m ago`}`);
      title.status(`${ed.articles.length} stories on the paper today.`, true);
      if (ed.errors?.length && force) hud.toast(`Some feeds didn’t load: ${ed.errors.slice(0, 3).join('; ')}`, 'error');
    } catch (e) {
      hud.setNewsStatus('No news yet');
      title.status(`Couldn’t fetch the news: ${(e as Error).message}. You can still chat, or change sources in Settings → News.`, true);
      hud.toast(`Couldn’t fetch the news: ${(e as Error).message}`, 'error');
      if (!edition) {
        edition = { fetchedAt: Date.now(), sources: [], articles: [{ id: 'none', title: 'The news feed is down, so everyone’s talking about the weather', url: 'https://weather.gov', summary: 'Nobody could load the paper this morning.', image: '', source: 'The Office', section: 'U.S.', coverage: [] }] };
        ctx.events.emit('edition', edition);
      }
    } finally { busy = false; }
  }
  setInterval(() => refresh(false), 5 * 60_000);

  /** Which sections you bring up and open: what the EdgeRank ranker means by affinity. */
  function noteInterest(article: Article | undefined) {
    if (!article?.section) return;
    const aff = (s.news.affinity ||= {});
    aff[article.section] = Math.min(50, (aff[article.section] || 0) + 1);
    ctx.save();
  }

  ctx.changes.on('news', () => { clearTimeout(timer); timer = setTimeout(() => refresh(true), 800); });
  ctx.changes.on('refresh-news', () => refresh(true));

  window.watercooler = { news: { registerRanker, registerClusterer, rankers: RANKERS, clusterers: CLUSTERERS, refresh: () => refresh(true) } };
  refresh(false);

  return {
    /** Today's paper, once it's here. */
    edition: () => edition,
    refresh,
    noteInterest,
  };
}
