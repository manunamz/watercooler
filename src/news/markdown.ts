// The paper as markdown: links, summaries, images as ![[wikiembeds]], and
// :caml:: attributes for metadata.

import type { Article, Edition } from '../shared/types.js';

const caml = (k: string, v: unknown) => (v === undefined || v === null || v === '' ? '' : `:${k}:: ${String(v).replace(/\n+/g, ' ')}\n`);

export function editionMarkdown(edition: Edition, { title = 'The Watercooler Gazette' } = {}) {
  const d = new Date(edition.fetchedAt || Date.now());
  const day = d.toISOString().slice(0, 10);
  let md = `# ${title} — ${d.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}\n\n`;
  md += caml('edition', day);
  md += caml('generated', d.toISOString());
  md += caml('sources', (edition.sources || []).join(', '));
  md += caml('stories', edition.articles.length);
  md += '\n';

  const bySection = new Map<string | undefined, Article[]>();
  for (const a of edition.articles) {
    if (!bySection.has(a.section)) bySection.set(a.section, []);
    bySection.get(a.section)!.push(a);
  }
  const lead = edition.articles[0];
  if (lead) { md += '## Top story\n\n'; md += story(lead, '###'); }
  for (const [section, list] of bySection) {
    const rest = list.filter((a) => a !== lead);
    if (!rest.length) continue;
    md += `## ${section}\n\n`;
    for (const a of rest) md += story(a, '###');
  }
  return md;
}

function story(a: Article, h: string) {
  let s = `${h} [${a.title.replace(/[[\]]/g, '')}](${a.url})\n\n`;
  s += caml('source', a.source);
  if (a.published) s += caml('published', new Date(a.published).toISOString());
  s += caml('section', a.section);
  if (a.coverage?.length > 1) s += caml('coverage', a.coverage.join(', '));
  if (a.points) s += caml('points', a.points);
  if (a.comments) s += caml('discussion', a.comments);
  s += caml('url', a.url);
  s += '\n';
  if (a.image) s += `![[${a.image}]]\n\n`;
  if (a.summary) s += `${a.summary}\n\n`;
  if (a.also?.length) s += `Also covered by: ${a.also.map((x) => `[${x.source}](${x.url})`).join(' · ')}\n\n`;
  return s;
}

export function downloadText(name: string, text: string, type = 'text/markdown') {
  const blob = new Blob([text], { type: `${type};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
