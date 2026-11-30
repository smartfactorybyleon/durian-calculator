#!/usr/bin/env python3
"""生成产地多年历史气候数据 data/weather_history.json（供天气页「往年同期」使用）。

内容：
  - 每个产区点（省 + 县，共 90 个）2021-01-01 起至今的每日「降水量 / 最高温」
  - 只用 Open-Meteo Archive（ERA5 再分析，CC-BY 4.0）
  - 输出为「日期起点 + 逐日数组」，按点 gzip+base64（浏览器用 DecompressionStream 解压）
  - 键用「P|省名」「D|省名|县名」，与数组顺序无关，以后插入新省份不会错位
  - 站点经纬度直接读 weather.html 的 DURIAN_DATA，与页面点位一一对应

体积：90 个点 × 约 5 年日数据 ≈ 原始 1.2MB，gzip 后 ≈ 0.4MB。

用法：
  python3 tools/build_weather_history.py [起始年] [输出路径]
  默认：2021 / data/weather_history.json
"""
import base64
import datetime
import gzip
import json
import re
import sys
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'weather.html'
if not SRC.exists():
    SRC = Path(__file__).resolve().parent / 'weather.html'
OUT = Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / 'data' / 'weather_history.json'
START_YEAR = int(sys.argv[1]) if len(sys.argv) > 1 else 2021

API = 'https://archive-api.open-meteo.com/v1/archive'
UA = {'User-Agent': 'durian-weather-history/1.0 (+https://github.com/smartfactorybyleon/durian-calculator)'}


def load_points():
    html = SRC.read_text(encoding='utf-8')
    m = re.search(r'window\.DURIAN_DATA\s*=\s*(\{.*?\});\s*</script>', html, re.S)
    if not m:
        raise SystemExit('weather.html 里找不到 window.DURIAN_DATA')
    data = json.loads(m.group(1))
    pts = {}
    for pi, p in enumerate(data['provinces']):
        if p.get('loc'):
            pts['P|' + p['name']] = (p['loc']['lat'], p['loc']['lng'], p['name'])
        for di, d in enumerate(p.get('districts') or []):
            if d.get('loc'):
                pts['D|' + p['name'] + '|' + (d.get('zh') or '')] = (d['loc']['lat'], d['loc']['lng'], d.get('zh') or '')
    return pts


def fetch(pid, lat, lng, start, end, retries=6):
    q = urllib.parse.urlencode({
        'latitude': lat, 'longitude': lng,
        'start_date': start, 'end_date': end,
        'daily': 'precipitation_sum,temperature_2m_max',
        'timezone': 'auto',
    })
    url = f'{API}?{q}'
    last = None
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=90) as r:
                d = json.loads(r.read())
            day = d.get('daily') or {}
            times = day.get('time') or []
            if not times:
                raise ValueError('没有每日数据')
            pr = [None if v is None else round(v, 1) for v in (day.get('precipitation_sum') or [])]
            tx = [None if v is None else round(v, 1) for v in (day.get('temperature_2m_max') or [])]
            payload = {'start': times[0], 'days': len(times), 'p': pr, 't': tx}
            raw = json.dumps(payload, separators=(',', ':')).encode()
            b64 = base64.b64encode(gzip.compress(raw, 9)).decode()
            return pid, b64, len(times)
        except Exception as e:          # 429 / 超时 退避重试
            last = e
            time.sleep(8 * (attempt + 1))   # 429/超时：线性退避，最长约 50s
    raise RuntimeError(f'{pid}: {last}')


def main():
    pts = load_points()
    today = datetime.date.today()
    start = f'{START_YEAR}-01-01'
    end = (today - datetime.timedelta(days=6)).isoformat()   # ERA5 约 5 天延迟
    print(f'抓取 {len(pts)} 个点：{start} ~ {end}')
    out = {}
    fails = []
    done = 0
    with ThreadPoolExecutor(max_workers=3) as ex:   # 并发压低，避免 429
        futs = {ex.submit(fetch, pid, la, ln, start, end): pid for pid, (la, ln, _) in pts.items()}
        for f in futs:
            try:
                pid, b64, n = f.result()
                out[pid] = {'g': b64, 'n': n}
                done += 1
                if done % 10 == 0:
                    print(f'  已抓 {done}/{len(pts)}')
            except Exception as e:
                fails.append(str(e))
                print('  ✗', e, file=sys.stderr)
    if not out:
        raise SystemExit('一个点都没抓到，放弃写入')
    doc = {
        'generated_at': datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
        'start': start, 'end': end,
        'source': 'Open-Meteo Archive (ERA5) CC-BY 4.0',
        'encoding': 'per-point gzip(base64) of {start, days, p[], t[]}',
        'points': out,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(doc, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(f'✓ {OUT}  {OUT.stat().st_size/1024:.0f} KB  成功 {len(out)} / 失败 {len(fails)}')


if __name__ == '__main__':
    main()
