from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit
class Page(HTMLParser):
    def __init__(self): super().__init__(); self.ids=set();self.errors=[]
    def handle_starttag(self,tag,attributes):
        a=dict(attributes)
        if 'id' in a:
            if a['id'] in self.ids:self.errors.append(f'duplicate id {a["id"]}')
            self.ids.add(a['id'])
        for attr in ('href','src'):
            value=a.get(attr,'')
            if not value or value.startswith('#'):continue
            url=urlsplit(value)
            if not url.scheme and not Path(url.path).is_file():self.errors.append(f'missing {url.path}')
        if tag=='a' and 'nav-item' in a.get('class','').split() and a.get('href')=='#':self.errors.append('dead navigation link')
for path in Path('.').glob('*.html'):
    parser=Page();parser.feed(path.read_text());assert not parser.errors,(path,parser.errors)
    print(f'OK {path}: {len(parser.ids)} unique IDs, local links exist')
