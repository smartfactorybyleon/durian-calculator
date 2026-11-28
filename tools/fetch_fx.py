#!/usr/bin/env python3
"""抓取中国银行泰铢牌价 + 泰国央行CNY报价 → fx.json"""
import json, re, sys, urllib.request, datetime

UA = {'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/130 Safari/537.36'}

def get(url, timeout=30):
    return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout).read()

def boc():
    html = get('https://www.boc.cn/sourcedb/whpj/').decode('utf-8', 'replace')
    i = html.find('泰国铢')
    if i < 0: return None
    tr = html[html.rfind('<tr', 0, i): html.find('</tr>', i)]
    c = [re.sub(r'<[^>]+>', '', x).strip() for x in re.findall(r'<td[^>]*>([\s\S]*?)</td>', tr)]
    per = lambda v: (round(100 / float(v), 4) if v and float(v) > 0 else None)
    try:
        return {'buy': per(c[1]), 'sell': per(c[3]), 'mid': per(c[5]), 'time': c[6] if len(c) > 6 else ''}
    except Exception:
        return None

def bot():
    u = ('https://www.bot.or.th/content/bot/en/statistics/exchange-rate/jcr:content/root/container/'
         'statisticstable2.results.level1cache.json')
    d = json.loads(get(u))
    row = next((x for x in d.get('responseContent', []) if x.get('currency_id') == 'CNY'), None)
    if not row: return None
    n = lambda v: (round(float(v), 4) if v else None)
    return {'buy': n(row.get('buying_sight')), 'transfer': n(row.get('buying_transfer')),
            'sell': n(row.get('selling')), 'date': row.get('period') or d.get('lastUpdated', '')}

def market():
    """ECB 参考价（工作日更新，周末沿用上一交易日），作为泰国央行之外的实时参考"""
    d = json.loads(get('https://api.frankfurter.dev/v2/rate/THB/CNY'))
    rate = d.get('rate')
    if not rate: return None
    thb = round(1 / rate, 4)
    return {'buy': thb, 'sell': thb, 'mid': thb, 'date': d.get('date', '')}

out = {'updated': datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
       'boc': None, 'bot': None, 'market': None}
for name, fn in (('boc', boc), ('bot', bot), ('market', market)):
    try:
        out[name] = fn()
    except Exception as e:
        print(f'{name} 失败: {e}', file=sys.stderr)
with open(sys.argv[1] if len(sys.argv) > 1 else 'fx.json', 'w', encoding='utf-8') as f:
    json.dump(out, f, ensure_ascii=False, indent=1)
print(json.dumps(out, ensure_ascii=False, indent=1))
