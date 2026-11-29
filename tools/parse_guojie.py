#!/usr/bin/env python3
"""
果界头条原文 → 标准化记录（辅助录入）
用法：把公众号那一节的表格粘进 raw.txt，每行形如：
  泰一号（新1） | 金枕18 | 520
然后：python3 tools/parse_guojie.py raw.txt 2025-11-30 越南 > out.json
"""
import sys, re, json

def parse_line(line):
    parts = [p.strip() for p in re.split(r'[|｜]', line) if p.strip()]
    if len(parts) < 3: return None
    brand, spec, price = parts[0], parts[1], parts[2]
    is_new = '新' in brand
    brand = re.sub(r'[（(]新\d*[）)]', '', brand).strip()
    m = re.match(r'(金枕|干尧|猫山王|黑刺|Ri6)(\d+)', spec)
    if not m: return None
    variety, catty = m.group(1), int(m.group(2))
    try: price_v = float(re.sub(r'[^\d.]', '', price))
    except: return None
    kg = round(catty * 0.5, 3)
    return {
        "brand": brand, "variety": variety,
        "pack_catty": catty, "pack_kg": kg,
        "price_cny_per_box": price_v,
        "price_cny_per_catty": round(price_v / catty, 2),
        "price_cny_per_kg": round(price_v / kg, 2),
        "is_new_container": is_new,
        "raw_line": line.strip(),
    }

def main():
    path, date, country = sys.argv[1], sys.argv[2], sys.argv[3]
    out = []
    for line in open(path, encoding='utf-8'):
        if not line.strip(): continue
        r = parse_line(line)
        if r:
            r.update({"date": date, "market": "嘉兴海广兴", "source": "果界头条", "country": country})
            out.append(r)
    print(json.dumps(out, ensure_ascii=False, indent=1))
    print(f"# 解析出 {len(out)} 条", file=sys.stderr)

if __name__ == '__main__':
    main()
