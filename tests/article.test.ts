// Reading a story's page for its text (src/server/article.ts): the structured data's articleBody
// when there is one, else the paragraphs of the part of the page with the story, without the furniture.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_ARTICLE, articleText } from '../src/server/article.js';

const para = (s: string) => `<p>${s} ${'and then some more words about it. '.repeat(3)}</p>`;

test('the articleBody from JSON-LD comes first', () => {
  const body = 'The council voted 7 to 2 on Tuesday. '.repeat(20);
  const html = `<html><head><script type="application/ld+json">${JSON.stringify({ '@graph': [{ '@type': 'NewsArticle', articleBody: body }] })}</script></head><body>${para('Something else entirely')}</body></html>`;
  assert.equal(articleText(html), body.trim());
});

test('else the paragraphs of the article, not the sidebar, nav or captions', () => {
  const html = `<html><body>
    <nav>${para('Home Sections Search')}</nav>
    <article>${para('First paragraph of the story.')}<figure><p>A photo caption that should go away, long enough to count.</p></figure>${para('Second paragraph of the story.')}<p>Jane Doe/Getty Images hide caption that is long enough to be a paragraph</p></article>
    <aside>${para('Most read: something unrelated')}</aside>
    <footer>${para('Copyright and all rights reserved')}</footer>
  </body></html>`;
  const text = articleText(html);
  assert.match(text, /^First paragraph of the story\./);
  assert.match(text, /\n\nSecond paragraph of the story\./);
  assert.doesNotMatch(text, /Home Sections|Most read|caption|rights reserved/);
});

test('a page with no story reads as nothing, and a long one is cut short', () => {
  assert.equal(articleText('<html><body><p>Short.</p></body></html>'), '');
  const long = articleText(`<html><body><article>${Array.from({ length: 400 }, (_, i) => para(`Paragraph ${i}.`)).join('')}</article></body></html>`);
  assert.ok(long.length <= MAX_ARTICLE + 1 && long.endsWith('…'));
});
