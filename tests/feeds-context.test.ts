// Curation sites: the headline opens the article, "Read at" (and a card's ↗) the post on the site.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inContext, parseFeed, useXmlParser } from '../src/shared/feeds';
import { DOMParser } from 'linkedom';

useXmlParser((text) => new DOMParser().parseFromString(text, 'text/xml') as unknown as ReturnType<Parameters<typeof useXmlParser>[0]>);

test('RSS <comments> names the discussion', () => {
  assert.deepEqual(inContext('https://example.com/a', '', 'https://lobste.rs/s/ab/a'), { url: 'https://example.com/a', comments: 'https://lobste.rs/s/ab/a' });
});

test('Reddit: the [link] is the article, the entry the thread; a self post is its own story', () => {
  const thread = 'https://www.reddit.com/r/technology/comments/abc/some_story/';
  const desc = '<table><tr><td> submitted by <a href="https://www.reddit.com/user/x"> /u/x </a> <br/> <span><a href="https://example.org/story">[link]</a></span> <span><a href="' + thread + '">[comments]</a></span></td></tr></table>';
  assert.deepEqual(inContext(thread, desc), { url: 'https://example.org/story', comments: thread });
  const self = desc.replace('https://example.org/story', thread);
  assert.deepEqual(inContext(thread, self), { url: thread });
});

test('Techmeme: the first link elsewhere is the article, through parseFeed too', () => {
  const xml = `<?xml version="1.0"?><rss><channel><item><title>A headline (The Information)</title><link>https://www.techmeme.com/261130/p52#a261130p52</link>
    <description><![CDATA[<A HREF="https://www.theinformation.com/articles/x"><IMG SRC="http://www.techmeme.com/i.jpg"></A><P><A HREF="https://www.techmeme.com/261130/p52#a261130p52">pl</A> <A HREF="https://www.theinformation.com/">The Information</A>: <A HREF="https://www.theinformation.com/articles/x">A headline</A></P>]]></description>
    <pubDate>Mon, 30 Nov 2026 19:30:09 -0500</pubDate></item></channel></rss>`;
  const [it] = parseFeed(xml, { id: 'techmeme', name: 'Techmeme' });
  assert.equal(it.url, 'https://www.theinformation.com/articles/x');
  assert.equal(it.comments, 'https://www.techmeme.com/261130/p52#a261130p52');
});

test('an ordinary outlet is just its article, even with a comments section', () => {
  assert.deepEqual(inContext('https://arstechnica.com/a/', '', 'https://arstechnica.com/a/#comments'), { url: 'https://arstechnica.com/a/' });
  assert.deepEqual(inContext('https://www.npr.org/2026/11/30/story', '<p>See <a href="https://other.example/x">this</a></p>'), { url: 'https://www.npr.org/2026/11/30/story' });
});
