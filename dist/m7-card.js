/* ============================================================
   问界 M7 · Home Assistant 自定义卡片（单文件）
   - 只保留车辆 3D 舞台：续航 / 投影标签 / 信息条 / 快捷控制 / 视角切换
   - 通过卡片配置 entities.* 关联 HA 实体（见 README.md）
   - 依赖同目录：vendor-three.js、m7-card.css、AITO_M7_blue.glb（移动端卡片用 AITO_M7_mobile.glb）
   ============================================================ */
(function () {
  'use strict';

  var CARD_VERSION = '1.2.0';
  // 卡片资源目录：优先取当前脚本 URL；HA 以 ES Module 方式加载时没有 currentScript，
  // 回退到扫描 script 标签，最后回退到默认安装路径 /local/m7-car-card/（可用配置 base_url 覆盖）
  // 同时记录入口脚本的查询串（如 HACS 的 ?hacstag=...），附加到同目录子资源上避免升级后命中旧缓存
  var ASSET = (function () {
    try {
      var src = '';
      if (document.currentScript && document.currentScript.src) {
        src = document.currentScript.src;
      } else {
        var ss = document.querySelectorAll('script[src]');
        for (var i = ss.length - 1; i >= 0; i--) {
          if (/m7-card\.js/.test(ss[i].src)) { src = ss[i].src; break; }
        }
      }
      if (src) {
        var u = new URL(src);
        return { base: new URL('.', u.href).href, tag: u.search || '' };
      }
    } catch (e) { /* noop */ }
    return { base: '/local/m7-car-card/', tag: '' };
  })();
  var BASE = ASSET.base;

  function resolveBase(cfg) {
    var b = (cfg && cfg.base_url) ? String(cfg.base_url) : BASE;
    return b.replace(/[?#].*$/, '').replace(/\/?$/, '/');
  }

  function resolveTag(cfg) {
    var raw = (cfg && cfg.base_url) ? String(cfg.base_url) : '';
    if (raw) {
      var q = raw.match(/\?[^#]*/);
      return q ? q[0] : '';
    }
    return ASSET.tag;
  }

  function asset(cfg, file) {
    return cfg._base + file + (cfg._tag || '');
  }

  // ---------- 投影标签隐藏偏好（localStorage 记忆，桌面/移动端卡片共用） ----------
  var HIDE_TAG_TYPES = ['tire', 'charge', 'temp'];
  var HIDE_TAG_KEY = 'm7-card:hidden-tags';
  var hiddenTags = {};
  var hiddenTagSubs = [];
  function readHiddenTags() {
    hiddenTags = {};
    try {
      var arr = JSON.parse(window.localStorage.getItem(HIDE_TAG_KEY) || '[]');
      if (arr && arr.length) {
        for (var i = 0; i < arr.length; i++) {
          if (HIDE_TAG_TYPES.indexOf(arr[i]) >= 0) hiddenTags[arr[i]] = true;
        }
      }
    } catch (e) { hiddenTags = {}; }
  }
  readHiddenTags();
  function writeHiddenTags() {
    var out = [];
    for (var i = 0; i < HIDE_TAG_TYPES.length; i++) if (hiddenTags[HIDE_TAG_TYPES[i]]) out.push(HIDE_TAG_TYPES[i]);
    try { window.localStorage.setItem(HIDE_TAG_KEY, JSON.stringify(out)); } catch (e) { /* noop */ }
  }
  function setHiddenTag(type, hide) {
    if (HIDE_TAG_TYPES.indexOf(type) < 0) return;
    if (hide) hiddenTags[type] = true; else delete hiddenTags[type];
    writeHiddenTags();
    for (var i = 0; i < hiddenTagSubs.length; i++) hiddenTagSubs[i]();
  }
  if (window.addEventListener) {
    window.addEventListener('storage', function (e) {
      if (e.key !== HIDE_TAG_KEY) return;
      readHiddenTags();
      for (var i = 0; i < hiddenTagSubs.length; i++) hiddenTagSubs[i]();
    });
  }

  // ---------- 默认配置 ----------
  var DEFAULTS = {
    model_url: '',
    base_url: '',
    height: 480,
    entities: {
      online: '', moving: '', odo: '', last_seen: '', cabin_temp: '',
      range_total: '', range_ev: '', range_fuel: '', battery_pct: '', fuel_pct: '',
      tp_fl: '', tp_fr: '', tp_rl: '', tp_rr: '',
      chg_state: '', chg_amp: '', chg_volt: '', chg_kw: '', chg_eta: '',
      prepare: '', sentry: '', ac_on: '', ac_set: ''
    },
    // 状态值映射：HA 原始值 → 卡片显示值
    mapping: { moving: {}, chg_state: {} },
    // 可选的 HA 服务调用（不配置则按钮仅做本地演示切换）
    services: {},
    // 演示数据（实体为空或未连接 HA 时显示）
    demo: {
      online: true, moving: '准备中', odoKm: 26820.0, lastSeen: '1 小时前', cabinTempC: 12.5,
      rangeTotalKm: 265.0, fuelPct: 42, batteryPct: 46, rangeFuelKm: 482.0, rangeEvKm: 91.0,
      chgAmp: 0.0, chgVolt: 0, chgKw: 0.0, chgState: '未充电', chgEtaMin: 0,
      tpFl: 2.6, tpFr: 2.5, tpRl: 2.6, tpRr: 2.6,
      sentry: false, prepare: false, acOn: false, acSetC: 20.0
    }
  };

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function mergeCfg(cfg) {
    var out = clone(DEFAULTS);
    if (!cfg) return out;
    if (cfg.model_url) out.model_url = cfg.model_url;
    if (cfg.base_url) out.base_url = cfg.base_url;
    if (typeof cfg.height === 'number' && cfg.height > 0) out.height = cfg.height;
    if (cfg.entities) { for (var k in cfg.entities) if (out.entities.hasOwnProperty(k)) out.entities[k] = cfg.entities[k]; }
    if (cfg.mapping) {
      for (var m in cfg.mapping) { if (out.mapping[m]) { for (var x in cfg.mapping[m]) out.mapping[m][x] = cfg.mapping[m][x]; } else out.mapping[m] = cfg.mapping[m]; }
    }
    if (cfg.services) out.services = cfg.services;
    if (cfg.demo) { for (var d in cfg.demo) if (out.demo.hasOwnProperty(d)) out.demo[d] = cfg.demo[d]; }
    return out;
  }

  // ---------- 样式（注入到每个 shadow root，保证封装） ----------
  function ensureVendor(cfg) {
    if (window.__THREE || document.querySelector('script[data-m7-vendor]')) return;
    var vs = document.createElement('script');
    vs.src = asset(cfg, 'vendor-three.js');
    vs.setAttribute('data-m7-vendor', '1');
    document.head.appendChild(vs);
  }

  var ICONS = '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>'
    + '<symbol id="i-online" viewBox="0 0 24 24"><rect x="4" y="3.5" width="16" height="17" rx="2.5"/><path d="M9 17.5h6"/><path d="M9 8.5l2 2 4-4"/></symbol>'
    + '<symbol id="i-move" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M15.5 8.5l-1.8 4.4-4.4 1.8 1.8-4.4z"/></symbol>'
    + '<symbol id="i-temp" viewBox="0 0 24 24"><path d="M10 13.6V5.5a2 2 0 1 1 4 0v8.1a3.6 3.6 0 1 1-4 0z"/><path d="M12 10v6.4"/></symbol>'
    + '<symbol id="i-clock" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></symbol>'
    + '<symbol id="i-odo" viewBox="0 0 24 24"><path d="M4 15a8 8 0 1 1 16 0"/><path d="M12 15l3.5-4"/><circle cx="12" cy="15" r="1.2"/><path d="M4.5 19h15"/></symbol>'
    + '<symbol id="i-sentry" viewBox="0 0 24 24"><path d="M12 3.5l7 2.6v5.2c0 4.3-2.9 7.7-7 9.2-4.1-1.5-7-4.9-7-9.2V6.1z"/><circle cx="12" cy="11.2" r="2.2"/></symbol>'
    + '<symbol id="i-key" viewBox="0 0 24 24"><rect x="3.5" y="6" width="17" height="12" rx="3"/><circle cx="8" cy="12" r="1.7"/><path d="M11.5 10h6M11.5 14h4"/></symbol>'
    + '<symbol id="i-current" viewBox="0 0 24 24"><path d="M4 12h4l2-5 4 10 2-5h4"/></symbol>'
    + '<symbol id="i-charge" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12.6 7.5l-3.8 5.6h3.2l-.7 3.9 3.7-5.6h-3.1z"/></symbol>'
    + '<symbol id="i-hourglass" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.8v4.4l2.6 2"/></symbol>'
    + '<symbol id="i-ac" viewBox="0 0 24 24"><path d="M12 4v16M5.1 8l13.8 8M18.9 8L5.1 16"/><path d="M10 5.6L12 4l2 1.6M10 18.4L12 20l2-1.6"/></symbol>'
    + '<symbol id="i-tire" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3.4"/><path d="M12 3.5v5.1M12 15.4v5.1M3.5 12h5.1M15.4 12h5.1"/></symbol>'
    + '<symbol id="i-reset" viewBox="0 0 24 24"><path d="M4.5 12a7.5 7.5 0 1 0 2.3-5.4"/><path d="M4.5 4.5v4h4"/></symbol>'
    + '<symbol id="i-spin" viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.4-5.7"/><path d="M20 4v4.5h-4.5"/></symbol>'
    + '<symbol id="i-tags" viewBox="0 0 24 24"><path d="M20.2 12.9l-7.6 7.6a1.4 1.4 0 0 1-2 0L4 13.9V4.5h9.4l6.8 6.8a1.1 1.1 0 0 1 0 1.6z"/><circle cx="8.4" cy="8.9" r="1.15"/></symbol>'
    + '</defs></svg>';

  // ---------- 卡片模板（只含 3D 舞台） ----------
  var TEMPLATE = ICONS + ''
    + '<div class="m7card">'
    + '  <canvas id="car-canvas" class="m7-canvas" tabindex="0" aria-label="问界 M7 3D 模型，可拖动旋转"></canvas>'
    + '  <div class="car-orbit" id="car-orbit" aria-hidden="true"></div>'
    + '  <div class="stage-hud">'
    + '    <div class="range-head"><span class="range-num" id="v-sum">265</span><span class="range-side"><span class="sum-tag">SUM</span><span class="range-km">km</span></span></div>'
    + '    <div class="range-bars">'
    + '      <div class="rb"><div class="rb-top"><span class="rb-label">电量</span><b id="v-ev-km">91km</b></div><div class="rb-track"><i class="rb-fill ev" id="bar-ev" style="width:46%"></i></div></div>'
    + '      <div class="rb"><div class="rb-top"><span class="rb-label">燃油</span><b id="v-fuel-km">482km</b></div><div class="rb-track"><i class="rb-fill fuel" id="bar-fuel" style="width:42%"></i></div></div>'
    + '    </div>'
    + '  </div>'
    + '  <div class="car-tools">'
    + '    <button type="button" class="icon-btn" id="car-spin" aria-pressed="false" title="自动旋转"><svg class="ico"><use href="#i-spin"/></svg></button>'
    + '    <button type="button" class="icon-btn" id="car-reset" title="重置视角"><svg class="ico"><use href="#i-reset"/></svg></button>'
    + '  </div>'
    + '  <button type="button" class="icon-btn car-tagbtn" id="car-taghide" aria-expanded="false" aria-controls="tag-pop" data-active="0" title="隐藏标签" aria-label="隐藏标签"><svg class="ico"><use href="#i-tags"/></svg></button>'
    + '  <div class="tag-pop" id="tag-pop" role="group" aria-label="选择要隐藏的标签">'
    + '    <div class="tag-pop-h">隐藏标签</div>'
    + '    <button type="button" class="tag-opt" data-tag-opt="tire" aria-pressed="false"><span class="tag-box" aria-hidden="true"></span><svg class="ico"><use href="#i-tire"/></svg><span>胎压</span></button>'
    + '    <button type="button" class="tag-opt" data-tag-opt="charge" aria-pressed="false"><span class="tag-box" aria-hidden="true"></span><svg class="ico"><use href="#i-charge"/></svg><span>充电</span></button>'
    + '    <button type="button" class="tag-opt" data-tag-opt="temp" aria-pressed="false"><span class="tag-box" aria-hidden="true"></span><svg class="ico"><use href="#i-temp"/></svg><span>温度</span></button>'
    + '  </div>'
    + '  <div class="stage-tags" id="stage-tags" aria-hidden="true">'
    + '    <div class="stag tire" data-tag-type="tire" data-anchor="-1.455,0.46,1.00" data-normal="0,0,1" data-pos="side"><span class="dot"></span><span class="lead" style="width:20px"></span><span class="pill"><svg class="ico"><use href="#i-tire"/></svg><span class="k">左前胎压</span><span class="v" id="v-tp-fl">2.60 bar</span></span></div>'
    + '    <div class="stag tire" data-tag-type="tire" data-anchor="-1.455,0.46,-1.00" data-normal="0,0,-1" data-pos="side"><span class="dot"></span><span class="lead" style="width:20px"></span><span class="pill"><svg class="ico"><use href="#i-tire"/></svg><span class="k">右前胎压</span><span class="v" id="v-tp-fr">2.50 bar</span></span></div>'
    + '    <div class="stag tire" data-tag-type="tire" data-anchor="1.367,0.46,1.00" data-normal="0,0,1" data-pos="side"><span class="dot"></span><span class="lead" style="width:20px"></span><span class="pill"><svg class="ico"><use href="#i-tire"/></svg><span class="k">左后胎压</span><span class="v" id="v-tp-rl">2.60 bar</span></span></div>'
    + '    <div class="stag tire" data-tag-type="tire" data-anchor="1.367,0.46,-1.00" data-normal="0,0,-1" data-pos="side"><span class="dot"></span><span class="lead" style="width:20px"></span><span class="pill"><svg class="ico"><use href="#i-tire"/></svg><span class="k">右后胎压</span><span class="v" id="v-tp-rr">2.60 bar</span></span></div>'
    + '    <div class="stag" data-tag-type="temp" data-always="1" data-anchor="0.18,1.72,0.0" data-normal="0,1,0" data-pos="above"><span class="dot"></span><span class="lead" style="height:24px"></span><span class="pill"><svg class="ico"><use href="#i-temp"/></svg><span class="k">车内 / 设定</span><span class="v"><span id="v-cabin-temp">12.5 °C</span> / <span id="v-ac-set">20.0 °C</span></span></span></div>'
    + '    <div class="stag off" id="tag-charge" data-tag-type="charge" data-anchor="1.578,1.048,0.921" data-normal="0.06,0.31,0.95" data-pos="side" data-top-drop="28"><span class="dot"></span><span class="lead" style="width:22px"></span><span class="pill"><svg class="ico"><use href="#i-charge"/></svg><span class="v" id="tag-chg-state">未充电</span><span class="vsep" aria-hidden="true"></span><span class="v chg-val"><svg class="ico ico-mini"><use href="#i-current"/></svg><span id="tag-chg-amp">0.00 A</span></span><span class="vsep" aria-hidden="true"></span><span class="v chg-val"><svg class="ico ico-mini"><use href="#i-hourglass"/></svg><span id="tag-chg-eta">0 分钟</span></span></span></div>'
    + '  </div>'
    + '  <div class="stage-foot">'
    + '    <span class="foot-item"><svg class="ico"><use href="#i-odo"/></svg>总里程 <b id="v-odo">26,820.00 km</b></span>'
    + '    <button type="button" class="foot-item foot-btn" id="btn-moving" data-moving="准备中" title="点击切换移动状态：驻车 / 准备中 / 行驶"><svg class="ico"><use href="#i-move"/></svg>移动状态 <b id="v-moving">准备中</b></button>'
    + '    <span class="foot-item"><svg class="ico"><use href="#i-online"/></svg>车辆在线 <b id="v-online">已打开</b></span>'
    + '    <span class="foot-item"><svg class="ico"><use href="#i-clock"/></svg>最后在线 <b id="v-lastseen">1 小时前</b></span>'
    + '  </div>'
    + '  <div class="stage-ctrl" aria-label="快捷控制">'
    + '    <button type="button" class="foot-item foot-ctrl" id="btn-foot-prepare" aria-pressed="false"><svg class="ico"><use href="#i-key"/></svg>一键备车 <b id="v-foot-prepare">关闭</b></button>'
    + '    <button type="button" class="foot-item foot-ctrl" id="btn-foot-sentry" aria-pressed="false"><svg class="ico"><use href="#i-sentry"/></svg>哨兵模式 <b id="v-foot-sentry">关闭</b></button>'
    + '    <button type="button" class="foot-item foot-ctrl" id="btn-foot-ac" aria-pressed="false"><svg class="ico"><use href="#i-ac"/></svg>空调开关 <b id="v-foot-ac">关闭</b></button>'
    + '  </div>'
    + '  <div class="car-dock" role="group" aria-label="预设视角">'
    + '    <button type="button" data-view="hero" aria-pressed="true">前 45°</button>'
    + '    <button type="button" data-view="side" aria-pressed="false">正侧</button>'
    + '    <button type="button" data-view="rear" aria-pressed="false">后 45°</button>'
    + '    <button type="button" data-view="top" aria-pressed="false">俯视</button>'
    + '    <span class="dock-sep" aria-hidden="true"></span>'
    + '    <button type="button" data-view="free" aria-pressed="false">自由视角</button>'
    + '  </div>'
    + '  <div class="stage-tip"></div>'
    + '  <div class="car-loading" id="car-loading"><span class="spinner" aria-hidden="true"></span><span id="car-loading-text">正在装载 3D 模型</span></div>'
    + '</div>';

  // ---------- 状态总线（与 prototype 的 window.CarState 同接口） ----------
  function Bus(initial) {
    this.state = clone(initial);
    this.MOVING_STATES = ['驻车', '准备中', '行驶'];
    this.CHG_STATES = ['未充电', '充电中', '充电已停止'];
    this._ls = [];
  }
  Bus.prototype.onChange = function (fn) { this._ls.push(fn); };
  Bus.prototype.set = function (key, value) {
    if (this.state[key] === value) return;
    this.state[key] = value;
    for (var i = 0; i < this._ls.length; i++) this._ls[i](key, this.state);
  };
  function fmt(n, digits) { return Number(n).toFixed(digits === undefined ? 2 : digits); }
  function thousands(n, digits) {
    return Number(n).toLocaleString('en-US', {
      minimumFractionDigits: digits === undefined ? 2 : digits,
      maximumFractionDigits: digits === undefined ? 2 : digits
    });
  }
  Bus.prototype.fmt = fmt;
  Bus.prototype.thousands = thousands;

  // ---------- 3D 渲染（复用 prototype car3d.js 逻辑） ----------
  function init3d(root, S, cfg, host) {
    var THREE = window.__THREE;
    var DEG = Math.PI / 180;
    var ENV_INTENSITY = 0.55;
    var EXPOSURE = 0.65;
    var VIEWS = {
      hero: { az: -32, el: 9, _name: 'hero' },
      side: { az: 0, el: 4, _name: 'side' },
      rear: { az: 38, el: 10, _name: 'rear' },
      top: { az: 90, el: 89.9, _name: 'top' }
    };
    var FREE_VIEW = 'free';

    var canvas = root.querySelector('.m7-canvas');
    // 旋转交互绑定在居中的透明触控区上（不是整块画布），左右两侧留给页面上下滑动
    var orbitEl = root.querySelector('#car-orbit') || canvas;
    var card = root;
    var loadingEl = root.querySelector('#car-loading');
    var loadingText = root.querySelector('#car-loading-text');
    var spinBtn = root.querySelector('#car-spin');
    var resetBtn = root.querySelector('#car-reset');
    var viewButtons = Array.prototype.slice.call(root.querySelectorAll('[data-view]'));
    var stageTip = root.querySelector('.stage-tip');

    function fail(msg) {
      loadingEl.classList.remove('hide');
      var sp = loadingEl.querySelector('.spinner');
      if (sp) sp.style.display = 'none';
      loadingText.textContent = msg;
    }
    if (!THREE) { fail('渲染引擎未初始化'); return; }

    var renderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch (e) { fail('当前环境不支持 WebGL'); return; }

    var reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

    function setActiveView(name) {
      viewButtons.forEach(function (b) {
        b.setAttribute('aria-pressed', b.getAttribute('data-view') === name ? 'true' : 'false');
      });
    }

    // ---- 车轮旋转 ----
    var WHEEL_SPEED = 4.6;
    var WHEEL_MATS = ['F1A_shachepan', 'F1A_luntai_t', 'F1A_luntai_c', 'F1A_lungu3_A_hei', 'F1A_lungu3_A_jinshu', 'F1A_lungu3_A_bili', 'F1A_sc_yin'];
    var WHEEL_CENTERS = [
      new THREE.Vector3(-1.455, 0.364, 0.832),
      new THREE.Vector3(-1.455, 0.364, -0.832),
      new THREE.Vector3(1.367, 0.364, 0.832),
      new THREE.Vector3(1.367, 0.364, -0.832)
    ];
    // ---- 灯具 ----
    var LAMP_SPECS = [
      { mat: 'F1A_ZW_yin', parent: 'F1A_WK_A_1', em: [0.96, 0.98, 1], ei: 2.2,
        mask: { x0: -2.475, x1: -2.44, y0: 0.83, y1: 0.93, z0: -0.052, z1: 0.052 } },
      { mat: 'F1A_dengzhao_boli', parent: 'F1A_WK_A_1', em: [0.9, 0.95, 1], ei: 0.06, op: 0.13 },
      { mat: 'F1A_qiandengdai', parent: 'F1A_WK_A_04', em: [0.95, 0.97, 1], ei: 1.25, tm: false },
      { mat: 'F1A_qiandengdai_2', parent: 'F1A_WK_A_04', em: [0.95, 0.97, 1], ei: 0.95, tm: false },
      { mat: 'F1A_dengzhu_01', parent: 'F1A_WK_A_04', em: [0.9, 0.92, 0.95], ei: 1.7 },
      { mat: 'F1A_deng2', parent: 'F1A_WK_A_04', em: [0.9, 0.92, 0.95], ei: 0.75 },
      { mat: 'F1A_deng_js', parent: 'F1A_WK_A_04', em: [0.9, 0.92, 1], ei: 0.05 },
      { mat: 'F1A_hongdeng', parent: 'F1A_weigai_1', em: [1, 0.006, 0.006], ei: 2.1, tm: false, env: 0.1 },
      { mat: 'F1A_weideng_01', parent: 'F1A_weigai_1', em: [0.82, 0.86, 0.95], ei: 0.28 },
      { mat: 'F1A_weigaihong', parent: 'F1A_weigai_1', em: [1, 1, 1], ei: 1.0, tm: false,
        strips: [
          { y0: 1.1260, y1: 1.1325, c: [1, 0.72, 0.72], v: 1.32 },
          { y0: 1.1035, y1: 1.1080, c: [1, 1, 1], v: 1.8 }
        ], lo: 0.008 },
      { mat: 'F1A_dengzhao_boli', parent: 'F1A_weigai_1', em: [0.9, 0.05, 0.04], ei: 0.035, op: 0.13 },
      { mat: 'F1A_daochedeng_wg', parent: 'F1A_weigai_1', em: [1, 0.03, 0.02], ei: 0.16 }
    ];

    function setupStrips(m, strips, lo) {
      if (lo === undefined) lo = 0.01;
      var body = '  float f = totalEmissiveRadiance.r;\n  vec3 outc = vec3(' + lo.toFixed(4) + ') * f;\n';
      for (var i = 0; i < strips.length; i++) {
        var b = strips[i], s = b.soft || 0.0008;
        body += '  outc += vec3(' + b.c[0].toFixed(4) + ',' + b.c[1].toFixed(4) + ',' + b.c[2].toFixed(4) + ') * ' + b.v.toFixed(3) +
          ' * f * smoothstep(' + (b.y0 - s).toFixed(5) + ', ' + (b.y0 + s).toFixed(5) + ', vWY)' +
          ' * (1.0 - smoothstep(' + (b.y1 - s).toFixed(5) + ', ' + (b.y1 + s).toFixed(5) + ', vWY));\n';
      }
      body += '  totalEmissiveRadiance = outc;\n';
      m.onBeforeCompile = function (shader) {
        shader.vertexShader = 'varying float vWY;\n' + shader.vertexShader
          .replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvWY = (modelMatrix * vec4(transformed, 1.0)).y;');
        shader.fragmentShader = 'varying float vWY;\n' + shader.fragmentShader
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + body);
      };
      m.customProgramCacheKey = function () { return 'lamp-strips-' + strips.length; };
      m.needsUpdate = true;
    }
    function setupLampMask(m, box) {
      var s = 0.002;
      function axis(t, a, b) {
        return 'smoothstep(' + (a - s).toFixed(4) + ', ' + (a + s).toFixed(4) + ', ' + t + ') * ' +
          '(1.0 - smoothstep(' + (b - s).toFixed(4) + ', ' + (b + s).toFixed(4) + ', ' + t + '))';
      }
      var body = '  float lampMask = ' + axis('vWP.x', box.x0, box.x1) + ' * ' + axis('vWP.y', box.y0, box.y1) +
        ' * ' + axis('vWP.z', box.z0, box.z1) + ';\n  totalEmissiveRadiance *= lampMask;\n';
      m.onBeforeCompile = function (shader) {
        shader.vertexShader = 'varying vec3 vWP;\n' + shader.vertexShader
          .replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
        shader.fragmentShader = 'varying vec3 vWP;\n' + shader.fragmentShader
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + body);
      };
      m.customProgramCacheKey = function () { return 'lamp-mask'; };
      m.needsUpdate = true;
    }
    function setupLamps(car) {
      var lamps = [];
      car.traverse(function (o) {
        if (!o.isMesh || !o.material) return;
        var pn = (o.parent && o.parent.name) || '';
        for (var i = 0; i < LAMP_SPECS.length; i++) {
          var sp = LAMP_SPECS[i];
          if (o.material.name !== sp.mat || pn !== sp.parent) continue;
          var m = o.material.clone();
          o.material = m;
          if (sp.tm === false && m.toneMapped) { m.toneMapped = false; m.needsUpdate = true; }
          if (sp.env !== undefined) m.envMapIntensity = sp.env;
          if (sp.strips) setupStrips(m, sp.strips, sp.lo);
          if (sp.mask) setupLampMask(m, sp.mask);
          lamps.push({
            m: m, n: sp.mat + '@' + sp.parent, em0: m.emissive.clone(), ei0: m.emissiveIntensity,
            em1: new THREE.Color(sp.em[0], sp.em[1], sp.em[2]), ei1: sp.ei,
            op0: m.opacity, op1: sp.op !== undefined ? sp.op : -1
          });
          break;
        }
      });
      return lamps;
    }
    function applyLamps(lamps, k) {
      for (var i = 0; i < lamps.length; i++) {
        var L = lamps[i];
        L.m.emissive.copy(L.em0).lerp(L.em1, k);
        L.m.emissiveIntensity = L.ei0 + (L.ei1 - L.ei0) * k;
        if (L.op1 >= 0) {
          var op = L.op0 + (L.op1 - L.op0) * k;
          L.m.opacity = op;
          var semi = op < 0.999;
          if (L.m.transparent !== semi) { L.m.transparent = semi; L.m.depthWrite = !semi; L.m.needsUpdate = true; }
        }
      }
    }
    function setupWheels(car, angleUniform) {
      var inv = new THREE.Matrix4(), axis = new THREE.Vector3(), p = new THREE.Vector3();
      var centers = WHEEL_CENTERS.map(function () { return new THREE.Vector3(); });
      car.traverse(function (o) {
        if (!o.isMesh || !o.material) return;
        if (WHEEL_MATS.indexOf(o.material.name) < 0) return;
        inv.copy(o.matrixWorld).invert();
        var geo = o.geometry;
        if (!geo.attributes.aWheelCenter) {
          for (var c = 0; c < centers.length; c++) centers[c].copy(WHEEL_CENTERS[c]).applyMatrix4(inv);
          var pos = geo.attributes.position;
          var arr = new Float32Array(pos.count * 3);
          for (var i = 0; i < pos.count; i++) {
            p.fromBufferAttribute(pos, i);
            var best = 0, bd = Infinity;
            for (var c2 = 0; c2 < centers.length; c2++) {
              var d = p.distanceToSquared(centers[c2]);
              if (d < bd) { bd = d; best = c2; }
            }
            arr[i * 3] = centers[best].x; arr[i * 3 + 1] = centers[best].y; arr[i * 3 + 2] = centers[best].z;
          }
          geo.setAttribute('aWheelCenter', new THREE.BufferAttribute(arr, 3));
        }
        var mat = o.material;
        if (mat.userData.wheelSpin) return;
        mat.userData.wheelSpin = true;
        axis.set(0, 0, 1).transformDirection(inv);
        var axisUniform = { value: axis.clone() };
        mat.onBeforeCompile = function (shader) {
          shader.uniforms.uWheelAngle = angleUniform;
          shader.uniforms.uWheelAxis = axisUniform;
          shader.vertexShader =
            'attribute vec3 aWheelCenter;\nuniform float uWheelAngle;\nuniform vec3 uWheelAxis;\n' +
            'vec3 wheelRotate(vec3 v) {\n  float c = cos(uWheelAngle);\n  float s = sin(uWheelAngle);\n' +
            '  return v * c + cross(uWheelAxis, v) * s + uWheelAxis * dot(uWheelAxis, v) * (1.0 - c);\n}\n' + shader.vertexShader;
          shader.vertexShader = shader.vertexShader
            .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n\tobjectNormal = wheelRotate( objectNormal );')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\n\ttransformed = aWheelCenter + wheelRotate( transformed - aWheelCenter );');
        };
        mat.customProgramCacheKey = function () { return 'wheel-spin'; };
        mat.needsUpdate = true;
      });
    }
    var GLASS_SPECS = { F1A_boli_q: { op: 0.22 }, F1A_boli_n: { op: 0.04 }, F1A_boli_h: { op: 0.26 } };
    var ROOF_PARENT = 'F1A_WK_B_09';
    function setupGlass(car) {
      var seen = {};
      car.traverse(function (o) {
        if (!o.isMesh || !o.material) return;
        var m = o.material, n = m.name, gl = GLASS_SPECS[n];
        if (gl && !seen[m.uuid]) {
          seen[m.uuid] = 1;
          m.transparent = true; m.opacity = gl.op; m.depthWrite = false; m.needsUpdate = true;
        }
        if (gl && o.parent && o.parent.name === ROOF_PARENT && !o.userData.glassRoof) {
          o.userData.glassRoof = true;
          var rm = m.clone();
          rm.color.setHex(0x0e1013); rm.roughness = 0.12; rm.metalness = 0.85;
          rm.transparent = false; rm.opacity = 1; rm.depthWrite = true; rm.needsUpdate = true;
          o.material = rm;
        }
      });
    }

    async function boot() {
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, cfg._maxDpr || 2));
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = EXPOSURE;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.setClearColor(0x000000, 0);

      var scene = new THREE.Scene();
      var camera = new THREE.PerspectiveCamera(32, 1, 0.05, 200);
      var pmrem = new THREE.PMREMGenerator(renderer);
      scene.environment = pmrem.fromScene(new window.__RoomEnvironment(), 0.04).texture;
      scene.environmentIntensity = ENV_INTENSITY;

      var loader = new window.__GLTFLoader();
      var url = cfg.model_url || asset(cfg, cfg._modelFile || 'AITO_M7_blue.glb');
      var gltf = await loader.loadAsync(url);
      var car = gltf.scene;
      scene.add(car);
      car.updateMatrixWorld(true);

      var lamps = setupLamps(car);
      var wheelAngle = { value: 0 };
      setupWheels(car, wheelAngle);
      setupGlass(car);
      var lampK = 0, lampGoal = 0, spinVel = 0, moving = '驻车';

      function applyMoving(state) {
        moving = state || '驻车';
        lampGoal = (moving === '准备中' || moving === '行驶') ? 1 : 0;
        if (reduceMotion) { lampK = lampGoal; applyLamps(lamps, lampK); }
      }
      applyMoving(S.state.moving);
      S.onChange(function (key) {
        if (key === 'moving') applyMoving(S.state.moving);
      });

      var box = new THREE.Box3().setFromObject(car);
      var size = box.getSize(new THREE.Vector3());
      var center = box.getCenter(new THREE.Vector3());
      var radius = size.length() / 2;

      var controls = new window.__OrbitControls(camera, orbitEl);
      controls.target.copy(center);
      controls.enableDamping = true;
      controls.dampingFactor = 0.07;
      controls.rotateSpeed = 0.72;
      controls.zoomSpeed = 0.8;
      controls.panSpeed = 0.7;
      controls.screenSpacePanning = true;
      controls.minDistance = radius * 0.72;
      controls.maxDistance = radius * 4.4;
      controls.minPolarAngle = 0.05 * DEG;
      controls.maxPolarAngle = 89.95 * DEG;
      controls.autoRotateSpeed = 0.75;
      controls.enablePan = false;
      controls.enabled = false;

      var baseDist = radius / Math.sin(camera.fov * DEG / 2);
      var mode = 'hero';

      function fitDistance(viewName) {
        var a = camera.aspect || 1;
        var tanV = Math.tan(camera.fov * DEG / 2);
        if (viewName === 'top') {
          // 正俯视：车长（x）沿屏幕纵向；比其它视角再缩小一些，避免车尾压到下方信息区
          // 移动端卡片在此基础上再缩到 80%（车长占屏 56% × 0.8）
          var topK = cfg._topScale || 1;
          var halfV = size.x * 0.5 / (0.56 * topK);
          var halfH = size.z * 0.5 / (0.46 * topK);
          return Math.max(halfV / tanV, halfH / (tanV * a)) * 1.03;
        }
        var halfW = size.x * 0.5 / 0.58;
        var halfH2 = size.y * 0.5 / 0.40;
        var dV = halfH2 / tanV;
        var dH = halfW / (tanV * a);
        return Math.max(dV, dH) * 1.04;
      }
      function sphericalNow() {
        var off = camera.position.clone().sub(controls.target);
        var dist = off.length() || 1e-6;
        return {
          az: Math.atan2(off.x, off.z) / DEG,
          el: Math.asin(Math.max(-1, Math.min(1, off.y / dist))) / DEG,
          dist: dist
        };
      }
      function placeFrom(az, el, dist) {
        var a = az * DEG, e = el * DEG, ce = Math.cos(e);
        camera.position.set(
          controls.target.x + dist * ce * Math.sin(a),
          controls.target.y + dist * Math.sin(e),
          controls.target.z + dist * ce * Math.cos(a)
        );
        camera.lookAt(controls.target);
      }
      function easeInOut(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }

      // 构图偏移：俯视保持居中，其它视角（含自由视角）把车整体上移一点，
      // 让视觉重心避开底部的信息条 / 快捷控制 / 视角切换栏
      var SHIFT_RATIO = 0.06;
      var shiftNow = 0;
      function targetShift(name) {
        if (name === 'top') return 0;
        return (card.clientHeight || 0) * SHIFT_RATIO;
      }
      function applyShift(px) {
        var w = card.clientWidth || 1, h = card.clientHeight || 1;
        if (px > 0.5) camera.setViewOffset(w, h, 0, px, w, h);
        else camera.clearViewOffset();
      }

      var spinOn = false;
      var tween = null;

      function syncSpin() {
        controls.autoRotate = spinOn && mode === FREE_VIEW;
        spinBtn.setAttribute('aria-pressed', spinOn && mode === FREE_VIEW ? 'true' : 'false');
      }
      function syncModeUi() {
        var free = mode === FREE_VIEW;
        if (!free) spinOn = false;
        card.classList.toggle('locked', !free);
        controls.enabled = free && !tween;
        controls.autoRotate = free && spinOn;
        spinBtn.setAttribute('aria-pressed', spinOn && free ? 'true' : 'false');
        if (stageTip) stageTip.textContent = free ? '拖动旋转 · 滚轮缩放' : '视角已锁定 · 切换「自由视角」后可旋转';
        setActiveView(mode);
      }
      function setMode(name) {
        mode = name;
        if (name === FREE_VIEW) spinOn = true;
        syncModeUi();
      }
      function flyTo(view, dur) {
        var cur = sphericalNow();
        var azTo = view.az;
        while (azTo - cur.az > 180) azTo -= 360;
        while (azTo - cur.az < -180) azTo += 360;
        tween = { t0: performance.now(), dur: dur, from: cur, to: { az: azTo, el: view.el, dist: fitDistance(view._name) } };
        controls.enabled = false;
      }
      function cancelTween() {
        if (tween) { tween = null; controls.enabled = mode === FREE_VIEW; }
      }

      spinBtn.addEventListener('click', function () {
        if (mode !== FREE_VIEW) return;
        spinOn = !spinOn;
        syncSpin();
      });
      resetBtn.addEventListener('click', function () {
        mode = 'hero'; syncModeUi(); flyTo(VIEWS.hero, 900);
      });
      viewButtons.forEach(function (btn) {
        btn.addEventListener('click', function () {
          var name = btn.getAttribute('data-view');
          if (name === FREE_VIEW) { cancelTween(); setMode(FREE_VIEW); return; }
          mode = name; syncModeUi(); flyTo(VIEWS[name], 850);
        });
      });
      function onUserInterrupt() { if (mode === FREE_VIEW) cancelTween(); }
      orbitEl.addEventListener('pointerdown', onUserInterrupt);
      orbitEl.addEventListener('wheel', onUserInterrupt, { passive: true });
      // 左右两侧非旋转区域的滚轮缩放：转发给旋转区，由 OrbitControls 统一处理
      if (orbitEl !== canvas) {
        canvas.addEventListener('wheel', function (e) {
          onUserInterrupt();
          if (mode !== FREE_VIEW || !controls.enabled) return;
          orbitEl.dispatchEvent(new WheelEvent('wheel', {
            deltaY: e.deltaY, deltaMode: e.deltaMode, deltaX: e.deltaX,
            clientX: e.clientX, clientY: e.clientY,
            ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, altKey: e.altKey, metaKey: e.metaKey,
            bubbles: false, cancelable: true
          }));
        }, { passive: true });
      }
      controls.addEventListener('start', function () {
        cancelTween();
        if (mode === FREE_VIEW) setActiveView(FREE_VIEW);
      });

      // ---- 投影标签 ----
      var tagEls = Array.prototype.slice.call(root.querySelectorAll('#stage-tags .stag'));
      var tags = tagEls.map(function (el) {
        var a = (el.getAttribute('data-anchor') || '0,0,0').split(',').map(Number);
        var n = el.getAttribute('data-normal');
        return {
          el: el,
          anchor: new THREE.Vector3(a[0], a[1], a[2]),
          normal: n ? new THREE.Vector3(n.split(',').map(Number)[0], n.split(',').map(Number)[1], n.split(',').map(Number)[2]).normalize() : null,
          pos: el.getAttribute('data-pos') || 'out',
          topDrop: parseFloat(el.getAttribute('data-top-drop')) || 0,
          type: el.getAttribute('data-tag-type') || '',
          always: el.classList.contains('tire') || el.hasAttribute('data-always'),
          // 俯视图避车：胎压与充电标签参与；温度标签保持原样
          avoidTop: el.classList.contains('tire') || el.id === 'tag-charge',
          dockTop: el.id === 'tag-charge',
          leadEl: el.querySelector('.lead'),
          pillEl: el.querySelector('.pill'),
          leadW: parseFloat((el.querySelector('.lead') || { style: {} }).style.width) || 0,
          leadCur: null,
          w: 0, h: 0
        };
      });
      var tmpV = new THREE.Vector3(), tmpD = new THREE.Vector3(), centerNdc = new THREE.Vector3();
      var tmpC = new THREE.Vector3();
      var boxCorners = [];
      (function () {
        for (var xi = 0; xi < 2; xi++) for (var yi = 0; yi < 2; yi++) for (var zi = 0; zi < 2; zi++) {
          boxCorners.push(new THREE.Vector3(
            xi ? box.max.x : box.min.x,
            yi ? box.max.y : box.min.y,
            zi ? box.max.z : box.min.z
          ));
        }
      })();
      function topCarRect(w, h) {
        var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (var i = 0; i < boxCorners.length; i++) {
          tmpC.copy(boxCorners[i]).project(camera);
          var sx = (tmpC.x * 0.5 + 0.5) * w, sy = (-tmpC.y * 0.5 + 0.5) * h;
          if (sx < x0) x0 = sx; if (sx > x1) x1 = sx;
          if (sy < y0) y0 = sy; if (sy > y1) y1 = sy;
        }
        return { x0: x0, y0: y0, x1: x1, y1: y1 };
      }
      // 当前可见标签是否全部隐藏（隐藏时不再计算俯视避车）
      function anyTagShown() {
        for (var i = 0; i < tags.length; i++) {
          var el = tags[i].el;
          if (hiddenTags[el.getAttribute('data-tag-type')]) continue;
          if (el.classList.contains('off')) continue;
          return true;
        }
        return false;
      }
      // 仅俯视改引线长度；其它视角一律还原内联原始长度
      function setLead(t, px) {
        if (!t.leadEl || !(t.leadW > 0)) return;
        var v = px == null ? t.leadW : px;
        if (t.leadCur === v) return;
        t.leadCur = v;
        t.leadEl.style.width = v + 'px';
        t.leadEl.style.visibility = v > 0.5 ? '' : 'hidden';
      }
      var TOP_PAD = 6;

      function relax(placed, w, h, bottomPad) {
        for (var pass = 0; pass < 4; pass++) {
          for (var i = 0; i < placed.length; i++) {
            for (var j = i + 1; j < placed.length; j++) {
              var a = placed[i], b = placed[j];
              var ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
              var oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
              if (ox <= 4 || oy <= 4) continue;
              var shift = (oy / 2) + 2;
              if (a.y <= b.y) { a.y -= shift; b.y += shift; } else { a.y += shift; b.y -= shift; }
            }
          }
          for (var k = 0; k < placed.length; k++) {
            placed[k].x = Math.max(8, Math.min(w - placed[k].w - 8, placed[k].x));
            placed[k].y = Math.max(46, Math.min(h - bottomPad - placed[k].h, placed[k].y));
          }
        }
      }

      // 窄容器下左下/右下控制区竖排占高，标签底部留出避让空间
      var footEl = root.querySelector('.stage-foot');
      var ctrlEl = root.querySelector('.stage-ctrl');
      var hudEl = root.querySelector('.stage-hud');
      // 俯视避车：让胶囊落在车身投影外侧；必要时缩短引线，
      // 充电标签在窄容器两侧都放不下时停靠到车顶上方空白带（不拉长引线）
      function placeTop(t, px, py, fixed, th, pillW, w, carR, hudBottom) {
        var left = px < (carR.x0 + carR.x1) / 2;
        var maxLead, minLead;
        if (left) {
          maxLead = px - 4.5 - fixed;
          minLead = px - fixed + 3.5 + pillW - (carR.x0 - TOP_PAD);
        } else {
          maxLead = w - px - 4.5 - fixed;
          minLead = (carR.x1 + TOP_PAD) - px + 3.5 - fixed + pillW;
        }
        if (t.dockTop && (maxLead < 0 || minLead > maxLead)) {
          var xd = (w - fixed) / 2;
          xd = Math.max(8, Math.min(w - 8 - fixed, xd));
          var yd = carR.y0 - th - 6;
          if (yd < hudBottom + 4) yd = carR.y0 - th - 1;
          yd = Math.max(46, yd);
          return { lead: 0, dir: 'row', x: xd, y: yd };
        }
        var lead = Math.min(t.leadW, maxLead);
        if (lead < minLead) lead = Math.min(minLead, maxLead);
        if (lead < 0) lead = 0;
        var tw2 = fixed + lead;
        var tx2 = left ? px - tw2 + 3.5 : px - 3.5;
        tx2 = Math.max(8, Math.min(w - 8 - tw2, tx2));
        return { lead: lead, dir: left ? 'row-reverse' : 'row', x: tx2, y: py - th / 2 };
      }
      function bottomReserve(w) {
        if (w > 760) return 52;
        var fh = footEl ? footEl.offsetHeight : 0;
        var ch = ctrlEl ? ctrlEl.offsetHeight : 0;
        return 50 + Math.max(fh, ch) + 8;
      }

      function updateTags() {
        var w = card.clientWidth, h = card.clientHeight;
        if (!w || !h) return;
        var camEl = sphericalNow().el;
        var topView = camEl > 40;
        centerNdc.copy(center).project(camera);
        var cx = (centerNdc.x * 0.5 + 0.5) * w;
        // 仅固定「俯视」视角且相机已基本到位时启用避车，
        // 避免视角切换过渡途中标签提前跳动；自由视角完全沿用原布局
        var avoidTop = mode === 'top' && camEl > 82 && anyTagShown();
        var carR = avoidTop ? topCarRect(w, h) : null;
        var hudBottom = (avoidTop && hudEl) ? hudEl.offsetTop + hudEl.offsetHeight : 0;
        var placed = [];
        for (var i = 0; i < tags.length; i++) {
          var t = tags[i], el = t.el;
          if (el.classList.contains('off') || hiddenTags[t.type]) { el.classList.remove('show'); continue; }
          var visible = true;
          if (t.normal && !topView && !t.always) {
            tmpD.copy(camera.position).sub(t.anchor).normalize();
            visible = t.normal.dot(tmpD) > 0.05;
          }
          tmpV.copy(t.anchor).project(camera);
          var px = (tmpV.x * 0.5 + 0.5) * w;
          var py = (-tmpV.y * 0.5 + 0.5) * h;
          if (topView && t.topDrop) py += t.topDrop;
          if (tmpV.z > 1 || px < -40 || px > w + 40 || py < -40 || py > h + 40) visible = false;
          el.classList.toggle('show', visible);
          if (!visible) continue;
          if (!avoidTop || !t.avoidTop) setLead(t, null);
          var cw = el.offsetWidth, ch = el.offsetHeight;
          if (cw !== t.w || ch !== t.h) { t.w = cw; t.h = ch; }
          var tw = cw, th = ch, tx, ty, dir;
          if (avoidTop && t.avoidTop) {
            var curLead = t.leadCur == null ? t.leadW : t.leadCur;
            var fixed = cw - curLead;
            var res = placeTop(t, px, py, fixed, ch, t.pillEl ? t.pillEl.offsetWidth : (cw - curLead), w, carR, hudBottom);
            setLead(t, res.lead);
            tw = fixed + res.lead;
            dir = res.dir; tx = res.x; ty = res.y;
          } else if (t.pos === 'above') { dir = 'column-reverse'; tx = px - tw / 2; ty = py - th + 3.5; }
          else if (t.pos === 'below') { dir = 'column'; tx = px - tw / 2; ty = py - 3.5; }
          else {
            // 默认让胶囊朝远离车辆中心的方向展开；若该方向会越出卡片边界则翻到另一侧，
            // 保证圆点（.dot）始终停在锚点投影位置，不被边界钳制拉离车身锚点
            if (px < cx) {
              dir = 'row-reverse'; tx = px - tw + 3.5;
              if (tx < 8) { dir = 'row'; tx = px - 3.5; }
            } else {
              dir = 'row'; tx = px - 3.5;
              if (tx + tw > w - 8) { dir = 'row-reverse'; tx = px - tw + 3.5; }
            }
            // 两侧都放不下（标签比卡片可用宽度还大）时贴边兜底
            if (tx < 8) tx = 8;
            if (tx + tw > w - 8) tx = Math.max(8, w - tw - 8);
            ty = py - th / 2;
          }
          el.style.flexDirection = dir;
          el.classList.toggle('dir-rev', dir === 'row-reverse');
          placed.push({ el: el, x: tx, y: ty, w: tw, h: th });
        }
        relax(placed, w, h, bottomReserve(w));
        for (var p = 0; p < placed.length; p++) {
          var q = placed[p];
          q.el.style.transform = 'translate3d(' + q.x.toFixed(1) + 'px,' + q.y.toFixed(1) + 'px,0)';
        }
      }

      function applySize(scaleFraming) {
        var w = card.clientWidth || 1, h = card.clientHeight || 1;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
        controls.maxDistance = fitDistance() * 3.2;
        tags.forEach(function (t) { t.w = 0; t.h = 0; });
        // 尺寸变化后重新套用当前视角的垂直偏移（俯视 0，其余上移）
        shiftNow = targetShift(mode);
        applyShift(shiftNow);
        if (!scaleFraming) return;
        var target = fitDistance(mode === FREE_VIEW ? null : mode);
        if (tween) { tween.to.dist = target; }
        else {
          var cur = sphericalNow();
          placeFrom(cur.az, cur.el, target);
          controls.update();
        }
      }
      applySize(false);
      if (window.ResizeObserver) new ResizeObserver(function () { applySize(true); }).observe(card);
      else window.addEventListener('resize', function () { applySize(true); });

      var prevNow = 0, TAU = Math.PI * 2, WHEEL_ACCEL = 8.0, WHEEL_DECEL = 9.0;
      var stopped = false;
      function frame(now) {
        if (stopped) return;
        requestAnimationFrame(frame);
        var dt = prevNow ? Math.min(0.25, Math.max(0, (now - prevNow) / 1000)) : 0;
        prevNow = now;
        if (!reduceMotion && lampK !== lampGoal) {
          lampK += (lampGoal - lampK) * Math.min(1, dt * 6);
          if (Math.abs(lampGoal - lampK) < 0.004) lampK = lampGoal;
          applyLamps(lamps, lampK);
        }
        var targetSpin = (moving === '行驶' && !reduceMotion) ? WHEEL_SPEED : 0;
        if (spinVel < targetSpin) spinVel = Math.min(targetSpin, spinVel + WHEEL_ACCEL * dt);
        else if (spinVel > targetSpin) spinVel = Math.max(targetSpin, spinVel - WHEEL_DECEL * dt);
        if (spinVel !== 0) wheelAngle.value = (wheelAngle.value + spinVel * dt) % TAU;

        if (tween) {
          var k = Math.min(1, (now - tween.t0) / tween.dur);
          var e = easeInOut(k);
          placeFrom(
            tween.from.az + (tween.to.az - tween.from.az) * e,
            tween.from.el + (tween.to.el - tween.from.el) * e,
            tween.from.dist + (tween.to.dist - tween.from.dist) * e
          );
          if (k >= 1) { tween = null; controls.enabled = mode === FREE_VIEW; controls.update(); }
        } else controls.update();
        // 切换视角时平滑过渡垂直偏移（俯视 0 ↔ 其余视角上移）
        var tgtShift = targetShift(mode);
        if (shiftNow !== tgtShift) {
          if (reduceMotion) shiftNow = tgtShift;
          else {
            shiftNow += (tgtShift - shiftNow) * Math.min(1, dt * 10);
            if (Math.abs(tgtShift - shiftNow) < 0.25) shiftNow = tgtShift;
          }
          applyShift(shiftNow);
        }
        renderer.render(scene, camera);
        updateTags();
      }

      var hero = VIEWS.hero, heroName = 'hero';
      var qv = (location.search.match(/[?&]view=([a-z]+)/) || [])[1];
      if (qv === FREE_VIEW) heroName = FREE_VIEW;
      else if (qv && VIEWS[qv]) { hero = VIEWS[qv]; heroName = qv; }
      var startFit = fitDistance(heroName === FREE_VIEW ? null : heroName);
      shiftNow = targetShift(heroName);
      applyShift(shiftNow);
      placeFrom(hero.az, hero.el, heroName === FREE_VIEW ? startFit : startFit * 1.16);
      renderer.render(scene, camera);
      requestAnimationFrame(frame);

      loadingEl.classList.add('hide');
      setMode(heroName);
      if (heroName !== FREE_VIEW && !reduceMotion) flyTo(hero, 1300);
      // 标签隐藏偏好变化时同步更新各标签的显隐
      hiddenTagSubs.push(function () {
        for (var i = 0; i < tags.length; i++) {
          var el = tags[i].el;
          if (hiddenTags[tags[i].type]) el.classList.remove('show');
        }
        updateTags();
      });
      if (host) {
        host.dataset.ready = '1';
        // HA 切走视图时暂停渲染循环，重新连上时恢复（不重建 WebGL 上下文）
        host._m7Stop = function () { stopped = true; };
        host._m7Resume = function () { if (stopped) { stopped = false; prevNow = 0; requestAnimationFrame(frame); } };
      }
    }

    boot().catch(function (err) {
      if (window.console) console.error(err);
      fail('模型加载失败：' + (err && err.message ? err.message : '未知错误'));
    });
  }

  // ---------- 卡片元素 ----------
  class M7CarCard extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: 'open' });
    }
    // 子类可覆盖：默认模型文件、渲染像素比上限、俯视缩放系数
    static get modelFile() { return 'AITO_M7_blue.glb'; }
    static get maxPixelRatio() { return 2; }
    static get topScale() { return 1; }
    static getStubConfig() {
      return { entities: {} };
    }
    setConfig(config) {
      if (!config) throw new Error('配置不能为空');
      this._cfg = mergeCfg(config);
      this._cfg._base = resolveBase(this._cfg);
      this._cfg._tag = resolveTag(this._cfg);
      this._cfg._modelFile = this.constructor.modelFile || 'AITO_M7_blue.glb';
      this._cfg._maxDpr = this.constructor.maxPixelRatio || 2;
      this._cfg._topScale = this.constructor.topScale || 1;
      ensureVendor(this._cfg);
      if (!this._built) {
        this.shadowRoot.innerHTML = '<link rel="stylesheet" href="' + asset(this._cfg, 'm7-card.css') + '">' + TEMPLATE;
        this._built = true;
        this._root = this.shadowRoot.querySelector('.m7card');
        this._boot();
      }
      if (this._hass) this._applyHass();
      this.style.setProperty('--m7-height', this._cfg.height + 'px');
      this._render();
      this._ensure3d();
    }
    set hass(hass) {
      this._hass = hass;
      if (this._built) { this._applyHass(); this._render(); }
    }
    connectedCallback() {
      if (this._m7Resume) this._m7Resume();
    }
    disconnectedCallback() {
      if (this._m7Stop) this._m7Stop();
    }
    getCardSize() { return 8; }

    _boot() {
      var root = this._root;
      var self = this;
      var cfg = this._cfg;
      var S = new Bus(cfg.demo);
      this._S = S;
      var $ = function (id) { return root.querySelector('#' + id); };

      S.onChange(function (key) { self._render(); if (self._hass && !self._fromHass) self._callService(key, S.state[key]); });

      $('btn-foot-prepare').addEventListener('click', function () { S.set('prepare', !S.state.prepare); });
      $('btn-foot-sentry').addEventListener('click', function () { S.set('sentry', !S.state.sentry); });
      $('btn-foot-ac').addEventListener('click', function () { S.set('acOn', !S.state.acOn); });
      $('btn-moving').addEventListener('click', function () {
        if (self._cfg.entities.moving) return; // 关联 HA 实体时移动状态只读
        var list = S.MOVING_STATES;
        S.set('moving', list[(list.indexOf(S.state.moving) + 1) % list.length]);
      });

      // ---- 右侧「隐藏标签」按钮 + 选择面板 ----
      var tagBtn = $('car-taghide');
      var tagPop = $('tag-pop');
      var tagOpts = Array.prototype.slice.call(root.querySelectorAll('[data-tag-opt]'));
      function syncTagUi() {
        var anyHide = false;
        tagOpts.forEach(function (b) {
          var tp = b.getAttribute('data-tag-opt');
          var on = !!hiddenTags[tp];
          b.setAttribute('aria-pressed', on ? 'true' : 'false');
          if (on) anyHide = true;
        });
        tagBtn.setAttribute('data-active', anyHide ? '1' : '0');
      }
      function setPopOpen(open) {
        root.classList.toggle('tag-pop-open', !!open);
        tagBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      }
      tagBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        setPopOpen(!root.classList.contains('tag-pop-open'));
      });
      tagOpts.forEach(function (b) {
        b.addEventListener('click', function (e) {
          e.stopPropagation();
          var tp = b.getAttribute('data-tag-opt');
          setHiddenTag(tp, !hiddenTags[tp]);
        });
      });
      // 点击面板外部 / 按 Esc 时收起（只在展开状态下生效，不影响 3D 拖动）
      root.addEventListener('pointerdown', function (e) {
        if (!root.classList.contains('tag-pop-open')) return;
        var path = e.composedPath ? e.composedPath() : [];
        if (path.indexOf(tagPop) >= 0 || path.indexOf(tagBtn) >= 0) return;
        setPopOpen(false);
      }, true);
      root.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') setPopOpen(false);
      });
      hiddenTagSubs.push(syncTagUi);
      syncTagUi();
    }

    _render() {
      var S = this._S; if (!S) return;
      var s = S.state;
      var root = this._root;
      var $ = function (id) { return root.querySelector('#' + id); };
      $('v-online').textContent = s.online ? '已打开' : '已断开';
      $('v-moving').textContent = s.moving;
      var bm = $('btn-moving');
      bm.setAttribute('data-moving', s.moving);
      bm.setAttribute('aria-label', '当前移动状态：' + s.moving);
      $('v-cabin-temp').textContent = fmt(s.cabinTempC, 1) + ' °C';
      $('v-ac-set').textContent = fmt(s.acSetC, 1) + ' °C';
      $('v-odo').textContent = thousands(s.odoKm, 2) + ' km';
      $('v-lastseen').textContent = s.lastSeen;
      $('v-sum').textContent = Math.round(s.rangeTotalKm);
      $('v-ev-km').textContent = Math.round(s.rangeEvKm) + 'km';
      $('v-fuel-km').textContent = Math.round(s.rangeFuelKm) + 'km';
      $('bar-ev').style.width = Math.max(0, Math.min(100, s.batteryPct)) + '%';
      $('bar-fuel').style.width = Math.max(0, Math.min(100, s.fuelPct)) + '%';

      $('tag-chg-state').textContent = s.chgState;
      $('tag-chg-amp').textContent = fmt(s.chgAmp, 2) + ' A';
      $('tag-chg-eta').textContent = s.chgEtaMin + ' 分钟';
      var tagCharge = $('tag-charge');
      var chgOn = s.chgState === '充电中';
      var chgStopped = s.chgState === '充电已停止';
      var chgShow = chgOn || chgStopped;
      tagCharge.classList.toggle('off', !chgShow);
      tagCharge.classList.toggle('charging', chgOn);
      tagCharge.classList.toggle('stopped', chgStopped);
      tagCharge.style.display = chgShow ? '' : 'none';

      $('v-tp-fl').textContent = fmt(s.tpFl, 2) + ' bar';
      $('v-tp-fr').textContent = fmt(s.tpFr, 2) + ' bar';
      $('v-tp-rl').textContent = fmt(s.tpRl, 2) + ' bar';
      $('v-tp-rr').textContent = fmt(s.tpRr, 2) + ' bar';

      $('v-foot-prepare').textContent = s.prepare ? '已开启' : '关闭';
      $('btn-foot-prepare').setAttribute('aria-pressed', s.prepare ? 'true' : 'false');
      $('v-foot-sentry').textContent = s.sentry ? '已开启' : '关闭';
      $('btn-foot-sentry').setAttribute('aria-pressed', s.sentry ? 'true' : 'false');
      $('v-foot-ac').textContent = s.acOn ? '开启' : '关闭';
      $('btn-foot-ac').setAttribute('aria-pressed', s.acOn ? 'true' : 'false');
    }

    _ensure3d() {
      if (this._3dStarted) return;
      var self = this;
      var t0 = Date.now();
      function wait() {
        if (window.__THREE && window.__GLTFLoader && window.__OrbitControls && window.__RoomEnvironment) {
          if (self._3dStarted) return;
          self._3dStarted = true;
          init3d(self._root, self._S, self._cfg, self);
        } else if (Date.now() - t0 > 20000) {
          var lt = self._root.querySelector('#car-loading-text');
          if (lt) lt.textContent = '渲染引擎加载失败，请检查 vendor-three.js 路径';
        } else setTimeout(wait, 60);
      }
      wait();
    }

    // ---- HA 实体 → 状态 ----
    _applyHass() {
      var cfg = this._cfg, hass = this._hass, S = this._S, e = cfg.entities;
      if (!hass || !hass.states || !S) return;
      this._fromHass = true;
      var self = this;
      function ent(id) { return id ? hass.states[id] : null; }
      function onOff(v) {
        var s = String(v).toLowerCase();
        return ['on', 'true', '1', 'open', 'opened', 'home', 'yes', 'active'].indexOf(s) >= 0;
      }
      function num(v, d) { var n = Number(v); return isFinite(n) ? n : d; }
      function set(k, v) { S.set(k, v); }
      function val(key, fn) { var st = ent(e[key]); if (st) fn(st); }

      val('online', function (st) { set('online', ['off', 'unavailable', 'unknown'].indexOf(st.state) < 0); });
      val('moving', function (st) { set('moving', cfg.mapping.moving[st.state] || st.state || '驻车'); });
      val('odo', function (st) { set('odoKm', num(st.state, S.state.odoKm)); });
      val('last_seen', function (st) { set('lastSeen', lastSeenText(st.state)); });
      val('cabin_temp', function (st) { set('cabinTempC', num(st.state, S.state.cabinTempC)); });
      val('range_total', function (st) { set('rangeTotalKm', num(st.state, S.state.rangeTotalKm)); });
      val('range_ev', function (st) { set('rangeEvKm', num(st.state, S.state.rangeEvKm)); });
      val('range_fuel', function (st) { set('rangeFuelKm', num(st.state, S.state.rangeFuelKm)); });
      val('battery_pct', function (st) { set('batteryPct', num(st.state, S.state.batteryPct)); });
      val('fuel_pct', function (st) { set('fuelPct', num(st.state, S.state.fuelPct)); });
      val('tp_fl', function (st) { set('tpFl', num(st.state, S.state.tpFl)); });
      val('tp_fr', function (st) { set('tpFr', num(st.state, S.state.tpFr)); });
      val('tp_rl', function (st) { set('tpRl', num(st.state, S.state.tpRl)); });
      val('tp_rr', function (st) { set('tpRr', num(st.state, S.state.tpRr)); });
      val('chg_state', function (st) { set('chgState', mapChg(cfg, st.state)); });
      val('chg_amp', function (st) { set('chgAmp', num(st.state, S.state.chgAmp)); });
      val('chg_volt', function (st) { set('chgVolt', num(st.state, S.state.chgVolt)); });
      val('chg_kw', function (st) { set('chgKw', num(st.state, S.state.chgKw)); });
      val('chg_eta', function (st) { set('chgEtaMin', Math.round(num(st.state, S.state.chgEtaMin))); });
      val('prepare', function (st) { set('prepare', onOff(st.state)); });
      val('sentry', function (st) { set('sentry', onOff(st.state)); });
      val('ac_on', function (st) { set('acOn', onOff(st.state)); });
      val('ac_set', function (st) { set('acSetC', num(st.state, S.state.acSetC)); });
      this._fromHass = false;
      self._render();
    }

    _callService(key, value) {
      var svc = this._cfg.services[key];
      if (!svc || !this._hass) return;
      try {
        var data = typeof svc.data === 'function' ? svc.data(value) : (svc.data || {});
        this._hass.callService(svc.domain || svc.service.split('.')[0], svc.service.split('.')[1] || svc.service, data);
      } catch (e) { /* noop */ }
    }
  }

  function mapChg(cfg, v) {
    var s = String(v);
    if (cfg.mapping.chg_state[s]) return cfg.mapping.chg_state[s];
    var l = s.toLowerCase();
    if (l.indexOf('充电中') >= 0) return '充电中';
    if (l.indexOf('未充电') >= 0) return '未充电';
    if (l.indexOf('stop') >= 0 || l.indexOf('已停止') >= 0 || l.indexOf('finish') >= 0 || l.indexOf('done') >= 0) return '充电已停止';
    if (l.indexOf('charg') >= 0 && l.indexOf('not') < 0 && l.indexOf('未') < 0 && l.indexOf('off') !== 0) return '充电中';
    if (l === 'on' || l === 'charging') return '充电中';
    if (l === 'off' || l === 'idle') return '未充电';
    return '未充电';
  }
  function lastSeenText(v) {
    if (!v) return '—';
    var d = new Date(v);
    if (isNaN(d.getTime())) return String(v);
    var diff = Date.now() - d.getTime();
    if (diff < 60000) return '刚刚';
    if (diff < 3600000) return Math.floor(diff / 60000) + ' 分钟前';
    if (diff < 86400000) return Math.floor(diff / 3600000) + ' 小时前';
    return Math.floor(diff / 86400000) + ' 天前';
  }

  // ---------- 移动端卡片元素（共用全部逻辑，默认加载轻量模型） ----------
  class M7CarCardMobile extends M7CarCard {
    static get modelFile() { return 'AITO_M7_mobile.glb'; }
    static get maxPixelRatio() { return 1.5; }
    // 移动端俯视图车辆再缩小到 80%（车长占屏 56% → 44.8%）
    static get topScale() { return 0.8; }
  }

  if (!customElements.get('m7-car-card')) {
    customElements.define('m7-car-card', M7CarCard);
  }
  if (!customElements.get('m7-car-card-mobile')) {
    customElements.define('m7-car-card-mobile', M7CarCardMobile);
  }
  window.customCards = window.customCards || [];
  if (!window.customCards.some(function (c) { return c.type === 'm7-car-card'; })) {
    window.customCards.push({
      type: 'm7-car-card',
      name: '问界 M7 · 3D 车辆卡片',
      description: '问界 M7 3D 车控与状态卡片，可在配置中关联 HA 实体',
      preview: true,
      documentationURL: 'https://github.com/lanhemeng/HA-AITO-M7'
    });
  }
  if (!window.customCards.some(function (c) { return c.type === 'm7-car-card-mobile'; })) {
    window.customCards.push({
      type: 'm7-car-card-mobile',
      name: '问界 M7 · 3D 车辆卡片 移动端',
      description: '面向移动端的问界 M7 3D 车辆卡片，使用轻量模型快速加载',
      preview: true,
      documentationURL: 'https://github.com/lanhemeng/HA-AITO-M7'
    });
  }
  window.__M7_CARD_VERSION = CARD_VERSION;
})();
