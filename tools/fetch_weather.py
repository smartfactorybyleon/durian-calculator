#!/usr/bin/env python3
"""抓取泰国 / 越南榴莲主产区天气，生成 data/weather.json（weather.html 的「同源缓存」数据源）。

- 点位清单直接读 weather.html 里内嵌的 window.DURIAN_DATA，保证与页面完全一致；
- 每个点一次 Open-Meteo 请求（7 天预报 + 当前天气），40 个点一批，串行批次；
- 输出结构与页面 fetchCache() 约定一致：
    {"updated": "...", "source": "...", "points": {"p0": {"current": {...}, "daily": {...}}, "d0_1": {...}}}

用法： python3 tools/fetch_weather.py [输出路径]   # 默认 data/weather.json
"""
import datetime
import json
import re
import sys
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent      # 仓库根目录（tools/ 的上一级）
SRC = ROOT / 'weather.html'
if not SRC.exists():                                # 兼容页面与自己同目录的情况
    SRC = Path(__file__).resolve().parent / 'weather.html'
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / 'data' / 'weather.json'

API = 'https://api.open-meteo.com/v1/forecast'
CUR = ('temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,'
       'weather_code,wind_speed_10m,is_day')
DAILY = ('weather_code,temperature_2m_max,temperature_2m_min,'
         'precipitation_probability_max,precipitation_sum,sunrise,sunset')
UA = {'User-Agent': 'durian-weather-cache/1.0 (+https://github.com/smartfactorybyleon/durian-calculator)'}
BATCH = 40


def load_points():
    """从 weather.html 读取 DURIAN_DATA，返回 {id: (lat, lng)}（与页面 allLocs() 规则一致）。"""
    html = SRC.read_text(encoding='utf-8')
    m = re.search(r'window\.DURIAN_DATA\s*=\s*(\{.*?\});\s*</script>', html, re.S)
    if not m:
        raise SystemExit('weather.html 里找不到 window.DURIAN_DATA')
    data = json.loads(m.group(1))
    pts = {}
    for pi, p in enumerate(data['provinces']):
        if p.get('loc'):
            pts['p%d' % pi] = (p['loc']['lat'], p['loc']['lng'])
        for di, d in enumerate(p.get('districts') or []):
            if d.get('loc'):
                pts['d%d_%d' % (pi, di)] = (d['loc']['lat'], d['loc']['lng'])
    return pts


def fetch(lat, lng, retries=3):
    q = urllib.parse.urlencode({
        'latitude': lat, 'longitude': lng,
        'current': CUR, 'daily': DAILY,
        'timezone': 'auto', 'forecast_days': 7, 'models': 'best_match',
    })
    url = API + '?' + q
    last = None
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.loads(r.read())
        except Exception as e:                      # 429 / 5xx 退避重试
            last = e
            time.sleep(2 * (attempt + 1))
    raise last


def main():
    pts = load_points()
    ids = list(pts)
    out = {'updated': datetime.datetime.now(datetime.timezone.utc)
           .strftime('%Y-%m-%dT%H:%M:%SZ'),
           'source': 'Open-Meteo (CC-BY 4.0)', 'points': {}}
    ok = fail = 0
    for start in range(0, len(ids), BATCH):
        batch = ids[start:start + BATCH]
        with ThreadPoolExecutor(max_workers=8) as ex:
            futs = {i: ex.submit(fetch, *pts[i]) for i in batch}
            for i, f in futs.items():
                try:
                    o = f.result()
                    out['points'][i] = {'current': o.get('current') or {}, 'daily': o.get('daily') or {}}
                    ok += 1
                except Exception as e:
                    fail += 1
                    print(f'  ✗ {i}: {e}', file=sys.stderr)
        if start + BATCH < len(ids):
            time.sleep(1)
    print(f'✓ {ok} 个点，失败 {fail} 个')
    if ok == 0:
        raise SystemExit('一个点都没取到，放弃写入')
    OUT.parent.mkdir(parents=True, exist_ok=True)
    # 紧凑 JSON：文件小、Git 差异也小
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(f'✓ {OUT}  ({OUT.stat().st_size / 1024:.0f} KB)')


if __name__ == '__main__':
    main()
