#!/usr/bin/env python3
"""
品牌行情分析：按日期 / 品牌 / 国家 / 品种 / 价格变化
数据源：data/brands.json（统一标准化后的观测记录）

用法：
  python3 tools/brand_stats.py by-country
  python3 tools/brand_stats.py by-variety
  python3 tools/brand_stats.py by-brand
  python3 tools/brand_stats.py trend
  python3 tools/brand_stats.py all
"""
import json, sys, statistics
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / 'data' / 'brands.json'


def load():
    return json.load(open(DATA, encoding='utf-8'))


def group(rows, keyfn, pricekey='price_cny_per_catty'):
    g = defaultdict(list)
    for r in rows:
        v = r.get(pricekey)
        if v is None: continue
        g[keyfn(r)].append(v)
    return g


def show(title, g, unit='元/斤'):
    print(f'\n=== {title} ===')
    for k in sorted(g, key=lambda x: -statistics.mean(g[x])):
        v = sorted(g[k], reverse=True)
        print(f'  {str(k):24s} n={len(v):2d}  均 {statistics.mean(v):7.2f}  高 {v[0]:6.2f}  低 {v[-1]:6.2f}  {unit}')


def main():
    rows = load()
    cmd = sys.argv[1] if len(sys.argv) > 1 else 'all'
    if cmd in ('by-country', 'all'):
        show('按国家（元/斤）', group(rows, lambda r: r['country']))
        show('按国家×品种（元/斤）', group(rows, lambda r: r['country'] + '/' + r['variety']))
        show('按国家×日期（元/斤）', group(rows, lambda r: r['country'] + '/' + r['date']))
        # 泰国 vs 越南同品种价差
        print('\n=== 泰国 vs 越南 同品种价差（元/斤） ===')
        by = {}
        for r in rows:
            k = (r['country'], r['variety'])
            by.setdefault(k, []).append(r['price_cny_per_catty'])
        pairs = {}
        for (c, v), vals in by.items():
            pairs.setdefault(v, {})[c] = sum(vals) / len(vals)
        for v, d in pairs.items():
            if len(d) >= 2:
                hi = max(d.items(), key=lambda x: x[1]); lo = min(d.items(), key=lambda x: x[1])
                print(f'  {v}: {hi[0]} {hi[1]:.2f} vs {lo[0]} {lo[1]:.2f} → 差 {hi[1]-lo[1]:.2f}')
            else:
                print(f'  {v}: 只有 {list(d)[0]} 数据，无法对比')
    if cmd in ('by-variety', 'all'):
        show('按品种（元/斤）', group(rows, lambda r: r['variety']))
        show('按品种×国家（元/斤）', group(rows, lambda r: r['variety'] + '/' + r['country']))
    if cmd in ('by-brand', 'all'):
        show('按品牌（元/斤，含跨日）', group(rows, lambda r: r['brand']))
    if cmd in ('trend', 'all'):
        show('按日期（元/斤，全部品牌）', group(rows, lambda r: r['date']))
        # 品牌逐日
        tb = defaultdict(lambda: defaultdict(list))
        for r in rows:
            if r['brand'] == '(市场均价)': continue
            tb[r['brand']][r['date']].append(r['price_cny_per_catty'])
        multi = {b: d for b, d in tb.items() if len(d) > 1}
        print('\n=== 出现多日的品牌（可看价格变化） ===')
        if not multi:
            print('  （目前每天品牌不同，需持续采集才能对比）')
        for b, d in multi.items():
            seq = ' → '.join(f"{k}:{statistics.mean(v):.1f}" for k, v in sorted(d.items()))
            print(f'  {b:12s} {seq}')
    print(f'\n记录总数: {len(rows)}')


if __name__ == '__main__':
    main()
