/**
 * The social feed along the bottom (📱, or F): posts from the sources in Settings → News, refreshed
 * every few minutes. Coworkers bring one up now and then, and so can you.
 */
import { loadSocial, postTopic } from '../../../shared/social';
import type { SocialFeed } from '../../../shared/types';
import type { Ctx } from '../../core/context';
import type { Parts } from '../../core/parts';
import { DEMO, demoData } from '../../demo';
import { pageHttp } from '../../net';
import { FeedRail } from './rail';

/** The feed from the page: the demo site's prebuilt one, or every source through the local proxy. */
const fetchFeed = (social: Ctx['settings']['social']): Promise<SocialFeed> => (DEMO ? demoData('social') : loadSocial(social, pageHttp));

export function installSocial(ctx: Ctx, parts: Pick<Parts, 'conversation'>) {
  const s = ctx.settings;
  const rail = new FeedRail(document.querySelector<HTMLElement>('#hud')!, {
    onBringUp: (post) => { parts.conversation.bringUpPost(postTopic(post)); },
  });
  let timer: ReturnType<typeof setTimeout> | undefined;

  /** Shows or hides the feed, and remembers which. */
  function toggle(on = !rail.shown) {
    rail.show(on);
    s.social.show = on; ctx.save();
    if (on && !rail.posts.length) refresh();
  }
  rail.onClose = () => toggle(false);
  rail.collapse(!!s.social.collapsed);
  rail.onCollapse = (c) => { s.social.collapsed = c; ctx.save(); };

  async function refresh() {
    const enabled = (s.social.sources || []).filter((x) => x.enabled);
    if (!enabled.length) { rail.setPosts([]); parts.conversation.setSocial([]); return; }
    rail.status('Refreshing…');
    const { posts, errors } = await fetchFeed(s.social);
    rail.setPosts(posts);
    parts.conversation.setSocial(posts.map(postTopic));
    rail.status(errors.length && !posts.length ? 'Couldn’t load' : '');
    if (errors.length) console.warn('social feed:', errors.join('; '));
    clearTimeout(timer);
    timer = setTimeout(refresh, Math.max(2, s.social.refreshMins || 10) * 60_000);
  }
  rail.show(s.social.show !== false);
  refresh();

  ctx.keys.bind({ key: ['f', 'F'], run: () => toggle() });
  ctx.changes.on('social', () => { clearTimeout(timer); timer = setTimeout(refresh, 600); rail.show(s.social.show !== false); });

  return { rail, toggle };
}
