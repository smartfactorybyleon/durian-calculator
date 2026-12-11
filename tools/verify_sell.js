#!/usr/bin/env node
/**
 * 「中国售价 → 反推进货价」校正工具（真 DOM，node + jsdom）
 *
 * 用法：node tools/verify_sell.js
 *
 * 做法：在 index.html 的真实 DOM 里填件数/净重/中国售价，
 *      读页面自己算出的「可出进货价」，再看果价表回代的「净果价」是否等于售价。
 *      只有反推与页面 calc() 的正向结果对得上，才算通过。
 * 依赖：jsdom（没装就先 npm i jsdom）。
 */
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const FILE = path.join(ROOT, 'index.html');

let JSDOM;
try { ({ JSDOM } = require('jsdom')); }
catch (e) {
  try { ({ JSDOM } = require('/tmp/jsd/node_modules/jsdom')); }
  catch (e2) { console.error('需要 jsdom：npm i jsdom'); process.exit(2); }
}

// 与页面默认值一致：件数/净重/售价是变量，费用全用页面默认值
const CASES = [
  { name: '300 件 × 9.5KG · 售价 120 · 汇率 5', qty: 300, wt: 9.5, sell: 120, rate: 5 },
  { name: '120 件 × 10KG · 售价 60 · 汇率 4.85', qty: 120, wt: 10, sell: 60, rate: 4.85 },
  { name: '500 件 × 10KG · 售价 90 · 汇率 5', qty: 500, wt: 10, sell: 90, rate: 5 },
  { name: '200 件 × 11KG · 售价 75', qty: 200, wt: 11, sell: 75, rate: 5 },
];

const html = fs.readFileSync(FILE, 'utf8');
const dom = new JSDOM(html, {
  runScripts: 'dangerously', url: 'http://localhost/',
  beforeParse(w) {
    w.fetch = () => Promise.reject(new Error('offline'));
    w.requestAnimationFrame = (f) => setTimeout(f, 0);
    w.HTMLElement.prototype.scrollIntoView = function () {};
  },
});

setTimeout(() => {
  const w = dom.window, d = w.document;
  const set = (el, v) => { el.value = v; el.dispatchEvent(new w.Event('input', { bubbles: true })); el.dispatchEvent(new w.Event('change', { bubbles: true })); };
  const num = (s) => parseFloat(String(s).replace(/[^0-9.\-]/g, ''));
  let pass = 0, fail = 0;
  const rate = d.getElementById('exchangeRate');
  const sellIn = d.querySelectorAll('#sellBody input.sell');
  const sellBack = d.querySelector('#sellBody .sell-back');
  const g0 = d.querySelectorAll('#gradeBody tr')[0];

  for (const c of CASES) {
    set(rate, c.rate);
    set(g0.querySelector('input.price'), 0);
    set(sellIn[0], 0);
    set(g0.querySelector('input.qty'), c.qty);
    set(g0.querySelector('input.wt'), c.wt);
    set(sellIn[0], c.sell);
    const back = num(sellBack.textContent);
    const net = num(g0.querySelector('.grade-fruit-price').textContent);
    const shown = num(g0.querySelector('input.price').value);
    const ok = !isNaN(back) && Math.abs(net - c.sell) < 0.02 && Math.abs(shown - back) < 0.005;
    console.log(`${ok ? '✓' : '✗'} ${c.name}` +
      `\n    可出进货价 ฿${isNaN(back) ? '—' : back.toFixed(2)}/KG · 回代净果价 ¥${net.toFixed(2)} · 果价表收果价 ${shown}`);
    ok ? pass++ : fail++;
  }
  // 没件数时不硬算
  set(g0.querySelector('input.price'), 0);
  set(sellIn[0], 0);
  set(g0.querySelector('input.qty'), 0);
  set(g0.querySelector('input.wt'), 0);
  set(sellIn[0], 45);
  const empty = sellBack.textContent.trim();
  const ok2 = empty === '—';
  console.log(`${ok2 ? '✓' : '✗'} 没填件数/净重时显示「—」（实际：${empty}）`);
  ok2 ? pass++ : fail++;
  console.log(`\n${pass} 通过 / ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}, 600);
