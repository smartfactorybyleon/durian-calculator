/**
 * durian 天气页 —— TMD（泰国气象局）跨域代理 + 数据整形
 *
 * 为什么不是简单的透传：
 *   TMD 的 Weather3HoursByAgro 接口返回的是 XML，而天气页按 JSON 解析；
 *   这里的做法是「抓 XML → 解析 → 输出与页面约定一致的 JSON」，
 *   页面不用改动解析逻辑，同时密钥也不用暴露在浏览器的代理地址里。
 *
 * 输出（页面 fetchTMD 期望的结构）：
 *   { "StationObservation": [ {
 *       "StationName": "...", "Province": "...",
 *       "latitude": 12.5, "longitude": 102.17,
 *       "Observation": [ {
 *          "DateTime": "2026-11-30T19:00:00",
 *          "Temperature": 27.0, "Rain": 0, "WindSpeed": 2.1,
 *          "RelativeHumidity": 89
 *       } ]
 *   } ], "updated": "..." }
 *
 * 部署（本机已用 wrangler 完成，无需手动）：
 *   1. Cloudflare 控制台 → Workers & Pages → Create → Worker → 粘贴本文件 → Deploy。
 *   2. Settings → Variables 里加（加密变量更佳）：
 *        TMD_UID   = 你的 uid
 *        TMD_UKEY  = 你的 ukey
 *      （可选）PROXY_TOKEN = 一串随机字符，防止别人白用你的代理。
 *   3. 天气页「⚙ 配置 / 密钥 → 代理地址」填  https://<你的>.workers.dev/
 *      （Worker 会自己识别路径，不依赖 ?u= 参数）
 *
 * 路由：
 *   GET /tmd                 → 解析后的 JSON（页面用这个）
 *   GET /tmd?raw=1           → 原始 XML（调试用，仍然是跨域开放）
 *   GET /?u=<encoded url>    → 通用白名单代理（保留，供别的数据源使用）
 */

const TMD_URL = 'https://data.tmd.go.th/api/Weather3HoursByAgro/v1/';

// 通用透传模式的白名单
const ALLOWED_HOSTS = [
  'data.tmd.go.th',
  'api.tmd.go.th',
  'api.globmaps.com',
  'archive-api.open-meteo.com',
  'api.open-meteo.com'
];

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-API-Key',
  'Access-Control-Max-Age': '86400'
};

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (request.method !== 'GET' && request.method !== 'POST') return json({ error: 'method not allowed' }, 405);

    const here = new URL(request.url);
    const path = here.pathname.replace(/\/+$/, '');

    // 可选 token：设了 PROXY_TOKEN 才校验
    if (env.PROXY_TOKEN && here.searchParams.get('t') !== env.PROXY_TOKEN) {
      return json({ error: 'bad token', hint: '在代理地址后加 &t=TOKEN' }, 403);
    }

    if (path === '/tmd' || here.searchParams.has('u') === false) {
      // 根路径也默认走 TMD，方便直接把 https://xxx.workers.dev/ 填进页面
    }
    if (path === '/tmd' || path === '' || path === '/') {
      return tmd(here, env);
    }
    if (here.searchParams.has('u')) return passthrough(here);
    return json({ error: 'not found', routes: ['/tmd', '/tmd?raw=1', '/?u=<encoded url>'] }, 404);
  }
};

