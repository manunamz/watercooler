// The front page of the paper lying on top of the cooler: the masthead, the lead story with its
// photo, and the next three headlines.

import { canvasTexture, wrapText } from '../../world/util';
import type { Article, SkinId } from '../../../shared/types';

/** The lead story's photo, once it's loading, for the paper's front page. */
export const leadImages = new WeakMap<Article, HTMLImageElement>();

export function paperTexture(articles: Article[], skin: SkinId) {
  return canvasTexture(1024, 720, (g, w, h) => {
    g.fillStyle = skin === 'fine' ? '#efdcb8' : '#f3eee2'; g.fillRect(0, 0, w, h);
    if (skin === 'fine') {
      const grad = g.createRadialGradient(w / 2, h / 2, h * 0.3, w / 2, h / 2, w * 0.7);
      grad.addColorStop(0, 'rgba(0,0,0,0)'); grad.addColorStop(1, 'rgba(110,50,10,0.45)');
      g.fillStyle = grad; g.fillRect(0, 0, w, h);
    }
    g.fillStyle = '#1c1a17';
    g.textAlign = 'center';
    g.font = '700 78px "UnifrakturMaguntia", "Old English Text MT", Georgia, serif';
    g.fillText('The Watercooler Gazette', w / 2, 92);
    g.fillRect(40, 112, w - 80, 4); g.fillRect(40, 146, w - 80, 2);
    g.font = '600 22px Georgia, serif';
    const d = new Date();
    g.fillText(d.toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }).toUpperCase(), w / 2, 137);
    const lead = articles[0];
    g.textAlign = 'left';
    g.font = '800 52px "Playfair Display", Georgia, serif';
    let y = wrapText(g, lead ? lead.title : 'Fetching today’s news…', 48, 210, w - 96, 56, 3);
    const img = lead && leadImages.get(lead);
    const colTop = y + 8;
    if (img && img.complete && img.naturalWidth) {
      const iw = 540, ih = Math.min(320, iw * img.naturalHeight / img.naturalWidth);
      try { g.drawImage(img, 48, colTop, iw, ih); } catch { /* tainted, skip */ }
      g.font = '400 19px Georgia, serif';
      g.fillStyle = '#333';
      wrapText(g, lead.summary || '', 610, colTop + 20, w - 660, 24, 12);
    } else {
      g.font = '400 19px Georgia, serif'; g.fillStyle = '#333';
      wrapText(g, lead?.summary || '', 48, colTop + 20, w - 96, 24, 6);
    }
    g.fillStyle = '#1c1a17';
    g.font = '700 26px Georgia, serif';
    let x = 48;
    for (const a of articles.slice(1, 4)) {
      wrapText(g, a.title, x, h - 70, 290, 28, 2);
      x += 320;
    }
  });
}
