/* ============================================================
 * 手机填写模式 —— 带箭头的巡游弹窗
 *
 * 行为：
 *   1. 页面打开后自动从第一个可填格子开始，弹窗贴近该格子，
 *      有一个箭头指向正在填的位置（按左右空间自动决定箭头在左还是右）
 *   2. 点选项 / 自定义确定 / 跳过 后，自动移动到下一个可填位置
 *   3. 弹窗左上角「←」返回上一个刚填过的位置
 *
 * 铁律：本文件不含任何计算公式。写回目标永远是页面原有的输入框，
 *       触发它自己的 change，由页面原有 calc() 重算。
 * ============================================================ */
(function () {
  'use strict';

  // ---------- 每个字段的 3 个常用值 ----------
  var PRESET = {
    rate:     { title: { zh:'汇率', th:'อัตราแลกเปลี่ยน', en:'Exchange rate', vi:'Tỷ giá' }, unit:'THB→CNY', opts:['4.20', '4.50', '4.85'] },
    qty:      { title: { zh:'件数', th:'จำนวน', en:'Quantity', vi:'Số lượng' }, unit:'', opts:['10', '20', '50'] },
    wt:       { title: { zh:'单件净重', th:'น้ำหนักสุทธิ', en:'Net weight / box', vi:'TL / kiện' }, unit:'KG', opts:['8', '10', '12'] },
    price:    { title: { zh:'收果价', th:'ราคารับผลไม้', en:'Fruit price', vi:'Giá thu mua' }, unit:'฿/KG', opts:['70', '100', '120'] },
    actualWt: { title: { zh:'国内实际净重', th:'น้ำหนักจริงในจีน', en:'Actual weight', vi:'TL thực tế' }, unit:'KG', opts:['8', '9', '9.5'] },
    name:     { title: { zh:'级别名称', th:'ชื่อเกรด', en:'Grade name', vi:'Tên loại' }, unit:'', opts:['AB', 'C', 'D'], text: true },
    thUnit:   { title: { zh:'费用单价', th:'ราคาต่อหน่วย', en:'Unit price', vi:'Đơn giá' }, unit:'฿', opts:['1', '2', '3'] },
    thAmount: { title: { zh:'泰国费用金额', th:'จำนวนเงิน (ไทย)', en:'Thailand fee', vi:'Chi phí TL' }, unit:'฿', opts:['1000', '3000', '5000'] },
    cnAmount: { title: { zh:'中国费用金额', th:'จำนวนเงิน (จีน)', en:'China fee', vi:'Chi phí TQ' }, unit:'¥', opts:['100', '500', '1000'] },
    sell:     { title: { zh:'中国售价', th:'ราคาขายจีน', en:'China selling price', vi:'Giá bán tại TQ' }, unit:'¥/KG', opts:['25', '35', '45'] },
    sellBox:  { title: { zh:'整箱售价', th:'ราคา/กล่อง (จีน)', en:'China price per box', vi:'Giá bán/kiện' }, unit:'¥/箱', opts:['300', '400', '500'] },
    sellSpec: { title: { zh:'市场规格', th:'ขนาดตลาด', en:'Market spec', vi:'Quy cách' }, unit:'如 金枕16', opts:['金枕16', '金枕17', '金枕18'], text: true },
    sellWt:   { title: { zh:'箱净重', th:'นน.สุทธิ/กล่อง', en:'Box net weight', vi:'TL ròng/kiện' }, unit:'KG', opts:['7.5', '8', '9'] },
    bSpec:    { title: { zh:'市场规格', th:'ขนาดตลาด', en:'Market spec', vi:'Quy cách' }, unit:'如 金枕16', opts:['金枕16', '金枕17', '金枕18'], text: true },
    bKg:      { title: { zh:'箱净重', th:'นน.สุทธิ/กล่อง', en:'Box net weight', vi:'TL ròng/kiện' }, unit:'KG', opts:['7.5', '8', '9'] },
    bBox:     { title: { zh:'整箱价', th:'ราคา/กล่อง', en:'Price per box', vi:'Giá/kiện' }, unit:'¥', opts:['380', '430', '520'] }
  };
  var UI = {
    zh: { custom:'自定义', skip:'跳过', required:'此项必填，不能跳过', back:'返回上一步', ok:'确定', tip:'点「下一个」可跳过，只填你要的' },
    th: { custom:'กำหนดเอง', skip:'ข้าม', required:'จำเป็น', back:'ย้อนกลับ', ok:'ตกลง', tip:'กดข้ามเพื่อเว้นช่องนี้' },
    en: { custom:'Custom', skip:'Skip', required:'Required', back:'Back', ok:'OK', tip:'Skip any field you do not need' },
    vi: { custom:'Tự nhập', skip:'Bỏ qua', required:'Bắt buộc', back:'Quay lại', ok:'OK', tip:'Bỏ qua ô bạn không cần điền' }
  };

  var CSS = [
    /* 遮罩：压暗背景表格，突出弹窗 */
    '.wz-mask{position:fixed;inset:0;z-index:2147482990;background:rgba(10,20,36,.34);',
    '  -webkit-backdrop-filter:blur(1.5px);backdrop-filter:blur(1.5px);',
    '  opacity:0;transition:opacity .18s ease;pointer-events:none}',
    '.wz-mask.on{opacity:1;pointer-events:auto}',
    /* 弹窗：白底 + 明显阴影 + 细边框，与遮罩形成层次 */
    '.wz-pop{position:fixed;left:10px;top:10px;z-index:2147483000;background:#fff;',
    '  border-radius:12px;border:1px solid rgba(15,76,129,.22);',
    '  box-shadow:0 24px 60px rgba(4,12,24,.52),0 4px 14px rgba(4,12,24,.26),',
    '             0 0 0 3px rgba(255,255,255,.65);',
    '  width:300px;max-width:calc(100vw - 20px);box-sizing:border-box;padding:14px;font-size:14px;display:none}',
    '.wz-pop.on{display:block}',
    '.wz-arrow{position:absolute;width:16px;height:16px;background:#fff;box-shadow:0 0 4px rgba(0,0,0,.08);transform:rotate(45deg);pointer-events:none;z-index:1}',
    '.wz-arrow.left{left:-7px;top:22px}',
    '.wz-arrow.right{right:-7px;top:22px}',
    '.wz-arrow.up{top:-8px}',
    '.wz-arrow.down{bottom:-8px}',
    '.wz-hd{display:flex;align-items:center;gap:6px;margin-bottom:6px}',
    '.wz-back{width:26px;height:26px;border-radius:2px;border:1px solid #D8DBD6;background:#F4F8FB;color:#0F4C81;font-size:14px;line-height:1;cursor:pointer;flex:0 0 auto}',
    '.wz-back:disabled{opacity:.3;cursor:default}',
    '.wz-t{font-size:14px;font-weight:700;color:#0F4C81;flex:1;line-height:1.3;white-space:normal;overflow-wrap:anywhere;padding-top:2px}',
    '.wz-x{width:26px;height:26px;border-radius:2px;border:1px solid #E4E7E2;background:#F7F7F4;color:#757575;font-size:13px;line-height:1;cursor:pointer;flex:0 0 auto}',
    '.wz-sub{font-size:11px;color:#9A9A96;margin-bottom:8px;padding-left:2px}',
    '.wz-opts{display:flex;gap:6px;margin-bottom:8px;flex-wrap:wrap}',
    '.wz-opts>button{min-width:0}',
    '.wz-opt{flex:1 1 auto;min-width:64px;padding:11px 4px;border:1.5px solid #D8DBD6;border-radius:2px;background:#F4F8FB;color:#0F4C81;font-size:17px;font-weight:700;cursor:pointer;text-align:center}',
    '.wz-opt:active{background:#0F4C81;color:#fff}',
    '.wz-row{display:flex;gap:6px}',
    '.wz-in{flex:1;min-width:0;padding:9px;font-size:16px;font-weight:700;text-align:center;border:1.5px solid #D8DBD6;border-radius:2px;outline:none;background:#FFFFFF}',
    '.wz-ok{padding:9px 12px;border:none;border-radius:2px;background:#0F4C81;color:#fff;font-size:14px;font-weight:700;cursor:pointer}',
    '.wz-skip{width:100%;margin-top:8px;padding:9px;border:1px dashed #D8DBD6;border-radius:2px;background:#fff;color:#757575;font-size:13px;cursor:pointer}',
    '.wz-pop button:focus-visible,.wz-pop input:focus-visible{outline:2px solid #0F4C81;outline-offset:2px}',
    /* 表格输入框永不接收指针事件：点击落到 td，由委托打开填写窗。
       纯 CSS 保证，不依赖 JS 执行时机（重渲染也不会漏）。 */
    '#gradeBody input,#thFeeBody input,#cnFeeBody input,#sellBody input,#sellBatchBody input{pointer-events:none !important}',
    '#gradeBody td,#thFeeBody td,#cnFeeBody td,#sellBody td,#sellBatchBody td{cursor:pointer}',
    '#exchangeRate{pointer-events:auto}',
    /* 正在填写的格子：蓝色描边（层级低于吸顶导航） */
    '.wz-focus{outline:2.5px solid #0F4C81 !important;outline-offset:1px;background:#E8F1F8 !important;position:relative;z-index:4}',
    /* 该填但还没填的格子：红色描边提示 */
    '.wz-empty{outline:2.5px solid rgba(179,38,30,.75) !important;outline-offset:1px;background:#FBEDEC !important;position:relative;z-index:3}',
    '.wz-empty.wz-focus{outline-color:#0F4C81 !important}',
    /* ===== 手机端：弹窗尽量小，避免被键盘顶掉 ===== */
    '@media(max-width:600px){',
    /* 手机：遮罩更深，弹窗白底更纯净，层次拉开 */
    '  .wz-mask{background:rgba(8,16,30,.46) !important;-webkit-backdrop-filter:blur(2px) !important;backdrop-filter:blur(2px) !important}',
    '  .wz-pop{width:auto !important;left:8px !important;right:8px !important;',
    '    padding:9px 10px !important;border-radius:12px !important;font-size:12px !important;',
    '    border:1px solid rgba(15,76,129,.24) !important;',
    '    box-shadow:0 20px 50px rgba(4,12,24,.60),0 3px 10px rgba(4,12,24,.30),',
    '               0 0 0 3px rgba(255,255,255,.72) !important}',
    '  .wz-hd{gap:4px !important;margin-bottom:3px !important}',
    '  .wz-back,.wz-x{width:22px !important;height:22px !important;font-size:12px !important}',
    '  .wz-t{font-size:12px !important;line-height:1.25 !important;padding-top:0 !important}',
    '  .wz-sub{font-size:10px !important;margin-bottom:5px !important;padding-left:0 !important;',
    '    display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}',
    '  .wz-opts{gap:4px !important;margin-bottom:5px !important}',
    '  .wz-opt{min-width:0 !important;padding:7px 2px !important;font-size:14px !important;',
    '    border-width:1px !important;border-radius:5px !important}',
    '  .wz-row{gap:4px !important}',
    '  .wz-in{padding:6px !important;font-size:15px !important;border-width:1px !important;',
    '    border-radius:5px !important;width:100% !important}',
    '  .wz-ok{padding:7px 10px !important;font-size:12px !important;border-radius:5px !important;',
    '    min-width:52px !important}',
    '  .wz-skip{margin-top:5px !important;padding:6px !important;font-size:11px !important;',
    '    border-radius:5px !important}',
    '  .wz-arrow{width:10px !important;height:10px !important}',
    '  .wz-arrow.left{left:-5px !important;top:14px !important}',
    '  .wz-arrow.right{right:-5px !important;top:14px !important}',
    '}',
    /* 手机横屏更窄的弹窗 */
    '@media(max-width:600px) and (max-height:480px){',
    '  .wz-pop{padding:6px 8px !important}',
    '  .wz-sub{display:none !important}',
    '  .wz-opt{padding:5px 2px !important;font-size:13px !important}',
    '  .wz-in{padding:5px !important;font-size:14px !important}',
    '  .wz-skip{margin-top:4px !important;padding:5px !important;font-size:10px !important}',
    '}'
  ].join('\n');

  var pop, mask = null, cur = null, history = [], pendingFirst = null;

  function lang() { return window.WIZ_LANG || 'zh'; }
  function txt(o) { return o && (o[lang()] || o.zh); }

  function injectStyle() {
    if (document.getElementById('wz-style')) return;
    var st = document.createElement('style'); st.id = 'wz-style'; st.textContent = CSS;
    document.head.appendChild(st);
  }

  // ---- 判定格子类型 ----
  function kindOf(inp) {
    if (inp.id === 'exchangeRate') return 'rate';
    if (inp.classList.contains('sell-box')) return 'sellBox';
    if (inp.classList.contains('sell')) return 'sell';
    if (inp.classList.contains('sell-wt')) return 'sellWt';
    // 先判批量区：批量区规格框也带 .spec
    if (inp.hasAttribute('data-b')) {
      if (inp.classList.contains('spec')) return 'bSpec';
      if (inp.classList.contains('sell-bkg')) return 'bKg';
      if (inp.classList.contains('sell-bbox')) return 'bBox';
      return 'bBox';
    }
    if (inp.classList.contains('spec')) return 'sellSpec';
    if (inp.classList.contains('name')) return 'name';
    if (inp.classList.contains('qty')) return 'qty';
    if (inp.classList.contains('wt')) return 'wt';
    if (inp.classList.contains('price')) return 'price';
    if (inp.classList.contains('actual-wt')) return 'actualWt';
    var tr = inp.closest ? inp.closest('tr') : null;
    if (tr && tr.parentElement) {
      if (tr.parentElement.id === 'thFeeBody') {
        var ins = tr.querySelectorAll('input');
        return ins[0] === inp ? 'thUnit' : 'thAmount';
      }
      if (tr.parentElement.id === 'cnFeeBody') return 'cnAmount';
    }
    return 'cnAmount';
  }
  // 项目名：级别名 / 费用项目名；并带上所属分组（果价 / 泰国段费用 / 中国段费用）
  var SECTION = {
    zh: { grade:'果价', th:'泰国段费用', cn:'中国段费用', sell:'中国售价反推' },
    th: { grade:'ราคาผลไม้', th:'ค่าใช้จ่ายช่วงไทย', cn:'ค่าใช้จ่ายช่วงจีน', sell:'ถอยราคารับ' },
    en: { grade:'Fruit price', th:'Thailand leg', cn:'China leg', sell:'Reverse from sale price' },
    vi: { grade:'Giá sầu riêng', th:'Chi phí chặng Thái', cn:'Chi phí chặng TQ', sell:'Suy giá mua' }
  };
  function groupOf(inp) {
    if (inp.id === 'exchangeRate') return '';
    var tr = inp.closest ? inp.closest('tr') : null;
    if (!tr || !tr.parentElement) return '';
    var id = tr.parentElement.id;
    if (id === 'gradeBody') return 'grade';
    if (id === 'thFeeBody') return 'th';
    if (id === 'cnFeeBody') return 'cn';
    if (id === 'sellBody') return 'sell';
    return '';
  }
  function rowLabel(inp) {
    var tr = inp.closest ? inp.closest('tr') : null;
    if (!tr) return '';
    // 名称现在是只读文本（.fee-name），级别名仍是 input.name
    var feeEl = tr.querySelector('.fee-name');
    if (!feeEl && tr.querySelector('input.sell, input.sell-box')) {
      var sn = tr.querySelector('.sell-name');
      return sn ? sn.textContent.trim() : '';
    }
    var nm = tr.querySelector('input.name');
    var item = feeEl ? feeEl.textContent.trim() : (nm && nm.value ? nm.value.trim() : '');
    var g = groupOf(inp);
    if (!g) return item;
    var gl = (SECTION[lang()] || SECTION.zh)[g] || '';
    if (!item) return gl;
    return gl + '-' + item;
  }

  // ---- 收集可填格子（按页面阅读顺序） ----
  /* 收集所有可填写字段。
     注意：全部输入框都是 readonly（手机上不弹系统键盘），
     所以这里不能再按 readOnly 过滤，否则一个都收集不到。 */
  function collect() {
    var list = [];
    var rate = document.getElementById('exchangeRate');
    if (rate && rate.offsetParent !== null) list.push(rate);

    Array.prototype.forEach.call(document.querySelectorAll('#gradeBody tr'), function (tr) {
      ['qty', 'wt', 'price', 'actual-wt'].forEach(function (c) {
        var i = tr.querySelector('input.' + c);
        // 折叠列（如“实际净重”）不可见，不参与巡游
        if (i && i.offsetParent !== null) list.push(i);
      });
    });

    Array.prototype.forEach.call(document.querySelectorAll('#thFeeBody tr, #cnFeeBody tr'), function (tr) {
      Array.prototype.forEach.call(tr.querySelectorAll('input'), function (i) {
        /* 自动计算出来的列（金额等）不参与填写，避免重复录入 */
        if (i.hasAttribute('data-auto')) return;
        if (i.offsetParent !== null) list.push(i);
      });
    });
    // 反推表：市场规格 → 箱净重 → 售价 → 整箱价
    // 按规格批量区：规格 → 箱净重 → 整箱价（级别下拉不参与）
    Array.prototype.forEach.call(document.querySelectorAll('#sellBatchBody tr'), function (tr) {
      ['input.spec', 'input.sell-bkg', 'input.sell-bbox'].forEach(function (sel) {
        var i = tr.querySelector(sel);
        if (i && i.offsetParent !== null) list.push(i);
      });
    });
    // 反推表：售价 → 整箱价，每级两格
    Array.prototype.forEach.call(document.querySelectorAll('#sellBody tr'), function (tr) {
      ['input.spec', 'input.sell-wt', 'input.sell', 'input.sell-box'].forEach(function (sel) {
        var i = tr.querySelector(sel);
        // 本页填写窗不靠系统键盘，输入框被设成只读也照常收集（由弹窗写回）
        if (i && i.offsetParent !== null) list.push(i);
      });
    });
    return list;
  }

  // ---- DOM ----
  function ensureDom() {
    if (pop) return;
    /* 遮罩层：压暗背景，突出弹窗 */
    mask = document.createElement('div');
    mask.className = 'wz-mask';
    /* 点遮罩关闭：若输入框有内容，先自动确认，避免用户输入丢失 */
    mask.addEventListener('click', function(){
      var inp2 = pop && pop.querySelector('.wz-in');
      var hasVal = inp2 && String(inp2.value || '').trim() !== '';
      var okBtn = pop && pop.querySelector('.wz-ok');
      if (hasVal && okBtn) { okBtn.click(); }
      else { closeAll(); }
    });
    document.body.appendChild(mask);

    pop = document.createElement('div');
    pop.className = 'wz-pop';
    pop.innerHTML = [
      '<div class="wz-arrow left"></div>',
      '<div class="wz-hd"><button class="wz-back" title="">←</button><div class="wz-t"></div><button class="wz-x" title="close">✕</button></div>',
      '<div class="wz-sub"></div>',
      '<div class="wz-opts"></div>',
      '<div class="wz-row"><input class="wz-in" type="text" inputmode="decimal"><button class="wz-ok"></button></div>',
      '<button class="wz-skip"></button>'
    ].join('');
    document.body.appendChild(pop);
    pop.querySelector('.wz-back').addEventListener('click', goBack);
    pop.querySelector('.wz-x').addEventListener('click', closeAll);
    pop.querySelector('.wz-ok').addEventListener('click', confirmValue);
    pop.querySelector('.wz-skip').addEventListener('click', skip);
    pop.querySelector('.wz-in').addEventListener('keydown', function (e) { if (e.key === 'Enter') confirmValue(); });
    pop.querySelector('.wz-in').addEventListener('focus', function () { setTimeout(function(){ if (cur) place(cur.input); }, 350); });
  }

  /* 扫描所有可填格子：空的标红，填了的恢复正常 */
  function syncEmptyMarks() {
    /* 等级表（AB/C/D）平时不改，不标红；只标费用和汇率 */
    var list = document.querySelectorAll(
      '#thFeeBody input, #cnFeeBody input, #sellBody input.sell, #exchangeRate');
    /* 顺手清掉可能残留在等级表上的红框 */
    var gradeInp = document.querySelectorAll('#gradeBody input.wz-empty');
    for (var gi = 0; gi < gradeInp.length; gi++) gradeInp[gi].classList.remove('wz-empty');
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      if (el.hasAttribute('data-auto')) { el.classList.remove('wz-empty'); continue; }
      var raw = String(el.value == null ? '' : el.value).trim();
      var n = Number(raw);
      var empty = (raw === '') || !isFinite(n) || n === 0;
      if (empty) el.classList.add('wz-empty');
      else el.classList.remove('wz-empty');
    }
  }
  window.__syncEmptyMarks = syncEmptyMarks;

  function markFocus(input) {
    /* 先清掉所有残留高亮，保证屏幕上最多只有一个红框 */
    var olds = document.querySelectorAll('.wz-focus');
    for (var oi = 0; oi < olds.length; oi++) olds[oi].classList.remove('wz-focus');
    if (input) {
      input.classList.add('wz-focus');
      try { input.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { input.scrollIntoView(); }
    }
  }

  // 定位：优先在输入框"下方"，箭头朝上指；空间不足则翻到上方
  function viewport() {
    var vv = window.visualViewport;
    return vv ? { top: vv.offsetTop, left: vv.offsetLeft, w: vv.width, h: vv.height }
              : { top: 0, left: 0, w: window.innerWidth, h: window.innerHeight };
  }
  function place(inp) {
    var r = inp.getBoundingClientRect();
    var vp = viewport();
    /* 手机：弹窗贴着可视区两侧（CSS 已设 left/right:8px），这里同步宽度 */
    var isPhone = vp.w <= 600;
    var pw = isPhone ? (vp.w - 16) : Math.min(300, vp.w - 16);
    var ph = pop.offsetHeight || (isPhone ? 150 : 230);
    var gap = 14;
    var arrow = pop.querySelector('.wz-arrow');

    // 水平：让箭头对准输入框
    var inputCenterX = r.left + r.width / 2;
    var left = inputCenterX - 30;                         // 箭头默认在距左 30px 处
    left = Math.max(vp.left + 8, Math.min(left, vp.left + vp.w - pw - 8));

    // 垂直：优先下方
    var spaceBelow = (vp.top + vp.h) - r.bottom;
    var spaceAbove = r.top - vp.top;
    var top, arrowClass;
    if (spaceBelow >= ph + gap + 4) {
      top = r.bottom + gap; arrowClass = 'up';            // 弹窗在下方，箭头朝上
    } else if (spaceAbove >= ph + gap + 4) {
      top = r.top - ph - gap; arrowClass = 'down';        // 弹窗在上方，箭头朝下
    } else {
      // 两边都不够（键盘弹起时常见）：放在可视区中间靠下，箭头朝上
      top = vp.top + vp.h - ph - 8;
      if (top < r.bottom + 4) top = Math.max(vp.top + 4, r.top - ph - gap);
      arrowClass = 'up';
    }
    if (isPhone) {
      /* 手机：固定贴在可视区底部，始终不动。
         不跟随输入框上下翻转，避免每次点击弹窗跳来跳去。 */
      var availH = vp.h - 16;
      var finalH = Math.min(pop.offsetHeight || 150, availH);
      pop.style.left = '';
      pop.style.right = '';
      pop.style.top = (vp.top + vp.h - finalH - 10) + 'px';
      pop.style.setProperty('--wz-h', finalH + 'px');
      var ar = pop.querySelector('.wz-arrow');
      if (ar) { ar.style.display = 'none'; }
      return;
    }
    pop.style.left = left + 'px';
    pop.style.top = top + 'px';

    // 箭头：贴在弹窗靠输入框那一侧，并尽量对准输入框中心
    var side = (inputCenterX < vp.left + vp.w / 2) ? 'left' : 'right';
    arrow.className = 'wz-arrow ' + arrowClass + ' ' + side;
    var ax = inputCenterX - left - 8;
    ax = Math.max(16, Math.min(ax, pw - 34));   // 留出边距，避免箭头压到左右按钮
    arrow.style.left = ax + 'px';
    arrow.style.right = 'auto';
  }

  // 键盘弹起/旋转/滚动时重新定位
  function isPhoneNow() {
    var vp = viewport();
    return vp.w <= 600;
  }
  /* 手机端弹窗固定贴底，滚动时不必重排（重排会造成抖动） */
  function placeIfNeeded(force) {
    if (!cur) return;
    if (!force && isPhoneNow()) return;
    place(cur.input);
  }
  window.addEventListener('resize', function () { placeIfNeeded(true); }, { passive: true });
  window.addEventListener('scroll', function () { placeIfNeeded(false); }, { passive: true });
  if (window.visualViewport) {
    /* 键盘弹起/收起必然改变可视区高度，需重排 */
    window.visualViewport.addEventListener('resize', function () { placeIfNeeded(true); });
    window.visualViewport.addEventListener('scroll', function () { placeIfNeeded(false); });
  }

  function show(input) {
    ensureDom();
    if (input.__wzDone === undefined) input.__wzDone = false;
    cur = { input: input, kind: kindOf(input) };
    var p = PRESET[cur.kind] || PRESET.cnAmount;
    var u = UI[lang()] || UI.zh;
    var item = rowLabel(input);          // 例如：打包费 / 榴莲AB果 / 代办费
    var fieldName = txt(p.title);        // 例如：费用单价 / 件数 / 收果价
    var head = item ? (item + ' - ' + fieldName) : fieldName;
    pop.querySelector('.wz-t').textContent = head;
    var hint = [p.unit || '', item && item !== head ? item : '', u.tip].filter(Boolean).join(' · ');
    pop.querySelector('.wz-sub').textContent = hint;
    pop.querySelector('.wz-back').disabled = history.length === 0;
    var box = pop.querySelector('.wz-opts'); box.innerHTML = '';
    p.opts.forEach(function (v) {
      var b = document.createElement('button');
      b.className = 'wz-opt'; b.type = 'button'; b.textContent = v;
      if (String(input.value) === v) b.style.borderColor = '#0F4C81';
      b.addEventListener('click', function () { setValue(v, true); });
      box.appendChild(b);
    });
    var sin = pop.querySelector('.wz-in');
    sin.value = (input.value && input.value !== '0') ? input.value : '';
    /* 文本字段（级别名）用普通键盘，数字字段用数字键盘 */
    sin.setAttribute('inputmode', p.text ? 'text' : 'decimal');
    sin.blur && sin.blur();      // 不主动弹键盘，用户点输入框再弹
    pop.querySelector('.wz-ok').textContent = u.ok;
    /* 必填项：不允许跳过 */
    var req = input.getAttribute('data-req') === '1';
    var skipBtn = pop.querySelector('.wz-skip');
    skipBtn.textContent = req ? (u.required || '此项必填') : u.skip;
    skipBtn.disabled = req;
    skipBtn.style.opacity = req ? '.5' : '1';
    skipBtn.style.cursor = req ? 'not-allowed' : 'pointer';
    skipBtn.style.borderStyle = req ? 'solid' : 'dashed';
    /* 标题加红色星号 */
    var tEl = pop.querySelector('.wz-t');
    if (tEl && req && tEl.textContent.indexOf('*') < 0) tEl.textContent += ' *';
    markFocus(input);
    pop.classList.add('on');
    if (mask) mask.classList.add('on');
    // 先显示再定位，确保拿到真实宽度
    place(input);
    requestAnimationFrame(function () { place(input); });
  }

  function setValue(v, advance) {
    if (!cur) return;
    var inp = cur.input;
    inp.value = v;
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    inp.dispatchEvent(new Event('change', { bubbles: true }));   // 页面原有逻辑重算
    if (advance !== false) next();
  }
  function confirmValue() {
    var v = pop.querySelector('.wz-in').value;
    if (v === '') { skip(); return; }
    setValue(v, true);
  }
  function skip() { next(); }
  function closeAll() {
    if (cur && cur.input) cur.input.classList.remove('wz-focus');
    if (pop) pop.classList.remove('on');
    if (mask) mask.classList.remove('on');
    cur = null;
    history = [];
    pendingFirst = null;
  }
  function goBack() {
    if (!history.length) return;
    var prev = history.pop();
    show(prev);
  }

  function next() {
    var list = collect();
    var i = cur ? list.indexOf(cur.input) : -1;
    history.push(cur ? cur.input : null);
    var found = null;
    for (var k = i + 1; k < list.length; k++) { found = list[k]; break; }
    if (!found) {
      // 走到末尾：收起弹窗，取消高亮
      if (cur && cur.input) cur.input.classList.remove('wz-focus');
      pop.classList.remove('on'); if (mask) mask.classList.remove('on'); cur = null;
      return;
    }
    show(found);
  }

  // ---- 点击任意格子也可直接弹出（含返回历史） ----
  function bindClicks() {
    /* 统一策略：表格里所有输入框都不弹系统键盘，
       点击任意格子 → 在屏幕下方弹出填写窗口。 */
    Array.prototype.forEach.call(document.querySelectorAll('#gradeBody input, #thFeeBody input, #cnFeeBody input, #sellBody input, #sellBatchBody input, #exchangeRate'), function (inp) {
      var isRate = (inp.id === 'exchangeRate');

      function openWizard() {
        if (inp.offsetParent === null) return;      // 折叠列不弹
        if (cur && cur.input === inp) return;
        if (cur) history.push(cur.input);
        if (pendingFirst === inp) { pendingFirst.classList.remove('wz-focus'); pendingFirst = null; }
        try { inp.blur(); } catch (_) {}
        show(inp);
      }

      /* 阻止键盘：只读 + 不参与焦点 + 不接收指针事件 */
      if (!inp.readOnly) inp.readOnly = true;
      inp.setAttribute('readonly', '');
      inp.setAttribute('tabindex', '-1');
      inp.setAttribute('inputmode', 'none');
      inp.setAttribute('autocomplete', 'off');
      inp.style.cursor = 'pointer';

      if (isRate) {
        /* 汇率框：父层含「取实时汇率」按钮，不能挂父层，自身可点 */
        inp.style.pointerEvents = 'auto';
        if (!inp.__wzBound) {
          inp.__wzBound = true;
          inp.addEventListener('click', openWizard);
          inp.addEventListener('mousedown', function (e) { e.preventDefault(); }, { passive: false });
          inp.addEventListener('focus', function () { try { inp.blur(); } catch (_) {} openWizard(); });
        }
        return;
      }

      /* 表格输入框：自身不接收事件，由 td 承接点击 */
      inp.style.pointerEvents = 'none';
      var host = inp.closest('td') || inp.parentNode;
      if (!host) return;

      if (!host.__wzHost) {
        host.__wzHost = true;
        host.style.cursor = 'pointer';
        host.addEventListener('click', function () {
          var target = host.querySelector('input');
          if (!target || target.offsetParent === null) return;
          if (cur && cur.input === target) return;
          if (cur) history.push(cur.input);
          if (pendingFirst === target) { pendingFirst.classList.remove('wz-focus'); pendingFirst = null; }
          show(target);
        });
      }

      /* 兜底：若仍获得焦点，立即失焦并开窗 */
      if (!inp.__wzFocus) {
        inp.__wzFocus = true;
        inp.addEventListener('focus', function () { try { inp.blur(); } catch (_) {} openWizard(); });
      }
    });
  }

  /* 事件委托：无论表格何时重渲染，点击都能弹窗（不依赖定时绑定） */
  function bindDelegation() {
    var SEL = '#gradeBody input, #thFeeBody input, #cnFeeBody input, #sellBody input, #sellBatchBody input, #exchangeRate';

    function targetInput(node) {
      if (!node || node.nodeType !== 1) return null;
      if (node.matches && node.matches(SEL)) return node;
      var td = node.closest ? node.closest('td') : null;
      if (td) { var i = td.querySelector('input'); if (i) return i; }
      return null;
    }

    function handle(ev) {
      /* 弹窗内部不拦截 */
      if (pop && pop.contains(ev.target)) return;
      var inp = targetInput(ev.target);
      if (!inp) return;
      if (inp.offsetParent === null) return;
      ev.preventDefault();
      ev.stopPropagation();
      try { inp.blur(); } catch (_) {}
      if (cur && cur.input === inp) return;
      if (cur) history.push(cur.input);
      if (pendingFirst === inp) { pendingFirst.classList.remove('wz-focus'); pendingFirst = null; }
      show(inp);
    }

    /* 捕获阶段拦截，早于页面自身处理 */
    document.addEventListener('click', handle, true);

    /* 万一仍聚焦，立即失焦 */
    document.addEventListener('focusin', function (ev) {
      if (pop && pop.contains(ev.target)) return;
      var inp = targetInput(ev.target);
      if (!inp) return;
      try { inp.blur(); } catch (_) {}
    }, true);
  }

  function boot() {
    injectStyle();
    bindDelegation();
    bindClicks();

    /* 空值提示：输入变化 / 表格重渲染后自动刷新 */
    syncEmptyMarks();
    document.addEventListener('input', syncEmptyMarks, true);
    document.addEventListener('change', syncEmptyMarks, true);
    setInterval(syncEmptyMarks, 900);
    /* 只做绑定巡检，不再周期性重新 place()（会造成弹窗抖动）。
       位置仅在：弹窗显示时、窗口尺寸变化时、键盘弹起时更新。 */
    setInterval(function () { bindClicks(); }, 1200);
    // 打开时只高亮第一个可填格子并给出指引，不遮挡表格
    setTimeout(function () {
      var list = collect();
      if (!list.length) return;
      var first = list[0];
      first.classList.add('wz-focus');
      try { first.scrollIntoView({ block: 'center' }); } catch (e) {}
      pendingFirst = first;
      /* 提示性高亮，几秒后自动取消，避免一直挂着红框 */
      setTimeout(function () {
        if (pendingFirst === first && !(cur && cur.input === first)) {
          first.classList.remove('wz-focus');
          pendingFirst = null;
        }
      }, 3500);
    }, 600);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  // 语言切换后重画当前弹窗
  window.addEventListener('langchange', function () { if (cur) show(cur.input); });
  // 折叠列展开/收起后，若当前停在隐藏格子上则自动跳过
  document.addEventListener('click', function (e) {
    if (e.target && e.target.id === 'extraToggle') {
      setTimeout(function () {
        if (cur && cur.input && cur.input.offsetParent === null) next();
      }, 60);
    }
  });

  window.wizard = {
    open: function (i) { var l = collect(); if (l.length) show(l[i || 0]); },
    close: function () { if (cur && cur.input) cur.input.classList.remove('wz-focus'); pop && pop.classList.remove('on'); if (mask) mask.classList.remove('on'); cur = null; },
    collect: collect
  };
})();