// ---------------- TMD：抓 XML → 解析 → 输出约定 JSON ----------------
async function tmd(here, env) {
  const uid = here.searchParams.get('uid') || env.TMD_UID;
  const ukey = here.searchParams.get('ukey') || env.TMD_UKEY;
  if (!uid || !ukey) return json({ error: 'TMD_UID / TMD_UKEY 未配置' }, 500);

  const url = `${TMD_URL}?uid=${encodeURIComponent(uid)}&ukey=${encodeURIComponent(ukey)}`;
  let res, xml;
  try {
    res = await fetch(url, {
      headers: { 'User-Agent': 'durian-weather-proxy/1.0', 'Accept': 'application/xml,text/xml,*/*' },
      cf: { cacheTtl: 600, cacheEverything: true }   // TMD 每 3 小时更新，缓存 10 分钟足够
    });
    xml = await res.text();
  } catch (e) {
    return json({ error: 'TMD 上游请求失败', detail: String(e) }, 502);
  }
  if (/Authentication fail/i.test(xml)) {
    return json({ error: 'TMD 认证失败：uid / ukey 不对', upstream: xml.slice(0, 80) }, 401);
  }
  if (here.searchParams.get('raw') === '1') {
    return new Response(xml, { status: 200, headers: { ...CORS, 'Content-Type': 'text/xml; charset=utf-8' } });
  }

  const stations = [];
  // 用正则逐站解析：Worker 里没有 DOMParser，正则足够稳（结构固定）
  const stRe = /<Station>([\s\S]*?)<\/Station>/g;
  let m;
  while ((m = stRe.exec(xml))) {
    const block = m[1];
    const name = tag(block, 'StationNameEnglish');
    const lat = Number(tag(block, 'Latitude'));
    const lng = Number(tag(block, 'Longitude'));
    if (!name || !isFinite(lat) || !isFinite(lng)) continue;

    const obs = [];
    const obRe = /<Observation>([\s\S]*?)<\/Observation>/g;
    let o;
    while ((o = obRe.exec(block))) {
      const b = o[1];
      obs.push({
        DateTime: isoDate(tag(b, 'DateTime')),
        Temperature: num(tag(b, 'AirTemperature')),
        Rain: num(tag(b, 'Rainfall')),
        Rain24Hr: num(tag(b, 'Rainfall24Hr')),
        WindSpeed: num(tag(b, 'WindSpeed')),
        RelativeHumidity: num(tag(b, 'RelativeHumidity'))
      });
    }
    stations.push({
      StationName: name,
      Province: decodeThai(tag(block, 'Province')),
      latitude: lat,
      longitude: lng,
      Observation: obs
    });
  }

  if (!stations.length) return json({ error: 'TMD 返回里没有站点', upstream: xml.slice(0, 120) }, 502);

  return new Response(JSON.stringify({
    StationObservation: stations,
    updated: new Date().toISOString().slice(0, 19) + 'Z',
    source: 'Thai Meteorological Department (data.tmd.go.th)'
  }), {
    status: 200,
    headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=300' }
  });
}

// ---------------- 通用白名单透传（保留给其它数据源） ----------------
async function passthrough(here) {
  const target = here.searchParams.get('u') || here.searchParams.get('target') || here.searchParams.get('url');
  let url;
  try { url = new URL(target); } catch (e) { return json({ error: 'invalid url' }, 400); }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return json({ error: 'bad protocol' }, 400);
  if (ALLOWED_HOSTS.length && !ALLOWED_HOSTS.includes(url.hostname)) {
    return json({ error: 'host not allowed: ' + url.hostname }, 403);
  }
  const headers = { 'User-Agent': 'durian-weather-proxy/1.0', 'Accept': 'application/json, text/plain, */*' };
  const h = here.searchParams.get('h');
  if (h) { const i = h.indexOf('|'); if (i > 0) headers[h.slice(0, i)] = h.slice(i + 1); }

  const upstream = await fetch(url.toString(), { headers, redirect: 'follow' });
  const out = new Headers(upstream.headers);
  for (const [k, v] of Object.entries(CORS)) out.set(k, v);
  out.delete('set-cookie');
  out.set('Cache-Control', 'no-store');
  return new Response(upstream.body, { status: upstream.status, headers: out });
}

// ---------------- 小工具 ----------------
function tag(block, name) {
  const m = new RegExp('<' + name + '(?:\\s[^>]*)?>([\\s\\S]*?)</' + name + '>').exec(block);
  return m ? m[1].trim() : '';
}
function num(s) { const v = parseFloat(s); return isFinite(v) ? v : null; }
function isoDate(s) {
  // TMD：11/30/2026 19:00:00 → 2026-11-30T19:00:00（页面按字符串比较，ISO 才能正确比较）
  const m = /(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})/.exec(s || '');
  if (!m) return s;
  const p = (x) => String(x).padStart(2, '0');
  return `${m[3]}-${p(m[1])}-${p(m[2])}T${p(m[4])}:${m[5]}:00`;
}
function decodeThai(s) {
  // TMD 把泰文写成 &#xE19; 这类字符引用，还原成可读泰文
  return (s || '').replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
                 .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(parseInt(d, 10)));
}
function json(obj, status) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' }
  });
}
