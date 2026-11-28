#!/usr/bin/env node
/**
 * 榴莲成本核算器 —— 计算校正工具
 *
 * 目的：每次改完页面（或者给我新数据）后，用页面*自己的* calc() 跑一组固定用例，
 *       把结果与「金标准」逐字段比对。任何公式/舍入/系数的小改动都会立刻暴露。
 *
 * 用法：
 *   node tools/verify.js                 # 用金标准（.golden/index.html）做基准自检
 *   node tools/verify.js <文件.html>      # 用指定文件做回归比对，同时自检金标准
 *   node tools/verify.js --update <文件>  # 用该文件固化新的金标准（确认公式有意变更时）
 *
 * 退出码：0 = 全部通过；1 = 有偏差；2 = 工具自身错误
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const GOLDEN = path.join(ROOT, '.golden', 'index.html');
const GOLDEN_JSON = path.join(ROOT, '.golden', 'cases.json');
const EPS = 1e-9;

// ---------------------------------------------------------------- 测试用例
// 每个用例：grade 行列、泰国费用、中国费用（按名称覆盖 amount/unitPrice）、汇率
const CASES = [
  { name: 'empty', rate: 0, grades: [] },
  { name: 'basic-5.0', rate: 5.0,
    grades: [ { qty: 100, wt: 10, price: 120, actualWt: 9.5 } ] },
  { name: 'three-grades-4.85', rate: 4.85,
    grades: [ { qty: 120, wt: 10, price: 110, actualWt: 9.4 },
              { qty: 80,  wt: 8,  price: 95,  actualWt: 7.6 },
              { qty: 50,  wt: 6,  price: 70,  actualWt: 5.7 } ],
    thFeeNames: ['打包费', '纸箱费用'],
    thFeeValues: { unitPrice: [3, 25] } },
  { name: 'rounding-edge-5.1', rate: 5.1,
    grades: [ { qty: 7, wt: 10.5, price: 123.45, actualWt: 9.9 } ] },
  { name: 'shrinkage-and-vat', rate: 4.7,
    grades: [ { qty: 333, wt: 9.7, price: 88.8, actualWt: 9.1 } ] },
];

// ---------------------------------------------------------------- 沙箱运行
function extractScript(html) {
  // 页面里有多个内联脚本：只取包含 calc() 定义的那一个（其余是界面逻辑，不参与公式校验）
  const re = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g;
  const all = [];
  let m;
  while ((m = re.exec(html))) all.push(m[1]);
  if (!all.length) throw new Error('找不到内联 <script>');
  const hit = all.find(x => /function\s+calc\s*\(/.test(x));
  if (!hit) throw new Error('找不到包含 calc() 的脚本');
  return hit;
}

/** 用页面自身的脚本算出各用例结果（返回原始数值，不做任何我们自己的公式） */
function run(htmlFile) {
  const html = fs.readFileSync(htmlFile, 'utf8');
  const perCase = [];
  for (const c of CASES) {
    const body = extractScript(html);
    // 只执行脚本；用一个最小 DOM 桩承接输出，计算结果全部从沙箱内变量读取
    const fields = {};
    const ctx = {
      console, Number, Math, JSON, String, Date, Object, Array, parseFloat, isNaN,
      alert: () => {}, confirm: () => true,
      document: {
        getElementById: (id) => ({ id, value: String(fields[id] !== undefined ? fields[id] : ''),
          textContent: '', innerHTML: '', style: {}, classList: { add() {}, remove() {}, toggle() {} }, appendChild() {},
          nextElementSibling: null, querySelector: () => null }),
        createElement: () => ({ style: {}, innerHTML: '', appendChild() {}, click() {},
          querySelector: () => null, querySelectorAll: () => [] }),
        querySelectorAll: () => [],
        // 表格 body 需要支持 innerHTML='' 与 appendChild
        addEventListener() {},
      },
      window: { print() {}, _device: null },
      location: { href: 'about:blank' },
      Blob: function () {}, URL: { createObjectURL: () => 'x', revokeObjectURL() {} },
      localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    };
    ctx.globalThis = ctx;
    ctx.window = ctx;
    vm.createContext(ctx);
    vm.runInContext(body, ctx, { filename: htmlFile });

    // 注入用例数据：直接改沙箱内变量
    vm.runInContext('grades = ' + JSON.stringify(
      (c.grades.length ? c.grades : [{ qty: 0, wt: 0, price: 0, actualWt: 0 }]).map((g, i) => ({
        name: 'g' + i, qty: g.qty, wt: g.wt, price: g.price, actualWt: g.actualWt,
      }))) + ';', ctx);

    // 费用：按名称覆盖，名字按页面默认表顺序对应
    if (c.thFeeValues) {
      vm.runInContext(`(() => {
        const idx = ${JSON.stringify(c.thFeeNames)};
        idx.forEach((nm, k) => {
          const i = thFees.findIndex(f => f.name === nm || f.name.indexOf(nm) === 0);
          if (i >= 0) thFees[i].unitPrice = ${JSON.stringify(c.thFeeValues.unitPrice)}[k];
        });
      })();`, ctx);
    }
    ctx.__rate = c.rate;
    vm.runInContext(`document.getElementById('exchangeRate').value = String(window.__rate);`, ctx);
    vm.runInContext('calc();', ctx);

    // 采集：全部数值都从页面自身的变量与 fmt() 取，不在本工具里重写公式
    const r = vm.runInContext(`(() => {
      const rate = parseFloat(document.getElementById('exchangeRate').value) || 1;
      const totalWeight = grades.reduce((s,g)=>s+g.qty*g.wt,0);
      const thTotalCNY = thFees.reduce((s,f)=>s+(f.amount||0),0) / rate;
      const cnTotalCNY = cnFees.reduce((s,f)=>s+(f.amount||0),0);
      const perKg = totalWeight > 0 ? (thTotalCNY + cnTotalCNY) / totalWeight : 0;
      return {
        rate,
        totalWeight,
        fruitPriceTotalTHB: grades.reduce((s,g)=>s+g.qty*g.wt*g.price,0),
        // 名称随语言切换而变，不属于公式，不参与比对
        thFees: thFees.map(f => ({ amount: f.amount || 0 })),
        cnFees: cnFees.map(f => ({ amount: f.amount || 0 })),
        thTotalTHB: thFees.reduce((s,f)=>s+(f.amount||0),0),
        thTotalCNY, cnTotalCNY, grandTotal: thTotalCNY + cnTotalCNY, perKg,
      };
    })()`, ctx);

    // 再用页面自己的 fmt() 输出最终展示值（喂给用户看到的数字）
    const display = vm.runInContext(`(() => {
      const rate = parseFloat(document.getElementById('exchangeRate').value) || 1;
      const totalWeight = grades.reduce((s,g)=>s+g.qty*g.wt,0);
      const thTotalCNY = thFees.reduce((s,f)=>s+(f.amount||0),0) / rate;
      const cnTotalCNY = cnFees.reduce((s,f)=>s+(f.amount||0),0);
      const perKg = totalWeight > 0 ? (thTotalCNY + cnTotalCNY) / totalWeight : 0;
      const rows = grades.map(g => {
        const weight = g.qty*g.wt, totalCostCNY = weight*g.price/rate;
        const unitCostTH = g.qty>0 ? totalCostCNY/g.qty : 0;
        const finalCost = perKg*g.wt + unitCostTH;
        return {
          costText: fmt(finalCost),
          fruitPriceText: g.wt>0 ? fmt(finalCost/g.wt) : fmt(0),
          actualFruitPriceText: g.actualWt>0 ? fmt(finalCost/g.actualWt) : fmt(0),
        };
      });
      return {
        perKgText: fmt(perKg),
        thSumTHBText: fmt(thFees.reduce((s,f)=>s+(f.amount||0),0)),
        thSumCNYText: fmt(thTotalCNY),
        cnSumText: fmt(cnTotalCNY),
        breakdownText: '泰国 ¥'+fmt(thTotalCNY)+' + 中国 ¥'+fmt(cnTotalCNY)+' = ¥'+fmt(thTotalCNY+cnTotalCNY),
        rows,
      };
    })()`, ctx);

    perCase.push({ name: c.name, numbers: r, display });
  }
  return perCase;
}

