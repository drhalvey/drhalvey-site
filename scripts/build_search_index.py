#!/usr/bin/env python3
"""Refreshes assets/search-index.js from the pages.

Usage: python3 scripts/build_search_index.py page.html [page.html ...]   (from the repo root)

For each page named, every index entry gets its quoted snippet (d) and body text (b) again from
the section it links to. Titles, parents and keywords of entries already there are kept. A heading (h2 or h3)
with an id that has no entry yet gets one, and an entry whose heading has gone is removed.
Field names: t title, s parent, p page, u link, d snippet, k keywords, b body text."""
import html, json, re, sys
from html.parser import HTMLParser

HEAD = '/* Built from the pages by scripts/build_search_index.py. t title, s parent, u link, d quoted snippet, k keywords, b body text. */\nwindow.SEARCH_INDEX='
FILE = 'assets/search-index.js'
SKIP = {'script', 'style', 'noscript', 'svg', 'button', 'nav', 'aside', 'form', 'template', 'video'}
VOID = {'br', 'img', 'input', 'hr', 'meta', 'link', 'source', 'track', 'wbr', 'col'}


class Sections(HTMLParser):
    """Text of the main column, cut at each h1, h2 and h3."""
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.out, self.stack, self.main, self.skip, self.head = [], [], None, None, None

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag not in VOID:
            self.stack.append(tag)
        cls = (a.get('class') or '').split()
        if self.main is None and 'lf-main' in cls:
            self.main = len(self.stack)
        if self.main is None:
            return
        if self.skip is None and (tag in SKIP or 'noprint' in cls or 'lf-print' in cls) and tag not in VOID:
            self.skip = len(self.stack)
        if self.skip is None and tag in ('h2', 'h3'):
            self.head = {'level': int(tag[1]), 'id': a.get('id'), 'title': '', 'text': ''}
            self.out.append(self.head)
            self.intitle = True
        elif self.out:
            self.out[-1]['text'] += ' ' if tag not in ('b', 'i', 'em', 'strong', 'a', 'span', 'sup', 'sub') else ''

    def handle_endtag(self, tag):
        if tag in VOID or tag not in self.stack:
            return
        while self.stack:
            depth, t = len(self.stack), self.stack.pop()
            if self.skip == depth:
                self.skip = None
            if self.main == depth:
                self.main = -1
            if t == tag:
                break
        if tag in ('h2', 'h3'):
            self.intitle = False
        elif self.out and tag in ('p', 'li', 'td', 'th', 'tr', 'div'):
            self.out[-1]['text'] += ' '

    intitle = False

    def handle_data(self, data):
        if self.main in (None, -1) or self.skip is not None or not self.out:
            return
        self.out[-1]['title' if self.intitle else 'text'] += data


def tidy(t):
    return re.sub(r'\s+([.,;:])', r'\1', re.sub(r'\s+', ' ', t)).strip()


def snippet(t, n=210):
    if len(t) <= n:
        return t
    cut = t[:n]
    end = max(cut.rfind('. '), cut.rfind('? '))
    return cut[:end + 1] if end > 80 else cut[:cut.rfind(' ')] + '…'


def main(pages):
    raw = open(FILE, encoding='utf-8').read()
    index = json.loads(raw[raw.index('=') + 1:].strip().rstrip(';'))
    for page in pages:
        src = open(page, encoding='utf-8').read()
        p = Sections()
        p.feed(src)
        secs, parent = {}, None
        old = [e for e in index if e['p'] == page]
        top = next((e for e in old if '#' not in e['u']), None)
        root = top['t'] if top else tidy(html.unescape(re.search(r'<h1[^>]*>(.*?)</h1>', src, re.S).group(1)))
        for s in p.out:
            title = tidy(s['title'])
            if s['level'] == 2:
                parent = title
            if s['id']:
                secs[page + '#' + s['id']] = (title, root if s['level'] == 2 or not parent else root + ' › ' + parent, tidy(s['text']))
        have, new = set(), []
        for e in old:
            if '#' not in e['u']:
                new.append(e)
            elif e['u'] in secs:
                title, _, text = secs[e['u']]
                have.add(e['u'])
                if text:
                    e = dict(e, d=snippet(text), b=text.lower())
                new.append(e)
            elif 'id="%s"' % e['u'].split('#')[1] in src:
                new.append(e)          # a card or box outside the main column: left as it was
            else:
                print('removed (heading gone):', e['u'])
        for u, (title, par, text) in secs.items():
            if u not in have and len(text) > 40:
                print('added:', u)
                new.append({'t': title, 's': par, 'p': page, 'u': u, 'd': snippet(text), 'k': (title + ' ' + par.replace(' › ', ' ')).lower(), 'b': text.lower()})
        if not top:
            lead = re.search(r'<p class="lf-lead">(.*?)</p>', src, re.S)
            text = tidy(html.unescape(re.sub(r'<[^>]+>', '', lead.group(1)))) if lead else root
            new.insert(0, {'t': root, 's': '', 'p': page, 'u': page, 'd': snippet(text), 'k': root.lower(), 'b': text.lower()})
            print('added page:', page)
        at = next((i for i, e in enumerate(index) if e['p'] == page), len(index))
        index = [e for e in index if e['p'] != page]
        index[at:at] = new
    open(FILE, 'w', encoding='utf-8').write(HEAD + json.dumps(index, ensure_ascii=False) + ';\n')
    print(len(index), 'entries')


if __name__ == '__main__':
    main(sys.argv[1:])
