(() => {
  'use strict';

  // Kraken Visual Dashboard embedded inside 季风商路.
  // Connects directly to Kraken public REST (api.kraken.com/0/public/*) + WebSocket v2
  // (wss://ws.kraken.com/v2), with REST polling backup and an offline simulated demo fallback.

  const PAIRS = [
    { symbol: 'BTC/USD', rest: 'XBTUSD', keys: ['XXBTZUSD', 'XBTUSD'], name: '比特币', pDec: 1, qDec: 4, basePrice: 68420 },
    { symbol: 'ETH/USD', rest: 'ETHUSD', keys: ['XETHZUSD', 'ETHUSD'], name: '以太坊', pDec: 2, qDec: 3, basePrice: 2480 },
    { symbol: 'SOL/USD', rest: 'SOLUSD', keys: ['SOLUSD'], name: 'Solana', pDec: 2, qDec: 2, basePrice: 162.5 },
    { symbol: 'XRP/USD', rest: 'XRPUSD', keys: ['XXRPZUSD', 'XRPUSD'], name: '瑞波币', pDec: 4, qDec: 1, basePrice: 0.618 },
    { symbol: 'LINK/USD', rest: 'LINKUSD', keys: ['LINKUSD'], name: 'Chainlink', pDec: 3, qDec: 2, basePrice: 14.25 },
  ];
  const INTERVALS = [
    { min: 1, label: '1m' },
    { min: 5, label: '5m' },
    { min: 15, label: '15m' },
    { min: 60, label: '1h' },
    { min: 240, label: '4h' },
    { min: 1440, label: '1d' },
  ];
  const REST_BASE = 'https://api.kraken.com/0/public';
  const WS_URL = 'wss://ws.kraken.com/v2';

  const bySymbol = Object.fromEntries(PAIRS.map(p => [p.symbol, p]));
  const el = id => document.getElementById(id);

  const state = {
    open: false,
    expanded: false,
    symbol: 'BTC/USD',
    interval: 5,
    mode: 'connecting', // 'ws' | 'rest' | 'demo' | 'connecting'
    tickers: {},        // symbol -> { last, prev, open, high, low, bid, ask, vol, vwap, changePct, changeAbs, trades24h }
    candles: [],        // [{ t, o, h, l, c, v, vwap }]
    bids: new Map(),    // priceStr -> qty
    asks: new Map(),
    trades: [],         // [{ price, qty, side, ts }]
    visibleBars: 72,
    panOffset: 0,       // 0 = pinned to latest candle
    hoverIdx: -1,
    hoverY: null,
    ws: null,
    wsReady: false,
    wsSubSymbol: null,
    wsSubInterval: null,
    pollTimer: null,
    demoTimer: null,
    reconnectTimer: null,
    lastSyncAt: 0,
    fetchSeq: 0,
  };

  function pairInfo(sym = state.symbol) {
    return bySymbol[sym] || PAIRS[0];
  }

  function fmtPrice(v, dec) {
    if (!Number.isFinite(v)) return '—';
    return v.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });
  }

  function fmtQty(v, dec) {
    if (!Number.isFinite(v)) return '—';
    if (v >= 10000) return (v / 1000).toFixed(1) + 'K';
    return v.toFixed(dec);
  }

  function fmtVol(v) {
    if (!Number.isFinite(v)) return '—';
    if (v >= 1e9) return (v / 1e9).toFixed(2) + 'B';
    if (v >= 1e6) return (v / 1e6).toFixed(2) + 'M';
    if (v >= 1e3) return (v / 1e3).toFixed(2) + 'K';
    return v.toFixed(2);
  }

  function fmtPct(v) {
    if (!Number.isFinite(v)) return '—';
    return (v >= 0 ? '+' : '') + v.toFixed(2) + '%';
  }

  function fmtClock(ms) {
    const d = new Date(ms);
    const pad = n => String(n).padStart(2, '0');
    return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }

  function fmtCandleTime(sec, intervalMin) {
    const d = new Date(sec * 1000);
    const pad = n => String(n).padStart(2, '0');
    if (intervalMin >= 1440) return `${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function pickResult(result, pair) {
    if (!result || typeof result !== 'object') return null;
    for (const k of pair.keys) {
      if (result[k] !== undefined) return result[k];
    }
    const firstKey = Object.keys(result).find(k => k !== 'last');
    return firstKey ? result[firstKey] : null;
  }

  // ---- REST fetches --------------------------------------------------------------------
  async function fetchJson(path) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 7000);
    try {
      const res = await fetch(REST_BASE + path, { signal: ctrl.signal, cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      if (Array.isArray(data.error) && data.error.length) throw new Error(data.error.join('; '));
      return data.result;
    } finally {
      clearTimeout(timer);
    }
  }

  async function syncAllTickers() {
    const list = PAIRS.map(p => p.rest).join(',');
    const result = await fetchJson(`/Ticker?pair=${encodeURIComponent(list)}`);
    for (const p of PAIRS) {
      const raw = pickResult(result, p);
      if (!raw) continue;
      const last = Number(raw.c?.[0]);
      const open = Number(raw.o);
      const prev = state.tickers[p.symbol]?.last ?? last;
      const changeAbs = Number.isFinite(open) && open > 0 ? last - open : 0;
      const changePct = Number.isFinite(open) && open > 0 ? (changeAbs / open) * 100 : 0;
      state.tickers[p.symbol] = {
        last, prev, open,
        ask: Number(raw.a?.[0]),
        bid: Number(raw.b?.[0]),
        high: Number(raw.h?.[1] ?? raw.h?.[0]),
        low: Number(raw.l?.[1] ?? raw.l?.[0]),
        vol: Number(raw.v?.[1] ?? raw.v?.[0]),
        vwap: Number(raw.p?.[1] ?? raw.p?.[0]),
        trades24h: Number(raw.t?.[1] ?? raw.t?.[0]),
        changeAbs, changePct,
      };
    }
    state.lastSyncAt = Date.now();
    renderTopPill();
    if (state.open) {
      renderPairTabs();
      renderTickerStats();
      renderHarbourBridge();
    }
  }

  async function syncActiveMarket() {
    const seq = ++state.fetchSeq;
    const pair = pairInfo();
    const interval = state.interval;
    try {
      const [, ohlcRes, depthRes, tradesRes] = await Promise.all([
        syncAllTickers(),
        fetchJson(`/OHLC?pair=${pair.rest}&interval=${interval}`),
        fetchJson(`/Depth?pair=${pair.rest}&count=12`),
        fetchJson(`/Trades?pair=${pair.rest}`),
      ]);
      if (seq !== state.fetchSeq) return;
      const rawCandles = pickResult(ohlcRes, pair);
      if (Array.isArray(rawCandles) && rawCandles.length) {
        state.candles = rawCandles.slice(-220).map(row => ({
          t: Number(row[0]),
          o: Number(row[1]),
          h: Number(row[2]),
          l: Number(row[3]),
          c: Number(row[4]),
          vwap: Number(row[5]),
          v: Number(row[6]),
        }));
      }
      const rawDepth = pickResult(depthRes, pair);
      if (rawDepth) {
        state.bids.clear();
        state.asks.clear();
        for (const [price, qty] of (rawDepth.bids || []).slice(0, 12)) state.bids.set(Number(price), Number(qty));
        for (const [price, qty] of (rawDepth.asks || []).slice(0, 12)) state.asks.set(Number(price), Number(qty));
      }
      const rawTrades = pickResult(tradesRes, pair);
      if (Array.isArray(rawTrades) && rawTrades.length) {
        state.trades = rawTrades.slice(-32).reverse().map(row => ({
          price: Number(row[0]),
          qty: Number(row[1]),
          ts: Number(row[2]) * 1000,
          side: row[3] === 'b' ? 'buy' : 'sell',
        }));
      }
      if (state.mode !== 'ws') setMode('rest');
      stopDemo();
      state.lastSyncAt = Date.now();
      renderAll();
    } catch {
      if (seq !== state.fetchSeq) return;
      if (!state.wsReady) startDemoFallback();
    }
  }

  // ---- WebSocket v2 streaming ----------------------------------------------------------
  function wsSend(payload) {
    if (state.ws && state.ws.readyState === WebSocket.OPEN) {
      try { state.ws.send(JSON.stringify(payload)); } catch { /* ignore */ }
    }
  }

  function subscribeActiveChannels() {
    if (!state.wsReady) return;
    if (state.wsSubSymbol) {
      wsSend({ method: 'unsubscribe', params: { channel: 'book', symbol: [state.wsSubSymbol], depth: 10 } });
      wsSend({ method: 'unsubscribe', params: { channel: 'trade', symbol: [state.wsSubSymbol] } });
      wsSend({ method: 'unsubscribe', params: { channel: 'ohlc', symbol: [state.wsSubSymbol], interval: state.wsSubInterval } });
    }
    state.wsSubSymbol = state.symbol;
    state.wsSubInterval = state.interval;
    wsSend({ method: 'subscribe', params: { channel: 'book', symbol: [state.symbol], depth: 10 } });
    wsSend({ method: 'subscribe', params: { channel: 'trade', symbol: [state.symbol] } });
    wsSend({ method: 'subscribe', params: { channel: 'ohlc', symbol: [state.symbol], interval: state.interval } });
  }

  function connectWS() {
    if (state.ws && (state.ws.readyState === WebSocket.OPEN || state.ws.readyState === WebSocket.CONNECTING)) return;
    clearTimeout(state.reconnectTimer);
    try {
      const ws = new WebSocket(WS_URL);
      state.ws = ws;
      ws.addEventListener('open', () => {
        state.wsReady = true;
        state.wsSubSymbol = null;
        setMode('ws');
        stopDemo();
        wsSend({ method: 'subscribe', params: { channel: 'ticker', symbol: PAIRS.map(p => p.symbol) } });
        subscribeActiveChannels();
      });
      ws.addEventListener('message', event => {
        let msg;
        try { msg = JSON.parse(event.data); } catch { return; }
        handleWsMessage(msg);
      });
      ws.addEventListener('close', () => {
        state.wsReady = false;
        state.ws = null;
        state.wsSubSymbol = null;
        if (state.open) {
          if (state.mode === 'ws') setMode('rest');
          state.reconnectTimer = setTimeout(connectWS, 4500);
        }
      });
      ws.addEventListener('error', () => {
        try { ws.close(); } catch { /* ignore */ }
      });
    } catch {
      state.wsReady = false;
    }
  }

  function disconnectWS() {
    clearTimeout(state.reconnectTimer);
    state.wsReady = false;
    state.wsSubSymbol = null;
    if (state.ws) {
      const ws = state.ws;
      state.ws = null;
      try { ws.close(); } catch { /* ignore */ }
    }
  }

  function handleWsMessage(msg) {
    if (!msg || !msg.channel || !Array.isArray(msg.data)) return;
    if (msg.channel === 'ticker') {
      let activeUpdated = false;
      for (const item of msg.data) {
        const sym = item.symbol;
        if (!bySymbol[sym]) continue;
        const old = state.tickers[sym] || {};
        const last = Number(item.last ?? old.last);
        state.tickers[sym] = {
          last,
          prev: old.last ?? last,
          open: old.open ?? (last - Number(item.change || 0)),
          bid: Number(item.bid ?? old.bid),
          ask: Number(item.ask ?? old.ask),
          high: Number(item.high ?? old.high),
          low: Number(item.low ?? old.low),
          vol: Number(item.volume ?? old.vol),
          vwap: Number(item.vwap ?? old.vwap),
          changeAbs: Number(item.change ?? old.changeAbs ?? 0),
          changePct: Number(item.change_pct ?? old.changePct ?? 0),
          trades24h: old.trades24h,
        };
        if (sym === state.symbol) activeUpdated = true;
      }
      state.lastSyncAt = Date.now();
      renderTopPill();
      if (state.open) {
        renderPairTabs();
        if (activeUpdated) {
          renderTickerStats(true);
          renderHarbourBridge();
        }
      }
      return;
    }

    if (msg.channel === 'book') {
      const snap = msg.data[0];
      if (!snap || snap.symbol !== state.symbol) return;
      if (msg.type === 'snapshot') {
        state.bids.clear();
        state.asks.clear();
      }
      for (const b of snap.bids || []) {
        const p = Number(b.price), q = Number(b.qty);
        if (q <= 0) state.bids.delete(p); else state.bids.set(p, q);
      }
      for (const a of snap.asks || []) {
        const p = Number(a.price), q = Number(a.qty);
        if (q <= 0) state.asks.delete(p); else state.asks.set(p, q);
      }
      if (state.open) {
        renderOrderBook();
        renderHarbourBridge();
      }
      return;
    }

    if (msg.channel === 'trade') {
      let changed = false;
      for (const item of msg.data) {
        if (item.symbol !== state.symbol) continue;
        const ts = item.timestamp ? Date.parse(item.timestamp) : Date.now();
        state.trades.unshift({
          price: Number(item.price),
          qty: Number(item.qty),
          side: item.side === 'buy' ? 'buy' : 'sell',
          ts: Number.isFinite(ts) ? ts : Date.now(),
        });
        changed = true;
      }
      if (changed) {
        if (state.trades.length > 36) state.trades.length = 36;
        if (state.open) {
          renderTrades();
          renderHarbourBridge();
        }
      }
      return;
    }

    if (msg.channel === 'ohlc') {
      let changed = false;
      for (const item of msg.data) {
        if (item.symbol !== state.symbol || Number(item.interval) !== state.interval) continue;
        const sec = item.interval_begin ? Math.floor(Date.parse(item.interval_begin) / 1000) : Math.floor(Date.now() / 1000);
        const candle = {
          t: sec,
          o: Number(item.open),
          h: Number(item.high),
          l: Number(item.low),
          c: Number(item.close),
          vwap: Number(item.vwap),
          v: Number(item.volume),
        };
        const last = state.candles[state.candles.length - 1];
        if (last && last.t === sec) state.candles[state.candles.length - 1] = candle;
        else if (!last || sec > last.t) {
          state.candles.push(candle);
          if (state.candles.length > 260) state.candles.shift();
        }
        changed = true;
      }
      if (changed && state.open) drawChart();
    }
  }

  // ---- Offline simulated fallback (only when network is unreachable) -------------------
  function startDemoFallback() {
    setMode('demo');
    const pair = pairInfo();
    const nowSec = Math.floor(Date.now() / 1000);
    const step = state.interval * 60;
    const base = pair.basePrice;
    if (!state.candles.length) {
      let price = base * 0.985;
      const bars = [];
      for (let i = 110; i >= 0; i--) {
        const t = nowSec - i * step;
        const drift = (Math.sin(i * 0.21) * 0.002 + (Math.random() - 0.49) * 0.0045) * price;
        const o = price;
        const c = Math.max(base * 0.5, o + drift);
        const h = Math.max(o, c) + Math.random() * price * 0.0022;
        const l = Math.min(o, c) - Math.random() * price * 0.0022;
        const v = (18 + Math.random() * 90) * (1 + Math.abs(c - o) / (price * 0.003));
        bars.push({ t, o, h, l, c, v, vwap: (o + h + l + c) / 4 });
        price = c;
      }
      state.candles = bars;
    }
    for (const p of PAIRS) {
      if (!state.tickers[p.symbol]) {
        const last = p.symbol === state.symbol ? state.candles.at(-1).c : p.basePrice;
        const open = last * (1 + (Math.random() - 0.5) * 0.03);
        state.tickers[p.symbol] = {
          last, prev: last, open,
          bid: last * 0.9999, ask: last * 1.0001,
          high: last * 1.018, low: last * 0.982,
          vol: 4200 + Math.random() * 5000, vwap: (last + open) / 2,
          changeAbs: last - open, changePct: ((last - open) / open) * 100,
          trades24h: 32800,
        };
      }
    }
    rebuildDemoBookAndTrades();
    renderAll();
    clearInterval(state.demoTimer);
    state.demoTimer = setInterval(tickDemo, 1400);
  }

  function stopDemo() {
    clearInterval(state.demoTimer);
    state.demoTimer = null;
  }

  function rebuildDemoBookAndTrades() {
    const tk = state.tickers[state.symbol];
    if (!tk) return;
    const step = Math.max(tk.last * 0.00018, Math.pow(10, -pairInfo().pDec));
    state.bids.clear();
    state.asks.clear();
    for (let i = 1; i <= 10; i++) {
      state.bids.set(Number((tk.last - i * step).toFixed(pairInfo().pDec)), +(0.15 + Math.random() * 2.8).toFixed(4));
      state.asks.set(Number((tk.last + i * step).toFixed(pairInfo().pDec)), +(0.15 + Math.random() * 2.6).toFixed(4));
    }
    if (!state.trades.length) {
      const now = Date.now();
      for (let i = 0; i < 24; i++) {
        state.trades.push({
          price: tk.last + (Math.random() - 0.5) * step * 6,
          qty: +(0.02 + Math.random() * 0.9).toFixed(4),
          side: Math.random() > 0.48 ? 'buy' : 'sell',
          ts: now - i * 3200,
        });
      }
    }
  }

  function tickDemo() {
    if (!state.open || state.mode !== 'demo') return;
    const tk = state.tickers[state.symbol];
    if (!tk) return;
    const delta = (Math.random() - 0.495) * tk.last * 0.0009;
    tk.prev = tk.last;
    tk.last = Math.max(0.0001, tk.last + delta);
    tk.bid = tk.last * 0.99992;
    tk.ask = tk.last * 1.00008;
    tk.high = Math.max(tk.high, tk.last);
    tk.low = Math.min(tk.low, tk.last);
    tk.changeAbs = tk.last - tk.open;
    tk.changePct = (tk.changeAbs / tk.open) * 100;
    const lastBar = state.candles.at(-1);
    if (lastBar) {
      lastBar.c = tk.last;
      lastBar.h = Math.max(lastBar.h, tk.last);
      lastBar.l = Math.min(lastBar.l, tk.last);
      lastBar.v += Math.random() * 4;
    }
    state.trades.unshift({
      price: tk.last,
      qty: +(0.015 + Math.random() * 0.75).toFixed(4),
      side: delta >= 0 ? 'buy' : 'sell',
      ts: Date.now(),
    });
    if (state.trades.length > 36) state.trades.length = 36;
    rebuildDemoBookAndTrades();
    state.lastSyncAt = Date.now();
    renderAll(true);
  }

  // ---- UI Rendering --------------------------------------------------------------------
  function setMode(mode) {
    state.mode = mode;
    const badge = el('kraken-status');
    if (!badge) return;
    badge.dataset.mode = mode;
    const labels = {
      ws: 'Kraken 实时直连 (WS)',
      rest: 'Kraken 实时轮询 (REST)',
      demo: '离线模拟演示',
      connecting: '正在连接 Kraken…',
    };
    badge.textContent = labels[mode] || labels.connecting;
  }

  function renderTopPill() {
    const pill = el('kraken-pill');
    const tk = state.tickers[state.symbol] || state.tickers['BTC/USD'];
    if (!pill || !tk) return;
    const p = state.tickers[state.symbol] ? pairInfo() : PAIRS[0];
    const base = p.symbol.split('/')[0];
    pill.textContent = `${base} $${fmtPrice(tk.last, p.pDec)}`;
    pill.classList.toggle('is-up', tk.changePct >= 0);
    pill.classList.toggle('is-down', tk.changePct < 0);
  }

  function renderPairTabs() {
    const wrap = el('kraken-pairs');
    if (!wrap) return;
    if (!wrap.childElementCount) {
      for (const p of PAIRS) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'kd-pair';
        btn.dataset.symbol = p.symbol;
        const sym = document.createElement('b');
        sym.textContent = p.symbol;
        const price = document.createElement('span');
        price.className = 'kd-pair-px';
        price.textContent = '—';
        const pct = document.createElement('em');
        pct.className = 'kd-pair-pct';
        pct.textContent = '—';
        btn.append(sym, price, pct);
        btn.addEventListener('click', () => selectPair(p.symbol));
        wrap.append(btn);
      }
    }
    for (const btn of wrap.children) {
      const sym = btn.dataset.symbol;
      const p = pairInfo(sym);
      const tk = state.tickers[sym];
      btn.setAttribute('aria-pressed', String(sym === state.symbol));
      const pxNode = btn.querySelector('.kd-pair-px');
      const pctNode = btn.querySelector('.kd-pair-pct');
      if (tk && pxNode && pctNode) {
        pxNode.textContent = '$' + fmtPrice(tk.last, p.pDec);
        pctNode.textContent = fmtPct(tk.changePct);
        pctNode.className = 'kd-pair-pct ' + (tk.changePct >= 0 ? 'is-up' : 'is-down');
      }
    }
  }

  function renderIntervals() {
    const wrap = el('kraken-intervals');
    if (!wrap) return;
    if (!wrap.childElementCount) {
      for (const tf of INTERVALS) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.interval = String(tf.min);
        btn.textContent = tf.label;
        btn.addEventListener('click', () => selectInterval(tf.min));
        wrap.append(btn);
      }
    }
    for (const btn of wrap.children) {
      btn.setAttribute('aria-pressed', String(Number(btn.dataset.interval) === state.interval));
    }
  }

  function renderTickerStats(flash = false) {
    const p = pairInfo();
    const tk = state.tickers[state.symbol];
    const px = el('kd-price');
    const chg = el('kd-change');
    if (!px || !chg) return;
    if (!tk) {
      px.textContent = '—';
      chg.textContent = '等待报价…';
      return;
    }
    px.textContent = '$' + fmtPrice(tk.last, p.pDec);
    px.classList.remove('flash-up', 'flash-down');
    if (flash && tk.prev !== undefined && tk.last !== tk.prev) {
      void px.offsetWidth;
      px.classList.add(tk.last > tk.prev ? 'flash-up' : 'flash-down');
    }
    const up = tk.changePct >= 0;
    chg.textContent = `${up ? '▲' : '▼'} ${fmtPct(tk.changePct)} (${up ? '+' : ''}${fmtPrice(tk.changeAbs, p.pDec)})`;
    chg.className = 'kd-change ' + (up ? 'is-up' : 'is-down');
    el('kd-high').textContent = '$' + fmtPrice(tk.high, p.pDec);
    el('kd-low').textContent = '$' + fmtPrice(tk.low, p.pDec);
    el('kd-vol').textContent = `${fmtVol(tk.vol)} ${p.symbol.split('/')[0]}`;
    el('kd-vwap').textContent = '$' + fmtPrice(tk.vwap, p.pDec);
    if (Number.isFinite(tk.ask) && Number.isFinite(tk.bid) && tk.ask > 0) {
      const spread = tk.ask - tk.bid;
      const bps = (spread / ((tk.ask + tk.bid) / 2)) * 10000;
      el('kd-spread-top').textContent = `$${fmtPrice(spread, Math.min(4, p.pDec + 1))} (${bps.toFixed(1)} bps)`;
    }
    const upd = el('kd-updated');
    if (upd && state.lastSyncAt) upd.textContent = fmtClock(state.lastSyncAt);
  }

  function sortedBook() {
    const asks = [...state.asks.entries()].filter(([, q]) => q > 0).sort((a, b) => a[0] - b[0]).slice(0, 10);
    const bids = [...state.bids.entries()].filter(([, q]) => q > 0).sort((a, b) => b[0] - a[0]).slice(0, 10);
    return { asks, bids };
  }

  function renderOrderBook() {
    const asksEl = el('kd-asks');
    const bidsEl = el('kd-bids');
    const spreadEl = el('kd-book-spread');
    const imbBid = el('kd-imb-bid');
    const imbAsk = el('kd-imb-ask');
    const imbBar = el('kd-imb-fill');
    if (!asksEl || !bidsEl) return;

    const p = pairInfo();
    const { asks, bids } = sortedBook();

    let askCum = 0;
    const askRows = asks.map(([price, qty]) => { askCum += qty; return { price, qty, cum: askCum }; }).reverse();
    let bidCum = 0;
    const bidRows = bids.map(([price, qty]) => { bidCum += qty; return { price, qty, cum: bidCum }; });

    const maxCum = Math.max(askCum, bidCum, 1e-9);
    const totalDepth = askCum + bidCum;
    const bidShare = totalDepth > 0 ? Math.round((bidCum / totalDepth) * 100) : 50;
    if (imbBid) imbBid.textContent = `买盘 ${bidShare}%`;
    if (imbAsk) imbAsk.textContent = `卖盘 ${100 - bidShare}%`;
    if (imbBar) imbBar.style.width = `${bidShare}%`;

    const buildRows = (container, rows, side) => {
      const frag = document.createDocumentFragment();
      for (const row of rows) {
        const div = document.createElement('div');
        div.className = `kd-ob-row is-${side}`;
        div.style.setProperty('--fill', `${Math.min(100, (row.cum / maxCum) * 100).toFixed(1)}%`);
        const s1 = document.createElement('span'); s1.className = 'kd-ob-px'; s1.textContent = fmtPrice(row.price, p.pDec);
        const s2 = document.createElement('span'); s2.className = 'kd-ob-qty'; s2.textContent = fmtQty(row.qty, p.qDec);
        const s3 = document.createElement('span'); s3.className = 'kd-ob-cum'; s3.textContent = fmtQty(row.cum, p.qDec);
        div.append(s1, s2, s3);
        frag.append(div);
      }
      container.replaceChildren(frag);
    };

    buildRows(asksEl, askRows, 'ask');
    buildRows(bidsEl, bidRows, 'bid');

    if (spreadEl) {
      if (asks.length && bids.length) {
        const bestAsk = asks[0][0], bestBid = bids[0][0];
        const mid = (bestAsk + bestBid) / 2;
        const sp = Math.max(0, bestAsk - bestBid);
        const bps = mid > 0 ? (sp / mid) * 10000 : 0;
        spreadEl.textContent = `中间价 $${fmtPrice(mid, p.pDec)} · 点差 $${fmtPrice(sp, Math.min(4, p.pDec + 1))} (${bps.toFixed(1)} bps)`;
      } else {
        spreadEl.textContent = '等待盘口深度…';
      }
    }
  }

  function renderTrades() {
    const list = el('kd-trades');
    const takerFill = el('kd-taker-fill');
    const takerText = el('kd-taker-text');
    if (!list) return;
    const p = pairInfo();
    const frag = document.createDocumentFragment();
    let buyVol = 0, sellVol = 0;
    for (const t of state.trades.slice(0, 26)) {
      if (t.side === 'buy') buyVol += t.qty; else sellVol += t.qty;
      const li = document.createElement('li');
      li.className = `kd-trade-row is-${t.side}`;
      const px = document.createElement('span'); px.className = 'kd-t-px'; px.textContent = fmtPrice(t.price, p.pDec);
      const qty = document.createElement('span'); qty.className = 'kd-t-qty'; qty.textContent = fmtQty(t.qty, p.qDec);
      const tm = document.createElement('span'); tm.className = 'kd-t-tm'; tm.textContent = fmtClock(t.ts);
      li.append(px, qty, tm);
      frag.append(li);
    }
    list.replaceChildren(frag);
    const total = buyVol + sellVol;
    const buyPct = total > 0 ? Math.round((buyVol / total) * 100) : 50;
    if (takerFill) takerFill.style.width = `${buyPct}%`;
    if (takerText) takerText.textContent = `主动买 ${buyPct}% · 主动卖 ${100 - buyPct}%`;
  }

  function renderHarbourBridge() {
    const box = el('kd-bridge-clues');
    if (!box) return;
    const tk = state.tickers[state.symbol];
    if (!tk) return;
    const { asks, bids } = sortedBook();
    const askSum = asks.reduce((s, [, q]) => s + q, 0);
    const bidSum = bids.reduce((s, [, q]) => s + q, 0);
    const bidShare = askSum + bidSum > 0 ? (bidSum / (askSum + bidSum)) * 100 : 50;

    let buyVol = 0, sellVol = 0;
    for (const t of state.trades.slice(0, 20)) {
      if (t.side === 'buy') buyVol += t.qty; else sellVol += t.qty;
    }
    const takerBuy = buyVol + sellVol > 0 ? (buyVol / (buyVol + sellVol)) * 100 : 50;

    const c1 = Math.abs(tk.changePct) < 0.4
      ? `行市近一日横盘整理（${fmtPct(tk.changePct)}），现价贴近均价线。`
      : `行市近一日${tk.changePct > 0 ? '上涨' : '回落'} ${Math.abs(tk.changePct).toFixed(2)}%，${tk.last >= tk.vwap ? '现价站稳均价上方' : '现价位于均价下方'}。`;
    const c2 = bidShare >= 56
      ? `前十档挂单买盘占优（买 ${Math.round(bidShare)}% / 卖 ${Math.round(100 - bidShare)}%），下方承接较厚。`
      : bidShare <= 44
        ? `前十档挂单卖压较重（买 ${Math.round(bidShare)}% / 卖 ${Math.round(100 - bidShare)}%），上方挂卖集中。`
        : `前十档买卖挂单大致均衡（买 ${Math.round(bidShare)}% / 卖 ${Math.round(100 - bidShare)}%）。`;
    const c3 = takerBuy >= 57
      ? `近二十笔实盘成交主动扫货居多（买方 ${Math.round(takerBuy)}%），短线偏积极。`
      : takerBuy <= 43
        ? `近二十笔实盘成交主动出货居多（卖方 ${Math.round(100 - takerBuy)}%），短线偏谨慎。`
        : `近二十笔实盘成交多空拉锯（买方 ${Math.round(takerBuy)}%），暂未形成单边。`;

    const frag = document.createDocumentFragment();
    [c1, c2, c3].forEach((text, idx) => {
      const span = document.createElement('span');
      span.className = 'kd-bridge-item';
      const b = document.createElement('b');
      b.textContent = String(idx + 1) + '.';
      span.append(b, document.createTextNode(' ' + text));
      frag.append(span);
    });
    box.replaceChildren(frag);
  }

  // ---- Interactive Canvas Candlestick + MA + Volume Chart ------------------------------
  function computeMA(bars, period) {
    const out = new Array(bars.length).fill(null);
    let sum = 0;
    for (let i = 0; i < bars.length; i++) {
      sum += bars[i].c;
      if (i >= period) sum -= bars[i - period].c;
      if (i >= period - 1) out[i] = sum / period;
    }
    return out;
  }

  function drawChart() {
    const canvas = el('kd-chart');
    if (!canvas || !state.open) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 40 || rect.height < 40) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = Math.round(rect.width);
    const H = Math.round(rect.height);
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    const bars = state.candles;
    if (!bars.length) {
      ctx.fillStyle = '#9aa9b8';
      ctx.font = '13px "PingFang SC", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('正在载入 Kraken K 线数据…', W / 2, H / 2);
      return;
    }

    const p = pairInfo();
    const padL = 10, padR = 68, padT = 16, padB = 24;
    const volH = Math.max(36, Math.round((H - padT - padB) * 0.22));
    const priceH = H - padT - padB - volH - 8;
    const plotW = W - padL - padR;

    const count = Math.min(bars.length, Math.max(20, state.visibleBars));
    const maxPan = Math.max(0, bars.length - count);
    state.panOffset = Math.max(0, Math.min(maxPan, state.panOffset));
    const endIdx = bars.length - state.panOffset;
    const startIdx = Math.max(0, endIdx - count);
    const slice = bars.slice(startIdx, endIdx);

    const ma7All = computeMA(bars, 7);
    const ma25All = computeMA(bars, 25);
    const ma7 = ma7All.slice(startIdx, endIdx);
    const ma25 = ma25All.slice(startIdx, endIdx);

    let hi = -Infinity, lo = Infinity, maxVol = 0;
    for (let i = 0; i < slice.length; i++) {
      const b = slice[i];
      if (b.h > hi) hi = b.h;
      if (b.l < lo) lo = b.l;
      if (b.v > maxVol) maxVol = b.v;
    }
    const range = Math.max(hi - lo, hi * 0.0008, 1e-6);
    hi += range * 0.07;
    lo -= range * 0.07;
    const span = hi - lo;

    const yOf = price => padT + ((hi - price) / span) * priceH;
    const stepX = plotW / Math.max(1, slice.length);
    const xOf = i => padL + (i + 0.5) * stepX;

    // Horizontal price grid + Y-axis labels
    ctx.strokeStyle = 'rgba(180, 204, 224, 0.09)';
    ctx.lineWidth = 1;
    ctx.fillStyle = '#8fa1b2';
    ctx.font = '11px "SFMono-Regular", "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const rows = 5;
    for (let r = 0; r <= rows; r++) {
      const y = padT + (r / rows) * priceH;
      const val = hi - (r / rows) * span;
      ctx.beginPath(); ctx.moveTo(padL, Math.round(y) + 0.5); ctx.lineTo(W - padR, Math.round(y) + 0.5); ctx.stroke();
      ctx.fillText(fmtPrice(val, p.pDec), W - padR + 6, y);
    }

    // Separator between price & volume
    const volTop = padT + priceH + 8;
    ctx.strokeStyle = 'rgba(255, 214, 150, 0.14)';
    ctx.beginPath(); ctx.moveTo(padL, volTop - 4); ctx.lineTo(W - padR, volTop - 4); ctx.stroke();

    // Vertical time ticks
    const tickEvery = Math.max(1, Math.round(slice.length / 6));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#7c8e9e';
    for (let i = Math.floor(tickEvery / 2); i < slice.length; i += tickEvery) {
      const x = xOf(i);
      if (x < padL + 38 || x > W - padR - 34) continue;
      ctx.strokeStyle = 'rgba(180, 204, 224, 0.05)';
      ctx.beginPath(); ctx.moveTo(Math.round(x) + 0.5, padT); ctx.lineTo(Math.round(x) + 0.5, H - padB); ctx.stroke();
      ctx.fillText(fmtCandleTime(slice[i].t, state.interval), x, H - padB + 6);
    }

    // Volume bars + Candlesticks
    const bodyW = Math.max(2, Math.min(14, stepX * 0.66));
    for (let i = 0; i < slice.length; i++) {
      const b = slice[i];
      const x = xOf(i);
      const up = b.c >= b.o;
      const col = up ? '#2fd39a' : '#ff6b60';

      // Volume
      const vh = maxVol > 0 ? Math.max(1, (b.v / maxVol) * (volH - 4)) : 1;
      ctx.fillStyle = up ? 'rgba(47, 211, 154, 0.32)' : 'rgba(255, 107, 96, 0.32)';
      ctx.fillRect(x - bodyW / 2, volTop + volH - vh, bodyW, vh);

      // Wick
      const yH = yOf(b.h), yL = yOf(b.l), yO = yOf(b.o), yC = yOf(b.c);
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.1;
      ctx.beginPath(); ctx.moveTo(Math.round(x) + 0.5, yH); ctx.lineTo(Math.round(x) + 0.5, yL); ctx.stroke();

      // Body
      const top = Math.min(yO, yC);
      const bh = Math.max(1.5, Math.abs(yC - yO));
      ctx.fillStyle = col;
      ctx.fillRect(x - bodyW / 2, top, bodyW, bh);
    }

    // Moving averages
    const drawLine = (arr, color, dashed = false) => {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.4;
      if (dashed) ctx.setLineDash([4, 3]);
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < arr.length; i++) {
        const v = arr[i];
        if (!Number.isFinite(v)) continue;
        const x = xOf(i), y = yOf(v);
        if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();
    };
    drawLine(ma7, '#ffc876');
    drawLine(ma25, '#59d2c8');

    // VWAP dashed line
    const tk = state.tickers[state.symbol];
    if (tk && Number.isFinite(tk.vwap) && tk.vwap >= lo && tk.vwap <= hi) {
      ctx.save();
      ctx.strokeStyle = 'rgba(174, 152, 255, 0.65)';
      ctx.setLineDash([3, 4]);
      ctx.lineWidth = 1;
      const vy = Math.round(yOf(tk.vwap)) + 0.5;
      ctx.beginPath(); ctx.moveTo(padL, vy); ctx.lineTo(W - padR, vy); ctx.stroke();
      ctx.restore();
    }

    // Live price reference line + right pill
    const livePx = tk?.last ?? slice.at(-1)?.c;
    if (Number.isFinite(livePx)) {
      const clampedY = Math.max(padT + 8, Math.min(padT + priceH - 8, yOf(livePx)));
      const lastUp = slice.at(-1) ? slice.at(-1).c >= slice.at(-1).o : true;
      const tagCol = lastUp ? '#23a97a' : '#d9534f';
      ctx.save();
      ctx.strokeStyle = lastUp ? 'rgba(47, 211, 154, 0.6)' : 'rgba(255, 107, 96, 0.6)';
      ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.moveTo(padL, Math.round(clampedY) + 0.5); ctx.lineTo(W - padR, Math.round(clampedY) + 0.5); ctx.stroke();
      ctx.restore();
      ctx.fillStyle = tagCol;
      ctx.fillRect(W - padR + 2, clampedY - 9, padR - 4, 18);
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 10.5px "SFMono-Regular", "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(fmtPrice(livePx, p.pDec), W - padR + 6, clampedY);
    }

    // Crosshair & OHLC bar
    const inspectIdx = state.hoverIdx >= 0 && state.hoverIdx < slice.length ? state.hoverIdx : slice.length - 1;
    const bar = slice[inspectIdx];
    if (state.hoverIdx >= 0 && state.hoverIdx < slice.length) {
      const cx = xOf(state.hoverIdx);
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 224, 166, 0.42)';
      ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(Math.round(cx) + 0.5, padT); ctx.lineTo(Math.round(cx) + 0.5, H - padB); ctx.stroke();
      if (state.hoverY !== null && state.hoverY >= padT && state.hoverY <= padT + priceH) {
        const cy = Math.round(state.hoverY) + 0.5;
        ctx.beginPath(); ctx.moveTo(padL, cy); ctx.lineTo(W - padR, cy); ctx.stroke();
        const hoverPrice = hi - ((state.hoverY - padT) / priceH) * span;
        ctx.fillStyle = '#2d3b49';
        ctx.fillRect(W - padR + 2, cy - 9, padR - 4, 18);
        ctx.fillStyle = '#f8ecd4';
        ctx.font = '10.5px "SFMono-Regular", "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(fmtPrice(hoverPrice, p.pDec), W - padR + 6, cy);
      }
      ctx.restore();
    }

    const ohlcReadout = el('kd-ohlc');
    if (ohlcReadout && bar) {
      const pct = bar.o > 0 ? ((bar.c - bar.o) / bar.o) * 100 : 0;
      const m7 = ma7[inspectIdx], m25 = ma25[inspectIdx];
      ohlcReadout.replaceChildren();
      const parts = [
        [fmtCandleTime(bar.t, state.interval), ''],
        ['开 ', fmtPrice(bar.o, p.pDec)],
        ['高 ', fmtPrice(bar.h, p.pDec)],
        ['低 ', fmtPrice(bar.l, p.pDec)],
        ['收 ', fmtPrice(bar.c, p.pDec), bar.c >= bar.o ? 'is-up' : 'is-down'],
        ['幅 ', fmtPct(pct), pct >= 0 ? 'is-up' : 'is-down'],
        ['量 ', fmtVol(bar.v)],
        ['MA7 ', Number.isFinite(m7) ? fmtPrice(m7, p.pDec) : '—', 'is-ma7'],
        ['MA25 ', Number.isFinite(m25) ? fmtPrice(m25, p.pDec) : '—', 'is-ma25'],
      ];
      for (const [k, v, cls] of parts) {
        const sp = document.createElement('span');
        if (cls) sp.className = cls;
        sp.textContent = k + v;
        ohlcReadout.append(sp);
      }
    }

    const snapBtn = el('kd-snap');
    if (snapBtn) snapBtn.hidden = state.panOffset === 0;
  }

  function renderAll(flash = false) {
    renderTopPill();
    if (!state.open) return;
    renderPairTabs();
    renderIntervals();
    renderTickerStats(flash);
    renderOrderBook();
    renderTrades();
    renderHarbourBridge();
    drawChart();
  }

  // ---- Controls & Interactions ---------------------------------------------------------
  function selectPair(symbol) {
    if (!bySymbol[symbol] || symbol === state.symbol) return;
    state.symbol = symbol;
    state.candles = [];
    state.bids.clear();
    state.asks.clear();
    state.trades = [];
    state.panOffset = 0;
    state.hoverIdx = -1;
    renderAll();
    syncActiveMarket();
    subscribeActiveChannels();
  }

  function selectInterval(min) {
    if (state.interval === min) return;
    state.interval = min;
    state.candles = [];
    state.panOffset = 0;
    state.hoverIdx = -1;
    renderIntervals();
    drawChart();
    syncActiveMarket();
    subscribeActiveChannels();
  }

  function openPanel() {
    const panel = el('kraken-panel');
    const btn = el('kraken-toggle');
    if (!panel) return;
    state.open = true;
    panel.hidden = false;
    document.body.classList.add('kraken-open');
    btn?.setAttribute('aria-expanded', 'true');
    btn?.setAttribute('aria-pressed', 'true');
    setMode(state.wsReady ? 'ws' : 'connecting');
    renderAll();
    requestAnimationFrame(() => drawChart());
    syncActiveMarket();
    connectWS();
    clearInterval(state.pollTimer);
    state.pollTimer = setInterval(() => {
      if (!state.open || document.hidden) return;
      if (!state.wsReady && state.mode !== 'demo') syncActiveMarket();
      else if (state.wsReady) syncAllTickers().catch(() => {});
    }, 6000);
  }

  function closePanel() {
    const panel = el('kraken-panel');
    const btn = el('kraken-toggle');
    if (!panel || !state.open) return;
    state.open = false;
    panel.hidden = true;
    document.body.classList.remove('kraken-open', 'kraken-full');
    state.expanded = false;
    el('kraken-expand')?.setAttribute('aria-pressed', 'false');
    btn?.setAttribute('aria-expanded', 'false');
    btn?.setAttribute('aria-pressed', 'false');
    clearInterval(state.pollTimer);
    state.pollTimer = null;
    stopDemo();
    disconnectWS();
  }

  function togglePanel() {
    if (state.open) closePanel(); else openPanel();
  }

  function toggleExpand() {
    state.expanded = !state.expanded;
    document.body.classList.toggle('kraken-full', state.expanded);
    const btn = el('kraken-expand');
    if (btn) {
      btn.setAttribute('aria-pressed', String(state.expanded));
      btn.textContent = state.expanded ? '收为浮窗' : '全屏展开';
    }
    requestAnimationFrame(() => drawChart());
  }

  function bindChartEvents() {
    const canvas = el('kd-chart');
    if (!canvas) return;
    let drag = null;
    canvas.addEventListener('pointerdown', e => {
      drag = { x: e.clientX, pan: state.panOffset };
      canvas.setPointerCapture?.(e.pointerId);
    });
    canvas.addEventListener('pointermove', e => {
      const rect = canvas.getBoundingClientRect();
      const plotW = rect.width - 78;
      if (drag) {
        const dx = e.clientX - drag.x;
        const barsPerPx = state.visibleBars / Math.max(80, plotW);
        state.panOffset = Math.round(drag.pan + dx * barsPerPx);
        drawChart();
        return;
      }
      const x = e.clientX - rect.left - 10;
      const y = e.clientY - rect.top;
      const count = Math.min(state.candles.length, Math.max(20, state.visibleBars));
      if (x >= 0 && x <= plotW && count > 0) {
        state.hoverIdx = Math.min(count - 1, Math.max(0, Math.floor((x / plotW) * count)));
        state.hoverY = y;
      } else {
        state.hoverIdx = -1;
        state.hoverY = null;
      }
      drawChart();
    });
    const endDrag = () => { drag = null; };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    canvas.addEventListener('pointerleave', () => {
      drag = null;
      state.hoverIdx = -1;
      state.hoverY = null;
      drawChart();
    });
    canvas.addEventListener('wheel', e => {
      e.preventDefault();
      const delta = e.deltaY > 0 ? 8 : -8;
      state.visibleBars = Math.max(24, Math.min(160, state.visibleBars + delta));
      drawChart();
    }, { passive: false });
  }

  function init() {
    const toggleBtn = el('kraken-toggle');
    if (!toggleBtn || !el('kraken-panel')) return;

    toggleBtn.addEventListener('click', togglePanel);
    el('kraken-close')?.addEventListener('click', closePanel);
    el('kraken-expand')?.addEventListener('click', toggleExpand);
    el('kraken-refresh')?.addEventListener('click', () => {
      setMode('connecting');
      stopDemo();
      disconnectWS();
      syncActiveMarket();
      connectWS();
    });
    el('kd-snap')?.addEventListener('click', () => {
      state.panOffset = 0;
      drawChart();
    });

    bindChartEvents();
    window.addEventListener('resize', () => { if (state.open) drawChart(); });

    // Hotkeys: K toggles Kraken dashboard; Esc closes it first if open.
    window.addEventListener('keydown', e => {
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'Escape' && state.open) {
        e.preventDefault();
        e.stopImmediatePropagation();
        closePanel();
        return;
      }
      if ((e.key === 'k' || e.key === 'K') && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        togglePanel();
      }
    }, true);

    renderPairTabs();
    renderIntervals();

    // Warm up topbar live BTC price pill lightly on startup.
    syncAllTickers().catch(() => {});

    const params = new URLSearchParams(location.search);
    if (params.get('kraken') === 'open' || params.get('kraken') === '1') {
      openPanel();
    }
  }

  globalThis.CityKrakenDashboard = {
    open: openPanel,
    close: closePanel,
    toggle: togglePanel,
    selectPair,
    selectInterval,
    getState: () => ({ open: state.open, symbol: state.symbol, interval: state.interval, mode: state.mode, candles: state.candles.length, bids: state.bids.size, asks: state.asks.size, trades: state.trades.length }),
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