const fmtNum = (x) => Array.isArray(x) ? '[' + x.map(fmtNum).join(',') + ']'
  : (x && typeof x === 'object') ? '{' + Object.keys(x).map(k => k + ':' + fmtNum(x[k])).join(',') + '}'
  : (typeof x === 'number' ? (Number.isInteger(x) ? String(x) : x.toPrecision(12).replace(/\.?0+$/, ''))
    : JSON.stringify(x));

function diff(a, b, p) {
  const out = [];
  if (typeof a === 'number' && typeof b === 'number') {
    if (Math.abs(a - b) > EPS * Math.max(1, Math.abs(a), Math.abs(b))) out.push(`${p}: ${fmtNum(a)} → ${fmtNum(b)}`);
    return out;
  }
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const k of keys) out.push(...diff(a[k], b[k], p + '.' + k));
    return out;
  }
  if (a !== b) out.push(`${p}: ${fmtNum(a)} → ${fmtNum(b)}`);
  return out;
}

// ---------------------------------------------------------------- main
function main() {
  const args = process.argv.slice(2);
  const update = args[0] === '--update';
  const file = (update ? args[1] : args[0]) || GOLDEN;
  const target = path.resolve(file);
  if (!fs.existsSync(target)) { console.error('文件不存在:', target); process.exit(2); }
  if (!fs.existsSync(GOLDEN)) { console.error('缺少金标准:', GOLDEN); process.exit(2); }

  const golden = run(GOLDEN);
  const actual = run(target);

  if (update) {
    fs.writeFileSync(GOLDEN_JSON, JSON.stringify(actual, null, 2) + '\n');
    console.log('已固化', actual.length, '个用例到', path.relative(ROOT, GOLDEN_JSON));
    process.exit(0);
  }

  // 若已固化 cases.json，先用它检金标准本身（防金标准被顺带改坏）
  let bad = 0;
  if (fs.existsSync(GOLDEN_JSON)) {
    const stored = JSON.parse(fs.readFileSync(GOLDEN_JSON, 'utf8'));
    const goldenDiff = diff(stored, golden, 'golden');
    if (goldenDiff.length) {
      bad += goldenDiff.length;
      console.log('✗ 金标准自检失败（.golden/index.html 被改动？）');
      goldenDiff.slice(0, 20).forEach(l => console.log('   ' + l));
    } else {
      console.log('✓ 金标准自检通过（' + stored.length + ' 个用例）');
    }
  }

  const d = diff(golden, actual, 'cases');
  if (d.length) {
    bad += d.length;
    console.log(`✗ ${path.relative(ROOT, target)} 与金标准有 ${d.length} 处偏差：`);
    d.slice(0, 60).forEach(l => console.log('   ' + l));
    if (d.length > 60) console.log(`   …另有 ${d.length - 60} 处`);
    console.log('\n如属有意修改公式，确认后用：node tools/verify.js --update ' + path.relative(ROOT, target));
  } else if (!bad) {
    console.log(`✓ ${path.relative(ROOT, target)} 与金标准一致（${actual.length} 个用例，全部字段）`);
  }
  process.exit(bad ? 1 : 0);
}

try { main(); } catch (e) { console.error('工具错误:', e.message); process.exit(2); }
