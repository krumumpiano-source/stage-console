
    const APP_NAME = 'STAGE CONSOLE';
    const APP_VERSION = '1.2.24';
    window.__scAppBooted = true;

    // ===== PERF INSTRUMENTATION (PF-07) =====================================================
    // Lightweight stopwatch for the three things that decide whether the deck feels fast on stage:
    //   deck   = tap a song -> READY (with laps: idb / decode / click / peaks / trim)
    //   play   = tap PLAY -> audio graph armed (+ how far ahead it was scheduled)
    //   lib    = open the song library -> list painted
    //   import = one imported file -> decoded + analysed + stored
    // Always on, negligible cost. Read it by long-pressing the version badge (top-left).
    const PERF_SAMPLE_LIMIT = 20;
    const perfLog = { deck: [], play: [], lib: [], import: [] };
    const perfOpen = new Map();
    let perfHudEl = null;

    function perfNow() {
      return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    }

    // Returns a token so a superseded run (e.g. the player tapped two songs quickly) can never
    // close the newer session and report a nonsense number.
    function perfBegin(name) {
      const t = perfNow();
      const token = (perfOpen.get(name)?.token || 0) + 1;
      perfOpen.set(name, { t0: t, last: t, laps: {}, token });
      return token;
    }

    // Marks the end of a sub-phase (time since the previous lap/begin).
    function perfLap(name, label) {
      const o = perfOpen.get(name);
      if (!o) return;
      const t = perfNow();
      o.laps[label] = Math.round(t - o.last);
      o.last = t;
    }

    function perfEnd(name, meta, token = null) {
      const o = perfOpen.get(name);
      if (!o) return null;
      if (token !== null && o.token !== token) return null;
      perfOpen.delete(name);
      const total = Math.round(perfNow() - o.t0);
      const bucket = perfLog[name];
      if (!bucket) return total;
      // A session left open across an unrelated action must not pollute the averages.
      if (total > 60000) return total;
      bucket.push({ ts: Date.now(), total, laps: o.laps, meta: meta || null });
      if (bucket.length > PERF_SAMPLE_LIMIT) bucket.shift();
      perfRefreshHud();
      return total;
    }

    function perfStats(values) {
      if (!values.length) return { n: 0, last: 0, avg: 0, max: 0 };
      const sorted = values.slice().sort((a, b) => a - b);
      const sum = values.reduce((s, v) => s + v, 0);
      return {
        n: values.length,
        last: values[values.length - 1],
        avg: Math.round(sum / values.length),
        max: sorted[sorted.length - 1]
      };
    }

    function perfReport() {
      const out = {};
      Object.keys(perfLog).forEach((k) => {
        out[k] = perfStats(perfLog[k].map((s) => s.total));
        out[k].lastLaps = perfLog[k].length ? perfLog[k][perfLog[k].length - 1].laps : {};
        out[k].lastMeta = perfLog[k].length ? perfLog[k][perfLog[k].length - 1].meta : null;
      });
      return out;
    }

    function perfRow(label, stats, unit) {
      const esc = (v) => String(v).replace(/[<>&]/g, '');
      return `<div style="display:flex;justify-content:space-between;gap:10px"><span style="color:#94a3b8">${esc(label)}</span><span>${stats.n ? `${stats.last}${unit || ' ms'} · ${esc('เฉลี่ย')} ${stats.avg} · ${esc('สูงสุด')} ${stats.max} (n=${stats.n})` : '—'}</span></div>`;
    }

    function perfRefreshHud() {
      if (!perfHudEl || perfHudEl.style.display === 'none') return;
      const body = perfHudEl.querySelector('#scPerfBody');
      if (!body) return;
      const r = perfReport();
      const lapText = Object.keys(r.deck.lastLaps || {}).map((k) => `${k} ${r.deck.lastLaps[k]}`).join(' · ');
      const playMeta = r.play.lastMeta || {};
      body.innerHTML = [
        perfRow('DECK แตะ→READY', r.deck),
        lapText ? `<div style="color:#64748b;font-size:11px;margin:0 0 6px 8px">${lapText}</div>` : '',
        perfRow('PLAY → เสียง', r.play) + (playMeta.sched != null ? `<div style="color:#64748b;font-size:11px;margin:0 0 6px 8px">sched +${playMeta.sched} ms (${playMeta.mode || '-'})</div>` : ''),
        perfRow('เปิดคลังเพลง', r.lib),
        perfRow('นำเข้า 1 ไฟล์', r.import),
        '<div style="color:#475569;font-size:11px;margin-top:8px">กดค้างที่เลขเวอร์ชันเพื่อปิด · ตัวเลขเป็น ms</div>'
      ].join('');
    }

    function ensurePerfHud() {
      if (perfHudEl) return perfHudEl;
      const el = document.createElement('div');
      el.id = 'scPerfHud';
      el.style.cssText = 'position:fixed;z-index:99998;right:12px;bottom:12px;width:min(380px,92vw);max-height:60vh;overflow:auto;display:none;background:rgba(8,10,12,.95);color:#e5e7eb;border:1px solid #2b3440;border-radius:12px;padding:10px 12px;font:12px/1.5 ui-monospace,Menlo,Consolas,monospace;box-shadow:0 12px 32px rgba(0,0,0,.55)';
      el.innerHTML =
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:8px">' +
          '<strong style="color:#7dd3fc;letter-spacing:.08em">PERF</strong>' +
          '<span style="display:flex;gap:6px">' +
            '<button type="button" id="scPerfClear" style="background:#1e293b;color:#e2e8f0;border:1px solid #334155;border-radius:8px;padding:2px 8px;font:inherit">ล้างค่า</button>' +
            '<button type="button" id="scPerfClose" style="background:#1e293b;color:#e2e8f0;border:1px solid #334155;border-radius:8px;padding:2px 10px;font:inherit">✕</button>' +
          '</span>' +
        '</div><div id="scPerfBody"></div>';
      document.body.appendChild(el);
      el.querySelector('#scPerfClose').addEventListener('click', () => { el.style.display = 'none'; });
      el.querySelector('#scPerfClear').addEventListener('click', () => {
        Object.keys(perfLog).forEach((k) => { perfLog[k].length = 0; });
        perfRefreshHud();
      });
      perfHudEl = el;
      return el;
    }

    function togglePerfHud() {
      const el = ensurePerfHud();
      const showing = el.style.display === 'block';
      el.style.display = showing ? 'none' : 'block';
      if (!showing) perfRefreshHud();
    }

    // Long-press the version badge (top-left) to show/hide the numbers. Not in LOCK's guard list,
    // so it works on stage without unlocking anything.
    function initPerfHudTrigger() {
      const badge = document.getElementById('appVersionBadge');
      if (!badge || badge.dataset.perfTrigger === '1') return;
      badge.dataset.perfTrigger = '1';
      let holdTimer = null;
      const start = (e) => {
        if (e && e.pointerType === 'mouse' && e.button !== 0) return;
        clearTimeout(holdTimer);
        holdTimer = setTimeout(() => { holdTimer = null; togglePerfHud(); }, 700);
      };
      const cancel = () => { if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; } };
      badge.addEventListener('pointerdown', start);
      ['pointerup', 'pointercancel', 'pointerleave', 'contextmenu'].forEach((ev) => badge.addEventListener(ev, cancel));
    }

    // Exposed for diagnostics / automated smoke tests.
    window.__scPerf = { log: perfLog, report: perfReport, toggle: togglePerfHud };

    // Diagnostic hooks used by the automated checks (worker vs main-thread equivalence + timings).
    // They only read/compute — they never mutate deck state.
    window.__scDiag = {
      analyzeClicksSync: (buffer) => analyzeRightChannelClicks(buffer),
      analyzeClicksAsync: (buffer) => analyzeRightChannelClicksAsync(buffer),
      computeWaveformPeaks: (buffer) => computeWaveformPeaks(buffer),
      detectTightWaveformTrim: (buffer) => detectTightWaveformTrim(buffer),
      clickWorkerStatus: () => ({ active: !!clickWorker, broken: clickWorkerBroken, pending: clickWorkerPending.size, error: clickWorkerLastError }),
      clickWorkerSourceFetched: () => !!clickWorkerSourcePromise,
      decodeUrl: async (url) => {
        const res = await fetch(url);
        const raw = await res.arrayBuffer();
        await initAudioGraph();
        await ensureAudioRunning();
        return decodeAudio(audioCtx, raw);
      }
    };

    // Per-kit metronome loudness trim (dB) calibrated so every kit's ACCENT lands on the -6.0 dBFS
    // DATA CLICK reference (effective = sample peak + METRO_CLICK_TRIM(-5.0) + kit trim).
    // Kits 6-8 were a further 1.4-3.4 dB under the reference and were realigned in v1.2.15.
    const METRO_KIT_TRIM_DB = {
      1: 1.5,
      2: 1.0,
      3: 0.5,
      4: 0.5,
      5: 0.5,
      6: 0.4,
      7: 0.4,
      8: 0.1,
      9: 0.5,
      10: 0.0,
      11: 0.0,
      12: 0.5,
      synth: 4.0
    };

    // ===== UPDATE / INSTALL NUDGE CONTROL =====
    // false = เปิดใช้งานระบบเตือนอัปเดต (แบนเนอร์ / ป้าย / Toast) และปุ่มติดตั้งตามปกติ
    const DISABLE_UPDATE_AND_INSTALL_NUDGES = false;

    function runDomReadyInit() {
      // Dismiss the boot splash as soon as the app is interactive, so users never stare
      // at a blank/white screen while the heavy script initialises (add a tick for first paint).
      const bootSplash = document.getElementById('scBootSplash');
      if (bootSplash) { setTimeout(() => bootSplash.classList.add('hide'), 150); }
      const badge = document.getElementById('appVersionBadge');
      if (badge) badge.textContent = `v${APP_VERSION}`;
      try { initPerfHudTrigger(); } catch (_) {}
      const label = document.getElementById('appVersionLabel');
      if (label) label.textContent = `${APP_NAME} · v${APP_VERSION}`;

      document.querySelectorAll('.setup-subtab').forEach((tabBtn) => {
        tabBtn.addEventListener('click', () => {
          const target = tabBtn.dataset.setupTab;
          document.querySelectorAll('.setup-subtab').forEach((b) => {
            const active = b.dataset.setupTab === target;
            b.classList.toggle('active', active);
            b.setAttribute('aria-selected', String(active));
          });
          document.querySelectorAll('.setup-pane').forEach((pane) => {
            pane.classList.toggle('active', pane.dataset.setupPane === target);
          });
          if (target === 'mpc' && typeof syncSetupMpcPadSelect === 'function') {
            syncSetupMpcPadSelect();
          }
          if (target === 'footswitch') {
            const _kc = document.getElementById('footswitchKeyCatcher');
            try { if (_kc) _kc.focus({ preventScroll: true }); } catch (_) { try { if (_kc) _kc.focus(); } catch (__) {} }
          }
        });
      });
    }
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', runDomReadyInit, { once: true });
    } else {
      runDomReadyInit();
    }

    // Non-blocking replacements for notify()/prompt() so the audio scheduler never freezes on stage
    function notify(msg, ms = 3600) {
      const host = document.getElementById('toastHost');
      if (!host) return;
      const el = document.createElement('div');
      el.className = 'toast-msg';
      el.textContent = String(msg);
      host.appendChild(el);
      setTimeout(() => el.remove(), ms);
    }

    let isPromptOpen = false;

    // ===== Per-bus 4-band EQ (StageRhythm-style), applies to SC's real audio graph =====
    let scCtx = null;
    const EB_DEFAULTS = [
      { type: 'lowshelf',  freq: 80,   Q: 0.7, gain: 0 },
      { type: 'peaking',   freq: 350,  Q: 1.0, gain: 0 },
      { type: 'peaking',   freq: 2500, Q: 1.0, gain: 0 },
      { type: 'highshelf', freq: 8000, Q: 0.7, gain: 0 }
    ];
    const scBusEq = {};
    const scBusEqNodes = {};
    let scEqTarget = 'perc';
    // Mute/Solo are applied on a dedicated post-EQ gain stage per bus. They must NEVER write
    // 0 into state.*Gain* — doing that used to flatten faders permanently on the next sync.
    const scMute = {};
    let scSolo = null;
    // Multi-stage Butterworth cut slopes (12/18/24/36/48 dB/oct) — ported from Rhythm Box
    const CUT_SLOPE_STAGES = {
      12: [{ q: 0.7071, mult: 1.0 }],
      18: [{ q: 0.7071, mult: 1.0 }, { q: 0.50, mult: 0.72 }],
      24: [{ q: 0.5412, mult: 1.0 }, { q: 1.3065, mult: 1.0 }],
      36: [{ q: 0.5176, mult: 1.0 }, { q: 0.7071, mult: 1.0 }, { q: 1.9319, mult: 1.0 }],
      48: [{ q: 0.5098, mult: 1.0 }, { q: 0.6013, mult: 1.0 }, { q: 0.9000, mult: 1.0 }, { q: 2.5629, mult: 1.0 }]
    };
    function normalizeCutSlope(val) { const n = Number(val); return CUT_SLOPE_STAGES[n] ? n : 12; }
    function scIsBusAudible(key) {
      // Master PA EQ and Reverb return are downstream/shared buses: soloing any channel must NEVER silence them.
      if (key === 'master' || key === 'reverb') return !scMute[key];
      return !scMute[key] && (scSolo == null || scSolo === key);
    }
    function scApplyBusMuteSolo(key) {
      const ns = scBusEqNodes[key];
      if (!scCtx || !ns) return;
      const level = scIsBusAudible(key) ? 1 : 0;
      const now = scCtx.currentTime;
      ['L', 'R'].forEach((side) => {
        const sn = ns[side];
        if (!sn || !sn.out) return;
        const targetGain = level * (sn.busTrim || 1);
        try { sn.out.gain.cancelScheduledValues(now); } catch (_) {}
        sn.out.gain.setTargetAtTime(targetGain, now, 0.005);
      });
    }
    function scApplyAllBusMuteSolo() { Object.keys(scBusEqNodes).forEach(scApplyBusMuteSolo); }
    function scGetBusPostNodes(key) {
      const ns = scBusEqNodes[key];
      const arr = [];
      if (!ns) return arr;
      ['L', 'R'].forEach((side) => { const sn = ns[side]; if (sn && sn.out) arr.push(sn.out); });
      return arr;
    }
    // Internal reference tone-shaping EQ (calibrated from RTA analysis; hidden from UI so user 4-band EQ stays flat 0 dB)
    const SC_INTERNAL_TONE_EQ = {
      perc: [
        { type: 'highpass',  freq: 45,   Q: 0.707, gain: 0 },
        { type: 'peaking',   freq: 260,  Q: 1.1,   gain: -2.0 },
        { type: 'peaking',   freq: 3600, Q: 1.3,   gain: -3.0 },
        { type: 'highshelf', freq: 8000, Q: 0.707, gain: -2.5 }
      ],
      metro: [
        { type: 'highpass',  freq: 120,   Q: 0.707, gain: 0 },
        { type: 'peaking',   freq: 3500,  Q: 1.4,   gain: -2.5 },
        { type: 'lowpass',   freq: 10000, Q: 0.707, gain: 0 }
      ],
      sfx_pa: [
        { type: 'highpass',  freq: 50,   Q: 0.707, gain: 0 },
        { type: 'peaking',   freq: 4500, Q: 1.2,   gain: -2.5 },
        { type: 'highshelf', freq: 8500, Q: 0.707, gain: -2.0 },
        { type: 'peaking',   freq: 1000, Q: 0.707, gain: 0 }
      ],
      sfx_click: [
        { type: 'highpass',  freq: 130,  Q: 0.707, gain: 0 },
        { type: 'peaking',   freq: 1800, Q: 1.2,   gain: 1.5 },
        { type: 'peaking',   freq: 3800, Q: 1.4,   gain: -2.0 },
        { type: 'lowpass',   freq: 9500, Q: 0.707, gain: 0 }
      ]
    };
    function scGetInternalToneSpec(key, side) {
      if (key === 'perc') return SC_INTERNAL_TONE_EQ.perc;
      if (key === 'metro') return SC_INTERNAL_TONE_EQ.metro;
      if (key === 'sfx') return SC_INTERNAL_TONE_EQ.sfx_pa;
      if (key === 'sfxiem') return SC_INTERNAL_TONE_EQ.sfx_click;
      return [];
    }
    function scApplySfxInternalToneEq() {}
    // Percussion bus headroom trim (dB). Single source of truth: used by the bus stage AND by the
    // audition/preview path, so an audition can never be louder than the groove itself.
    const PERC_BUS_TRIM_DB = -3.5;
    const PERC_BUS_TRIM = Math.pow(10, PERC_BUS_TRIM_DB / 20);
    // Pure-Gain Bus Stage (v1.2.0): zero BiquadFilter / DynamicsCompressor DSP on iPadOS WebKit.
    // Each bus connects directly: fader GainNode (g) -> post-fader Mute/Solo GainNode (out) -> sum bus (end).
    function scEqCreateBus(key, gL, gR, endL, endR) {
      if (!scCtx) return;
      if (!scBusEq[key] || !Array.isArray(scBusEq[key].bands)) {
        scBusEq[key] = {
          on: false,
          hpfEnabled: false, hpfFreq: 30, hpfSlope: 12,
          lpfEnabled: false, lpfFreq: 18000, lpfSlope: 12,
          bands: JSON.parse(JSON.stringify(EB_DEFAULTS))
        };
      }
      const mk = (g, end) => {
        if (!g || !end) return null;
        try { g.disconnect(); } catch (_) {}
        const out = scCtx.createGain();
        out.channelCount = 1;
        out.channelCountMode = 'explicit';
        out.channelInterpretation = 'speakers';
        // Give perc bus its internal headroom trim so stacked drums/cymbals stay well below 0 dBFS on iPadOS
        const busTrim = (key === 'perc') ? PERC_BUS_TRIM : 1;
        out.gain.value = busTrim;
        g.connect(out);
        out.connect(end);
        return { tone: [], hpf: [], eq: [], lpf: [], comp: null, makeup: null, out, busTrim, eqEntry: g, eqExit: out, _chain: [] };
      };
      const prevNs = scBusEqNodes[key];
      if (prevNs) {
        ['L', 'R'].forEach((side) => {
          const sn = prevNs[side];
          if (!sn) return;
          try { sn.out?.disconnect(); } catch (_) {}
        });
      }
      scBusEqNodes[key] = { L: mk(gL, endL), R: mk(gR, endR) };
      scApplyBusMuteSolo(key);
    }
    function scApplyBusEq() {}
    function scApplyAllBusEq() {}
    function serializeScBusEq() {
      const o = {};
      Object.keys(scBusEq).forEach((k) => {
        const s = scBusEq[k];
        if (!s || !Array.isArray(s.bands)) return;
        o[k] = {
          on: !!s.on,
          hpfEnabled: !!s.hpfEnabled, hpfFreq: s.hpfFreq || 30, hpfSlope: normalizeCutSlope(s.hpfSlope),
          lpfEnabled: !!s.lpfEnabled, lpfFreq: s.lpfFreq || 18000, lpfSlope: normalizeCutSlope(s.lpfSlope),
          bands: s.bands.map((b) => ({ type: b.type, freq: b.freq, q: b.Q, gain: b.gain, enabled: b.enabled !== false }))
        };
      });
      return o;
    }
    // Tracks whether the saved EQ has actually been loaded into the runtime bus objects.
    // Persisting before that point would serialize the empty defaults and wipe the user's EQ.
    let scEqHydrated = false;
    function scHydrateBusEqRuntime() { scEqHydrated = true; }
    function restoreScBusEq(o, resetMissing = false) {
      if (!o || typeof o !== 'object') return;
      Object.keys(scBusEq).forEach((k) => {
        if (!scBusEq[k] || !scBusEq[k].bands) return;
        const src = o[k];
        if (!src || !Array.isArray(src.bands)) {
          if (resetMissing) {
            scBusEq[k].on = false;
            scBusEq[k].hpfEnabled = false; scBusEq[k].hpfFreq = 30; scBusEq[k].hpfSlope = 12;
            scBusEq[k].lpfEnabled = false; scBusEq[k].lpfFreq = 18000; scBusEq[k].lpfSlope = 12;
            scBusEq[k].bands = JSON.parse(JSON.stringify(EB_DEFAULTS));
          }
          return;
        }
        scBusEq[k].on = !!src.on;
        if (typeof src.hpfEnabled === 'boolean') scBusEq[k].hpfEnabled = src.hpfEnabled;
        if (typeof src.hpfFreq === 'number') scBusEq[k].hpfFreq = (!src.hpfEnabled && src.hpfFreq === 80) ? 30 : src.hpfFreq;
        if (typeof src.hpfSlope === 'number') scBusEq[k].hpfSlope = normalizeCutSlope(src.hpfSlope);
        if (typeof src.lpfEnabled === 'boolean') scBusEq[k].lpfEnabled = src.lpfEnabled;
        if (typeof src.lpfFreq === 'number') scBusEq[k].lpfFreq = src.lpfFreq;
        if (typeof src.lpfSlope === 'number') scBusEq[k].lpfSlope = normalizeCutSlope(src.lpfSlope);
        src.bands.forEach((srcBand, i) => {
          const b = scBusEq[k].bands[i]; if (!b || !srcBand) return;
          if (['lowshelf','peaking','highshelf','lowpass','highpass','notch'].includes(srcBand.type)) b.type = srcBand.type;
          if (typeof srcBand.freq === 'number') b.freq = srcBand.freq;
          if (typeof srcBand.q === 'number') b.Q = srcBand.q;
          if (typeof srcBand.gain === 'number') b.gain = srcBand.gain;
          if (typeof srcBand.enabled === 'boolean') b.enabled = srcBand.enabled;
        });
      });
      Object.keys(scBusEq).forEach((k) => scApplyBusEq(k));
      scEqHydrated = true;
    }

    // ===== Per-bus REVERB send (StageRhythm-style insert FX) =====
    // L and R are kept strictly separate: one mono convolver + wet return per side, so the
    // click reverb can never leak into the audience PA and the music tail never bleeds into
    // the drummer's click channel.
    // Reverb DSP removed in v1.2.0 (Pure-Gain engine — zero ConvolverNode on iPadOS WebKit)
    let scRevSendL = null, scRevSendR = null;
    let scRevConvolverL = null, scRevConvolverR = null;
    let scRevWetL = null, scRevWetR = null;
    const scRevTaps = [];
    function scEnsureRevState() {
      if (!state.busRev) state.busRev = { data: 0, metro: 0, perc: 0, sfx: 0 };
      state.revOn = false;
      state.revMuted = false;
    }
    function scBuildReverbGraph() { scEnsureRevState(); }
    function scRewireRevSends() {}
    function scSetRevWet() {}
    function scApplyRevAll() {}
    function askText(title, def = '') {
      if (isPromptOpen) return Promise.resolve(null);
      isPromptOpen = true;
      return new Promise((resolve) => {
        const bd = document.getElementById('promptBackdrop');
        const inp = document.getElementById('promptInput');
        const ok = document.getElementById('promptOkBtn');
        const cancel = document.getElementById('promptCancelBtn');
        document.getElementById('promptTitle').textContent = title;
        inp.value = def;
        bd.classList.add('open');
        setTimeout(() => { inp.focus(); inp.select(); }, 30);
        const done = (val) => {
          isPromptOpen = false;
          bd.classList.remove('open');
          ok.onclick = null; cancel.onclick = null; inp.onkeydown = null;
          resolve(val);
        };
        ok.onclick = () => done(inp.value);
        cancel.onclick = () => done(null);
        inp.onkeydown = (e) => {
          if (e.key === 'Enter') done(inp.value);
          else if (e.key === 'Escape') done(null);
        };
      });
    }

    window.addEventListener('unhandledrejection', (ev) => {
      const r = ev.reason;
      const name = r && r.name;
      if (name === 'NotAllowedError' || name === 'AbortError') return;
      notify('ERROR: ' + ((r && r.message) || r || 'unknown'));
    });

    let wakeLockSentinel = null;
    let wakeLockPending = false;

    async function requestScreenWakeLock() {
      try {
        if ('wakeLock' in navigator && !wakeLockSentinel && !wakeLockPending) {
          wakeLockPending = true;
          try {
            const s = await navigator.wakeLock.request('screen');
            wakeLockSentinel = s;
            s.addEventListener('release', () => { if (wakeLockSentinel === s) wakeLockSentinel = null; });
          } finally {
            wakeLockPending = false;
          }
        }
      } catch (_) {}
    }

    function releaseScreenWakeLock(force = false) {
      if (!force && typeof state !== 'undefined' && state.keepScreenAwake) return;
      const s = wakeLockSentinel;
      wakeLockSentinel = null;
      try { if (s) s.release(); } catch (_) {}
    }

    let swRegistrationRef = null;
    let swReloadScheduled = false;
    let latestVersionManifest = null;
    let lastUpdateCheckTs = 0;
    let lastNotifiedUpdateVersion = null;
    let dismissedUpdateBannerVersion = null;

    function showUpdateNoticeBanner(remote) {
      const banner = document.getElementById('updateNoticeBanner');
      if (!banner || !remote || !remote.version) return;
      if (dismissedUpdateBannerVersion === remote.version) return;
      const titleEl = document.getElementById('updateBannerTitle');
      const summaryEl = document.getElementById('updateBannerSummary');
      if (titleEl) titleEl.textContent = `มีเวอร์ชันใหม่ v${remote.version} (ปัจจุบัน v${APP_VERSION})`;
      if (summaryEl) summaryEl.textContent = remote.summary ? `— ${remote.summary}` : '';
      banner.classList.add('show');
    }

    function hideUpdateNoticeBanner() {
      const banner = document.getElementById('updateNoticeBanner');
      if (banner) banner.classList.remove('show');
    }

    const LOCAL_FALLBACK_MANIFEST = {
      name: APP_NAME,
      version: APP_VERSION,
      releaseDate: '2026-12-07',
      summary: 'แก้ไขแพทเทิร์นจังหวะไทยทั้ง 12 แบบใน Bank F3 ให้ลงจังหวะ ฉิ่ง-ฉับ-ฉาบ และคองก้าแม่นยำตามมาตรฐานดนตรีไทย',
      changelog: [
        {
          version: '2.17.26',
          date: '2026-12-07',
          added: [],
          fixed: [
            'ปรับปรุงแพทเทิร์นจังหวะไทยทั้งหมดใน Bank F3 (สามช่า, รำวง, ลูกทุ่ง, หมอลำ, ลำซิ่ง, กันตรึม, ตะลุง, กลองยาว, หน้าทับ, ชาโดว์, ลูกกรุง, เพื่อชีวิต) ให้ฉิ่ง-ฉับลงจังหวะ 1-2-3-4 ตรงจังหวะ ฉาบยกจังหวะ & ชัดเจน และจังหวะคองก้าเป็นธรรมชาติไม่เพี้ยน'
          ]
        },
        {
          version: '2.17.25',
          date: '2026-12-07',
          added: [
            'เพิ่มแถบแจ้งเตือนอัปเดตเวอร์ชันใหม่ (#updateNoticeBanner) ด้านบนหน้าจออัตโนมัติเมื่อมีเวอร์ชันใหม่ พร้อมปุ่ม "⬇ อัปเดตตอนนี้", "รายละเอียด" และ "ไว้ทีหลัง" โดยไม่ขัดจังหวะขณะเล่นสดบนเวที',
            'เพิ่มการตรวจสอบอัปเดตอัตโนมัติเมื่อเปิดแอป, เมื่อต่อ Wi-Fi/อินเทอร์เน็ตใหม่, เมื่อสลับกลับมาเปิดแอป (ทุก 2 นาที), ทุก 5 นาทีขณะเปิดค้างไว้ และเมื่อ Service Worker พบไฟล์ใหม่'
          ],
          fixed: []
        },
        {
          version: '2.17.24',
          date: '2026-12-07',
          added: [
            'เพิ่ม Percussion Bank เป็น 8 Bank แบ่งเป็นฝั่งซ้าย FACTORY (F1–F4) 48 จังหวะมาตรฐานครอบคลุมทุกแนวเพลง (Pop/Rock/Funk, Latin/Ballroom, ไทย/ลูกทุ่ง/อีสาน, Dance/Utility) และฝั่งขวา USER (U1–U4) 48 ช่องสำหรับผู้ใช้งาน',
            'ย้ายจังหวะเดิมของผู้ใช้งาน (พร้อมชื่อ สี ความดัง และตำแหน่งแพดเดิม) ไปยังฝั่ง USER (U1–U4) โดยอัตโนมัติเมื่ออัปเดต',
            'จัดเครื่องดนตรีไทย (ฉิ่ง ฉับ ฉาบ ฆ้อง) ให้อยู่เฉพาะในจังหวะไทย (Bank F3) เท่านั้น'
          ],
          fixed: []
        },
        {
          version: '2.17.23',
          date: '2026-12-07',
          added: [
            'เพิ่มฟีเจอร์จิ้มค้างที่ตัวเลขความเร็ว (ทั้งช่อง BPM ปัจจุบัน และ NEXT ล่วงหน้า) แล้วเลื่อนขึ้น-ลงเพื่อเพิ่ม/ลดความเร็วได้ทันที โดยปุ่ม − / + ข้างตัวเลขยังคงใช้งานได้ตามปกติ',
            'แตะสั้น ๆ ที่ตัวเลขยังคงเปิดป๊อปอัปแป้นตัวเลข (BPM Keypad) ลอยเฉพาะฝั่งเมโทรนอมด้านขวา'
          ],
          fixed: []
        },
        {
          version: '2.17.22',
          date: '2026-12-07',
          added: [
            'ตัดสไลด์ปรับความเร็วแนวตั้งออก และจัดสัดส่วนพื้นที่ระหว่างฝั่งเล่นดาต้า (ซ้าย) กับเมโทรนอม (ขวา) ให้สมดุลเท่ากัน 50/50',
            'เพิ่มปุ่ม − / + ข้างช่องแสดงผลความเร็วทั้งปัจจุบัน (BPM) และล่วงหน้า (NEXT) เพื่อเพิ่ม/ลดความเร็วทีละ 1 BPM ได้ทันที (รองรับกดค้างเลื่อนต่อเนื่อง)',
            'ปรับป๊อปอัปแป้นตัวเลขตั้งค่าความเร็ว (BPM Keypad) ให้ลอยคลุมเฉพาะฝั่งเมโทรนอมด้านขวา ไม่บังฝั่งเล่นดาต้าด้านซ้าย'
          ],
          fixed: []
        },
        {
          version: '2.17.21',
          date: '2026-12-03',
          added: [
            'เพิ่มสไลเดอร์ RELEASE ใน Pad Editor ให้ตั้งระยะเฟดออกตอนปล่อยนิ้วของแพดโหมด HOLD ได้เป็นรายแพด (0.02–2.0s, ค่าเริ่มต้น 0.45s) และบันทึกข้ามรีโหลด'
          ],
          fixed: []
        },
        {
          version: '2.17.20',
          date: '2026-12-03',
          added: [],
          fixed: [
            'แก้แพดแบบ HOLD (กดค้าง) ตอนปล่อยนิ้วจะเฟดออกอย่างเนียน ๆ (~450 ms) แทนการตัดขาดกะทันหัน'
          ]
        },
        {
          version: '2.17.19',
          date: '2026-12-03',
          added: [
            'หัวแพดและป้ายที่มุมบนบอกโหมดเล่นด้วยสีชัดเจน: เขียวฟ้า ▶ SHOT (แตะเล่นจบ), เขียว ↻ LOOP (วนลูป), ส้ม ● HOLD (กดค้าง) — ดูจากแถบหัวแพดหรือป้ายสีได้ทันที',
            'เส้นขอบล่างของแพดยังคงใช้สีหมวดหมู่ที่ผู้ใช้ตั้งไว้ (amber/teal/purple ฯลฯ) โดยไม่หายไป'
          ],
          fixed: []
        },
        {
          version: '2.17.18',
          date: '2026-12-03',
          added: [
            'เปลี่ยนหน่วยแสดงผลของมิเตอร์ระดับเสียงสด (VU Meter) ทุกส่วน (DATA/METRO/PERC/SFX) จาก dB เป็น dBFS ให้ตรงกับค่าที่วัดจริงและเข้าใจง่าย'
          ],
          fixed: []
        },
        {
          version: '2.17.17',
          date: '2026-12-03',
          added: [
            'เปลี่ยนชื่อปุ่มเลือก Bank ของแพด MPC/PAD เป็น 1A–1D (ฝั่งลำโพง/DATA) และ 2A–2D (ฝั่งเมโทรนอม/CLICK) ดูชัดว่า Bank ไหนเล่นออกลำโพงหรือเมโทรนอม',
            'ย้ายปุ่ม ■ STOP ALL มาอยู่แถวเดียวกันกับปุ่มเลือก Bank และจัดขนาดสมดุล เพื่อเพิ่มพื้นที่ขยายปุ่มแพด'
          ],
          fixed: []
        },
        {
          version: '2.17.16',
          date: '2026-12-03',
          added: [
            'เพิ่มปุ่ม 💾 SAVE TRIM + L/R ในส่วน DATA OUTPUT — บันทึกค่าตัดหัว-ท้ายและความดังซ้าย/ขวาไว้กับเพลงนั้นทันที (พร้อมยืนยันผล) เปิดเพลงเดิมครั้งหน้าจะดึงค่าที่บันทึกไว้กลับมาโดยอัตโนมัติ'
          ],
          fixed: []
        },
        {
          version: '2.17.15',
          date: '2026-12-03',
          added: [
            'เพิ่มมิเตอร์ระดับเสียงสด (VU Meter) บนสไลด์โวลลุ่มทุกส่วน (DATA/METRO/PERC/SFX) ในมิกเซอร์ — แถบเขียว→เหลือง→แดงแบบเรียลไทม์ พร้อมอ่านค่า dBFS'
          ],
          fixed: []
        },
        {
          version: '2.17.14',
          date: '2026-12-03',
          added: [
            'แยกปุ่มเลือก Bank ของแพด MPC/SFX เป็น 2 ฝั่ง — ซ้าย = ลำโพง (DATA) Bank A–D, ขวา = เมโทรนอม (CLICK) Bank E–H (รองรับ 64 ช่อง, ฝั่งละ 4 Bank)',
            'เพิ่มเมนูลิมิตเตอร์แยกข้างซ้าย/ขวา (CEILING เพดานเอาต์พุต + THRESHOLD ระดับเริ่มกด) ในแท็บมิกเซอร์ของการตั้งค่า — กันเสียงล้น/คลิป และเซฟหู ปรับได้แบบเรียลไทม์และบันทึกข้ามรีโหลด'
          ],
          fixed: []
        },
        {
          version: '2.17.13',
          date: '2026-12-03',
          added: [
            'แพด Stage Effect SFX 17 ตัว (Wind Chimes, Cymbal Roll, Bravo, Applause, Funny Rimshot, Comedy Drum, Sad-Trumpet, Scratch, Gong, Drop Sound, Horror, Rain, Nights, Thunder, Wind Blowing, Motorcycle, Gun) — ออกเฉพาะช่อง DATA/ลำโพงผู้ชม (LED สี teal)',
            'ไฟล์ที่ยาวเกิน 5 วินาทีตั้งเป็นโหมดกดค้าง HOLD — ปล่อยมือจะเฟดลงเนียน ๆ ไม่ตัด',
            'เพิ่ม Bank F ของแพด MPC/SFX (ตอนนี้รองรับ 48 ช่อง, Bank A–F)',
            'เพิ่มช่องสัญญาณออกแบบใหม่ DATA เพลง ใน Pad Editor สำหรับแพดที่ต้องดังเฉพาะช่องดนตรี/ลำโพงผู้ชม',
            'ย้ายแพดเสียงพูดสื่อสารในวง 17 ตัวจาก Bank C/D/E ไปอยู่ Bank D/E/F เพื่อเปิดที่ Bank A–C ให้เอฟเฟกต์ โดยไม่ทับซ้อนกัน'
          ],
          fixed: []
        },
        {
          version: '2.17.12',
          date: '2026-12-03',
          added: [
            'แพดเสียงพูด/สื่อสารในวง 17 ตัว (Bank C 8 · Bank D 8 · Bank E 1) — ชื่อไทย, กดครั้งเดียวเล่นจบ, ล้อกออกช่องเดียวกับเมโทรนอมเท่านั้น (ไม่ดังออกลำโพงผู้ชม)',
            'เพิ่ม Bank E ของแพด MPC/SFX (รองรับแพดเกิน 32 ช่อง)',
            'เพิ่มช่องสัญญาณออกแบบใหม่ CLK เมโทรนอม ใน Pad Editor สำหรับแพดที่ต้องดังเฉพาะช่องคลิก' 
          ],
          fixed: []
        },
        {
          version: '2.17.11',
          date: '2026-12-03',
          added: [
            'โหมด SWAP PAD สำหรับแพด MPC/SFX (32 ช่อง, Bank A–D) และแพดเพอคัสชั่น (48 ช่อง, Bank A–D): แตะ 2 ช่องเพื่อสลับเนื้อหา/เสียง/สี/ชื่อข้าม Bank ได้ และลำดับที่สลับไว้คงอยู่หลัง reload'
          ],
          fixed: []
        },
        {
          version: '2.17.10',
          date: '2026-12-03',
          added: [
            'เพลงในคิวตั้งค่าคีย์ (KEY) และความเร็ว (BPM เป้าหมาย) แยกต่อเพลงได้ล่วงหน้าก่อนกดเล่น — มี dropdown KEY และ BPM ในแต่ละแถวของคิว และค่านี้ใช้เมื่อกด ▶ / CUE / Auto-Chain / Handoff'
          ],
          fixed: []
        },
        {
          version: '2.17.9',
          date: '2026-12-03',
          added: [],
          fixed: [
            'iPad: ตอนพิมพ์ค้นหาเพลงแป้นพิมพ์ลอยบังผลการค้นหา — เดี๋ยวนี้ผลการค้นหาเลื่อนขึ้นอยู่เหนือคีย์บอร์ดอัตโนมัติทั้งช่องค้นหา Google Drive และหน้าต่างคลังเพลงออฟไลน์'
          ]
        },
        {
          version: '2.17.8',
          date: '2026-12-03',
          added: [
            'แถบสไลด์ทุกตัวมีขีดระดับบอกขั้น (tick marks) และจุดค่ากลาง/unity (100%) เป็นเส้นสีเหลืองสว่างชัดเจน — เห็นได้ทันทีว่าเลื่อนสไลด์ไปตรงไหนคือระดับไหน'
          ],
          fixed: []
        },
        {
          version: '2.17.7',
          date: '2026-12-03',
          added: [],
          fixed: [
            'แก้ autocorrelation ที่เดาผิดเป็นครึ่งความเร็วจริง (เช่น คลิก 108 ได้ค่าผิดเป็น 54) — เปลี่ยนเป็นเลือกคาบจังหวะมูลฐาน + ปรับละเอียดแบบ parabolic',
            'ผลตรวจคลิกมีอำนาจเหนือค่า BPM เก่าที่ค้างจากระบบชื่อไฟล์เดิม — ตอนโหลดเพลงจะอัปเดตเป็นค่าจริงจากคลิกและบันทึกกลับลงฐานข้อมูล (แก้กรณีขึ้น 120 ทั้งที่คลิกจริง 106)'
          ]
        },
        {
          version: '2.17.6',
          date: '2026-12-02',
          added: [],
          fixed: [
            'บันทึกค่า Percussion Humanize, MPC Note Repeat (เปิด/ปิด) และอัตรา Note Repeat ลงฐานข้อมูลและไฟล์สำรอง JSON — เดิมเก็บเฉพาะใน localStorage'
          ]
        },
        {
          version: '2.17.5',
          date: '2026-12-02',
          added: [],
          fixed: [
            'แก้ ERROR «Can\'t find variable: prevHighlightedSeqCells» ตอนเปิด/เล่น Sequencer (ประกาศตัวแปร highlight ช่อง Step)',
            'กดปุ่มนับ 1-2-3-4 ขณะ Percussion เล่นแล้วถูกตัดเงียบ ~1 จังหวะ — เดี๋ยวนี้เล่นต่อเนื่องตลอดการนับ'
          ]
        },
        {
          version: '2.17.4',
          date: '2026-12-02',
          added: [
            'วัด BPM จากเสียงคลิกเมโทรนอมในไฟล์เพลงจริง (onset + autocorrelation + IOI) รองรับไฟล์ mono — ไม่เชื่อ BPM จากชื่อไฟล์เด็ดขาด'
          ],
          fixed: [
            'CRITICAL: MPC SFX เงียบทั้ง 2 ข้างเมื่อตั้ง Click Channel = ฝั่ง L (ค่า route ไม่ตรงเงื่อนไข — แก้และรีเซ็ตค่าที่ค้างใน DB)',
            'กด STOP แล้วเสียงคลิก / Voice Count ยังดังค้างใน Lookahead 180ms — หยุดทันที',
            'ป้องกัน XSS จากชื่อแพดใน Pad Editor dropdown',
            'Voice Count-In จังหวะเกิน 4/4 (6/8, 7/8, 12/8) นับเต็มห้องได้แล้ว',
            'MPC: ปุ่ม TEST ใช้ได้กับแพด HOLD และ Reset แพดหยุด Loop ก่อนล้างค่า',
            'แพดที่ Route เฉพาะติดตามสไลด์ SFX Master แบบเรียลไทม์',
            'แก้ race โหลดสลับเพลงเร็ว / WSOLA worker ค้าง / Debounce เขียนทับเพลงผิด',
            'การอัปเดตแอปปลอดภัยขึ้น: รอ Service Worker ตัวใหม่ activate ก่อน reload'
          ]
        }
      ]
    };

    function compareSemVer(a, b) {
      const pa = String(a || '0.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
      const pb = String(b || '0.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
      for (let i = 0; i < 3; i++) {
        if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0) ? 1 : -1;
      }
      return 0;
    }

    async function fetchLatestVersionManifest() {
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = ctrl ? setTimeout(() => { try { ctrl.abort(); } catch (_) {} }, 4000) : null;
      try {
        const res = await fetch(`./version.json?t=${Date.now()}`, {
          cache: 'no-store',
          ...(ctrl ? { signal: ctrl.signal } : {})
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (!data || !data.version) throw new Error('Invalid version.json');
        latestVersionManifest = data;
        return data;
      } finally {
        if (timer) clearTimeout(timer);
      }
    }

    function escapeUpdateHtml(s) {
      return String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    function openUpdateModal(manifest, hasUpdate) {
      const data = manifest || latestVersionManifest || LOCAL_FALLBACK_MANIFEST;
      const bd = document.getElementById('updateModalBackdrop');
      const titleEl = document.getElementById('updateModalTitle');
      const badgeEl = document.getElementById('updateModalVerBadge');
      const sumEl = document.getElementById('updateModalSummary');
      const listEl = document.getElementById('updateChangelogList');
      const applyBtn = document.getElementById('applyAppUpdateBtn');
      const forceBtn = document.getElementById('updateModalForceReloadBtn');
      const laterBtn = document.getElementById('updateModalLaterBtn');
      if (!bd || !listEl) return;

      if (hasUpdate) {
        if (titleEl) titleEl.textContent = '🎉 มีเวอร์ชันใหม่พร้อมอัปเดต';
        if (badgeEl) badgeEl.textContent = `v${APP_VERSION} → v${data.version}`;
        if (sumEl) sumEl.textContent = data.summary || `พร้อมอัปเดตเป็นเวอร์ชัน v${data.version}`;
        if (applyBtn) {
          applyBtn.style.display = 'inline-flex';
          applyBtn.textContent = `⬇ อัปเดตเป็น v${data.version} เลย`;
        }
        if (forceBtn) forceBtn.style.display = 'none';
        if (laterBtn) laterBtn.textContent = 'ไว้ทีหลัง';
      } else {
        if (titleEl) titleEl.textContent = '📋 รายละเอียดเวอร์ชัน & ประวัติการอัปเดต';
        if (badgeEl) badgeEl.textContent = `v${APP_VERSION} (ล่าสุด)`;
        if (sumEl) sumEl.textContent = `✓ คุณกำลังใช้งาน ${APP_NAME} เวอร์ชันล่าสุดแล้ว`;
        if (applyBtn) applyBtn.style.display = 'none';
        if (forceBtn) forceBtn.style.display = 'inline-flex';
        if (laterBtn) laterBtn.textContent = 'ปิดหน้าต่าง';
      }

      const entries = Array.isArray(data.changelog) && data.changelog.length ? data.changelog : LOCAL_FALLBACK_MANIFEST.changelog;
      listEl.innerHTML = entries.map((item, idx) => {
        const addedHtml = Array.isArray(item.added) && item.added.length
          ? `<div class="release-group-title added">✨ มีอะไรใหม่ (Added)</div><ul class="release-bullets">${item.added.map((t) => `<li>${escapeUpdateHtml(t)}</li>`).join('')}</ul>`
          : '';
        const fixedHtml = Array.isArray(item.fixed) && item.fixed.length
          ? `<div class="release-group-title fixed">🛠 ปรับปรุงและแก้ไข (Fixed)</div><ul class="release-bullets">${item.fixed.map((t) => `<li>${escapeUpdateHtml(t)}</li>`).join('')}</ul>`
          : '';
        const isCurrent = compareSemVer(item.version, APP_VERSION) === 0;
        const isNewer = compareSemVer(item.version, APP_VERSION) > 0;
        const tagHtml = isNewer
          ? '<span class="tag linked" style="font-size:0.64rem;">NEW</span>'
          : (isCurrent ? '<span class="tag data" style="font-size:0.64rem;">CURRENT</span>' : '');
        return `
          <div class="release-card ${idx === 0 ? 'latest' : ''}">
            <div class="release-card-head">
              <div style="display:flex;align-items:center;gap:6px;">
                <span class="release-ver">v${escapeUpdateHtml(item.version)}</span>
                ${tagHtml}
              </div>
              <span class="release-date">${escapeUpdateHtml(item.date || '')}</span>
            </div>
            ${addedHtml}
            ${fixedHtml}
          </div>`;
      }).join('');

      bd.classList.add('open');
    }

    function closeUpdateModal() {
      const bd = document.getElementById('updateModalBackdrop');
      if (bd) bd.classList.remove('open');
    }

    async function applyAppUpdateNow() {
      if (!navigator.onLine) {
        if (typeof notify === 'function') notify('ขณะนี้ออฟไลน์อยู่ — เชื่อมต่ออินเทอร์เน็ตเพื่ออัปเดตแอป');
        return;
      }
      if (typeof notify === 'function') notify('กำลังดาวน์โหลดและติดตั้งเวอร์ชันล่าสุด...');
      try {
        if (swRegistrationRef) {
          const reg = swRegistrationRef;
          await reg.update();
          let willActivate = false;
          if (reg.waiting) {
            reg.waiting.postMessage({ type: 'SKIP_WAITING' });
            willActivate = true;
          } else if (reg.installing) {
            await new Promise((resolve) => {
              const timer = setTimeout(resolve, 6000);
              const poll = setInterval(() => {
                if (reg.waiting) {
                  clearInterval(poll); clearTimeout(timer);
                  reg.waiting.postMessage({ type: 'SKIP_WAITING' });
                  willActivate = true;
                  resolve();
                }
              }, 100);
            });
          }
          // Wait for the newly-activated SW to take control so we reload straight into the fresh
          // shell. We no longer wipe CacheStorage manually here — the new SW's activate cleans it
          // (so a brief loss of internet on a mixer Wi-Fi no longer risks a blank shell after update).
          if (willActivate) {
            await new Promise((resolve) => {
              const timer = setTimeout(resolve, 4000);
              navigator.serviceWorker.addEventListener('controllerchange', () => { clearTimeout(timer); resolve(); }, { once: true });
            });
          }
        }
        const url = new URL(window.location.href);
        url.searchParams.set('v', String(Date.now()));
        window.location.replace(url.toString());
      } catch (_) {
        window.location.reload();
      }
    }

    async function forceCheckAppUpdate(manualTrigger = false) {
      if (DISABLE_UPDATE_AND_INSTALL_NUDGES) return;
      const statusEl = document.getElementById('updateStatusText');
      const pillEl = document.getElementById('updateAvailablePill');
      const btnEl = document.getElementById('checkAppUpdateBtn');

      if (!navigator.onLine) {
        if (statusEl) statusEl.textContent = 'ออฟไลน์ — ไม่สามารถตรวจสอบอัปเดตได้';
        if (manualTrigger && typeof notify === 'function') {
          notify('ขณะนี้ออฟไลน์อยู่ — เชื่อมต่ออินเทอร์เน็ตเพื่อตรวจสอบอัปเดต');
        }
        return;
      }

      lastUpdateCheckTs = Date.now();
      if (manualTrigger) {
        if (statusEl) statusEl.textContent = 'กำลังตรวจสอบเวอร์ชันล่าสุด...';
        if (btnEl) btnEl.disabled = true;
      }

      try {
        if (swRegistrationRef) swRegistrationRef.update().catch(() => {});
        const remote = await fetchLatestVersionManifest();
        const isNewer = compareSemVer(remote.version, APP_VERSION) > 0;

        if (isNewer) {
          if (pillEl) {
            pillEl.textContent = `🔔 อัปเดต v${remote.version}`;
            pillEl.classList.add('show');
          }
          if (statusEl) {
            statusEl.textContent = `🔔 พบเวอร์ชันใหม่ v${remote.version} (ปัจจุบัน v${APP_VERSION})`;
            statusEl.style.color = '#fbbf24';
          }
          showUpdateNoticeBanner(remote);
          if (manualTrigger) {
            openUpdateModal(remote, true);
          } else if (lastNotifiedUpdateVersion !== remote.version) {
            lastNotifiedUpdateVersion = remote.version;
            const isLivePlaying = typeof state !== 'undefined' && (state.isRunning || state.isDataPlaying || state.percPlaying);
            if (!isLivePlaying && typeof notify === 'function') {
              notify(`🔔 มีอัปเดตใหม่ v${remote.version} — กด "⬇ อัปเดตตอนนี้" ที่แถบแจ้งเตือนด้านบนได้เลย`, 6000);
            }
          }
        } else {
          if (pillEl) pillEl.classList.remove('show');
          hideUpdateNoticeBanner();
          if (statusEl) {
            statusEl.textContent = `✓ คุณใช้เวอร์ชันล่าสุดแล้ว (v${APP_VERSION})`;
            statusEl.style.color = '#4ade80';
          }
          if (manualTrigger && typeof notify === 'function') {
            notify(`✓ คุณใช้เวอร์ชันล่าสุดแล้ว (v${APP_VERSION})`);
          }
        }
      } catch (_) {
        if (statusEl) statusEl.textContent = 'ตรวจสอบอัปเดตไม่สำเร็จ ลองใหม่อีกครั้ง';
        if (manualTrigger && typeof notify === 'function') {
          notify('ไม่สามารถตรวจสอบเวอร์ชันล่าสุดได้ในขณะนี้');
        }
      } finally {
        if (btnEl) btnEl.disabled = false;
      }
    }

    if ('serviceWorker' in navigator) {
      window.addEventListener('load', async () => {
        try {
          const reg = await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
          swRegistrationRef = reg;
          const badge = document.getElementById('offlineReadyBadge');
          const markReady = () => {
            if (badge) {
              badge.classList.add('data');
              badge.textContent = 'OFFLINE READY ✓';
            }
          };
          if (navigator.serviceWorker.controller || reg.active) markReady();
          navigator.serviceWorker.ready.then(markReady);
          // Do NOT reload while live audio is playing/recording.
          const isBusy = () => {
            if (typeof state === 'undefined') return false;
            return !!(state.isDataPlaying || state.isRunning || state.percPlaying);
          };
          // True only if this page was already controlled by an older SW before the update.
          // Prevents a spurious reload on a brand-new first visit.
          const wasControlled = !!navigator.serviceWorker.controller;
          // When a newly-installed SW takes over a page that's controlled by an older one,
          // reload once to actually run the fresh build (auto-update).
          let autoRefreshedOnUpdate = false;
          navigator.serviceWorker.addEventListener('controllerchange', () => {
            if (!wasControlled || autoRefreshedOnUpdate) return;
            autoRefreshedOnUpdate = true;
            if (isBusy()) {
              const t = setInterval(() => {
                if (!isBusy()) { clearInterval(t); window.location.reload(); }
              }, 1000);
              return;
            }
            window.location.reload();
          });
          // Detect newly installed Service Worker; if idle, auto-apply, else show update banner.
          reg.addEventListener('updatefound', () => {
            const installing = reg.installing;
            if (!installing) return;
            installing.addEventListener('statechange', () => {
              if (installing.state === 'installed' && navigator.serviceWorker.controller) {
                if (isBusy()) forceCheckAppUpdate(false);
                // idle => sw.js already called skipWaiting(); controllerchange above will reload
              }
            });
          });
          if (reg.waiting && navigator.serviceWorker.controller) {
            setTimeout(() => forceCheckAppUpdate(false), 1200);
          }
        } catch (_) {}
        if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
      });
    }

    document.addEventListener('DOMContentLoaded', () => {
      const btn = document.getElementById('checkAppUpdateBtn');
      if (btn) btn.addEventListener('click', () => forceCheckAppUpdate(true));

      const viewNotesBtn = document.getElementById('viewReleaseNotesBtn');
      if (viewNotesBtn) {
        viewNotesBtn.addEventListener('click', async () => {
          let data = latestVersionManifest;
          if (!data && navigator.onLine) {
            try { data = await fetchLatestVersionManifest(); } catch (_) {}
          }
          const hasUpdate = Boolean(data && compareSemVer(data.version, APP_VERSION) > 0);
          openUpdateModal(data || LOCAL_FALLBACK_MANIFEST, hasUpdate);
        });
      }

      const pillEl = document.getElementById('updateAvailablePill');
      if (pillEl) {
        pillEl.addEventListener('click', () => {
          const hasUpdate = Boolean(latestVersionManifest && compareSemVer(latestVersionManifest.version, APP_VERSION) > 0);
          openUpdateModal(latestVersionManifest || LOCAL_FALLBACK_MANIFEST, hasUpdate);
        });
      }

      const applyBtn = document.getElementById('applyAppUpdateBtn');
      if (applyBtn) applyBtn.addEventListener('click', applyAppUpdateNow);

      const forceBtn = document.getElementById('updateModalForceReloadBtn');
      if (forceBtn) forceBtn.addEventListener('click', applyAppUpdateNow);

      const closeBtn = document.getElementById('updateModalCloseBtn');
      if (closeBtn) closeBtn.addEventListener('click', closeUpdateModal);

      const laterBtn = document.getElementById('updateModalLaterBtn');
      if (laterBtn) laterBtn.addEventListener('click', closeUpdateModal);

      const modalBd = document.getElementById('updateModalBackdrop');
      if (modalBd) {
        modalBd.addEventListener('click', (e) => {
          if (e.target === modalBd) closeUpdateModal();
        });
      }

      // Bind Update Notification Banner buttons
      const bannerApplyBtn = document.getElementById('updateBannerApplyBtn');
      if (bannerApplyBtn) {
        bannerApplyBtn.addEventListener('click', () => {
          bannerApplyBtn.disabled = true;
          bannerApplyBtn.textContent = 'กำลังอัปเดต...';
          applyAppUpdateNow();
        });
      }
      const bannerNotesBtn = document.getElementById('updateBannerNotesBtn');
      if (bannerNotesBtn) {
        bannerNotesBtn.addEventListener('click', () => {
          const hasUpdate = Boolean(latestVersionManifest && compareSemVer(latestVersionManifest.version, APP_VERSION) > 0);
          openUpdateModal(latestVersionManifest || LOCAL_FALLBACK_MANIFEST, hasUpdate);
        });
      }
      const bannerDismissBtn = document.getElementById('updateBannerDismissBtn');
      if (bannerDismissBtn) {
        bannerDismissBtn.addEventListener('click', () => {
          if (latestVersionManifest?.version) dismissedUpdateBannerVersion = latestVersionManifest.version;
          hideUpdateNoticeBanner();
        });
      }

      // Automatic background check 2s after launch
      setTimeout(() => {
        if (navigator.onLine) forceCheckAppUpdate(false);
      }, 2000);

      // Periodic silent check every 5 minutes while online, visible, and NOT playing live
      setInterval(() => {
        if (document.visibilityState === 'visible' && navigator.onLine && !state.isRunning && !state.isDataPlaying && (Date.now() - lastUpdateCheckTs > 4.5 * 60 * 1000)) {
          forceCheckAppUpdate(false);
        }
      }, 5 * 60 * 1000);
    });

    // Re-check automatically when device reconnects to Wi-Fi / Internet
    window.addEventListener('online', () => {
      setTimeout(() => {
        if (navigator.onLine) forceCheckAppUpdate(false);
      }, 1500);
    });

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        if (state.keepScreenAwake || state.isRunning || state.isDataPlaying) requestScreenWakeLock();
        if (audioCtx && audioCtx.state !== 'running' && (state.isRunning || state.isDataPlaying)) {
          audioCtx.resume().catch(() => {});
        }
        if (bgKeepAliveEl && bgKeepAliveEl.paused) bgKeepAliveEl.play().catch(() => {});
        if (navigator.onLine && swRegistrationRef) swRegistrationRef.update().catch(() => {});
        if (navigator.onLine && (Date.now() - lastUpdateCheckTs > 2 * 60 * 1000)) {
          forceCheckAppUpdate(false);
        }
      } else {
        persistConsolePreferencesNow().catch(() => {});
      }
    });

    const DB_NAME = 'SoulCietyStageConsoleDB';
    // v3: song audio payloads live in their own 'songAudio' store. Song records in 'songs' are
    // metadata only, so listing / searching / saving a song no longer has to read+rewrite the
    // whole (20-90 MB) audio blob.
    const DB_VERSION = 3;
    let idbInstance = null;
    let idbOpenPromise = null;

    function openStageDatabase() {
      if (idbInstance) return Promise.resolve(idbInstance);
      if (idbOpenPromise) return idbOpenPromise;
      idbOpenPromise = new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = (e) => {
          const db = e.target.result;
          if (!db.objectStoreNames.contains('songs')) db.createObjectStore('songs', { keyPath: 'id' });
          if (!db.objectStoreNames.contains('songAudio')) db.createObjectStore('songAudio', { keyPath: 'id' });
          if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings', { keyPath: 'key' });
          if (!db.objectStoreNames.contains('setlist')) db.createObjectStore('setlist', { keyPath: 'queueId' });
        };
        req.onblocked = () => {
          idbOpenPromise = null;
          reject(new Error('IndexedDB open blocked by another tab'));
        };
        req.onsuccess = () => {
          const db = req.result;
          db.onclose = () => {
            if (idbInstance === db) idbInstance = null;
          };
          db.onversionchange = () => {
            try { db.close(); } catch (_) {}
            if (idbInstance === db) idbInstance = null;
          };
          idbInstance = db;
          idbOpenPromise = null;
          resolve(db);
        };
        req.onerror = () => {
          idbOpenPromise = null;
          reject(req.error);
        };
      });
      return idbOpenPromise;
    }

    function computeAudioFingerprint(buf) {
      if (!buf || !buf.byteLength) return null;
      const bytes = new Uint8Array(buf);
      const len = bytes.byteLength;
      let h = 0x811c9dc5;
      const probe = (i) => { h ^= bytes[i]; h = Math.imul(h, 0x01000193); };
      const chunk = 262144; // head/mid/tail 256 KB sampling — fast, and reliable for byte-identical duplicates
      if (len <= chunk * 3) {
        for (let i = 0; i < len; i++) probe(i);
      } else {
        for (let i = 0; i < chunk; i++) probe(i);
        for (let i = (len >> 1); i < (len >> 1) + chunk; i++) probe(i);
        for (let i = len - chunk; i < len; i++) probe(i);
      }
      return `${len}:${(h >>> 0).toString(16).padStart(8, '0')}`;
    }

    function idbGetFrom(db, storeName, key) {
      return new Promise((res) => {
        try {
          const tx = db.transaction(storeName, 'readonly');
          const rq = tx.objectStore(storeName).get(key);
          rq.onsuccess = () => res(rq.result || null);
          rq.onerror = () => res(null);
        } catch (_) { res(null); }
      });
    }

    // Writes a song record. The audio payload always lands in 'songAudio' while the 'songs'
    // record keeps metadata only — so metadata edits on stage stay instant.
    // `record.audioFromStore` means the payload was just read back out of 'songAudio' and has
    // not changed: re-writing it would only cost disk + time.
    async function saveSongRecordToDB(record) {
      if (!record || !record.id) return;
      const hasAudio = Boolean(record.audioData && record.audioData.byteLength);
      const audioAlreadyStored = record.audioFromStore === true;
      const writeAudio = hasAudio && !audioAlreadyStored;
      const meta = { ...record };
      delete meta.audioData;
      delete meta.audioFromStore;
      if (hasAudio) {
        // Stamp a content fingerprint on any record carrying audio so duplicate downloads/imports
        // of the same file can later be identified and auto-removed.
        if (!meta.fingerprint) {
          try { meta.fingerprint = computeAudioFingerprint(record.audioData); } catch (_) {}
        }
        record.fingerprint = meta.fingerprint || null;
        meta.hasAudio = true;
        if (!Number(meta.fileSizeBytes)) meta.fileSizeBytes = record.audioData.byteLength;
      }
      const db = await openStageDatabase();
      return new Promise((res, rej) => {
        const tx = writeAudio ? db.transaction(['songs', 'songAudio'], 'readwrite') : db.transaction('songs', 'readwrite');
        if (writeAudio) {
          tx.objectStore('songAudio').put({ id: record.id, audioData: record.audioData, fingerprint: meta.fingerprint || null });
        }
        tx.objectStore('songs').put(meta);
        tx.oncomplete = res;
        tx.onerror = () => rej(tx.error || new Error('IDB saveSong error'));
        tx.onabort = () => rej(tx.error || new Error('IDB saveSong aborted'));
      });
    }

    // Metadata-only update (BPM, trim, key, gains, cached analysis). Never touches the audio
    // payload: a key change on stage must not rewrite 60 MB to disk and stall the deck.
    async function saveSongMetaToDB(record) {
      if (!record || !record.id) return;
      // Legacy records still hold the audio inline — a plain metadata write would drop it.
      if (record.audioData && record.audioData.byteLength && !record.audioFromStore) {
        return saveSongRecordToDB(record);
      }
      return saveSongRecordToDB({ ...record, audioFromStore: true });
    }

    // Auto-remove byte-identical duplicate song records (same audio under different ids),
    // keeping one canonical copy. Streams via IndexedDB cursor to avoid loading all audio blobs into RAM.
    async function dedupeDuplicateSongs() {
      let db;
      try { db = await openStageDatabase(); } catch (_) { return 0; }

      const protectedIds = new Set();
      if (state && state.currentSongId) protectedIds.add(state.currentSongId);
      for (const it of (state && state.setlistItems) || []) if (it && it.songId) protectedIds.add(it.songId);

      const groups = new Map();
      try {
        await new Promise((res, rej) => {
          const tx = db.transaction('songs', 'readonly');
          const req = tx.objectStore('songs').openCursor();
          req.onsuccess = (e) => {
            const c = e.target.result;
            if (!c) return res();
            const s = c.value;
            const hasAudio = Boolean(s && (s.hasAudio || (s.audioData && s.audioData.byteLength)));
            if (hasAudio) {
              // Stored fingerprints make this a pure metadata scan; legacy inline records get
              // fingerprinted once here (and are migrated out of the metadata store after).
              const fp = s.fingerprint || (s.audioData && s.audioData.byteLength ? computeAudioFingerprint(s.audioData) : null);
              if (fp) {
                if (!groups.has(fp)) groups.set(fp, []);
                groups.get(fp).push({ id: s.id, syncedAt: s.syncedAt || 0 });
              }
            }
            c.continue();
          };
          req.onerror = () => rej(req.error);
          tx.onabort = () => rej(tx.error || new Error('IDB dedupe cursor aborted'));
        });
      } catch (_) { return 0; }

      const idsToDelete = [];
      for (const [, list] of groups) {
        if (list.length < 2) continue;
        // Keeper preference: queue/current reference > canonical gdrive id > oldest record.
        list.sort((a, b) => {
          const ra = protectedIds.has(a.id) ? 1 : 0;
          const rb = protectedIds.has(b.id) ? 1 : 0;
          if (ra !== rb) return rb - ra;
          const ga = /^gdrive_/.test(a.id || '') ? 1 : 0;
          const gb = /^gdrive_/.test(b.id || '') ? 1 : 0;
          if (ga !== gb) return gb - ga;
          return (a.syncedAt || 0) - (b.syncedAt || 0);
        });
        const keeper = list[0];
        for (let i = 1; i < list.length; i++) {
          const dup = list[i];
          if (dup.id === keeper.id) continue;
          if (protectedIds.has(dup.id)) continue; // never delete an actively referenced song
          idsToDelete.push(dup.id);
        }
      }

      if (!idsToDelete.length) return 0;
      for (const id of idsToDelete) {
        try { await deleteSongFromDB(id); } catch (_) {}
      }
      try { await refreshDriveCachedIdSet(); } catch (_) {}
      try { refreshOfflineSongCountButton(); } catch (_) {}
      try { if (typeof renderDriveLibraryList === 'function') renderDriveLibraryList(); } catch (_) {}
      return idsToDelete.length;
    }

    async function getAllSongsFromDB() {
      const db = await openStageDatabase();
      return new Promise((res, rej) => {
        const tx = db.transaction('songs', 'readonly');
        const req = tx.objectStore('songs').getAll();
        req.onsuccess = () => res(req.result || []);
        req.onerror = () => rej(req.error);
        tx.onabort = () => rej(tx.error || new Error('IDB getAllSongs aborted'));
      });
    }

    async function getAllSongsMetaFromDB() {
      const db = await openStageDatabase();
      return new Promise((res, rej) => {
        const tx = db.transaction('songs', 'readonly');
        const out = [];
        const req = tx.objectStore('songs').openCursor();
        req.onsuccess = (e) => {
          const c = e.target.result;
          if (!c) return res(out);
          const s = c.value;
          if (s) {
            out.push({
              id: s.id,
              driveFileId: s.driveFileId || null,
              driveFolderId: s.driveFolderId || null,
              source: s.source || (String(s.id || '').startsWith('gdrive_') ? 'gdrive' : 'local'),
              fileSizeBytes: Number(s.fileSizeBytes) || (s.audioData ? s.audioData.byteLength : 0),
              fingerprint: s.fingerprint || null,
              syncedAt: s.syncedAt || null,
              title: s.title || '',
              fileName: s.fileName || '',
              songBpm: s.songBpm ?? 120,
              downbeatOffsetSec: s.downbeatOffsetSec ?? 0,
              pitchSemitones: s.pitchSemitones ?? 0,
              dataGainL: s.dataGainL ?? 1.0,
              dataGainR: s.dataGainR ?? 1.0,
              trimStartSec: s.trimStartSec ?? null,
              trimEndSec: s.trimEndSec ?? null,
              hasAudio: Boolean(s.hasAudio || (s.audioData && s.audioData.byteLength))
            });
          }
          c.continue();
        };
        req.onerror = () => rej(req.error);
        tx.onabort = () => rej(tx.error || new Error('IDB getAllSongsMeta aborted'));
      });
    }

    // Metadata only (no audio payload) — cheap enough to use on every UI refresh.
    async function getSongMetaByIdFromDB(songId) {
      const db = await openStageDatabase();
      return idbGetFrom(db, 'songs', songId);
    }

    // Full record incl. the audio payload, rehydrated from 'songAudio'. The payload is a fresh
    // structured clone, so callers may hand it straight to decodeAudioData.
    async function getSongByIdFromDB(songId) {
      const db = await openStageDatabase();
      const meta = await idbGetFrom(db, 'songs', songId);
      if (!meta) return null;
      if (meta.audioData && meta.audioData.byteLength) return meta; // legacy inline payload
      if (!meta.hasAudio) return meta;
      const audioRec = await idbGetFrom(db, 'songAudio', songId);
      if (!audioRec || !audioRec.audioData) return { ...meta, hasAudio: false };
      return { ...meta, audioData: audioRec.audioData, audioFromStore: true };
    }

    async function deleteSongFromDB(songId) {
      const db = await openStageDatabase();
      return new Promise((res, rej) => {
        const tx = db.transaction(['songs', 'songAudio', 'setlist'], 'readwrite');
        tx.objectStore('songs').delete(songId);
        tx.objectStore('songAudio').delete(songId);
        const cur = tx.objectStore('setlist').openCursor();
        cur.onsuccess = (e) => {
          const c = e.target.result;
          if (c) { if (c.value.songId === songId) c.delete(); c.continue(); }
        };
        tx.oncomplete = res;
        tx.onerror = () => rej(tx.error || new Error('IDB deleteSong error'));
        tx.onabort = () => rej(tx.error || new Error('IDB deleteSong aborted'));
      });
    }

    // ---- One-time storage compaction: move inline audio out of the 'songs' metadata store ----
    // Older builds kept the whole audio payload inside the song record, so ANY library listing,
    // dedupe run or metadata save had to read/rewrite tens of MB per song. Songs are now written
    // split; this sweeper converts the legacy records in the background, one song at a time, and
    // pauses itself whenever the stage is live.
    const SONG_AUDIO_SPLIT_FLAG = 'soulciety_song_audio_split_v1';
    let songAudioSplitRunning = false;
    let songAudioSplitDone = false;

    async function migrateInlineSongAudio() {
      if (songAudioSplitRunning || songAudioSplitDone) return;
      try { if (localStorage.getItem(SONG_AUDIO_SPLIT_FLAG) === '1') { songAudioSplitDone = true; return; } } catch (_) {}
      songAudioSplitRunning = true;
      let migrated = 0;
      try {
        const db = await openStageDatabase();
        const keys = await new Promise((res) => {
          try {
            const tx = db.transaction('songs', 'readonly');
            const rq = tx.objectStore('songs').getAllKeys();
            rq.onsuccess = () => res(rq.result || []);
            rq.onerror = () => res([]);
          } catch (_) { res([]); }
        });
        for (const key of keys) {
          // Never compete with live playback.
          while (state.isRunning || state.isDataPlaying) {
            await new Promise((r) => setTimeout(r, 1500));
          }
          const rec = await idbGetFrom(db, 'songs', key);
          const audio = rec && rec.audioData;
          if (!audio || !audio.byteLength) continue;
          const fingerprint = rec.fingerprint || computeAudioFingerprint(audio);
          const meta = { ...rec };
          delete meta.audioData;
          delete meta.audioFromStore;
          meta.id = meta.id || key;
          meta.hasAudio = true;
          meta.fingerprint = fingerprint;
          if (!Number(meta.fileSizeBytes)) meta.fileSizeBytes = audio.byteLength;
          await new Promise((res, rej) => {
            const tx = db.transaction(['songs', 'songAudio'], 'readwrite');
            tx.objectStore('songAudio').put({ id: meta.id, audioData: audio, fingerprint });
            tx.objectStore('songs').put(meta);
            tx.oncomplete = res;
            tx.onerror = () => rej(tx.error);
            tx.onabort = () => rej(tx.error);
          });
          migrated++;
          await new Promise((r) => setTimeout(r, 0));
        }
        try { localStorage.setItem(SONG_AUDIO_SPLIT_FLAG, '1'); } catch (_) {}
        songAudioSplitDone = true;
      } catch (_) {
        // Leave the flag unset — the next launch picks up whatever is left.
      } finally {
        songAudioSplitRunning = false;
      }
      if (migrated) {
        try { refreshOfflineSongCountButton(); } catch (_) {}
      }
    }

    async function addSetlistItemToDB(item) {
      const db = await openStageDatabase();
      return new Promise((res, rej) => {
        const tx = db.transaction('setlist', 'readwrite');
        tx.objectStore('setlist').put(item);
        tx.oncomplete = res;
        tx.onerror = () => rej(tx.error || new Error('IDB addSetlist error'));
        tx.onabort = () => rej(tx.error || new Error('IDB addSetlist aborted'));
      });
    }

    async function clearAndReplaceSetlistInDB(items) {
      const db = await openStageDatabase();
      return new Promise((res, rej) => {
        const tx = db.transaction('setlist', 'readwrite');
        const st = tx.objectStore('setlist');
        st.clear();
        items.forEach((item, idx) => {
          st.put({
            queueId: item.queueId || `q_${Date.now()}_${idx}`,
            songId: item.songId, title: item.title,
            songBpm: item.songBpm ?? 120, pitchSemitones: item.pitchSemitones ?? 0,
            speedBpm: (typeof item.speedBpm === 'number' && item.speedBpm > 0) ? item.speedBpm : null,
            dataGainL: item.dataGainL ?? 1.0, dataGainR: item.dataGainR ?? 1.0, order: idx
          });
        });
        tx.oncomplete = res;
        tx.onerror = () => rej(tx.error || new Error('IDB replaceSetlist error'));
        tx.onabort = () => rej(tx.error || new Error('IDB replaceSetlist aborted'));
      });
    }

    async function getAllSetlistItemsFromDB() {
      const db = await openStageDatabase();
      return new Promise((res, rej) => {
        const tx = db.transaction('setlist', 'readonly');
        const req = tx.objectStore('setlist').getAll();
        req.onsuccess = () => res((req.result || []).sort((a, b) => a.order - b.order));
        req.onerror = () => rej(req.error);
        tx.onabort = () => rej(tx.error || new Error('IDB getSetlist aborted'));
      });
    }

    async function removeSetlistItemFromDB(queueId) {
      const db = await openStageDatabase();
      return new Promise((res, rej) => {
        const tx = db.transaction('setlist', 'readwrite');
        tx.objectStore('setlist').delete(queueId);
        tx.oncomplete = res;
        tx.onerror = () => rej(tx.error || new Error('IDB removeSetlist error'));
        tx.onabort = () => rej(tx.error || new Error('IDB removeSetlist aborted'));
      });
    }

    async function saveSettingToDB(key, value) {
      const db = await openStageDatabase();
      return new Promise((res, rej) => {
        const tx = db.transaction('settings', 'readwrite');
        tx.objectStore('settings').put({ key, value });
        tx.oncomplete = res;
        tx.onerror = () => rej(tx.error || new Error('IDB saveSetting error'));
        tx.onabort = () => rej(tx.error || new Error('IDB saveSetting aborted'));
      });
    }

    async function loadSettingFromDB(key) {
      const db = await openStageDatabase();
      return new Promise((res, rej) => {
        const tx = db.transaction('settings', 'readonly');
        const req = tx.objectStore('settings').get(key);
        req.onsuccess = () => res(req.result ? req.result.value : null);
        req.onerror = () => rej(req.error);
        tx.onabort = () => rej(tx.error || new Error('IDB loadSetting aborted'));
      });
    }

    const MAX_SEQ_STEPS = 128;

    const percussionInstruments = [
      { id: 'conga_hi',   name: 'CONGA HI',      gain: 1.00, urls: { 1: './audio/conca-1-low.wav', 2: './audio/conca-1-p2.wav', 3: './audio/conca-1-mid.wav', 4: './audio/conca-1-hi.wav' },      buffers: { 1: null, 2: null, 3: null, 4: null }, steps: [0,0,2,0, 0,0,2,0, 0,0,2,0, 0,0,3,2] },
      { id: 'conga_hi_m', name: 'CONGA HI MUTE', gain: 0.90, urls: { 1: './audio/conca-1-mute-low.wav', 2: './audio/conca-1-mute-p2.wav', 3: './audio/conca-1-mute-mid.wav', 4: './audio/conca-1-mute-hi.wav' }, buffers: { 1: null, 2: null, 3: null, 4: null }, steps: [2,0,0,0, 2,0,0,0, 2,0,0,0, 2,0,0,0] },
      { id: 'conga_lo',   name: 'CONGA LO',      gain: 1.05, urls: { 1: './audio/conca-2-low.wav', 2: './audio/conca-2-p2.wav', 3: './audio/conca-2-mid.wav', 4: './audio/conca-2-hi.wav' },      buffers: { 1: null, 2: null, 3: null, 4: null }, steps: [0,0,0,0, 0,0,3,0, 0,0,0,0, 3,0,2,0] },
      { id: 'conga_lo_m', name: 'CONGA LO MUTE', gain: 0.90, urls: { 1: './audio/conca-2-mute-low.wav', 2: './audio/conca-2-mute-p2.wav', 3: './audio/conca-2-mute-mid.wav', 4: './audio/conca-2-mute-hi.wav' }, buffers: { 1: null, 2: null, 3: null, 4: null }, steps: Array(16).fill(0) },
      { id: 'bongo_hi',   name: 'BONGO HI',      gain: 0.88, urls: { 1: './audio/bongo-1-low.wav', 2: './audio/bongo-1-p2.wav', 3: './audio/bongo-1-mid.wav', 4: './audio/bongo-1-hi.wav' },      buffers: { 1: null, 2: null, 3: null, 4: null }, steps: [2,0,1,0, 2,0,1,0, 2,0,1,0, 2,0,3,0] },
      { id: 'bongo_hi_m', name: 'BONGO HI MUTE', gain: 0.85, urls: { 1: './audio/bongo-1-mute-low.wav', 2: './audio/bongo-1-mute-p2.wav', 3: './audio/bongo-1-mute-mid.wav', 4: './audio/bongo-1-mute-hi.wav' }, buffers: { 1: null, 2: null, 3: null, 4: null }, steps: Array(16).fill(0) },
      { id: 'bongo_lo',   name: 'BONGO LO',      gain: 0.92, urls: { 1: './audio/bongo-2-low.wav', 2: './audio/bongo-2-p2.wav', 3: './audio/bongo-2-mid.wav', 4: './audio/bongo-2-hi.wav' },      buffers: { 1: null, 2: null, 3: null, 4: null }, steps: [0,0,0,0, 0,0,2,0, 0,0,0,0, 0,0,2,1] },
      { id: 'bongo_lo_m', name: 'BONGO LO MUTE', gain: 0.85, urls: { 1: './audio/bongo-2-mute-low.wav', 2: './audio/bongo-2-mute-mid.wav', 3: './audio/bongo-2-mute-hi.wav' }, buffers: { 1: null, 2: null, 3: null }, steps: Array(16).fill(0) },
      { id: 'cowbell_1', name: 'COWBELL 1',       gain: 0.85, urls: { 1: './audio/cowbell-1-low.wav', 2: './audio/cowbell-1-p2.wav', 3: './audio/cowbell-1-mid.wav', 4: './audio/cowbell-1-hi.wav' }, buffers: { 1: null, 2: null, 3: null, 4: null }, steps: Array(16).fill(0) },
      { id: 'cowbell_2', name: 'COWBELL 2',       gain: 0.85, urls: { 1: './audio/cowbell-2-low.wav', 2: './audio/cowbell-2-p2.wav', 3: './audio/cowbell-2-mid.wav', 4: './audio/cowbell-2-hi.wav' }, buffers: { 1: null, 2: null, 3: null, 4: null }, steps: Array(16).fill(0) },
      { id: 'cowbell_3', name: 'COWBELL 3',       gain: 0.85, urls: { 1: './audio/cowbell-3-low.wav', 2: './audio/cowbell-3-p2.wav', 3: './audio/cowbell-3-mid.wav', 4: './audio/cowbell-3-hi.wav' }, buffers: { 1: null, 2: null, 3: null, 4: null }, steps: Array(16).fill(0) },
      { id: 'khong_lg',  name: 'ฆ้อง ใหญ่',       gain: 0.90, urls: { 1: './audio/khong-large.wav' },                       buffers: { 1: null }, steps: Array(16).fill(0) },
      { id: 'khong_md',  name: 'ฆ้อง กลาง',       gain: 0.88, urls: { 1: './audio/khong-medium.wav' },                      buffers: { 1: null }, steps: Array(16).fill(0) },
      { id: 'khong_sm',  name: 'ฆ้อง เล็ก',       gain: 2.20, urls: { 1: './audio/khong-small.wav' },                       buffers: { 1: null }, steps: Array(16).fill(0) },
      { id: 'shaker_hi', name: 'SHAKER HI',    gain: 0.42, urls: { 1: './audio/shaker-hi-low.wav', 2: './audio/shaker-hi-p2.wav', 3: './audio/shaker-hi-mid.wav', 4: './audio/shaker-hi-hi.wav' }, buffers: { 1: null, 2: null, 3: null, 4: null }, steps: Array(16).fill(0) },
      { id: 'shaker_lo', name: 'SHAKER LOW',   gain: 0.45, urls: { 1: './audio/shaker-low-low.wav', 2: './audio/shaker-low-p2.wav', 3: './audio/shaker-low-mid.wav', 4: './audio/shaker-low-hi.wav' }, buffers: { 1: null, 2: null, 3: null, 4: null }, steps: Array(16).fill(0) },
      { id: 'tambourine', name: 'TAMBOURINE',    gain: 0.55, urls: { 1: './audio/tambourine-low.wav', 2: './audio/tambourine-p2.wav', 3: './audio/tambourine-mid.wav', 4: './audio/tambourine-hi.wav' }, buffers: { 1: null, 2: null, 3: null, 4: null }, steps: Array(16).fill(0) },
      { id: 'claps',      name: 'CLAPS',          gain: 0.88, urls: { 1: './audio/claps-low.wav',        2: './audio/claps-p2.wav',        3: './audio/claps-mid.wav',        4: './audio/claps-hi.wav' },        buffers: { 1: null, 2: null, 3: null, 4: null }, steps: Array(16).fill(0) },
      { id: 'guiro_1',   name: 'GUIRO 1',         gain: 0.85, urls: { 1: './audio/guiro-1-low.wav',      2: './audio/guiro-1-p2.wav',      3: './audio/guiro-1-mid.wav',      4: './audio/guiro-1-hi.wav' },     buffers: { 1: null, 2: null, 3: null, 4: null }, steps: Array(16).fill(0) },
      { id: 'guiro_2',   name: 'GUIRO 2',         gain: 0.85, urls: { 1: './audio/guiro-2-low.wav',      2: './audio/guiro-2-p2.wav',      3: './audio/guiro-2-mid.wav',      4: './audio/guiro-2-hi.wav' },     buffers: { 1: null, 2: null, 3: null, 4: null }, steps: Array(16).fill(0) },
      { id: 'timb14o',   name: 'TIMBALE 14 OPEN', gain: 0.95, urls: { 1: './audio/timbale-14-open-low.wav', 2: './audio/timbale-14-open-p2.wav', 3: './audio/timbale-14-open-mid.wav', 4: './audio/timbale-14-open-hi.wav' }, buffers: { 1: null, 2: null, 3: null, 4: null }, steps: Array(16).fill(0) },
      { id: 'timb14r',   name: 'TIMBALE 14 RIM',  gain: 0.92, urls: { 1: './audio/timbale-14-rim-low.wav',  2: './audio/timbale-14-rim-p2.wav',  3: './audio/timbale-14-rim-mid.wav',  4: './audio/timbale-14-rim-hi.wav' },  buffers: { 1: null, 2: null, 3: null, 4: null }, steps: Array(16).fill(0) },
      { id: 'timb15o',   name: 'TIMBALE 15 OPEN', gain: 0.95, urls: { 1: './audio/timbale-15-open-low.wav', 2: './audio/timbale-15-open-p2.wav', 3: './audio/timbale-15-open-mid.wav', 4: './audio/timbale-15-open-hi.wav' }, buffers: { 1: null, 2: null, 3: null, 4: null }, steps: Array(16).fill(0) },
      { id: 'timb15r',   name: 'TIMBALE 15 RIM',  gain: 0.92, urls: { 1: './audio/timbale-15-rim-low.wav',  2: './audio/timbale-15-rim-p2.wav',  3: './audio/timbale-15-rim-mid.wav',  4: './audio/timbale-15-rim-hi.wav' },  buffers: { 1: null, 2: null, 3: null, 4: null }, steps: Array(16).fill(0) },
      { id: 'glong2_s',  name: 'กลองสองหน้า หน้าเล็ก', gain: 0.90, urls: { 1: './audio/glong2-small-soft.wav', 2: './audio/glong2-small-hard.wav' }, buffers: { 1: null, 2: null }, steps: Array(16).fill(0) },
      { id: 'glong2_L',  name: 'กลองสองหน้า หน้าใหญ่', gain: 0.90, urls: { 1: './audio/glong2-large-soft.wav', 2: './audio/glong2-large-hard.wav' }, buffers: { 1: null, 2: null }, steps: Array(16).fill(0) },
      { id: 'glong2_c',  name: 'กลองสองหน้า ตีปิด',    gain: 0.90, urls: { 1: './audio/glong2-closed-soft.wav', 2: './audio/glong2-closed-hard.wav' }, buffers: { 1: null, 2: null }, steps: Array(16).fill(0) },
      { id: 'chaab_mo',  name: 'ฉาบกลาง เปิด',     gain: 0.88, urls: { 1: './audio/chaab-md-open.wav'  }, buffers: { 1: null }, steps: Array(16).fill(0) },
      { id: 'chaab_mc',  name: 'ฉาบกลาง ปิด',     gain: 0.85, urls: { 1: './audio/chaab-md-close.wav' }, buffers: { 1: null }, steps: Array(16).fill(0) },
      { id: 'chaab_lo',  name: 'ฉาบใหญ่ เปิด',     gain: 0.88, urls: { 1: './audio/chaab-lg-open.wav'  }, buffers: { 1: null }, steps: Array(16).fill(0) },
      { id: 'chaab_lc',  name: 'ฉาบใหญ่ ปิด',     gain: 1.35, urls: { 1: './audio/chaab-lg-close.wav' }, buffers: { 1: null }, steps: Array(16).fill(0) },
      { id: 'pomang_1', name: 'เปิงมาง 1',      gain: 0.90, urls: { 1: './audio/pomang_1.wav' }, buffers: { 1: null }, steps: Array(16).fill(0) },
      { id: 'pomang_2', name: 'เปิงมาง 2',      gain: 0.90, urls: { 1: './audio/pomang_2.wav' }, buffers: { 1: null }, steps: Array(16).fill(0) },
      { id: 'pomang_3', name: 'เปิงมาง 3',      gain: 0.90, urls: { 1: './audio/pomang_3.wav' }, buffers: { 1: null }, steps: Array(16).fill(0) },
      { id: 'pomang_4', name: 'เปิงมาง 4',      gain: 0.90, urls: { 1: './audio/pomang_4.wav' }, buffers: { 1: null }, steps: Array(16).fill(0) },
      { id: 'pomang_m', name: 'เปิงมาง มิ้ว',    gain: 0.88, urls: { 1: './audio/pomang_m.wav' }, buffers: { 1: null }, steps: Array(16).fill(0) },
      { id: 'ching_open',  name: 'ฉิ่ง เปิด',   gain: 0.85, urls: { 1: './audio/ching-open.wav' },  buffers: { 1: null }, steps: Array(16).fill(0) },
      { id: 'ching_close', name: 'ฉิ่ง ปิด',   gain: 0.82, urls: { 1: './audio/ching-close.wav' }, buffers: { 1: null }, steps: Array(16).fill(0) }
    ];

    // Curated default groove (Thai stage hybrid: Latin conga/bongo + Thai ching/chaab/khong + shaker/guiro).
    // 1 = soft (ghost), 2 = medium, 3 = hard accent — accents land on beats for a forward-driving pocket.
    const DEFAULT_GROOVE_STEPS = {
      conga_lo:    [3,0,0,0, 0,0,2,0, 2,0,0,0, 0,0,2,0],
      conga_hi:    [0,0,2,0, 0,0,3,0, 0,0,2,0, 0,0,3,0],
      bongo_hi:    [2,0,1,0, 2,0,1,0, 2,0,1,0, 2,0,2,1],
      ching_open:  [2,0,0,0, 0,0,0,0, 2,0,0,0, 0,0,0,0],
      ching_close: [0,0,0,0, 2,0,0,0, 0,0,0,0, 2,0,0,0],
      chaab_mo:    [0,0,2,0, 0,0,2,0, 0,0,2,0, 0,0,2,0],
      khong_lg:    [3,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0],
      shaker_hi:   [2,0,1,0, 2,0,1,0, 2,0,1,0, 2,0,1,0],
      guiro_2:     [3,0,0,0, 0,0,0,0, 2,0,0,0, 0,0,0,0],
      guiro_1:     [0,0,0,0, 2,0,0,0, 0,0,0,0, 2,0,0,0]
    };
    Object.keys(DEFAULT_GROOVE_STEPS).forEach((id) => {
      const inst = percussionInstruments.find((i) => i.id === id);
      if (inst) inst.steps = [...DEFAULT_GROOVE_STEPS[id]];
    });

    // Percussion category for the sound-selection picker: 'int' = international/world, 'thai' = Thai.
    // Both categories stay fully usable together — this only groups the picker UI for easy selection.
    const PERC_CAT = {
      conga_hi: 'int', conga_hi_m: 'int', conga_lo: 'int', conga_lo_m: 'int',
      bongo_hi: 'int', bongo_hi_m: 'int', bongo_lo: 'int', bongo_lo_m: 'int',
      cowbell_1: 'int', cowbell_2: 'int', cowbell_3: 'int',
      shaker_hi: 'int', shaker_lo: 'int', tambourine: 'int', claps: 'int',
      guiro_1: 'int', guiro_2: 'int', timb14o: 'int', timb14r: 'int', timb15o: 'int', timb15r: 'int',
      glong2_s: 'thai', glong2_L: 'thai', glong2_c: 'thai',
      khong_lg: 'thai', khong_md: 'thai', khong_sm: 'thai',
      chaab_mo: 'thai', chaab_mc: 'thai', chaab_lo: 'thai', chaab_lc: 'thai',
      pomang_1: 'thai', pomang_2: 'thai', pomang_3: 'thai', pomang_4: 'thai', pomang_m: 'thai',
      ching_open: 'thai', ching_close: 'thai'
    };

    // Percussion families for collapsing same-family instruments into one expandable grid row.
    // Members listed in grid display order; instruments not listed here stay as standalone rows.
    const PERC_GROUPS = [
      { id: 'conga',   label: 'CONGA',        members: ['conga_hi', 'conga_hi_m', 'conga_lo', 'conga_lo_m'] },
      { id: 'bongo',   label: 'BONGO',        members: ['bongo_hi', 'bongo_hi_m', 'bongo_lo', 'bongo_lo_m'] },
      { id: 'cowbell', label: 'COWBELL',      members: ['cowbell_1', 'cowbell_2', 'cowbell_3'] },
      { id: 'khong',   label: 'ฆ้อง',         members: ['khong_lg', 'khong_md', 'khong_sm'] },
      { id: 'shaker',  label: 'SHAKER',       members: ['shaker_hi', 'shaker_lo'] },
      { id: 'guiro',   label: 'GUIRO',        members: ['guiro_1', 'guiro_2'] },
      { id: 'timbale', label: 'TIMBALE',      members: ['timb14o', 'timb14r', 'timb15o', 'timb15r'] },
      { id: 'glong2',  label: 'กลองสองหน้า',  members: ['glong2_s', 'glong2_L', 'glong2_c'] },
      { id: 'chaab',   label: 'ฉาบ',          members: ['chaab_mo', 'chaab_mc', 'chaab_lo', 'chaab_lc'] },
      { id: 'pomang',  label: 'เปิงมาง',      members: ['pomang_1', 'pomang_2', 'pomang_3', 'pomang_4', 'pomang_m'] },
      { id: 'ching',   label: 'ฉิ่ง',          members: ['ching_open', 'ching_close'] }
    ];
    const percGroupOfId = {};
    PERC_GROUPS.forEach((g) => { g.members.forEach((id) => { percGroupOfId[id] = g; }); });
    const percExpandedGroups = new Set();

    // Ordered render units: each family becomes ONE unit, ungrouped instruments stay standalone.
    // Shared by the GROOVE grid rows and the LIVE PAD sound browser so grouping stays consistent.
    function percOrderedUnits() {
      const units = [];
      const handled = new Set();
      percussionInstruments.forEach((inst) => {
        if (handled.has(inst.id)) return;
        const grp = percGroupOfId[inst.id];
        if (grp) { units.push({ type: 'group', grp }); grp.members.forEach((m) => handled.add(m)); }
        else { units.push({ type: 'inst', inst }); handled.add(inst.id); }
      });
      return units;
    }

    // Legacy groove/velocity lane ids → actual sampled instrument ids.
    // The factory patterns/velocity grids were authored before the drum library was re-sampled and
    // still reference cowbell / ching / chub / chab / gong which no longer exist as instruments.
    // Without this mapping those lanes are SILENT (e.g. Thai cymbal+gong lanes, Latin cowbell).
    const PERC_LANE_ALIASES = {
      cowbell: ['cowbell_1'],
      ching:   ['ching_open'],
      chub:    ['ching_close'],
      chab:    ['chaab_mo'],
      gong:    ['khong_lg']
    };
    // Reverse map: real instrument id → legacy velocity-preset lane (covers ALL 38 instruments so none get stuck at flat 80).
    const PERC_INST_TO_LANE = {
      cowbell_1: 'cowbell', cowbell_2: 'cowbell', cowbell_3: 'cowbell',
      ching_open: 'ching', ching_close: 'chub',
      chaab_mo: 'chab', chaab_mc: 'chab', chaab_lo: 'chab', chaab_lc: 'chab',
      khong_lg: 'gong', khong_md: 'gong', khong_sm: 'gong',
      shaker_hi: 'bongo_hi', shaker_lo: 'bongo_hi',
      tambourine: 'bongo_hi', guiro_1: 'bongo_hi', guiro_2: 'bongo_hi',
      claps: 'conga_hi_m',
      timb14o: 'conga_hi', timb15o: 'conga_hi',
      timb14r: 'cowbell', timb15r: 'cowbell',
      glong2_L: 'conga_lo', glong2_s: 'conga_hi', glong2_c: 'conga_hi_m',
      pomang_1: 'bongo_hi', pomang_2: 'bongo_hi', pomang_3: 'bongo_hi', pomang_4: 'bongo_hi',
      pomang_m: 'bongo_hi_m'
    };

    // ===== PERCUSSION FIXED GRID VELOCITY FORMULA PRESETS (ported from Rhythm Box) =====
    const VELOCITY_PRESET_OFF_ID = 'off';
    const VELOCITY_GRID_STEPS = 16;
    const VELOCITY_STEP_LABELS = ['1', 'e', '&', 'a', '2', 'e', '&', 'a', '3', 'e', '&', 'a', '4', 'e', '&', 'a'];
    const VELOCITY_BALANCE_ANCHOR_ID = 'mf';
    const VEL_LS_PRESETS_KEY = 'soulciety_perc_vel_presets_v1';
    const VEL_LS_ACTIVE_KEY = 'soulciety_perc_vel_active_v1';
    const VEL_LS_AUTOBAL_KEY = 'soulciety_perc_vel_autobal_v1';

    function velFlat16(v) { return Array(16).fill(v); }

    // 4 Musical Dynamic Presets (pp / p / mf / ff) mapped directly to the 4 real sample layers
    // (Layer boundaries: pp 1-56 | p 57-86 | mf 87-113 | ff 114-127)
    const BUILTIN_VELOCITY_PRESETS = [
      {
        id: 'pp', name: 'pp · Pianissimo (เบานุ่มมาก)', builtin: true,
        description: 'ไดนามิคเบานุ่มมาก (Layer 1 pp · vel 24–46) เหมาะกับท่อนอินโทร/เพลงช้า/อะคูสติก',
        grid: {
          conga_hi:   [ 44, 28, 38, 28, 42, 28, 38, 28, 44, 28, 38, 28, 42, 28, 40, 30],
          conga_hi_m: [ 40, 24, 34, 24, 38, 24, 34, 24, 40, 24, 34, 24, 38, 24, 36, 26],
          conga_lo:   [ 46, 30, 40, 30, 44, 30, 40, 30, 46, 30, 40, 30, 44, 30, 42, 32],
          conga_lo_m: [ 40, 24, 34, 24, 38, 24, 34, 24, 40, 24, 34, 24, 38, 24, 36, 26],
          bongo_hi:   [ 42, 26, 36, 26, 40, 26, 36, 26, 42, 26, 36, 26, 40, 26, 38, 28],
          bongo_hi_m: [ 38, 24, 32, 24, 36, 24, 32, 24, 38, 24, 32, 24, 36, 24, 34, 26],
          bongo_lo:   [ 44, 28, 38, 28, 42, 28, 38, 28, 44, 28, 38, 28, 42, 28, 40, 30],
          bongo_lo_m: [ 38, 24, 32, 24, 36, 24, 32, 24, 38, 24, 32, 24, 36, 24, 34, 26],
          cowbell:    [ 42, 28, 36, 28, 40, 28, 36, 28, 42, 28, 36, 28, 40, 28, 38, 30],
          ching:      [ 44, 30, 38, 30, 42, 30, 38, 30, 44, 30, 38, 30, 42, 30, 40, 32],
          chub:       [ 46, 32, 40, 32, 44, 32, 40, 32, 46, 32, 40, 32, 44, 32, 42, 34],
          chab:       [ 40, 26, 36, 26, 38, 26, 36, 26, 40, 26, 36, 26, 38, 26, 38, 28],
          gong:       [ 46, 34, 40, 34, 44, 34, 40, 34, 46, 34, 40, 34, 44, 34, 42, 36]
        }
      },
      {
        id: 'p', name: 'p · Piano (เบา-นุ่มนวล)', builtin: true,
        description: 'ไดนามิคเบานุ่มนวล (Layer 2 p · vel 56–76) เหมาะกับท่อน Verse / เพลงป๊อปนุ่มๆ',
        grid: {
          conga_hi:   [ 74, 58, 68, 58, 72, 58, 68, 58, 74, 58, 68, 58, 72, 58, 70, 60],
          conga_hi_m: [ 70, 56, 64, 56, 68, 56, 64, 56, 70, 56, 64, 56, 68, 56, 66, 58],
          conga_lo:   [ 76, 60, 70, 60, 74, 60, 70, 60, 76, 60, 70, 60, 74, 60, 72, 62],
          conga_lo_m: [ 70, 56, 64, 56, 68, 56, 64, 56, 70, 56, 64, 56, 68, 56, 66, 58],
          bongo_hi:   [ 72, 56, 66, 56, 70, 56, 66, 56, 72, 56, 66, 56, 70, 56, 68, 58],
          bongo_hi_m: [ 68, 54, 62, 54, 66, 54, 62, 54, 68, 54, 62, 54, 66, 54, 64, 56],
          bongo_lo:   [ 74, 58, 68, 58, 72, 58, 68, 58, 74, 58, 68, 58, 72, 58, 70, 60],
          bongo_lo_m: [ 68, 54, 62, 54, 66, 54, 62, 54, 68, 54, 62, 54, 66, 54, 64, 56],
          cowbell:    [ 72, 58, 66, 58, 70, 58, 66, 58, 72, 58, 66, 58, 70, 58, 68, 60],
          ching:      [ 72, 58, 66, 58, 70, 58, 66, 58, 72, 58, 66, 58, 70, 58, 68, 60],
          chub:       [ 74, 60, 68, 60, 72, 60, 68, 60, 74, 60, 68, 60, 72, 60, 70, 62],
          chab:       [ 68, 56, 64, 56, 66, 56, 64, 56, 68, 56, 64, 56, 66, 56, 66, 58],
          gong:       [ 76, 64, 70, 64, 74, 64, 70, 64, 76, 64, 70, 64, 74, 64, 72, 66]
        }
      },
      {
        id: 'mf', name: 'mf · Mezzo-Forte (กลาง-สมดุล)', builtin: true,
        description: 'ไดนามิคกลางสมดุล (Layer 3 mf · vel 84–104) มาตรฐานเล่นสดบนเวที',
        grid: {
          conga_hi:   [102, 84, 94, 84, 98, 84, 96, 84,102, 84, 94, 84, 98, 84, 96, 86],
          conga_hi_m: [ 96, 82, 88, 82, 94, 82, 90, 82, 96, 82, 88, 82, 94, 82, 90, 84],
          conga_lo:   [104, 86, 96, 86,100, 86, 98, 86,104, 86, 96, 86,100, 86, 98, 88],
          conga_lo_m: [ 96, 82, 88, 82, 94, 82, 90, 82, 96, 82, 88, 82, 94, 82, 90, 84],
          bongo_hi:   [100, 84, 92, 84, 96, 84, 94, 84,100, 84, 92, 84, 96, 84, 94, 86],
          bongo_hi_m: [ 94, 80, 86, 80, 92, 80, 88, 80, 94, 80, 86, 80, 92, 80, 88, 82],
          bongo_lo:   [102, 84, 94, 84, 98, 84, 96, 84,102, 84, 94, 84, 98, 84, 96, 86],
          bongo_lo_m: [ 94, 80, 86, 80, 92, 80, 88, 80, 94, 80, 86, 80, 92, 80, 88, 82],
          cowbell:    [100, 84, 92, 84, 96, 84, 92, 84,100, 84, 92, 84, 96, 84, 94, 86],
          ching:      [ 98, 84, 90, 84, 96, 84, 90, 84, 98, 84, 90, 84, 96, 84, 92, 86],
          chub:       [102, 86, 94, 86,100, 86, 94, 86,102, 86, 94, 86,100, 86, 96, 88],
          chab:       [ 96, 82, 90, 82, 94, 82, 90, 82, 96, 82, 90, 82, 94, 82, 92, 84],
          gong:       [104, 88, 96, 88,100, 88, 96, 88,104, 88, 96, 88,100, 88, 98, 90]
        }
      },
      {
        id: 'ff', name: 'ff · Fortissimo (หนักแน่นเต็มแรง)', builtin: true,
        description: 'ไดนามิคหนักแน่นพุ่งเต็มแรง (Layer 4 ff · vel 114–127) เหมาะกับท่อนฮุก/ลำซิ่ง/มันส์สุด',
        grid: {
          conga_hi:   [126,114,120,114,124,114,122,114,126,114,120,114,124,114,122,116],
          conga_hi_m: [122,112,118,112,120,112,118,112,122,112,118,112,120,112,118,114],
          conga_lo:   [127,116,122,116,125,116,124,116,127,116,122,116,125,116,124,118],
          conga_lo_m: [122,112,118,112,120,112,118,112,122,112,118,112,120,112,118,114],
          bongo_hi:   [125,114,120,114,123,114,120,114,125,114,120,114,123,114,122,116],
          bongo_hi_m: [120,112,116,112,118,112,116,112,120,112,116,112,118,112,116,114],
          bongo_lo:   [126,114,120,114,124,114,122,114,126,114,120,114,124,114,122,116],
          bongo_lo_m: [120,112,116,112,118,112,116,112,120,112,116,112,118,112,116,114],
          cowbell:    [126,114,120,114,124,114,120,114,126,114,120,114,124,114,122,116],
          ching:      [124,114,118,114,122,114,118,114,124,114,118,114,122,114,120,116],
          chub:       [126,116,120,116,124,116,120,116,126,116,120,116,124,116,122,118],
          chab:       [122,112,118,112,120,112,118,112,122,112,118,112,120,112,120,114],
          gong:       [127,118,122,118,125,118,122,118,127,118,122,118,125,118,124,120]
        }
      }
    ];

    function clampVelocity(v, fallback = 90) {
      const num = Number(v);
      if (!Number.isFinite(num)) return fallback;
      return Math.max(1, Math.min(127, Math.round(num)));
    }

    function cloneVelocityGrid(grid = {}) {
      const safeGrid = (grid && typeof grid === 'object') ? grid : {};
      const fallback = BUILTIN_VELOCITY_PRESETS[0].grid;
      const out = {};
      const defaultRow = Array(VELOCITY_GRID_STEPS).fill(80);
      percussionInstruments.forEach((inst) => {
        // Resolve by exact instrument id first, then via PERC_INST_TO_LANE alias so all 38
        // instruments inherit the preset's real dynamic curve instead of flat 80.
        const lane = PERC_INST_TO_LANE[inst.id];
        const src = Array.isArray(safeGrid[inst.id]) ? safeGrid[inst.id]
                  : (lane && Array.isArray(safeGrid[lane]) ? safeGrid[lane]
                  : (Array.isArray(fallback[inst.id]) ? fallback[inst.id]
                  : (lane && Array.isArray(fallback[lane]) ? fallback[lane] : defaultRow)));
        if (!Array.isArray(src) || src.length === 0) { out[inst.id] = defaultRow.slice(); return; }
        out[inst.id] = Array.from({ length: VELOCITY_GRID_STEPS }, (_, idx) =>
          clampVelocity(src[idx], src[idx])
        );
      });
      return out;
    }

    function cloneVelocityPreset(preset) {
      if (!preset) return null;
      return {
        id: preset.id,
        name: preset.name,
        builtin: Boolean(preset.builtin),
        description: preset.description || '',
        grid: cloneVelocityGrid(preset.grid)
      };
    }

    function getVelocityTierClass(vel) {
      const v = clampVelocity(vel, 80);
      if (v <= 45) return 'vel-tier-ghost';
      if (v <= 75) return 'vel-tier-soft';
      if (v <= 105) return 'vel-tier-med';
      return 'vel-tier-hard';
    }

    function loadCustomVelocityPresets() {
      if (typeof localStorage === 'undefined') return [];
      try {
        const raw = localStorage.getItem(VEL_LS_PRESETS_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        return parsed
          .filter((p) => p && typeof p.id === 'string' && p.id !== VELOCITY_PRESET_OFF_ID)
          .map((p) => ({
            id: p.id, name: String(p.name || 'Custom Formula'), builtin: false,
            description: String(p.description || 'สูตรเวโลซิตี้กำหนดเอง'), grid: cloneVelocityGrid(p.grid)
          }));
      } catch { return []; }
    }

    function saveCustomVelocityPresets(presets = []) {
      if (typeof localStorage === 'undefined') return;
      try {
        const clean = presets
          .filter((p) => p && !p.builtin && p.id && p.id !== VELOCITY_PRESET_OFF_ID)
          .map((p) => ({
            id: p.id, name: String(p.name || 'Custom Formula'), builtin: false,
            description: String(p.description || 'สูตรเวโลซิตี้กำหนดเอง'), grid: cloneVelocityGrid(p.grid)
          }));
        localStorage.setItem(VEL_LS_PRESETS_KEY, JSON.stringify(clean));
      } catch {}
    }

    function loadActiveVelocityPresetId() {
      if (typeof localStorage === 'undefined') return VELOCITY_PRESET_OFF_ID;
      try { return localStorage.getItem(VEL_LS_ACTIVE_KEY) || VELOCITY_PRESET_OFF_ID; }
      catch { return VELOCITY_PRESET_OFF_ID; }
    }

    function saveActiveVelocityPresetId(presetId) {
      if (typeof localStorage === 'undefined') return;
      try { localStorage.setItem(VEL_LS_ACTIVE_KEY, presetId || VELOCITY_PRESET_OFF_ID); } catch {}
    }

    function loadAutoBalanceEnabled() {
      if (typeof localStorage === 'undefined') return false;
      try { const raw = localStorage.getItem(VEL_LS_AUTOBAL_KEY); return raw === null ? false : raw === '1'; }
      catch { return false; }
    }

    function saveAutoBalanceEnabled(enabled) {
      if (typeof localStorage === 'undefined') return;
      try { localStorage.setItem(VEL_LS_AUTOBAL_KEY, enabled ? '1' : '0'); } catch {}
    }

    function getAllVelocityPresets(customPresets = []) {
      return [
        ...BUILTIN_VELOCITY_PRESETS.map(cloneVelocityPreset),
        ...customPresets.map(cloneVelocityPreset)
      ];
    }

    function findVelocityPresetById(presetId, customPresets = []) {
      if (!presetId || presetId === VELOCITY_PRESET_OFF_ID) return null;
      const builtin = BUILTIN_VELOCITY_PRESETS.find((p) => p.id === presetId);
      if (builtin) return cloneVelocityPreset(builtin);
      const custom = customPresets.find((p) => p.id === presetId);
      return custom ? cloneVelocityPreset(custom) : null;
    }

    function percStepToGrid16(stepIdx) {
      const g = getActivePercGrid();
      const spb = g.stepsPerBar || 16;
      const local = ((stepIdx % spb) + spb) % spb;
      if (spb === 16) return local % 16;
      if (spb === 8) return (local % 8) * 2;
      if (spb === 12 && g.stepsPerBeat === 3) return local % 12;
      if (spb === 12) return local % 12;
      if (spb === 6) { const m = [0, 1, 2, 3, 2, 3]; return m[local % 6]; }
      return Math.floor((local / spb) * 16) % 16;
    }

    function resolvePercPresetVelocity(preset, instId, stepIdx) {
      if (!preset || preset.id === VELOCITY_PRESET_OFF_ID || !preset.grid) return null;
      // Fall back to the legacy lane row so velocity formulas still shape the re-sampled
      // cymbal/gong/cowbell instruments (e.g. ching_open uses the old 'ching' velocity lane).
      const row = preset.grid[instId] || preset.grid[PERC_INST_TO_LANE[instId]];
      if (!Array.isArray(row) || row.length === 0) return null;
      const idx = percStepToGrid16(stepIdx);
      return clampVelocity(row[idx], 90);
    }

    function getRepresentativeLaneVelocity(row) {
      if (!Array.isArray(row) || row.length === 0) return 80;
      const sorted = row.map((v) => clampVelocity(v, 80)).sort((a, b) => b - a);
      const topCount = Math.max(1, Math.ceil(sorted.length / 2));
      const top = sorted.slice(0, topCount);
      const sumSq = top.reduce((acc, v) => acc + v * v, 0);
      return Math.max(1, Math.sqrt(sumSq / top.length));
    }

    function computeVelocityBalanceTrims(preset) {
      // Built-in dynamic presets (pp / p / mf / ff) MUST preserve their true dynamic loudness contrast
      // without Auto-Balance flattening pp up to ff. Only custom user presets receive gentle trim.
      const trims = {};
      const anchor = BUILTIN_VELOCITY_PRESETS.find((p) => p.id === VELOCITY_BALANCE_ANCHOR_ID) || BUILTIN_VELOCITY_PRESETS[2] || BUILTIN_VELOCITY_PRESETS[0];
      const isBuiltinDynamic = Boolean(preset && ['pp', 'p', 'mf', 'ff'].includes(preset.id));
      const isActive = Boolean(preset && preset.id !== VELOCITY_PRESET_OFF_ID && preset.grid && !isBuiltinDynamic);
      percussionInstruments.forEach((inst) => {
        if (!isActive || preset.id === anchor.id) {
          trims[inst.id] = { gainMult: 1.0, db: 0 };
          return;
        }
        const lane = PERC_INST_TO_LANE[inst.id];
        const refVel = getRepresentativeLaneVelocity(anchor.grid[inst.id] || (lane && anchor.grid[lane]));
        const curVel = getRepresentativeLaneVelocity(preset.grid[inst.id] || (lane && preset.grid[lane]));
        const exp = 0.45;
        const rawMult = Math.pow(refVel / curVel, exp);
        const gainMult = Math.round(Math.max(0.85, Math.min(1.15, rawMult)) * 10000) / 10000;
        const db = Math.round(20 * Math.log10(gainMult) * 10) / 10;
        trims[inst.id] = { gainMult, db: Object.is(db, -0) ? 0 : db };
      });
      return trims;
    }

    // ===== Velocity formula state (persisted) =====
    let customVelocityPresets = loadCustomVelocityPresets();
    let activeVelocityPresetId = loadActiveVelocityPresetId();
    let liveVelocityPreset = findVelocityPresetById(activeVelocityPresetId, customVelocityPresets);
    if (!liveVelocityPreset) activeVelocityPresetId = VELOCITY_PRESET_OFF_ID;
    let velAutoBalanceEnabled = loadAutoBalanceEnabled();
    let velModalDirty = false;
    let velocityBalanceTrims = null;
    let lastAuditionVelByLane = {};

    function recomputeVelocityBalanceTrims() {
      const active = Boolean(velAutoBalanceEnabled && liveVelocityPreset && liveVelocityPreset.id !== VELOCITY_PRESET_OFF_ID && liveVelocityPreset.grid);
      velocityBalanceTrims = active ? computeVelocityBalanceTrims(liveVelocityPreset) : null;
    }

    function populateVelocityPresetSelects() {
      const allPresets = getAllVelocityPresets(customVelocityPresets);
      const selects = [
        document.getElementById('percVelocityPreset'),
        document.getElementById('selVelModalPreset')
      ];
      selects.forEach((sel) => {
        if (!sel) return;
        sel.innerHTML = '';
        const optOff = document.createElement('option');
        optOff.value = VELOCITY_PRESET_OFF_ID;
        optOff.textContent = 'Vel: Off (ค่าเดิม)';
        sel.appendChild(optOff);
        const grpBuilt = document.createElement('optgroup');
        grpBuilt.label = 'Built-in Formulas';
        allPresets.filter((p) => p.builtin).forEach((p) => {
          const opt = document.createElement('option');
          opt.value = p.id;
          opt.textContent = p.name;
          grpBuilt.appendChild(opt);
        });
        sel.appendChild(grpBuilt);
        const customs = allPresets.filter((p) => !p.builtin);
        if (customs.length > 0) {
          const grpCustom = document.createElement('optgroup');
          grpCustom.label = 'Custom Formulas';
          customs.forEach((p) => {
            const opt = document.createElement('option');
            opt.value = p.id;
            opt.textContent = '★ ' + p.name;
            grpCustom.appendChild(opt);
          });
          sel.appendChild(grpCustom);
        }
        sel.value = activeVelocityPresetId;
      });
    }

    function syncPercVelUI() {
      const btnVel = document.getElementById('btnOpenPercVelocityModal');
      if (btnVel) btnVel.classList.toggle('is-active', Boolean(liveVelocityPreset));
      const btnBal = document.getElementById('percVelAutoBalBtn');
      if (btnBal) {
        btnBal.textContent = velAutoBalanceEnabled ? 'AUTO-BAL: ON' : 'AUTO-BAL: OFF';
        btnBal.classList.toggle('btn-eq-on', velAutoBalanceEnabled);
        btnBal.setAttribute('aria-pressed', String(velAutoBalanceEnabled));
      }
    }

    function updateVelocityModalHeaderState() {
      const badge = document.getElementById('velModalStatusBadge');
      const desc = document.getElementById('velModalDesc');
      const btnDelete = document.getElementById('btnVelDelete');
      const btnSave = document.getElementById('btnVelSave');
      const btnSaveAs = document.getElementById('btnVelSaveAs');
      const btnReset = document.getElementById('btnVelReset');
      const isActive = Boolean(liveVelocityPreset && liveVelocityPreset.id !== VELOCITY_PRESET_OFF_ID);
      if (badge) {
        badge.textContent = isActive ? (velModalDirty ? 'ACTIVE · UNSAVED' : 'ACTIVE · STRICT 100%') : 'OFF (ORIGINAL VELOCITY)';
        badge.classList.toggle('is-active', isActive);
      }
      if (desc) {
        desc.textContent = isActive
          ? `${liveVelocityPreset.description || 'สูตรเวโลซิตี้กำหนดเอง'} — บังคับใช้กับ Percussion ทั้งหมด 100%`
          : 'เลือกพรีเซ็ทด้านบนเพื่อบังคับใช้สูตรเวโลซิตี้ตายตัวกับ Percussion ทั้งหมด';
      }
      if (btnDelete) btnDelete.disabled = !isActive || Boolean(liveVelocityPreset && liveVelocityPreset.builtin);
      if (btnSave) btnSave.disabled = !isActive;
      if (btnSaveAs) btnSaveAs.disabled = !isActive;
      if (btnReset) btnReset.disabled = !isActive;
    }

    function auditionPercussionLane(inst, vel) {
      try {
        triggerPercussionLayer(inst, 3, (audioCtx ? audioCtx.currentTime : 0) + 0.02, clampVelocity(vel, 90), true);
      } catch (_) {}
    }

    // Robust audition helper: ensures the audio graph is up and running before
    // triggering a sound, so tapping any instrument chip / pad is always audible.
    async function auditionPercSound(inst, vel) {
      try {
        await initAudioGraph();
        await ensureAudioRunning();
        await ensureInstrumentBuffers(inst);
        // Auditions always route to the always-on preview bus (audible even when the sequencer
        // is stopped). Follow the perc fader, but keep a clearly audible centered level.
        if (percPreviewGainL && percPreviewGainR) {
          let lvl = Math.max(Number(state.percGainL) || 0, Number(state.percGainR) || 0);
          if (!(lvl > 0.1)) lvl = 0.85;
          // audition bus bypasses the perc bus stage, so apply the same headroom trim here
          lvl *= PERC_BUS_TRIM;
          const now = audioCtx.currentTime;
          percPreviewGainL.gain.setTargetAtTime(lvl, now, 0.004);
          percPreviewGainR.gain.setTargetAtTime(lvl, now, 0.004);
        }
        triggerPercussionLayer(inst, 3, audioCtx.currentTime + 0.02, clampVelocity(vel == null ? 95 : vel, null), true);
      } catch (_) {}
    }

    function renderVelocityMatrixTable() {
      const wrap = document.getElementById('velMatrixWrap');
      if (!wrap) return;
      updateVelocityModalHeaderState();
      if (!liveVelocityPreset || liveVelocityPreset.id === VELOCITY_PRESET_OFF_ID) {
        wrap.innerHTML = `
          <div class="vel-matrix-off-note">
            <p style="margin:0 0 10px;font-weight:700;">ปิดสูตรเวโลซิตี้อยู่ (Off)</p>
            <p class="dim-txt" style="margin:0 0 12px;">ระบบกำลังเล่นตามค่าเวโลซิตี้เดิมของแต่ละขั้น · เลือกพรีเซ็ทด้านบนเพื่อเปิดใช้งานตารางสูตร 16 ช่อง</p>
            <button type="button" id="btnVelQuickEnablePop" class="btn-sm btn-teal">เปิดใช้สูตร Pop / Live Balanced</button>
          </div>`;
        const quickBtn = document.getElementById('btnVelQuickEnablePop');
        if (quickBtn) quickBtn.onclick = () => applyActiveVelocityPreset('pop_live', { notify: true });
        return;
      }

      const table = document.createElement('table');
      table.className = 'vel-matrix-table';
      const thead = document.createElement('thead');
      const headRow = document.createElement('tr');
      const thLane = document.createElement('th');
      thLane.className = 'vel-col-lane';
      thLane.textContent = 'DRUM PIECE';
      headRow.appendChild(thLane);
      VELOCITY_STEP_LABELS.forEach((lbl, idx) => {
        const th = document.createElement('th');
        if (idx % 4 === 0) th.className = 'vel-col-beat';
        th.textContent = lbl;
        headRow.appendChild(th);
      });
      const thRowAct = document.createElement('th');
      thRowAct.textContent = 'ROW';
      thRowAct.title = 'Fill entire row with one velocity';
      headRow.appendChild(thRowAct);
      thead.appendChild(headRow);
      table.appendChild(thead);

      const tbody = document.createElement('tbody');
      percussionInstruments.forEach((inst) => {
        const tr = document.createElement('tr');
        const rowVals = liveVelocityPreset.grid[inst.id] || Array(16).fill(80);
        const tdLane = document.createElement('td');
        const laneBox = document.createElement('div');
        laneBox.className = 'vel-lane-cell';
        const btnAud = document.createElement('button');
        btnAud.type = 'button';
        btnAud.className = 'vel-audition-btn';
        btnAud.textContent = '▶';
        btnAud.title = `Audition ${inst.name}`;
        btnAud.onclick = () => auditionPercussionLane(inst, clampVelocity(lastAuditionVelByLane[inst.id] ?? rowVals[0], 95));
        const nameSpan = document.createElement('span');
        nameSpan.className = 'vel-lane-name';
        nameSpan.textContent = inst.name;
        laneBox.appendChild(btnAud);
        laneBox.appendChild(nameSpan);
        tdLane.appendChild(laneBox);
        tr.appendChild(tdLane);

        for (let s = 0; s < 16; s++) {
          const td = document.createElement('td');
          if (s % 4 === 0) td.className = 'vel-cell-beat';
          const val = clampVelocity(rowVals[s], 90);
          const inp = document.createElement('input');
          inp.type = 'number';
          inp.min = '1';
          inp.max = '127';
          inp.step = '1';
          inp.value = String(val);
          inp.className = `vel-input ${getVelocityTierClass(val)}`;
          inp.setAttribute('aria-label', `${inst.name} step ${s + 1}`);
          inp.onfocus = () => { inp.select(); lastAuditionVelByLane[inst.id] = clampVelocity(inp.value, val); };
          const applyVal = (v) => {
            const clamped = clampVelocity(v, val);
            inp.value = String(clamped);
            rowVals[s] = clamped;
            lastAuditionVelByLane[inst.id] = clamped;
            inp.className = `vel-input ${getVelocityTierClass(clamped)}`;
            velModalDirty = true;
            updateVelocityModalHeaderState();
          };
          const commitCell = () => {
            applyVal(inp.value);
            recomputeVelocityBalanceTrims();
          };
          inp.oninput = () => {
            const rawNum = Number(inp.value);
            if (Number.isFinite(rawNum) && rawNum >= 1 && rawNum <= 127) applyVal(Math.round(rawNum));
          };
          inp.onchange = commitCell;
          // Vertical drag-to-scrub: จิ้มตัวเลขค้างแล้วลากขึ้น/ลงเพื่อปรับค่าเวโลซิตี้
          let dragRef = null;
          inp.addEventListener('pointerdown', (e) => {
            if (e.button !== 0) return;
            try { inp.setPointerCapture(e.pointerId); } catch (_) {}
            dragRef = { startY: e.clientY, startVal: clampVelocity(inp.value, val), moved: false };
          });
          inp.addEventListener('pointermove', (e) => {
            if (!dragRef) return;
            const dy = dragRef.startY - e.clientY;
            if (!dragRef.moved && Math.abs(dy) < 3) return;
            dragRef.moved = true;
            if (e.cancelable) e.preventDefault();
            const next = clampVelocity(dragRef.startVal + Math.round(dy / 3), dragRef.startVal);
            if (next !== Number(inp.value)) applyVal(next);
          });
          inp.addEventListener('pointerup', (e) => {
            if (!dragRef) return;
            const wasDrag = dragRef.moved;
            dragRef = null;
            try { inp.releasePointerCapture(e.pointerId); } catch (_) {}
            if (wasDrag) { commitCell(); try { inp.blur(); } catch (_) {} }
          });
          inp.addEventListener('pointercancel', () => { dragRef = null; });
          td.appendChild(inp);
          tr.appendChild(td);
        }

        const tdFill = document.createElement('td');
        const btnFill = document.createElement('button');
        btnFill.type = 'button';
        btnFill.className = 'vel-row-fill-btn';
        btnFill.textContent = '=';
        btnFill.title = `ตั้งค่าเวโลซิตี้คงที่ทั้ง 16 ช่องสำหรับ ${inst.name}`;
        btnFill.onclick = async () => {
          const ans = await askText(`ตั้งค่าทั้งแถว: ${inst.name} (1–127)`, String(rowVals[0]));
          if (ans == null || ans === '') return;
          const v = clampVelocity(ans, rowVals[0]);
          for (let i = 0; i < 16; i++) rowVals[i] = v;
          velModalDirty = true;
          recomputeVelocityBalanceTrims();
          renderVelocityMatrixTable();
        };
        tdFill.appendChild(btnFill);
        tr.appendChild(tdFill);
        tbody.appendChild(tr);
      });
      table.appendChild(tbody);
      wrap.innerHTML = '';
      wrap.appendChild(table);
    }

    function applyActiveVelocityPreset(presetId, { notify: notifyUser = false } = {}) {
      const targetId = presetId || VELOCITY_PRESET_OFF_ID;
      const found = findVelocityPresetById(targetId, customVelocityPresets);
      activeVelocityPresetId = found ? found.id : VELOCITY_PRESET_OFF_ID;
      liveVelocityPreset = found ? cloneVelocityPreset(found) : null;
      velModalDirty = false;
      saveActiveVelocityPresetId(activeVelocityPresetId);
      recomputeVelocityBalanceTrims();
      populateVelocityPresetSelects();
      syncPercVelUI();
      const backdrop = document.getElementById('velocityPresetBackdrop');
      if (backdrop && backdrop.classList.contains('open')) renderVelocityMatrixTable();
      if (notifyUser) {
        if (liveVelocityPreset) notify(`ใช้สูตรเวโลซิตี้ "${liveVelocityPreset.name}" กับ Percussion แล้ว`, 2600);
        else notify('ปิดสูตรเวโลซิตี้ — กลับไปใช้ค่าเดิมของแต่ละขั้น', 2200);
      }
    }

    function openVelocityModal() {
      const backdrop = document.getElementById('velocityPresetBackdrop');
      if (!backdrop) return;
      populateVelocityPresetSelects();
      renderVelocityMatrixTable();
      backdrop.classList.add('open');
    }

    function closeVelocityModal() {
      const backdrop = document.getElementById('velocityPresetBackdrop');
      if (backdrop) backdrop.classList.remove('open');
    }

    function initVelocityFormulaUI() {
      const selTop = document.getElementById('percVelocityPreset');
      const selModal = document.getElementById('selVelModalPreset');
      const btnOpen = document.getElementById('btnOpenPercVelocityModal');
      const btnClose = document.getElementById('btnCloseVelModal');
      const btnDone = document.getElementById('btnVelModalDone');
      const btnSave = document.getElementById('btnVelSave');
      const btnSaveAs = document.getElementById('btnVelSaveAs');
      const btnReset = document.getElementById('btnVelReset');
      const btnDelete = document.getElementById('btnVelDelete');
      const btnAutoBal = document.getElementById('percVelAutoBalBtn');
      const backdrop = document.getElementById('velocityPresetBackdrop');

      if (selTop) selTop.onchange = (e) => applyActiveVelocityPreset(e.target.value, { notify: true });
      if (selModal) selModal.onchange = (e) => applyActiveVelocityPreset(e.target.value, { notify: false });
      if (btnOpen) btnOpen.onclick = () => openVelocityModal();
      if (btnClose) btnClose.onclick = () => closeVelocityModal();
      if (btnDone) btnDone.onclick = () => closeVelocityModal();
      if (backdrop) {
        backdrop.addEventListener('click', (e) => {
          if (e.target === backdrop) closeVelocityModal();
        });
      }
      if (btnAutoBal) {
        btnAutoBal.onclick = () => {
          velAutoBalanceEnabled = !velAutoBalanceEnabled;
          saveAutoBalanceEnabled(velAutoBalanceEnabled);
          recomputeVelocityBalanceTrims();
          syncPercVelUI();
        };
      }

      const saveAsCustom = async () => {
        if (!liveVelocityPreset) return;
        const defaultName = liveVelocityPreset.builtin ? `${liveVelocityPreset.name} (Custom)` : `${liveVelocityPreset.name} Copy`;
        const name = await askText('บันทึกสูตรเวโลซิตี้ใหม่ (Save As)', defaultName);
        if (!name || !name.trim()) return;
        const newId = `vel_custom_${Date.now()}`;
        const saved = {
          id: newId, name: name.trim(), builtin: false,
          description: 'สูตรเวโลซิตี้กำหนดเอง', grid: cloneVelocityPreset(liveVelocityPreset).grid
        };
        customVelocityPresets.push(saved);
        saveCustomVelocityPresets(customVelocityPresets);
        applyActiveVelocityPreset(newId, { notify: false });
        notify(`บันทึกสูตร "${saved.name}" เรียบร้อยแล้ว`, 2600);
      };

      if (btnSave) {
        btnSave.onclick = async () => {
          if (!liveVelocityPreset) return;
          if (liveVelocityPreset.builtin) { await saveAsCustom(); return; }
          const idx = customVelocityPresets.findIndex((p) => p.id === liveVelocityPreset.id);
          if (idx >= 0) {
            customVelocityPresets[idx] = cloneVelocityPreset(liveVelocityPreset);
            saveCustomVelocityPresets(customVelocityPresets);
            velModalDirty = false;
            updateVelocityModalHeaderState();
            notify(`อัปเดตสูตร "${liveVelocityPreset.name}" แล้ว`, 2600);
          }
        };
      }
      if (btnSaveAs) btnSaveAs.onclick = () => saveAsCustom();
      if (btnReset) {
        btnReset.onclick = () => {
          if (!liveVelocityPreset) return;
          applyActiveVelocityPreset(activeVelocityPresetId, { notify: false });
          notify('คืนค่าตารางกลับเป็นค่าที่บันทึกไว้แล้ว', 2200);
        };
      }
      if (btnDelete) {
        btnDelete.onclick = () => {
          if (!liveVelocityPreset || liveVelocityPreset.builtin) return;
          const idx = customVelocityPresets.findIndex((p) => p.id === liveVelocityPreset.id);
          if (idx >= 0) customVelocityPresets.splice(idx, 1);
          saveCustomVelocityPresets(customVelocityPresets);
          applyActiveVelocityPreset(VELOCITY_PRESET_OFF_ID, { notify: false });
          notify('ลบสูตรเวโลซิตี้แล้ว', 2200);
        };
      }

      populateVelocityPresetSelects();
      recomputeVelocityBalanceTrims();
      syncPercVelUI();
    }

    initVelocityFormulaUI();

    function makeGroove(overrides) {
      // Expand legacy lane ids (cowbell/ching/chub/chab/gong) to the real re-sampled instrument ids
      // so the authored patterns actually trigger those samples instead of silent lanes.
      const expanded = { ...overrides };
      Object.keys(PERC_LANE_ALIASES).forEach((lane) => {
        const src = overrides[lane];
        if (Array.isArray(src)) {
          PERC_LANE_ALIASES[lane].forEach((target) => {
            if (!Array.isArray(expanded[target])) expanded[target] = src;
          });
        }
      });
      const base = {};
      percussionInstruments.forEach((inst) => {
        const src = expanded[inst.id];
        if (Array.isArray(src) && src.length > 0) {
          const out = new Array(MAX_SEQ_STEPS);
          for (let i = 0; i < MAX_SEQ_STEPS; i++) out[i] = src[i % src.length] || 0;
          base[inst.id] = out;
        } else {
          base[inst.id] = Array(MAX_SEQ_STEPS).fill(0);
        }
      });
      return base;
    }

    /**
     * Build a musical 4-bar (64-step) or 8-bar (128-step) groove with natural human variations:
     *   - barBase: 16-step foundation pattern
     *   - barMods: optional per-bar overrides { 2: {...}, 4: {...}, 6: {...}, 8: {...} } (1-indexed bars)
     *              where each lane either replaces that bar (16-step array) or merges non-zero hits.
     */
    function makePhraseGroove(barBase, barMods = {}, bars = 4) {
      const totalBars = [4, 8].includes(bars) ? bars : 4;
      const g = makeGroove(barBase);
      Object.keys(barMods || {}).forEach((barNumStr) => {
        const barIdx = Number(barNumStr) - 1;
        if (barIdx < 0 || barIdx >= totalBars) return;
        const mod = barMods[barNumStr];
        if (!mod) return;
        const expandedMod = { ...mod };
        Object.keys(PERC_LANE_ALIASES).forEach((lane) => {
          if (Array.isArray(mod[lane])) {
            PERC_LANE_ALIASES[lane].forEach((t) => {
              if (!Array.isArray(expandedMod[t])) expandedMod[t] = mod[lane];
            });
          }
        });
        Object.keys(expandedMod).forEach((instId) => {
          const arr = expandedMod[instId];
          if (!Array.isArray(arr) || !g[instId]) return;
          const off = barIdx * 16;
          for (let i = 0; i < Math.min(16, arr.length); i++) {
            g[instId][off + i] = arr[i] || 0;
          }
        });
      });
      // For 4-bar grooves, tile bars 1-4 into bars 5-8 so switching to 8 BARS seamlessly repeats
      if (totalBars === 4) {
        Object.keys(g).forEach((instId) => {
          for (let i = 0; i < 64; i++) g[instId][64 + i] = g[instId][i];
        });
      }
      return g;
    }

    const factoryGrooveBars = {};

    const groovePresets = {
      // Cha Cha Cha: Conga tumbao + Bongo martillo + Cowbell on 1-2-3-4&
      samcha: makeGroove({
        conga_hi:   [0,0,2,0, 0,0,2,0, 0,0,2,0, 0,0,3,2],
        conga_hi_m: [2,0,0,0, 2,0,0,0, 2,0,0,0, 2,0,0,0],
        conga_lo:   [0,0,0,0, 0,0,3,0, 0,0,0,0, 3,0,2,0],
        bongo_hi:   [2,0,1,0, 2,0,1,0, 2,0,1,0, 2,0,3,0],
        bongo_lo:   [0,0,0,0, 0,0,2,0, 0,0,0,0, 0,0,2,1],
        cowbell:    [3,0,0,0, 2,0,1,0, 3,0,0,0, 2,0,2,0]
      }),
      // Beguine: Classic Thai ballroom / Latin Beguine pulse
      beguine: makeGroove({
        conga_lo:   [3,0,0,2, 0,0,2,0, 0,0,2,0, 3,0,0,0],
        conga_hi:   [0,0,0,0, 2,0,0,0, 0,0,0,0, 0,0,2,0],
        conga_hi_m: [0,0,1,0, 0,0,0,0, 2,0,0,0, 0,0,0,0],
        bongo_hi:   [2,0,0,2, 0,0,2,0, 0,0,2,0, 2,0,1,0],
        bongo_lo:   [0,0,0,0, 0,0,0,0, 2,0,0,0, 0,0,2,0],
        cowbell:    [2,0,0,2, 0,0,2,0, 0,0,2,0, 2,0,0,0]
      }),
      // Isan / Mor Lam: Driving syncopated Conga + Ching/Chub + Chab
      isan: makeGroove({
        conga_lo:   [3,0,0,0, 0,0,3,0, 3,0,0,0, 2,0,3,0],
        conga_hi:   [0,0,2,0, 2,0,0,2, 0,0,2,0, 0,2,0,2],
        bongo_hi:   [2,0,2,0, 0,2,2,0, 2,0,2,0, 2,0,3,1],
        ching:      [2,0,0,0, 0,0,0,0, 2,0,0,0, 0,0,0,0],
        chub:       [0,0,0,0, 3,0,0,0, 0,0,0,0, 3,0,0,0],
        chab:       [0,0,2,0, 0,0,2,0, 0,0,2,0, 0,0,3,0],
        gong:       [3,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0]
      }),
      // Na Thap Lang: Traditional Thai rhythmic cycle with Ching-Chub choke & Gong on Beat 4
      nathap_lang: makeGroove({
        conga_lo:   [3,0,0,0, 0,0,2,0, 3,0,0,0, 0,0,3,0],
        conga_hi:   [0,0,2,0, 2,0,0,0, 0,0,2,0, 2,0,0,0],
        conga_lo_m: [0,0,0,2, 0,0,0,0, 0,0,0,2, 0,0,0,0],
        ching:      [0,0,0,0, 2,0,0,0, 0,0,0,0, 0,0,0,0],
        chub:       [0,0,0,0, 0,0,0,0, 0,0,0,0, 3,0,0,0],
        chab:       [0,0,0,0, 0,0,0,0, 0,0,2,0, 0,0,2,0],
        gong:       [0,0,0,0, 0,0,0,0, 0,0,0,0, 3,0,0,0]
      }),
      // Klong Yao: Traditional Thai long-drum parade groove (Bom-Pa-Theng-Pa)
      klong_yao_rhythm: makeGroove({
        conga_lo:   [3,0,0,2, 3,0,0,0, 3,0,0,2, 3,0,2,0],
        conga_hi:   [0,0,2,0, 0,0,3,0, 0,0,2,0, 0,2,3,1],
        bongo_hi_m: [0,0,0,0, 2,0,0,0, 0,0,0,0, 2,0,0,0],
        ching:      [2,0,0,0, 0,0,0,0, 2,0,0,0, 0,0,0,0],
        chub:       [0,0,0,0, 3,0,0,0, 0,0,0,0, 3,0,0,0],
        chab:       [0,0,2,0, 0,0,2,0, 0,0,2,0, 0,0,3,0],
        gong:       [3,0,0,0, 0,0,0,0, 2,0,0,0, 0,0,0,0]
      }),
      // Talung: Southern Thai Talung syncopated bounce
      talung: makeGroove({
        conga_lo:   [3,0,0,0, 0,0,2,0, 3,0,0,2, 0,0,3,0],
        conga_hi:   [0,0,2,0, 0,2,0,2, 0,0,2,0, 0,2,0,0],
        bongo_hi:   [2,0,0,2, 0,0,2,0, 2,0,0,2, 0,2,0,1],
        ching:      [2,0,0,0, 0,0,0,0, 2,0,0,0, 0,0,0,0],
        chub:       [0,0,0,0, 0,0,3,0, 0,0,0,0, 0,0,3,0],
        chab:       [0,0,2,0, 2,0,0,0, 0,0,2,0, 2,0,0,0],
        gong:       [3,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0]
      }),
      // Bossa Nova: gentle surdo 2-feel (beats 1 & 3 + soft pickups) + bossa clave on bongo + ganza eighths
      bossa: makeGroove({
        conga_lo:   [2,0,0,0, 0,0,1,0, 2,0,0,0, 0,0,1,0],
        bongo_hi:   [3,0,0,2, 0,0,2,0, 0,0,2,0, 0,2,0,0],
        bongo_lo:   [0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0],
        shaker_hi:  [2,0,1,0, 2,0,1,0, 2,0,1,0, 2,0,1,0]
      }),
      // Samba: Surdo accent on 2 & 4 + Partido Alto on Cowbell/Bongo
      samba: makeGroove({
        conga_lo:   [2,0,0,2, 3,0,0,2, 2,0,0,2, 3,0,0,2],
        conga_hi:   [0,0,2,0, 0,1,2,0, 0,0,2,0, 0,1,3,0],
        bongo_hi:   [2,1,1,2, 2,1,1,2, 2,1,1,2, 2,1,1,2],
        bongo_lo:   [0,0,0,0, 2,0,0,0, 0,0,0,0, 2,0,2,0],
        cowbell:    [3,0,0,2, 0,0,2,0, 0,2,0,0, 2,0,2,0]
      }),
      // Reggae: Authentic One-Drop on Beat 3 + Skank on 2 & 4
      reggae: makeGroove({
        conga_lo:   [0,0,0,0, 0,0,0,0, 3,0,0,0, 0,0,0,0],
        conga_hi_m: [0,0,0,0, 2,0,0,0, 0,0,0,0, 2,0,0,0],
        bongo_hi:   [1,0,2,0, 1,0,2,0, 1,0,2,0, 1,0,2,0],
        bongo_lo:   [0,0,0,0, 0,0,0,0, 2,0,0,1, 0,0,0,0],
        cowbell:    [0,0,0,0, 2,0,0,0, 0,0,0,0, 2,0,0,0]
      }),
      clear: makeGroove({})
    };

    // Register 39 additional user rhythm pad slots across Banks A (10-12), B (01-12), C (01-12), D (01-12)
    [
      'perc_a10', 'perc_a11', 'perc_a12',
      ...Array.from({ length: 12 }, (_, i) => `perc_b${String(i + 1).padStart(2, '0')}`),
      ...Array.from({ length: 12 }, (_, i) => `perc_c${String(i + 1).padStart(2, '0')}`),
      ...Array.from({ length: 12 }, (_, i) => `perc_d${String(i + 1).padStart(2, '0')}`)
    ].forEach((k) => { groovePresets[k] = makeGroove({}); });


    // ===== 48 STANDARD FACTORY PERCUSSION GROOVES (Banks F1–F4 · 4–8 Bars with Human Phrasing) =====
    // IRON RULE: Banks F1, F2, F4 use STRICTLY international instruments (ZERO Thai instruments!).
    //            Bank F3 uses authentic Thai rhythms & real Thai percussion samples (8-bar phrasing).
    Object.assign(groovePresets, {
      // --- BANK F1: POP / ROCK / FUNK / ACOUSTIC (4-bar phrasing, international instruments ONLY) ---
      // F1-01: Pop 8-Beat — Shaker + Tambourine backbeat + warm Conga pocket + Bar 4 turnaround
      fac_f1_01: makePhraseGroove({
        conga_lo:   [3,0,0,0, 0,0,2,0, 2,0,0,0, 0,0,2,0],
        conga_hi_m: [0,0,0,0, 2,0,0,0, 0,0,0,0, 2,0,0,0],
        conga_hi:   [0,0,1,0, 0,0,0,0, 0,0,2,0, 0,0,2,0],
        shaker_hi:  [2,0,1,0, 2,0,1,0, 2,0,1,0, 2,0,1,0],
        tambourine: [0,0,0,0, 2,0,0,0, 0,0,0,0, 2,0,0,0]
      }, {
        2: { conga_hi: [0,0,1,0, 0,0,0,1, 0,0,2,0, 0,0,2,1] },
        4: { conga_hi: [0,0,2,0, 0,0,0,0, 0,0,2,0, 2,0,3,2], tambourine: [0,0,0,0, 2,0,0,0, 0,0,0,0, 2,0,1,0] }
      }, 4),

      // F1-02: Pop 16-Beat — Crisp 16th Shaker + Tambourine + Conga groove + Bar 4 fill
      fac_f1_02: makePhraseGroove({
        conga_lo:   [3,0,0,0, 0,0,2,0, 0,0,2,0, 0,0,2,0],
        conga_hi_m: [0,0,1,0, 3,0,0,1, 0,0,1,0, 3,0,0,1],
        conga_hi:   [0,0,0,2, 0,0,0,0, 0,0,0,2, 0,0,2,0],
        shaker_hi:  [2,1,2,1, 2,1,2,1, 2,1,2,1, 2,1,2,1],
        tambourine: [0,0,0,0, 2,0,0,0, 0,0,0,0, 2,0,0,0]
      }, {
        2: { conga_hi: [0,0,0,2, 0,0,0,0, 0,0,0,2, 0,1,2,1] },
        4: { conga_hi: [0,0,0,2, 0,0,0,0, 0,2,0,2, 2,0,3,2], conga_lo: [3,0,0,0, 0,0,2,0, 2,0,2,0, 0,0,3,0] }
      }, 4),

      // F1-03: Slow Ballad — Soft Shaker Low + gentle Conga + subtle Tambourine swell on Bar 4
      fac_f1_03: makePhraseGroove({
        conga_lo:   [2,0,0,0, 0,0,0,0, 2,0,0,0, 0,0,1,0],
        conga_hi_m: [0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0],
        conga_hi:   [0,0,0,0, 0,0,1,0, 0,0,0,0, 0,0,2,0],
        shaker_lo:  [1,0,1,0, 1,0,1,0, 1,0,1,0, 1,0,1,0]
      }, {
        2: { conga_hi: [0,0,0,0, 0,0,1,0, 0,0,0,1, 0,0,2,0] },
        4: { conga_hi: [0,0,0,0, 0,0,1,0, 0,0,1,0, 0,1,2,1], tambourine: [0,0,0,0, 0,0,0,0, 0,0,0,0, 1,0,0,0] }
      }, 4),

      // F1-04: Acoustic Unplugged (Cajon-feel Conga + Soft Shaker + Bar 4 pickup)
      fac_f1_04: makePhraseGroove({
        conga_lo:   [3,0,0,0, 0,0,0,2, 0,0,2,0, 0,0,0,0],
        conga_hi_m: [0,0,0,0, 3,0,0,0, 0,0,0,0, 3,0,0,0],
        conga_hi:   [0,0,1,0, 0,0,2,0, 0,0,0,1, 0,0,2,0],
        shaker_lo:  [2,0,1,0, 2,0,1,0, 2,0,1,0, 2,0,1,0]
      }, {
        2: { conga_lo: [3,0,0,0, 0,0,0,2, 0,0,2,0, 0,0,1,0] },
        4: { conga_hi: [0,0,1,0, 0,0,2,0, 0,0,2,1, 2,0,3,2], conga_lo: [3,0,0,0, 0,0,0,2, 2,0,2,0, 0,0,0,0] }
      }, 4),

      // F1-05: Funk Groove — Syncopated Conga + 16th Shaker + Claps backbeat + Cowbell accent
      fac_f1_05: makePhraseGroove({
        conga_lo:   [3,0,0,2, 0,0,0,0, 0,0,3,0, 0,0,0,2],
        conga_hi_m: [0,0,2,0, 3,0,0,2, 0,0,0,2, 3,0,0,0],
        conga_hi:   [0,0,0,0, 0,0,2,0, 0,2,0,0, 0,0,3,2],
        shaker_hi:  [2,1,2,1, 2,1,2,1, 2,1,2,1, 2,1,2,1],
        claps:      [0,0,0,0, 2,0,0,0, 0,0,0,0, 2,0,0,0],
        cowbell_1:  [2,0,0,0, 0,0,2,0, 0,0,0,2, 0,0,0,0]
      }, {
        2: { cowbell_1: [2,0,0,0, 0,0,2,0, 0,0,0,2, 0,0,2,0] },
        4: { conga_hi: [0,0,0,0, 0,0,2,0, 0,2,2,0, 2,1,3,3], claps: [0,0,0,0, 2,0,0,0, 0,0,0,0, 3,0,2,0] }
      }, 4),

      // F1-06: Disco 4-on-the-Floor — Driving Tambourine + Claps 2&4 + Conga + Cowbell
      fac_f1_06: makePhraseGroove({
        conga_lo:   [3,0,0,0, 2,0,0,0, 3,0,0,0, 2,0,0,0],
        conga_hi:   [0,0,2,0, 0,0,2,0, 0,0,2,0, 0,0,3,2],
        tambourine: [1,0,2,0, 2,0,2,0, 1,0,2,0, 2,0,2,0],
        claps:      [0,0,0,0, 3,0,0,0, 0,0,0,0, 3,0,0,0],
        cowbell_1:  [2,0,0,0, 2,0,0,0, 2,0,0,0, 2,0,0,0]
      }, {
        2: { cowbell_1: [2,0,0,0, 2,0,0,0, 2,0,0,0, 2,0,2,0] },
        4: { conga_hi: [0,0,2,0, 0,0,2,0, 0,0,2,2, 2,0,3,2], claps: [0,0,0,0, 3,0,0,0, 0,0,0,0, 3,0,2,0] }
      }, 4),

      // F1-07: Rock Cowbell — Quarter Cowbell + Tambourine + driving Conga + Bar 4 fill
      fac_f1_07: makePhraseGroove({
        conga_lo:   [3,0,0,0, 0,0,0,0, 3,0,2,0, 0,0,0,0],
        conga_hi_m: [0,0,0,0, 3,0,0,0, 0,0,0,0, 3,0,0,0],
        conga_hi:   [0,0,0,0, 0,0,2,0, 0,0,0,0, 0,0,2,2],
        cowbell_1:  [3,0,0,0, 3,0,0,0, 3,0,0,0, 3,0,0,0],
        tambourine: [0,0,0,0, 2,0,0,0, 0,0,0,0, 2,0,0,0]
      }, {
        2: { cowbell_1: [3,0,0,0, 3,0,0,0, 3,0,0,0, 3,0,2,0] },
        4: { conga_hi: [0,0,0,0, 0,0,2,0, 0,0,2,0, 2,2,3,3], cowbell_1: [3,0,0,0, 3,0,0,0, 3,0,2,0, 3,0,3,0] }
      }, 4),

      // F1-08: Soul / R&B — Laid-back Shaker + Claps/Tambourine 2&4 + Conga pocket
      fac_f1_08: makePhraseGroove({
        conga_lo:   [3,0,0,0, 0,0,2,0, 0,0,2,0, 0,0,0,0],
        conga_hi_m: [0,0,0,0, 3,0,0,0, 0,0,0,0, 3,0,0,1],
        conga_hi:   [0,0,1,0, 0,0,0,1, 0,0,0,2, 0,0,2,0],
        shaker_lo:  [2,0,1,0, 2,0,1,0, 2,0,1,0, 2,0,1,0],
        claps:      [0,0,0,0, 2,0,0,0, 0,0,0,0, 2,0,0,0]
      }, {
        2: { conga_hi: [0,0,1,0, 0,0,0,1, 0,0,1,2, 0,0,2,1] },
        4: { conga_hi: [0,0,1,0, 0,0,0,1, 0,0,2,0, 0,2,3,2], tambourine: [0,0,0,0, 2,0,0,0, 0,0,0,0, 2,0,1,0] }
      }, 4),

      // F1-09: Motown Groove — Classic 4-on-floor Tambourine + Claps 2&4 + Conga
      fac_f1_09: makePhraseGroove({
        conga_lo:   [3,0,0,0, 2,0,0,0, 3,0,0,0, 2,0,2,0],
        conga_hi_m: [0,0,0,0, 3,0,0,0, 0,0,0,0, 3,0,0,0],
        tambourine: [2,0,2,0, 3,0,2,0, 2,0,2,0, 3,0,2,0],
        claps:      [0,0,0,0, 2,0,0,0, 0,0,0,0, 2,0,0,0]
      }, {
        2: { tambourine: [2,0,2,0, 3,0,2,0, 2,0,2,0, 3,0,2,1] },
        4: { conga_hi: [0,0,0,0, 0,0,0,0, 0,0,2,0, 2,0,3,2], tambourine: [2,0,2,0, 3,0,2,0, 2,0,2,0, 3,0,3,0] }
      }, 4),

      // F1-10: Country Train — Brisk 16th Train Shaker + Tambourine backbeat + Conga 1&3
      fac_f1_10: makePhraseGroove({
        conga_lo:   [3,0,0,0, 0,0,0,0, 3,0,0,0, 0,0,0,0],
        conga_hi_m: [0,0,0,0, 3,0,0,0, 0,0,0,0, 3,0,0,0],
        shaker_hi:  [1,1,2,1, 3,1,2,1, 1,1,2,1, 3,1,2,1],
        tambourine: [0,0,0,0, 2,0,0,0, 0,0,0,0, 2,0,0,0]
      }, {
        2: { conga_lo: [3,0,0,0, 0,0,0,0, 3,0,0,0, 0,0,1,0] },
        4: { conga_hi: [0,0,0,0, 0,0,0,0, 0,0,0,0, 2,0,2,2], tambourine: [0,0,0,0, 2,0,0,0, 0,0,0,0, 3,0,2,0] }
      }, 4),

      // F1-11: Shuffle / Blues — Bouncy shuffle feel + Tambourine + Conga + Bar 4 turnaround
      fac_f1_11: makePhraseGroove({
        conga_lo:   [3,0,0,2, 0,0,0,0, 3,0,0,2, 0,0,0,0],
        conga_hi_m: [0,0,0,0, 3,0,0,2, 0,0,0,0, 3,0,0,2],
        shaker_lo:  [2,0,0,1, 2,0,0,1, 2,0,0,1, 2,0,0,1],
        tambourine: [0,0,0,0, 2,0,0,0, 0,0,0,0, 2,0,0,0]
      }, {
        2: { conga_lo: [3,0,0,2, 0,0,0,0, 3,0,0,2, 0,0,0,1] },
        4: { conga_hi: [0,0,0,0, 0,0,0,0, 0,0,0,2, 2,0,0,3], tambourine: [0,0,0,0, 2,0,0,0, 0,0,0,0, 2,0,0,2] }
      }, 4),

      // F1-12: Jazz / Swing — Feather Shaker ride pattern + gentle Conga comping + Bar 4 response
      fac_f1_12: makePhraseGroove({
        conga_lo:   [2,0,0,0, 0,0,0,0, 2,0,0,0, 0,0,0,0],
        conga_hi_m: [0,0,0,0, 2,0,0,0, 0,0,0,0, 2,0,0,0],
        shaker_hi:  [2,0,0,0, 2,0,0,2, 2,0,0,0, 2,0,0,2],
        bongo_lo:   [0,0,0,0, 0,0,0,0, 0,0,0,1, 0,0,0,0]
      }, {
        2: { bongo_hi: [0,0,0,0, 0,0,0,1, 0,0,0,0, 0,0,2,0] },
        4: { bongo_hi: [0,0,0,0, 0,0,0,2, 0,0,1,0, 0,0,2,2], bongo_lo: [0,0,0,0, 0,0,0,0, 0,0,0,2, 0,0,0,0] }
      }, 4),

      // --- BANK F2: LATIN / BALLROOM / CARIBBEAN (4-bar phrasing, international instruments ONLY) ---
      // F2-01: Cha Cha Cha — Authentic Guiro + Conga Tumbao + Cowbell + Timbale rim fill
      fac_f2_01: makePhraseGroove({
        conga_hi:   [0,0,2,0, 0,0,2,0, 0,0,2,0, 0,0,3,2],
        conga_hi_m: [2,0,0,0, 2,0,0,0, 2,0,0,0, 2,0,0,0],
        conga_lo:   [0,0,0,0, 0,0,3,0, 0,0,0,0, 3,0,2,0],
        guiro_1:    [2,0,0,0, 2,0,1,0, 2,0,0,0, 2,0,1,0],
        guiro_2:    [0,0,2,0, 0,0,0,0, 0,0,2,0, 0,0,0,0],
        cowbell_1:  [3,0,0,0, 2,0,0,0, 3,0,0,0, 2,0,0,0]
      }, {
        2: { cowbell_1: [3,0,0,0, 2,0,1,0, 3,0,0,0, 2,0,2,0] },
        4: { timb14r: [0,0,0,0, 0,0,0,0, 0,0,2,0, 2,0,3,2], cowbell_1: [3,0,0,0, 2,0,0,0, 3,0,0,0, 3,0,2,0] }
      }, 4),

      // F2-02: Beguine — Smooth Conga + Bongo + Shaker + soft Cowbell
      fac_f2_02: makePhraseGroove({
        conga_lo:   [3,0,0,2, 0,0,2,0, 0,0,2,0, 3,0,0,0],
        conga_hi:   [0,0,0,0, 2,0,0,0, 0,0,0,0, 0,0,2,0],
        conga_hi_m: [0,0,1,0, 0,0,0,0, 2,0,0,0, 0,0,0,0],
        bongo_hi:   [2,0,0,2, 0,0,2,0, 0,0,2,0, 2,0,1,0],
        shaker_lo:  [1,0,1,0, 1,0,1,0, 1,0,1,0, 1,0,1,0],
        cowbell_2:  [2,0,0,2, 0,0,2,0, 0,0,2,0, 2,0,0,0]
      }, {
        2: { bongo_lo: [0,0,0,0, 0,0,0,0, 2,0,0,0, 0,0,2,0] },
        4: { bongo_hi: [2,0,0,2, 0,0,2,0, 0,0,2,0, 2,1,3,2], bongo_lo: [0,0,0,0, 0,0,0,0, 2,0,0,0, 0,0,2,0] }
      }, 4),

      // F2-03: Rumba — Gentle Conga + Bongo Martillo + soft Shaker
      fac_f2_03: makePhraseGroove({
        conga_lo:   [3,0,0,0, 0,0,2,0, 0,0,0,0, 2,0,2,0],
        conga_hi:   [0,0,0,2, 0,0,0,0, 2,0,0,0, 0,0,0,0],
        conga_hi_m: [0,0,1,0, 2,0,0,0, 0,0,1,0, 0,0,0,0],
        bongo_hi:   [2,0,1,0, 2,0,1,0, 2,0,1,0, 2,0,1,0],
        shaker_lo:  [1,0,0,0, 1,0,1,0, 1,0,0,0, 1,0,1,0]
      }, {
        2: { bongo_lo: [0,0,0,0, 0,0,0,0, 0,0,0,0, 2,0,0,0] },
        4: { bongo_hi: [2,0,1,0, 2,0,1,0, 2,0,2,0, 2,1,3,1], bongo_lo: [0,0,0,0, 0,0,0,0, 0,0,0,0, 2,0,2,0] }
      }, 4),

      // F2-04: Bolero — Romantic Bongo Martillo + Guiro + soft Conga
      fac_f2_04: makePhraseGroove({
        conga_lo:   [2,0,0,0, 0,0,0,0, 0,0,2,0, 2,0,0,0],
        conga_hi_m: [0,0,0,0, 2,0,0,0, 0,0,0,0, 0,0,1,0],
        bongo_hi:   [2,0,1,0, 2,0,1,0, 2,0,1,0, 2,0,2,1],
        guiro_1:    [1,0,0,0, 0,0,1,0, 1,0,0,0, 0,0,1,0]
      }, {
        2: { bongo_lo: [0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,2,0] },
        4: { bongo_hi: [2,0,1,0, 2,0,1,0, 2,0,1,0, 2,1,2,2], bongo_lo: [0,0,0,0, 0,0,0,0, 0,0,0,0, 2,0,2,0] }
      }, 4),

      // F2-05: Bossa Nova — Surdo 2-feel + Bossa Clave + Ganza Shaker eighths + 4-bar nuance
      fac_f2_05: makePhraseGroove({
        conga_lo:   [2,0,0,0, 0,0,1,0, 2,0,0,0, 0,0,1,0],
        bongo_hi:   [3,0,0,2, 0,0,2,0, 0,0,2,0, 0,2,0,0],
        bongo_lo:   [0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0],
        shaker_hi:  [2,0,1,0, 2,0,1,0, 2,0,1,0, 2,0,1,0]
      }, {
        2: { bongo_hi: [3,0,0,2, 0,0,2,0, 0,0,2,0, 0,0,2,0] },
        4: { bongo_hi: [3,0,0,2, 0,0,2,0, 0,0,2,0, 0,2,1,0], conga_lo: [2,0,0,0, 0,0,1,0, 2,0,0,0, 0,0,2,0] }
      }, 4),

      // F2-06: Samba — Authentic Surdo 2&4 + Ganza 16th Shaker + Partido Alto Cowbell + Tambourine
      fac_f2_06: makePhraseGroove({
        conga_lo:   [2,0,0,2, 3,0,0,2, 2,0,0,2, 3,0,0,2],
        conga_hi:   [0,0,2,0, 0,1,2,0, 0,0,2,0, 0,1,3,0],
        shaker_hi:  [2,1,1,2, 2,1,1,2, 2,1,1,2, 2,1,1,2],
        cowbell_1:  [3,0,0,2, 0,0,2,0, 0,2,0,0, 2,0,2,0]
      }, {
        2: { tambourine: [0,0,1,0, 2,0,0,1, 0,0,1,0, 2,0,0,1] },
        4: { conga_hi: [0,0,2,0, 0,1,2,0, 0,2,2,0, 2,1,3,2], cowbell_1: [3,0,0,2, 0,0,2,0, 0,2,0,0, 3,0,3,0] }
      }, 4),

      // F2-07: Salsa Tumbao — Conga Tumbao + Mambo Cowbell + Timbale Cascara & Bar 4 Abanico
      fac_f2_07: makePhraseGroove({
        conga_hi_m: [0,0,0,0, 3,0,0,0, 0,0,0,0, 3,0,0,0],
        conga_hi:   [1,0,2,0, 0,0,2,0, 1,0,2,0, 0,0,3,2],
        conga_lo:   [0,0,0,0, 0,0,3,0, 0,0,0,0, 0,0,3,0],
        timb14r:    [2,0,1,0, 2,0,2,0, 2,0,1,0, 2,0,2,0],
        cowbell_2:  [3,0,0,2, 2,0,2,0, 3,0,2,0, 2,0,2,0]
      }, {
        2: { timb15o: [0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,2,0] },
        4: { timb14o: [0,0,0,0, 0,0,0,0, 0,0,2,0, 3,0,3,2], timb15o: [0,0,0,0, 0,0,0,0, 0,0,0,2, 0,2,0,0] }
      }, 4),

      // F2-08: Mambo — Hot Mambo Bell + Conga Tumbao + Timbale accents
      fac_f2_08: makePhraseGroove({
        conga_hi_m: [0,0,0,0, 3,0,0,0, 0,0,0,0, 3,0,0,0],
        conga_hi:   [0,0,2,0, 0,0,3,2, 0,0,2,0, 0,0,3,2],
        conga_lo:   [0,0,0,0, 0,0,3,0, 0,0,0,0, 0,0,3,0],
        cowbell_2:  [3,0,2,0, 2,0,3,0, 2,0,2,0, 3,0,2,0],
        timb14r:    [2,0,0,0, 2,0,0,0, 2,0,0,0, 2,0,0,0]
      }, {
        2: { timb15r: [0,0,0,0, 0,0,2,0, 0,0,0,0, 0,0,2,0] },
        4: { timb14o: [0,0,0,0, 0,0,0,0, 2,0,2,0, 3,2,3,2], timb15o: [0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,3,0] }
      }, 4),

      // F2-09: Merengue — Driving Tambora-style Conga + Guira (Guiro) + Quarter Cowbell
      fac_f2_09: makePhraseGroove({
        conga_lo:   [3,0,0,0, 2,0,2,0, 3,0,0,0, 2,0,2,0],
        conga_hi:   [0,0,2,0, 0,0,3,0, 0,0,2,0, 0,0,3,2],
        guiro_1:    [2,0,2,0, 2,0,2,0, 2,0,2,0, 2,0,2,0],
        cowbell_1:  [3,0,0,0, 3,0,0,0, 3,0,0,0, 3,0,0,0]
      }, {
        2: { guiro_2: [0,0,0,0, 0,0,2,0, 0,0,0,0, 0,0,2,0] },
        4: { conga_hi: [0,0,2,0, 0,0,3,0, 0,2,2,0, 3,0,3,2], timb14o: [0,0,0,0, 0,0,0,0, 0,0,0,0, 2,0,3,0] }
      }, 4),

      // F2-10: Cumbia — Authentic Guiro scrape + Conga 2&4 + Cowbell
      fac_f2_10: makePhraseGroove({
        conga_lo:   [0,0,0,0, 3,0,0,0, 0,0,0,0, 3,0,0,0],
        conga_hi:   [0,0,2,2, 0,0,0,0, 0,0,2,2, 0,0,0,0],
        conga_hi_m: [2,0,0,0, 0,0,2,0, 2,0,0,0, 0,0,2,0],
        guiro_1:    [2,0,1,2, 2,0,1,2, 2,0,1,2, 2,0,1,2],
        cowbell_1:  [2,0,0,0, 0,0,2,0, 2,0,0,0, 0,0,2,0]
      }, {
        2: { guiro_2: [0,0,2,0, 0,0,0,0, 0,0,2,0, 0,0,0,0] },
        4: { conga_hi: [0,0,2,2, 0,0,0,0, 0,0,2,2, 2,0,3,2] }
      }, 4),

      // F2-11: Reggae One-Drop — Beat 3 One-Drop + Skank Shaker + Rimshot + Bar 4 Dub fill
      fac_f2_11: makePhraseGroove({
        conga_lo:   [0,0,0,0, 0,0,0,0, 3,0,0,0, 0,0,0,0],
        conga_hi_m: [0,0,0,0, 2,0,0,0, 0,0,0,0, 2,0,0,0],
        shaker_hi:  [1,0,2,0, 1,0,2,0, 1,0,2,0, 1,0,2,0],
        bongo_lo:   [0,0,0,0, 0,0,0,0, 2,0,0,1, 0,0,0,0],
        timb14r:    [0,0,0,0, 2,0,0,0, 0,0,0,0, 2,0,0,0]
      }, {
        2: { bongo_hi: [0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,2,1] },
        4: { bongo_hi: [0,0,0,0, 0,0,0,0, 0,0,2,0, 2,0,3,2], conga_lo: [0,0,0,0, 0,0,0,0, 3,0,0,0, 0,0,2,0] }
      }, 4),

      // F2-12: Reggaeton / Dembow — Classic 3+3+2 Dembow + Claps + Shaker + Bar 4 build
      fac_f2_12: makePhraseGroove({
        conga_lo:   [3,0,0,0, 3,0,0,0, 3,0,0,0, 3,0,0,0],
        conga_hi_m: [0,0,0,3, 0,0,3,0, 0,0,0,3, 0,0,3,0],
        claps:      [0,0,0,2, 0,0,2,0, 0,0,0,2, 0,0,2,0],
        shaker_hi:  [1,0,1,0, 1,0,1,0, 1,0,1,0, 1,0,1,0]
      }, {
        2: { bongo_hi: [0,0,0,2, 0,0,2,0, 0,0,0,2, 0,0,2,1] },
        4: { conga_hi_m: [0,0,0,3, 0,0,3,0, 0,0,0,3, 2,2,3,2], claps: [0,0,0,2, 0,0,2,0, 0,0,0,2, 2,0,3,0] }
      }, 4),

      // --- BANK F3: THAI / LUK THUNG / ISAN (Authentic 8-Bar Thai Phrasing with Real Thai Percussion) ---
      // F3-01: สามช่า (Sam Cha) — ตุ้ม-ป๊ะ-ตุ้ม-ตุ้ม-ป๊ะ + ฉิ่ง(1,3)-ฉับ(2,4) + ฉาบเปิด/ปิดสลับ + ส่งห้อง 4 & 8
      fac_f3_01: makePhraseGroove({
        conga_lo:    [3,0,0,0, 0,0,3,0, 3,0,0,0, 0,0,3,0],
        conga_hi_m:  [0,0,0,0, 3,0,0,0, 0,0,0,0, 3,0,0,0],
        conga_hi:    [0,0,2,0, 0,0,0,0, 0,0,2,0, 0,0,2,2],
        ching_open:  [2,0,0,0, 0,0,0,0, 2,0,0,0, 0,0,0,0],
        ching_close: [0,0,0,0, 3,0,0,0, 0,0,0,0, 3,0,0,0],
        chaab_mo:    [0,0,2,0, 0,0,0,0, 0,0,2,0, 0,0,2,0],
        chaab_mc:    [0,0,0,0, 2,0,0,0, 0,0,0,0, 2,0,0,0]
      }, {
        2: { chaab_mo: [0,0,2,0, 0,0,2,0, 0,0,2,0, 0,0,2,0] },
        4: { conga_hi: [0,0,2,0, 0,0,0,0, 0,0,2,0, 2,0,3,2], timb14o: [0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,2,3] },
        6: { chaab_mo: [0,0,2,0, 0,0,2,0, 0,0,2,0, 0,0,2,0] },
        8: { conga_hi: [0,0,2,0, 0,0,0,0, 2,0,2,0, 3,2,3,3], timb14o: [0,0,0,0, 0,0,0,0, 0,0,2,0, 2,0,3,3], chaab_mo: [0,0,2,0, 0,0,0,0, 0,0,2,0, 0,0,3,0] }
      }, 8),

      // F3-02: รำวง (Ramwong / รำโทน) — กลองสองหน้า/โทนแท้ ป๊ะ-โท่น-โท่น + ฉิ่ง(2)-ฉับ(4) อัตรา 2 ชั้น + โหม่งลง 4 (ไม่ตีฉาบรัว)
      fac_f3_02: makePhraseGroove({
        glong2_L:    [2,0,0,0, 0,0,3,0, 0,0,0,0, 3,0,2,0],
        glong2_c:    [0,0,3,0, 0,0,0,0, 0,0,3,0, 0,0,0,0],
        glong2_s:    [0,0,0,0, 2,0,0,0, 2,0,0,0, 0,0,0,0],
        ching_open:  [0,0,0,0, 2,0,0,0, 0,0,0,0, 0,0,0,0],
        ching_close: [0,0,0,0, 0,0,0,0, 0,0,0,0, 3,0,0,0],
        khong_lg:    [0,0,0,0, 0,0,0,0, 0,0,0,0, 2,0,0,0]
      }, {
        2: { glong2_s: [0,0,0,0, 2,0,0,0, 2,0,0,0, 0,0,1,0] },
        4: { glong2_s: [0,0,0,0, 2,0,0,0, 2,0,0,0, 0,2,3,2], glong2_L: [2,0,0,0, 0,0,3,0, 0,0,0,0, 3,0,0,0] },
        6: { glong2_L: [2,0,0,0, 0,0,3,0, 0,0,0,0, 3,0,2,0], glong2_s: [0,0,0,0, 2,0,0,0, 2,0,0,0, 0,0,2,0] },
        8: { glong2_s: [0,0,0,0, 2,0,0,0, 2,0,2,0, 0,2,3,2], pomang_1: [0,0,0,0, 0,0,0,0, 0,0,0,0, 2,0,0,0], khong_lg: [0,0,0,0, 0,0,0,0, 0,0,0,0, 3,0,0,0] }
      }, 8),

      // F3-03: ลูกทุ่ง (Luk Thung) — คองก้าลูกทุ่งมาตรฐาน + ฉิ่ง(1,3)-ฉับ(2,4) + ฉาบเปิด/ปิดนุ่มเฉพาะ 2&,4& + Shaker ประคอง
      fac_f3_03: makePhraseGroove({
        conga_lo:    [3,0,0,0, 0,0,2,0, 3,0,0,0, 0,0,2,0],
        conga_hi_m:  [0,0,0,0, 3,0,0,0, 0,0,0,0, 3,0,0,0],
        conga_hi:    [0,0,2,0, 0,0,0,0, 0,0,2,0, 0,0,0,2],
        ching_open:  [2,0,0,0, 0,0,0,0, 2,0,0,0, 0,0,0,0],
        ching_close: [0,0,0,0, 3,0,0,0, 0,0,0,0, 3,0,0,0],
        chaab_mo:    [0,0,0,0, 0,0,1,0, 0,0,0,0, 0,0,2,0],
        chaab_mc:    [0,0,0,0, 0,0,0,0, 1,0,0,0, 0,0,0,0],
        shaker_lo:   [1,0,1,0, 1,0,1,0, 1,0,1,0, 1,0,1,0]
      }, {
        2: { conga_hi: [0,0,2,0, 0,0,0,0, 0,0,2,0, 0,0,2,1] },
        4: { conga_hi: [0,0,2,0, 0,0,0,0, 0,0,2,0, 2,0,3,2] },
        6: { conga_lo: [3,0,0,0, 0,0,2,0, 3,0,0,0, 0,0,3,0] },
        8: { conga_hi: [0,0,2,0, 0,0,0,0, 0,2,2,0, 2,1,3,2], chaab_mo: [0,0,0,0, 0,0,1,0, 0,0,0,0, 0,0,3,0] }
      }, 8),

      // F3-04: อีสาน / หมอลำ (Isan / Mor Lam ลำเพลิน) — คองก้าเด้งขัดจังหวะ + ฉาบกลางเปิด/ปิดยกชัด + โหม่งลง 1 + ส่งห้อง 4 & 8
      fac_f3_04: makePhraseGroove({
        conga_lo:    [3,0,0,0, 0,0,3,0, 3,0,0,0, 0,0,3,0],
        conga_hi_m:  [0,0,0,0, 3,0,0,0, 0,0,0,0, 3,0,0,0],
        conga_hi:    [0,0,2,0, 0,0,0,2, 0,0,2,0, 0,2,0,2],
        ching_open:  [2,0,0,0, 0,0,0,0, 2,0,0,0, 0,0,0,0],
        ching_close: [0,0,0,0, 3,0,0,0, 0,0,0,0, 3,0,0,0],
        chaab_mo:    [0,0,3,0, 0,0,2,0, 0,0,3,0, 0,0,3,0],
        chaab_mc:    [0,0,0,0, 2,0,0,0, 0,0,0,0, 2,0,0,0],
        khong_lg:    [3,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0]
      }, {
        2: { khong_lg: [0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0] },
        4: { conga_hi: [0,0,2,0, 0,0,0,2, 0,0,2,2, 2,0,3,2], khong_lg: [0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0] },
        6: { khong_lg: [0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0] },
        8: { conga_hi: [0,0,2,0, 0,0,0,2, 2,0,2,2, 3,2,3,3], timb14o: [0,0,0,0, 0,0,0,0, 0,0,0,0, 2,0,3,3], khong_lg: [0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0] }
      }, 8),

      // F3-05: ลำซิ่ง / รถแห่ (Lam Sing) — ทุ้มย้ำ 4 จังหวะ + ฉาบใหญ่เปิด/ปิดยกแรง + Timbale ส่งมันส์ๆ ห้อง 4 & 8
      fac_f3_05: makePhraseGroove({
        conga_lo:    [3,0,0,0, 2,0,3,0, 3,0,0,0, 2,0,3,0],
        conga_hi_m:  [0,0,0,0, 3,0,0,0, 0,0,0,0, 3,0,0,0],
        conga_hi:    [0,0,2,0, 0,0,0,0, 0,0,2,0, 0,0,2,2],
        ching_open:  [2,0,0,0, 0,0,0,0, 2,0,0,0, 0,0,0,0],
        ching_close: [0,0,0,0, 3,0,0,0, 0,0,0,0, 3,0,0,0],
        chaab_lo:    [0,0,2,0, 0,0,2,0, 0,0,2,0, 0,0,3,0],
        chaab_lc:    [0,0,0,0, 2,0,0,0, 0,0,0,0, 2,0,0,0]
      }, {
        2: { timb14r: [0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,2,0] },
        4: { timb14o: [0,0,0,0, 0,0,0,0, 0,0,2,0, 2,2,3,2], conga_hi: [0,0,2,0, 0,0,0,0, 0,0,2,0, 2,0,3,2] },
        6: { timb14r: [0,0,0,0, 0,0,0,0, 0,0,2,0, 0,0,2,0] },
        8: { timb14o: [0,0,0,0, 0,0,0,0, 2,0,2,2, 3,2,3,3], timb15o: [0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,3,0], chaab_lo: [0,0,2,0, 0,0,2,0, 0,0,2,0, 0,0,3,0] }
      }, 8),

      // F3-06: กันตรึม (Kantrum อีสานใต้) — กลองสองหน้า/กันตรึมกระตุก syncopated + ฉิ่ง-ฉับกระชับ + ฉาบขัด
      fac_f3_06: makePhraseGroove({
        glong2_L:    [3,0,0,2, 0,0,3,0, 3,0,0,2, 0,0,3,0],
        glong2_c:    [0,0,0,0, 3,0,0,0, 0,0,0,0, 3,0,0,0],
        glong2_s:    [0,0,2,0, 0,2,0,0, 0,0,2,0, 0,2,0,2],
        ching_open:  [2,0,0,0, 0,0,0,0, 2,0,0,0, 0,0,0,0],
        ching_close: [0,0,0,0, 3,0,0,0, 0,0,0,0, 3,0,0,0],
        chaab_mo:    [0,0,3,0, 0,0,0,0, 0,0,3,0, 0,0,2,0],
        chaab_mc:    [0,0,0,0, 2,0,0,0, 0,0,0,0, 2,0,0,0]
      }, {
        2: { glong2_s: [0,0,2,0, 0,2,0,1, 0,0,2,0, 0,2,2,2] },
        4: { glong2_s: [0,0,2,0, 0,2,0,0, 0,0,2,2, 2,2,3,2], conga_hi_m: [0,0,0,0, 2,0,0,0, 0,0,0,0, 3,0,0,0] },
        6: { glong2_s: [0,0,2,0, 0,2,0,1, 0,0,2,0, 0,2,2,2] },
        8: { glong2_s: [0,0,2,0, 0,2,0,0, 2,2,2,0, 3,2,3,3], glong2_L: [3,0,0,2, 0,0,3,0, 3,0,0,0, 0,0,3,0] }
      }, 8),

      // F3-07: ตะลุง (Talung ภาคใต้) — ทับตะลุง เติบ-จะ-จะ-เติบ | เติบ-จะ-จะ-จะ + โหม่งคู่ทุ้ม-แหลม (khong_lg + khong_md) + ฉิ่ง-ฉับ
      fac_f3_07: makePhraseGroove({
        glong2_L:    [3,0,0,0, 0,0,3,0, 3,0,0,0, 0,0,0,0],
        glong2_s:    [0,0,2,0, 2,0,0,0, 0,0,2,0, 2,0,2,0],
        glong2_c:    [0,0,0,0, 0,0,0,0, 0,0,0,0, 2,0,0,0],
        khong_lg:    [2,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0],
        khong_md:    [0,0,0,0, 0,0,0,0, 2,0,0,0, 0,0,0,0],
        ching_open:  [2,0,0,0, 0,0,0,0, 2,0,0,0, 0,0,0,0],
        ching_close: [0,0,0,0, 3,0,0,0, 0,0,0,0, 3,0,0,0],
        chaab_mo:    [0,0,0,0, 0,0,2,0, 0,0,0,0, 0,0,2,0]
      }, {
        2: { glong2_s: [0,0,2,0, 2,0,0,0, 0,0,2,0, 2,0,2,2] },
        4: { glong2_s: [0,0,2,0, 2,0,0,0, 0,0,2,2, 2,2,3,2], khong_md: [0,0,0,0, 0,0,0,0, 2,0,0,0, 0,0,0,0] },
        6: { glong2_s: [0,0,2,0, 2,0,0,0, 0,0,2,0, 2,0,2,2] },
        8: { glong2_s: [0,0,2,0, 2,0,0,0, 2,0,2,2, 3,2,3,2], chaab_mo: [0,0,0,0, 0,0,2,0, 0,0,2,0, 0,0,3,0] }
      }, 8),

      // F3-08: กลองยาว (Klong Yao) — แห่กลองยาว บ่อม(1)-เพิ่ง(2)-ป๊ะ(2&/3)-เพิ่ง(4) + โหม่ง 1,3 + ฉาบใหญ่เปิด-ปิด
      fac_f3_08: makePhraseGroove({
        glong2_L:    [3,0,0,0, 0,0,0,0, 3,0,0,0, 0,0,2,0],
        glong2_s:    [0,0,0,0, 2,0,0,0, 0,0,0,0, 2,0,0,0],
        glong2_c:    [0,0,2,0, 0,0,2,0, 0,0,3,0, 0,0,0,0],
        khong_lg:    [3,0,0,0, 0,0,0,0, 2,0,0,0, 0,0,0,0],
        ching_open:  [2,0,0,0, 0,0,0,0, 2,0,0,0, 0,0,0,0],
        ching_close: [0,0,0,0, 3,0,0,0, 0,0,0,0, 3,0,0,0],
        chaab_lo:    [0,0,2,0, 0,0,0,0, 0,0,2,0, 0,0,2,0],
        chaab_lc:    [0,0,0,0, 2,0,0,0, 0,0,0,0, 2,0,0,0]
      }, {
        2: { glong2_s: [0,0,0,0, 2,0,0,2, 0,0,0,0, 2,0,0,2] },
        4: { glong2_s: [0,0,0,0, 2,0,0,0, 0,0,2,2, 2,2,3,2], glong2_L: [3,0,0,0, 0,0,0,0, 3,0,0,0, 0,0,0,0] },
        6: { glong2_s: [0,0,0,0, 2,0,0,2, 0,0,0,0, 2,0,0,2] },
        8: { glong2_s: [0,0,0,0, 2,0,2,0, 2,0,2,2, 3,2,3,3], chaab_lo: [0,0,2,0, 0,0,0,0, 0,0,2,0, 0,0,3,0] }
      }, 8),

      // F3-09: หน้าทับสองไม้ (Na Thap Song Mai) — กลองสองหน้าแท้: (-- โจ๊ะ จ๊ะ)(ติง ติง - ติง) | (-- โจ๊ะ จ๊ะ)(ติง ติง - ทั่ม) + ฉิ่ง(2)-ฉับ(4)-โหม่ง(4)
      fac_f3_09: makePhraseGroove({
        glong2_c:    [0,0,2,2, 0,0,0,0, 0,0,2,2, 0,0,0,0],
        glong2_s:    [0,0,0,0, 2,2,0,2, 0,0,0,0, 2,2,0,0],
        glong2_L:    [0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,3,0],
        ching_open:  [0,0,0,0, 3,0,0,0, 0,0,0,0, 0,0,0,0],
        ching_close: [0,0,0,0, 0,0,0,0, 0,0,0,0, 3,0,0,0],
        khong_lg:    [0,0,0,0, 0,0,0,0, 0,0,0,0, 3,0,0,0]
      }, {
        1: { glong2_L: [0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0], glong2_s: [0,0,0,0, 2,2,0,2, 0,0,0,0, 2,2,2,0], khong_lg: [0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0] },
        3: { glong2_L: [0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0], glong2_s: [0,0,0,0, 2,2,0,2, 0,0,0,0, 2,2,2,0], khong_lg: [0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0] },
        5: { glong2_L: [0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0], glong2_s: [0,0,0,0, 2,2,0,2, 0,0,0,0, 2,2,2,0], khong_lg: [0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0] },
        7: { glong2_L: [0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0], glong2_s: [0,0,0,0, 2,2,0,2, 0,0,0,0, 2,2,2,0], khong_lg: [0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0] },
        8: { pomang_1: [0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,2,0], pomang_2: [0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,2], khong_lg: [0,0,0,0, 0,0,0,0, 0,0,0,0, 3,0,0,0] }
      }, 8),

      // F3-10: ชาโดว์ (Shadow 60s) — วงชาโดว์ยุค 60s คองก้า + แทมบูรีน + Shaker โยก 8th + ส่งห้อง 4 & 8
      fac_f3_10: makePhraseGroove({
        conga_lo:   [3,0,0,0, 0,0,3,0, 3,0,0,0, 0,0,2,0],
        conga_hi_m: [0,0,0,0, 3,0,0,0, 0,0,0,0, 3,0,0,0],
        tambourine: [0,0,0,0, 2,0,0,0, 0,0,0,0, 2,0,0,0],
        shaker_hi:  [2,0,1,0, 2,0,1,0, 2,0,1,0, 2,0,1,0]
      }, {
        2: { bongo_hi: [0,0,0,0, 0,0,0,0, 0,0,1,0, 0,0,2,0] },
        4: { bongo_hi: [0,0,0,0, 0,0,0,0, 0,0,2,0, 2,0,3,2] },
        6: { bongo_hi: [0,0,0,0, 0,0,0,0, 0,0,1,0, 0,0,2,0] },
        8: { conga_hi: [0,0,0,0, 0,0,0,0, 0,0,2,0, 2,2,3,2], tambourine: [0,0,0,0, 2,0,0,0, 0,0,0,0, 3,0,2,0] }
      }, 8),

      // F3-11: ลูกกรุง (Luk Krung) — สโลว์/บีกินลูกกรุงนุ่มนวล คองก้า + บองโก้ + Shaker Low + Guiro เบาๆ
      fac_f3_11: makePhraseGroove({
        conga_lo:   [3,0,0,0, 0,0,2,0, 0,0,0,0, 2,0,0,0],
        conga_hi_m: [0,0,0,0, 2,0,0,0, 0,0,0,0, 2,0,0,0],
        conga_hi:   [0,0,1,0, 0,0,0,0, 0,0,2,0, 0,0,2,0],
        bongo_hi:   [2,0,0,0, 1,0,2,0, 1,0,2,0, 1,0,2,0],
        shaker_lo:  [1,0,0,0, 1,0,1,0, 1,0,0,0, 1,0,1,0]
      }, {
        2: { guiro_1: [1,0,0,0, 0,0,0,0, 1,0,0,0, 0,0,0,0] },
        4: { bongo_hi: [2,0,0,0, 1,0,2,0, 1,0,2,0, 2,1,2,2], bongo_lo: [0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,2,0] },
        6: { guiro_1: [1,0,0,0, 0,0,0,0, 1,0,0,0, 0,0,0,0] },
        8: { bongo_hi: [2,0,0,0, 1,0,2,0, 2,0,2,1, 2,1,3,1], bongo_lo: [0,0,0,0, 0,0,0,0, 0,0,0,0, 2,0,2,0] }
      }, 8),

      // F3-12: เพื่อชีวิต (Phuea Chiwit) — โฟล์กร็อก/สามช่าเพื่อชีวิต คองก้าแน่น + แทมบูรีน + คาวเบลล์ + ส่งห้อง 4 & 8
      fac_f3_12: makePhraseGroove({
        conga_lo:   [3,0,0,0, 0,0,3,0, 3,0,0,0, 0,0,2,0],
        conga_hi_m: [0,0,0,0, 3,0,0,0, 0,0,0,0, 3,0,0,0],
        conga_hi:   [0,0,2,0, 0,0,0,0, 0,0,2,0, 0,0,0,2],
        tambourine: [1,0,1,0, 2,0,1,0, 1,0,1,0, 2,0,1,0],
        cowbell_1:  [3,0,0,0, 2,0,0,0, 3,0,0,0, 2,0,0,0]
      }, {
        2: { conga_hi: [0,0,2,0, 0,0,0,0, 0,0,2,0, 0,0,2,2] },
        4: { conga_hi: [0,0,2,0, 0,0,0,0, 0,0,2,0, 2,0,3,2], cowbell_1: [3,0,0,0, 2,0,0,0, 3,0,0,0, 3,0,2,0] },
        6: { conga_hi: [0,0,2,0, 0,0,0,0, 0,0,2,0, 0,0,2,2] },
        8: { conga_hi: [0,0,2,0, 0,0,0,0, 2,0,2,0, 3,2,3,3], tambourine: [1,0,1,0, 2,0,1,0, 1,0,1,0, 3,0,3,0] }
      }, 8),

      // --- BANK F4: DANCE / GROOVE / UTILITY / LIVE FILLS (4-bar phrasing, international instruments ONLY) ---
      // F4-01: House / EDM Top-Loop — 16th Shaker + Claps 2&4 + syncopated Conga + Offbeat Cowbell
      fac_f4_01: makePhraseGroove({
        conga_lo:   [0,0,0,2, 0,0,2,0, 0,0,0,2, 0,0,3,0],
        conga_hi:   [0,0,2,0, 0,0,0,2, 0,0,2,0, 0,2,0,2],
        shaker_hi:  [1,1,2,1, 1,1,2,1, 1,1,2,1, 1,1,2,1],
        claps:      [0,0,0,0, 3,0,0,0, 0,0,0,0, 3,0,0,0],
        cowbell_1:  [0,0,2,0, 0,0,2,0, 0,0,2,0, 0,0,2,0]
      }, {
        2: { tambourine: [0,0,2,0, 0,0,2,0, 0,0,2,0, 0,0,2,0] },
        4: { claps: [0,0,0,0, 3,0,0,0, 0,0,0,0, 3,0,2,2], conga_hi: [0,0,2,0, 0,0,0,2, 0,2,2,0, 2,2,3,2] }
      }, 4),

      // F4-02: Afrobeat — Interlocking Shaker + Cowbell + Conga + Bongo
      fac_f4_02: makePhraseGroove({
        conga_lo:   [3,0,0,0, 0,0,2,0, 0,0,2,0, 0,0,3,0],
        conga_hi_m: [0,0,2,0, 2,0,0,0, 0,0,0,2, 2,0,0,0],
        shaker_hi:  [2,0,1,0, 2,0,1,0, 2,0,1,0, 2,0,1,0],
        cowbell_2:  [3,0,0,2, 0,0,2,0, 0,2,0,0, 2,0,2,0]
      }, {
        2: { bongo_hi: [0,0,0,2, 0,2,0,0, 0,0,0,2, 0,2,0,2] },
        4: { conga_hi: [0,0,0,0, 0,0,0,0, 0,0,2,0, 2,0,3,2], cowbell_2: [3,0,0,2, 0,0,2,0, 0,2,0,0, 3,0,2,0] }
      }, 4),

      // F4-03: Hip-Hop Pocket — Boom-Bap Conga + Claps 2&4 + Crisp Shaker
      fac_f4_03: makePhraseGroove({
        conga_lo:   [3,0,0,0, 0,0,0,2, 0,0,3,0, 0,0,0,0],
        conga_hi_m: [0,0,0,0, 3,0,0,0, 0,0,0,0, 3,0,0,0],
        claps:      [0,0,0,0, 3,0,0,0, 0,0,0,0, 3,0,0,0],
        shaker_hi:  [1,0,2,0, 1,0,2,0, 1,0,2,0, 1,0,2,1]
      }, {
        2: { conga_lo: [3,0,0,0, 0,0,0,2, 0,0,3,0, 0,0,1,0] },
        4: { conga_lo: [3,0,0,0, 0,0,0,2, 0,0,3,0, 0,0,2,2], claps: [0,0,0,0, 3,0,0,0, 0,0,0,0, 3,0,0,2] }
      }, 4),

      // F4-04: Trap / Modern R&B Top — Sparse Conga + Crisp Claps + 16th Shaker roll on Bar 4
      fac_f4_04: makePhraseGroove({
        conga_lo:   [3,0,0,0, 0,0,0,0, 0,0,2,0, 0,0,0,0],
        claps:      [0,0,0,0, 0,0,0,0, 3,0,0,0, 0,0,0,0],
        shaker_hi:  [2,0,1,0, 2,0,1,1, 2,0,1,0, 2,0,2,1],
        bongo_hi:   [0,0,2,0, 0,1,0,2, 0,0,2,0, 0,1,2,0]
      }, {
        2: { shaker_hi: [2,0,1,0, 2,1,1,1, 2,0,1,0, 2,0,2,1] },
        4: { shaker_hi: [2,0,1,0, 2,0,1,0, 2,1,2,1, 3,2,3,2], claps: [0,0,0,0, 0,0,0,0, 3,0,0,0, 0,0,2,0] }
      }, 4),

      // F4-05: Tribal Stage Percussion — Deep Conga + Bongo + Timbale accents + Bar 4 climax
      fac_f4_05: makePhraseGroove({
        conga_lo:   [3,0,2,0, 3,0,0,2, 3,0,2,0, 3,0,2,2],
        conga_hi:   [0,2,0,2, 0,2,3,0, 0,2,0,2, 0,2,3,2],
        bongo_hi:   [2,0,2,1, 2,0,2,1, 2,0,2,1, 2,1,3,2],
        bongo_lo:   [0,0,0,2, 0,0,2,0, 0,0,0,2, 0,0,2,0]
      }, {
        2: { shaker_hi: [2,0,2,0, 2,0,2,0, 2,0,2,0, 2,0,2,0] },
        4: { timb14o: [0,0,0,0, 0,0,0,0, 2,0,2,0, 3,2,3,3], conga_lo: [3,0,2,0, 3,0,0,2, 3,0,2,0, 3,0,3,3] }
      }, 4),

      // F4-06: 3-2 Son Clave Bell — Pure 3-2 Clave + gentle Shaker pulse
      fac_f4_06: makePhraseGroove({
        cowbell_1:  [3,0,0,3, 0,0,3,0, 0,0,3,0, 3,0,0,0],
        shaker_lo:  [1,0,1,0, 1,0,1,0, 1,0,1,0, 1,0,1,0]
      }, {
        4: { shaker_lo: [1,0,1,0, 1,0,1,0, 1,0,1,0, 1,0,2,0] }
      }, 4),

      // F4-07: 2-3 Son Clave Bell — Pure 2-3 Clave + gentle Shaker pulse
      fac_f4_07: makePhraseGroove({
        cowbell_1:  [0,0,3,0, 3,0,0,0, 3,0,0,3, 0,0,3,0],
        shaker_lo:  [1,0,1,0, 1,0,1,0, 1,0,1,0, 1,0,1,0]
      }, {
        4: { shaker_lo: [1,0,1,0, 1,0,1,0, 1,0,1,0, 1,0,2,0] }
      }, 4),

      // F4-08: Cowbell 4-Beat — Clean Quarter Cowbell with Bar 4 pickup
      fac_f4_08: makePhraseGroove({
        cowbell_1:  [3,0,0,0, 2,0,0,0, 3,0,0,0, 2,0,0,0]
      }, {
        4: { cowbell_1: [3,0,0,0, 2,0,0,0, 3,0,0,0, 2,0,2,0] }
      }, 4),

      // F4-09: Cowbell 8-Beat — Clean 8th Cowbell with Bar 4 accent
      fac_f4_09: makePhraseGroove({
        cowbell_1:  [3,0,1,0, 2,0,1,0, 3,0,1,0, 2,0,1,0]
      }, {
        4: { cowbell_1: [3,0,1,0, 2,0,1,0, 3,0,1,0, 2,0,2,0] }
      }, 4),

      // F4-10: Standard Conga Tumbao (Universal Stage Groove, 4-bar phrasing)
      fac_f4_10: makePhraseGroove({
        conga_hi_m: [1,0,0,0, 3,0,0,0, 1,0,0,0, 3,0,0,0],
        conga_hi:   [0,0,2,0, 0,0,2,0, 0,0,2,0, 0,0,3,2],
        conga_lo:   [0,0,0,0, 0,0,3,0, 0,0,0,0, 0,0,3,0]
      }, {
        2: { conga_hi: [0,0,2,0, 0,0,2,0, 0,0,2,1, 0,0,3,2] },
        4: { conga_hi: [0,0,2,0, 0,0,2,0, 0,2,2,0, 2,0,3,3], conga_lo: [0,0,0,0, 0,0,3,0, 0,0,0,0, 0,0,3,0] }
      }, 4),

      // F4-11: Bongo Roll — Expressive 4-bar Bongo Martillo & Solo Roll
      fac_f4_11: makePhraseGroove({
        bongo_hi:   [3,1,2,1, 3,1,2,1, 3,1,2,1, 3,2,3,2],
        bongo_lo:   [0,0,0,2, 0,0,2,0, 0,0,0,2, 0,0,3,2],
        conga_lo:   [2,0,0,0, 0,0,0,0, 2,0,0,0, 0,0,0,0]
      }, {
        2: { bongo_lo: [0,0,0,2, 0,0,2,0, 0,0,2,2, 0,0,3,2] },
        4: { bongo_hi: [3,1,2,1, 3,2,3,2, 3,2,3,2, 3,3,3,3], bongo_lo: [0,0,0,2, 0,0,2,0, 2,0,2,0, 0,0,3,2] }
      }, 4),

      // F4-12: Conga Solo — Dynamic 4-bar Call-and-Response Conga Solo
      fac_f4_12: makePhraseGroove({
        conga_lo:   [3,0,0,2, 0,0,3,0, 0,2,0,0, 3,0,2,0],
        conga_hi:   [0,2,3,0, 0,2,0,3, 2,0,3,2, 0,2,3,3],
        conga_hi_m: [0,0,0,0, 3,0,0,0, 0,0,0,0, 0,0,0,0]
      }, {
        2: { conga_hi_m: [0,0,0,0, 3,0,0,0, 0,0,0,0, 3,0,0,0] },
        4: { conga_lo: [3,0,0,2, 0,0,3,0, 3,0,2,0, 3,0,3,0], conga_hi: [0,2,3,0, 0,2,3,2, 0,2,3,2, 2,3,3,3] }
      }, 4)
    });

    // Record native bar length (4 bars for F1/F2/F4, 8 bars for F3 Thai)
    Object.keys(groovePresets).forEach((k) => {
      if (k.startsWith('fac_f3_')) factoryGrooveBars[k] = 8;
      else if (k.startsWith('fac_')) factoryGrooveBars[k] = 4;
      else factoryGrooveBars[k] = 4;
    });

    // IRON RULE GUARD: Strictly guarantee ZERO Thai instruments in ANY international groove (F1, F2, F4)
    (function enforceNoThaiInInternationalGrooves() {
      const thaiIds = Object.keys(PERC_CAT).filter((id) => PERC_CAT[id] === 'thai');
      Object.keys(groovePresets).forEach((k) => {
        if (/^fac_f[124]_/.test(k)) {
          const g = groovePresets[k];
          thaiIds.forEach((tid) => {
            if (Array.isArray(g[tid]) && g[tid].some((v) => v > 0)) {
              console.warn(`[IRON-RULE] Cleared Thai instrument "${tid}" from international groove "${k}"`);
              g[tid] = Array(MAX_SEQ_STEPS).fill(0);
            }
          });
        }
      });
    })();

    const factoryGroovePresets = JSON.parse(JSON.stringify(groovePresets));

    const state = {
      isRunning: false,
      panicMutedAll: false,
      keepScreenAwake: false,
      stageLocked: false,
      rightView: 'metronome',
      autoLinkPercWithMetro: false,
      percPlaying: false,
      percAuditionOnly: false, // true = play ONLY percussion (silent metronome) while composing
      activeStepLength: 16,
      percGridMode: '16_4',
      percTimeSig: '4_4',
      percQuantize: 'sixteenth',
      percRate: 1.0,
      percSwing: 50,
      percSwingBase: '16',
      percBars: 1,
      editingSeqBar: 0,
      activePresetKey: 'fac_f1_01',
      bpm: 120,
      baseAnchorBpm: 120,
      expressionMode: 'none',
      pendingATempoCountIn: false,
      pendingATempoBpm: null,
      ritardBars: 1,
      ritardEndPct: 55,
      ritardCurveExp: 1.35,
      ritardStartBpm: 120,
      ritardTotalBeats: 4,
      ritardBeatProgress: 0,
      ritardAutoSubEnabled: true,
      ritardAutoSubBpm: 65,
      ritardSavedSubPattern: null,
      ritardAutoStopScheduled: false,
      ritardAutoStopTimer: null,
      accelBars: 1,
      accelEndPct: 125,
      accelCurveExp: 1.25,
      accelStartBpm: 120,
      accelTotalBeats: 4,
      accelBeatProgress: 0,
      beatsPerBar: 4,
      beatUnit: 4,
      pendingOneBarCut: null,
      activeOneBarCut: null,
      subdivision: 1,
      subdivisionPattern: 'quarter',
      pendingSubdivisionPattern: null,
      accentBeat1: true,
      metroSoundKit: 11, // default CLEAR kit: clear & gentle, cuts through loud music
      metroAccentVol: 1.0,
      metroBeatVol: 1.0,
      metroSubVol: 1.0,
      voiceCountVol: 1.0,
      percVelS: 0.50,
      percVelM: 0.75,
      percVelH: 1.0,
      percHumanMs: 3,
      sfxNoteRepeat: false,
      sfxRepeatDiv: 4,
      voiceCountState: 'idle',
      voiceCountBeatsLeft: 0,
      nextCueBpm: 120,
      nextCueTs: 'SAME',
      armNextTempoCountIn: false,
      nextTempoCountInActive: false,
      route: 'R',
      clickChannel: 'R',
      gainL: 0.0,
      gainR: 1.0,
      currentBeat: 0,
      currentSubStep: 0,
      currentBarNumber: 1,
      nextNoteTime: 0.0,
      seqStepIndex: 0,
      nextSeqStepTime: 0.0,
      tapTimes: [],
      tempoMapEnabled: true,
      tempoMapCues: [],
      percEnabled: true,
      pendingPercPresetKey: null,
      percStartBarNumber: 1,
      percRoute: 'L',
      percGainL: 1.0,
      percGainR: 0.0,
      autoMutePercOnData: true,
      currentSongId: null,
      deckLoadingSongId: null,
      deckAutoAdvanced: false,
      currentSongTitle: '',
      currentFileName: '',
      currentAudioArrayBuffer: null,
      activeSetlistIndex: -1,
      currentQueueId: null,
      setlistItems: [],
      dataBuffer: null,
      dataSourceNode: null,
      dataPitchNodeL: null,
      dataPitchNodeR: null,
      dataDelayR: null,
      retiringDataSrc: null,
      countInArmedExit: false,
      dataSourceStartTime: 0,
      dataSourceEndTime: 0,
      dataFileStartSec: 0,
      dataSpeedRate: 1.0,
      dataSpeedBpmDelta: 0,
      dataPlayableDurationSec: 0,
      seekOffsetSec: 0,
      detectedClickSync: { found: false, clicks: [], intervalSec: 0, bpm: 0 },
      songBpm: 120,
      downbeatOffsetSec: 0,
      trimStartSec: 0,
      trimEndSec: 0,
      waveformPeaks: null,
      pitchSemitones: 0,
      autoMuteClickOnData: true,
      isDataPlaying: false,
      armDataNextBar: false,
      exitToLiveNextBar: false,
      dataGainL: 1.0,
      dataGainR: 1.0,
      autoHandoff: true,
      autoChainSongs: false,
      preloadedNextSong: null,
      queuedManualNextSong: null,
      sfxGain: 1.0,
      sfxIemGain: 1.0,
      sfxRoute: 'L',
      sfxEditMode: false,
      sfxBank: 'A',
      percBank: 'F1',
      sfxSelectedPad: 0,
      sfxFullLevel: true,
      masterOutGain: 1.0,
      limiterOn: true, // default ON: master limiter active protects the output
      limiterThresh: 0, // 0 dB = transparent; only hard-limits true >0 dB peaks (was -1.0, which caused the "compressed/บีบ" sound)
      limiterCeiling: -0.5,
      scMixerEq: null
    };

    const SFX_DEFAULT_PADS = [
      // ===== LEFT SIDE · ลำโพง (DATA / music channel = audience speakers) · Banks A–D =====
      // BANK A: 8 Stage Effect SFX
      { id: 0,  code: 'A01', name: 'Wind Chimes',   synth: null, bundledUrl: './audio/fx-01.wav', mode: 'hold',    poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'teal',    route: 'DATA', fileName: 'fx-01.wav' },
      { id: 1,  code: 'A02', name: 'Cymbal Roll',   synth: null, bundledUrl: './audio/fx-02.wav', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'teal',    route: 'DATA', fileName: 'fx-02.wav' },
      { id: 2,  code: 'A03', name: 'Bravo',         synth: null, bundledUrl: './audio/fx-03.wav', mode: 'hold',    poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'teal',    route: 'DATA', fileName: 'fx-03.wav' },
      { id: 3,  code: 'A04', name: 'Applause',      synth: null, bundledUrl: './audio/fx-04.wav', mode: 'hold',    poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'teal',    route: 'DATA', fileName: 'fx-04.wav' },
      { id: 4,  code: 'A05', name: 'Funny Rimshot', synth: null, bundledUrl: './audio/fx-05.wav', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'teal',    route: 'DATA', fileName: 'fx-05.wav' },
      { id: 5,  code: 'A06', name: 'Comedy Drum',   synth: null, bundledUrl: './audio/fx-06.wav', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'teal',    route: 'DATA', fileName: 'fx-06.wav' },
      { id: 6,  code: 'A07', name: 'Sad-Trumpet',   synth: null, bundledUrl: './audio/fx-07.wav', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'teal',    route: 'DATA', fileName: 'fx-07.wav' },
      { id: 7,  code: 'A08', name: 'Scratch',       synth: null, bundledUrl: './audio/fx-08.wav', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'teal',    route: 'DATA', fileName: 'fx-08.wav' },
      // BANK B: 8 Stage Effect SFX
      { id: 8,  code: 'B01', name: 'Gong',          synth: null, bundledUrl: './audio/fx-09.wav', mode: 'hold',    poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'teal',    route: 'DATA', fileName: 'fx-09.wav' },
      { id: 9,  code: 'B02', name: 'Drop Sound',    synth: null, bundledUrl: './audio/fx-10.wav', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'teal',    route: 'DATA', fileName: 'fx-10.wav' },
      { id: 10, code: 'B03', name: 'Horror',        synth: null, bundledUrl: './audio/fx-11.wav', mode: 'hold',    poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'teal',    route: 'DATA', fileName: 'fx-11.wav' },
      { id: 11, code: 'B04', name: 'Rain',          synth: null, bundledUrl: './audio/fx-12.wav', mode: 'hold',    poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'teal',    route: 'DATA', fileName: 'fx-12.wav' },
      { id: 12, code: 'B05', name: 'Nights',        synth: null, bundledUrl: './audio/fx-13.wav', mode: 'hold',    poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'teal',    route: 'DATA', fileName: 'fx-13.wav' },
      { id: 13, code: 'B06', name: 'Thunder',       synth: null, bundledUrl: './audio/fx-14.wav', mode: 'hold',    poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'teal',    route: 'DATA', fileName: 'fx-14.wav' },
      { id: 14, code: 'B07', name: 'Wind Blowing',  synth: null, bundledUrl: './audio/fx-15.wav', mode: 'hold',    poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'teal',    route: 'DATA', fileName: 'fx-15.wav' },
      { id: 15, code: 'B08', name: 'Motorcycle',    synth: null, bundledUrl: './audio/fx-16.wav', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'teal',    route: 'DATA', fileName: 'fx-16.wav' },
      // BANK C: 1 Stage Effect SFX + 7 empty user pads (still DATA / speaker side)
      { id: 16, code: 'C01', name: 'Gun',           synth: null, bundledUrl: './audio/fx-17.wav', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'teal',    route: 'DATA', fileName: 'fx-17.wav' },
      { id: 17, code: 'C02', name: 'USER PAD C2',   synth: null, bundledUrl: '', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'steel', route: 'DATA', fileName: '' },
      { id: 18, code: 'C03', name: 'USER PAD C3',   synth: null, bundledUrl: '', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'steel', route: 'DATA', fileName: '' },
      { id: 19, code: 'C04', name: 'USER PAD C4',   synth: null, bundledUrl: '', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'steel', route: 'DATA', fileName: '' },
      { id: 20, code: 'C05', name: 'USER PAD C5',   synth: null, bundledUrl: '', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'steel', route: 'DATA', fileName: '' },
      { id: 21, code: 'C06', name: 'USER PAD C6',   synth: null, bundledUrl: '', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'steel', route: 'DATA', fileName: '' },
      { id: 22, code: 'C07', name: 'USER PAD C7',   synth: null, bundledUrl: '', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'steel', route: 'DATA', fileName: '' },
      { id: 23, code: 'C08', name: 'USER PAD C8',   synth: null, bundledUrl: '', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'steel', route: 'DATA', fileName: '' },
      // BANK D: 8 empty user pads (DATA / speaker side)
      { id: 24, code: 'D01', name: 'เปิงมางรัว 1', synth: null, bundledUrl: './audio/pmr-1.wav', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'teal',   route: 'DATA', fileName: 'pmr-1.wav' },
      { id: 25, code: 'D02', name: 'เปิงมางรัว 2', synth: null, bundledUrl: './audio/pmr-2.wav', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'teal',   route: 'DATA', fileName: 'pmr-2.wav' },
      { id: 26, code: 'D03', name: 'เปิงมางรัว 3', synth: null, bundledUrl: './audio/pmr-3.wav', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'teal',   route: 'DATA', fileName: 'pmr-3.wav' },
      { id: 27, code: 'D04', name: 'เปิงมางรัว 4', synth: null, bundledUrl: './audio/pmr-4.wav', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'teal',   route: 'DATA', fileName: 'pmr-4.wav' },
      { id: 28, code: 'D05', name: 'เปิงมางรัว 5', synth: null, bundledUrl: './audio/pmr-5.wav', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'teal',   route: 'DATA', fileName: 'pmr-5.wav' },
      { id: 29, code: 'D06', name: 'เปิงมางรัว 6', synth: null, bundledUrl: './audio/pmr-6.wav', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'teal',   route: 'DATA', fileName: 'pmr-6.wav' },
      { id: 30, code: 'D07', name: 'USER PAD D7',   synth: null, bundledUrl: '', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'steel', route: 'DATA', fileName: '' },
      { id: 31, code: 'D08', name: 'USER PAD D8',   synth: null, bundledUrl: '', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'steel', route: 'DATA', fileName: '' },
      // ===== RIGHT SIDE · เมโทรนอม (CLICK / metronome channel = drummer monitor) · Banks E–H =====
      // BANK E: 8 Band Voice Cues — locked to metronome / click channel only
      { id: 32, code: 'E01', name: 'พร้อม',         synth: null, bundledUrl: './audio/voice-01.wav', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'purple', route: 'CLICK', fileName: 'voice-01.wav' },
      { id: 33, code: 'E02', name: 'พักจอย',       synth: null, bundledUrl: './audio/voice-02.wav', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'purple', route: 'CLICK', fileName: 'voice-02.wav' },
      { id: 34, code: 'E03', name: 'พักเบรค',      synth: null, bundledUrl: './audio/voice-03.wav', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'purple', route: 'CLICK', fileName: 'voice-03.wav' },
      { id: 35, code: 'E04', name: 'กลับเข้าลิส',   synth: null, bundledUrl: './audio/voice-04.wav', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'purple', route: 'CLICK', fileName: 'voice-04.wav' },
      { id: 36, code: 'E05', name: 'นิ่งเข้าไว้',    synth: null, bundledUrl: './audio/voice-05.wav', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'purple', route: 'CLICK', fileName: 'voice-05.wav' },
      { id: 37, code: 'E06', name: 'ไม่เป็นไร',     synth: null, bundledUrl: './audio/voice-06.wav', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'purple', route: 'CLICK', fileName: 'voice-06.wav' },
      { id: 38, code: 'E07', name: 'เฮงเบากีตาร์',  synth: null, bundledUrl: './audio/voice-07.wav', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'purple', route: 'CLICK', fileName: 'voice-07.wav' },
      { id: 39, code: 'E08', name: 'เฮงเล่นดังๆ',   synth: null, bundledUrl: './audio/voice-08.wav', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'purple', route: 'CLICK', fileName: 'voice-08.wav' },
      // BANK F: 8 Band Voice Cues — locked to metronome / click channel only
      { id: 40, code: 'F01', name: 'เต้น',         synth: null, bundledUrl: './audio/voice-09.wav', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'purple', route: 'CLICK', fileName: 'voice-09.wav' },
      { id: 41, code: 'F02', name: 'ทางของพี่',    synth: null, bundledUrl: './audio/voice-10.wav', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'purple', route: 'CLICK', fileName: 'voice-10.wav' },
      { id: 42, code: 'F03', name: 'กินเบียร์',     synth: null, bundledUrl: './audio/voice-11.wav', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'purple', route: 'CLICK', fileName: 'voice-11.wav' },
      { id: 43, code: 'F04', name: 'สาวเบียร์',     synth: null, bundledUrl: './audio/voice-12.wav', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'purple', route: 'CLICK', fileName: 'voice-12.wav' },
      { id: 44, code: 'F05', name: 'PG แจ่ม',       synth: null, bundledUrl: './audio/voice-13.wav', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'purple', route: 'CLICK', fileName: 'voice-13.wav' },
      { id: 45, code: 'F06', name: 'พูดเพราะ',      synth: null, bundledUrl: './audio/voice-14.wav', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'purple', route: 'CLICK', fileName: 'voice-14.wav' },
      { id: 46, code: 'F07', name: 'กะต๊าก',        synth: null, bundledUrl: './audio/voice-15.wav', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'purple', route: 'CLICK', fileName: 'voice-15.wav' },
      { id: 47, code: 'F08', name: 'ไอ้สอง',        synth: null, bundledUrl: './audio/voice-16.wav', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'purple', route: 'CLICK', fileName: 'voice-16.wav' },
      // BANK G: 1 Band Voice Cue + 7 empty user pads (still metronome side)
      { id: 48, code: 'G01', name: 'เงี่ยนโว้ย',    synth: null, bundledUrl: './audio/voice-17.wav', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'purple', route: 'CLICK', fileName: 'voice-17.wav' },
      { id: 49, code: 'G02', name: 'USER PAD G2',   synth: null, bundledUrl: '', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'steel', route: 'CLICK', fileName: '' },
      { id: 50, code: 'G03', name: 'USER PAD G3',   synth: null, bundledUrl: '', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'steel', route: 'CLICK', fileName: '' },
      { id: 51, code: 'G04', name: 'USER PAD G4',   synth: null, bundledUrl: '', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'steel', route: 'CLICK', fileName: '' },
      { id: 52, code: 'G05', name: 'USER PAD G5',   synth: null, bundledUrl: '', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'steel', route: 'CLICK', fileName: '' },
      { id: 53, code: 'G06', name: 'USER PAD G6',   synth: null, bundledUrl: '', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'steel', route: 'CLICK', fileName: '' },
      { id: 54, code: 'G07', name: 'USER PAD G7',   synth: null, bundledUrl: '', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'steel', route: 'CLICK', fileName: '' },
      { id: 55, code: 'G08', name: 'USER PAD G8',   synth: null, bundledUrl: '', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'steel', route: 'CLICK', fileName: '' },
      // BANK H: 8 empty user pads (metronome side)
      { id: 56, code: 'H01', name: 'USER PAD H1',   synth: null, bundledUrl: '', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'steel', route: 'CLICK', fileName: '' },
      { id: 57, code: 'H02', name: 'USER PAD H2',   synth: null, bundledUrl: '', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'steel', route: 'CLICK', fileName: '' },
      { id: 58, code: 'H03', name: 'USER PAD H3',   synth: null, bundledUrl: '', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'steel', route: 'CLICK', fileName: '' },
      { id: 59, code: 'H04', name: 'USER PAD H4',   synth: null, bundledUrl: '', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'steel', route: 'CLICK', fileName: '' },
      { id: 60, code: 'H05', name: 'USER PAD H5',   synth: null, bundledUrl: '', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'steel', route: 'CLICK', fileName: '' },
      { id: 61, code: 'H06', name: 'USER PAD H6',   synth: null, bundledUrl: '', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'steel', route: 'CLICK', fileName: '' },
      { id: 62, code: 'H07', name: 'USER PAD H7',   synth: null, bundledUrl: '', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'steel', route: 'CLICK', fileName: '' },
      { id: 63, code: 'H08', name: 'USER PAD H8',   synth: null, bundledUrl: '', mode: 'oneshot', poly: 'mono', muteGrp: 0, level: 1.0, tune: 0, color: 'steel', route: 'CLICK', fileName: '' }
    ];
    const sfxPads = SFX_DEFAULT_PADS.map((p) => ({ ...p, buffer: null, bundledBuffer: null }));
    let pendingSfxPadIdx = null;
    let sfxSwapMode = false;
    let sfxSwapSourceIdx = null;
    let percSwapMode = false;
    let percSwapSourceIdx = null;
    const sfxHeld = new Map(); // pointerId -> padIdx for true multi-touch HOLD support
    const sfxRepeatTimers = new Map(); // pointerId -> Note Repeat interval
    const sfxLastTap = {}; // padIdx -> last-trigger wall-clock time, for double-tap-stop
    const activeSfxVoices = new Set();
    let sfxProgressRafId = null;

    const bundledMetroKits = {
      1: { accent: null, beat: null, sub: null, urls: { accent: './audio/metronome-1-hi.wav', beat: './audio/metronome-1-mid.wav', sub: './audio/metronome-1-low.wav' } },
      2: { accent: null, beat: null, sub: null, urls: { accent: './audio/metronome-2-hi.wav', beat: './audio/metronome-2-mid.wav', sub: './audio/metronome-2-low.wav' } },
      3: { accent: null, beat: null, sub: null, urls: { accent: './audio/metronome-3-hi.wav', beat: './audio/metronome-3-mid.wav', sub: './audio/metronome-3-low.wav' } },
      4: { accent: null, beat: null, sub: null, urls: { accent: './audio/metronome-4-hi.wav', beat: './audio/metronome-4-mid.wav', sub: './audio/metronome-4-low.wav' } },
      5: { accent: null, beat: null, sub: null, urls: { accent: './audio/metronome-5-hi.wav', beat: './audio/metronome-5-mid.wav', sub: './audio/metronome-5-low.wav' } },
      6: { accent: null, beat: null, sub: null, urls: { accent: './audio/metronome-6-hi.wav', beat: './audio/metronome-6-mid.wav', sub: './audio/metronome-6-low.wav' } },
      7: { accent: null, beat: null, sub: null, urls: { accent: './audio/metronome-7-hi.wav', beat: './audio/metronome-7-mid.wav', sub: './audio/metronome-7-low.wav' } },
      8: { accent: null, beat: null, sub: null, urls: { accent: './audio/metronome-8-hi.wav', beat: './audio/metronome-8-mid.wav', sub: './audio/metronome-8-low.wav' } },
      9: { accent: null, beat: null, sub: null, urls: { accent: './audio/metronome-9-hi.wav', beat: './audio/metronome-9-mid.wav', sub: './audio/metronome-9-low.wav' } },
      10: { accent: null, beat: null, sub: null, urls: { accent: './audio/metronome-10-hi.wav', beat: './audio/metronome-10-mid.wav', sub: './audio/metronome-10-low.wav' } },
      11: { accent: null, beat: null, sub: null, urls: { accent: './audio/metronome-11-hi.wav', beat: './audio/metronome-11-mid.wav', sub: './audio/metronome-11-low.wav' } },
      12: { accent: null, beat: null, sub: null, urls: { accent: './audio/metronome-12-hi.wav', beat: './audio/metronome-12-mid.wav', sub: './audio/metronome-12-low.wav' } }
    };
    const metroSampleSlots = {
      accent: { buffer: null, name: 'Bundled Kit Hi' },
      beat:   { buffer: null, name: 'Bundled Kit Mid' },
      sub:    { buffer: null, name: 'Bundled Kit Low' }
    };
    const voiceCountSlots = [
      { buffer: null, name: 'Count 1.wav', bundledUrl: './audio/count-1.wav' },
      { buffer: null, name: 'Count 2.wav', bundledUrl: './audio/count-2.wav' },
      { buffer: null, name: 'Count 3.wav', bundledUrl: './audio/count-3.wav' },
      { buffer: null, name: 'Count 4.wav', bundledUrl: './audio/count-4.wav' }
    ];
    let bundledSamplesPromise = null;
    const activeChingVoices = new Set();
    let pendingMetroSlotKey = null;
    let pendingVoiceCountIdx = null;
    let pendingSampleTarget = null;

    function buildConsolePrefsSnapshot() {
      return {
        savedAt: Date.now(),
        bpm: state.bpm,
        beatsPerBar: state.beatsPerBar,
        beatUnit: state.beatUnit,
        subdivision: state.subdivision,
        subdivisionPattern: state.subdivisionPattern,
        accentBeat1: state.accentBeat1,
        metroSoundKit: state.metroSoundKit,
        metroAccentVol: state.metroAccentVol,
        metroBeatVol: state.metroBeatVol,
        metroSubVol: state.metroSubVol,
        voiceCountVol: state.voiceCountVol,
        percVelS: state.percVelS,
        percVelM: state.percVelM,
        percVelH: state.percVelH,
        percHumanMs: state.percHumanMs,
        sfxNoteRepeat: state.sfxNoteRepeat,
        sfxRepeatDiv: state.sfxRepeatDiv,
        percEnabled: state.percEnabled,
        route: state.route,
        clickChannel: state.clickChannel,
        gainL: state.gainL,
        gainR: state.gainR,
        dataGainL: state.dataGainL,
        dataGainR: state.dataGainR,
        percRoute: state.percRoute,
        percGainL: state.percGainL,
        percGainR: state.percGainR,
        autoMuteClickOnData: state.autoMuteClickOnData,
        autoMutePercOnData: state.autoMutePercOnData,
        activeStepLength: state.activeStepLength,
        percGridMode: state.percGridMode,
        percTimeSig: state.percTimeSig,
        percQuantize: state.percQuantize,
        percRate: state.percRate,
        percSwing: state.percSwing,
        percSwingBase: state.percSwingBase,
        percBars: state.percBars,
        tempoMapEnabled: state.tempoMapEnabled,
        tempoMapCues: state.tempoMapCues,
        autoHandoff: state.autoHandoff,
        autoChainSongs: state.autoChainSongs,
        nextCueBpm: state.nextCueBpm,
        nextCueTs: state.nextCueTs,
        sfxGain: state.sfxGain,
        sfxIemGain: state.sfxIemGain,
        sfxRoute: state.sfxRoute,
        sfxFullLevel: state.sfxFullLevel,
        sfxBank: state.sfxBank,
        masterOutGain: state.masterOutGain,
        limiterOn: state.limiterOn,
        limiterThresh: state.limiterThresh,
        limiterCeiling: state.limiterCeiling,
        // Never persist the blank runtime EQ before the saved one has been loaded — that used
        // to overwrite a real EQ curve with "Flat" as soon as any setting changed at boot.
        scMixerEq: scEqHydrated ? serializeScBusEq() : (state.scMixerEq || null),
        scLevels: (() => { try { return (typeof window.__scGetLevels === 'function') ? window.__scGetLevels() : null; } catch (_) { return null; } })(),
        scMixerRev: { on: state.revOn, muted: !!state.revMuted, amount: state.revAmount, decay: state.revDecay, sends: { ...(state.busRev || {}) } },
        percBank: state.percBank,
        keepScreenAwake: state.keepScreenAwake,
        ritardBars: state.ritardBars,
        ritardEndPct: state.ritardEndPct,
        ritardCurveExp: state.ritardCurveExp,
        ritardAutoSubEnabled: state.ritardAutoSubEnabled,
        ritardAutoSubBpm: state.ritardAutoSubBpm,
        accelBars: state.accelBars,
        accelEndPct: state.accelEndPct,
        accelCurveExp: state.accelCurveExp,
        activePresetKey: state.activePresetKey,
        driveAutoSync: typeof driveState !== 'undefined' ? driveState.autoCacheEnabled : true,
        driveFolderUrl: typeof driveState !== 'undefined' ? (driveState.folderUrl || '') : '',
        driveFolderId: typeof driveState !== 'undefined' ? (driveState.folderId || '') : ''
      };
    }

    async function persistConsolePreferencesNow() {
      if (window.__importedSettings) return; // imported backup pending reload: never overwrite it
      const snap = buildConsolePrefsSnapshot();
      try { localStorage.setItem('soulciety_prefs_v1', JSON.stringify(snap)); } catch (_) {}
      await saveSettingToDB('console_prefs_v1', snap);
    }

    // Debounced dual-layer persistence: avoids synchronous localStorage.setItem on every touchmove
    // frame (60-120fps) during fader drags on iPadOS; pagehide/beforeunload still flushes synchronously.
    let persistTimer = null;
    let persistWaiters = [];
    function persistConsolePreferences() {
      return new Promise((res) => {
        persistWaiters.push(res);
        clearTimeout(persistTimer);
        persistTimer = setTimeout(async () => {
          const waiters = persistWaiters;
          persistWaiters = [];
          persistTimer = null;
          try { await persistConsolePreferencesNow(); } catch (_) {}
          waiters.forEach((r) => r());
        }, 250);
      });
    }

    const flushPrefsOnExit = () => {
      if (!window.__importedSettings) {
        try { localStorage.setItem('soulciety_prefs_v1', JSON.stringify(buildConsolePrefsSnapshot())); } catch (_) {}
        persistConsolePreferencesNow().catch(() => {});
      }
    };
    window.addEventListener('pagehide', flushPrefsOnExit);
    window.addEventListener('beforeunload', flushPrefsOnExit);

    const LOOKAHEAD_MS = 20.0;
    const SCHEDULE_AHEAD_SEC = 0.18;
    let schedulerTimer = null;
    let schedulerWorker = null;
    let schedulerWorkerUrl = null;
    function stopSchedulerTimer() {
      if (schedulerTimer) { clearInterval(schedulerTimer); schedulerTimer = null; }
      if (schedulerWorker) {
        try { schedulerWorker.postMessage('stop'); schedulerWorker.terminate(); } catch (_) {}
        schedulerWorker = null;
      }
    }
    function startSchedulerTimer() {
      stopSchedulerTimer();
      try {
        if (!schedulerWorkerUrl) {
          const code = `let t=null;self.onmessage=(e)=>{if(e.data==='start'){clearInterval(t);t=setInterval(()=>self.postMessage('tick'),${LOOKAHEAD_MS});}else if(e.data==='stop'){clearInterval(t);t=null;}};`;
          schedulerWorkerUrl = URL.createObjectURL(new Blob([code], { type: 'application/javascript' }));
        }
        schedulerWorker = new Worker(schedulerWorkerUrl);
        schedulerWorker.onmessage = () => scheduler();
        schedulerWorker.onerror = () => {
          stopSchedulerTimer();
          if (state.isRunning && !schedulerTimer) {
            schedulerTimer = setInterval(scheduler, LOOKAHEAD_MS);
          }
        };
        schedulerWorker.postMessage('start');
      } catch (_) {
        schedulerTimer = setInterval(scheduler, LOOKAHEAD_MS);
      }
    }

    let audioCtx = null;
    let pitchWorkletReady = false;
    let pitchWorkletPromise = null;
    let masterSafetyGain = null;
    let masterOutGainL = null;
    let masterOutGainR = null;
    let masterPostEqL = null;
    let masterPostEqR = null;
    let masterLimiterWired = null;
    let limiterCompL = null;
    let limiterCompR = null;
    let limiterCeilingGainL = null;
    let limiterCeilingGainR = null;
    let masterAnalyser = null;
    let masterAnalyserL = null;
    let masterAnalyserR = null;
    let rtaAnalyserNode = null;
    let limiterL = null;
    let limiterR = null;
    let meterAnalysers = null;
    let clickGainL = null;
    let clickGainR = null;
    let percGainNodeL = null;
    let percGainNodeR = null;
    // Dedicated always-on preview bus for auditions (tapping a name/pad when the sequencer
    // is NOT playing). The main perc bus is gated to 0 unless percPlaying, so previews must
    // use their own path or they would be silent.
    let percPreviewGainL = null;
    let percPreviewGainR = null;
    let dataGainNodeL = null;
    let dataGainNodeR = null;
    let sfxGainNodeL = null;
    let sfxGainNodeR = null;
    let mergerNode = null;
    let noiseBuffer = null;

    const uiQueue = [];
    const seqUiQueue = [];

    const pitchWorkletCode = `
      class DualGrainPitchShifter extends AudioWorkletProcessor {
        static get parameterDescriptors() {
          return [{ name: 'pitchRatio', defaultValue: 1.0, minValue: 0.25, maxValue: 4.0, automationRate: 'k-rate' }];
        }
        constructor() {
          super();
          this.ringSize = 32768;
          this.ring = new Float32Array(this.ringSize);
          this.writePos = 0;
          this.grainSize = 2048;
          this.phaseA = 0.0;
          this.phaseB = 0.5;
        }
        readInterpolated(delaySamples) {
          let readIdx = this.writePos - delaySamples;
          while (readIdx < 0) readIdx += this.ringSize;
          readIdx %= this.ringSize;
          const i0 = Math.floor(readIdx);
          const i1 = (i0 + 1) % this.ringSize;
          const frac = readIdx - i0;
          return this.ring[i0] * (1.0 - frac) + this.ring[i1] * frac;
        }
        process(inputs, outputs, parameters) {
          const input = inputs[0];
          const output = outputs[0];
          if (!input || !input.length || !output || !output.length) return true;
          const inCh = input[0];
          const outCh = output[0];
          const ratio = parameters.pitchRatio.length ? parameters.pitchRatio[0] : 1.0;
          const isBypass = Math.abs(ratio - 1.0) < 0.0005;
          // Correct sign: d(readPos)/dt = 1 - d(delay)/dt = 1 + grainSize * dp/dt = ratio
          // => dp/dt = (ratio - 1.0) / grainSize
          const rateChange = (ratio - 1.0) / this.grainSize;
          for (let i = 0; i < outCh.length; i++) {
            const sample = inCh[i] || 0.0;
            this.ring[this.writePos] = sample;
            if (isBypass) {
              outCh[i] = sample;
              this.phaseA = 0.0;
              this.phaseB = 0.5;
            } else {
              let pA = this.phaseA + rateChange;
              if (pA >= 1.0) pA -= 1.0;
              if (pA < 0.0) pA += 1.0;
              this.phaseA = pA;
              let pB = this.phaseB + rateChange;
              if (pB >= 1.0) pB -= 1.0;
              if (pB < 0.0) pB += 1.0;
              this.phaseB = pB;
              const winA = 0.5 * (1.0 - Math.cos(2.0 * Math.PI * pA));
              const winB = 0.5 * (1.0 - Math.cos(2.0 * Math.PI * pB));
              const delayA = (1.0 - pA) * this.grainSize + 64;
              const delayB = (1.0 - pB) * this.grainSize + 64;
              outCh[i] = this.readInterpolated(delayA) * winA + this.readInterpolated(delayB) * winB;
            }
            this.writePos = (this.writePos + 1) % this.ringSize;
          }
          return true;
        }
      }
      try { registerProcessor('dual-grain-pitch-shifter', DualGrainPitchShifter); } catch (_) {}
    `;

    function formatClockTime(sec) {
      const clamped = Math.max(0, Number.isFinite(sec) ? sec : 0);
      const mins = Math.floor(clamped / 60);
      const rem = clamped - mins * 60;
      const wholeSec = Math.floor(rem);
      const tenths = Math.floor((rem - wholeSec) * 10);
      return `${String(mins).padStart(2, '0')}:${String(wholeSec).padStart(2, '0')}.${tenths}`;
    }

    function getBarDurationSec() {
      return getQuarterNoteDurationSec() * state.beatsPerBar;
    }

    function getEffectiveTrimBounds() {
      if (!state.dataBuffer) return { startSec: 0, endSec: 0, spanSec: 0 };
      const dur = state.dataBuffer.duration;
      const rawStart = state.trimStartSec > 0 ? state.trimStartSec : (state.downbeatOffsetSec || 0);
      const startSec = Math.max(0, Math.min(rawStart, dur - 0.1));
      const rawEnd = state.trimEndSec > 0 ? state.trimEndSec : dur;
      const endSec = Math.max(startSec + 0.1, Math.min(rawEnd, dur));
      return { startSec, endSec, spanSec: endSec - startSec };
    }

    function detectTightWaveformTrim(audioBuffer) {
      if (!audioBuffer) return { startSec: 0, endSec: 0, autoApplied: false };
      const sr = audioBuffer.sampleRate || 44100;
      const dur = audioBuffer.duration || 0;
      const len = audioBuffer.length || 0;
      if (len < 16 || dur <= 0.1) return { startSec: 0, endSec: Number(dur.toFixed(3)), autoApplied: false };

      const chL = audioBuffer.getChannelData(0);
      const chR = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : null;

      // 1. Fast peak scan across both L & R channels
      let globalPeak = 0;
      const scanStride = Math.max(1, Math.floor(sr / 4000));
      for (let i = 0; i < len; i += scanStride) {
        const aL = Math.abs(chL[i]);
        const a = chR ? Math.max(aL, Math.abs(chR[i])) : aL;
        if (a > globalPeak) globalPeak = a;
      }
      if (globalPeak < 0.0005) {
        return { startSec: 0, endSec: Number(dur.toFixed(3)), autoApplied: false };
      }

      // 2. Head (IN) detection: razor-tight to earliest audible transient on L or R
      const headThresh = Math.max(0.006, globalPeak * 0.012);
      const instantThresh = headThresh * 3.0;
      const confirmLen = Math.max(4, Math.round(sr * 0.0005)); // 0.5ms sustained guard against 1-sample glitches
      let onsetIdx = 0;
      let runCount = 0;
      let foundHead = false;
      for (let i = 0; i < len; i++) {
        const aL = Math.abs(chL[i]);
        const a = chR ? Math.max(aL, Math.abs(chR[i])) : aL;
        if (a >= instantThresh) {
          onsetIdx = i;
          foundHead = true;
          break;
        }
        if (a >= headThresh) {
          if (runCount === 0) onsetIdx = i;
          runCount++;
          if (runCount >= confirmLen) {
            foundHead = true;
            break;
          }
        } else {
          runCount = 0;
        }
      }
      // Walk back slightly to exact foot of the waveform (up to 4ms) so attack is never clipped
      let headIdx = foundHead ? onsetIdx : 0;
      if (foundHead && headIdx > 0) {
        const footThresh = headThresh * 0.12;
        const minFootIdx = Math.max(0, headIdx - Math.round(sr * 0.004));
        while (headIdx > minFootIdx) {
          const prev = headIdx - 1;
          const aL = Math.abs(chL[prev]);
          const a = chR ? Math.max(aL, Math.abs(chR[prev])) : aL;
          if (a <= footThresh) break;
          headIdx = prev;
        }
      }

      // 3. Tail (OUT) detection: tight to last audible signal on L or R (+25ms clean release pad)
      const tailThresh = Math.max(0.004, globalPeak * 0.007);
      let tailIdx = len - 1;
      for (let i = len - 1; i > headIdx; i--) {
        const aL = Math.abs(chL[i]);
        const a = chR ? Math.max(aL, Math.abs(chR[i])) : aL;
        if (a >= tailThresh) {
          tailIdx = i;
          break;
        }
      }

      const startSec = Math.max(0, headIdx / sr);
      const endSec = Math.min(dur, (tailIdx / sr) + 0.025);
      if (endSec <= startSec + 0.1) {
        return { startSec: 0, endSec: Number(dur.toFixed(3)), autoApplied: false };
      }
      return {
        startSec: Number(startSec.toFixed(3)),
        endSec: Number(endSec.toFixed(3)),
        autoApplied: true
      };
    }

    function computeChannelPeaks(channelData, bucketCount) {
      const len = channelData.length;
      const step = Math.max(1, Math.floor(len / bucketCount));
      const peaks = new Float32Array(bucketCount);
      let globalMax = 0.001;
      for (let b = 0; b < bucketCount; b++) {
        const start = b * step;
        const end = Math.min(len, start + step);
        let maxV = 0;
        const sampleStride = Math.max(1, Math.floor((end - start) / 64));
        for (let i = start; i < end; i += sampleStride) {
          const v = Math.abs(channelData[i]);
          if (v > maxV) maxV = v;
        }
        peaks[b] = maxV;
        if (maxV > globalMax) globalMax = maxV;
      }
      for (let b = 0; b < bucketCount; b++) peaks[b] /= globalMax;
      return peaks;
    }

    function computeWaveformPeaks(buffer, bucketCount = 600) {
      if (!buffer) return null;
      const left = computeChannelPeaks(buffer.getChannelData(0), bucketCount);
      const right = buffer.numberOfChannels > 1
        ? computeChannelPeaks(buffer.getChannelData(1), bucketCount)
        : left;
      return { left, right };
    }

    // ===== ANALYSIS CACHE =====
    // Click detection + waveform peaks are expensive and deterministic. Compute once at import /
    // first load, then reuse from IndexedDB so later loads are instant (no main-thread analysis).
    const ANALYSIS_VERSION = 1;

    function buildSongAnalysis(clickSync, peaks) {
      if (!clickSync || !peaks) return null;
      const cs = clickSync || {};
      return {
        v: ANALYSIS_VERSION,
        clickChannel: state.clickChannel,
        clickSync: {
          found: !!cs.found,
          clicks: Array.isArray(cs.clicks) ? cs.clicks.slice(0, 4000) : [],
          intervalSec: Number(cs.intervalSec) || 0,
          bpm: Number(cs.bpm) || 0
        },
        waveformPeaks: {
          left: Array.from(peaks.left || []),
          right: Array.from(peaks.right || [])
        }
      };
    }

    function readSongAnalysis(song) {
      const a = song && song.analysis;
      if (!a || a.v !== ANALYSIS_VERSION) return null;
      if (a.clickChannel !== state.clickChannel) return null;
      if (!a.waveformPeaks || !Array.isArray(a.waveformPeaks.left)) return null;
      return {
        clickSync: a.clickSync || { found: false, clicks: [], intervalSec: 0, bpm: 0 },
        peaks: {
          left: Float32Array.from(a.waveformPeaks.left),
          right: Float32Array.from(a.waveformPeaks.right || a.waveformPeaks.left)
        }
      };
    }

    // Bar grid shared by the waveform ruler and the "bars left" readout.
    function getWaveformBarGrid() {
      const { startSec, endSec } = getEffectiveTrimBounds();
      const sync = state.detectedClickSync;
      const unitScale = state.beatUnit === 8 ? 0.5 : (state.beatUnit === 2 ? 2 : (state.beatUnit === 16 ? 0.25 : 1));
      let barStart = startSec;
      let barDur = (60 / Math.max(30, state.songBpm || 120)) * unitScale * state.beatsPerBar;
      if (sync && sync.found && sync.intervalSec > 0.05 && Array.isArray(sync.clicks) && sync.clicks.length) {
        const first = sync.clicks.find((c) => c >= startSec - 0.03);
        if (first != null) barStart = first;
        barDur = sync.intervalSec * unitScale * state.beatsPerBar;
      }
      return { startSec, endSec, barStart, barDur: Math.max(0.1, barDur) };
    }

    function drawWaveformCanvas() {
      const canvas = document.getElementById('waveformCanvas');
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.floor(rect.width * dpr);
      const h = Math.floor(rect.height * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, w, h);

      const midY = h / 2;
      const leftCenterY = h * 0.25;
      const rightCenterY = h * 0.75;

      // Lane divider & center hairlines
      ctx.strokeStyle = 'rgba(152, 164, 183, 0.25)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, midY);
      ctx.lineTo(w, midY);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(152, 164, 183, 0.1)';
      ctx.beginPath();
      ctx.moveTo(0, leftCenterY); ctx.lineTo(w, leftCenterY);
      ctx.moveTo(0, rightCenterY); ctx.lineTo(w, rightCenterY);
      ctx.stroke();

      if (!state.dataBuffer || !state.waveformPeaks) {
        ctx.fillStyle = 'rgba(152, 164, 183, 0.45)';
        ctx.font = `${12 * dpr}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('Load an audio track to view L/R stereo waveform & trim head/tail', w / 2, midY);
        return;
      }

      const dur = state.dataBuffer.duration;
      const { startSec, endSec } = getEffectiveTrimBounds();
      const inX = (startSec / dur) * w;
      const outX = (endSec / dur) * w;
      const curFileSec = getCurrentDataFileSec();
      const playX = Math.max(0, Math.min(w, (curFileSec / dur) * w));

      const leftPeaks = state.waveformPeaks.left;
      const rightPeaks = state.waveformPeaks.right;
      const barW = w / leftPeaks.length;
      const laneAmpMax = h * 0.21;

      for (let i = 0; i < leftPeaks.length; i++) {
        const x = i * barW;
        const bw = Math.max(1, barW - 0.5);
        const isTrimmed = x < inX || x > outX;
        const isPlayed = !isTrimmed && x <= playX;

        // Top Lane: Left Channel (L)
        const ampL = Math.max(0.03, leftPeaks[i]) * laneAmpMax;
        if (isTrimmed) ctx.fillStyle = 'rgba(100, 116, 139, 0.24)';
        else if (isPlayed) ctx.fillStyle = '#fbbf24';
        else ctx.fillStyle = 'rgba(96, 165, 250, 0.72)';
        ctx.fillRect(x, leftCenterY - ampL, bw, ampL * 2);

        // Bottom Lane: Right Channel (R)
        const ampR = Math.max(0.03, rightPeaks[i]) * laneAmpMax;
        if (isTrimmed) ctx.fillStyle = 'rgba(100, 116, 139, 0.24)';
        else if (isPlayed) ctx.fillStyle = '#fbbf24';
        else ctx.fillStyle = 'rgba(251, 146, 60, 0.78)';
        ctx.fillRect(x, rightCenterY - ampR, bw, ampR * 2);
      }

      // Shaded cut regions across both L and R
      ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
      if (inX > 0) ctx.fillRect(0, 0, inX, h);
      if (outX < w) ctx.fillRect(outX, 0, w - outX, h);

      // Bar ruler (djay-style grid): thin line per bar, brighter every 4 bars, number every 4.
      const barGrid = getWaveformBarGrid();
      if (barGrid.barDur > 0.15) {
        ctx.save();
        let barNo = 1;
        for (let t = barGrid.barStart; t <= barGrid.endSec + 0.001; t += barGrid.barDur, barNo++) {
          if (t < barGrid.startSec - 0.02) continue;
          const x = (t / dur) * w;
          if (x < 0 || x > w) continue;
          const major = ((barNo - 1) % 4 === 0);
          ctx.strokeStyle = major ? 'rgba(255,255,255,0.30)' : 'rgba(255,255,255,0.12)';
          ctx.lineWidth = (major ? 1.2 : 0.8) * dpr;
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, h);
          ctx.stroke();
          if (major && x > 16 * dpr && x < w - 24 * dpr) {
            ctx.fillStyle = 'rgba(255,255,255,0.55)';
            ctx.font = `bold ${7.5 * dpr}px system-ui, sans-serif`;
            ctx.textAlign = 'left';
            ctx.textBaseline = 'top';
            ctx.fillText(String(barNo), x + 2 * dpr, 2 * dpr);
          }
        }
        ctx.restore();
      }

      // L / R lane labels
      ctx.font = `bold ${9 * dpr}px system-ui, sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = 'rgba(96, 165, 250, 0.85)';
      ctx.fillText('L', 4 * dpr, 3 * dpr);
      ctx.fillStyle = 'rgba(251, 146, 60, 0.85)';
      ctx.fillText('R', 4 * dpr, midY + 3 * dpr);

      // Trim IN handle (green)
      ctx.fillStyle = '#22c55e';
      ctx.fillRect(Math.max(0, inX - dpr), 0, 2.5 * dpr, h);
      ctx.fillRect(Math.max(0, inX), 0, 14 * dpr, 13 * dpr);
      ctx.fillStyle = '#052e16';
      ctx.font = `bold ${8.5 * dpr}px system-ui, sans-serif`;
      ctx.fillText('IN', Math.max(0, inX) + 2 * dpr, 2 * dpr);

      // Trim OUT handle (red)
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(Math.min(w - 2.5 * dpr, outX - dpr), 0, 2.5 * dpr, h);
      const outTagX = Math.max(0, outX - 20 * dpr);
      ctx.fillRect(outTagX, 0, 20 * dpr, 13 * dpr);
      ctx.fillStyle = '#fff';
      ctx.fillText('OUT', outTagX + 1.5 * dpr, 2 * dpr);

      // Playhead
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(playX - dpr, 0, 2 * dpr, h);
    }

    function getCurrentElapsedSec() {
      if (!state.dataBuffer) return 0;
      const speedRate = getEffectiveDataSpeedRate();
      const { spanSec } = getEffectiveTrimBounds();
      const totalPlayableSec = Math.max(0.1, spanSec / speedRate);
      let elapsed = state.seekOffsetSec || 0;
      if (state.isDataPlaying && audioCtx) {
        elapsed = (state.seekOffsetSec || 0) + (audioCtx.currentTime - state.dataSourceStartTime);
      }
      return Math.max(0, Math.min(totalPlayableSec, elapsed));
    }

    const elapsedTimeLabel = document.getElementById('elapsedTimeLabel');
    const remainTimeLabel = document.getElementById('remainTimeLabel');
    const barCounterBadge = document.getElementById('barCounterBadge');

    function applyTempoMapForBar(barNumber, exact = false) {
      if (!state.tempoMapEnabled || !state.tempoMapCues.length) return;
      const sorted = [...state.tempoMapCues].sort((a, b) => a.bar - b.bar);
      let matched = null;
      for (const cue of sorted) {
        if (cue.bar <= barNumber) matched = cue;
        else break;
      }
      if (!matched) return;
      // During normal playback a cue fires only on its own bar (live edits are not overridden every bar)
      if (exact && matched.bar !== barNumber) return;

      const meterChanged = matched.beats !== state.beatsPerBar || matched.unit !== state.beatUnit;
      if (meterChanged) {
        state.beatsPerBar = matched.beats;
        state.beatUnit = matched.unit;
        buildBeatLeds();
      }
      if (state.expressionMode === 'none' && Math.round(matched.bpm) !== Math.round(state.bpm)) {
        state.baseAnchorBpm = matched.bpm;
        setBpm(matched.bpm, false, true);
      }
    }

    function updateBarIndicatorUI() {
      const barDur = getBarDurationSec();
      const { spanSec } = getEffectiveTrimBounds();
      const totalBars = state.dataBuffer
        ? Math.max(1, Math.ceil(
            Math.max(0.1, spanSec / getEffectiveDataSpeedRate()) / barDur
          ))
        : null;

      let activeBar = state.currentBarNumber || 1;
      if (state.isDataPlaying && state.dataBuffer) {
        if (state.detectedClickSync?.found && state.detectedClickSync.clicks.length) {
          const { startSec } = getEffectiveTrimBounds();
          const firstInTrim = state.detectedClickSync.clicks.findIndex((c) => c >= startSec - 0.015);
          const baseClickIdx = firstInTrim >= 0 ? firstInTrim : 0;
          const curIdx = findLastClickIndexAtOrBefore(state.detectedClickSync.clicks, getCurrentDataFileSec());
          if (curIdx >= baseClickIdx) {
            activeBar = Math.floor((curIdx - baseClickIdx) / state.beatsPerBar) + 1;
          } else {
            activeBar = 1;
          }
        } else {
          activeBar = Math.max(1, Math.floor(getCurrentElapsedSec() / barDur) + 1);
        }
      }
      state.currentBarNumber = activeBar;
      barCounterBadge.textContent = totalBars ? `BAR ${activeBar} / ${totalBars}` : `BAR ${activeBar}`;

      document.querySelectorAll('.bar-pick-btn').forEach((btn) => {
        const bNum = Number(btn.dataset.targetBar);
        btn.classList.toggle('current-bar', bNum === activeBar);
      });
    }

    function computeElapsedSecForTargetBar(targetBar) {
      if (targetBar <= 1) return 0;
      if (!state.tempoMapEnabled || !state.tempoMapCues.length) {
        return (targetBar - 1) * getBarDurationSec();
      }
      const sorted = [...state.tempoMapCues].sort((a, b) => a.bar - b.bar);
      let curBpm = state.songBpm || state.bpm || 120;
      let curBeats = state.beatsPerBar || 4;
      let curUnit = state.beatUnit || 4;
      let totalSec = 0;
      for (let b = 1; b < targetBar; b++) {
        for (const cue of sorted) {
          if (cue.bar === b) {
            curBpm = cue.bpm;
            curBeats = cue.beats;
            curUnit = cue.unit;
          }
        }
        const unitScale = curUnit === 8 ? 0.5 : (curUnit === 2 ? 2.0 : (curUnit === 16 ? 0.25 : 1.0));
        totalSec += (60.0 / Math.max(30, curBpm)) * unitScale * curBeats;
      }
      return totalSec;
    }

    function updateDataProgressMeter() {
      const trimInEl = document.getElementById('trimInVal');
      const trimOutEl = document.getElementById('trimOutVal');

      const remainBarsEl = document.getElementById('remainBarsLabel');
      if (!state.dataBuffer) {
        elapsedTimeLabel.textContent = 'ELAPSED 00:00.0';
        remainTimeLabel.textContent = '-00:00.0';
        remainTimeLabel.classList.remove('is-warn', 'is-urgent');
        if (remainBarsEl) remainBarsEl.textContent = '—';
        if (trimInEl) trimInEl.textContent = '00:00.0';
        if (trimOutEl) trimOutEl.textContent = '00:00.0';
        drawWaveformCanvas();
        updateBarIndicatorUI();
        return;
      }

      const speedRate = getEffectiveDataSpeedRate();
      const { startSec, endSec, spanSec } = getEffectiveTrimBounds();
      const totalPlayableSec = Math.max(0.1, spanSec / speedRate);

      const elapsed = getCurrentElapsedSec();
      const remaining = Math.max(0, totalPlayableSec - elapsed);

      elapsedTimeLabel.textContent = `ELAPSED ${formatClockTime(elapsed)}`;
      remainTimeLabel.textContent = `-${formatClockTime(remaining)}`;
      remainTimeLabel.classList.toggle('is-urgent', state.isDataPlaying && remaining <= 10);
      remainTimeLabel.classList.toggle('is-warn', state.isDataPlaying && remaining > 10 && remaining <= 30);
      if (remainBarsEl) {
        const bg = getWaveformBarGrid();
        const curFileSec = getCurrentDataFileSec();
        const barsLeft = Math.max(0, Math.ceil((bg.endSec - curFileSec) / bg.barDur));
        remainBarsEl.textContent = `${barsLeft} ห้อง`;
      }
      if (trimInEl) trimInEl.textContent = formatClockTime(startSec);
      if (trimOutEl) trimOutEl.textContent = formatClockTime(endSec);
      drawWaveformCanvas();
      updateBarIndicatorUI();
    }

    async function jumpToTargetBar(targetBar1Based) {
      const targetBar = Math.max(1, Math.round(targetBar1Based));
      const preComputedElapsed = computeElapsedSecForTargetBar(targetBar);
      state.currentBarNumber = targetBar;
      applyTempoMapForBar(targetBar);

      state.currentBeat = 0;
      state.currentSubStep = 0;
      state.seqStepIndex = 0;

      if (state.dataBuffer) {
        const speedRate = getEffectiveDataSpeedRate();
        const { startSec, spanSec } = getEffectiveTrimBounds();
        const totalPlayableSec = Math.max(0.1, spanSec / speedRate);
        const sync = state.detectedClickSync;
        let targetElapsedSec;
        if (sync && sync.found && sync.clicks.length) {
          const firstInTrim = sync.clicks.findIndex((c) => c >= startSec - 0.015);
          const baseClickIdx = firstInTrim >= 0 ? firstInTrim : 0;
          const idx = baseClickIdx + (targetBar - 1) * state.beatsPerBar;
          const last = sync.clicks.length - 1;
          const targetFileSec = idx <= last
            ? sync.clicks[idx]
            : sync.clicks[last] + (idx - last) * sync.intervalSec;
          targetElapsedSec = (targetFileSec - startSec) / speedRate;
        } else {
          targetElapsedSec = preComputedElapsed;
        }
        const clampedSec = Math.max(0, Math.min(targetElapsedSec, totalPlayableSec - 0.05));

        if (state.isDataPlaying && audioCtx) {
          await initAudioGraph();
          await ensureAudioRunning();
          if (state.isDataPlaying && state.dataBuffer) {
            launchDataBufferAt(audioCtx.currentTime, clampedSec);
          }
        } else {
          state.seekOffsetSec = clampedSec;
        }
      }

      if (state.isRunning && !state.isDataPlaying && audioCtx) {
        // Realign the clock; the scheduler places Beat 1 (no manual trigger => no double click)
        const snap = audioCtx.currentTime + 0.01;
        uiQueue.length = 0;
        seqUiQueue.length = 0;
        state.nextNoteTime = snap;
        state.nextSeqStepTime = snap;
      }

      updateDataProgressMeter();
      transitionStatusEl.textContent = `JUMP → BAR ${targetBar}`;
    }

    function refreshMetroSlotUI() {
      ['accent', 'beat', 'sub'].forEach((key) => {
        const cap = key[0].toUpperCase() + key.slice(1);
        const hasCustom = Boolean(metroSampleSlots[key].buffer);
        const hasKit = Boolean(bundledMetroKits[state.metroSoundKit]?.[key]);
        document.getElementById(`slotStatus${cap}`).textContent = hasCustom ? 'CUSTOM' : (hasKit ? `KIT ${state.metroSoundKit}` : 'SYNTH');
        document.getElementById(`slotName${cap}`).textContent = hasCustom ? metroSampleSlots[key].name : `Kit ${state.metroSoundKit} ${cap}`;
      });
    }

    // Keep iOS/iPadOS from suspending audio when screen locks or app is backgrounded
    let bgKeepAliveEl = null;
    function startBackgroundAudioKeepAlive() {
      try {
        if (!bgKeepAliveEl) {
          // 1s silent mono 16-bit PCM WAV at native sample rate (avoids 8kHz->48kHz CoreAudio resampling on iPadOS)
          const sr = (audioCtx && audioCtx.sampleRate) || 48000;
          const n = sr;
          const dataBytes = n * 2;
          const buf = new ArrayBuffer(44 + dataBytes), v = new DataView(buf);
          const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
          w(0, 'RIFF'); v.setUint32(4, 36 + dataBytes, true); w(8, 'WAVE'); w(12, 'fmt ');
          v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
          v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
          w(36, 'data'); v.setUint32(40, dataBytes, true);
          const el = document.createElement('audio');
          el.src = URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
          el.loop = true; el.setAttribute('playsinline', ''); el.volume = 0.01;
          document.body.appendChild(el);
          bgKeepAliveEl = el;
        }
        bgKeepAliveEl.play().catch(() => {});
        if ('mediaSession' in navigator) {
          navigator.mediaSession.metadata = new MediaMetadata({ title: 'STAGE CONSOLE', artist: 'STAGE CONSOLE' });
          navigator.mediaSession.playbackState = 'playing';
          ['play', 'pause', 'stop'].forEach(a => { try { navigator.mediaSession.setActionHandler(a, () => { bgKeepAliveEl.play().catch(() => {}); ensureAudioRunning(); }); } catch (_) {} });
        }
      } catch (_) {}
    }

    async function initAudioGraph() {
      if (!audioCtx) {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (_) {}
        audioCtx = new AudioContextClass({ latencyHint: 'playback' });
        startBackgroundAudioKeepAlive();
        audioCtx.addEventListener('statechange', () => {
          if (audioCtx.state !== 'running' && (state.isRunning || state.isDataPlaying)) {
            audioCtx.resume().catch(() => {});
          }
        });
        masterSafetyGain = audioCtx.createGain();
        masterSafetyGain.gain.setValueAtTime(state.panicMutedAll ? 0 : 1, audioCtx.currentTime);
        masterSafetyGain.connect(audioCtx.destination);
        // Master L / R sum buses. Each channel bus (metronome/percussion/data/sfx) is mono and
        // feeds the matching L or R side here; mergerNode then combines them into stereo.
        // (No limiter/compressor/ceiling: imported WAVs are already level-standardized.)
        const makeMonoBus = () => {
          const g = audioCtx.createGain();
          g.channelCount = 1;
          g.channelCountMode = 'explicit';
          g.channelInterpretation = 'speakers';
          g.gain.value = 1;
          return g;
        };
        const makeMonoGain = () => {
          const g = audioCtx.createGain();
          g.channelCount = 1;
          g.channelCountMode = 'explicit';
          g.channelInterpretation = 'speakers';
          return g;
        };
        limiterL = makeMonoBus();
        limiterR = makeMonoBus();
        const initMasterGain = Number.isFinite(state.masterOutGain) ? Math.max(0, Math.min(2.0, state.masterOutGain)) : 1;
        masterOutGainL = makeMonoGain();
        masterOutGainR = makeMonoGain();
        masterOutGainL.gain.setValueAtTime(initMasterGain, audioCtx.currentTime);
        masterOutGainR.gain.setValueAtTime(initMasterGain, audioCtx.currentTime);
        masterPostEqL = makeMonoBus();
        masterPostEqR = makeMonoBus();
        limiterCompL = null;
        limiterCompR = null;
        limiterCeilingGainL = makeMonoGain();
        limiterCeilingGainR = makeMonoGain();
        limiterCeilingGainL.gain.value = 1;
        limiterCeilingGainR.gain.value = 1;
        // Transparent C1-smooth soft-clipping safety ceiling (-2.50 dBFS) using WaveShaperNode.
        // 100% bit-exact linear (y = x) below -4.5 dBFS; smoothly rounds peaks up to +6 dBFS so
        // iPadOS CoreAudio AND Belkin USB-C 3.5mm headphone amps at 100% iPad volume stay clean.
        const makeSoftCeiling = () => {
          const pre = makeMonoGain();
          pre.gain.value = 0.5; // maps [-2.0..+2.0] (+6 dBFS) into WaveShaper's [-1..+1] domain
          const ws = audioCtx.createWaveShaper();
          ws.channelCount = 1;
          ws.channelCountMode = 'explicit';
          ws.channelInterpretation = 'speakers';
          ws.oversample = '2x';
          const N = 4096;
          const curve = new Float32Array(N);
          const knee = 0.596;   // linear up to -4.5 dBFS
          const head = 0.154;   // asymptote at 0.750 (-2.50 dBFS)
          for (let i = 0; i < N; i++) {
            const v = ((i / (N - 1)) * 2 - 1) * 2.0; // real signal [-2.0..+2.0]
            const av = Math.abs(v);
            curve[i] = av <= knee ? v : Math.sign(v) * (knee + head * Math.tanh((av - knee) / head));
          }
          ws.curve = curve;
          pre.connect(ws);
          return { in: pre, out: ws };
        };
        const softCeilL = makeSoftCeiling();
        const softCeilR = makeSoftCeiling();
        mergerNode = audioCtx.createChannelMerger(2);
        // Pure-Gain Dual-Mono Master Chain + Transparent Soft-Clip Safety Ceiling
        limiterL.connect(masterOutGainL);
        masterOutGainL.connect(masterPostEqL);
        masterPostEqL.connect(limiterCeilingGainL);
        limiterCeilingGainL.connect(softCeilL.in);
        softCeilL.out.connect(mergerNode, 0, 0);
        limiterR.connect(masterOutGainR);
        masterOutGainR.connect(masterPostEqR);
        masterPostEqR.connect(limiterCeilingGainR);
        limiterCeilingGainR.connect(softCeilR.in);
        softCeilR.out.connect(mergerNode, 0, 1);
        mergerNode.connect(masterSafetyGain);
        masterAnalyser = null;
        masterAnalyserL = null;
        masterAnalyserR = null;
        rtaAnalyserNode = null;
        clickGainL = makeMonoGain();
        clickGainR = makeMonoGain();
        clickGainL.connect(limiterL);
        clickGainR.connect(limiterR);
        percGainNodeL = makeMonoGain();
        percGainNodeR = makeMonoGain();
        percGainNodeL.connect(limiterL);
        percGainNodeR.connect(limiterR);
        percPreviewGainL = makeMonoGain();
        percPreviewGainR = makeMonoGain();
        // Same headroom trim as the perc bus (audition must match the groove, not sit 3.5 dB hotter)
        percPreviewGainL.gain.value = PERC_BUS_TRIM;
        percPreviewGainR.gain.value = PERC_BUS_TRIM;
        percPreviewGainL.connect(limiterL);
        percPreviewGainR.connect(limiterR);
        dataGainNodeL = makeMonoGain();
        dataGainNodeR = makeMonoGain();
        sfxGainNodeL = makeMonoGain();
        sfxGainNodeR = makeMonoGain();
        sfxGainNodeL.connect(limiterL);
        sfxGainNodeR.connect(limiterR);
        // Pure-Gain per-bus mute/solo stages (zero BiquadFilter / Convolver / Analyser)
        scCtx = audioCtx;
        scEqCreateBus('metro', clickGainL,    clickGainR,    limiterL, limiterR);
        scEqCreateBus('perc',  percGainNodeL, percGainNodeR, limiterL, limiterR);
        if (isClickOnLeft()) {
          scEqCreateBus('sfx',    null,          sfxGainNodeR, limiterL, limiterR);
          scEqCreateBus('sfxiem', sfxGainNodeL,  null,         limiterL, limiterR);
        } else {
          scEqCreateBus('sfx',    sfxGainNodeL,  null,         limiterL, limiterR);
          scEqCreateBus('sfxiem', null,          sfxGainNodeR, limiterL, limiterR);
        }
        meterAnalysers = null;
        rewireDataBusAudioGraph();
        scHydrateBusEqRuntime();
        scApplyAllBusMuteSolo();
        try { if (typeof window.__scSyncConsole === 'function') window.__scSyncConsole(); } catch (_) {}
        noiseBuffer = audioCtx.createBuffer(1, audioCtx.sampleRate, audioCtx.sampleRate);
        const data = noiseBuffer.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
        applyClickGains();
        applyPercGains();
        applyDataGains();
        applySfxGains();
        ensureBundledSamplesLoaded();
      }
      if (!pitchWorkletReady && audioCtx.audioWorklet) {
        if (!pitchWorkletPromise) {
          pitchWorkletPromise = (async () => {
            let url = null;
            try {
              const blob = new Blob([pitchWorkletCode], { type: 'application/javascript' });
              url = URL.createObjectURL(blob);
              await audioCtx.audioWorklet.addModule(url);
              pitchWorkletReady = true;
            } catch (_) {
              pitchWorkletPromise = null;
            } finally {
              if (url) { try { URL.revokeObjectURL(url); } catch (_) {} }
            }
          })();
        }
        await pitchWorkletPromise;
      }
      if (!pitchWorkletReady && !window.__pitchWarned) {
        window.__pitchWarned = true;
        notify('AudioWorklet ไม่พร้อมใช้งาน: เปลี่ยน KEY ไม่ได้ (ต้องเปิดผ่าน HTTPS / PWA)', 6000);
      }
    }

    async function ensureAudioRunning() {
      if (!audioCtx) return;
      if (audioCtx.state === 'closed') {
        // A closed AudioContext can never be resumed — recreate the whole graph.
        audioCtx = null;
        await initAudioGraph();
      }
      if (audioCtx && audioCtx.state !== 'running') {
        try { await audioCtx.resume(); } catch (_) {}
      }
    }

    // decodeAudioData returns a Promise on modern browsers (Safari >= 14.1); older Safari
    // used the callback form and returned undefined. This shim supports both.
    function decodeAudio(ctx, buffer) {
      return new Promise((resolve, reject) => {
        const p = ctx.decodeAudioData(buffer, resolve, reject);
        if (p && typeof p.then === 'function') p.then(resolve, reject);
      });
    }

    function applyPanicMuteGain() {
      if (audioCtx && masterSafetyGain) {
        masterSafetyGain.gain.setTargetAtTime(state.panicMutedAll ? 0 : 1, audioCtx.currentTime, 0.004);
      }
    }

    // Limiter removed in v1.2.0 (Pure-Gain master chain — zero DynamicsCompressorNode)
    function applyLimiterSettings() {}


    function isClickOnLeft() { return state.clickChannel === 'L'; }
    function getDataMusicNode() { return isClickOnLeft() ? dataGainNodeR : dataGainNodeL; }
    function getDataClickNode() { return isClickOnLeft() ? dataGainNodeL : dataGainNodeR; }
    function getDataMusicStateKey() { return isClickOnLeft() ? 'dataGainR' : 'dataGainL'; }
    function getDataClickStateKey() { return isClickOnLeft() ? 'dataGainL' : 'dataGainR'; }
    function getDataMusicAnalyser() { return meterAnalysers ? (isClickOnLeft() ? meterAnalysers.dataR : meterAnalysers.dataL) : null; }
    function getDataClickAnalyser() { return meterAnalysers ? (isClickOnLeft() ? meterAnalysers.dataL : meterAnalysers.dataR) : null; }

    function rewireDataBusAudioGraph() {
      if (!audioCtx || !dataGainNodeL || !dataGainNodeR || !limiterL || !limiterR) return;
      try { dataGainNodeL.disconnect(); } catch (_) {}
      try { dataGainNodeR.disconnect(); } catch (_) {}
      if (isClickOnLeft()) {
        scEqCreateBus('data',      null,           dataGainNodeR, limiterL, limiterR);
        scEqCreateBus('dataclick', dataGainNodeL,  null,          limiterL, limiterR);
      } else {
        scEqCreateBus('data',      dataGainNodeL,  null,          limiterL, limiterR);
        scEqCreateBus('dataclick', null,           dataGainNodeR, limiterL, limiterR);
      }
      if (sfxGainNodeL && sfxGainNodeR) {
        try { sfxGainNodeL.disconnect(); } catch (_) {}
        try { sfxGainNodeR.disconnect(); } catch (_) {}
        if (isClickOnLeft()) {
          scEqCreateBus('sfx',    null,          sfxGainNodeR, limiterL, limiterR);
          scEqCreateBus('sfxiem', sfxGainNodeL,  null,         limiterL, limiterR);
        } else {
          scEqCreateBus('sfx',    sfxGainNodeL,  null,         limiterL, limiterR);
          scEqCreateBus('sfxiem', null,          sfxGainNodeR, limiterL, limiterR);
        }
        if (meterAnalysers) {
          if (meterAnalysers.sfxL) { try { sfxGainNodeL.connect(meterAnalysers.sfxL); } catch (_) {} }
          if (meterAnalysers.sfxR) { try { sfxGainNodeR.connect(meterAnalysers.sfxR); } catch (_) {} }
        }
      }
      scApplyBusEq('data');
      scApplyBusEq('dataclick');
      if (masterOutGainL && masterOutGainR && masterPostEqL && masterPostEqR) {
        try { masterOutGainL.disconnect(); } catch (_) {}
        try { masterOutGainR.disconnect(); } catch (_) {}
        if (isClickOnLeft()) {
          // Click on L -> PA is R: insert Master PA EQ on R only; keep L (IEM click) clean direct
          masterOutGainL.connect(masterPostEqL);
          scEqCreateBus('master', null, masterOutGainR, masterPostEqL, masterPostEqR);
        } else {
          // Click on R -> PA is L: insert Master PA EQ on L only; keep R (IEM click) clean direct
          scEqCreateBus('master', masterOutGainL, null, masterPostEqL, masterPostEqR);
          masterOutGainR.connect(masterPostEqR);
        }
      }
      scApplyBusEq('sfx');
      scApplyBusEq('sfxiem');
      scApplyBusEq('reverb');
      scApplyBusEq('master');
      try { scApplySfxInternalToneEq(); } catch (_) {}
      // Rebuild the post-EQ reverb taps (DATA is rebuilt on click-channel changes; the send
      // only ever taps this bus' own side, so the embedded CLICK never enters the reverb).
      try { scRewireRevSends(); } catch (_) {}
      if (meterAnalysers) {
        if (meterAnalysers.dataL) { try { dataGainNodeL.connect(meterAnalysers.dataL); } catch (_) {} }
        if (meterAnalysers.dataR) { try { dataGainNodeR.connect(meterAnalysers.dataR); } catch (_) {} }
      }
    }

    function getPitchRatioFromSemitones(st) { return Math.pow(2, st / 12); }

    // Average group delay of the granular shifter (~half grain + safety offset) applied to the L (music) path
    function getWorkletLatencySec(ratio) {
      if (Math.abs(ratio - 1.0) < 0.0005) return 0;
      return 1088 / ((audioCtx && audioCtx.sampleRate) || 44100);
    }

    function getDataSpeedMultiplier() {
      const baseBpm = Math.max(30, state.songBpm || 120);
      const targetBpm = Math.max(30, Math.min(280, baseBpm + (state.dataSpeedBpmDelta || 0)));
      return Math.max(0.5, Math.min(2.0, targetBpm / baseBpm));
    }

    function getEffectiveDataSpeedRate() {
      return getDataSpeedMultiplier();
    }

    function getEffectiveWorkletPitchRatio() {
      // With a time-stretched copy (or 1x) the worklet only has to apply the KEY change
      const keyRatio = getPitchRatioFromSemitones(state.pitchSemitones);
      const raw = state.dataStretchMode ? keyRatio : keyRatio / getEffectiveDataSpeedRate();
      return Math.max(0.25, Math.min(4.0, raw));
    }

    function applyPitchRatioToActiveNodes() {
      if (!audioCtx) return;
      const ratio = getEffectiveWorkletPitchRatio();
      const needsWorklet = pitchWorkletReady && Math.abs(ratio - 1.0) >= 0.0005;
      if (state.isDataPlaying && needsWorklet && !state.dataPitchNodeL) {
        relaunchDataAfterTrimChange();
        return;
      }
      const now = audioCtx.currentTime;
      state.dataPitchNodeL?.parameters?.get('pitchRatio')?.setTargetAtTime(ratio, now, 0.01);
      state.dataPitchNodeR?.parameters?.get('pitchRatio')?.setTargetAtTime(ratio, now, 0.01);
      if (state.dataDelayR) state.dataDelayR.delayTime.setTargetAtTime(getWorkletLatencySec(ratio), now, 0.02);
    }

    // Fixed calibration pads (internal trims; UI faders & pad levels remain at clean 0.0 dB / 100%).
    // Bundled click samples peak near -1.5 to -0.9 dBFS, so -5.0 dB aligns kits at 0.0 dB in
    // METRO_KIT_TRIM_DB to match a -6 dBFS normalized DATA CLICK track.
    const METRO_CLICK_TRIM = Math.pow(10, -5.0 / 20); // ≈ -5.0 dB base trim (per-kit fine-tune in METRO_KIT_TRIM_DB)
    // PA/DATA MPC pads land on a -20 LUFS / -6 dBTP music bed, so a pad at 100% must peak at -6 dBFS:
    // bundled pad samples peak near -2.5 dBFS -> -3.5 dB brings them to -6.0 (same number as the bed).
    const SFX_PA_TRIM_DB = -3.5;
    const SFX_CLICK_TRIM_DB = -4.0; // Internal headroom trim for CLICK/Voice Cue MPC pads (prevents click-bus clipping)

    function applyClickGains(atTime = null) {
      if (!audioCtx || !clickGainL || !clickGainR) return;
      const now = audioCtx.currentTime;
      // Strict click-channel isolation: metronome/voice-count ONLY outputs on the selected click
      // side (R by default, L if clickChannel === 'L') and is hard-zeroed on the PA side.
      const clickOnL = isClickOnLeft();
      const valL = (state.isDataPlaying || !clickOnL) ? 0 : Math.max(0, Number(state.gainL) || 0) * METRO_CLICK_TRIM;
      const valR = (state.isDataPlaying || clickOnL)  ? 0 : Math.max(0, Number(state.gainR) || 0) * METRO_CLICK_TRIM;
      if (atTime !== null && atTime > now) {
        clickGainL.gain.cancelScheduledValues(atTime);
        clickGainR.gain.cancelScheduledValues(atTime);
        clickGainL.gain.setValueAtTime(valL, atTime);
        clickGainR.gain.setValueAtTime(valR, atTime);
      } else {
        clickGainL.gain.cancelScheduledValues(now);
        clickGainR.gain.cancelScheduledValues(now);
        clickGainL.gain.setTargetAtTime(valL, now, 0.004);
        clickGainR.gain.setTargetAtTime(valR, now, 0.004);
      }
    }

    function applyPercGains(atTime = null) {
      if (!audioCtx || !percGainNodeL || !percGainNodeR) return;
      const now = audioCtx.currentTime;
      const active = state.percEnabled && state.percPlaying && !state.isDataPlaying;
      const valL = active ? state.percGainL : 0;
      const valR = active ? state.percGainR : 0;
      if (atTime !== null && atTime > now) {
        try {
          percGainNodeL.gain.cancelScheduledValues(atTime);
          percGainNodeR.gain.cancelScheduledValues(atTime);
        } catch (_) {}
        percGainNodeL.gain.setValueAtTime(valL, atTime);
        percGainNodeR.gain.setValueAtTime(valR, atTime);
      } else {
        try {
          percGainNodeL.gain.cancelScheduledValues(now);
          percGainNodeR.gain.cancelScheduledValues(now);
        } catch (_) {}
        percGainNodeL.gain.setTargetAtTime(valL, now, 0.004);
        percGainNodeR.gain.setTargetAtTime(valR, now, 0.004);
      }
    }

    function applyDataGains() {
      if (!audioCtx || !dataGainNodeL || !dataGainNodeR) return;
      const now = audioCtx.currentTime;
      dataGainNodeL.gain.setTargetAtTime(state.dataGainL, now, 0.006);
      dataGainNodeR.gain.setTargetAtTime(state.dataGainR, now, 0.006);
    }

    /* ---------- In-app loudness auto-normalize (target ≈ -14 LUFS via active RMS proxy) ---------- */
    const SC_AUTO_NORM_TARGET_RMS = 0.20; // ≈ -14 dBFS active RMS so a -14 LUFS track measures around gain 1.00
    // Measures ONE channel on purpose: stereo DATA tracks carry the metronome click on the
    // click side, so summing both channels inflated the level and made AUTO NORM boost the
    // music way too far (and then it overwrote the click channel's gain as well).
    async function measureBufferLoudness(buffer, channelIndex = 0) {
      if (typeof OfflineAudioContext === 'undefined') return { rms: 0, gain: 1 };
      try {
        const ch = Math.max(0, Math.min(Math.max(0, buffer.numberOfChannels - 1), channelIndex | 0));
        const off = new OfflineAudioContext(1, buffer.length, buffer.sampleRate);
        const mono = off.createBuffer(1, buffer.length, buffer.sampleRate);
        try { mono.copyToChannel(buffer.getChannelData(ch), 0); }
        catch (_) { mono.getChannelData(0).set(buffer.getChannelData(ch)); }
        const src = off.createBufferSource();
        src.buffer = mono;
        src.connect(off.destination);
        src.start(0);
        const rendered = await off.startRendering();
        const data = rendered.getChannelData(0);
        let sum = 0;
        let counted = 0;
        for (let i = 0; i < data.length; i++) {
          const sample = data[i];
          if (Math.abs(sample) < 0.003) continue;
          sum += sample * sample;
          counted++;
        }
        const rms = counted > 0 ? Math.sqrt(sum / counted) : 0;
        const gain = rms < 1e-5 ? 1 : Math.max(0.15, Math.min(2.0, SC_AUTO_NORM_TARGET_RMS / rms));
        return { rms, gain };
      } catch (_) { return { rms: 0, gain: 1 }; }
    }
    async function autoNormalizeCurrentSong() {
      if (!state.currentSongId) { notify('ยังไม่มีเพลง Data ที่โหลดอยู่', 4500); return; }
      const song = await getSongByIdFromDB(state.currentSongId);
      if (!song || !song.audioData) { notify('ไม่พบไฟล์เสียงสำหรับเพลงนี้', 4500); return; }
      await initAudioGraph();
      notify('กำลังวัดความดังเพลง...', 2500);
      let decoded;
      try { decoded = await decodeAudio(audioCtx, song.audioData); }
      catch (_) { notify('decode ไฟล์เสียงไม่สำเร็จ ตรวจสอบไฟล์', 4500); return; }
      // Only normalise the MUSIC channel; the embedded CLICK (other channel) keeps its gain.
      const musicCh = (state.clickChannel === 'L') ? 1 : 0;
      const { rms, gain } = await measureBufferLoudness(decoded, musicCh);
      if (!Number.isFinite(gain)) { notify('วัดความดังไม่สำเร็จ', 4500); return; }
      state[getDataMusicStateKey()] = gain;
      try { applyDataGains(); } catch (_) {}
      try { if (typeof syncAllMixerSlidersUI === 'function') syncAllMixerSlidersUI(); } catch (_) {}
      try { if (typeof window.__scSyncLevelsFromState === 'function') window.__scSyncLevelsFromState(null, true); } catch (_) {}
      try { autoSaveLoadedSongMeta(); } catch (_) {}
      const db = 20 * Math.log10(rms);
      notify(`Auto Normalize ✓ RMS ${Number.isFinite(db) ? db.toFixed(1) : '-'}dBFS → Data = ${gain.toFixed(2)} (เป้า -14 LUFS)`, 5000);
    }
    const autoNormBtn = document.getElementById('scAutoNormBtn');
    autoNormBtn?.addEventListener('click', autoNormalizeCurrentSong);

    function applySfxGains() {
      if (!audioCtx || !sfxGainNodeL || !sfxGainNodeR) return;
      const now = audioCtx.currentTime;
      const paLevel = Math.max(0, Number(state.sfxGain) || 0);
      const iemLevel = Math.max(0, Number(state.sfxIemGain ?? state.sfxGain) || 0);
      const leftLevel = isClickOnLeft() ? iemLevel : paLevel;
      const rightLevel = isClickOnLeft() ? paLevel : iemLevel;
      sfxGainNodeL.gain.setTargetAtTime(leftLevel, now, 0.006);
      sfxGainNodeR.gain.setTargetAtTime(rightLevel, now, 0.006);
    }

    // ---- MPC pad bus routing (all pads run through the SFX strip: fader → EQ → mute/solo →
    // ---- meter/reverb send). Only the output *side* depends on the pad's route.
    function scGetClickSide() { return state.clickChannel === 'L' ? 'L' : 'R'; }
    function scGetPadSides(pad) {
      const clickSide = scGetClickSide();
      const musicSide = clickSide === 'L' ? 'R' : 'L';
      if (pad && pad.route === 'CLICK') return [clickSide];
      if (pad && pad.route === 'DATA') return [musicSide];
      const route = (pad && (pad.route === 'L' || pad.route === 'R' || pad.route === 'LR'))
        ? pad.route
        : (state.sfxRoute === 'R' || state.sfxRoute === 'LR' ? state.sfxRoute : 'L');
      return route === 'LR' ? ['L', 'R'] : [route];
    }
    function scConnectPadToSfxBus(node, pad) {
      if (!node) return;
      const sides = scGetPadSides(pad);
      sides.forEach((side) => {
        const bus = side === 'R' ? sfxGainNodeR : sfxGainNodeL;
        if (bus) { try { node.connect(bus); } catch (_) {} }
      });
    }
    // Re-route already-sounding voices (loops / held pads) after OUT: L↔L+R or a click-channel
    // flip, without touching their level.
    function rewireActiveSfxVoices() {
      activeSfxVoices.forEach((v) => {
        if (!v || v.stopped || !v.gainNode) return;
        const pad = sfxPads[v.padIdx];
        if (!pad) return;
        try { v.gainNode.disconnect(); } catch (_) {}
        scConnectPadToSfxBus(v.gainNode, pad);
      });
    }

    function stopVoiceSmooth(voice, fadeSec = 0.018) {
      if (!voice || voice.stopped) return;
      voice.stopped = true;
      activeSfxVoices.delete(voice);
      try {
        if (audioCtx && voice.gainNode) {
          const now = audioCtx.currentTime;
          voice.gainNode.gain.cancelScheduledValues(now);
          voice.gainNode.gain.setValueAtTime(Math.max(0.0001, voice.gainNode.gain.value), now);
          voice.gainNode.gain.exponentialRampToValueAtTime(0.0001, now + fadeSec);
          try { voice.node.stop(now + fadeSec + 0.005); } catch (_) {}
        } else {
          try { voice.node.stop(); } catch (_) {}
        }
      } catch (_) {}
    }

    function stopAllSfx() {
      Array.from(activeSfxVoices).forEach((v) => stopVoiceSmooth(v, 0.015));
      activeSfxVoices.clear();
      document.querySelectorAll('.sfx-pad').forEach((el) => {
        el.classList.remove('playing', 'firing');
        const bar = el.querySelector('.sfx-pad-prog');
        if (bar) bar.style.width = '0%';
      });
    }

    function stopSfxPadVoices(padIdx, fadeSec = 0.015) {
      Array.from(activeSfxVoices).forEach((v) => {
        if (v.padIdx === padIdx) stopVoiceSmooth(v, fadeSec);
      });
    }

    function stopSfxMuteGroup(muteGrp, exceptPadIdx = -1) {
      if (!muteGrp) return;
      Array.from(activeSfxVoices).forEach((v) => {
        if (v.muteGrp === muteGrp && v.padIdx !== exceptPadIdx) {
          stopVoiceSmooth(v, 0.014);
        }
      });
    }

    function startSfxProgressLoop() {
      if (sfxProgressRafId !== null) return;
      const tick = () => {
        if (!activeSfxVoices.size || !audioCtx) {
          sfxProgressRafId = null;
          document.querySelectorAll('.sfx-pad').forEach((el) => {
            el.classList.remove('playing');
            const bar = el.querySelector('.sfx-pad-prog');
            if (bar) bar.style.width = '0%';
          });
          return;
        }
        const now = audioCtx.currentTime;
        const padProgress = new Map();
        activeSfxVoices.forEach((v) => {
          if (v.stopped) return;
          const elapsed = Math.max(0, now - v.startTime);
          const pct = v.loop
            ? ((elapsed % Math.max(0.05, v.duration)) / Math.max(0.05, v.duration)) * 100
            : Math.min(100, (elapsed / Math.max(0.05, v.duration)) * 100);
          const prev = padProgress.get(v.padIdx) || 0;
          if (pct > prev) padProgress.set(v.padIdx, pct);
        });
        document.querySelectorAll('.sfx-pad').forEach((el) => {
          const idx = Number(el.dataset.sfxIdx);
          const bar = el.querySelector('.sfx-pad-prog');
          if (padProgress.has(idx)) {
            el.classList.add('playing');
            if (bar) bar.style.width = `${padProgress.get(idx).toFixed(1)}%`;
          } else {
            el.classList.remove('playing');
            if (bar) bar.style.width = '0%';
          }
        });
        sfxProgressRafId = requestAnimationFrame(tick);
      };
      sfxProgressRafId = requestAnimationFrame(tick);
    }

    function registerSfxNode(node, padIdx = -1, muteGrp = 0, gainNode = null, duration = 1.0, loop = false) {
      const voice = {
        node,
        padIdx,
        muteGrp,
        gainNode,
        startTime: audioCtx ? audioCtx.currentTime : 0,
        duration: Math.max(0.05, duration),
        loop,
        stopped: false
      };
      activeSfxVoices.add(voice);
      node.onended = () => {
        voice.stopped = true;
        activeSfxVoices.delete(voice);
        try { node.disconnect(); } catch (_) {}
        try { gainNode?.disconnect(); } catch (_) {}
      };
      startSfxProgressLoop();
      return voice;
    }

    function releaseSfxPad(padIdx) {
      const pad = sfxPads[padIdx];
      if (!pad || pad.mode !== 'hold') return;
      const rel = (typeof pad.release === 'number') ? pad.release : 0.45;
      stopSfxPadVoices(padIdx, rel);
    }

    async function triggerSfxPad(padIdx, velocity = 1.0) {
      const pad = sfxPads[padIdx];
      if (!pad) return;

      // In MPC Program Edit mode, tapping a pad also selects it in the inspector
      if (state.sfxEditMode && state.sfxSelectedPad !== padIdx) {
        state.sfxSelectedPad = padIdx;
        renderSfxPads();
      }

      // Loop Toggle mode: tapping an already-looping pad stops it cleanly
      if (pad.mode === 'loop') {
        const alreadyPlaying = Array.from(activeSfxVoices).some((v) => v.padIdx === padIdx && !v.stopped);
        if (alreadyPlaying) {
          stopSfxPadVoices(padIdx, 0.025);
          return;
        }
      }

      if (!pad.buffer && pad.bundledUrl) {
        await initAudioGraph();
        await ensureAudioRunning();
        await ensureSfxPadBuffer(pad);
      }

      if (!pad.buffer && !pad.synth) {
        // Empty pad: open MPC Pad Editor modal right away so user can load a sample
        if (typeof openMpcPadEditor === 'function') openMpcPadEditor(padIdx);
        return;
      }

      await initAudioGraph();
      await ensureAudioRunning();
      // LOOP pads: another tap may have just started this loop during the audio wake-up race — never stack it
      if (pad.mode === 'loop') {
        const justStarted = Array.from(activeSfxVoices).some((v) => v.padIdx === padIdx && !v.stopped);
        if (justStarted) return;
      }
      // HOLD pads: finger already lifted while audio was waking up => do not start (would never release)
      if (pad.mode === 'hold' && ![...sfxHeld.values()].includes(padIdx)) return;
      const now = audioCtx.currentTime;

      // MPC Mute Group choke & Mono retrigger
      if (pad.muteGrp > 0) stopSfxMuteGroup(pad.muteGrp, padIdx);
      if (pad.poly === 'mono') stopSfxPadVoices(padIdx, 0.01);

      const padEl = document.querySelector(`.sfx-pad[data-sfx-idx="${padIdx}"]`);
      if (padEl) {
        padEl.classList.add('firing');
        setTimeout(() => padEl.classList.remove('firing'), 110);
      }

      const finalVel = state.sfxFullLevel ? 1.0 : Math.max(0.3, Math.min(1.0, velocity));
      const padGainAmt = Math.max(0, Math.min(2.0, (pad.level ?? 1.0) * finalVel));
      const sfxRouteTrim = Math.pow(10, (pad.route === 'CLICK' ? SFX_CLICK_TRIM_DB : SFX_PA_TRIM_DB) / 20);
      // Every pad runs through the SFX strip bus (fader → EQ → mute/solo → meter/reverb),
      // so the SFX channel strip controls all 64 MPC pads. DATA / CLICK only pick the side.
      const connectPadBusToRoute = (node) => {
        node.gain.setValueAtTime(padGainAmt * sfxRouteTrim, now);
        scConnectPadToSfxBus(node, pad);
      };

      if (pad.buffer) {
        const src = audioCtx.createBufferSource();
        src.buffer = pad.buffer;
        const rate = Math.pow(2, (pad.tune || 0) / 12);
        src.playbackRate.setValueAtTime(rate, now);
        const isLoop = pad.mode === 'loop';
        const bufDur = Math.max(0.01, pad.buffer.duration || 0.01);
        const tStart = Math.max(0, Math.min(bufDur - 0.01, Number(pad.trimStart) || 0));
        const tEnd = (Number(pad.trimEnd) > tStart + 0.01) ? Math.min(bufDur, Number(pad.trimEnd)) : bufDur;
        const playDur = Math.max(0.01, tEnd - tStart);
        src.loop = isLoop;
        if (isLoop) {
          src.loopStart = tStart;
          src.loopEnd = tEnd;
        }

        const voiceGain = audioCtx.createGain();
        src.connect(voiceGain);
        connectPadBusToRoute(voiceGain);

        registerSfxNode(src, padIdx, pad.muteGrp || 0, voiceGain, playDur / rate, isLoop);
        if (isLoop) {
          src.start(now, tStart);
        } else {
          src.start(now, tStart, playDur);
        }
        return;
      }

      // Built-in stage synth SFX fallbacks (routed through a per-pad bus so level/mute-group/hold/route all work)
      const synthBus = audioCtx.createGain();
      connectPadBusToRoute(synthBus);
      const scheduleBusCleanup = (sec) => setTimeout(() => { try { synthBus.disconnect(); } catch (_) {} }, Math.ceil(sec * 1000) + 150);
      if (pad.synth === 'airhorn') {
        [392, 493.88, 587.33, 783.99].forEach((freq) => {
          const osc = audioCtx.createOscillator();
          const env = audioCtx.createGain();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(freq * 0.96, now);
          osc.frequency.linearRampToValueAtTime(freq, now + 0.04);
          env.gain.setValueAtTime(0.001, now);
          env.gain.linearRampToValueAtTime(0.18, now + 0.02);
          env.gain.setValueAtTime(0.16, now + 0.42);
          env.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
          osc.connect(env); env.connect(synthBus);
          registerSfxNode(osc, padIdx, pad.muteGrp || 0, env, 0.68);
          osc.start(now); osc.stop(now + 0.68);
        });
        scheduleBusCleanup(0.75);
      } else if (pad.synth === 'riser') {
        const noise = audioCtx.createBufferSource();
        noise.buffer = noiseBuffer;
        noise.loop = true;
        const filter = audioCtx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.Q.setValueAtTime(4, now);
        filter.frequency.setValueAtTime(220, now);
        filter.frequency.exponentialRampToValueAtTime(4200, now + 1.5);
        const env = audioCtx.createGain();
        env.gain.setValueAtTime(0.001, now);
        env.gain.exponentialRampToValueAtTime(0.65, now + 1.45);
        env.gain.exponentialRampToValueAtTime(0.001, now + 1.6);
        noise.connect(filter); filter.connect(env); env.connect(synthBus);
        registerSfxNode(noise, padIdx, pad.muteGrp || 0, env, 1.62);
        noise.start(now); noise.stop(now + 1.62);
        setTimeout(() => { try { filter.disconnect(); } catch (_) {} }, 1800);
        scheduleBusCleanup(1.7);
      } else if (pad.synth === 'impact') {
        const osc = audioCtx.createOscillator();
        const env = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(140, now);
        osc.frequency.exponentialRampToValueAtTime(28, now + 0.9);
        env.gain.setValueAtTime(0.9, now);
        env.gain.exponentialRampToValueAtTime(0.001, now + 1.1);
        osc.connect(env); env.connect(synthBus);
        registerSfxNode(osc, padIdx, pad.muteGrp || 0, env, 1.15);
        osc.start(now); osc.stop(now + 1.15);
        scheduleBusCleanup(1.25);
      } else if (pad.synth === 'laser') {
        const osc = audioCtx.createOscillator();
        const env = audioCtx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(1900, now);
        osc.frequency.exponentialRampToValueAtTime(140, now + 0.24);
        env.gain.setValueAtTime(0.35, now);
        env.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
        osc.connect(env); env.connect(synthBus);
        registerSfxNode(osc, padIdx, pad.muteGrp || 0, env, 0.27);
        osc.start(now); osc.stop(now + 0.27);
        scheduleBusCleanup(0.35);
      } else if (pad.synth === 'clap') {
        [0, 0.012, 0.025].forEach((offset, idx) => {
          const n = audioCtx.createBufferSource();
          n.buffer = noiseBuffer;
          const f = audioCtx.createBiquadFilter();
          f.type = 'bandpass'; f.frequency.setValueAtTime(1400, now + offset); f.Q.setValueAtTime(1.2, now + offset);
          const env = audioCtx.createGain();
          const dur = idx === 2 ? 0.16 : 0.02;
          env.gain.setValueAtTime(0.55, now + offset);
          env.gain.exponentialRampToValueAtTime(0.001, now + offset + dur);
          n.connect(f); f.connect(env); env.connect(synthBus);
          registerSfxNode(n, padIdx, pad.muteGrp || 0, env, 0.2);
          n.start(now + offset); n.stop(now + offset + dur + 0.01);
          setTimeout(() => { try { f.disconnect(); } catch (_) {} }, 350);
        });
        scheduleBusCleanup(0.35);
      } else if (pad.synth === 'siren') {
        const osc = audioCtx.createOscillator();
        const env = audioCtx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(620, now);
        osc.frequency.linearRampToValueAtTime(1180, now + 0.22);
        osc.frequency.linearRampToValueAtTime(620, now + 0.44);
        osc.frequency.linearRampToValueAtTime(1180, now + 0.66);
        env.gain.setValueAtTime(0.001, now);
        env.gain.linearRampToValueAtTime(0.35, now + 0.02);
        env.gain.exponentialRampToValueAtTime(0.001, now + 0.85);
        osc.connect(env); env.connect(synthBus);
        registerSfxNode(osc, padIdx, pad.muteGrp || 0, env, 0.88);
        osc.start(now); osc.stop(now + 0.88);
        scheduleBusCleanup(0.95);
      } else if (pad.synth === 'subdrop') {
        const osc = audioCtx.createOscillator();
        const env = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(95, now);
        osc.frequency.exponentialRampToValueAtTime(32, now + 1.2);
        env.gain.setValueAtTime(0.85, now);
        env.gain.exponentialRampToValueAtTime(0.001, now + 1.3);
        osc.connect(env); env.connect(synthBus);
        registerSfxNode(osc, padIdx, pad.muteGrp || 0, env, 1.35);
        osc.start(now); osc.stop(now + 1.35);
        scheduleBusCleanup(1.45);
      } else {
        [1046.5, 1318.5, 1568, 2093].forEach((freq, i) => {
          const delay = i * 0.055;
          const t = now + delay;
          const osc = audioCtx.createOscillator();
          const env = audioCtx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, now);
          env.gain.setValueAtTime(0.0001, now);
          if (delay > 0) env.gain.setValueAtTime(0.0001, t);
          env.gain.linearRampToValueAtTime(0.24, t + 0.005);
          env.gain.exponentialRampToValueAtTime(0.001, t + 0.48);
          osc.connect(env); env.connect(synthBus);
          registerSfxNode(osc, padIdx, pad.muteGrp || 0, env, 0.67);
          osc.start(now); osc.stop(t + 0.5);
        });
        scheduleBusCleanup(0.75);
      }
    }

    function engageAutoLinkedPercussionMode() {
      // Switching to Percussion tab never auto-starts percussion; user must press PLAY PERC
      const badge = document.getElementById('autoLinkBadge');
      if (badge) badge.classList.toggle('linked', state.percPlaying);
      applyPercGains();
    }

    const decodedWavCache = new Map();
    const decodedWavInflight = new Map();
    const sfxPadLoadPromises = new Map();
    let backgroundWarmRunning = false;
    let backgroundWarmDone = false;

    async function fetchAndDecodeWav(url) {
      if (!url || !audioCtx) return null;
      if (decodedWavCache.has(url)) return decodedWavCache.get(url);
      if (decodedWavInflight.has(url)) return decodedWavInflight.get(url);
      const maxAttempts = navigator.onLine ? 2 : 1;
      const p = (async () => {
        try {
          for (let attempt = 0; attempt < maxAttempts; attempt++) {
            try {
              const resp = await fetch(url);
              if (!resp.ok) return null;
              const raw = await resp.arrayBuffer();
              const buf = await decodeAudio(audioCtx, raw);
              if (buf) decodedWavCache.set(url, buf);
              return buf || null;
            } catch (_) {
              if (attempt === 0 && navigator.onLine) await new Promise((r) => setTimeout(r, 120));
            }
          }
          return null;
        } finally {
          decodedWavInflight.delete(url);
        }
      })();
      decodedWavInflight.set(url, p);
      return p;
    }

    async function ensureActiveMetroKitLoaded(kitKey = state.metroSoundKit) {
      if (!audioCtx) return;
      const kit = bundledMetroKits[kitKey] || bundledMetroKits[11] || bundledMetroKits[1];
      if (!kit || !kit.urls) return;
      const jobs = ['accent', 'beat', 'sub']
        .filter((slot) => !kit[slot] && kit.urls[slot])
        .map(async (slot) => {
          const buf = await fetchAndDecodeWav(kit.urls[slot]);
          if (buf && !kit[slot]) kit[slot] = buf;
        });
      if (jobs.length) {
        await Promise.all(jobs);
        refreshMetroSlotUI();
      }
    }

    async function ensureVoiceCountLoaded() {
      if (!audioCtx) return;
      let loadedAny = false;
      const jobs = voiceCountSlots.map(async (slot, idx) => {
        if (!slot || slot.buffer || !slot.bundledUrl || slot.cleared) return;
        const buf = await fetchAndDecodeWav(slot.bundledUrl);
        if (buf && !slot.buffer) {
          slot.buffer = buf;
          slot.name = `Count ${idx + 1}.wav`;
          loadedAny = true;
        }
      });
      await Promise.all(jobs);
      if (loadedAny) refreshVoiceCountUI();
    }

    // CLR on a COUNT-IN slot must always land back on the built-in 1-2-3-4 voice, never on
    // silence/synth. Drops any custom WAV from IndexedDB and re-decodes the bundled WAV now,
    // because the bundled-samples promise may already be resolved from a run where this slot
    // was muted.
    async function restoreVoiceCountSlot(idx) {
      const slot = voiceCountSlots[idx];
      if (!slot) return false;
      slot.cleared = false;
      slot.buffer = null;
      slot.name = `Count ${idx + 1}.wav`;
      try { await saveSettingToDB(`voice_count_${idx}`, null); } catch (_) {}
      bundledSamplesPromise = null;
      if (audioCtx && slot.bundledUrl) {
        try { slot.buffer = (await fetchAndDecodeWav(slot.bundledUrl)) || slot.buffer; } catch (_) {}
      }
      refreshVoiceCountUI();
      return Boolean(slot.buffer);
    }

    function ensureSfxPadBuffer(pad) {
      if (!audioCtx || !pad || !pad.bundledUrl || pad.buffer) return Promise.resolve(pad?.buffer || null);
      if (sfxPadLoadPromises.has(pad.bundledUrl)) return sfxPadLoadPromises.get(pad.bundledUrl);
      const p = (async () => {
        try {
          const buf = await fetchAndDecodeWav(pad.bundledUrl);
          if (buf) {
            pad.bundledBuffer = buf;
            if (!pad.buffer) pad.buffer = buf;
            renderSfxPads();
          }
          return buf || null;
        } finally {
          sfxPadLoadPromises.delete(pad.bundledUrl);
        }
      })();
      sfxPadLoadPromises.set(pad.bundledUrl, p);
      return p;
    }

    // Lazy per-instrument loader: decode a percussion instrument's layers only when it is actually
    // auditioned or played. This stops the app from downloading+decoding the whole ~80MB sample
    // library on startup / first tap (which froze the iPad on "loading").
    const percBufferLoadPromises = new Map();
    function ensureInstrumentBuffers(inst) {
      if (!audioCtx || !inst || !inst.urls) return Promise.resolve();
      const missing = [1, 2, 3, 4].filter((l) => inst.urls[l] && !inst.buffers[l]);
      if (!missing.length) return Promise.resolve();
      const inflight = percBufferLoadPromises.get(inst.id);
      if (inflight) return inflight;
      const p = Promise.all(missing.map(async (lvl) => {
        try {
          const buf = await fetchAndDecodeWav(inst.urls[lvl]);
          if (buf && !inst.buffers[lvl]) inst.buffers[lvl] = buf;
        } catch (_) {}
      })).finally(() => percBufferLoadPromises.delete(inst.id));
      percBufferLoadPromises.set(inst.id, p);
      return p;
    }
    async function ensurePatternBuffersLoaded(presetObj = null) {
      if (!audioCtx) return;
      await Promise.all(percussionInstruments
        .filter((inst) => {
          const steps = presetObj ? presetObj[inst.id] : inst.steps;
          return Array.isArray(steps) && steps.some((v) => v > 0);
        })
        .map((inst) => ensureInstrumentBuffers(inst)));
    }

    async function warmRemainingBundledAudioInBackground() {
      if (backgroundWarmRunning || backgroundWarmDone || !audioCtx) return;
      backgroundWarmRunning = true;
      const badge = document.getElementById('bundledAudioBadge');
      try {
        const jobs = [];

        Object.keys(bundledMetroKits).forEach((kitKey) => {
          const kit = bundledMetroKits[kitKey];
          ['accent', 'beat', 'sub'].forEach((slot) => {
            if (!kit[slot] && kit.urls[slot]) {
              jobs.push(async () => {
                const buf = await fetchAndDecodeWav(kit.urls[slot]);
                if (buf && !kit[slot]) { kit[slot] = buf; return true; }
                return Boolean(kit[slot]);
              });
            }
          });
        });

        sfxPads.forEach((pad) => {
          if (pad.bundledUrl && !pad.buffer) {
            jobs.push(async () => Boolean(await ensureSfxPadBuffer(pad)));
          }
        });

        let allOk = true;
        const CONCURRENCY = 3;
        let nextJob = 0;
        const workers = Array.from({ length: Math.min(CONCURRENCY, jobs.length) }, async () => {
          while (nextJob < jobs.length) {
            while (state.isRunning || state.isDataPlaying || state.percPlaying) {
              await new Promise((r) => setTimeout(r, 800));
            }
            const idx = nextJob++;
            const ok = await jobs[idx]();
            if (!ok) allOk = false;
          }
        });
        await Promise.all(workers);

        refreshMetroSlotUI();
        refreshVoiceCountUI();
        renderSfxPads();
        if (allOk) backgroundWarmDone = true;
        if (badge) {
          const readyCount = decodedWavCache.size;
          badge.style.color = allOk ? '#4ade80' : '#fbbf24';
          badge.textContent = allOk
            ? `${readyCount} STUDIO WAVS READY ✓`
            : `${readyCount} WAVS READY (OFFLINE/PARTIAL)`;
        }
      } finally {
        backgroundWarmRunning = false;
      }
    }

    function ensureBundledSamplesLoaded() {
      if (bundledSamplesPromise) return bundledSamplesPromise;
      bundledSamplesPromise = (async () => {
        // Load ONLY active metronome kit + voice count immediately (~450 KB) for instant START.
        await Promise.all([
          ensureActiveMetroKitLoaded(state.metroSoundKit),
          ensureVoiceCountLoaded()
        ]);
        // Warm remaining metro kits + 29 MB SFX/Voice WAVs silently in background.
        warmRemainingBundledAudioInBackground().catch(() => {});
      })();
      return bundledSamplesPromise;
    }

    function chokeActiveChingVoices(time) {
      activeChingVoices.forEach((v) => {
        try {
          v.gain.gain.cancelScheduledValues(time);
          v.gain.gain.setValueAtTime(Math.max(0.0001, v.gain.gain.value), time);
          v.gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.012);
          v.src.stop(time + 0.016);
        } catch (_) {}
      });
      activeChingVoices.clear();
    }

    // ===== MPC-style velocity engine =====
    // Step level 1/2/3 = soft/medium/hard base velocity; values >= 4 are treated as raw MIDI velocity (4..127).
    const PERC_LEVEL_VEL = { 1: 38, 2: 82, 3: 116 };
    // GM-standard velocity -> sample-layer boundaries (matches Rhythm Box reference):
    //   soft 1-60 | med 61-100 | hard 101-127 for congas/bongos/cowbell.
    // The sample layers already carry their own intrinsic ~5 dB loudness steps, so keeping
    // the layer switch sharp is what produces a natural accent (loudness + timbre).
    const PERC_LAYER_BOUND = { softMed: 60, medHard: 100 };
    const PERC_LAYER_XFADE = 8;   // narrow crossfade half-width (velocity units) around each boundary
    const PERC_LAYER_CENTER = { 1: 30, 2: 80, 3: 114 };   // trim anchors (soft/med/hard centers)
    // 4-layer (pp/p/mf/ff) boundaries + centers — used only when an instrument has buffers[4]
    const PERC_LAYER_BOUND4 = { b12: 56, b23: 86, b34: 113 };
    const PERC_LAYER_CENTER_4 = { 1: 40, 2: 72, 3: 100, 4: 127 };
    // Choke groups: playing this instrument cuts the listed instruments' ringing voices
    const PERC_CHOKES = {
      // Cymbals / ching: the closed hit cuts the ringing open; re-hitting open retriggers (mono)
      chaab_mc: ['chaab_mo'], chaab_mo: ['chaab_mo'], chaab_lc: ['chaab_lo'], chaab_lo: ['chaab_lo'],
      ching_close: ['ching_open'], ching_open: ['ching_open'],
      // Muted / closed drums cut the ringing open hit of the same family (so ปิด/มิ้ว stops เปิด immediately)
      glong2_c: ['glong2_s', 'glong2_L'],
      pomang_m: ['pomang_1', 'pomang_2', 'pomang_3', 'pomang_4'],
      conga_hi_m: ['conga_hi'], conga_lo_m: ['conga_lo'], bongo_hi_m: ['bongo_hi'], bongo_lo_m: ['bongo_lo'],
      conga_hi: ['conga_hi_m'], conga_lo: ['conga_lo_m'], bongo_hi: ['bongo_hi_m'], bongo_lo: ['bongo_lo_m']
    };
    const percActiveVoices = new Map(); // inst.id -> Set of { src, gain }
    const percHandToggle = {};          // inst.id -> alternating hand (L/R) flag

    function chokePercVoices(ids, time) {
      ids.forEach((id) => {
        const set = percActiveVoices.get(id);
        if (!set) return;
        set.forEach((v) => {
          try {
            // Smooth, click-free choke: asymptotic fade to silence (fast, but no mid-ring hard cut),
            // then stop all layer sources after the fade has fully decayed.
            v.gain.gain.cancelScheduledValues(time);
            v.gain.gain.setTargetAtTime(0.0001, time, 0.012);
            if (Array.isArray(v.srcs)) {
              v.srcs.forEach((s) => { try { s.stop(time + 0.09); } catch (_) {} });
            } else if (v.src) {
              v.src.stop(time + 0.09);
            }
          } catch (_) {}
        });
        set.clear();
      });
    }

    // Continuous velocity -> layer weights: near-GM hard sample switch with a narrow equal-power
    // crossfade so ghost notes land on the quiet/muted "soft" sample (not the medium one), letting
    // the samples' intrinsic accent dynamics surface instead of flattening into a stiff timbre blend.
    // Instruments with a 4th buffer (conga/bongo 4-layer) interpolate across 4 layers; others keep 3.
    function percLayerWeights(v, four) {
      const xw = PERC_LAYER_XFADE;
      if (four) {
        const b1 = PERC_LAYER_BOUND4.b12, b2 = PERC_LAYER_BOUND4.b23, b3 = PERC_LAYER_BOUND4.b34;
        if (v <= b1 - xw) return [[1, 1]];
        if (v >= b3 + xw) return [[4, 1]];
        if (v < b1 + xw) { const x = (v - (b1 - xw)) / (2 * xw); return [[1, Math.cos(x * Math.PI / 2)], [2, Math.sin(x * Math.PI / 2)]]; }
        if (v > b3 - xw) { const x = (v - (b3 - xw)) / (2 * xw); return [[3, Math.cos(x * Math.PI / 2)], [4, Math.sin(x * Math.PI / 2)]]; }
        if (v > b2 - xw && v < b2 + xw) { const x = (v - (b2 - xw)) / (2 * xw); return [[2, Math.cos(x * Math.PI / 2)], [3, Math.sin(x * Math.PI / 2)]]; }
        if (v < b2) return [[2, 1]];
        return [[3, 1]];
      }
      const b = PERC_LAYER_BOUND.softMed, B = PERC_LAYER_BOUND.medHard;
      if (v <= b - xw) return [[1, 1]];
      if (v >= B + xw) return [[3, 1]];
      if (v < b + xw) {
        const x = (v - (b - xw)) / (2 * xw);
        return [[1, Math.cos(x * Math.PI / 2)], [2, Math.sin(x * Math.PI / 2)]];
      }
      if (v > B - xw) {
        const x = (v - (B - xw)) / (2 * xw);
        return [[2, Math.cos(x * Math.PI / 2)], [3, Math.sin(x * Math.PI / 2)]];
      }
      return [[2, 1]];
    }

    function percVelTrim(v, four) {
      const s = state.percVelS ?? 0.50, m = state.percVelM ?? 0.75, h = state.percVelH ?? 1;
      if (!four) {
        const c = PERC_LAYER_CENTER;
        if (v <= c[1]) return s * (0.55 + 0.45 * Math.max(0, v) / c[1]);
        if (v >= c[3]) return h;
        // Exponential (linear-in-dB) interpolation for natural velocity dynamics —
        // accents read clearly above ghost notes instead of feeling stiff/flat.
        if (v < c[2]) {
          const x = (v - c[1]) / (c[2] - c[1]);
          return s * Math.pow(m / s, x);
        }
        const x = (v - c[2]) / (c[3] - c[2]);
        return m * Math.pow(h / m, x);
      }
      // 4-layer: interpolate exponentially across pp/p/mf/ff anchors
      const c = PERC_LAYER_CENTER_4;                 // [40, 72, 100, 127]
      const gs = [s, (s + m) / 2, m, h];             // gain anchors per layer
      const cs = [c[1], c[2], c[3], c[4]];
      const vx = Math.max(0, v);
      if (vx <= cs[0]) return s * (0.5 + 0.5 * vx / cs[0]);
      if (vx >= cs[3]) return h;
      for (let i = 0; i < 3; i++) {
        if (vx < cs[i + 1] && vx >= cs[i]) {
          const x = (vx - cs[i]) / (cs[i + 1] - cs[i]);
          return gs[i] * Math.pow(gs[i + 1] / gs[i], x);
        }
      }
      return h;
    }

    function triggerPercussionLayer(inst, layerLevel, time, rawVel = null, preview = false) {
      if (!audioCtx || layerLevel <= 0) return;
      if (!state.percEnabled && !preview) return;
      if (state.isDataPlaying) return;
      // Audition/preview sounds route through the always-on preview bus so they are audible
      // even when the sequencer is stopped (the main perc bus is gated to 0 while not playing).
      const outL = preview && percPreviewGainL ? percPreviewGainL : percGainNodeL;
      const outR = preview && percPreviewGainR ? percPreviewGainR : percGainNodeR;

      // Choke groups (hi-hat style): e.g. CHUB closes CHING/CHAB, CHAB re-hit cuts previous CHAB, mute tones cut open tones
      const chokeIds = PERC_CHOKES[inst.id];
      if (chokeIds) chokePercVoices(chokeIds, time);

      // 1. Continuous velocity (1..127) with human scatter - wider for soft touches
      const baseVel = rawVel != null ? rawVel : (layerLevel >= 4 ? Math.min(127, layerLevel) : (PERC_LEVEL_VEL[layerLevel] || 82));
      const scatter = baseVel < 55 ? 14 : baseVel < 100 ? 9 : 5;
      const vel = Math.max(1, Math.min(127, baseVel + (Math.random() * 2 - 1) * scatter));
      const vn = vel / 127;

      const four = Boolean(inst.buffers[4]);
      // Single real layer (e.g. one buffer reused for all slots, or 1-layer cymbals):
      // apply an explicit velocity -> gain curve so dynamic/velocity still reads clearly.
      const presentLayers = [1, 2, 3, 4].filter((l) => inst.buffers[l]);
      const distinctCount = new Set(presentLayers.map((l) => inst.buffers[l])).size;
      const singleLayer = presentLayers.length <= 1 || distinctCount <= 1;

      // 2. Alternating-hand feel (no alternate samples exist, so L/R hand differ subtly in tone/level)
      percHandToggle[inst.id] = !percHandToggle[inst.id];
      const hand = percHandToggle[inst.id] ? 1 : -1;
      const handGain = 1 + hand * 0.025;
      const handCents = hand * 5;
      const tuneCents = inst.tune || 0; // per-instrument tuning (cents)

      // Multi-layer sampled instruments carry intrinsic timbre/level steps across pp/p/mf/ff WAVs;
      // pairing them with a smooth musical velocity gain curve (0.48..1.10) makes pp/p/mf/ff
      // presets unmistakably distinct in both loudness and tone!
      const trim = singleLayer ? (0.04 + 0.96 * Math.pow(vn, 1.4)) : (0.48 + 0.62 * Math.pow(vn, 1.15));
      let instVol = inst.gain ?? 1.0;
      const velBal = velocityBalanceTrims && velocityBalanceTrims[inst.id];
      if (velBal && velBal.gainMult !== 1) instVol *= velBal.gainMult;
      const cutoff = 1500 + Math.pow(vn, 1.6) * 17500;

      // Layer->velocity mapping supports 1/2/3/4-layer instruments. A single real sample
      // (gong/ching/chaab/pomang/kong) must ALWAYS resolve to that one buffer — otherwise the
      // 3-layer helper would return layer 2/3 at high velocity, the filter would drop it, and
      // the synth-oscillator fallback (a fake "beep") would play instead of the real sound.
      let weights;
      if (four) {
        weights = percLayerWeights(vel, true);
      } else if (distinctCount === 1 || presentLayers.length === 1) {
        // Single real sample: play that buffer at full weight; dynamics come from the velocity->gain
        // trim curve (singleLayer path), never from layer switching.
        weights = [[presentLayers[0], 1]];
      } else if (distinctCount === 2) {
        const lo = Math.min(...presentLayers), hi = Math.max(...presentLayers);
        const bnd = 70, xw2 = PERC_LAYER_XFADE;
        if (vel <= bnd - xw2) weights = [[lo, 1]];
        else if (vel >= bnd + xw2) weights = [[hi, 1]];
        else { const x = (vel - (bnd - xw2)) / (2 * xw2); weights = [[lo, Math.cos(x * Math.PI / 2)], [hi, Math.sin(x * Math.PI / 2)]]; }
      } else {
        weights = percLayerWeights(vel, false);
      }
      weights = weights.filter(([lvl]) => inst.buffers[lvl]);
      if (!weights.length && presentLayers.length > 0) {
        // Fallback to nearest already-loaded real WAV layer while remaining layers decode
        weights = [[presentLayers[presentLayers.length - 1], 1]];
      }
      if (!weights.length) {
        // Trigger lazy WAV decode immediately and stay silent for this hit instead of playing a fake synth beep
        try { ensureInstrumentBuffers(inst); } catch (_) {}
        return;
      }
      // If the crossfaded layers share one buffer (ching/chab/gong) play it once
      let plan = weights;
      if (plan.length === 2 && inst.buffers[plan[0][0]] === inst.buffers[plan[1][0]]) plan = [[plan[0][0], 1]];

      const hitGain = audioCtx.createGain();
      hitGain.gain.value = trim * instVol * handGain;
      // Pure-Gain percussion voice (v1.2.0): zero per-hit BiquadFilterNode, zero random detune
      // resampling on WebKit — plays decoded WAV samples bit-for-bit cleanly through hitGain.
      const voiceTarget = hitGain;
      hitGain.connect(outL);
      hitGain.connect(outR);

      const voiceSet = percActiveVoices.get(inst.id) || new Set();
      percActiveVoices.set(inst.id, voiceSet);
      const voice = { src: null, srcs: [], gain: hitGain };
      let remaining = plan.length;
      plan.forEach(([lvl, w]) => {
        const src = audioCtx.createBufferSource();
        src.buffer = inst.buffers[lvl];
        if (tuneCents) src.detune.value = tuneCents;
        const layerGain = audioCtx.createGain();
        layerGain.gain.value = w;
        src.connect(layerGain);
        layerGain.connect(voiceTarget);
        if (!voice.src) voice.src = src;
        voice.srcs.push(src);
        src.onended = () => {
          try { src.disconnect(); layerGain.disconnect(); } catch (_) {}
          if (--remaining === 0) {
            voiceSet.delete(voice);
            try { hitGain.disconnect(); } catch (_) {}
          }
        };
        src.start(time);
      });
      voiceSet.add(voice);
    }
    function getQuarterNoteDurationSec() {
      const baseQuarter = 60.0 / state.bpm;
      if (state.beatUnit === 8) return baseQuarter * 0.5;
      if (state.beatUnit === 2) return baseQuarter * 2.0;
      if (state.beatUnit === 16) return baseQuarter * 0.25;
      return baseQuarter;
    }

    const SUBDIVISION_PATTERNS = {
      quarter:   { name: 'QUARTER',   durations: [1.0] },
      eighth:    { name: 'EIGHTH',    durations: [0.5, 0.5] },
      triplet:   { name: 'TRIPLET',   durations: [1 / 3, 1 / 3, 1 / 3] },
      sixteenth: { name: 'SIXTEENTH', durations: [0.25, 0.25, 0.25, 0.25] },
      swing:     { name: 'SWING',     durations: [2 / 3, 1 / 3] },
      shuffle:   { name: 'SHUFFLE',   durations: [0.75, 0.25] }
    };

    function getActiveSubPattern() {
      return SUBDIVISION_PATTERNS[state.subdivisionPattern] || SUBDIVISION_PATTERNS.quarter;
    }

    function getStepDurationSec(subStepIdx = state.currentSubStep) {
      const pat = getActiveSubPattern();
      const frac = pat.durations[subStepIdx % pat.durations.length] || (1 / pat.durations.length);
      return getQuarterNoteDurationSec() * frac;
    }
    // ===== Time Signature × Quantize grid model (DAW-style, two independent pickers) =====
    const PERC_TS = {
      '2_4':  { sixteenths: 8,  beats: 2, metroBeats: 2,  den: 4, label: '2/4'  },
      '3_4':  { sixteenths: 12, beats: 3, metroBeats: 3,  den: 4, label: '3/4'  },
      '4_4':  { sixteenths: 16, beats: 4, metroBeats: 4,  den: 4, label: '4/4'  },
      '5_4':  { sixteenths: 20, beats: 5, metroBeats: 5,  den: 4, label: '5/4'  },
      '6_4':  { sixteenths: 24, beats: 6, metroBeats: 6,  den: 4, label: '6/4'  },
      '6_8':  { sixteenths: 12, beats: 2, metroBeats: 6,  den: 8, label: '6/8'  },
      '7_8':  { sixteenths: 14, beats: 7, metroBeats: 7,  den: 8, label: '7/8'  },
      '9_8':  { sixteenths: 18, beats: 3, metroBeats: 9,  den: 8, label: '9/8'  },
      '12_8': { sixteenths: 24, beats: 4, metroBeats: 12, den: 8, label: '12/8' }
    };
    // Standard DAW quantization list (note value per grid step)
    const PERC_QUANT = [
      { key: 'whole',        sixteenths: 16,    label: '1/1'   },
      { key: 'half',         sixteenths: 8,     label: '1/2'   },
      { key: 'quarter',      sixteenths: 4,     label: '1/4'   },
      { key: 'qt',           sixteenths: 16 / 3, label: '1/4T' },
      { key: 'eighth',       sixteenths: 2,     label: '1/8'   },
      { key: 'et',           sixteenths: 8 / 3,  label: '1/8T' },
      { key: 'sixteenth',    sixteenths: 1,     label: '1/16'  },
      { key: 'st',           sixteenths: 4 / 3,  label: '1/16T' },
      { key: 'thirtysecond', sixteenths: 0.5,   label: '1/32'  },
      { key: 'sixtyfourth',  sixteenths: 0.25,  label: '1/64'  }
    ];
    // Old combined-mode keys -> (timeSig, quantize) so existing saved patterns still load
    const LEGACY_GRID_TQ = {
      '16_4': ['4_4', 'sixteenth'], '8_2': ['4_4', 'eighth'], '4_1': ['4_4', 'quarter'], '12_3': ['4_4', 'et'],
      '12_4': ['3_4', 'sixteenth'], '6_2': ['3_4', 'eighth'], '3_1': ['3_4', 'quarter'],
      '8_4': ['2_4', 'sixteenth'], '4_2': ['2_4', 'eighth'], '2_1': ['2_4', 'quarter'],
      '20_4': ['5_4', 'sixteenth'], '10_2': ['5_4', 'eighth'], '5_1': ['5_4', 'quarter'],
      '24_4': ['6_4', 'sixteenth'], '12_2': ['6_4', 'eighth'],
      '6_3': ['6_8', 'eighth'], '12_6': ['6_8', 'sixteenth'], '9_3': ['9_8', 'eighth'], '14_2': ['7_8', 'sixteenth']
    };
    function makeSubLabels(spb) {
      const out = [''];
      const cycle = ['e', '&', 'a'];
      for (let i = 1; i < Math.max(1, spb); i++) out.push(cycle[(i - 1) % 3]);
      return out;
    }
    function buildGridConfig(tsKey, quantKey) {
      const ts = PERC_TS[tsKey] || PERC_TS['4_4'];
      const q = PERC_QUANT.find((x) => x.key === quantKey) || PERC_QUANT.find((x) => x.key === 'sixteenth');
      const stepsPerBar = Math.max(1, Math.round(ts.sixteenths / q.sixteenths));
      const stepsPerBeat = Math.max(1, Math.round(stepsPerBar / ts.beats));
      return { stepsPerBar, stepsPerBeat, subLabels: makeSubLabels(stepsPerBeat), label: `${ts.label} · ${q.label}`, compound68: !!PERC_TS[tsKey] && tsKey.endsWith('_8') };
    }
    function gridFromLegacy(mode) {
      const tq = LEGACY_GRID_TQ[mode] || ['4_4', 'sixteenth'];
      return buildGridConfig(tq[0], tq[1]);
    }
    function getActivePercGrid() {
      if (state.percTimeSig && PERC_TS[state.percTimeSig]) return buildGridConfig(state.percTimeSig, state.percQuantize);
      return gridFromLegacy(state.percGridMode);
    }

    function getPercTotalSteps() {
      const g = getActivePercGrid();
      const bars = [1, 2, 4, 8].includes(state.percBars) ? state.percBars : 1;
      return g.stepsPerBar * bars;
    }

    function getSixteenthDurationSec(stepIdx = state.seqStepIndex) {
      const g = getActivePercGrid();
      const rate = Math.max(0.25, Math.min(4.0, Number(state.percRate) || 1.0));
      // Lock percussion bar duration to the exact master metronome bar duration (works in 4/4, 3/4, 6/8, 12/8)
      const barDurSec = getQuarterNoteDurationSec() * state.beatsPerBar;
      const baseStepSec = (barDurSec / g.stepsPerBar) / rate;
      // Authentic MPC/DAW Swing (50% = Straight, 66.7% = exact 2:1 Triplet, 75% = Heavy)
      // Supports BOTH 1/16 Swing (Funk/Pop) and 1/8 Swing (Shuffle/Jazz/Luk Thung/Samcha) with ZERO bar drift!
      const rawSwing = Number(state.percSwing);
      const swingPct = Number.isFinite(rawSwing) ? (rawSwing < 50 ? 50 + (rawSwing / 75) * 25 : Math.max(50, Math.min(75, rawSwing))) : 50;
      const swingAmt = (swingPct - 50) / 50; // 0.00 (50%) -> 0.333 (66.7% Triplet) -> 0.50 (75%)
      if (swingAmt > 0.005 && g.stepsPerBeat % 2 === 0) {
        if (state.percSwingBase === '8' && g.stepsPerBeat === 4) {
          // 1/8-note swing on 16-step grid: stretch steps 0,1 (first half of beat) and compress steps 2,3 (swung & upbeat)
          const posInBeat = ((stepIdx % 4) + 4) % 4;
          return posInBeat < 2 ? baseStepSec * (1 + swingAmt) : baseStepSec * (1 - swingAmt);
        }
        // 1/16-note swing (or 1/8-note swing on 8-step grid): stretch even steps, compress odd steps
        return stepIdx % 2 === 0 ? baseStepSec * (1 + swingAmt) : baseStepSec * (1 - swingAmt);
      }
      return baseStepSec;
    }

    function haltDataPlaybackForLoad() {
      state.armDataNextBar = false;
      if (!state.isDataPlaying) return;
      stopDataSourceImmediate();
      state.exitToLiveNextBar = false;
      state.queuedManualNextSong = null;
      if (audioCtx && state.isRunning) {
        const t = audioCtx.currentTime + 0.05;
        state.currentBeat = 0; state.currentSubStep = 0; state.seqStepIndex = 0;
        state.nextNoteTime = t; state.nextSeqStepTime = t;
      }
    }

    function stopDataSourceImmediate(atTime = null) {
      const src = state.dataSourceNode;
      const srcGain = state.dataSourceGain;
      const doFade = !!(src && srcGain && audioCtx && atTime === null);
      if (src) {
        if (doFade) {
          // Click-free stop: fade the source gain briefly, then let onended disconnect the chain.
          const t0 = audioCtx.currentTime;
          try {
            srcGain.gain.cancelScheduledValues(t0);
            srcGain.gain.setValueAtTime(srcGain.gain.value, t0);
            srcGain.gain.linearRampToValueAtTime(0.0001, t0 + 0.012);
          } catch (_) {}
          try { src.stop(t0 + 0.014); } catch (_) {}
        } else {
          try { if (atTime !== null) src.stop(atTime); else src.stop(); } catch (_) {}
          try { src.disconnect(); } catch (_) {}
          if (srcGain) { try { srcGain.disconnect(); } catch (_) {} }
          if (state.dataPitchNodeL) { try { state.dataPitchNodeL.disconnect(); } catch (_) {} }
          if (state.dataPitchNodeR) { try { state.dataPitchNodeR.disconnect(); } catch (_) {} }
          if (state.dataDelayR) { try { state.dataDelayR.disconnect(); } catch (_) {} }
        }
      }
      state.dataSourceNode = null;
      state.dataSourceGain = null;
      if (!doFade) {
        if (state.dataPitchNodeL) { try { state.dataPitchNodeL.disconnect(); } catch (_) {} }
        if (state.dataPitchNodeR) { try { state.dataPitchNodeR.disconnect(); } catch (_) {} }
        if (state.dataDelayR) { try { state.dataDelayR.disconnect(); } catch (_) {} }
      }
      state.dataPitchNodeL = null;
      state.dataPitchNodeR = null;
      state.dataDelayR = null;
      state.isDataPlaying = false;
      state.dataSourceStartTime = 0;
      state.dataSourceEndTime = 0;
      state.dataPlayableDurationSec = 0;
      state.seekOffsetSec = 0;
      updateDataProgressMeter();
      applyClickGains(); applyPercGains(); updateModeBadge();
    }

    // When a Data Track reaches its natural end (no auto-next, no handoff), retire it from the
    // deck so the waveform graph and queue no longer keep showing a finished song as "loaded".
    function clearFinishedDataDeck() {
      state.currentSongId = null;
      state.currentAudioArrayBuffer = null;
      state.dataBuffer = null;
      state.waveformPeaks = null;
      state.detectedClickSync = null;
      state.currentSongTitle = '';
      state.currentFileName = null;
      state.activeSetlistIndex = -1;
      state.currentQueueId = null;
      state.seekOffsetSec = 0;
      state.dataSourceNode = null;
      state.dataSourceGain = null;
      state.dataPitchNodeL = null;
      state.dataPitchNodeR = null;
      state.dataDelayR = null;
      state.dataSplitterNode = null;
      state.retiringDataSrc = null;
      state.dataSourceStartTime = 0;
      state.dataSourceEndTime = 0;
      state.dataPlayableDurationSec = 0;
      state.preloadedNextSong = null;
      state.queuedManualNextSong = null;
      try {
        if (songTitleInput) songTitleInput.value = '';
        const fn = document.getElementById('dataFileName'); if (fn) fn.textContent = 'No Track Loaded';
        const dl = document.getElementById('dataDurationLabel'); if (dl) dl.textContent = '00:00.0';
      } catch (_) {}
      try { updateDataProgressMeter(); } catch (_) {}
      try { drawWaveformCanvas(); } catch (_) {}
      try { renderSetlistQueueList(); } catch (_) {}
    }

    function emptyClickAnalysis() {
      return { found: false, clicks: [], intervalSec: 0, bpm: 0 };
    }

    // Synchronous reference path: pick the channel carrying the click track, then analyse it.
    // Never blocks the UI here — callers that run during load use analyzeRightChannelClicksAsync.
    function analyzeRightChannelClicks(buffer) {
      if (!buffer || !buffer.length) return emptyClickAnalysis();
      const clickIdx = buffer.numberOfChannels < 2 ? 0 : (state.clickChannel === 'L' ? 0 : 1);
      return analyzeClickChannelData(buffer.getChannelData(clickIdx), buffer.sampleRate);
    }

    // The algorithm itself lives in js/analysis.js, which is loaded by the page (classic script)
    // and by the analysis worker (importScripts) — one implementation for both. If that file is
    // missing (stale cache / failed fetch) the deck still works, just without click sync.
    let clickAnalysisMissingWarned = false;

    function analyzeClickChannelData(chR, sr) {
      const fn = (typeof SCAnalyzeClickChannelData === 'function') ? SCAnalyzeClickChannelData : null;
      if (!fn) {
        if (!clickAnalysisMissingWarned) {
          clickAnalysisMissingWarned = true;
          try { notify('ตัววิเคราะห์คลิก/BPM โหลดไม่สำเร็จ — ใช้ BPM ที่บันทึกไว้แทน', 6000); } catch (_) {}
        }
        return emptyClickAnalysis();
      }
      return fn(chR, sr);
    }

    // ===== CLICK ANALYSIS OFF THE MAIN THREAD (PF-01) =====
    // analyzeClickChannelData() scans every sample and sweeps up to ~300 autocorrelation lags; on an
    // iPad that blocks the main thread — which stalls the metronome scheduler and the UI exactly
    // when the player taps a new song. The worker loads the SAME js/analysis.js the page uses, so
    // there is one implementation and no code drift. (Extracting the function source with
    // .toString() was tried first: it breaks in the obfuscated production build because the
    // obfuscator's string-table helper lives outside the extracted function.)
    // An AudioBuffer channel is a view and cannot be transferred, so one copy of the click channel
    // is made and transferred; the heavy loops then run off-thread.
    // Any worker failure (no Worker support, CSP, blocked blob, timeout) permanently falls back to
    // the in-page path, which is exactly the pre-1.2.24 behaviour.
    let clickWorker = null;
    let clickWorkerBroken = false;
    let clickWorkerLastError = '';
    let clickWorkerReqId = 0;
    const clickWorkerPending = new Map();

    function analysisScriptUrl() {
      try { return new URL('./js/analysis.js', document.baseURI).href; } catch (_) { return './js/analysis.js'; }
    }

    // The worker glue is appended to the module text. The module is fetched by the PAGE (not by
    // importScripts inside the worker): page requests are served by the service worker / HTTP cache,
    // so this keeps working 100% offline — which is the normal state on stage. importScripts in a
    // worker bypasses the page's service worker and would fail with no network.
    function clickWorkerGlue() {
      return '\nself.onmessage = function (e) {\n' +
        '  var d = e.data || {};\n' +
        '  try {\n' +
        '    if (typeof self.SCAnalyzeClickChannelData !== \'function\') throw new Error(\'analysis module missing\');\n' +
        '    self.postMessage({ id: d.id, res: self.SCAnalyzeClickChannelData(d.ch, d.sr) });\n' +
        '  } catch (err) { self.postMessage({ id: d.id, error: String((err && err.message) || err) }); }\n' +
        '};';
    }

    let clickWorkerSourcePromise = null;
    function clickWorkerSourceText() {
      if (!clickWorkerSourcePromise) {
        let p;
        try { p = fetch(analysisScriptUrl(), { cache: 'force-cache' }); } catch (_) { p = fetch(analysisScriptUrl()); }
        clickWorkerSourcePromise = p
          .then((res) => { if (!res.ok) throw new Error('analysis.js HTTP ' + res.status); return res.text(); })
          .then((src) => src + clickWorkerGlue())
          .catch((err) => { clickWorkerSourcePromise = null; throw err; });
      }
      return clickWorkerSourcePromise;
    }

    function failClickWorker(errorText) {
      clickWorkerBroken = true;
      clickWorkerLastError = String(errorText || 'unknown');
      const pending = Array.from(clickWorkerPending.values());
      clickWorkerPending.clear();
      if (clickWorker) {
        try { clickWorker.terminate(); } catch (_) {}
        clickWorker = null;
      }
      pending.forEach((p) => { try { p.fail(errorText || 'worker-failed'); } catch (_) {} });
    }

    let clickWorkerInitPromise = null;

    function getClickAnalysisWorker() {
      if (clickWorker) return Promise.resolve(clickWorker);
      if (clickWorkerBroken) return Promise.resolve(null);
      if (clickWorkerInitPromise) return clickWorkerInitPromise;
      clickWorkerInitPromise = (async () => {
        try {
          const src = await clickWorkerSourceText();
          if (clickWorker) return clickWorker;
          if (clickWorkerBroken) return null;
          const url = URL.createObjectURL(new Blob([src], { type: 'application/javascript' }));
          const worker = new Worker(url);
          // Late revoke: some engines abort a worker whose blob URL is released too early.
          setTimeout(() => { try { URL.revokeObjectURL(url); } catch (_) {} }, 30000);
          worker.onmessage = (e) => {
            const d = e.data || {};
            const p = clickWorkerPending.get(d.id);
            if (!p) return;
            clickWorkerPending.delete(d.id);
            if (d.error) { p.fail(d.error); failClickWorker(d.error); return; }
            p.ok(d.res);
          };
          worker.onerror = (e) => {
            clickWorkerPending.forEach((p) => { try { p.fail('worker-error'); } catch (_) {} });
            clickWorkerPending.clear();
            failClickWorker(e && e.message);
          };
          clickWorker = worker;
        } catch (err) {
          clickWorkerBroken = true;
          clickWorkerLastError = String((err && err.message) || err || 'worker-init');
          return null;
        }
        return clickWorker;
      })();
      return clickWorkerInitPromise.finally(() => { clickWorkerInitPromise = null; });
    }

    // Promise wrapper around the worker with a hard timeout and a guaranteed synchronous fallback.
    async function analyzeRightChannelClicksAsync(buffer) {
      if (!buffer || !buffer.length) return emptyClickAnalysis();
      const clickIdx = buffer.numberOfChannels < 2 ? 0 : (state.clickChannel === 'L' ? 0 : 1);
      const channel = buffer.getChannelData(clickIdx);
      const sr = buffer.sampleRate;
      const worker = await getClickAnalysisWorker();
      if (!worker) return analyzeClickChannelData(channel, sr);
      let copy;
      try { copy = channel.slice(); } catch (_) { return analyzeClickChannelData(channel, sr); }
      const id = ++clickWorkerReqId;
      const result = await new Promise((resolve) => {
        let settled = false;
        const settle = (value) => {
          if (settled) return;
          settled = true;
          clickWorkerPending.delete(id);
          resolve(value);
        };
        clickWorkerPending.set(id, {
          ok: (res) => settle(res),
          fail: () => settle(null)
        });
        // Watchdog: a stuck worker must never leave the deck in LOADING forever.
        setTimeout(() => {
          if (settled) return;
          clickWorkerPending.delete(id);
          failClickWorker('timeout');
          settle(null);
        }, 6000);
        try { worker.postMessage({ id, ch: copy, sr }, [copy.buffer]); }
        catch (_) { failClickWorker('postMessage'); settle(null); }
      });
      if (result) return result;
      // Worker failed → the AudioBuffer still holds the samples, so analyse the classic way.
      return analyzeClickChannelData(buffer.getChannelData(clickIdx), sr);
    }

    function updateRClickSyncBadge() {
      const badge = document.getElementById('rClickSyncBadge');
      if (!badge) return;
      const chTag = state.clickChannel === 'L' ? 'L-CLICK' : 'R-CLICK';
      badge.classList.remove('data', 'armed');
      if (!state.dataBuffer) {
        badge.textContent = `${chTag}: WAITING`;
        return;
      }
      const sync = state.detectedClickSync;
      if (sync && sync.found) {
        badge.classList.add('data');
        badge.textContent = `✓ ${chTag} SYNC · ${sync.bpm} BPM (${sync.clicks.length} BEATS)`;
      } else {
        badge.textContent = `${chTag}: NOT FOUND (MANUAL BPM)`;
      }
    }

    function getCurrentDataFileSec() {
      if (!state.dataBuffer) return 0;
      if (state.isDataPlaying && audioCtx) {
        const elapsedAudio = Math.max(0, audioCtx.currentTime - state.dataSourceStartTime);
        return Math.max(0, Math.min(state.dataBuffer.duration, state.dataFileStartSec + elapsedAudio * (state.dataSpeedRate || 1)));
      }
      const speedRate = getEffectiveDataSpeedRate();
      const { startSec } = getEffectiveTrimBounds();
      return Math.max(0, Math.min(state.dataBuffer.duration, startSec + (state.seekOffsetSec || 0) * speedRate));
    }

    function fileSecToAudioTime(targetFileSec) {
      const rate = state.dataSpeedRate || 1;
      return state.dataSourceStartTime + (targetFileSec - state.dataFileStartSec) / rate;
    }

    function findLastClickIndexAtOrBefore(clicks, fileSec) {
      let lo = 0, hi = clicks.length - 1, ans = -1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (clicks[mid] <= fileSec) { ans = mid; lo = mid + 1; }
        else hi = mid - 1;
      }
      return ans;
    }

    function computeEndOfFileHandoff() {
      const { startSec, endSec, spanSec } = getEffectiveTrimBounds();
      const sync = state.detectedClickSync;
      if (sync && sync.found && sync.clicks.length && state.dataBuffer) {
        const lastIdx = findLastClickIndexAtOrBefore(sync.clicks, endSec + 0.015);
        if (lastIdx >= 0) {
          const lastFileSec = sync.clicks[lastIdx];
          const step = sync.intervalSec;
          const k = Math.max(1, Math.ceil((endSec - lastFileSec - 0.015) / step));
          const handoffFileSec = lastFileSec + k * step;
          const handoffTime = fileSecToAudioTime(handoffFileSec);
          const firstInTrim = sync.clicks.findIndex((c) => c >= startSec - 0.015);
          const baseIdx = firstInTrim >= 0 ? firstInTrim : 0;
          const startBeat = Math.max(0, lastIdx - baseIdx + k) % state.beatsPerBar;
          return { handoffTime, startBeat };
        }
      }
      const rate = state.dataSpeedRate || getEffectiveDataSpeedRate();
      const unitScale = state.beatUnit === 8 ? 0.5 : (state.beatUnit === 2 ? 2.0 : (state.beatUnit === 16 ? 0.25 : 1.0));
      const dataEffBpm = Math.max(30, (state.songBpm || state.bpm || 120) * rate);
      const beatDur = (60.0 / dataEffBpm) * unitScale;
      const totalPlayable = Math.max(0.05, spanSec / rate);
      const totalBeats = Math.max(1, Math.ceil((totalPlayable - 0.015) / beatDur));
      const handoffFileSec = startSec + totalBeats * beatDur * rate;
      return { handoffTime: fileSecToAudioTime(handoffFileSec), startBeat: totalBeats % state.beatsPerBar };
    }

    function computeNextBarHandoffFromData() {
      const currentFileSec = getCurrentDataFileSec();
      const sync = state.detectedClickSync;
      if (sync && sync.found && sync.clicks.length) {
        const { startSec } = getEffectiveTrimBounds();
        const firstInTrim = sync.clicks.findIndex((c) => c >= startSec - 0.015);
        const baseOffset = firstInTrim >= 0 ? firstInTrim : 0;
        const idx = findLastClickIndexAtOrBefore(sync.clicks, currentFileSec + 0.015);
        const relIdx = Math.max(0, idx - baseOffset);
        const beatsInBar = state.beatsPerBar;
        const nextBarClickIdx = baseOffset + relIdx + (beatsInBar - (relIdx % beatsInBar));
        let targetFileSec;
        if (nextBarClickIdx < sync.clicks.length) {
          targetFileSec = sync.clicks[nextBarClickIdx];
        } else {
          const lastIdx = sync.clicks.length - 1;
          targetFileSec = sync.clicks[lastIdx] + (nextBarClickIdx - lastIdx) * sync.intervalSec;
        }
        return { handoffTime: fileSecToAudioTime(targetFileSec), startBeat: 0 };
      }
      const dataEffectiveBpm = Math.max(30, (state.songBpm || state.bpm) * getEffectiveDataSpeedRate());
      const unitScale = state.beatUnit === 8 ? 0.5 : (state.beatUnit === 2 ? 2.0 : (state.beatUnit === 16 ? 0.25 : 1.0));
      const barDur = (60 / dataEffectiveBpm) * unitScale * state.beatsPerBar;
      const elapsedNow = getCurrentElapsedSec();
      const nextBarIndex = Math.floor(elapsedNow / barDur) + 1;
      const nextBarTime = state.dataSourceStartTime + (nextBarIndex * barDur - (state.seekOffsetSec || 0));
      return { handoffTime: nextBarTime, startBeat: 0 };
    }

    async function preloadSongForDJDeck(songId, setlistIdx) {
      const song = await getSongByIdFromDB(songId);
      if (!song || !song.audioData) return null;
      const queueEntry = (setlistIdx >= 0 && state.setlistItems && state.setlistItems[setlistIdx]) ? state.setlistItems[setlistIdx] : null;
      await initAudioGraph();
      // The payload was just cloned out of IndexedDB; give it to the decoder instead of copying it.
      const decoded = await decodeAudio(audioCtx, song.audioData);
      const cachedAnalysis = readSongAnalysis(song);
      const detected = cachedAnalysis ? cachedAnalysis.clickSync : await analyzeRightChannelClicksAsync(decoded);
      const peaks = cachedAnalysis ? cachedAnalysis.peaks : computeWaveformPeaks(decoded);
      if (!cachedAnalysis) {
        try {
          song.analysis = buildSongAnalysis(detected, peaks);
          setTimeout(() => { saveSongMetaToDB(song).catch(() => {}); }, 1500);
        } catch (_) {}
      }
      const songBpm = detected.found ? detected.bpm : (song.songBpm || 120);
      const savedFileTrim = song.fileName ? await loadSettingFromDB(`trim_by_file::${song.fileName}`) : null;
      const needAutoTrim = (song.trimStartSec == null && savedFileTrim?.trimStartSec == null) || (song.trimEndSec == null && savedFileTrim?.trimEndSec == null);
      const autoTrim = needAutoTrim ? detectTightWaveformTrim(decoded) : null;
      const trimStartSec = song.trimStartSec ?? savedFileTrim?.trimStartSec ?? song.downbeatOffsetSec ?? autoTrim?.startSec ?? 0;
      const trimEndSec = song.trimEndSec ?? savedFileTrim?.trimEndSec ?? autoTrim?.endSec ?? Number(decoded.duration.toFixed(3));
      return {
        songId: song.id,
        setlistIdx,
        queueId: queueEntry ? queueEntry.queueId : null,
        title: song.title,
        fileName: song.fileName || song.title,
        buffer: decoded,
        waveformPeaks: peaks,
        detectedClickSync: detected,
        songBpm,
        downbeatOffsetSec: trimStartSec,
        trimStartSec,
        trimEndSec,
        pitchSemitones: (queueEntry && typeof queueEntry.pitchSemitones === 'number') ? queueEntry.pitchSemitones : (song.pitchSemitones ?? 0),
        speedBpm: (queueEntry && typeof queueEntry.speedBpm === 'number' && queueEntry.speedBpm > 0) ? queueEntry.speedBpm : null,
        dataGainL: song.dataGainL ?? 1.0,
        dataGainR: song.dataGainR ?? 1.0
      };
    }

    let preloadToken = 0;
    async function preloadNextAutoSong() {
      const token = ++preloadToken;
      if (!state.setlistItems.length) {
        state.preloadedNextSong = null;
        renderLiveQueuePanel();
        return;
      }
      const nextIdx = state.activeSetlistIndex + 1;
      if (nextIdx < 0 || nextIdx >= state.setlistItems.length) {
        state.preloadedNextSong = null;
        renderLiveQueuePanel();
        return;
      }
      const nextEntry = state.setlistItems[nextIdx];
      const sameEntry = state.preloadedNextSong && state.preloadedNextSong.songId === nextEntry.songId
        && (state.preloadedNextSong.queueId ? state.preloadedNextSong.queueId === nextEntry.queueId : state.preloadedNextSong.setlistIdx === nextIdx);
      if (sameEntry) {
        state.preloadedNextSong.setlistIdx = nextIdx;
        return;
      }
      try {
        // Defer heavy decode/analysis so it never competes with the scheduler right after a song starts
        await new Promise((r) => setTimeout(r, 1500));
        if (token !== preloadToken) return;
        const preloaded = await preloadSongForDJDeck(nextEntry.songId, nextIdx);
        if (token !== preloadToken) return;
        state.preloadedNextSong = preloaded;
        renderLiveQueuePanel();
      } catch (_) {}
    }

    // `consumePrevious` = the outgoing song reached its natural end (auto-chain), so its queue row
    // is consumed once the next song is running. Manual CUE/skip never consumes.
    function switchToPreloadedSongAt(scheduledTime, preloaded, consumePrevious = false) {
      if (!preloaded || !preloaded.buffer) return;
      // The queue may have been reordered/edited since this buffer was preloaded. Never start a
      // speculative buffer that no longer matches the entry it was prepared for.
      const preloadIdx = preloaded.queueId
        ? state.setlistItems.findIndex((i) => i.queueId === preloaded.queueId)
        : preloaded.setlistIdx;
      const preloadEntry = (preloadIdx >= 0 && state.setlistItems[preloadIdx]) ? state.setlistItems[preloadIdx] : null;
      if (!preloadEntry || preloadEntry.songId !== preloaded.songId) {
        state.preloadedNextSong = null;
        preloadNextAutoSong();
        return;
      }
      const finishedQueueId = consumePrevious
        ? ((state.activeSetlistIndex >= 0 && state.setlistItems[state.activeSetlistIndex]) ? state.setlistItems[state.activeSetlistIndex].queueId : state.currentQueueId)
        : null;
      if (state.dataSourceNode) {
        try { state.dataSourceNode.stop(scheduledTime); } catch (_) {}
        state.retiringDataSrc = state.dataSourceNode;
        state.dataSourceNode = null;
      }
      state.currentSongId = preloaded.songId;
      // No raw copy is kept for preloaded songs — SAVE SONG re-reads the payload from IndexedDB.
      state.currentAudioArrayBuffer = null;
      state.dataBuffer = preloaded.buffer;
      state.waveformPeaks = preloaded.waveformPeaks || computeWaveformPeaks(preloaded.buffer);
      state.detectedClickSync = preloaded.detectedClickSync;
      state.currentSongTitle = preloaded.title;
      state.currentFileName = preloaded.fileName;
      state.activeSetlistIndex = preloadIdx;
      state.currentQueueId = preloadEntry.queueId;
      state.songBpm = preloaded.songBpm;
      state.trimStartSec = preloaded.trimStartSec ?? preloaded.downbeatOffsetSec ?? 0;
      state.trimEndSec = preloaded.trimEndSec ?? Number(preloaded.buffer.duration.toFixed(2));
      state.downbeatOffsetSec = state.trimStartSec;
      state.dataSpeedBpmDelta = 0;
      state.dataGainL = preloaded.dataGainL;
      state.dataGainR = preloaded.dataGainR;
      state.seekOffsetSec = 0;
      state.currentBarNumber = 1;
      state.baseAnchorBpm = state.songBpm;
      state.queuedManualNextSong = null;
      state.preloadedNextSong = null;

      setBpm(state.songBpm, false);
      songTitleInput.value = state.currentSongTitle;
      document.getElementById('songBpmInput').value = state.songBpm;
      document.getElementById('offsetSecInput').value = state.downbeatOffsetSec;
      document.getElementById('dataGainLSlider').value = state.dataGainL;
      document.getElementById('dataGainRSlider').value = state.dataGainR;
      document.getElementById('dataGainLVal').textContent = `${Math.round(state.dataGainL * 100)}%`;
      document.getElementById('dataGainRVal').textContent = `${Math.round(state.dataGainR * 100)}%`;
      // Update UI & state for the incoming song without mutating the still-playing outgoing song's pitch/gain early
      state.pitchSemitones = Math.max(-12, Math.min(12, Math.round(preloaded.pitchSemitones || 0)));
      const preloadedSpeedBpm = (typeof preloaded.speedBpm === 'number' && preloaded.speedBpm > 0) ? preloaded.speedBpm : null;
      state.dataSpeedBpmDelta = preloadedSpeedBpm ? Math.max(-25, Math.min(25, Math.round(preloadedSpeedBpm - state.songBpm))) : 0;
      const pitchSel = document.getElementById('pitchSelect');
      if (pitchSel) pitchSel.value = String(state.pitchSemitones);
      populateDataSpeedDropdown();
      syncAllMixerSlidersUI();
      try { if (typeof window.__scSyncLevelsFromState === 'function') window.__scSyncLevelsFromState(null, true); } catch (_) {}
      updateRClickSyncBadge();
      document.getElementById('dataFileName').textContent = `${state.currentSongTitle} (${state.songBpm} BPM)`;
      document.getElementById('dataDurationLabel').textContent = `${preloaded.buffer.duration.toFixed(1)}s`;

      launchDataBufferAt(scheduledTime, 0);
      if (audioCtx && dataGainNodeL && dataGainNodeR) {
        dataGainNodeL.gain.setValueAtTime(state.dataGainL, scheduledTime);
        dataGainNodeR.gain.setValueAtTime(state.dataGainR, scheduledTime);
      } else {
        applyDataGains();
      }
      renderSetlistQueueList();
      transitionStatusEl.textContent = `DJ MIX → ${state.currentSongTitle}`;
      preloadNextAutoSong();
      // The outgoing song finished on its own: take it out of the queue now that the next one runs.
      if (finishedQueueId) removeFinishedQueueEntry(finishedQueueId).catch(() => {});
    }

    let manualQueueToken = 0;
    async function queueSongForNextBar(setlistIdx) {
      const entry = state.setlistItems[setlistIdx];
      if (!entry) return;
      if (state.isDataPlaying) {
        const token = ++manualQueueToken;
        const preloaded = (state.preloadedNextSong && state.preloadedNextSong.songId === entry.songId && state.preloadedNextSong.setlistIdx === setlistIdx)
          ? state.preloadedNextSong
          : await preloadSongForDJDeck(entry.songId, setlistIdx);
        if (token !== manualQueueToken || !state.isDataPlaying) return;
        if (!preloaded) return notify(`"${entry.title}" has no local audio file`);
        preloaded.queueId = entry.queueId;
        state.queuedManualNextSong = preloaded;
        state.exitToLiveNextBar = false;
        transitionStatusEl.textContent = `CUE → ${entry.title} (BEAT 1)`;
        renderLiveQueuePanel();
        updateModeBadge();
      } else {
        await recallSongById(entry.songId, setlistIdx, state.isRunning);
      }
    }

    // A song that reached its natural end leaves the queue (played = consumed). A song the user
    // paused / stopped / CUE'd mid-way is NEVER consumed — it stays exactly where it was.
    async function removeFinishedQueueEntry(finishedQueueId, finishedSongId = null, finishedIdxHint = -1) {
      let idx = finishedQueueId ? state.setlistItems.findIndex((i) => i.queueId === finishedQueueId) : -1;
      if (idx < 0 && finishedSongId) {
        // Only trust the deck's own row. Searching the whole queue by songId could consume an
        // unrelated row that happens to hold the same song after a manual delete/re-add.
        const atActive = state.activeSetlistIndex;
        if (atActive >= 0 && state.setlistItems[atActive] && state.setlistItems[atActive].songId === finishedSongId) idx = atActive;
      }
      if (idx < 0) {
        // Nothing to consume (already removed) — still report the row after the finished one.
        const after = finishedIdxHint >= 0 ? finishedIdxHint : state.activeSetlistIndex;
        const fallbackIdx = (after >= 0 && after + 1 < state.setlistItems.length) ? after + 1 : -1;
        if (fallbackIdx < 0) return null;
        const fb = state.setlistItems[fallbackIdx];
        return fb ? { songId: fb.songId, queueId: fb.queueId, index: fallbackIdx } : null;
      }
      const entry = state.setlistItems[idx];
      const nextEntry = state.setlistItems[idx + 1] || null;
      // Optimistic in-memory removal so the list reacts instantly, then persist.
      state.setlistItems.splice(idx, 1);
      try { await removeSetlistItemFromDB(entry.queueId); } catch (_) {}
      try { await reorderSetlistInDB(state.setlistItems); } catch (_) {}
      if (state.currentQueueId === entry.queueId) state.currentQueueId = null;
      if (state.queuedManualNextSong && state.queuedManualNextSong.queueId === entry.queueId) state.queuedManualNextSong = null;
      if (state.preloadedNextSong && state.preloadedNextSong.queueId === entry.queueId) {
        state.preloadedNextSong = null;
        preloadToken++;
      }
      state.activeSetlistIndex = state.currentQueueId ? state.setlistItems.findIndex((i) => i.queueId === state.currentQueueId) : -1;
      reconcileQueuedCue();
      renderSetlistQueueList();
      if (!nextEntry) return null;
      const ni = state.setlistItems.findIndex((i) => i.queueId === nextEntry.queueId);
      if (ni < 0) return null;
      return { songId: nextEntry.songId, queueId: nextEntry.queueId, index: ni };
    }

    // The scheduler and src.onended can both observe the same end of track; make sure one song
    // end can never consume two queue rows / trigger two loads.
    let lastEndAdvanceKey = '';
    let lastEndAdvanceTs = 0;

    async function advanceDeckAfterSongEnd(finishedIdx) {
      state.deckAutoAdvanced = false;
      const finishedEntry = (finishedIdx >= 0 && state.setlistItems[finishedIdx]) ? state.setlistItems[finishedIdx] : null;
      const finishedQueueId = finishedEntry ? finishedEntry.queueId : state.currentQueueId;
      const finishedSongId = finishedEntry ? finishedEntry.songId : state.currentSongId;
      const advanceKey = `${finishedQueueId || ''}|${finishedSongId || ''}|${finishedIdx}`;
      const nowTs = Date.now();
      if (advanceKey === lastEndAdvanceKey && nowTs - lastEndAdvanceTs < 5000) return;
      lastEndAdvanceKey = advanceKey;
      lastEndAdvanceTs = nowTs;
      clearFinishedDataDeck();
      const nextInfo = await removeFinishedQueueEntry(finishedQueueId, finishedSongId, finishedIdx);
      if (!nextInfo || !nextInfo.songId) return;
      const ok = await recallSongById(nextInfo.songId, nextInfo.index, false, true);
      if (!ok) return;
      state.deckAutoAdvanced = true;
      updateDataProgressMeter();
      renderLiveQueuePanel();
      updateToggleButton();
    }

    function handoffDataToMetronomeAt(handoffTime, startBeat = 0, isEndOfTrack = false) {
      const finishedIdx = state.activeSetlistIndex;
      state.isDataPlaying = false;
      state.exitToLiveNextBar = false;
      state.seekOffsetSec = 0;
      state.dataSourceNode = null;
      state.dataPitchNodeL = null;
      state.dataPitchNodeR = null;
      state.dataDelayR = null;
      state.dataSplitterNode = null;
      state.currentBeat = startBeat % state.beatsPerBar;
      state.currentSubStep = 0;
      state.seqStepIndex = (state.currentBeat * getActivePercGrid().stepsPerBeat) % Math.max(1, getPercTotalSteps());
      state.nextNoteTime = handoffTime;
      state.nextSeqStepTime = handoffTime;
      applyClickGains(handoffTime);
      applyPercGains(handoffTime);
      updateDataProgressMeter();
      updateModeBadge();
      transitionStatusEl.textContent = state.detectedClickSync?.found ? 'SYNCED R-CLICK → METRO' : 'DATA → METRO HANDOFF';
      if (isEndOfTrack) {
        // The track played to the end: consume it from the queue and lift the next song on deck.
        advanceDeckAfterSongEnd(finishedIdx).catch(() => {});
      }
    }

    // ===== PITCH-PRESERVING TIME-STRETCH (WSOLA, runs in a Web Worker) =====
    // Changing SPEED must not change the pitch. Resampling + granular pitch correction sounds wobbly,
    // so for any speed != 1x we pre-render a time-stretched copy (music L = WSOLA, click R = resampled)
    // and play it at playbackRate 1. KEY shifting is then independent of SPEED.
    const STRETCH_WORKER_CODE = `
      function wsola(x, s, outLen) {
        const WIN = 2048, HS = 1024, TOL = 300, STEP = 2, DEC = 4;
        const w = new Float32Array(WIN);
        for (let i = 0; i < WIN; i++) w[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / WIN);
        const y = new Float32Array(outLen + WIN);
        const maxPos = x.length - WIN;
        if (maxPos <= 0) {
          y.set(x.subarray(0, Math.min(x.length, outLen)));
          return y.subarray(0, outLen);
        }
        let prev = 0;
        for (let k = 0; ; k++) {
          const outPos = k * HS;
          if (outPos >= outLen) break;
          let pos = 0;
          if (k > 0) {
            const ideal = Math.round(k * HS * s);
            const ref = prev + HS;
            if (ideal > maxPos) break;
            if (ref + HS > x.length) {
              pos = Math.max(0, Math.min(maxPos, ideal));
            } else {
              let best = Infinity;
              pos = Math.max(0, Math.min(maxPos, ideal));
              for (let off = 0; off <= TOL; off += STEP) {
                for (let sg = 0; sg < 2; sg++) {
                  if (off === 0 && sg === 1) continue;
                  const c = ideal + (sg === 0 ? off : -off);
                  if (c < 0 || c > maxPos) continue;
                  let d = 0;
                  for (let i = 0; i < HS; i += DEC) { const t = x[c + i] - x[ref + i]; d += t * t; if (d >= best) break; }
                  if (d < best) { best = d; pos = c; }
                }
              }
            }
          }
          for (let i = 0; i < WIN; i++) {
            const wt = (k === 0 && i < HS) ? 1 : w[i];
            y[outPos + i] += x[pos + i] * wt;
          }
          prev = pos;
        }
        return y.subarray(0, outLen);
      }
      self.onmessage = (e) => {
        const L = e.data.L, R = e.data.R, s = e.data.s;
        const outLen = Math.max(1, Math.floor(L.length / s));
        const yL = wsola(L, s, outLen);
        let yR = null;
        if (R) {
          yR = new Float32Array(outLen);
          const n = R.length;
          for (let i = 0; i < outLen; i++) {
            const p = i * s, i0 = Math.floor(p), f = p - i0;
            const a = R[i0 < n ? i0 : n - 1], b = R[i0 + 1 < n ? i0 + 1 : n - 1];
            yR[i] = a + (b - a) * f;
          }
        }
        const tr = [yL.buffer];
        if (yR) tr.push(yR.buffer);
        self.postMessage({ L: yL, R: yR }, tr);
      };
    `;
    let stretchWorkerUrl = null;
    const stretchState = { buf: null, rate: 0, out: null, pending: null, pendingBuf: null, pendingRate: 0 };

    function needsStretch(rate) { return Math.abs(rate - 1) >= 0.0005; }

    function getReadyStretch(buf, rate) {
      return (stretchState.buf === buf && Math.abs(stretchState.rate - rate) < 1e-6) ? stretchState.out : null;
    }

    let stretchRequestId = 0;
    let activeStretchWorker = null;

    function requestStretch(buf, rate) {
      if (!buf || !audioCtx || !needsStretch(rate)) return Promise.resolve(null);
      const ready = getReadyStretch(buf, rate);
      if (ready) return Promise.resolve(ready);
      if (stretchState.pending && stretchState.pendingBuf === buf && Math.abs(stretchState.pendingRate - rate) < 1e-6) {
        return stretchState.pending;
      }
      if (activeStretchWorker) {
        try { activeStretchWorker.terminate(); } catch (_) {}
        activeStretchWorker = null;
        // Settle any superseded in-flight request so its caller is never left hanging forever
        if (stretchState.pendingResolve) {
          const pend = stretchState.pendingResolve;
          stretchState.pendingResolve = null;
          stretchState.pending = null;
          stretchState.pendingBuf = null;
          stretchState.pendingRate = 0;
          pend(null);
        }
      }
      const reqId = ++stretchRequestId;
      stretchState.pendingBuf = buf;
      stretchState.pendingRate = rate;
      transitionStatusEl.textContent = 'TIME-STRETCH…';
      const p = new Promise((resolve) => {
        stretchState.pendingResolve = resolve;
        try {
          if (!stretchWorkerUrl) {
            stretchWorkerUrl = URL.createObjectURL(new Blob([STRETCH_WORKER_CODE], { type: 'application/javascript' }));
          }
          const worker = new Worker(stretchWorkerUrl);
          activeStretchWorker = worker;
          const L = buf.getChannelData(0).slice();
          const R = buf.numberOfChannels > 1 ? buf.getChannelData(1).slice() : null;
          worker.onmessage = (e) => {
            if (activeStretchWorker === worker) activeStretchWorker = null;
            worker.terminate();
            if (reqId !== stretchRequestId) return resolve(null);
            try {
              const oL = e.data.L, oR = e.data.R;
              const out = audioCtx.createBuffer(oR ? 2 : 1, oL.length, buf.sampleRate);
              out.copyToChannel(oL, 0);
              if (oR) out.copyToChannel(oR, 1);
              resolve(out);
            } catch (_) { resolve(null); }
          };
          worker.onerror = () => {
            if (activeStretchWorker === worker) activeStretchWorker = null;
            worker.terminate();
            resolve(null);
          };
          worker.postMessage({ L, R, s: rate }, R ? [L.buffer, R.buffer] : [L.buffer]);
        } catch (_) { resolve(null); }
      }).then((out) => {
        stretchState.pendingResolve = null;
        if (reqId !== stretchRequestId) return null;
        stretchState.pending = null;
        stretchState.pendingBuf = null;
        if (!out) {
          notify('TIME-STRETCH ไม่สำเร็จ — ใช้โหมดปรับความเร็วแบบเดิม', 5000);
          return null;
        }
        if (state.dataBuffer !== buf) return null;
        stretchState.buf = buf; stretchState.rate = rate; stretchState.out = out;
        transitionStatusEl.textContent = 'TIME-STRETCH READY';
        // Playing on the fallback path meanwhile? Swap to the clean stretched audio at the same position.
        if (state.isDataPlaying && state.dataBuffer === buf && !state.dataStretchMode
            && Math.abs(getEffectiveDataSpeedRate() - rate) < 1e-6) {
          relaunchDataAfterTrimChange();
        }
        return out;
      });
      stretchState.pending = p;
      return p;
    }

    function launchDataBufferAt(scheduledTime, elapsedOffsetSec = 0) {
      if (!audioCtx || !state.dataBuffer) return;

      // Retire the old voice at the scheduled time (not instantly) so DJ transitions never cut early
      const oldSrc = state.dataSourceNode || state.retiringDataSrc;
      const oldSplitter = state.dataSplitterNode;
      const oldPitchL = state.dataPitchNodeL;
      const oldPitchR = state.dataPitchNodeR;
      const oldDelayR = state.dataDelayR;
      const oldGain = state.dataSourceGain;
      state.retiringDataSrc = null;
      state.dataSourceNode = null; state.dataSplitterNode = null; state.dataPitchNodeL = null; state.dataPitchNodeR = null; state.dataDelayR = null; state.dataSourceGain = null;
      {
        const nowT = audioCtx.currentTime;
        const future = scheduledTime > nowT + 0.02;
        if (oldSrc) {
          oldSrc.onended = null;
          try { if (future) oldSrc.stop(scheduledTime); else oldSrc.stop(); } catch (_) {}
        }
        if (oldSrc || oldSplitter || oldPitchL || oldPitchR || oldDelayR || oldGain) {
          setTimeout(() => {
            [oldSrc, oldSplitter, oldPitchL, oldPitchR, oldDelayR, oldGain].forEach((n) => { try { if (n) n.disconnect(); } catch (_) {} });
          }, Math.max(0, scheduledTime - nowT) * 1000 + 150);
        }
      }

      const splitter = audioCtx.createChannelSplitter(2);
      state.dataSplitterNode = splitter;
      const src = audioCtx.createBufferSource();
      if (stretchState.buf && stretchState.buf !== state.dataBuffer) { stretchState.buf = null; stretchState.out = null; }
      const speedRate = getEffectiveDataSpeedRate();
      let playBuf = state.dataBuffer;
      let stretchMode = false;
      if (!needsStretch(speedRate)) {
        stretchMode = true; // 1x: original audio, no resampling
      } else {
        const ready = getReadyStretch(state.dataBuffer, speedRate);
        if (ready) { playBuf = ready; stretchMode = true; }
        else requestStretch(state.dataBuffer, speedRate); // fallback path plays until the clean copy is ready
      }
      state.dataStretchMode = stretchMode;
      src.buffer = playBuf;
      src.playbackRate.setValueAtTime(stretchMode ? 1 : speedRate, scheduledTime);

      const { startSec, endSec, spanSec } = getEffectiveTrimBounds();
      const totalPlayableSec = Math.max(0.05, spanSec / speedRate);
      const clampedElapsed = Math.max(0, Math.min(elapsedOffsetSec || 0, totalPlayableSec - 0.05));
      const fileStartSec = Math.min(endSec - 0.02, startSec + clampedElapsed * speedRate);
      const remainingFileSec = Math.max(0.02, endSec - fileStartSec);
      const remainingPlayableSec = remainingFileSec / speedRate;

      const srcGain = audioCtx.createGain();
      state.dataSourceGain = srcGain;
      src.connect(srcGain);
      srcGain.connect(splitter);
      const pitchRatio = getEffectiveWorkletPitchRatio();
      let pitchL = null;
      let pitchR = null;
      let delayR = null;

      const needsWorklet = pitchWorkletReady && Math.abs(pitchRatio - 1.0) >= 0.0005;
      if (needsWorklet) {
        const musicCh = isClickOnLeft() ? 1 : 0;
        const clickCh = isClickOnLeft() ? 0 : 1;
        const musicNode = getDataMusicNode();
        const clickNode = getDataClickNode();
        pitchL = new AudioWorkletNode(audioCtx, 'dual-grain-pitch-shifter', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
        pitchL.parameters.get('pitchRatio').setValueAtTime(pitchRatio, scheduledTime);
        splitter.connect(pitchL, musicCh);
        pitchL.connect(musicNode);
        // Stereo Backing Track (Music + Click): keep Click sharp, but delay-compensate
        // so it stays phase-aligned with the pitch-shifted music (granular shifter adds ~25ms)
        delayR = audioCtx.createDelay(0.2);
        delayR.delayTime.setValueAtTime(getWorkletLatencySec(pitchRatio), scheduledTime);
        splitter.connect(delayR, clickCh);
        delayR.connect(clickNode);
        state.dataPitchNodeL = pitchL; state.dataPitchNodeR = null; state.dataDelayR = delayR;
      } else {
        const musicCh = isClickOnLeft() ? 1 : 0;
        const clickCh = isClickOnLeft() ? 0 : 1;
        splitter.connect(getDataMusicNode(), musicCh);
        splitter.connect(getDataClickNode(), clickCh);
        state.dataPitchNodeL = null; state.dataPitchNodeR = null; state.dataDelayR = null;
      }

      src.onended = () => {
        try { src.disconnect(); } catch (_) {}
        try { srcGain.disconnect(); } catch (_) {}
        try { splitter.disconnect(); } catch (_) {}
        if (pitchL) { try { pitchL.disconnect(); } catch (_) {} }
        if (pitchR) { try { pitchR.disconnect(); } catch (_) {} }
        if (delayR) { try { delayR.disconnect(); } catch (_) {} }
        if (state.dataSourceNode === src) {
          // src ended on its own (a manual stop clears state.dataSourceNode first), so this is a
          // natural song end: the queue row is consumed on both branches below.
          if (state.isRunning && audioCtx && state.autoHandoff) {
            const eof = computeEndOfFileHandoff();
            handoffDataToMetronomeAt(Math.max(audioCtx.currentTime + 0.005, eof.handoffTime), eof.startBeat, true);
          } else {
            const finishedIdx = state.activeSetlistIndex;
            stopMasterClock();
            advanceDeckAfterSongEnd(finishedIdx).catch(() => {});
          }
        }
      };

      if (stretchMode && needsStretch(speedRate)) {
        // Stretched buffer lives on the real-time axis: file seconds / speed
        src.start(scheduledTime, fileStartSec / speedRate, remainingFileSec / speedRate);
      } else {
        src.start(scheduledTime, fileStartSec, remainingFileSec);
      }
      if (perfOpen.has('play')) {
        perfEnd('play', { mode: 'start', sched: Math.round((scheduledTime - audioCtx.currentTime) * 1000) });
      }
      state.dataSourceNode = src;
      state.seekOffsetSec = clampedElapsed;
      state.dataFileStartSec = fileStartSec;
      state.dataSpeedRate = speedRate;
      state.dataSourceStartTime = scheduledTime;
      state.dataPlayableDurationSec = remainingPlayableSec;
      state.dataSourceEndTime = scheduledTime + remainingPlayableSec;
      state.isDataPlaying = true;
      if (state.deferredSongBpm) { state.deferredSongBpm = false; if (state.expressionMode === 'none') setBpm(Math.max(30, Math.min(280, (state.songBpm || 120) + (state.dataSpeedBpmDelta || 0))), false); }
      setPercPlaying(false); // data never hands back to a self-starting percussion
      state.armDataNextBar = false;
      state.exitToLiveNextBar = false;
      uiQueue.length = 0;
      seqUiQueue.length = 0;
      clearBeatLights();
      highlightSequencerStep(-1);
      applyClickGains(scheduledTime);
      applyPercGains(scheduledTime);
      updateModeBadge();
    }

    function startDataTrackAtDownbeat(scheduledTime) {
      if (!audioCtx || !state.dataBuffer) { state.armDataNextBar = false; updateModeBadge(); return; }
      launchDataBufferAt(scheduledTime, state.seekOffsetSec || 0);
    }

    let activeWaveformDrag = null;

    function getPointerFileSec(e) {
      const rect = document.getElementById('dataProgressTrack').getBoundingClientRect();
      const clientX = e.touches ? e.touches[0].clientX : e.clientX;
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      return { ratio, fileSec: ratio * (state.dataBuffer?.duration || 0), pxX: clientX - rect.left, width: rect.width };
    }

    const dataProgressTrackEl = document.getElementById('dataProgressTrack');
    let lastWaveformTapTs = 0;
    let lastWaveformTapX = 0;
    let lastTrimOpenTs = 0;

    dataProgressTrackEl.addEventListener('pointerdown', async (e) => {
      const nowTs = performance.now();
      const rect = dataProgressTrackEl.getBoundingClientRect();
      const pxX = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
      if (!state.dataBuffer) {
        if ((nowTs - lastWaveformTapTs) < 340 && Math.abs(pxX - lastWaveformTapX) < 36) {
          lastWaveformTapTs = 0;
          if (nowTs - lastTrimOpenTs > 400) {
            lastTrimOpenTs = nowTs;
            setTrackEditOpen();
          }
          return;
        }
        lastWaveformTapTs = nowTs;
        lastWaveformTapX = pxX;
        return;
      }
      const { fileSec, width } = getPointerFileSec(e);
      const dur = state.dataBuffer.duration;
      const { startSec, endSec } = getEffectiveTrimBounds();
      const inPx = (startSec / dur) * width;
      const outPx = (endSec / dur) * width;
      const nearHandle = Math.abs(pxX - inPx) <= 18 || Math.abs(pxX - outPx) <= 18;

      if (!nearHandle && (nowTs - lastWaveformTapTs) < 340 && Math.abs(pxX - lastWaveformTapX) < 36) {
        lastWaveformTapTs = 0;
        activeWaveformDrag = null;
        if (nowTs - lastTrimOpenTs > 400) {
          lastTrimOpenTs = nowTs;
          const isOpen = setTrackEditOpen();
          notify(isOpen ? 'เปิดโหมดแก้ไขเพลงแล้ว (แตะ 2 ครั้งที่คลื่นเสียงอีกครั้งเพื่อปิด)' : 'ปิดโหมดแก้ไขเพลงแล้ว', 1800);
        }
        return;
      }
      lastWaveformTapTs = nowTs;
      lastWaveformTapX = pxX;

      dataProgressTrackEl.setPointerCapture(e.pointerId);

      if (Math.abs(pxX - inPx) <= 18) {
        activeWaveformDrag = 'in';
        return;
      }
      if (Math.abs(pxX - outPx) <= 18) {
        activeWaveformDrag = 'out';
        return;
      }

      activeWaveformDrag = 'seek';
      const clampedFileSec = Math.max(startSec, Math.min(endSec - 0.05, fileSec));
      const speedRate = getEffectiveDataSpeedRate();
      const targetElapsedSec = Math.max(0, (clampedFileSec - startSec) / speedRate);

      if (state.isDataPlaying && audioCtx) {
        await initAudioGraph();
        await ensureAudioRunning();
        if (state.isDataPlaying && state.dataBuffer) {
          launchDataBufferAt(audioCtx.currentTime, targetElapsedSec);
        }
      } else {
        state.seekOffsetSec = targetElapsedSec;
      }
      updateDataProgressMeter();
    });

    dataProgressTrackEl.addEventListener('pointermove', (e) => {
      if (!state.dataBuffer || !activeWaveformDrag || activeWaveformDrag === 'seek') return;
      const dur = state.dataBuffer.duration;
      const { startSec, endSec } = getEffectiveTrimBounds();
      const { fileSec } = getPointerFileSec(e);
      if (activeWaveformDrag === 'in') {
        const nextIn = Math.max(0, Math.min(fileSec, endSec - 0.2));
        state.trimStartSec = Number(nextIn.toFixed(2));
        state.downbeatOffsetSec = state.trimStartSec;
        document.getElementById('offsetSecInput').value = state.trimStartSec.toFixed(3);
      } else if (activeWaveformDrag === 'out') {
        const nextOut = Math.max(startSec + 0.2, Math.min(fileSec, dur));
        state.trimEndSec = Number(nextOut.toFixed(2));
      }
      updateDataProgressMeter();
    });

    dataProgressTrackEl.addEventListener('pointerup', () => {
      if ((activeWaveformDrag === 'in' || activeWaveformDrag === 'out') && state.isDataPlaying && audioCtx) {
        const { startSec, endSec } = getEffectiveTrimBounds();
        const curFileSec = Math.max(startSec, Math.min(endSec - 0.05, getCurrentDataFileSec()));
        const speedRate = getEffectiveDataSpeedRate();
        launchDataBufferAt(audioCtx.currentTime, Math.max(0, (curFileSec - startSec) / speedRate));
      }
      activeWaveformDrag = null;
    });

    dataProgressTrackEl.addEventListener('pointercancel', () => { activeWaveformDrag = null; });

    window.addEventListener('resize', drawWaveformCanvas);

    document.getElementById('setTrimInBtn').addEventListener('click', () => {
      if (!state.dataBuffer) return;
      const { endSec } = getEffectiveTrimBounds();
      const cur = Math.max(0, Math.min(getCurrentDataFileSec(), endSec - 0.2));
      state.trimStartSec = Number(cur.toFixed(3));
      state.downbeatOffsetSec = state.trimStartSec;
      state.seekOffsetSec = 0;
      document.getElementById('offsetSecInput').value = state.trimStartSec.toFixed(3);
      relaunchDataAfterTrimChange();
      updateDataProgressMeter();
      autoSaveLoadedSongMeta();
    });

    document.getElementById('setTrimOutBtn').addEventListener('click', () => {
      if (!state.dataBuffer) return;
      const { startSec } = getEffectiveTrimBounds();
      const cur = Math.max(startSec + 0.2, Math.min(getCurrentDataFileSec(), state.dataBuffer.duration));
      state.trimEndSec = Number(cur.toFixed(3));
      relaunchDataAfterTrimChange();
      updateDataProgressMeter();
      autoSaveLoadedSongMeta();
    });

    // After the trim window changes while data is playing, restart from the same position inside the new window
    function relaunchDataAfterTrimChange() {
      if (!state.isDataPlaying || !audioCtx) return;
      const { startSec, endSec } = getEffectiveTrimBounds();
      const cur = Math.max(startSec, Math.min(endSec - 0.05, getCurrentDataFileSec()));
      launchDataBufferAt(audioCtx.currentTime, Math.max(0, (cur - startSec) / getEffectiveDataSpeedRate()));
    }

    function applyAutoTrimToCurrentTrack(reRenderModal = false) {
      if (!state.dataBuffer) return;
      const autoTrim = detectTightWaveformTrim(state.dataBuffer);
      state.trimStartSec = autoTrim.startSec;
      state.trimEndSec = autoTrim.endSec;
      state.downbeatOffsetSec = state.trimStartSec;
      if (state.isDataPlaying) {
        relaunchDataAfterTrimChange();
      } else {
        state.seekOffsetSec = 0;
      }
      document.getElementById('offsetSecInput').value = state.trimStartSec.toFixed(3);
      updateDataProgressMeter();
      if (reRenderModal) renderTrimEditorCanvases();
      autoSaveLoadedSongMeta();
      transitionStatusEl.textContent = `AUTO-TRIMMED (${formatClockTime(state.trimStartSec)}–${formatClockTime(state.trimEndSec)})`;
    }

    document.getElementById('autoTrimBtn').addEventListener('click', async () => {
      if (!state.dataBuffer) return notify('กรุณาโหลดเพลงก่อนครับ');
      applyAutoTrimToCurrentTrack(true);
      await persistCurrentTrim();
    });

    const quickAutoTrimSaveBtnEl = document.getElementById('quickAutoTrimSaveBtn');
    if (quickAutoTrimSaveBtnEl) {
      quickAutoTrimSaveBtnEl.addEventListener('click', async () => {
        if (!state.dataBuffer) return notify('กรุณาโหลดเพลงก่อนครับ');
        applyAutoTrimToCurrentTrack(true);
        await persistCurrentTrim();
      });
    }

    document.getElementById('resetTrimBtn').addEventListener('click', () => {
      if (!state.dataBuffer) return;
      state.trimStartSec = 0;
      state.trimEndSec = Number(state.dataBuffer.duration.toFixed(3));
      state.downbeatOffsetSec = 0;
      if (state.isDataPlaying) {
        relaunchDataAfterTrimChange();
      } else {
        state.seekOffsetSec = 0;
      }
      document.getElementById('offsetSecInput').value = '0.000';
      updateDataProgressMeter();
      autoSaveLoadedSongMeta();
    });

    async function persistCurrentTrim() {
      if (!state.dataBuffer) return notify('Please load a track first.');
      const { startSec, endSec } = getEffectiveTrimBounds();
      state.trimStartSec = Number(startSec.toFixed(3));
      state.trimEndSec = Number(endSec.toFixed(3));
      state.downbeatOffsetSec = state.trimStartSec;

      if (state.currentFileName) {
        await saveSettingToDB(`trim_by_file::${state.currentFileName}`, {
          trimStartSec: state.trimStartSec,
          trimEndSec: state.trimEndSec,
          songBpm: state.songBpm
        });
      }

      if (state.currentSongId) {
        const existing = await getSongMetaByIdFromDB(state.currentSongId);
        if (existing) {
          existing.trimStartSec = state.trimStartSec;
          existing.trimEndSec = state.trimEndSec;
          existing.downbeatOffsetSec = state.trimStartSec;
          await saveSongMetaToDB(existing);
        }
      }
      transitionStatusEl.textContent = `TRIM SAVED (${formatClockTime(state.trimStartSec)}–${formatClockTime(state.trimEndSec)})`;
    }

    document.getElementById('saveTrimBtn').addEventListener('click', persistCurrentTrim);

    // ===== FULL-SCREEN PRECISION STEREO TRIM EDITOR =====
    const trimModalBackdrop = document.getElementById('trimModalBackdrop');
    const trimOverviewWrap = document.getElementById('trimOverviewWrap');
    const trimOverviewCanvas = document.getElementById('trimOverviewCanvas');
    const trimZoomWrap = document.getElementById('trimZoomWrap');
    const trimZoomCanvas = document.getElementById('trimZoomCanvas');

    const trimView = {
      isOpen: false,
      viewStartSec: 0,
      viewEndSec: 10,
      dragMode: null,
      panAnchorX: 0,
      panAnchorStart: 0,
      panAnchorEnd: 0,
      auditionSrc: null
    };

    function formatMillisTime(sec) {
      const clamped = Math.max(0, Number.isFinite(sec) ? sec : 0);
      const mins = Math.floor(clamped / 60);
      const rem = clamped - mins * 60;
      const wholeSec = Math.floor(rem);
      const ms = Math.floor((rem - wholeSec) * 1000);
      return `${String(mins).padStart(2, '0')}:${String(wholeSec).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
    }

    let trimAuditionToken = 0;
    function stopTrimAudition() {
      trimAuditionToken += 1;
      if (trimView.auditionSrc) {
        try { trimView.auditionSrc.stop(); } catch (_) {}
        try { trimView.auditionSrc.disconnect(); } catch (_) {}
        trimView.auditionSrc = null;
      }
      if (trimView.auditionSplitter) {
        try { trimView.auditionSplitter.disconnect(); } catch (_) {}
        trimView.auditionSplitter = null;
      }
    }

    async function auditionTrimRange(startFileSec, durationSec) {
      if (!state.dataBuffer) return;
      if (state.isDataPlaying) { notify('กด STOP DATA ก่อนทดสอบ TRIM'); return; }
      stopTrimAudition();
      const myToken = trimAuditionToken;
      await initAudioGraph();
      await ensureAudioRunning();
      if (myToken !== trimAuditionToken || state.isDataPlaying || !state.dataBuffer) return;
      const src = audioCtx.createBufferSource();
      src.buffer = state.dataBuffer;
      const splitter = audioCtx.createChannelSplitter(2);
      src.connect(splitter);
      splitter.connect(dataGainNodeL, 0);
      splitter.connect(dataGainNodeR, state.dataBuffer.numberOfChannels > 1 ? 1 : 0);
      const safeStart = Math.max(0, Math.min(startFileSec, state.dataBuffer.duration - 0.05));
      const safeDur = Math.max(0.05, Math.min(durationSec, state.dataBuffer.duration - safeStart));
      src.onended = () => {
        if (trimView.auditionSrc === src) trimView.auditionSrc = null;
        if (trimView.auditionSplitter === splitter) trimView.auditionSplitter = null;
        try { src.disconnect(); } catch (_) {}
        try { splitter.disconnect(); } catch (_) {}
      };
      trimView.auditionSrc = src;
      trimView.auditionSplitter = splitter;
      src.start(audioCtx.currentTime, safeStart, safeDur);
    }

    function clampTrimViewport() {
      if (!state.dataBuffer) return;
      const dur = state.dataBuffer.duration;
      let span = Math.max(0.35, Math.min(dur, trimView.viewEndSec - trimView.viewStartSec));
      let s = Math.max(0, Math.min(trimView.viewStartSec, dur - span));
      trimView.viewStartSec = s;
      trimView.viewEndSec = s + span;
    }

    function focusTrimAround(centerSec, windowSpanSec = 4.0) {
      if (!state.dataBuffer) return;
      const dur = state.dataBuffer.duration;
      const span = Math.min(dur, Math.max(0.5, windowSpanSec));
      trimView.viewStartSec = Math.max(0, Math.min(centerSec - span / 2, dur - span));
      trimView.viewEndSec = trimView.viewStartSec + span;
      renderTrimEditorCanvases();
    }

    function zoomTrimByFactor(factor, anchorRatio = 0.5) {
      if (!state.dataBuffer) return;
      const dur = state.dataBuffer.duration;
      const oldSpan = trimView.viewEndSec - trimView.viewStartSec;
      const anchorSec = trimView.viewStartSec + oldSpan * anchorRatio;
      const newSpan = Math.max(0.35, Math.min(dur, oldSpan * factor));
      trimView.viewStartSec = anchorSec - newSpan * anchorRatio;
      trimView.viewEndSec = trimView.viewStartSec + newSpan;
      clampTrimViewport();
      renderTrimEditorCanvases();
    }

    function renderTrimOverviewCanvas() {
      if (!state.dataBuffer || !state.waveformPeaks) return;
      const rect = trimOverviewCanvas.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.floor(rect.width * dpr);
      const h = Math.floor(rect.height * dpr);
      if (trimOverviewCanvas.width !== w || trimOverviewCanvas.height !== h) {
        trimOverviewCanvas.width = w;
        trimOverviewCanvas.height = h;
      }
      const ctx = trimOverviewCanvas.getContext('2d');
      ctx.clearRect(0, 0, w, h);

      const dur = state.dataBuffer.duration;
      const { startSec, endSec } = getEffectiveTrimBounds();
      const leftPeaks = state.waveformPeaks.left;
      const rightPeaks = state.waveformPeaks.right;
      const barW = w / leftPeaks.length;
      const midY = h / 2;

      for (let i = 0; i < leftPeaks.length; i++) {
        const x = i * barW;
        const ampL = Math.max(0.04, leftPeaks[i]) * (h * 0.22);
        const ampR = Math.max(0.04, rightPeaks[i]) * (h * 0.22);
        ctx.fillStyle = 'rgba(96, 165, 250, 0.6)';
        ctx.fillRect(x, h * 0.25 - ampL, Math.max(1, barW), ampL * 2);
        ctx.fillStyle = 'rgba(251, 146, 60, 0.65)';
        ctx.fillRect(x, h * 0.75 - ampR, Math.max(1, barW), ampR * 2);
      }

      // Shaded trimmed regions
      const inX = (startSec / dur) * w;
      const outX = (endSec / dur) * w;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
      if (inX > 0) ctx.fillRect(0, 0, inX, h);
      if (outX < w) ctx.fillRect(outX, 0, w - outX, h);

      ctx.fillStyle = '#22c55e'; ctx.fillRect(inX, 0, 2 * dpr, h);
      ctx.fillStyle = '#ef4444'; ctx.fillRect(outX - 2 * dpr, 0, 2 * dpr, h);

      // Current zoomed viewport box
      const vx1 = (trimView.viewStartSec / dur) * w;
      const vx2 = (trimView.viewEndSec / dur) * w;
      ctx.fillStyle = 'rgba(251, 191, 36, 0.16)';
      ctx.fillRect(vx1, 0, Math.max(6 * dpr, vx2 - vx1), h);
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2 * dpr;
      ctx.strokeRect(vx1 + dpr, dpr, Math.max(6 * dpr, vx2 - vx1) - 2 * dpr, h - 2 * dpr);
    }

    function renderTrimZoomCanvas() {
      if (!state.dataBuffer) return;
      const rect = trimZoomCanvas.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.floor(rect.width * dpr);
      const h = Math.floor(rect.height * dpr);
      if (trimZoomCanvas.width !== w || trimZoomCanvas.height !== h) {
        trimZoomCanvas.width = w;
        trimZoomCanvas.height = h;
      }
      const ctx = trimZoomCanvas.getContext('2d');
      ctx.clearRect(0, 0, w, h);

      const rulerH = Math.floor(22 * dpr);
      const waveH = h - rulerH;
      const midY = rulerH + waveH / 2;
      const leftCenterY = rulerH + waveH * 0.25;
      const rightCenterY = rulerH + waveH * 0.75;
      const laneAmpMax = waveH * 0.22;

      const dur = state.dataBuffer.duration;
      const sr = state.dataBuffer.sampleRate;
      const chL = state.dataBuffer.getChannelData(0);
      const chR = state.dataBuffer.numberOfChannels > 1 ? state.dataBuffer.getChannelData(1) : chL;
      const vStart = trimView.viewStartSec;
      const vEnd = trimView.viewEndSec;
      const vSpan = Math.max(0.05, vEnd - vStart);
      const { startSec, endSec } = getEffectiveTrimBounds();

      // Ruler background
      ctx.fillStyle = '#11161f';
      ctx.fillRect(0, 0, w, rulerH);
      ctx.strokeStyle = 'rgba(152, 164, 183, 0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, rulerH); ctx.lineTo(w, rulerH);
      ctx.moveTo(0, midY); ctx.lineTo(w, midY);
      ctx.stroke();

      // Adaptive ruler ticks
      const rawStep = vSpan / 8;
      const niceSteps = [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60];
      const tickStep = niceSteps.find((s) => s >= rawStep) || 60;
      const firstTick = Math.ceil(vStart / tickStep) * tickStep;
      ctx.font = `${9.5 * dpr}px system-ui, sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      for (let t = firstTick; t <= vEnd; t += tickStep) {
        const tx = ((t - vStart) / vSpan) * w;
        ctx.strokeStyle = 'rgba(152, 164, 183, 0.15)';
        ctx.beginPath(); ctx.moveTo(tx, rulerH); ctx.lineTo(tx, h); ctx.stroke();
        ctx.fillStyle = '#98a4b7';
        ctx.fillText(formatClockTime(t), tx + 3 * dpr, rulerH / 2);
      }

      // Subtle R-Click grid markers
      if (state.detectedClickSync?.found && state.detectedClickSync.clicks.length) {
        ctx.strokeStyle = 'rgba(251, 146, 60, 0.28)';
        ctx.lineWidth = 1;
        for (const ct of state.detectedClickSync.clicks) {
          if (ct < vStart) continue;
          if (ct > vEnd) break;
          const cx = ((ct - vStart) / vSpan) * w;
          ctx.beginPath(); ctx.moveTo(cx, midY); ctx.lineTo(cx, h); ctx.stroke();
        }
      }

      // Raw PCM high-res stereo drawing per pixel column
      const cols = Math.min(w, 1400);
      const colW = w / cols;
      for (let c = 0; c < cols; c++) {
        const t0 = vStart + (c / cols) * vSpan;
        const t1 = vStart + ((c + 1) / cols) * vSpan;
        const s0 = Math.max(0, Math.floor(t0 * sr));
        const s1 = Math.min(chL.length, Math.max(s0 + 1, Math.floor(t1 * sr)));
        const stride = Math.max(1, Math.floor((s1 - s0) / 48));
        let maxL = 0, maxR = 0;
        for (let i = s0; i < s1; i += stride) {
          const vl = Math.abs(chL[i]); if (vl > maxL) maxL = vl;
          const vr = Math.abs(chR[i]); if (vr > maxR) maxR = vr;
        }
        const x = c * colW;
        const isTrimmed = t0 < startSec || t0 > endSec;

        const ampL = Math.max(0.015, maxL) * laneAmpMax;
        ctx.fillStyle = isTrimmed ? 'rgba(100, 116, 139, 0.25)' : 'rgba(96, 165, 250, 0.85)';
        ctx.fillRect(x, leftCenterY - ampL, Math.max(1, colW), ampL * 2);

        const ampR = Math.max(0.015, maxR) * laneAmpMax;
        ctx.fillStyle = isTrimmed ? 'rgba(100, 116, 139, 0.25)' : 'rgba(251, 146, 60, 0.9)';
        ctx.fillRect(x, rightCenterY - ampR, Math.max(1, colW), ampR * 2);
      }

      // Shaded cut regions
      const inX = ((startSec - vStart) / vSpan) * w;
      const outX = ((endSec - vStart) / vSpan) * w;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
      if (inX > 0) ctx.fillRect(0, rulerH, Math.min(w, inX), waveH);
      if (outX < w) ctx.fillRect(Math.max(0, outX), rulerH, w - Math.max(0, outX), waveH);

      // L / R labels
      ctx.font = `bold ${10 * dpr}px system-ui, sans-serif`;
      ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      ctx.fillStyle = '#60a5fa'; ctx.fillText('L (MUSIC)', 6 * dpr, rulerH + 4 * dpr);
      ctx.fillStyle = '#fb923c'; ctx.fillText('R (CLICK)', 6 * dpr, midY + 4 * dpr);

      // IN handle
      if (inX >= -10 && inX <= w + 10) {
        ctx.fillStyle = '#22c55e';
        ctx.fillRect(inX - 1.5 * dpr, rulerH, 3 * dpr, waveH);
        ctx.fillRect(inX, rulerH, 24 * dpr, 16 * dpr);
        ctx.fillStyle = '#052e16';
        ctx.fillText('IN', inX + 5 * dpr, rulerH + 3 * dpr);
      }

      // OUT handle
      if (outX >= -10 && outX <= w + 10) {
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(outX - 1.5 * dpr, rulerH, 3 * dpr, waveH);
        const tagX = outX - 30 * dpr;
        ctx.fillRect(tagX, rulerH, 30 * dpr, 16 * dpr);
        ctx.fillStyle = '#fff';
        ctx.fillText('OUT', tagX + 4 * dpr, rulerH + 3 * dpr);
      }
    }

    function renderTrimEditorCanvases() {
      if (!trimView.isOpen || !state.dataBuffer) return;
      clampTrimViewport();
      const { startSec, endSec } = getEffectiveTrimBounds();
      const zoomX = state.dataBuffer.duration / Math.max(0.1, trimView.viewEndSec - trimView.viewStartSec);
      document.getElementById('trimZoomInfo').textContent = `ZOOM ${zoomX.toFixed(1)}x · WINDOW ${formatClockTime(trimView.viewStartSec)}–${formatClockTime(trimView.viewEndSec)}`;
      document.getElementById('trimModalInReadout').textContent = formatMillisTime(startSec);
      document.getElementById('trimModalOutReadout').textContent = formatMillisTime(endSec);
      renderTrimOverviewCanvas();
      renderTrimZoomCanvas();
      updateDataProgressMeter();
    }

    function openTrimEditor() {
      if (!state.dataBuffer) return notify('Please load a track first.');
      trimView.snapshot = { s: state.trimStartSec, e: state.trimEndSec, d: state.downbeatOffsetSec };
      trimView.isOpen = true;
      trimView.viewStartSec = 0;
      trimView.viewEndSec = state.dataBuffer.duration;
      document.getElementById('trimModalSongTitle').textContent = `${state.currentSongTitle || state.currentFileName} (${formatClockTime(state.dataBuffer.duration)})`;
      trimModalBackdrop.classList.add('open');
      requestAnimationFrame(renderTrimEditorCanvases);
    }

    function closeTrimEditor(revert = false) {
      stopTrimAudition();
      if (revert === true && trimView.isOpen && trimView.snapshot) {
        state.trimStartSec = trimView.snapshot.s;
        state.trimEndSec = trimView.snapshot.e;
        state.downbeatOffsetSec = trimView.snapshot.d;
        document.getElementById('offsetSecInput').value = Number(state.trimStartSec || 0).toFixed(3);
        relaunchDataAfterTrimChange();
        updateDataProgressMeter();
      }
      trimView.isOpen = false;
      trimModalBackdrop.classList.remove('open');
    }

    document.getElementById('openTrimEditorBtn').addEventListener('click', openTrimEditor);
    document.getElementById('trimModalCloseBtn').addEventListener('click', () => closeTrimEditor(true));
    document.getElementById('trimModalSaveCloseBtn').addEventListener('click', async () => {
      await persistCurrentTrim();
      closeTrimEditor(false);
    });

    document.getElementById('trimZoomInBtn').addEventListener('click', () => zoomTrimByFactor(0.5, 0.5));
    document.getElementById('trimZoomOutBtn').addEventListener('click', () => zoomTrimByFactor(2.0, 0.5));
    document.getElementById('trimFitAllBtn').addEventListener('click', () => {
      if (!state.dataBuffer) return;
      trimView.viewStartSec = 0;
      trimView.viewEndSec = state.dataBuffer.duration;
      renderTrimEditorCanvases();
    });
    document.getElementById('trimFocusInBtn').addEventListener('click', () => {
      const { startSec } = getEffectiveTrimBounds();
      focusTrimAround(startSec, 4.0);
    });
    document.getElementById('trimFocusOutBtn').addEventListener('click', () => {
      const { endSec } = getEffectiveTrimBounds();
      focusTrimAround(endSec, 4.0);
    });
    document.getElementById('trimModalAutoBtn').addEventListener('click', () => {
      applyAutoTrimToCurrentTrack(true);
    });
    document.getElementById('trimSnapClickBtn').addEventListener('click', () => {
      if (!state.detectedClickSync?.found || !state.detectedClickSync.clicks.length) {
        return notify('No Right-Channel click track detected in this file.');
      }
      const clicks = state.detectedClickSync.clicks;
      const { startSec, endSec } = getEffectiveTrimBounds();
      let nearIn = clicks[0], bestInDist = Infinity;
      let nearOut = clicks[clicks.length - 1], bestOutDist = Infinity;
      for (const c of clicks) {
        if (Math.abs(c - startSec) < bestInDist) { bestInDist = Math.abs(c - startSec); nearIn = c; }
        if (Math.abs(c - endSec) < bestOutDist) { bestOutDist = Math.abs(c - endSec); nearOut = c; }
      }
      if (nearOut > nearIn + 0.2) {
        state.trimStartSec = Number(nearIn.toFixed(3));
        state.trimEndSec = Number(nearOut.toFixed(3));
        state.downbeatOffsetSec = state.trimStartSec;
        document.getElementById('offsetSecInput').value = state.trimStartSec.toFixed(3);
        renderTrimEditorCanvases();
      }
    });

    document.querySelectorAll('[data-nudge-in]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!state.dataBuffer) return;
        const { startSec, endSec } = getEffectiveTrimBounds();
        const next = Math.max(0, Math.min(endSec - 0.1, startSec + Number(btn.dataset.nudgeIn)));
        state.trimStartSec = Number(next.toFixed(3));
        state.downbeatOffsetSec = state.trimStartSec;
        document.getElementById('offsetSecInput').value = state.trimStartSec.toFixed(3);
        renderTrimEditorCanvases();
        relaunchDataAfterTrimChange();
      });
    });

    document.querySelectorAll('[data-nudge-out]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!state.dataBuffer) return;
        const { startSec, endSec } = getEffectiveTrimBounds();
        const next = Math.max(startSec + 0.1, Math.min(state.dataBuffer.duration, endSec + Number(btn.dataset.nudgeOut)));
        state.trimEndSec = Number(next.toFixed(3));
        renderTrimEditorCanvases();
        relaunchDataAfterTrimChange();
      });
    });

    document.getElementById('testTrimInBtn').addEventListener('click', () => {
      const { startSec, endSec } = getEffectiveTrimBounds();
      auditionTrimRange(startSec, Math.min(2.5, endSec - startSec));
    });

    document.getElementById('testTrimOutBtn').addEventListener('click', () => {
      const { startSec, endSec } = getEffectiveTrimBounds();
      const previewStart = Math.max(startSec, endSec - 2.5);
      auditionTrimRange(previewStart, endSec - previewStart);
    });

    // Overview Minimap pan
    let overviewDragging = false;
    function panFromOverviewEvent(e) {
      if (!state.dataBuffer) return;
      const rect = trimOverviewWrap.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
      const centerSec = ratio * state.dataBuffer.duration;
      const span = trimView.viewEndSec - trimView.viewStartSec;
      trimView.viewStartSec = centerSec - span / 2;
      trimView.viewEndSec = centerSec + span / 2;
      renderTrimEditorCanvases();
    }
    trimOverviewWrap.addEventListener('pointerdown', (e) => {
      overviewDragging = true;
      trimOverviewWrap.setPointerCapture(e.pointerId);
      panFromOverviewEvent(e);
    });
    trimOverviewWrap.addEventListener('pointermove', (e) => { if (overviewDragging) panFromOverviewEvent(e); });
    trimOverviewWrap.addEventListener('pointerup', () => { overviewDragging = false; });
    trimOverviewWrap.addEventListener('pointercancel', () => { overviewDragging = false; });

    // Zoomed Canvas drag IN / OUT handles or Pan
    trimZoomWrap.addEventListener('pointerdown', (e) => {
      if (!state.dataBuffer) return;
      trimZoomWrap.setPointerCapture(e.pointerId);
      const rect = trimZoomWrap.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const vSpan = trimView.viewEndSec - trimView.viewStartSec;
      const { startSec, endSec } = getEffectiveTrimBounds();
      const inPx = ((startSec - trimView.viewStartSec) / vSpan) * rect.width;
      const outPx = ((endSec - trimView.viewStartSec) / vSpan) * rect.width;

      if (Math.abs(px - inPx) <= 22) {
        trimView.dragMode = 'in';
      } else if (Math.abs(px - outPx) <= 22) {
        trimView.dragMode = 'out';
      } else {
        trimView.dragMode = 'pan';
        trimView.panAnchorX = e.clientX;
        trimView.panAnchorStart = trimView.viewStartSec;
        trimView.panAnchorEnd = trimView.viewEndSec;
      }
    });

    trimZoomWrap.addEventListener('pointermove', (e) => {
      if (!state.dataBuffer || !trimView.dragMode) return;
      const rect = trimZoomWrap.getBoundingClientRect();
      const vSpan = trimView.viewEndSec - trimView.viewStartSec;
      const { startSec, endSec } = getEffectiveTrimBounds();

      if (trimView.dragMode === 'in') {
        const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
        const sec = trimView.viewStartSec + ratio * vSpan;
        state.trimStartSec = Number(Math.max(0, Math.min(sec, endSec - 0.1)).toFixed(3));
        state.downbeatOffsetSec = state.trimStartSec;
        document.getElementById('offsetSecInput').value = state.trimStartSec.toFixed(3);
        renderTrimEditorCanvases();
      } else if (trimView.dragMode === 'out') {
        const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
        const sec = trimView.viewStartSec + ratio * vSpan;
        state.trimEndSec = Number(Math.max(startSec + 0.1, Math.min(sec, state.dataBuffer.duration)).toFixed(3));
        renderTrimEditorCanvases();
      } else if (trimView.dragMode === 'pan') {
        const dxRatio = (e.clientX - trimView.panAnchorX) / Math.max(1, rect.width);
        const shiftSec = -dxRatio * (trimView.panAnchorEnd - trimView.panAnchorStart);
        trimView.viewStartSec = trimView.panAnchorStart + shiftSec;
        trimView.viewEndSec = trimView.panAnchorEnd + shiftSec;
        renderTrimEditorCanvases();
      }
    });

    trimZoomWrap.addEventListener('pointerup', () => {
      const mode = trimView.dragMode;
      trimView.dragMode = null;
      if (mode === 'in' || mode === 'out') relaunchDataAfterTrimChange();
    });
    trimZoomWrap.addEventListener('pointercancel', () => { trimView.dragMode = null; });

    trimZoomWrap.addEventListener('wheel', (e) => {
      if (!state.dataBuffer) return;
      e.preventDefault();
      const rect = trimZoomWrap.getBoundingClientRect();
      const anchorRatio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
      zoomTrimByFactor(e.deltaY > 0 ? 1.35 : 0.72, anchorRatio);
    }, { passive: false });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (trimView.isOpen) { closeTrimEditor(true); return; }
        const offlineBd = document.getElementById('offlinePickerBackdrop');
        if (offlineBd?.classList.contains('open')) { offlineBd.classList.remove('open'); return; }
        const iosBd = document.getElementById('iosInstallBackdrop');
        if (iosBd?.classList.contains('open')) { iosBd.classList.remove('open'); return; }
        const kpBox = document.getElementById('bpmKeypadBox');
        if (kpBox?.classList.contains('open')) { toggleBpmKeypad(false); return; }
        return;
      }

      // Skip global stage shortcuts while typing or inside any open modal
      const tag = (e.target && e.target.tagName) ? e.target.tagName.toUpperCase() : '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (trimView.isOpen) return;
      if (document.querySelector('.trim-modal-backdrop.open')) return;

      const k = e.key.toLowerCase();
      if (k === 'm') {
        e.preventDefault();
        panicMuteBtn?.click();
        return;
      }
      if (state.stageLocked) return;

      if (e.code === 'Space') {
        e.preventDefault();
        toggleBtn?.click();
      } else if (k === 't') {
        e.preventDefault();
        tapBtn?.click();
      } else if (k === 'b') {
        e.preventDefault();
        resyncBeat1Btn?.click();
      } else if (k === '1' || k === '2' || k === '3') {
        const tabs = ['metronome', 'percussion', 'setup'];
        const targetTab = tabs[Number(k) - 1];
        document.querySelector(`[data-right-tab="${targetTab}"]`)?.click();
      }
    });
    window.addEventListener('resize', () => { if (trimView.isOpen) renderTrimEditorCanvases(); });

    function exitDataToLiveAtDownbeat(scheduledTime, startBeat = 0) {
      if (state.dataSourceNode) {
        try { state.dataSourceNode.stop(scheduledTime); } catch (_) {}
      }
      handoffDataToMetronomeAt(scheduledTime, startBeat);
    }

    let scheduledClickNodes = [];
    function cancelScheduledFutureClicks() {
      if (!audioCtx || !scheduledClickNodes.length) return;
      const now = audioCtx.currentTime;
      for (const item of scheduledClickNodes) {
        if (item.startTime > now - 0.005) {
          try { item.node.stop(0); } catch (_) {}
        }
      }
      scheduledClickNodes = scheduledClickNodes.filter((item) => item.endTime > now && item.startTime <= now - 0.005);
    }

    function triggerMetroSlotType(slotType, time, gainScale = 1.0) {
      if (!audioCtx) return;
      const safeTime = Math.max(audioCtx.currentTime, Number.isFinite(time) ? time : audioCtx.currentTime);
      const safeScale = Math.max(0, Number.isFinite(gainScale) ? gainScale : 1.0);
      if (safeScale <= 0.0001) return;
      if (scheduledClickNodes.length > 24) {
        const nowPrune = audioCtx.currentTime;
        scheduledClickNodes = scheduledClickNodes.filter((it) => it.endTime > nowPrune);
      }
      const customBuf = metroSampleSlots[slotType]?.buffer;
      const bundledBuf = bundledMetroKits[state.metroSoundKit]?.[slotType];
      const activeBuf = customBuf || bundledBuf;
      const kitKey = activeBuf ? (customBuf ? null : state.metroSoundKit) : 'synth';
      const kitTrim = Math.pow(10, (METRO_KIT_TRIM_DB[kitKey] ?? 0) / 20);
      const effectiveScale = safeScale * kitTrim;
      if (activeBuf) {
        const src = audioCtx.createBufferSource();
        src.buffer = activeBuf;
        const g = audioCtx.createGain();
        g.gain.setValueAtTime(0, safeTime);
        g.gain.linearRampToValueAtTime(effectiveScale, safeTime + 0.0015);
        src.connect(g);
        g.connect(clickGainL);
        g.connect(clickGainR);
        src.onended = () => { try { src.disconnect(); g.disconnect(); } catch (_) {} };
        src.start(safeTime);
        scheduledClickNodes.push({ node: src, startTime: safeTime, endTime: safeTime + (activeBuf.duration || 0.2) });
        return;
      }

      let freq = 750, peakGain = 0.22, duration = 0.035;
      if (slotType === 'accent') { freq = 1320; peakGain = 0.55; duration = 0.05; }
      else if (slotType === 'beat') { freq = 980; peakGain = 0.36; duration = 0.04; }
      else { freq = 640; peakGain = 0.14; duration = 0.025; }

      const osc = audioCtx.createOscillator();
      const env = audioCtx.createGain();
      osc.type = slotType === 'accent' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, safeTime);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.55, safeTime + duration);
      env.gain.setValueAtTime(0.0001, safeTime);
      env.gain.linearRampToValueAtTime(Math.max(0.0002, peakGain * effectiveScale), safeTime + 0.002);
      env.gain.exponentialRampToValueAtTime(0.0001, safeTime + duration);
      osc.connect(env); env.connect(clickGainL); env.connect(clickGainR);
      osc.onended = () => { try { osc.disconnect(); env.disconnect(); } catch (_) {} };
      osc.start(safeTime); osc.stop(safeTime + duration + 0.01);
      scheduledClickNodes.push({ node: osc, startTime: safeTime, endTime: safeTime + duration + 0.02 });
    }

    function refreshVoiceCountUI() {
      voiceCountSlots.forEach((slot, idx) => {
        const stEl = document.getElementById(`vcStatus${idx}`);
        const nmEl = document.getElementById(`vcName${idx}`);
        if (stEl) stEl.textContent = slot.buffer ? 'WAV' : 'SYNTH';
        if (nmEl) nmEl.textContent = slot.name;
      });
    }

    function getVoiceCountSlotForBeat(beatIndex) {
      const ts = `${state.beatsPerBar}/${state.beatUnit}`;
      if (ts === '2/4' || ts === '3/4' || ts === '4/4') return Math.min(3, beatIndex);
      if (ts === '5/4') return beatIndex < 3 ? beatIndex : beatIndex - 3;
      if (ts === '6/8' || ts === '9/8' || ts === '12/8') return beatIndex % 3;
      if (ts === '7/8') return [0, 1, 0, 1, 0, 1, 2][beatIndex] ?? (beatIndex % 4);
      return beatIndex % 4;
    }

    // The 1-2-3-4 count must sit at the same level as the click it leads into, so it rides the
    // same per-kit trim as the metronome (a custom click sample uses the 0.0 dB reference).
    function getMetroKitTrim() {
      const custom = Boolean(metroSampleSlots.beat && metroSampleSlots.beat.buffer);
      const key = custom ? null : (state.metroSoundKit || 'synth');
      return Math.pow(10, (METRO_KIT_TRIM_DB[key] ?? 0) / 20);
    }

    function triggerVoiceCountBeat(beatIndex, time) {
      if (!audioCtx || state.isDataPlaying) return;
      const safeTime = Math.max(audioCtx.currentTime, Number.isFinite(time) ? time : audioCtx.currentTime);
      const vcVol = Math.max(0, state.voiceCountVol ?? 1.0) * getMetroKitTrim();
      const slot = voiceCountSlots[beatIndex];
      if (slot && slot.buffer) {
        const src = audioCtx.createBufferSource();
        src.buffer = slot.buffer;
        const g = audioCtx.createGain();
        g.gain.setValueAtTime(0, safeTime);
        g.gain.linearRampToValueAtTime(vcVol, safeTime + 0.002);
        src.connect(g);
        g.connect(clickGainL);
        g.connect(clickGainR);
        src.onended = () => { try { src.disconnect(); g.disconnect(); } catch (_) {} };
        src.start(safeTime);
        return true;
      }
      // Clean pitched fallback when WAVs are not yet loaded
      if (beatIndex < 4) {
        const freqs = [1174.66, 880.0, 987.77, 1046.5];
        const osc = audioCtx.createOscillator();
        const env = audioCtx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freqs[beatIndex], safeTime);
        env.gain.setValueAtTime(0.0001, safeTime);
        env.gain.linearRampToValueAtTime(Math.max(0.0002, 0.38 * vcVol), safeTime + 0.004);
        env.gain.exponentialRampToValueAtTime(0.0001, safeTime + 0.09);
        osc.connect(env); env.connect(clickGainL); env.connect(clickGainR);
        osc.onended = () => { try { osc.disconnect(); env.disconnect(); } catch (_) {} };
        osc.start(safeTime); osc.stop(safeTime + 0.1);
        return true;
      }
      return false;
    }

    function hasPendingNextCue() {
      const targetBpm = Math.round(state.nextCueBpm || state.bpm);
      const bpmDiff = targetBpm !== Math.round(state.bpm);
      const curTs = `${state.beatsPerBar}/${state.beatUnit}`;
      const tsDiff = Boolean(state.nextCueTs && state.nextCueTs !== 'SAME' && state.nextCueTs !== curTs);
      return bpmDiff || tsDiff;
    }

    function updateNextCueButtonUI() {
      const btn = document.getElementById('countInNextBtn');
      if (btn) {
        const bpmTxt = `${state.nextCueBpm}`;
        const tsTxt = state.nextCueTs && state.nextCueTs !== 'SAME' ? ` · ${state.nextCueTs}` : '';
        btn.classList.toggle('armed', Boolean(state.armNextTempoCountIn));
        btn.classList.toggle('counting', Boolean(state.nextTempoCountInActive));
        if (state.nextTempoCountInActive) {
          btn.textContent = `COUNTING 1-2-3-4 → ${bpmTxt}${tsTxt}`;
        } else if (state.armNextTempoCountIn) {
          btn.textContent = `ARMED NEXT BAR → ${bpmTxt}${tsTxt}`;
        } else {
          btn.textContent = `1-2-3-4 → NEXT (${bpmTxt}${tsTxt})`;
        }
      }
      if (typeof updateToggleButton === 'function') updateToggleButton();
      if (typeof syncVerticalBpmFaderUI === 'function') syncVerticalBpmFaderUI();
    }

    function applyNextCueTempoNow() {
      const targetBpm = Math.max(30, Math.min(280, Math.round(state.nextCueBpm || 120)));
      state.expressionMode = 'none';
      if (typeof refreshExpressionButtonsUI === 'function') refreshExpressionButtonsUI();
      if (state.nextCueTs && state.nextCueTs !== 'SAME') {
        const [beats, unit] = state.nextCueTs.split('/').map(Number);
        if (beats && unit) {
          state.beatsPerBar = beats;
          state.beatUnit = unit;
          buildBeatLeds();
        }
        state.nextCueTs = 'SAME';
        const tsSel = document.getElementById('nextCueTsSelect');
        if (tsSel) tsSel.value = 'SAME';
      }
      setBpm(targetBpm, true);
      updateNextCueButtonUI();
    }

    function updateVoiceCountButtonUI() {
      const btn = document.getElementById('voiceCountBtn');
      if (!btn) return;
      const isArmed = state.voiceCountState === 'armed';
      const isCounting = state.voiceCountState === 'counting';
      btn.classList.toggle('btn-arm', isArmed);
      btn.classList.toggle('btn-on', isCounting);
      btn.classList.toggle('btn-live', !isArmed && !isCounting);
      if (isArmed) btn.textContent = '🎙 COUNT ARMED';
      else if (isCounting) btn.textContent = '🎙 COUNTING...';
      else btn.textContent = '🎙 COUNT-IN';
      updateNextCueButtonUI();
    }

    function triggerClickSound(time, beatIndex, subStepIndex) {
      if (!audioCtx || state.isDataPlaying) return;
      const isBeat1 = beatIndex === 0;
      const isMainBeat = subStepIndex === 0;

      // Play voice count 1..4 alongside the metronome click for 1 bar when COUNT-IN is triggered
      if (isMainBeat && state.voiceCountState === 'counting') {
        const slotIdx = getVoiceCountSlotForBeat(beatIndex);
        triggerVoiceCountBeat(slotIdx, time);
        state.voiceCountBeatsLeft -= 1;
        if (state.voiceCountBeatsLeft <= 0) {
          state.voiceCountState = 'idle';
          state.voiceCountBeatsLeft = 0;
          // Percussion keeps playing through a normal count-in; only Next-Tempo
          // count-ins suppress it (via nextTempoCountInActive), so do not set a
          // mute window here — that was cutting percussion on the last count beat.
          updateVoiceCountButtonUI();
        }
      }

      if (isMainBeat && isBeat1 && state.accentBeat1) {
        triggerMetroSlotType('accent', time, state.metroAccentVol ?? 1.0);
      } else if (isMainBeat) {
        triggerMetroSlotType('beat', time, state.metroBeatVol ?? 1.0);
      } else {
        triggerMetroSlotType('sub', time, state.metroSubVol ?? 1.0);
      }
    }

    function updateOneBarCutButtonsUI() {
      document.querySelectorAll('#oneBarCutStrip [data-onebar-cut]').forEach((btn) => {
        const key = btn.dataset.onebarCut;
        const isPending = state.pendingOneBarCut?.label === key;
        const isActive = state.activeOneBarCut?.label === key;
        btn.classList.toggle('btn-arm', isPending && !isActive);
        btn.classList.toggle('btn-on', isActive);
        btn.textContent = isActive
          ? `${key} ● NOW`
          : (isPending ? `CUT ${key} → NEXT` : `CUT ${key}`);
      });
    }

    function handleBarDownbeatTransitions(beatIndex, subStepIndex, time) {
      if (!(beatIndex === 0 && subStepIndex === 0)) return false;

      // Clear count-in percussion suppression cleanly on Beat 1 of the post-count-in bar
      if (state.nextTempoCountInActive && state.voiceCountState !== 'counting') {
        state.nextTempoCountInActive = false;
        state.nextTempoCountInUntil = 0;
        updateVoiceCountButtonUI();
      }

      // 1-Bar Odd-Meter Cut lifecycle:
      // 1) If the previous bar was a 1-bar cut, restore the original time signature cleanly on Beat 1
      if (state.activeOneBarCut) {
        const { prevBeats, prevUnit } = state.activeOneBarCut;
        state.activeOneBarCut = null;
        state.beatsPerBar = prevBeats;
        state.beatUnit = prevUnit;
        buildBeatLeds();
        updateOneBarCutButtonsUI();
        transitionStatusEl.textContent = `BACK → ${prevBeats}/${prevUnit}`;
      }

      if (state.pendingMeter) {
        const pm = state.pendingMeter; state.pendingMeter = null;
        state.beatsPerBar = pm.beats; state.beatUnit = pm.unit;
        state.pendingOneBarCut = null;
        buildBeatLeds(); updateOneBarCutButtonsUI(); persistConsolePreferences();
      }
      if (state.pendingBpm) {
        const pb = state.pendingBpm; state.pendingBpm = null;
        setBpm(pb, true);
      }

      // Apply Tempo Map BEFORE 1-bar cut so an intentional 1-bar odd-meter cut is never overwritten
      applyTempoMapForBar(state.currentBarNumber, true);

      // 2) If a 1-bar cut is armed for this bar, apply it for exactly 1 bar
      if (state.pendingOneBarCut) {
        const cut = state.pendingOneBarCut;
        state.pendingOneBarCut = null;
        state.activeOneBarCut = {
          prevBeats: state.beatsPerBar,
          prevUnit: state.beatUnit,
          label: cut.label
        };
        state.beatsPerBar = cut.beats;
        state.beatUnit = cut.unit;
        buildBeatLeds();
        updateOneBarCutButtonsUI();
        transitionStatusEl.textContent = `CUT ${cut.label} → ${state.activeOneBarCut.prevBeats}/${state.activeOneBarCut.prevUnit}`;
      }

      // Apply queued Percussion start or rhythm switch cleanly on Beat 1 of the next bar
      let percJustStartedOrSwitched = false;
      if (state.pendingPercPresetKey && !state.isDataPlaying && !state.armDataNextBar) {
        const queuedKey = state.pendingPercPresetKey;
        state.pendingPercPresetKey = null;
        if (loadPercPresetPattern(queuedKey)) {
          if (!state.percEnabled) {
            state.percEnabled = true;
            const enBtn = document.getElementById('percEnableBtn');
            if (enBtn) { enBtn.classList.add('btn-on'); enBtn.textContent = 'PERC: ON'; enBtn.setAttribute('aria-pressed', 'true'); }
          }
          state.percStartBarNumber = state.currentBarNumber;
          state.seqStepIndex = 0;
          state.nextSeqStepTime = time;
          seqUiQueue.length = 0;
          if (!state.percPlaying) {
            setPercPlaying(true);
            applyPercGains(time);
          } else {
            applyPercGains(time);
            updatePercPlayButtonUI();
          }
          const padBtnEl = document.querySelector(`#view-percussion .perc-preset-grid button[data-preset="${queuedKey}"]`);
          const padLabel = (padBtnEl && padBtnEl.textContent) ? padBtnEl.textContent.trim() : queuedKey.toUpperCase();
          transitionStatusEl.textContent = `PERC ▶ ${padLabel} (BEAT 1)`;
          percJustStartedOrSwitched = true;
        } else {
          updatePercPlayButtonUI();
        }
      }

      // Re-lock the groove to Beat 1 (only when Percussion is actively playing and rate >= 1)
      if (!percJustStartedOrSwitched && state.percPlaying && state.percRate >= 1) {
        const percBarSteps = getActivePercGrid().stepsPerBar;
        const bars = [1, 2, 4, 8].includes(state.percBars) ? state.percBars : 1;
        const barOffsetIdx = (((state.currentBarNumber - (state.percStartBarNumber || 1)) % bars) + bars) % bars;
        state.seqStepIndex = bars > 1
          ? barOffsetIdx * percBarSteps
          : 0;
        state.nextSeqStepTime = time;
      }

      if (state.armDataNextBar) {
        state.voiceCountState = 'idle';
        state.voiceCountBeatsLeft = 0;
        state.armNextTempoCountIn = false;
        state.nextTempoCountInActive = false;
        updateVoiceCountButtonUI();
        startDataTrackAtDownbeat(time);
        return true;
      }

      if (state.armNextTempoCountIn) {
        state.armNextTempoCountIn = false;
        state.countInArmedExit = false;
        applyNextCueTempoNow();
        state.voiceCountState = 'counting';
        state.voiceCountBeatsLeft = Math.max(1, state.beatsPerBar || 4);
        state.nextTempoCountInActive = true;
        updateVoiceCountButtonUI();
        transitionStatusEl.textContent = `COUNT-IN 1-2-3-4 → ${state.bpm} BPM`;
        return false;
      }

      if (state.pendingATempoCountIn) {
        const restoreBpm = state.pendingATempoBpm || state.baseAnchorBpm || state.songBpm || 120;
        state.pendingATempoCountIn = false;
        state.pendingATempoBpm = null;
        if (typeof restoreRitardAutoSubIfNeeded === 'function') restoreRitardAutoSubIfNeeded(true);
        setBpm(restoreBpm, false, true);
        state.voiceCountState = 'counting';
        state.voiceCountBeatsLeft = Math.max(1, state.beatsPerBar || 4);
        updateVoiceCountButtonUI();
        refreshExpressionButtonsUI();
        transitionStatusEl.textContent = `A TEMPO · COUNT-IN ${state.beatsPerBar}/${state.beatUnit} (${state.bpm} BPM)`;
      } else if (state.voiceCountState === 'armed') {
        state.voiceCountState = 'counting';
        state.voiceCountBeatsLeft = Math.max(1, state.beatsPerBar || 4);
        updateVoiceCountButtonUI();
      }
      return false;
    }

    function scheduleMetronomeNote(beatIndex, subStepIndex, time) {
      const handedOffToData = handleBarDownbeatTransitions(beatIndex, subStepIndex, time);
      if (handedOffToData || state.isDataPlaying) return;
      if (state.percAuditionOnly) {
        // Audition mode (composing): keep the beat/step highlight but play NO metronome click / count-in
        uiQueue.push({ time, beatIndex, subStepIndex, isBeat1: beatIndex === 0 && subStepIndex === 0 });
        return;
      }
      triggerClickSound(time, beatIndex, subStepIndex);
      uiQueue.push({ time, beatIndex, subStepIndex, isBeat1: beatIndex === 0 && subStepIndex === 0 });
    }

    function schedulePercussionStep(stepIdx, time) {
      if (state.isDataPlaying || state.nextTempoCountInActive) return;
      if (state.nextTempoCountInUntil && time < state.nextTempoCountInUntil) return;
      // Percussion stays playing across ALL tabs (METRONOME / PERCUSSION / SETUP) until user stops it
      if (!state.percPlaying || !state.percEnabled) return;
      percussionInstruments.forEach((inst) => {
        const lvl = inst.steps[stepIdx] || 0;
        if (lvl > 0) {
          // Natural groove humanize: micro-timing pocket + subtle velocity variation on swung off-beats
          const hm = (state.percHumanMs || 0) / 1000;
          const off = hm ? (Math.random() * 2 - 1) * hm + (lvl === 1 ? hm * 0.35 : lvl === 3 ? -hm * 0.15 : 0) : 0;
          const t2 = audioCtx ? Math.max(audioCtx.currentTime + 0.002, time + off) : time;
          let naturalVel = null;
          if (hm > 0 || (state.percSwing || 50) > 52) {
            const baseMidi = lvl >= 4 ? Math.min(127, lvl) : (PERC_LEVEL_VEL[lvl] || 82);
            const g = getActivePercGrid();
            const isSwungOffbeat = (state.percSwingBase === '8' && g.stepsPerBeat === 4)
              ? (stepIdx % 4 === 2 || stepIdx % 4 === 3)
              : (stepIdx % 2 === 1);
            const swingSoften = (isSwungOffbeat && lvl < 3 && (state.percSwing || 50) > 52) ? 0.90 : 1.0;
            const jitter = hm > 0 ? (1 + (Math.random() * 2 - 1) * 0.05) : 1.0;
            naturalVel = Math.max(12, Math.min(127, Math.round(baseMidi * swingSoften * jitter)));
          }
          let vel = naturalVel;
          if (liveVelocityPreset && liveVelocityPreset.id !== VELOCITY_PRESET_OFF_ID) {
            const pv = resolvePercPresetVelocity(liveVelocityPreset, inst.id, stepIdx);
            if (pv != null) vel = pv;
          }
          triggerPercussionLayer(inst, lvl, t2, vel);
        }
      });
      seqUiQueue.push({ time, stepIdx });
    }

    function drainPercussionUpTo(horizonTime) {
      let percSafety = 0;
      while (!state.isDataPlaying && state.percPlaying && state.nextSeqStepTime < horizonTime && percSafety < 24) {
        percSafety += 1;
        const totalSteps = getPercTotalSteps();
        const curIdx = state.seqStepIndex % totalSteps;
        try { schedulePercussionStep(curIdx, state.nextSeqStepTime); } catch (_) {}
        const seqDur = getSixteenthDurationSec(curIdx);
        state.nextSeqStepTime += (Number.isFinite(seqDur) && seqDur > 0.01) ? seqDur : 0.05;
        state.seqStepIndex = (curIdx + 1) % totalSteps;
      }
    }

    function scheduler() {
      if (!audioCtx || !state.isRunning) return;

      if (state.ritardAutoStopScheduled) {
        flushUiQueues();
        updateDataProgressMeter();
        return;
      }

      if (state.expressionMode === 'hold') {
        state.nextNoteTime = audioCtx.currentTime + 0.05;
        state.nextSeqStepTime = audioCtx.currentTime + 0.05;
        updateDataProgressMeter();
        return;
      }

      if (state.isDataPlaying) {
        const now = audioCtx.currentTime;

        if (state.queuedManualNextSong) {
          const nextBar = computeNextBarHandoffFromData();
          if (nextBar.handoffTime < state.dataSourceEndTime && nextBar.handoffTime < now + SCHEDULE_AHEAD_SEC) {
            switchToPreloadedSongAt(Math.max(now + 0.005, nextBar.handoffTime), state.queuedManualNextSong);
          }
        } else if (state.exitToLiveNextBar) {
          const nextBar = computeNextBarHandoffFromData();
          if (nextBar.handoffTime < state.dataSourceEndTime && nextBar.handoffTime < now + SCHEDULE_AHEAD_SEC) {
            exitDataToLiveAtDownbeat(Math.max(now + 0.005, nextBar.handoffTime), nextBar.startBeat);
          }
        }

        if (state.isDataPlaying && state.dataSourceEndTime < now + SCHEDULE_AHEAD_SEC) {
          const eof = computeEndOfFileHandoff();
          const handoffAt = Math.max(now + 0.005, eof.handoffTime);
          if (state.autoChainSongs && state.preloadedNextSong) {
            switchToPreloadedSongAt(handoffAt, state.preloadedNextSong, true);
          } else if (state.autoHandoff || state.exitToLiveNextBar) {
            handoffDataToMetronomeAt(handoffAt, eof.startBeat, true);
          } else if (now >= state.dataSourceEndTime) {
            const finishedIdx = state.activeSetlistIndex;
            stopMasterClock();
            advanceDeckAfterSongEnd(finishedIdx).catch(() => {});
            return;
          }
        }

        if (state.isDataPlaying) {
          flushUiQueues();
          updateDataProgressMeter();
          return;
        }
      }

      // Self-heal metronome & percussion clocks if audioCtx jumped ahead (e.g. tab resume or brief hiccup)
      if (!Number.isFinite(state.nextNoteTime) || state.nextNoteTime < audioCtx.currentTime - 1.0) {
        state.nextNoteTime = audioCtx.currentTime + 0.02;
        state.currentSubStep = 0;
        state.nextSeqStepTime = state.nextNoteTime;
      }
      if (!Number.isFinite(state.nextSeqStepTime) || state.nextSeqStepTime < audioCtx.currentTime - 1.0) {
        state.nextSeqStepTime = Math.max(audioCtx.currentTime + 0.02, state.nextNoteTime);
      }

      const horizon = audioCtx.currentTime + SCHEDULE_AHEAD_SEC;
      let safetySteps = 0;
      while (!state.isDataPlaying && state.nextNoteTime < horizon && safetySteps < 16) {
        safetySteps += 1;
        // Before Beat 1 downbeat re-locks percussion, flush any remaining percussion steps from the end of the previous bar
        if (state.currentBeat === 0 && state.currentSubStep === 0 && state.percRate >= 1) {
          drainPercussionUpTo(Math.min(horizon, state.nextNoteTime - 0.0005));
        }

        // Apply queued subdivision switch cleanly at the exact main-beat boundary (zero phase shift!)
        if (state.currentSubStep === 0 && state.pendingSubdivisionPattern && SUBDIVISION_PATTERNS[state.pendingSubdivisionPattern]) {
          state.subdivisionPattern = state.pendingSubdivisionPattern;
          state.subdivision = SUBDIVISION_PATTERNS[state.subdivisionPattern].durations.length;
          state.pendingSubdivisionPattern = null;
          applySubdivisionPatternUI();
        }

        const subCount = Math.max(1, getActiveSubPattern().durations.length);
        if (state.currentSubStep >= subCount || state.currentSubStep < 0) state.currentSubStep = 0;

        try {
          scheduleMetronomeNote(state.currentBeat, state.currentSubStep, state.nextNoteTime);
        } catch (_) {}
        if (state.isDataPlaying) break;

        // Configurable Ritardando & Accelerando per main beat + Auto 1/8 Subdivision below threshold (default 65 BPM)
        if (state.currentSubStep === 0) {
          if (state.expressionMode === 'ritard') {
            const totalBeats = Math.max(2, Number(state.ritardTotalBeats) || 4);
            state.ritardBeatProgress = (state.ritardBeatProgress || 0) + 1;

            if (state.ritardBeatProgress > totalBeats && state.currentBeat === 0) {
              // Final landing BEAT 1 of the target bar was JUST scheduled above by scheduleMetronomeNote!
              // Lock scheduler immediately so ZERO overlapping clicks or stray percussion steps can fire after this hit!
              const finalHitTime = state.nextNoteTime;
              state.ritardAutoStopScheduled = true;
              state.nextNoteTime = finalHitTime + 999;
              state.nextSeqStepTime = finalHitTime + 999;
              if (state.percPlaying && audioCtx && percGainNodeL && percGainNodeR) {
                try {
                  percGainNodeL.gain.setValueAtTime(0, finalHitTime + 0.04);
                  percGainNodeR.gain.setValueAtTime(0, finalHitTime + 0.04);
                } catch (_) {}
              }
              const stopDelayMs = Math.max(120, Math.round((finalHitTime - audioCtx.currentTime) * 1000) + 180);
              clearTimeout(state.ritardAutoStopTimer);
              state.ritardAutoStopTimer = setTimeout(() => {
                if (!state.isRunning || !state.ritardAutoStopScheduled) return;
                const anchor = state.baseAnchorBpm || state.songBpm || 120;
                state.ritardAutoStopScheduled = false;
                stopMasterClock();
                setBpm(anchor, false, true);
                transitionStatusEl.textContent = 'RIT. COMPLETE · STOPPED';
              }, stopDelayMs);
              break;
            }

            // Smooth musical curve deceleration across totalBeats using user-shaped curveExp
            const tNorm = Math.min(1, state.ritardBeatProgress / totalBeats);
            const expVal = Math.max(0.4, Math.min(2.6, Number(state.ritardCurveExp) || 1.35));
            const eased = Math.pow(tNorm, expVal);
            const startBpm = Math.max(40, Number(state.ritardStartBpm) || state.baseAnchorBpm || state.bpm);
            const endFactor = Math.max(0.35, Math.min(0.85, (Number(state.ritardEndPct) || 55) / 100));
            const targetEndBpm = Math.max(35, Math.round(startBpm * endFactor));
            const nextBpm = Math.max(35, Math.round(startBpm - (startBpm - targetEndBpm) * eased));
            setBpm(nextBpm, false, true);

            const autoSubThresh = Math.max(40, Math.min(100, Number(state.ritardAutoSubBpm) || 65));
            if (state.ritardAutoSubEnabled !== false && nextBpm < autoSubThresh && state.subdivisionPattern === 'quarter' && state.ritardBeatProgress < totalBeats) {
              if (!state.ritardSavedSubPattern) state.ritardSavedSubPattern = state.subdivisionPattern;
              state.pendingSubdivisionPattern = 'eighth';
            }
          } else if (state.expressionMode === 'accel') {
            const totalBeats = Math.max(2, Number(state.accelTotalBeats) || 6);
            state.accelBeatProgress = (state.accelBeatProgress || 0) + 1;
            const tNorm = Math.min(1, state.accelBeatProgress / totalBeats);
            const expVal = Math.max(0.4, Math.min(2.6, Number(state.accelCurveExp) || 1.25));
            const eased = Math.pow(tNorm, expVal);
            const startBpm = Math.max(30, Number(state.accelStartBpm) || state.baseAnchorBpm || state.bpm);
            const endFactor = Math.max(1.10, Math.min(1.80, (Number(state.accelEndPct) || 125) / 100));
            const targetEndBpm = Math.min(280, Math.round(startBpm * endFactor));
            const nextBpm = Math.min(280, Math.round(startBpm + (targetEndBpm - startBpm) * eased));
            setBpm(nextBpm, false, true);
            if (state.accelBeatProgress >= totalBeats) {
              // Arrived cleanly at target accelerated tempo — lock steady at target BPM
              state.expressionMode = 'none';
              refreshExpressionButtonsUI();
              transitionStatusEl.textContent = `ACCEL. DONE → ${state.bpm} BPM`;
            }
          }
        }

        const stepDur = getStepDurationSec(state.currentSubStep);
        state.nextNoteTime += (Number.isFinite(stepDur) && stepDur > 0.015) ? stepDur : 0.05;
        state.currentSubStep += 1;
        if (state.currentSubStep >= subCount) {
          state.currentSubStep = 0;
          state.currentBeat += 1;
          if (state.currentBeat >= state.beatsPerBar) {
            state.currentBeat = 0;
            state.currentBarNumber += 1;
          }
        }
      }

      // Cap remaining percussion lookahead just before Beat 1 so handleBarDownbeatTransitions re-locks first
      const percHorizon = (state.percRate >= 1 && state.currentBeat === 0 && state.currentSubStep === 0)
        ? Math.min(horizon, state.nextNoteTime - 0.0005)
        : horizon;
      drainPercussionUpTo(percHorizon);
      flushUiQueues();
      updateDataProgressMeter();
    }

    function flushUiQueues() {
      if (!audioCtx) return;
      const now = audioCtx.currentTime;
      // Fire the beat light / step highlight at the ACTUAL scheduled note time (tiny 4ms
      // lead for frame render). The old +15ms lookahead made the light lead the click by
      // ~15ms, so the visual felt out of sync with the sound you actually hear.
      while (uiQueue.length && uiQueue[0].time <= now + 0.004) {
        const item = uiQueue.shift();
        renderBeatIndicator(item.beatIndex, item.subStepIndex, item.isBeat1);
      }
      while (seqUiQueue.length && seqUiQueue[0].time <= now + 0.004) {
        const item = seqUiQueue.shift();
        highlightSequencerStep(item.stepIdx);
      }
    }

    async function resyncDownbeatToBeat1() {
      state.expressionMode = 'none';
      state.ritardAutoStopScheduled = false;
      clearTimeout(state.ritardAutoStopTimer);
      if (typeof restoreRitardAutoSubIfNeeded === 'function') restoreRitardAutoSubIfNeeded(true);
      state.pendingSubdivisionPattern = null;
      refreshExpressionButtonsUI();
      if (!state.isRunning) return await startMasterClock();
      await initAudioGraph();
      await ensureAudioRunning();
      // Cancel any future clicks already pre-scheduled in the lookahead window so Beat 1 snaps cleanly with zero double-hit
      cancelScheduledFutureClicks();
      const snap = audioCtx.currentTime + 0.005;
      uiQueue.length = 0; seqUiQueue.length = 0;
      state.currentBeat = 0; state.currentSubStep = 0; state.nextNoteTime = snap;
      state.seqStepIndex = 0; state.nextSeqStepTime = snap;
      if (state.armDataNextBar) {
        startDataTrackAtDownbeat(snap);
        document.getElementById('transitionStatus').textContent = 'DATA STARTED';
        return;
      }
      if (state.isDataPlaying && state.exitToLiveNextBar) {
        exitDataToLiveAtDownbeat(snap);
      }
      // Run scheduler immediately so Beat 1 fires right away (~5ms) at the exact same BPM
      scheduler();
      document.getElementById('transitionStatus').textContent = `BEAT 1 SYNCED (${state.bpm} BPM)`;
    }

    let masterClockStarting = false;
    async function startMasterClock() {
      if (masterClockStarting || (state.isRunning && (schedulerTimer || schedulerWorker))) return;
      masterClockStarting = true;
      try { await startMasterClockImpl(); } finally { masterClockStarting = false; }
    }

    async function startMasterClockImpl() {
      await initAudioGraph();
      await ensureAudioRunning();
      // Ensure ONLY the active metronome kit (~150 KB) + active percussion pattern are decoded
      // before Beat 1 so pressing PLAY starts immediately (never blocked by 29 MB of SFX WAVs).
      await ensureActiveMetroKitLoaded();
      if (state.percPlaying) await ensurePatternBuffersLoaded();
      ensureBundledSamplesLoaded().catch(() => {});
      await requestScreenWakeLock();
      state.ritardAutoStopScheduled = false;
      clearTimeout(state.ritardAutoStopTimer);
      if (state.expressionMode !== 'ritard' && typeof restoreRitardAutoSubIfNeeded === 'function') {
        restoreRitardAutoSubIfNeeded(true);
      }
      const startTime = audioCtx.currentTime + 0.085;
      state.isRunning = true;
      state.currentBeat = 0; state.currentSubStep = 0; state.nextNoteTime = startTime;
      state.seqStepIndex = 0; state.nextSeqStepTime = startTime;
      if (state.percPlaying) applyPercGains(startTime);
      scheduler();
      startSchedulerTimer();
      updateToggleButton(); updateModeBadge();
    }

    function stopMasterClock() {
      state.pendingPercPresetKey = null;
      setPercPlaying(false);
      state.isRunning = false; state.armDataNextBar = false; state.exitToLiveNextBar = false;
      state.queuedManualNextSong = null;
      state.voiceCountState = 'idle';
      state.voiceCountBeatsLeft = 0;
      state.armNextTempoCountIn = false;
      state.nextTempoCountInActive = false;
      if (state.activeOneBarCut) {
        state.beatsPerBar = state.activeOneBarCut.prevBeats;
        state.beatUnit = state.activeOneBarCut.prevUnit;
        state.activeOneBarCut = null;
        buildBeatLeds();
      }
      state.pendingOneBarCut = null;
      updateOneBarCutButtonsUI();
      updateVoiceCountButtonUI();
      state.expressionMode = 'none';
      state.pendingATempoCountIn = false;
      state.pendingATempoBpm = null;
      state.ritardAutoStopScheduled = false;
      clearTimeout(state.ritardAutoStopTimer);
      if (typeof restoreRitardAutoSubIfNeeded === 'function') restoreRitardAutoSubIfNeeded(true);
      state.pendingSubdivisionPattern = null;
      refreshExpressionButtonsUI();
      stopDataSourceImmediate();
      stopSchedulerTimer();
      if (typeof cancelScheduledFutureClicks === 'function') cancelScheduledFutureClicks();
      releaseScreenWakeLock();
      uiQueue.length = 0; seqUiQueue.length = 0;
      clearBeatLights(); highlightSequencerStep(-1);
      updateToggleButton(); updateModeBadge(); renderLiveQueuePanel();
    }

    const metroSlotFileInput = document.getElementById('metroSlotFileInput');
    const stepLen8Btn = document.getElementById('stepLen8Btn');
    const stepLen16Btn = document.getElementById('stepLen16Btn');
    const stepLen32Btn = document.getElementById('stepLen32Btn');
    const seqPageBar1Btn = document.getElementById('seqPageBar1Btn');
    const seqPageBar2Btn = document.getElementById('seqPageBar2Btn');
    const copyBar1To2Btn = document.getElementById('copyBar1To2Btn');
    const shiftLeftBtn = document.getElementById('shiftLeftBtn');
    const shiftRightBtn = document.getElementById('shiftRightBtn');
    const copyHalfBtn = document.getElementById('copyHalfBtn');
    const sequencerGridEl = document.getElementById('sequencerGrid');
    const layerSampleInput = document.getElementById('layerSampleInput');
    const tempoMapListEl = document.getElementById('tempoMapList');
    const songTitleInput = document.getElementById('songTitleInput');
    const importJsonInput = document.getElementById('importJsonInput');
    const panicMuteBtn = document.getElementById('panicMuteBtn');
    const resyncBeat1Btn = document.getElementById('resyncBeat1Btn');
    const stageLockBtn = document.getElementById('stageLockBtn');
    const ritardBtn = document.getElementById('ritardBtn');
    const accelBtn = document.getElementById('accelBtn');
    const holdFermataBtn = document.getElementById('holdFermataBtn');
    const aTempoBtn = document.getElementById('aTempoBtn');
    const toggleTempoMapBtn = document.getElementById('toggleTempoMapBtn');
    const bpmDisplay = document.getElementById('bpmDisplay');
    const toggleBtn = document.getElementById('toggleBtn');
    const tapBtn = document.getElementById('tapBtn');
    const beatLedsEl = document.getElementById('beatLeds');
    const barQuickMapEl = document.getElementById('barQuickMap');
    const subIndicatorEl = document.getElementById('subIndicator');
    const modeBadgeEl = document.getElementById('modeBadge');
    const transitionStatusEl = document.getElementById('transitionStatus');
    const armDataBtn = document.getElementById('armDataBtn');
    const autoHandoffBtn = document.getElementById('autoHandoffBtn');
    const pitchSelectEl = document.getElementById('pitchSelect');
    const dataSpeedSelectEl = document.getElementById('dataSpeedSelect');

    function refreshExpressionButtonsUI() {
      ritardBtn.classList.toggle('active-expr', state.expressionMode === 'ritard');
      accelBtn.classList.toggle('active-expr', state.expressionMode === 'accel');
      holdFermataBtn.classList.toggle('active-expr', state.expressionMode === 'hold');
      if (typeof aTempoBtn !== 'undefined' && aTempoBtn) {
        aTempoBtn.classList.toggle('active-expr', Boolean(state.pendingATempoCountIn));
      }
      updateModeBadge();
    }

    function restoreRitardAutoSubIfNeeded(immediate = false) {
      if (state.pendingSubdivisionPattern === 'eighth' && state.ritardSavedSubPattern) {
        state.pendingSubdivisionPattern = null;
      }
      if (!state.ritardSavedSubPattern) return;
      const prevPat = state.ritardSavedSubPattern;
      state.ritardSavedSubPattern = null;
      if (!SUBDIVISION_PATTERNS[prevPat]) return;
      if (immediate || !state.isRunning || state.isDataPlaying) {
        state.pendingSubdivisionPattern = null;
        state.subdivisionPattern = prevPat;
        state.subdivision = SUBDIVISION_PATTERNS[prevPat].durations.length;
        applySubdivisionPatternUI();
      } else {
        state.pendingSubdivisionPattern = prevPat;
      }
    }

    const EXPR_CURVE_PRESETS = {
      ritard: [
        { id: 'pop1',    label: 'จบป๊อป\n1 ห้อง',       bars: 1, endPct: 55, exp: 1.35 },
        { id: 'deep1',   label: 'ยืดลึก\n1 ห้อง',       bars: 1, endPct: 40, exp: 2.00 },
        { id: 'ballad2', label: 'บัลลาด\n2 ห้อง',       bars: 2, endPct: 45, exp: 1.60 },
        { id: 'long3',   label: 'ยืดยาว\n3 ห้อง',       bars: 3, endPct: 42, exp: 1.50 },
        { id: 'grand4',  label: 'จบอลังการ\n4 ห้อง',    bars: 4, endPct: 40, exp: 1.40 }
      ],
      accel: [
        { id: 'hook1',   label: 'เข้าฮุค\n1 ห้อง',      bars: 1, endPct: 120, exp: 1.20 },
        { id: 'surge1',  label: 'พุ่งท้าย\n1 ห้อง',      bars: 1, endPct: 130, exp: 2.00 },
        { id: 'dance2',  label: 'รำวง/โจ๊ะ\n2 ห้อง',    bars: 2, endPct: 135, exp: 1.00 },
        { id: 'climax3', label: 'เร่งยาว\n3 ห้อง',       bars: 3, endPct: 145, exp: 1.35 },
        { id: 'concert4',label: 'คอนเสิร์ต\n4 ห้อง',    bars: 4, endPct: 155, exp: 1.30 }
      ]
    };

    let exprEditorTab = 'ritard'; // 'ritard' | 'accel'
    let exprCurveDragHandle = null; // 'knee' | 'end' | null

    function getExprCurveParams() {
      if (exprEditorTab === 'ritard') {
        return { bars: state.ritardBars, endPct: state.ritardEndPct, exp: state.ritardCurveExp };
      }
      return { bars: state.accelBars, endPct: state.accelEndPct, exp: state.accelCurveExp };
    }

    function drawExprCurveGraph() {
      const canvas = document.getElementById('exprCurveCanvas');
      if (!canvas) return;
      const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
      const w = Math.max(260, canvas.clientWidth || 540);
      const h = Math.max(160, canvas.clientHeight || 210);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      const ctx = canvas.getContext('2d');
      ctx.save();
      ctx.scale(dpr, dpr);

      const isRit = exprEditorTab === 'ritard';
      const accent = isRit ? '#f0a13a' : '#38bdf8';
      const accentFill = isRit ? 'rgba(240, 161, 58, 0.16)' : 'rgba(56, 189, 248, 0.16)';
      const { bars, endPct, exp } = getExprCurveParams();
      const baseBpm = Math.max(40, Math.round(state.baseAnchorBpm || state.bpm || 120));
      const targetBpm = isRit
        ? Math.max(35, Math.round(baseBpm * (endPct / 100)))
        : Math.min(280, Math.round(baseBpm * (endPct / 100)));

      // Plot area padding
      const padL = 44, padR = 20, padT = 18, padB = 26;
      const plotW = w - padL - padR;
      const plotH = h - padT - padB;
      const minY = isRit ? Math.max(25, Math.min(35, targetBpm - 10)) : Math.max(30, baseBpm - 10);
      const maxY = isRit ? baseBpm + 10 : Math.min(290, Math.max(targetBpm + 15, Math.round(baseBpm * 1.85)));

      const bpmToY = (b) => padT + plotH * (1 - (b - minY) / Math.max(1, maxY - minY));
      const tToX = (t) => padL + plotW * t;

      // Dark studio grid background
      ctx.fillStyle = '#070a0f';
      ctx.fillRect(0, 0, w, h);

      // Horizontal BPM gridlines
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'right';
      const yTicks = 4;
      for (let i = 0; i <= yTicks; i++) {
        const ratio = i / yTicks;
        const bVal = Math.round(minY + (maxY - minY) * (1 - ratio));
        const y = padT + plotH * ratio;
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(w - padR, y); ctx.stroke();
        ctx.fillStyle = '#64748b';
        ctx.fillText(String(bVal), padL - 6, y + 3);
      }

      // Vertical beat gridlines
      const totalBeats = Math.max(2, Math.round(bars * (state.beatsPerBar || 4)));
      ctx.textAlign = 'center';
      for (let b = 0; b <= totalBeats; b++) {
        const x = tToX(b / totalBeats);
        const isBarLine = (b % (state.beatsPerBar || 4)) === 0;
        ctx.strokeStyle = isBarLine ? 'rgba(148, 163, 184, 0.28)' : 'rgba(148, 163, 184, 0.1)';
        ctx.lineWidth = isBarLine ? 1.2 : 1;
        ctx.beginPath(); ctx.moveTo(x, padT); ctx.lineTo(x, padT + plotH); ctx.stroke();
        if (b === 0 || b === totalBeats || isBarLine || totalBeats <= 6) {
          const barNum = Math.floor(b / (state.beatsPerBar || 4)) + 1;
          ctx.fillStyle = b === totalBeats ? accent : '#64748b';
          const lbl = b === 0 ? 'BAR 1' : (b === totalBeats ? (isRit ? `BAR ${barNum} (B1 จบ)` : `BAR ${barNum}`) : (isBarLine ? `BAR ${barNum}` : `B${b}`));
          ctx.fillText(lbl, x, h - 8);
        }
      }

      // Auto 1/8 Sub threshold line on RIT. tab
      if (isRit && state.ritardAutoSubEnabled !== false) {
        const subY = bpmToY(state.ritardAutoSubBpm || 65);
        if (subY >= padT && subY <= padT + plotH) {
          ctx.save();
          ctx.setLineDash([5, 4]);
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
          ctx.lineWidth = 1.4;
          ctx.beginPath(); ctx.moveTo(padL, subY); ctx.lineTo(w - padR, subY); ctx.stroke();
          ctx.fillStyle = '#38bdf8';
          ctx.textAlign = 'left';
          ctx.fillText(`AUTO 1/8 (< ${state.ritardAutoSubBpm} BPM)`, padL + 6, subY - 5);
          ctx.restore();
        }
      }

      // Linear reference diagonal (like compressor 1:1 line)
      ctx.save();
      ctx.setLineDash([3, 4]);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(tToX(0), bpmToY(baseBpm));
      ctx.lineTo(tToX(1), bpmToY(targetBpm));
      ctx.stroke();
      ctx.restore();

      const evalBpm = (t) => {
        const e = Math.pow(Math.max(0, Math.min(1, t)), exp);
        return isRit
          ? baseBpm - (baseBpm - targetBpm) * e
          : baseBpm + (targetBpm - baseBpm) * e;
      };

      // Shaded fill under curve
      ctx.beginPath();
      ctx.moveTo(tToX(0), padT + plotH);
      for (let i = 0; i <= 60; i++) {
        const t = i / 60;
        ctx.lineTo(tToX(t), bpmToY(evalBpm(t)));
      }
      ctx.lineTo(tToX(1), padT + plotH);
      ctx.closePath();
      ctx.fillStyle = accentFill;
      ctx.fill();

      // Main glowing curve line
      ctx.beginPath();
      for (let i = 0; i <= 60; i++) {
        const t = i / 60;
        const x = tToX(t);
        const y = bpmToY(evalBpm(t));
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = accent;
      ctx.lineWidth = 3;
      ctx.stroke();

      // Beat step dots along the curve
      for (let b = 0; b <= totalBeats; b++) {
        const t = b / totalBeats;
        const x = tToX(t);
        const y = bpmToY(evalBpm(t));
        ctx.beginPath();
        ctx.arc(x, y, 3.5, 0, Math.PI * 2);
        ctx.fillStyle = '#0f172a';
        ctx.fill();
        ctx.strokeStyle = accent;
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // Draggable Handle 1: KNEE (t = 0.5)
      const kneeX = tToX(0.5);
      const kneeY = bpmToY(evalBpm(0.5));
      ctx.beginPath();
      ctx.arc(kneeX, kneeY, 10, 0, Math.PI * 2);
      ctx.fillStyle = exprCurveDragHandle === 'knee' ? '#ffffff' : accent;
      ctx.fill();
      ctx.strokeStyle = '#0b0f16';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = '#e2e8f0';
      ctx.textAlign = 'center';
      ctx.fillText('KNEE', kneeX, kneeY - 14);

      // Draggable Handle 2: END TARGET (t = 1.0)
      const endX = tToX(1);
      const endY = bpmToY(targetBpm);
      ctx.beginPath();
      ctx.arc(endX, endY, 10, 0, Math.PI * 2);
      ctx.fillStyle = exprCurveDragHandle === 'end' ? '#ffffff' : '#22c55e';
      ctx.fill();
      ctx.strokeStyle = '#0b0f16';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = '#4ade80';
      ctx.textAlign = 'right';
      ctx.fillText(`${targetBpm} BPM`, endX - 14, endY + 4);

      ctx.restore();

      const sumEl = document.getElementById('exprGraphSummary');
      if (sumEl) {
        sumEl.textContent = `${bars} BAR · ${baseBpm} → ${targetBpm} BPM`;
        sumEl.style.color = accent;
      }
    }

    function renderExprCurveEditorUI() {
      const bd = document.getElementById('exprSettingsBackdrop');
      const isRit = exprEditorTab === 'ritard';
      if (bd) bd.classList.toggle('mode-accel', !isRit);
      document.getElementById('exprTabRitBtn').className = isRit ? 'active-rit' : '';
      document.getElementById('exprTabAccelBtn').className = !isRit ? 'active-accel' : '';
      document.getElementById('exprRitAutoSubBox').style.display = isRit ? '' : 'none';

      const { bars, endPct, exp } = getExprCurveParams();
      document.querySelectorAll('#exprBarsStrip [data-expr-bars]').forEach((b) => {
        b.classList.toggle('btn-on', Number(b.dataset.exprBars) === bars);
      });

      const grid = document.getElementById('exprPresetsGrid');
      const list = EXPR_CURVE_PRESETS[exprEditorTab] || [];
      grid.innerHTML = '';
      list.forEach((p) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.style.whiteSpace = 'pre-line';
        btn.textContent = p.label;
        const isMatch = p.bars === bars && p.endPct === endPct && Math.abs(p.exp - exp) < 0.08;
        if (isMatch) btn.classList.add('active-preset');
        btn.addEventListener('click', () => {
          if (isRit) {
            state.ritardBars = p.bars;
            state.ritardEndPct = p.endPct;
            state.ritardCurveExp = p.exp;
          } else {
            state.accelBars = p.bars;
            state.accelEndPct = p.endPct;
            state.accelCurveExp = p.exp;
          }
          renderExprCurveEditorUI();
          persistConsolePreferences();
        });
        grid.appendChild(btn);
      });

      document.getElementById('exprRitAutoSubChk').checked = state.ritardAutoSubEnabled !== false;
      document.getElementById('exprRitAutoSubSlider').value = state.ritardAutoSubBpm;
      document.getElementById('exprRitAutoSubVal').textContent = `${state.ritardAutoSubBpm} BPM`;

      requestAnimationFrame(drawExprCurveGraph);
    }

    function openExprSettingsModal(tabMode = 'ritard') {
      exprEditorTab = tabMode === 'accel' ? 'accel' : 'ritard';
      const bd = document.getElementById('exprSettingsBackdrop');
      if (bd) bd.classList.add('open');
      renderExprCurveEditorUI();
    }

    function bindLongPressForExprBtn(btn, tabMode) {
      let timer = null;
      let startX = 0;
      let startY = 0;
      let didHold = false;
      btn.addEventListener('pointerdown', (e) => {
        didHold = false;
        startX = e.clientX;
        startY = e.clientY;
        clearTimeout(timer);
        timer = setTimeout(() => {
          didHold = true;
          openExprSettingsModal(tabMode);
        }, 480);
      });
      btn.addEventListener('pointermove', (e) => {
        if (!timer) return;
        if (Math.hypot(e.clientX - startX, e.clientY - startY) > 14) {
          clearTimeout(timer);
          timer = null;
        }
      });
      const cancel = () => { if (timer) { clearTimeout(timer); timer = null; } };
      btn.addEventListener('pointerup', cancel);
      btn.addEventListener('pointercancel', cancel);
      btn.addEventListener('click', (e) => {
        if (didHold) {
          e.preventDefault();
          e.stopImmediatePropagation();
          didHold = false;
        }
      }, true);
    }
    bindLongPressForExprBtn(ritardBtn, 'ritard');
    bindLongPressForExprBtn(accelBtn, 'accel');

    document.getElementById('exprTabRitBtn').addEventListener('click', () => { exprEditorTab = 'ritard'; renderExprCurveEditorUI(); });
    document.getElementById('exprTabAccelBtn').addEventListener('click', () => { exprEditorTab = 'accel'; renderExprCurveEditorUI(); });

    document.querySelectorAll('#exprBarsStrip [data-expr-bars]').forEach((b) => {
      b.addEventListener('click', () => {
        const val = Number(b.dataset.exprBars) || 1;
        if (exprEditorTab === 'ritard') state.ritardBars = val;
        else state.accelBars = val;
        renderExprCurveEditorUI();
        persistConsolePreferences();
      });
    });

    document.getElementById('exprSettingsCloseBtn').addEventListener('click', () => {
      document.getElementById('exprSettingsBackdrop').classList.remove('open');
      persistConsolePreferences();
    });
    document.getElementById('exprSettingsBackdrop').addEventListener('click', (e) => {
      if (e.target.id === 'exprSettingsBackdrop') {
        e.target.classList.remove('open');
        persistConsolePreferences();
      }
    });
    document.getElementById('exprRitAutoSubChk').addEventListener('change', (e) => {
      state.ritardAutoSubEnabled = e.target.checked;
      drawExprCurveGraph();
      persistConsolePreferences();
    });
    document.getElementById('exprRitAutoSubSlider').addEventListener('input', (e) => {
      state.ritardAutoSubBpm = Number(e.target.value) || 65;
      document.getElementById('exprRitAutoSubVal').textContent = `${state.ritardAutoSubBpm} BPM`;
      drawExprCurveGraph();
    });

    // Interactive touch/mouse dragging on #exprCurveCanvas (Knee handle + End Target handle)
    const exprCurveCanvas = document.getElementById('exprCurveCanvas');
    const applyExprCurvePointer = (clientX, clientY) => {
      if (!exprCurveDragHandle) return;
      const rect = exprCurveCanvas.getBoundingClientRect();
      const padL = 44, padR = 20, padT = 18, padB = 26;
      const plotH = Math.max(40, rect.height - padT - padB);
      const normY = Math.max(0, Math.min(1, (clientY - rect.top - padT) / plotH)); // 0 = top, 1 = bottom
      const isRit = exprEditorTab === 'ritard';
      const baseBpm = Math.max(40, Math.round(state.baseAnchorBpm || state.bpm || 120));

      if (exprCurveDragHandle === 'end') {
        if (isRit) {
          // Top = 85% (gentle), Bottom = 35% (deep)
          state.ritardEndPct = Math.round((85 - normY * 50) / 5) * 5;
          state.ritardEndPct = Math.max(35, Math.min(85, state.ritardEndPct));
        } else {
          // Bottom = 110% (gentle), Top = 180% (fast)
          state.accelEndPct = Math.round((180 - normY * 70) / 5) * 5;
          state.accelEndPct = Math.max(110, Math.min(180, state.accelEndPct));
        }
      } else if (exprCurveDragHandle === 'knee') {
        // Dragging knee up/down bends curve exponent smoothly between 0.45 and 2.5
        const ratio = isRit ? (1 - normY) : normY;
        const exp = Number((0.45 + ratio * 2.05).toFixed(2));
        if (isRit) state.ritardCurveExp = Math.max(0.45, Math.min(2.5, exp));
        else state.accelCurveExp = Math.max(0.45, Math.min(2.5, exp));
      }
      renderExprCurveEditorUI();
    };
    exprCurveCanvas.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try { exprCurveCanvas.setPointerCapture(e.pointerId); } catch (_) {}
      const rect = exprCurveCanvas.getBoundingClientRect();
      const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
      exprCurveDragHandle = relX > 0.72 ? 'end' : 'knee';
      applyExprCurvePointer(e.clientX, e.clientY);
    });
    exprCurveCanvas.addEventListener('pointermove', (e) => {
      if (!exprCurveDragHandle) return;
      e.preventDefault();
      applyExprCurvePointer(e.clientX, e.clientY);
    });
    const finishExprCurveDrag = () => {
      if (!exprCurveDragHandle) return;
      exprCurveDragHandle = null;
      drawExprCurveGraph();
      persistConsolePreferences();
    };
    exprCurveCanvas.addEventListener('pointerup', finishExprCurveDrag);
    exprCurveCanvas.addEventListener('pointercancel', finishExprCurveDrag);

    ritardBtn.addEventListener('click', () => {
      if (!state.baseAnchorBpm) state.baseAnchorBpm = state.bpm;
      const turningOn = state.expressionMode !== 'ritard';
      state.expressionMode = turningOn ? 'ritard' : 'none';
      state.ritardAutoStopScheduled = false;
      clearTimeout(state.ritardAutoStopTimer);
      if (!turningOn) {
        restoreRitardAutoSubIfNeeded(false);
      } else {
        const bpb = Math.max(1, state.beatsPerBar || 4);
        const barsWanted = Math.max(1, Math.min(4, Math.round(Number(state.ritardBars) || 1)));
        const curBeatMod = ((state.currentBeat || 0) % bpb + bpb) % bpb;
        const beatsLeftInCurrentBar = Math.max(1, bpb - curBeatMod);
        state.ritardStartBpm = state.bpm;
        state.ritardTotalBeats = beatsLeftInCurrentBar + (barsWanted - 1) * bpb;
        state.ritardBeatProgress = 0;
        transitionStatusEl.textContent = `RIT. ${barsWanted} BAR → BEAT 1 STOP`;
      }
      refreshExpressionButtonsUI();
    });

    accelBtn.addEventListener('click', () => {
      if (!state.baseAnchorBpm) state.baseAnchorBpm = state.bpm;
      const turningOn = state.expressionMode !== 'accel';
      state.expressionMode = turningOn ? 'accel' : 'none';
      if (turningOn) {
        restoreRitardAutoSubIfNeeded(false);
        const bpb = Math.max(1, state.beatsPerBar || 4);
        const barsWanted = Math.max(1, Math.min(4, Math.round(Number(state.accelBars) || 1)));
        state.accelStartBpm = state.bpm;
        state.accelTotalBeats = Math.max(2, barsWanted * bpb);
        state.accelBeatProgress = 0;
        transitionStatusEl.textContent = `ACCEL. ${state.accelBars} BAR → ${Math.min(280, Math.round(state.bpm * (state.accelEndPct / 100)))} BPM`;
      }
      refreshExpressionButtonsUI();
    });

    function resumeFromHoldAtBeat1() {
      state.currentBeat = 0;
      state.currentSubStep = 0;
      state.seqStepIndex = 0;
      uiQueue.length = 0;
      seqUiQueue.length = 0;
      if (audioCtx && state.isRunning && !state.isDataPlaying) {
        const startAt = audioCtx.currentTime + 0.015;
        state.nextNoteTime = startAt;
        state.nextSeqStepTime = startAt;
      }
      clearBeatLights();
    }

    holdFermataBtn.addEventListener('click', () => {
      if (state.isDataPlaying && state.expressionMode !== 'hold') {
        notify('HOLD ใช้ไม่ได้ขณะ Data Track กำลังเล่น');
        return;
      }
      if (!state.baseAnchorBpm) state.baseAnchorBpm = state.bpm;
      const wasHold = state.expressionMode === 'hold';
      state.expressionMode = wasHold ? 'none' : 'hold';
      if (wasHold) {
        resumeFromHoldAtBeat1();
      }
      refreshExpressionButtonsUI();
    });

    aTempoBtn.addEventListener('click', async () => {
      const wasHold = state.expressionMode === 'hold';
      const wasExpr = state.expressionMode !== 'none';
      const targetBpm = state.baseAnchorBpm || state.songBpm || 120;
      const bpmDriftedFromExpr = Boolean(state.baseAnchorBpm && Math.round(state.bpm) !== Math.round(targetBpm));
      const needCountIn = (wasExpr || bpmDriftedFromExpr) && !state.isDataPlaying;

      state.expressionMode = 'none';

      if (needCountIn && wasHold) {
        // Returning from HOLD (Fermata): unfreeze & count-in IMMEDIATELY on Beat 1
        state.pendingATempoCountIn = false;
        state.pendingATempoBpm = null;
        restoreRitardAutoSubIfNeeded(true);
        setBpm(targetBpm, false, true);
        await initAudioGraph();
        await ensureAudioRunning();
        if (!state.isRunning) {
          await startMasterClock();
        }
        resumeFromHoldAtBeat1();
        state.voiceCountState = 'counting';
        state.voiceCountBeatsLeft = Math.max(1, state.beatsPerBar || 4);
        updateVoiceCountButtonUI();
        refreshExpressionButtonsUI();
        transitionStatusEl.textContent = `A TEMPO · COUNT-IN ${state.beatsPerBar}/${state.beatUnit} (${state.bpm} BPM)`;
        return;
      }

      if (needCountIn && state.isRunning) {
        // Returning from RIT. / ACCEL. while clock is running: ALWAYS wait for current bar to finish, then count-in on Beat 1 of next bar
        state.pendingATempoCountIn = true;
        state.pendingATempoBpm = targetBpm;
        state.voiceCountState = 'armed';
        updateVoiceCountButtonUI();
        refreshExpressionButtonsUI();
        transitionStatusEl.textContent = `NEXT BAR: A TEMPO → ${targetBpm} BPM`;
        return;
      }

      // Clock not running (or no expression active): restore anchor BPM directly
      state.pendingATempoCountIn = false;
      state.pendingATempoBpm = null;
      setBpm(targetBpm, false, true);
      refreshExpressionButtonsUI();
      transitionStatusEl.textContent = `A TEMPO (${state.bpm} BPM)`;
    });

    function renderTempoMapList() {
      tempoMapListEl.innerHTML = '';
      if (!state.tempoMapCues.length) {
        tempoMapListEl.innerHTML = '<div class="dim-txt">No tempo/meter cues yet (add Bar + BPM + Meter above)</div>';
        return;
      }
      const sorted = [...state.tempoMapCues].sort((a, b) => a.bar - b.bar);
      sorted.forEach((cue, idx) => {
        const row = document.createElement('div');
        row.className = 'mini-row';
        const info = document.createElement('div');
        const s1 = document.createElement('strong');
        s1.textContent = `BAR ${cue.bar}`;
        const s2 = document.createElement('strong');
        s2.textContent = `${cue.beats}/${cue.unit}`;
        info.append(s1, document.createTextNode(` · ${cue.bpm} BPM · `), s2);
        row.appendChild(info);
        const grp = document.createElement('div');
        grp.style.display = 'flex'; grp.style.gap = '4px';

        const jmpBtn = document.createElement('button');
        jmpBtn.className = 'guard';
        jmpBtn.style.padding = '3px 7px';
        jmpBtn.style.fontSize = '0.72rem';
        jmpBtn.textContent = 'JUMP';
        jmpBtn.addEventListener('click', () => jumpToTargetBar(cue.bar));

        const delBtn = document.createElement('button');
        delBtn.className = 'btn-panic guard';
        delBtn.style.padding = '3px 7px';
        delBtn.style.fontSize = '0.72rem';
        delBtn.textContent = 'X';
        delBtn.addEventListener('click', () => {
          state.tempoMapCues = state.tempoMapCues.filter((c) => c !== cue);
          renderTempoMapList();
          persistConsolePreferences();
        });

        grp.append(jmpBtn, delBtn);
        row.appendChild(grp);
        tempoMapListEl.appendChild(row);
      });
      applyStageLockUI();
    }

    document.getElementById('addMapCueBtn').addEventListener('click', () => {
      const bar = Math.max(1, Math.min(999, Math.round(Number(document.getElementById('mapBarInput').value) || 1)));
      const bpm = Math.max(30, Math.min(280, Math.round(Number(document.getElementById('mapBpmInput').value) || state.bpm)));
      const [beats, unit] = document.getElementById('mapTsSelect').value.split('/').map(Number);

      state.tempoMapCues = state.tempoMapCues.filter((c) => c.bar !== bar);
      state.tempoMapCues.push({ bar, bpm, beats, unit });
      state.tempoMapCues.sort((a, b) => a.bar - b.bar);
      renderTempoMapList();
      persistConsolePreferences();
    });

    toggleTempoMapBtn.addEventListener('click', () => {
      state.tempoMapEnabled = !state.tempoMapEnabled;
      toggleTempoMapBtn.classList.toggle('btn-on', state.tempoMapEnabled);
      toggleTempoMapBtn.textContent = `MAP: ${state.tempoMapEnabled ? 'ON' : 'OFF'}`;
      persistConsolePreferences();
    });

    function buildBarQuickMap() {
      barQuickMapEl.innerHTML = '';
      for (let b = 1; b <= 8; b++) {
        const btn = document.createElement('button');
        btn.className = `bar-pick-btn guard ${b === state.currentBarNumber ? 'current-bar' : ''}`;
        btn.dataset.targetBar = b;
        btn.textContent = `B${b}`;
        btn.addEventListener('click', () => jumpToTargetBar(b));
        barQuickMapEl.appendChild(btn);
      }
      applyStageLockUI();
    }

    document.querySelectorAll('[data-bar-jump]').forEach((btn) => {
      btn.addEventListener('click', () => {
        jumpToTargetBar((state.currentBarNumber || 1) + Number(btn.dataset.barJump));
      });
    });

    document.getElementById('setOffsetNowBtn').addEventListener('click', () => {
      if (!state.dataBuffer) return;
      const { endSec } = getEffectiveTrimBounds();
      const cur = Math.max(0, Math.min(getCurrentDataFileSec(), endSec - 0.2));
      state.trimStartSec = Number(cur.toFixed(3));
      state.downbeatOffsetSec = state.trimStartSec;
      state.seekOffsetSec = 0;
      document.getElementById('offsetSecInput').value = state.trimStartSec.toFixed(3);
      relaunchDataAfterTrimChange();
      updateDataProgressMeter();
    });

    document.getElementById('resetDataGain100Btn').addEventListener('click', () => {
      state.dataGainL = 1.0;
      state.dataGainR = 1.0;
      document.getElementById('dataGainLSlider').value = 1.0;
      document.getElementById('dataGainRSlider').value = 1.0;
      document.getElementById('dataGainLVal').textContent = '100%';
      document.getElementById('dataGainRVal').textContent = '100%';
      applyDataGains();
      syncAllMixerSlidersUI();
      persistConsolePreferences();
      autoSaveLoadedSongMeta();
      try { if (typeof window.__scSyncLevelsFromState === 'function') window.__scSyncLevelsFromState(null, true); } catch (_) {}
    });

    let percGrooveSaveTimer = null;
    function autoSaveActivePercGroove() {
      clearTimeout(percGrooveSaveTimer);
      // Snapshot key + steps at schedule time: switching preset / pressing reset within the
      // debounce window must NOT write the new state into the old preset's slot (or vice versa).
      const savedKey = state.activePresetKey || 'samcha';
      const savedSteps = {};
      percussionInstruments.forEach((i) => { savedSteps[i.id] = [...i.steps]; });
      percGrooveSaveTimer = setTimeout(async () => {
        try {
          const key = savedKey;
          const snapshot = { ...savedSteps };
          if (key !== 'clear') {
            groovePresets[key] = snapshot;
            const savedAll = (await loadSettingFromDB('custom_perc_presets_v2')) || {};
            savedAll[key] = snapshot;
            await saveSettingToDB('custom_perc_presets_v2', savedAll);
            await savePercPresetMetaToDB(key);
          }
          await saveSettingToDB('custom_perc_groove', Object.keys(snapshot).map((id) => ({ id, steps: snapshot[id] })));
        } catch (_) {}
      }, 300);
    }

    function shiftAllPercussionSteps(direction) {
      const len = state.activeStepLength;
      percussionInstruments.forEach((inst) => {
        const slice = inst.steps.slice(0, len);
        if (direction < 0) slice.push(slice.shift());
        else slice.unshift(slice.pop());
        for (let i = 0; i < len; i++) inst.steps[i] = slice[i];
      });
      renderSequencerGrid();
      autoSaveActivePercGroove();
    }

    shiftLeftBtn.addEventListener('click', () => shiftAllPercussionSteps(-1));
    shiftRightBtn.addEventListener('click', () => shiftAllPercussionSteps(1));

    document.querySelectorAll('[data-slot-load]').forEach((btn) => {
      btn.addEventListener('click', () => {
        pendingMetroSlotKey = btn.dataset.slotLoad;
        metroSlotFileInput.value = '';
        metroSlotFileInput.click();
      });
    });

    metroSlotFileInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file || !pendingMetroSlotKey) return;
      const key = pendingMetroSlotKey;
      pendingMetroSlotKey = null;
      try {
        await initAudioGraph();
        await ensureAudioRunning();
        const raw = await file.arrayBuffer();
        metroSampleSlots[key].buffer = await decodeAudio(audioCtx, raw.slice(0));
        metroSampleSlots[key].name = file.name;
        await saveSettingToDB(`metro_slot_${key}`, { name: file.name, audioData: raw.slice(0) });
        refreshMetroSlotUI();
        notify(`บันทึกเสียง Metronome (${key.toUpperCase()}) เรียบร้อย ✓`);
      } catch (_) {
        notify('ไม่สามารถอ่านไฟล์เสียง Metronome นี้ได้');
      }
    });

    document.querySelectorAll('[data-slot-test]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await initAudioGraph();
        await ensureAudioRunning();
        await ensureActiveMetroKitLoaded();
        const slot = btn.dataset.slotTest;
        const vol = slot === 'accent' ? (state.metroAccentVol ?? 1.0) : (slot === 'beat' ? (state.metroBeatVol ?? 1.0) : (state.metroSubVol ?? 1.0));
        triggerMetroSlotType(slot, audioCtx.currentTime, vol);
      });
    });

    document.querySelectorAll('[data-slot-clr]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const key = btn.dataset.slotClr;
        const cap = key[0].toUpperCase() + key.slice(1);
        metroSampleSlots[key].buffer = null;
        metroSampleSlots[key].name = `Built-in ${cap}`;
        await saveSettingToDB(`metro_slot_${key}`, null);
        refreshMetroSlotUI();
      });
    });

    async function loadSavedMetroSlotsFromDB() {
      for (const key of ['accent', 'beat', 'sub']) {
        try {
          const saved = await loadSettingFromDB(`metro_slot_${key}`);
          if (saved && saved.audioData) {
            await initAudioGraph();
            metroSampleSlots[key].buffer = await decodeAudio(audioCtx, saved.audioData.slice(0));
            metroSampleSlots[key].name = saved.name || `Custom ${key}`;
          }
        } catch (_) {}
      }
      refreshMetroSlotUI();
    }

    document.getElementById('quickPickFileBtn').addEventListener('click', () => {
      const inp = document.getElementById('dataFileInput');
      inp.value = '';
      inp.click();
    });

    function setTrackEditOpen(forceState) {
      const bar = document.getElementById('trackEditBar');
      const trimBar = document.getElementById('trimBarRow');
      const trimActions = document.getElementById('trimEditActions');
      const barJumpSec = document.querySelector('.data-barjump-sec');
      if (!bar) return false;
      const next = (typeof forceState === 'boolean') ? forceState : !bar.classList.contains('open');
      bar.classList.toggle('open', next);
      if (trimBar) trimBar.classList.toggle('open', next);
      if (trimActions) trimActions.classList.toggle('open', next);
      if (barJumpSec) barJumpSec.classList.toggle('open', next);
      return next;
    }
    document.getElementById('toggleTrackEditBtn')?.addEventListener('click', () => setTrackEditOpen());
    document.getElementById('closeTrackEditBtn')?.addEventListener('click', () => setTrackEditOpen(false));
    document.getElementById('openTrimModalFromEditBtn')?.addEventListener('click', () => openTrimEditor());

    document.getElementById('addQueueSongsBtn').addEventListener('click', () => {
      const inp = document.getElementById('quickAddQueueInput');
      inp.value = '';
      inp.click();
    });

    document.getElementById('addQueueFolderBtn').addEventListener('click', () => {
      const inp = document.getElementById('quickAddFolderInput');
      inp.value = '';
      inp.click();
    });

    const AUDIO_EXT_RE = /\.(wav|mp3|m4a|aac|aif|aiff|flac|caf|ogg|opus|mp4)$/i;
    async function importFilesIntoQueue(rawFiles, fromFolder = false) {
      let files = Array.from(rawFiles || []).filter((f) => {
        if (!f || !f.name || f.name.startsWith('.')) return false;
        if (!fromFolder) return true;
        return (f.type && f.type.startsWith('audio/')) || AUDIO_EXT_RE.test(f.name);
      });
      if (!files.length) {
        if (fromFolder) notify('ไม่พบไฟล์เสียงในโฟลเดอร์ที่เลือก');
        return;
      }
      if (fromFolder) {
        files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
      }
      await initAudioGraph();
      await ensureAudioRunning();
      if (files.length > 1) notify(`กำลังนำเข้า ${files.length} เพลง...`, 2500);

      let firstAddedId = null;
      let firstAddedIdx = -1;
      let addedCount = 0;
      const failedFiles = [];

      for (const file of files) {
        perfBegin('import');
        try {
          const raw = await file.arrayBuffer();
          perfLap('import', 'read');
          const decoded = await decodeAudio(audioCtx, raw.slice(0));
          perfLap('import', 'decode');
          const detected = await analyzeRightChannelClicksAsync(decoded);
          perfLap('import', 'click');
          const title = file.name.replace(/\.[^/.]+$/, '').trim() || file.name;
          const savedTrim = await loadSettingFromDB(`trim_by_file::${file.name}`);
          const autoTrim = (savedTrim && savedTrim.trimStartSec != null && savedTrim.trimEndSec != null)
            ? null
            : detectTightWaveformTrim(decoded);
          const songBpm = detected.found ? detected.bpm : (savedTrim?.songBpm || 120);
          const trimStartSec = savedTrim?.trimStartSec ?? autoTrim.startSec;
          const trimEndSec = savedTrim?.trimEndSec ?? autoTrim.endSec;
          const songId = `song_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

          perfLap('import', 'trim');
          await saveSongRecordToDB({
            id: songId,
            title,
            fileName: file.name,
            audioData: raw,
            songBpm,
            downbeatOffsetSec: trimStartSec,
            trimStartSec,
            trimEndSec,
            pitchSemitones: 0,
            dataGainL: 1.0,
            dataGainR: 1.0,
            analysis: buildSongAnalysis(detected, computeWaveformPeaks(decoded))
          });

          const order = state.setlistItems.length;
          await addSetlistItemToDB({
            queueId: `q_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            songId,
            title,
            songBpm,
            pitchSemitones: 0,
            dataGainL: 1.0,
            dataGainR: 1.0,
            order
          });

          perfLap('import', 'store');
          state.setlistItems = await getAllSetlistItemsFromDB();
          addedCount++;
          if (!firstAddedId) {
            firstAddedId = songId;
            firstAddedIdx = state.setlistItems.length - 1;
          }
        } catch (err) { failedFiles.push(file.name); }
        perfEnd('import', { name: file.name, bytes: file.size || 0 });
      }
      if (addedCount > 0) notify(`เพิ่มเข้าคิวแล้ว ${addedCount} เพลง (พร้อมเล่นออฟไลน์ ✓)`);
      if (failedFiles.length) notify(`อ่านไฟล์ไม่ได้ (${failedFiles.length}): ${failedFiles.join(', ')}`, 6000);

      if (!state.dataBuffer && firstAddedId) {
        await recallSongById(firstAddedId, firstAddedIdx, false);
      } else {
        renderSetlistQueueList();
      }
      // New files are now in IndexedDB: refresh the offline-library counter and the picker list.
      refreshOfflineSongCountButton();
    }

    document.getElementById('quickAddQueueInput').addEventListener('change', (e) => importFilesIntoQueue(e.target.files, false));
    document.getElementById('quickAddFolderInput').addEventListener('change', (e) => importFilesIntoQueue(e.target.files, true));

    document.querySelectorAll('[data-right-tab]').forEach((tabBtn) => {
      tabBtn.addEventListener('click', () => {
        const target = tabBtn.dataset.rightTab;
        document.querySelectorAll('[data-right-tab]').forEach((b) => {
          const isActive = b === tabBtn;
          b.classList.toggle('active', isActive);
          b.setAttribute('aria-selected', String(isActive));
        });
        document.getElementById('view-metronome').classList.toggle('active', target === 'metronome');
        document.getElementById('view-percussion').classList.toggle('active', target === 'percussion');
        document.getElementById('view-setup').classList.toggle('active', target === 'setup');
        document.getElementById('view-mixer').classList.toggle('active', target === 'mixer');
        document.getElementById('rightPane').dataset.modeTheme = target;
        syncConsoleFullWidth();
        // Never silence percussion when switching between METRONOME, PERCUSSION, SETUP, MIXER

        if (target === 'percussion') {
          state.rightView = 'percussion';
          document.getElementById('rightViewTitle').textContent = 'PERCUSSION';
          engageAutoLinkedPercussionMode();
        } else if (target === 'setup') {
          state.rightView = 'setup';
          document.getElementById('rightViewTitle').textContent = 'SETUP';
          applyPercGains();
        } else if (target === 'mixer') {
          state.rightView = 'mixer';
          document.getElementById('rightViewTitle').textContent = 'MIXER';
          applyPercGains();
          if (typeof syncAllMixerSlidersUI === 'function') syncAllMixerSlidersUI();
          // Refresh the mixer console (faders / EQ / RTA / master) when switching to MIXER.
          try { if (typeof window.__scSyncConsole === 'function') window.__scSyncConsole(); } catch (_) {}
          try { if (typeof window.__scSyncLevelsFromState === 'function') window.__scSyncLevelsFromState(null, false); } catch (_) {}
        } else {
          state.rightView = 'metronome';
          document.getElementById('rightViewTitle').textContent = 'METRONOME';
          applyPercGains();
        }
        updateModeBadge();
      });
    });

    // Full-width MIXER (only while the mixer is open): hide the left DATA pane and let the
    // mixer console span the whole landscape screen so all channel faders are visible.
    function syncConsoleFullWidth() {
      const rp = document.getElementById('rightPane');
      document.body.classList.toggle('sc-mixer-full', !!(rp && rp.dataset.modeTheme === 'mixer'));
    }
    syncConsoleFullWidth();




    function ensure32StepsOnInstruments() {
      percussionInstruments.forEach((inst) => {
        if (!Array.isArray(inst.steps)) inst.steps = Array(32).fill(0);
        if (inst.steps.length === 16) inst.steps = [...inst.steps, ...inst.steps];
        while (inst.steps.length < MAX_SEQ_STEPS) inst.steps.push(0);
      });
    }
    ensure32StepsOnInstruments();

    const stepLen64Btn = document.getElementById('stepLen64Btn');
    const stepLen128Btn = document.getElementById('stepLen128Btn');

    function syncPercBarButtonsUI() {
      const bars = [1, 2, 4, 8].includes(state.percBars) ? state.percBars : 1;
      if (state.editingSeqBar >= bars) state.editingSeqBar = 0;
      stepLen8Btn.classList.toggle('btn-on', false);
      stepLen16Btn.classList.toggle('btn-on', bars === 1);
      stepLen32Btn.classList.toggle('btn-on', bars === 2);
      if (stepLen64Btn) stepLen64Btn.classList.toggle('btn-on', bars === 4);
      if (stepLen128Btn) stepLen128Btn.classList.toggle('btn-on', bars === 8);
      const isMulti = bars > 1;
      seqPageBar1Btn.style.display = isMulti ? '' : 'none';
      seqPageBar2Btn.style.display = isMulti ? '' : 'none';
      copyBar1To2Btn.style.display = isMulti ? '' : 'none';
      if (isMulti) {
        seqPageBar1Btn.textContent = `◀ BAR (${state.editingSeqBar + 1}/${bars})`;
        seqPageBar2Btn.textContent = `BAR ▶`;
        seqPageBar1Btn.classList.toggle('btn-on', state.editingSeqBar > 0);
        seqPageBar2Btn.classList.toggle('btn-on', state.editingSeqBar < bars - 1);
      }
    }

    function setStepLength(len) {
      state.percBars = len === 128 ? 8 : len === 64 ? 4 : len === 32 ? 2 : 1;
      state.activeStepLength = getPercTotalSteps();
      if (state.editingSeqBar >= state.percBars) state.editingSeqBar = 0;
      state.seqStepIndex = state.seqStepIndex % state.activeStepLength;
      syncPercBarButtonsUI();
      renderSequencerGrid();
      persistConsolePreferences();
    }

    stepLen8Btn.addEventListener('click', () => setStepLength(8));
    stepLen16Btn.addEventListener('click', () => setStepLength(16));
    stepLen32Btn.addEventListener('click', () => setStepLength(32));
    if (stepLen64Btn) stepLen64Btn.addEventListener('click', () => setStepLength(64));
    if (stepLen128Btn) stepLen128Btn.addEventListener('click', () => setStepLength(128));

    seqPageBar1Btn.addEventListener('click', () => {
      const bars = [1, 2, 4, 8].includes(state.percBars) ? state.percBars : 1;
      state.editingSeqBar = (state.editingSeqBar - 1 + bars) % bars;
      syncPercBarButtonsUI();
      renderSequencerGrid();
    });

    seqPageBar2Btn.addEventListener('click', () => {
      const bars = [1, 2, 4, 8].includes(state.percBars) ? state.percBars : 1;
      state.editingSeqBar = (state.editingSeqBar + 1) % bars;
      syncPercBarButtonsUI();
      renderSequencerGrid();
    });

    copyBar1To2Btn.addEventListener('click', () => {
      const barLen = getActivePercGrid().stepsPerBar;
      const bars = [1, 2, 4, 8].includes(state.percBars) ? state.percBars : 1;
      percussionInstruments.forEach((inst) => {
        for (let b = 1; b < bars; b++) {
          for (let i = 0; i < barLen; i++) inst.steps[b * barLen + i] = inst.steps[i];
        }
      });
      state.editingSeqBar = Math.min(1, bars - 1);
      syncPercBarButtonsUI();
      renderSequencerGrid();
      autoSaveActivePercGroove();
    });

    copyHalfBtn.addEventListener('click', () => {
      const barLen = getActivePercGrid().stepsPerBar;
      const half = Math.floor(barLen / 2);
      const off = state.percBars > 1 ? state.editingSeqBar * barLen : 0;
      percussionInstruments.forEach((inst) => {
        for (let i = 0; i < half; i++) inst.steps[off + i + half] = inst.steps[off + i];
      });
      renderSequencerGrid();
      autoSaveActivePercGroove();
    });

    function applyStageLockUI() {
      stageLockBtn.classList.toggle('btn-on', state.stageLocked);
      stageLockBtn.textContent = state.stageLocked ? 'LOCK: ON' : 'LOCK: OFF';
      stageLockBtn.setAttribute('aria-pressed', String(state.stageLocked));
      // Lock EVERYTHING performance-critical: buttons, selects, inputs, canvases, faders and the BPM keypad
      document.querySelectorAll('.guard, input[type="range"], #bpmKeypadBox').forEach((el) => {
        if (el.id === 'stageLockBtn') return;
        el.classList.toggle('locked-out', state.stageLocked);
        el.toggleAttribute('inert', state.stageLocked); // also blocks keyboard focus/activation
      });
      const finePointer = window.matchMedia('(pointer: fine)').matches;
      document.querySelectorAll('.live-queue-row').forEach((r) => { r.draggable = !state.stageLocked && finePointer; });
    }

    panicMuteBtn.addEventListener('click', async () => {
      await initAudioGraph();
      await ensureAudioRunning();
      state.panicMutedAll = !state.panicMutedAll;
      panicMuteBtn.classList.toggle('muted', state.panicMutedAll);
      panicMuteBtn.textContent = state.panicMutedAll ? 'UNMUTE ALL' : 'PANIC MUTE';
      panicMuteBtn.setAttribute('aria-pressed', String(state.panicMutedAll));
      applyPanicMuteGain();
      updateModeBadge();
    });

    resyncBeat1Btn.addEventListener('click', resyncDownbeatToBeat1);

    const keepAwakeBtn = document.getElementById('keepAwakeBtn');
    function updateKeepAwakeButtonUI() {
      if (!keepAwakeBtn) return;
      const on = Boolean(state.keepScreenAwake);
      keepAwakeBtn.classList.toggle('btn-on', on);
      keepAwakeBtn.setAttribute('aria-pressed', String(on));
      keepAwakeBtn.textContent = on ? '☀ จอค้าง: ON' : '☀ จอค้าง: OFF';
    }
    if (keepAwakeBtn) {
      keepAwakeBtn.addEventListener('click', async () => {
        state.keepScreenAwake = !state.keepScreenAwake;
        updateKeepAwakeButtonUI();
        persistConsolePreferences();
        if (state.keepScreenAwake) {
          await requestScreenWakeLock();
          if (typeof startBgAudioKeepAlive === 'function') { try { startBgAudioKeepAlive(); } catch (_) {} }
          notify('☀ ล็อกหน้าจอเปิดค้างไว้ตลอดเวลาแล้ว', 2400);
        } else {
          if (!state.isRunning && !state.isDataPlaying) releaseScreenWakeLock(true);
          notify('ปิดการล็อกหน้าจอค้างแล้ว', 2000);
        }
      });
    }
    // Re-engage Screen Wake Lock on first touch after page reload if user left it ON
    window.addEventListener('pointerdown', () => {
      if (state.keepScreenAwake && !wakeLockSentinel) {
        requestScreenWakeLock();
      }
    }, { passive: true });
    document.getElementById('metroBeat1Btn')?.addEventListener('click', resyncDownbeatToBeat1);
    stageLockBtn.addEventListener('click', () => { state.stageLocked = !state.stageLocked; applyStageLockUI(); });

    // Step values: 0 = off, 1/2/3 = S/M/H shortcuts, 4..127 = raw MIDI velocity (MPC-style, set by long-press + drag)
    function stepVelClass(v) { return v <= 0 ? '' : (v <= 3 ? 'lv' + v : (v <= 55 ? 'lv1' : (v <= 100 ? 'lv2' : 'lv3'))); }
    function getStepLabel(vel, stepIdx = -1) {
      if (vel >= 4) return String(Math.round(vel));
      if (vel === 1) return 'S';
      if (vel === 2) return 'M';
      if (vel === 3) return 'H';
      const g = getActivePercGrid();
      if (stepIdx >= 0 && stepIdx % g.stepsPerBeat === 0) {
        return g.compound68 ? String(stepIdx + 1) : String(Math.floor(stepIdx / g.stepsPerBeat) + 1);
      }
      return '';
    }

    let ezVelBrushMode = 'cycle'; // 'cycle' | '1' | '2' | '3'
    let ezSelectedInstId = null;

    function syncEzInstInspector() {
      const inst = percussionInstruments.find((i) => i.id === ezSelectedInstId) || percussionInstruments[0];
      if (!inst) return;
      ezSelectedInstId = inst.id;
      const nameEl = document.getElementById('ezSelectedInstName');
      const volS = document.getElementById('ezInstVolSlider');
      const volV = document.getElementById('ezInstVolVal');
      const tuneS = document.getElementById('ezInstTuneSlider');
      const tuneV = document.getElementById('ezInstTuneVal');
      const fmtTune = (c) => `${c > 0 ? '+' : ''}${(c / 100).toFixed(2)}st`;
      if (nameEl) nameEl.textContent = inst.name;
      if (volS) { volS.value = String(inst.gain ?? 1.0); volS.dataset.defaultValue = '1'; }
      if (volV) volV.textContent = `${Math.round((inst.gain ?? 1.0) * 100)}%`;
      if (tuneS) { tuneS.value = String(inst.tune || 0); tuneS.dataset.defaultValue = '0'; }
      if (tuneV) tuneV.textContent = fmtTune(inst.tune || 0);
      document.querySelectorAll('#sequencerGrid .pad-inst').forEach((el) => {
        el.classList.toggle('selected-inst', el.dataset.instId === inst.id);
      });
    }

    (function initEzEditorControls() {
      document.querySelectorAll('[data-vel-brush]').forEach((b) => {
        b.addEventListener('click', () => {
          ezVelBrushMode = b.dataset.velBrush || 'cycle';
          document.querySelectorAll('[data-vel-brush]').forEach((x) => x.classList.toggle('btn-on', x === b));
        });
      });
      const volS = document.getElementById('ezInstVolSlider');
      const volV = document.getElementById('ezInstVolVal');
      if (volS) {
        volS.addEventListener('input', (e) => {
          const inst = percussionInstruments.find((i) => i.id === ezSelectedInstId);
          if (!inst) return;
          inst.gain = Number(e.target.value);
          if (volV) volV.textContent = `${Math.round(inst.gain * 100)}%`;
          const badge = document.querySelector(`#sequencerGrid .pad-inst[data-inst-id="${inst.id}"] .pad-inst-badge`);
          if (badge) badge.textContent = `${Math.round(inst.gain * 100)}%`;
        });
        volS.addEventListener('change', () => savePercMixerGainsToDB());
      }
      const tuneS = document.getElementById('ezInstTuneSlider');
      const tuneV = document.getElementById('ezInstTuneVal');
      if (tuneS) {
        const fmtTune = (c) => `${c > 0 ? '+' : ''}${(c / 100).toFixed(2)}st`;
        tuneS.addEventListener('input', (e) => {
          const inst = percussionInstruments.find((i) => i.id === ezSelectedInstId);
          if (!inst) return;
          inst.tune = Number(e.target.value);
          if (tuneV) tuneV.textContent = fmtTune(inst.tune);
        });
        tuneS.addEventListener('change', async () => {
          const inst = percussionInstruments.find((i) => i.id === ezSelectedInstId);
          if (!inst) return;
          await initAudioGraph(); await ensureAudioRunning();
          await ensureInstrumentBuffers(inst);
          triggerPercussionLayer(inst, 3, audioCtx.currentTime, null, true);
          savePercTuneToDB();
        });
      }
    })();

    function stepVelBarPct(v) {
      if (!v || v <= 0) return 0;
      if (v === 1) return 38;
      if (v === 2) return 68;
      if (v === 3) return 100;
      return Math.max(14, Math.min(100, Math.round((v / 127) * 100)));
    }

    const percSelectedInstIds = new Set();

    function syncPercSelectedInstsForCurrentPattern() {
      percSelectedInstIds.clear();
      percussionInstruments.forEach((inst) => {
        if (Array.isArray(inst.steps) && inst.steps.some((v) => v > 0)) {
          percSelectedInstIds.add(inst.id);
        }
      });
      if (percSelectedInstIds.size === 0) {
        ['conga_hi', 'conga_lo', 'bongo_hi', 'cowbell'].forEach((id) => percSelectedInstIds.add(id));
      }
    }

    function renderEzInstPickerDrawer() {
      const drawer = document.getElementById('ezInstPickerDrawer');
      const toggleBtn = document.getElementById('ezToggleInstPickerBtn');
      const byInst = (id) => percussionInstruments.find((i) => i.id === id);
      const units = percOrderedUnits();
      const unitIdsOf = (u) => (u.type === 'group' ? u.grp.members.slice() : [u.inst.id]);

      // Count active families/singles for the toggle label.
      let visibleUnits = 0;
      units.forEach((u) => {
        const active = unitIdsOf(u).some((id) => {
          const m = byInst(id);
          return m && ((Array.isArray(m.steps) && m.steps.some((v) => v > 0)) || percSelectedInstIds.has(id));
        });
        if (active) visibleUnits += 1;
      });
      if (toggleBtn) {
        toggleBtn.textContent = `🥁 เครื่องดนตรี (${visibleUnits}/${units.length})`;
      }
      if (!drawer) return;
      const frag = document.createDocumentFragment();

      // Single-instrument chip (TAMBOURINE, CLAPS, and any non-grouped instrument).
      const makeChip = (inst) => {
        const hasNotes = Array.isArray(inst.steps) && inst.steps.some((v) => v > 0);
        const isAdded = percSelectedInstIds.has(inst.id);
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'ez-inst-chip' + (hasNotes ? ' has-notes' : (isAdded ? ' user-added' : ''));
        chip.textContent = (hasNotes ? '● ' : (isAdded ? '✓ ' : '+ ')) + inst.name;
        chip.addEventListener('click', () => {
          if (hasNotes) {
            notify(`${inst.name} มีโน้ตอยู่แล้ว — ลบโน้ตออกก่อนหากต้องการซ่อน`, 2200);
            return;
          }
          if (percSelectedInstIds.has(inst.id)) percSelectedInstIds.delete(inst.id);
          else percSelectedInstIds.add(inst.id);
          renderSequencerGrid(true);
        });
        return chip;
      };

      // Family chip: ONE tap adds the whole family, so the grid below shows every variant
      // of that family (e.g. tapping CONGA brings back all conga forms at once).
      const makeFamilyChip = (grp) => {
        const members = grp.members.map(byInst).filter(Boolean);
        const ids = members.map((m) => m.id);
        const noteIds = members.filter((m) => Array.isArray(m.steps) && m.steps.some((v) => v > 0)).map((m) => m.id);
        const allSelected = ids.length > 0 && ids.every((id) => percSelectedInstIds.has(id));
        const anySelected = ids.some((id) => percSelectedInstIds.has(id));
        const chip = document.createElement('button');
        chip.type = 'button';
        let cls = 'ez-inst-chip';
        let prefix = '+ ';
        if (allSelected) { cls += ' user-added'; prefix = '✓ '; }
        else if (anySelected) { cls += ' user-added'; prefix = '◐ '; }
        if (noteIds.length) cls += ' has-notes';
        chip.className = cls;
        chip.style.fontWeight = '700';
        chip.textContent = prefix + grp.label;
        chip.title = `${grp.label} · ${members.length} เสียง — กดครั้งเดียวเพื่อเพิ่มทั้งกลุ่ม`;
        chip.addEventListener('click', () => {
          if (!allSelected) {
            // Bring in EVERY variant of the family and expand it in the grid.
            ids.forEach((id) => percSelectedInstIds.add(id));
            percExpandedGroups.add(grp.id);
            renderSequencerGrid(true);
            return;
          }
          // Already fully shown: remove only the variants that have no notes.
          const removable = ids.filter((id) => !noteIds.includes(id));
          if (!removable.length) {
            notify(`${grp.label} มีโน้ตอยู่แล้ว — ลบโน้ตออกก่อนหากต้องการซ่อน`, 2200);
            return;
          }
          removable.forEach((id) => percSelectedInstIds.delete(id));
          percExpandedGroups.delete(grp.id);
          renderSequencerGrid(true);
        });
        return chip;
      };

      const groupTitle = (title, color) => {
        const h = document.createElement('div');
        h.textContent = title;
        h.style.fontWeight = 'bold';
        h.style.fontSize = '0.72rem';
        h.style.margin = '10px 4px 4px';
        h.style.padding = '4px 6px';
        h.style.color = color;
        h.style.borderBottom = '1px solid rgba(255,255,255,.15)';
        h.style.width = '100%';
        h.style.flexBasis = '100%';
        return h;
      };
      // Two categories (international / Thai), both remain fully usable together.
      const drawCat = (cat, title, color) => {
        const list = units.filter((u) => (PERC_CAT[(u.type === 'group' ? u.grp.members[0] : u.inst.id)] || 'int') === cat);
        if (!list.length) return;
        frag.appendChild(groupTitle(title, color));
        list.forEach((u) => {
          if (u.type === 'inst') frag.appendChild(makeChip(u.inst));
          else frag.appendChild(makeFamilyChip(u.grp));
        });
      };
      drawCat('int', '🌍 เพอร์คัสชันสากล', '#4fb3ff');
      drawCat('thai', '🇹🇭 เครื่องไทย', '#ffb14f');
      const onlyNotesBtn = document.createElement('button');
      onlyNotesBtn.type = 'button';
      onlyNotesBtn.className = 'btn-sm';
      onlyNotesBtn.style.marginLeft = 'auto';
      onlyNotesBtn.style.minHeight = '28px';
      onlyNotesBtn.style.fontSize = '0.68rem';
      onlyNotesBtn.textContent = 'เฉพาะที่มีโน้ต';
      onlyNotesBtn.addEventListener('click', () => {
        syncPercSelectedInstsForCurrentPattern();
        renderSequencerGrid(true);
      });
      const allBtn = document.createElement('button');
      allBtn.type = 'button';
      allBtn.className = 'btn-sm';
      allBtn.style.minHeight = '28px';
      allBtn.style.fontSize = '0.68rem';
      allBtn.textContent = 'ทั้งหมด';
      allBtn.addEventListener('click', () => {
        percussionInstruments.forEach((inst) => percSelectedInstIds.add(inst.id));
        renderSequencerGrid(true);
      });
      frag.append(onlyNotesBtn, allBtn);
      drawer.replaceChildren(frag);
    }

    const ezToggleInstPickerBtn = document.getElementById('ezToggleInstPickerBtn');
    if (ezToggleInstPickerBtn) {
      ezToggleInstPickerBtn.addEventListener('click', () => {
        const drawer = document.getElementById('ezInstPickerDrawer');
        if (drawer) {
          drawer.classList.toggle('open');
          renderEzInstPickerDrawer();
        }
      });
    }

    // ===== LIVE PAD · velocity-sensitive performance pads (assign any sampled sound) =====
    const livePadSlots = Array(16).fill(null);
    let livePadSelectedIdx = -1;
    if (!state.livePadMode) state.livePadMode = false;
    function livePadSoundChip(inst) {
      const b = document.createElement('button');
      b.type = 'button';
      const used = livePadSlots.indexOf(inst.id) >= 0;
      b.className = 'btn-sm';
      b.style.fontSize = '0.68rem';
      b.style.border = used ? '1px solid #34d399' : '1px solid rgba(255,255,255,.25)';
      b.style.touchAction = 'manipulation';
      b.style.userSelect = 'none';
      b.style.webkitUserSelect = 'none';
      try { b.style.webkitTouchCallout = 'none'; } catch (_) {}
      b.textContent = (used ? '✓ ' : '+ ') + inst.name;

      // Tap = preview (and assign if a pad is selected and this sound isn't placed yet).
      // Press-and-hold (long-press) = assign this sound to the selected pad.
      const assignToSelected = () => {
        if (livePadSelectedIdx < 0) {
          notify('แตะเลือกแป้นว่างก่อน แล้วกดค้างเสียงเพื่อใส่ลงแป้น', 2300);
          return;
        }
        livePadSlots[livePadSelectedIdx] = inst.id;
        const padNo = livePadSelectedIdx + 1;
        notify(inst.name + ' → แป้น ' + padNo, 1600);
        // Defer re-render so we don't tear down the chip mid-gesture.
        setTimeout(() => { renderLivePadGrid(); renderLiveSoundBrowser(); }, 0);
      };

      let pressTimer = null, longFired = false, sx = 0, sy = 0;
      const clearTimer = () => { if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; } };
      b.addEventListener('contextmenu', (e) => e.preventDefault());
      b.addEventListener('pointerdown', (e) => {
        if (e.button != null && e.button !== 0) return;
        longFired = false; sx = e.clientX; sy = e.clientY;
        clearTimer();
        pressTimer = setTimeout(() => {
          pressTimer = null; longFired = true;
          auditionPercSound(inst, 95);
          assignToSelected();
        }, 480);
      });
      b.addEventListener('pointermove', (e) => {
        if (!pressTimer) return;
        // Moving (e.g. scrolling the list) cancels the long-press.
        if (Math.abs(e.clientX - sx) > 12 || Math.abs(e.clientY - sy) > 12) clearTimer();
      });
      b.addEventListener('pointerup', () => {
        const wasLong = longFired;
        clearTimer();
        if (wasLong) { longFired = false; return; }
        // Quick tap: audition; assign only if a pad is selected and the sound is not already placed.
        auditionPercSound(inst, 95);
        if (livePadSelectedIdx >= 0 && livePadSlots.indexOf(inst.id) < 0) assignToSelected();
      });
      b.addEventListener('pointercancel', () => { clearTimer(); longFired = false; });
      b.addEventListener('click', (e) => e.preventDefault());
      return b;
    }
    function renderLiveSoundBrowser() {
      const box = document.getElementById('liveSoundBrowser');
      if (!box) return;
      box.replaceChildren();

      const catHeader = (title, color) => {
        const t = document.createElement('div');
        t.textContent = title;
        t.style.width = '100%'; t.style.color = color; t.style.fontWeight = 'bold';
        t.style.fontSize = '0.72rem'; t.style.margin = '8px 0 2px';
        t.style.borderBottom = '1px solid rgba(255,255,255,.12)';
        t.style.paddingBottom = '2px';
        return t;
      };
      // One row per family (label + its chips) so it matches the GROOVE grid grouping.
      const familyRow = (label, insts, color) => {
        const rowEl = document.createElement('div');
        rowEl.style.width = '100%';
        rowEl.style.display = 'flex';
        rowEl.style.flexWrap = 'wrap';
        rowEl.style.gap = '6px';
        rowEl.style.alignItems = 'center';
        if (label) {
          const l = document.createElement('span');
          l.textContent = label;
          l.style.fontSize = '0.64rem';
          l.style.fontWeight = '800';
          l.style.color = color;
          l.style.opacity = '0.9';
          l.style.minWidth = '60px';
          l.style.flexShrink = '0';
          rowEl.appendChild(l);
        }
        insts.forEach((inst) => rowEl.appendChild(livePadSoundChip(inst)));
        return rowEl;
      };

      const byInst = (id) => percussionInstruments.find((i) => i.id === id);
      const catOfUnit = (u) => PERC_CAT[(u.type === 'group' ? u.grp.members[0] : u.inst.id)] || 'int';
      const units = percOrderedUnits();
      const renderCat = (cat, title, color) => {
        const catUnits = units.filter((u) => catOfUnit(u) === cat);
        if (!catUnits.length) return;
        box.appendChild(catHeader(title, color));
        catUnits.forEach((u) => {
          if (u.type === 'inst') {
            box.appendChild(familyRow(null, [u.inst], color));
          } else {
            const insts = u.grp.members.map(byInst).filter(Boolean);
            box.appendChild(familyRow(u.grp.label, insts, color));
          }
        });
      };
      renderCat('int', '🌍 เพอร์คัสชันสากล', '#4fb3ff');
      renderCat('thai', '🇹🇭 เครื่องไทย', '#ffb14f');
    }
    function livePadVel(evt, pad) {
      if (!pad) return 64;
      const r = pad.getBoundingClientRect();
      if (!r || r.height <= 0) return 64;
      const y = evt.clientY != null ? (evt.clientY - r.top) / r.height : 0.5;
      const c = Math.max(0, Math.min(1, y));
      return Math.max(1, Math.round((1 - c) * 126 + 1));
    }
    function flashLivePad(pad) {
      const orig = pad.style.background;
      pad.style.background = 'rgba(52,211,153,.85)';
      setTimeout(() => { try { if (document.body.contains(pad)) pad.style.background = orig; } catch (_) {} }, 130);
    }
    function renderLivePadGrid() {
      const g = document.getElementById('livePadGrid');
      if (!g) return;
      g.replaceChildren();
      livePadSlots.forEach((id, idx) => {
        const inst = id ? percussionInstruments.find((i) => i.id === id) : null;
        const pad = document.createElement('button');
        pad.type = 'button';
        pad.style.minHeight = '82px';
        pad.style.borderRadius = '10px';
        pad.style.border = '2px solid rgba(255,255,255,.22)';
        pad.style.background = 'linear-gradient(180deg,#1d2b2e 0%,#0e171a 100%)';
        pad.style.color = '#eaf7ff';
        pad.style.fontSize = '0.74rem';
        pad.style.position = 'relative';
        pad.style.touchAction = 'none';
        if (idx === livePadSelectedIdx) pad.style.outline = '3px solid #34d399';
        const span = document.createElement('span');
        span.textContent = inst ? inst.name : ('แป้น ' + (idx + 1));
        if (!inst) span.style.opacity = 0.45;
        pad.appendChild(span);
        pad.addEventListener('pointerdown', async (e) => {
          e.preventDefault();
          const id2 = livePadSlots[idx];
          const inst2 = id2 ? percussionInstruments.find((i) => i.id === id2) : null;
          if (!inst2) {
            livePadSelectedIdx = idx; renderLivePadGrid(); renderLiveSoundBrowser(); return;
          }
          const vel = livePadVel(e, pad);
          try { await initAudioGraph(); await ensureAudioRunning(); await ensureInstrumentBuffers(inst2); } catch (_) {}
          triggerPercussionLayer(inst2, 3, audioCtx ? audioCtx.currentTime : 0, vel, true);
          flashLivePad(pad);
        });
        g.appendChild(pad);
      });
    }
    function assignAllLivePads() {
      percussionInstruments.forEach((i, n) => { if (n < 16) livePadSlots[n] = i.id; });
      livePadSelectedIdx = -1;
      renderLivePadGrid(); renderLiveSoundBrowser();
      notify('เติมเสียงอัตโนมัติลง 16 แป้นแล้ว', 2000);
    }
    function openLivePadFromMain() {
      // Open the GROOVE STUDIO modal directly in LIVE PAD mode (the live pads live there)
      const bd = document.getElementById('percEditorModalBackdrop');
      if (bd) bd.classList.add('open');
      if (!state.livePadMode) { toggleLivePadView(); }
      else {
        const grid = document.getElementById('sequencerGrid');
        const lv = document.getElementById('livePadView');
        const drawer = document.getElementById('ezInstPickerDrawer');
        if (grid) grid.style.display = 'none';
        if (lv) lv.style.display = '';
        if (drawer) drawer.style.display = 'none';
        renderLiveSoundBrowser(); renderLivePadGrid();
      }
    }
    function toggleLivePadView() {
      const on = !state.livePadMode;
      state.livePadMode = on;
      const grid = document.getElementById('sequencerGrid');
      const lv = document.getElementById('livePadView');
      const drawer = document.getElementById('ezInstPickerDrawer');
      if (on) { renderLiveSoundBrowser(); renderLivePadGrid(); }
      if (grid) grid.style.display = on ? 'none' : '';
      if (lv) lv.style.display = on ? '' : 'none';
      if (drawer) drawer.style.display = on ? 'none' : '';
    }
    function initLivePadView() {
      const tbMain = document.getElementById('percViewToggleBtnMain');
      if (tbMain) tbMain.addEventListener('click', openLivePadFromMain);
      const aa = document.getElementById('livePadAssignAllBtn');
      if (aa) aa.addEventListener('click', assignAllLivePads);
      const cl = document.getElementById('livePadClearBtn');
      if (cl) cl.addEventListener('click', () => {
        livePadSlots.forEach((_, i) => livePadSlots[i] = null);
        livePadSelectedIdx = -1;
        renderLivePadGrid(); renderLiveSoundBrowser();
        notify('ล้างแป้นแล้ว', 1500);
      });
    }
    initLivePadView();

    let prevHighlightedSeqCells = [];

    function renderSequencerGrid(forceRender = false) {
      ensure32StepsOnInstruments();
      const edBd = document.getElementById('percEditorModalBackdrop');
      if (!forceRender && edBd && !edBd.classList.contains('open')) return;
      if (percSelectedInstIds.size === 0) syncPercSelectedInstsForCurrentPattern();
      renderEzInstPickerDrawer();
      prevHighlightedSeqCells = [];
      const seqFrag = document.createDocumentFragment();
      const g = getActivePercGrid();
      const visibleCount = g.stepsPerBar;
      const bars = [1, 2, 4, 8].includes(state.percBars) ? state.percBars : 1;
      const stepOffset = bars > 1 ? state.editingSeqBar * visibleCount : 0;
      const gridCols = `146px repeat(${visibleCount}, minmax(26px, 1fr))`;

      // Sticky Beat Ruler Header (EZdrummer style)
      const ruler = document.createElement('div');
      ruler.className = 'pad-row-16 pad-ruler-row';
      ruler.style.gridTemplateColumns = gridCols;
      const corner = document.createElement('div');
      corner.className = 'dim-txt';
      corner.style.fontWeight = '800';
      corner.style.paddingLeft = '6px';
      corner.textContent = bars > 1
        ? `BAR ${state.editingSeqBar + 1}/${bars} · ${g.label}`
        : g.label;
      ruler.appendChild(corner);

      for (let localStep = 0; localStep < visibleCount; localStep++) {
        const absStep = stepOffset + localStep;
        const cell = document.createElement('div');
        const isBeatStart = localStep % g.stepsPerBeat === 0;
        const beatNum = Math.floor(localStep / g.stepsPerBeat) + 1;
        cell.className = `pad-ruler-cell ${isBeatStart ? 'beat-head' : ''} ${isBeatStart && localStep > 0 ? 'bar-mark' : ''}`;
        cell.dataset.rulerStep = absStep;
        cell.textContent = g.compound68
          ? String(localStep + 1)
          : (isBeatStart ? String(beatNum) : (g.subLabels[localStep % g.stepsPerBeat] || ''));
        ruler.appendChild(cell);
      }
      seqFrag.appendChild(ruler);

      const appendPercInstRow = (inst, force = false) => {
        const hasNotes = Array.isArray(inst.steps) && inst.steps.some((v) => v > 0);
        if (!force && !hasNotes && !percSelectedInstIds.has(inst.id)) return;
        const row = document.createElement('div');
        row.className = 'pad-row-16';
        row.style.gridTemplateColumns = gridCols;

        const head = document.createElement('div');
        head.className = 'pad-inst';
        head.dataset.instId = inst.id;
        head.title = `แตะเพื่อเลือกและฟังเสียง ${inst.name}`;
        const nm = document.createElement('div');
        nm.className = 'pad-inst-top';
        nm.textContent = inst.name;
        const badge = document.createElement('span');
        badge.className = 'pad-inst-badge';
        badge.textContent = `${Math.round((inst.gain ?? 1.0) * 100)}%`;
        head.append(nm, badge);
        head.addEventListener('click', () => {
          ezSelectedInstId = inst.id;
          syncEzInstInspector();
          auditionPercSound(inst, 95);
        });
        row.appendChild(head);

        for (let localStep = 0; localStep < visibleCount; localStep++) {
          const absStep = stepOffset + localStep;
          const btn = document.createElement('button');
          const vel = inst.steps[absStep] || 0;
          const beatGroupAlt = Math.floor(localStep / g.stepsPerBeat) % 2 === 1;
          const isBarMark = localStep > 0 && localStep % g.stepsPerBeat === 0;
          const isBeat1Col = localStep === 0;
          const baseCls = `beat-pad guard ${beatGroupAlt ? 'beat-grp-alt' : ''} ${isBarMark ? 'bar-mark' : ''} ${isBeat1Col ? 'bar-mark-first' : ''}`;
          const lblSpan = document.createElement('span');
          lblSpan.className = 'vel-lbl';
          btn.appendChild(lblSpan);

          const paintStep = (nv) => {
            btn.className = `${baseCls} ${stepVelClass(nv)}`;
            btn.style.setProperty('--vel-pct', `${stepVelBarPct(nv)}%`);
            lblSpan.textContent = getStepLabel(nv, localStep);
            btn.title = nv >= 4 ? `VELOCITY ${Math.round(nv)}` : '';
          };
          btn.dataset.step = absStep;
          paintStep(vel);

          // EZdrummer-style instant vertical velocity drag (touch-action: none prevents any screen scrolling!)
          let pointerDown = false, didDrag = false, startY = 0, startVel = 0, suppressClick = false;
          const effVel = (v) => v >= 4 ? v : (PERC_LEVEL_VEL[v] || 82);
          btn.addEventListener('contextmenu', (e) => e.preventDefault());
          btn.addEventListener('pointerdown', (e) => {
            if (btn.disabled) return;
            e.preventDefault();
            ezSelectedInstId = inst.id;
            syncEzInstInspector();
            pointerDown = true;
            didDrag = false;
            startY = e.clientY;
            startVel = inst.steps[absStep] > 0 ? effVel(inst.steps[absStep]) : 90;
            try { btn.setPointerCapture(e.pointerId); } catch (_) {}
          });
          btn.addEventListener('pointermove', (e) => {
            if (!pointerDown) return;
            const dy = startY - e.clientY;
            if (!didDrag && Math.abs(dy) < 7) return;
            didDrag = true;
            const raw = Math.round(startVel + dy * 1.15);
            const nv = raw < 10 ? 0 : Math.max(10, Math.min(127, raw));
            inst.steps[absStep] = nv;
            paintStep(nv);
            btn.classList.add('dragging-vel');
          });
          const endPointer = async () => {
            if (!pointerDown) return;
            pointerDown = false;
            btn.classList.remove('dragging-vel');
            if (didDrag) {
              didDrag = false;
              suppressClick = true;
              if (inst.steps[absStep] > 0) {
                try {
                  await initAudioGraph(); await ensureAudioRunning();
                  await ensureInstrumentBuffers(inst);
                  triggerPercussionLayer(inst, inst.steps[absStep], audioCtx.currentTime, null, true);
                } catch (_) {}
              }
              autoSaveActivePercGroove();
            }
          };
          btn.addEventListener('pointerup', endPointer);
          btn.addEventListener('pointercancel', endPointer);
          btn.addEventListener('click', async () => {
            if (suppressClick) { suppressClick = false; return; }
            const cur = inst.steps[absStep] || 0;
            let nextVal = 0;
            if (ezVelBrushMode === 'cycle') {
              // Fast musical cycle: OFF -> M -> H -> S -> OFF
              if (cur === 0) nextVal = 2;
              else if (cur === 2) nextVal = 3;
              else if (cur === 3) nextVal = 1;
              else nextVal = 0;
            } else {
              const targetLv = Number(ezVelBrushMode) || 2;
              nextVal = cur === targetLv ? 0 : targetLv;
            }
            inst.steps[absStep] = nextVal;
            paintStep(nextVal);
            if (nextVal > 0 && !state.percPlaying) {
              try {
                await initAudioGraph(); await ensureAudioRunning();
                await ensureInstrumentBuffers(inst);
                triggerPercussionLayer(inst, nextVal, audioCtx.currentTime, null, true);
              } catch (_) {}
            }
            autoSaveActivePercGroove();
          });
          row.appendChild(btn);
        }
        seqFrag.appendChild(row);
      };

      // Family grouping: collapse same-family instruments into one expandable header row.
      const renderUnits = percOrderedUnits();

      renderUnits.forEach((unit) => {
        if (unit.type === 'inst') { appendPercInstRow(unit.inst); return; }
        const grp = unit.grp;
        const members = grp.members
          .map((id) => percussionInstruments.find((i) => i.id === id))
          .filter((m) => {
            const hasNotes = m && Array.isArray(m.steps) && m.steps.some((v) => v > 0);
            return hasNotes || percSelectedInstIds.has(m.id);
          });
        if (members.length === 0) return;

        const expanded = percExpandedGroups.has(grp.id);
        const header = document.createElement('div');
        header.className = 'pad-group-header';
        header.dataset.groupId = grp.id;
        header.setAttribute('role', 'button');
        header.setAttribute('aria-expanded', expanded ? 'true' : 'false');
        header.tabIndex = 0;
        if ((PERC_CAT[grp.members[0]] || 'int') === 'thai') header.classList.add('is-thai');

        const activeCount = grp.members.filter((id) => {
          const m = percussionInstruments.find((i) => i.id === id);
          return m && Array.isArray(m.steps) && m.steps.some((v) => v > 0);
        }).length;
        const chev = document.createElement('span');
        chev.className = 'pad-group-chev';
        chev.textContent = expanded ? '▼' : '▶';
        const lbl = document.createElement('span');
        lbl.className = 'pad-group-label';
        lbl.textContent = grp.label;
        const meta = document.createElement('span');
        meta.className = 'pad-group-meta';
        meta.textContent = `${grp.members.length} เสียง${activeCount ? ` · ${activeCount} มีโน้ต` : ''}`;
        header.append(chev, lbl, meta);

        const toggle = () => {
          if (percExpandedGroups.has(grp.id)) percExpandedGroups.delete(grp.id);
          else percExpandedGroups.add(grp.id);
          renderSequencerGrid(true);
        };
        header.addEventListener('click', toggle);
        header.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); }
        });
        seqFrag.appendChild(header);

        if (expanded) grp.members.forEach((id) => {
          const m = percussionInstruments.find((i) => i.id === id);
          if (m) appendPercInstRow(m, true);
        });
      });

      sequencerGridEl.replaceChildren(seqFrag);
      syncEzInstInspector();
    }

    function highlightSequencerStep(activeStep) {
      for (let i = 0; i < prevHighlightedSeqCells.length; i++) {
        prevHighlightedSeqCells[i].classList.remove('now');
      }
      prevHighlightedSeqCells = [];
      if (activeStep < 0) return;
      const cells = sequencerGridEl.querySelectorAll(`.beat-pad[data-step="${activeStep}"], .pad-ruler-cell[data-ruler-step="${activeStep}"]`);
      cells.forEach((cell) => {
        cell.classList.add('now');
        prevHighlightedSeqCells.push(cell);
      });
    }

    let recallToken = 0;
    let deckLoadSeq = 0;
    // Thin wrapper: marks the deck as LOADING for the whole decode/analyse phase so the PLAY
    // button can never start the previous song while the new one is still being prepared.
    async function recallSongById(songId, setlistIdx = -1, autoArmNextBar = false, deferBpmIfRunning = false) {
      const loadToken = ++deckLoadSeq;
      state.deckLoadingSongId = songId;
      // Instant feedback: the deck answers the tap before any decode/analysis work starts.
      try { transitionStatusEl.textContent = 'LOADING…'; } catch (_) {}
      updateToggleButton();
      const perfToken = perfBegin('deck');
      let loaded = false;
      try {
        loaded = await recallSongByIdImpl(songId, setlistIdx, autoArmNextBar, deferBpmIfRunning);
        return loaded;
      } finally {
        if (loadToken === deckLoadSeq) {
          state.deckLoadingSongId = null;
          updateToggleButton();
          perfEnd('deck', { songId, ok: !!loaded, arm: !!autoArmNextBar }, perfToken);
        }
      }
    }

    async function recallSongByIdImpl(songId, setlistIdx = -1, autoArmNextBar = false, deferBpmIfRunning = false) {
      const myToken = ++recallToken;
      stopDeckPreview();
      state.deckAutoAdvanced = false;
      // Capture the queue entry by ID (not by index): the queue can be reordered/edited
      // while the file is decoding, and an index captured now may point at another song later.
      const requestedQueueId = (setlistIdx >= 0 && state.setlistItems[setlistIdx]) ? state.setlistItems[setlistIdx].queueId : null;
      const song = await getSongByIdFromDB(songId);
      perfLap('deck', 'idb');
      if (myToken !== recallToken) return false;
      if (!song) return false;
      if (!song.audioData) return notify(`"${song.title}" is metadata from backup — please load the original audio file first.`);
      await initAudioGraph();
      await ensureAudioRunning();
      // decodeAudioData() takes ownership of (and detaches) the buffer it is given. A record read
      // back from 'songAudio' is already a private copy, so hand it over as-is instead of copying
      // the whole file again. Only legacy inline records need the copy (their audio is re-saved).
      const legacyInlineAudio = !song.audioFromStore && !!song.audioData;
      let decoded;
      try {
        decoded = await decodeAudio(audioCtx, legacyInlineAudio ? song.audioData.slice(0) : song.audioData);
      } catch (_) {
        if (String(songId).startsWith('gdrive_')) {
          try { await deleteSongFromDB(songId); } catch (_) {}
          driveState.cachedIds.delete(songId);
          updateDriveBadges();
          refreshOfflineSongCountButton();
          renderDriveLibraryList();
          notify(`ไฟล์แคช "${song.title}" เสียหาย — ลบแคชแล้ว กรุณากดโหลดใหม่อีกครั้ง`, 6000);
        } else {
          notify(`ไม่สามารถถอดรหัสเพลง "${song.title}" ได้`, 5000);
        }
        return false;
      }
      perfLap('deck', 'decode');
      if (myToken !== recallToken) return false;
      const cachedAnalysis = readSongAnalysis(song);
      if (cachedAnalysis) {
        state.detectedClickSync = cachedAnalysis.clickSync;
        state.waveformPeaks = cachedAnalysis.peaks;
        perfLap('deck', 'cache-hit');
      } else {
        state.detectedClickSync = await analyzeRightChannelClicksAsync(decoded);
        perfLap('deck', 'click');
        state.waveformPeaks = computeWaveformPeaks(decoded);
        perfLap('deck', 'peaks');
        try {
          song.analysis = buildSongAnalysis(state.detectedClickSync, state.waveformPeaks);
          // Persist in the background: never delay the first play with a database write.
          setTimeout(() => { saveSongMetaToDB(song).catch(() => {}); }, 1500);
        } catch (_) {}
      }
      const savedFileTrim = song.fileName ? await loadSettingFromDB(`trim_by_file::${song.fileName}`) : null;
      if (myToken !== recallToken) return false;
      if (requestedQueueId) {
        const idxNow = state.setlistItems.findIndex((i) => i.queueId === requestedQueueId);
        if (idxNow >= 0) setlistIdx = idxNow;
      }
      state.currentSongId = song.id;
      // Keep a raw copy in RAM only when it is the only one left (legacy inline record). Otherwise
      // SAVE SONG reads the payload back from IndexedDB on demand instead of holding 60 MB here.
      state.currentAudioArrayBuffer = legacyInlineAudio ? song.audioData : null;
      if (legacyInlineAudio) {
        // Move this legacy record into the split store now that we are already paying for it.
        setTimeout(() => { saveSongRecordToDB(song).catch(() => {}); }, 0);
      }
      state.dataBuffer = decoded; state.currentSongTitle = song.title; state.currentFileName = song.fileName || song.title;
      state.activeSetlistIndex = setlistIdx;
      state.currentQueueId = (setlistIdx >= 0 && state.setlistItems[setlistIdx]) ? state.setlistItems[setlistIdx].queueId : null;
      // Click-track detection is the source of truth for the native data-file BPM (never trust a
      // stale filename-derived value). Prefer a fresh detection and correct any legacy stored BPM.
      state.songBpm = state.detectedClickSync.found ? state.detectedClickSync.bpm : (song.songBpm || 120);
      if (state.detectedClickSync.found && typeof song.songBpm === 'number' && Math.abs(song.songBpm - state.detectedClickSync.bpm) > 1) {
        song.songBpm = state.detectedClickSync.bpm;
        // Background writes: the deck must be READY the moment decode finishes, not after a DB round-trip.
        saveSongMetaToDB(song).catch(() => {});
        if (savedFileTrim) {
          saveSettingToDB(`trim_by_file::${song.fileName}`, { ...savedFileTrim, songBpm: state.detectedClickSync.bpm }).catch(() => {});
        }
      }
      perfLap('deck', 'settings');
      const needAutoTrim = (song.trimStartSec == null && savedFileTrim?.trimStartSec == null) || (song.trimEndSec == null && savedFileTrim?.trimEndSec == null);
      const autoTrim = needAutoTrim ? detectTightWaveformTrim(decoded) : null;
      perfLap('deck', 'trim');
      state.trimStartSec = song.trimStartSec ?? savedFileTrim?.trimStartSec ?? song.downbeatOffsetSec ?? autoTrim?.startSec ?? 0;
      state.trimEndSec = song.trimEndSec ?? savedFileTrim?.trimEndSec ?? autoTrim?.endSec ?? Number(decoded.duration.toFixed(3));
      state.downbeatOffsetSec = state.trimStartSec;
      if (needAutoTrim && song.id && (song.trimStartSec == null || song.trimEndSec == null)) {
        // Persist initial auto-trim/BPM in the background so future loads open immediately.
        try {
          song.trimStartSec = state.trimStartSec;
          song.trimEndSec = state.trimEndSec;
          song.downbeatOffsetSec = state.trimStartSec;
          song.songBpm = state.songBpm;
          saveSongMetaToDB(song).catch(() => {});
        } catch (_) {}
      }
      state.dataSpeedBpmDelta = 0;
      state.dataGainL = song.dataGainL ?? 1; state.dataGainR = song.dataGainR ?? 1;
      state.seekOffsetSec = 0; state.currentBarNumber = 1;
      updateRClickSyncBadge();

      applyLoadedSongBpm(!!autoArmNextBar || (!!deferBpmIfRunning && state.isRunning && !state.isDataPlaying));
      songTitleInput.value = state.currentSongTitle;
      document.getElementById('songBpmInput').value = state.songBpm;
      document.getElementById('offsetSecInput').value = state.downbeatOffsetSec;
      document.getElementById('dataGainLSlider').value = state.dataGainL;
      document.getElementById('dataGainRSlider').value = state.dataGainR;
      document.getElementById('dataGainLVal').textContent = `${Math.round(state.dataGainL * 100)}%`;
      document.getElementById('dataGainRVal').textContent = `${Math.round(state.dataGainR * 100)}%`;
      const queueEntry = (setlistIdx >= 0 && state.setlistItems && state.setlistItems[setlistIdx]) ? state.setlistItems[setlistIdx] : null;
      const queueKeySt = (queueEntry && typeof queueEntry.pitchSemitones === 'number') ? queueEntry.pitchSemitones : (song.pitchSemitones ?? 0);
      const queueSpeedBpm = (queueEntry && typeof queueEntry.speedBpm === 'number' && queueEntry.speedBpm > 0) ? queueEntry.speedBpm : null;
      resetTempKeyAndSpeed();
      if (queueKeySt) setPitchSemitones(queueKeySt);
      if (queueSpeedBpm) setDataSpeedBpmDelta(Math.max(-25, Math.min(25, Math.round(queueSpeedBpm - state.songBpm))));

      document.getElementById('dataFileName').textContent = `${state.currentSongTitle} (${state.songBpm} BPM)`;
      document.getElementById('dataDurationLabel').textContent = `${decoded.duration.toFixed(1)}s`;
      updateDataProgressMeter();
      applyDataGains();
      syncAllMixerSlidersUI();
      try { if (typeof window.__scSyncLevelsFromState === 'function') window.__scSyncLevelsFromState(null, true); } catch (_) {}

      if (autoArmNextBar) {
        if (!state.isRunning) await startMasterClock();
        if (myToken !== recallToken) return false;
        state.exitToLiveNextBar = false;
        state.armDataNextBar = true;
      }
      renderSetlistQueueList();
      updateModeBadge();
      preloadNextAutoSong();
      if (!autoArmNextBar) {
        try { transitionStatusEl.textContent = `READY · ${state.currentSongTitle}`; } catch (_) {}
      }
      return true;
    }

    async function reorderSetlistInDB(updatedList) {
      const db = await openStageDatabase();
      return new Promise((res, rej) => {
        const tx = db.transaction('setlist', 'readwrite');
        const st = tx.objectStore('setlist');
        updatedList.forEach((item, idx) => { item.order = idx; st.put(item); });
        tx.oncomplete = res;
        tx.onerror = () => rej(tx.error || new Error('IDB reorderSetlist error'));
        tx.onabort = () => rej(tx.error || new Error('IDB reorderSetlist aborted'));
      });
    }

    function updateNextUpBannerUI() {
      const row = document.getElementById('nextUpRow');
      const titleEl = document.getElementById('nextUpTitle');
      if (!row || !titleEl) return;
      const nextIdx = state.activeSetlistIndex + 1;
      const hasNext = Boolean(state.autoChainSongs && nextIdx >= 0 && nextIdx < state.setlistItems.length);
      if (hasNext) {
        const nextEntry = state.setlistItems[nextIdx];
        titleEl.textContent = nextEntry.title || nextEntry.fileName || 'Untitled';
        row.style.display = 'flex';
      } else {
        row.style.display = 'none';
      }
    }

    function renderSetlistQueueList() {
      document.getElementById('setlistCountLabel').textContent = state.setlistItems.length;
      renderLiveQueuePanel();
      updateNextUpBannerUI();
      preloadNextAutoSong();
      applyStageLockUI();
    }

    let dragFromIdx = null;

    // Keep a CUE'd song consistent after queue reorder/removal
    function reconcileQueuedCue() {
      const q = state.queuedManualNextSong;
      if (!q) return;
      let ni = q.queueId ? state.setlistItems.findIndex((i) => i.queueId === q.queueId) : -1;
      if (ni < 0) ni = state.setlistItems.findIndex((i) => i.songId === q.songId);
      if (ni < 0) {
        state.queuedManualNextSong = null;
        transitionStatusEl.textContent = 'CUE CANCELLED (SONG REMOVED)';
      } else {
        q.setlistIdx = ni;
        q.queueId = state.setlistItems[ni].queueId;
      }
    }

    async function moveQueueItem(fromIdx, toIdx) {
      if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0 || fromIdx >= state.setlistItems.length || toIdx >= state.setlistItems.length) return;
      const [moved] = state.setlistItems.splice(fromIdx, 1);
      state.setlistItems.splice(toIdx, 0, moved);
      if (state.activeSetlistIndex === fromIdx) {
        state.activeSetlistIndex = toIdx;
      } else if (fromIdx < state.activeSetlistIndex && toIdx >= state.activeSetlistIndex) {
        state.activeSetlistIndex -= 1;
      } else if (fromIdx > state.activeSetlistIndex && toIdx <= state.activeSetlistIndex) {
        state.activeSetlistIndex += 1;
      }
      state.preloadedNextSong = null;
      reconcileQueuedCue();
      await reorderSetlistInDB(state.setlistItems);
      renderSetlistQueueList();
    }

    async function persistQueueEntryPerf(entry, skipRerender = false) {
      try { await addSetlistItemToDB(entry); } catch (_) {}
      // Keep the song-record KEY in sync so fresh loads (outside the queue) honour the same transposition.
      // Metadata only: never pull / rewrite the audio payload from a stepper tap.
      try {
        const song = await getSongMetaByIdFromDB(entry.songId);
        if (song && typeof entry.pitchSemitones === 'number') {
          song.pitchSemitones = entry.pitchSemitones;
          await saveSongMetaToDB(song);
        }
      } catch (_) {}
      // Keep any preloaded or manually cued next song in sync with the updated Key / BPM
      if (state.preloadedNextSong && state.preloadedNextSong.queueId === entry.queueId) {
        state.preloadedNextSong.pitchSemitones = Number(entry.pitchSemitones) || 0;
        state.preloadedNextSong.speedBpm = (typeof entry.speedBpm === 'number' && entry.speedBpm > 0) ? entry.speedBpm : null;
      }
      if (state.queuedManualNextSong && state.queuedManualNextSong.queueId === entry.queueId) {
        state.queuedManualNextSong.pitchSemitones = Number(entry.pitchSemitones) || 0;
        state.queuedManualNextSong.speedBpm = (typeof entry.speedBpm === 'number' && entry.speedBpm > 0) ? entry.speedBpm : null;
      }
      // If this queue entry is the currently active/loaded song, apply immediately to the live deck
      const activeEntry = state.activeSetlistIndex >= 0 ? state.setlistItems[state.activeSetlistIndex] : null;
      if (activeEntry && activeEntry.queueId === entry.queueId) {
        const nativeBpm = Math.max(30, Math.min(280, Math.round(Number(entry.songBpm) || state.songBpm || 120)));
        const targetBpm = (typeof entry.speedBpm === 'number' && entry.speedBpm > 0) ? Math.round(entry.speedBpm) : nativeBpm;
        setPitchSemitones(Number(entry.pitchSemitones) || 0);
        setDataSpeedBpmDelta(targetBpm - nativeBpm);
      }
      if (!skipRerender) renderSetlistQueueList();
    }

    // Press-and-hold on a stepper VALUE, then slide up/down to change it (stage-friendly:
    // no repeated tapping). A plain tap still runs onTap() (e.g. reset to ORIG).
    function attachStepperScrub(btn, opts) {
      let startY = 0, startVal = 0, active = false, moved = false, suppressClick = false;
      const pxPerStep = Math.max(6, Number(opts.pxPerStep) || 12);
      btn.style.touchAction = 'none';
      btn.addEventListener('pointerdown', (e) => {
        if (btn.disabled) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        active = true; moved = false; suppressClick = false;
        startY = e.clientY;
        startVal = Number(opts.get()) || 0;
        btn.classList.add('is-scrubbing');
        try { btn.setPointerCapture(e.pointerId); } catch (_) {}
        e.preventDefault();
      });
      btn.addEventListener('pointermove', (e) => {
        if (!active) return;
        const dy = startY - e.clientY;
        if (!moved && Math.abs(dy) < 4) return;
        moved = true;
        const steps = Math.trunc(dy / pxPerStep);
        opts.set(startVal + steps * (Number(opts.step) || 1));
        suppressClick = true;
        e.preventDefault();
      });
      const finish = (e) => {
        if (!active) return;
        active = false;
        btn.classList.remove('is-scrubbing');
        try { btn.releasePointerCapture(e.pointerId); } catch (_) {}
        if (!moved && !suppressClick) opts.onTap?.();
      };
      btn.addEventListener('pointerup', finish);
      btn.addEventListener('pointercancel', finish);
      btn.addEventListener('click', (e) => {
        if (suppressClick) { e.preventDefault(); e.stopPropagation(); suppressClick = false; }
      });
    }

    function renderLiveQueuePanel() {
      const el = document.getElementById('liveQueueList');
      if (!el) return;
      el.innerHTML = '';
      if (!state.setlistItems.length) {
        const empty = document.createElement('div');
        empty.className = 'live-queue-row';
        empty.style.cursor = 'default';
        empty.innerHTML = '<span class="dim-txt">คิวว่าง — กด "+ เพิ่มเพลง" ด้านล่างเพื่อเลือกเพลงเข้าคิว</span>';
        el.appendChild(empty);
        applyStageLockUI();
        return;
      }

      state.setlistItems.forEach((entry, idx) => {
        const isCurrent = idx === state.activeSetlistIndex;
        const isCued = state.queuedManualNextSong && state.queuedManualNextSong.setlistIdx === idx;
        const isPreloaded = state.preloadedNextSong && state.preloadedNextSong.setlistIdx === idx;

        const row = document.createElement('div');
        row.className = `live-queue-row ${isCurrent && state.isDataPlaying ? 'playing' : (isCurrent ? 'loaded' : '')} ${isCued ? 'cued' : ''}`;
        row.draggable = !state.stageLocked && window.matchMedia('(pointer: fine)').matches;
        row.dataset.idx = idx;

        row.addEventListener('dragstart', (e) => {
          dragFromIdx = idx;
          row.classList.add('dragging');
          e.dataTransfer.effectAllowed = 'move';
        });
        row.addEventListener('dragend', () => {
          row.classList.remove('dragging');
          document.querySelectorAll('.live-queue-row.drag-over').forEach((r) => r.classList.remove('drag-over'));
          dragFromIdx = null;
        });
        row.addEventListener('dragover', (e) => {
          e.preventDefault();
          row.classList.add('drag-over');
        });
        row.addEventListener('dragleave', () => {
          row.classList.remove('drag-over');
        });
        row.addEventListener('drop', async (e) => {
          e.preventDefault();
          row.classList.remove('drag-over');
          if (dragFromIdx !== null && dragFromIdx !== idx) {
            await moveQueueItem(dragFromIdx, idx);
          }
        });

        const topRow = document.createElement('div');
        topRow.className = 'live-queue-top';

        const leftWrap = document.createElement('div');
        leftWrap.style.display = 'flex';
        leftWrap.style.alignItems = 'center';
        leftWrap.style.gap = '6px';
        leftWrap.style.minWidth = '0';
        leftWrap.style.flex = '1';

        const grip = document.createElement('span');
        grip.className = 'drag-grip';
        grip.textContent = '⠿';
        grip.title = 'Drag to reorder';

        const meta = document.createElement('div');
        meta.className = 'live-queue-meta';
        meta.style.flex = '1';
        meta.style.cursor = 'pointer';
        meta.title = 'แตะเพื่อโหลดดู Waveform · กดค้างเพื่อแก้ไขเพลง (Edit)';
        let metaHoldTimer = null;
        let metaDidHoldEdit = false;
        let metaStartX = 0;
        let metaStartY = 0;
        const cancelMetaHold = () => {
          if (metaHoldTimer) { clearTimeout(metaHoldTimer); metaHoldTimer = null; }
        };
        meta.addEventListener('pointerdown', (e) => {
          if (state.stageLocked) return;
          metaDidHoldEdit = false;
          metaStartX = e.clientX;
          metaStartY = e.clientY;
          cancelMetaHold();
          metaHoldTimer = setTimeout(async () => {
            metaHoldTimer = null;
            metaDidHoldEdit = true;
            if (state.isDataPlaying && !isCurrent) {
              notify('กำลังเล่นเพลงอื่นอยู่ — หยุดเพลงก่อนเพื่อแก้ไขเพลงนี้');
              return;
            }
            if (!isCurrent) {
              const ok = await recallSongById(entry.songId, idx, false);
              if (!ok) return;
              updateDataProgressMeter();
            }
            setTrackEditOpen(true);
            notify(`โหมดแก้ไข: "${entry.title}"`, 2200);
          }, 500);
        });
        meta.addEventListener('pointermove', (e) => {
          if (!metaHoldTimer) return;
          if (Math.hypot(e.clientX - metaStartX, e.clientY - metaStartY) > 10) {
            cancelMetaHold();
          }
        });
        ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => meta.addEventListener(ev, cancelMetaHold));
        meta.addEventListener('contextmenu', (e) => e.preventDefault());
        meta.addEventListener('click', async () => {
          if (metaDidHoldEdit) { metaDidHoldEdit = false; return; }
          if (state.isDataPlaying) {
            if (isCurrent) {
              updateDataProgressMeter();
            } else {
              notify('กำลังเล่นเพลงอยู่ — กด CUE เพื่อคิวต่อ หรือหยุดเพลงก่อนเพื่อโหลดดู Wave');
            }
            return;
          }
          const ok = await recallSongById(entry.songId, idx, false);
          if (ok) {
            updateDataProgressMeter();
            notify(`โหลด "${entry.title}" แสดง Waveform แล้ว ✓`);
          }
        });
        let pillText = '';
        let pillColor = '';
        if (isCurrent && state.isDataPlaying) { pillText = '● PLAYING'; pillColor = '#4ade80'; }
        else if (isCued) { pillText = '→ CUED BEAT 1'; pillColor = '#fbbf24'; }
        else if (isCurrent) { pillText = '● LOADED'; pillColor = '#60a5fa'; }
        else if (isPreloaded && state.autoChainSongs) { pillText = 'NEXT READY ✓'; pillColor = '#60a5fa'; }

        const titleEl = document.createElement('div');
        titleEl.className = 'live-queue-title';
        titleEl.textContent = `${idx + 1}. ${entry.title}`;
        const subEl = document.createElement('div');
        subEl.className = 'live-queue-sub';
        const nativeBpm = Math.max(30, Math.min(280, Math.round(Number(entry.songBpm) || 120)));
        const bpmSpan = document.createElement('span');
        bpmSpan.textContent = `ORIG ${nativeBpm} BPM`;
        subEl.appendChild(bpmSpan);
        if (pillText) {
          const pill = document.createElement('span');
          pill.style.color = pillColor;
          pill.style.fontWeight = '800';
          pill.textContent = pillText;
          subEl.appendChild(pill);
        }
        meta.append(titleEl, subEl);
        leftWrap.append(grip, meta);

        // Per-song tactile KEY & BPM steppers (row 2 — wide thumb-friendly pills, tap center to reset)
        const ctrlWrap = document.createElement('div');
        ctrlWrap.className = 'live-queue-ctrl';
        const _stopBubble = (e) => e.stopPropagation();

        // --- KEY STEPPER (-12..+12 ST) ---
        const keyStepper = document.createElement('div');
        keyStepper.className = 'q-stepper';
        const keyDecBtn = document.createElement('button');
        keyDecBtn.type = 'button';
        keyDecBtn.className = 'q-step-btn guard';
        keyDecBtn.textContent = '−';
        keyDecBtn.setAttribute('aria-label', 'ลดคีย์ 1 กึ่งเสียง');
        const keyValBtn = document.createElement('button');
        keyValBtn.type = 'button';
        keyValBtn.className = 'q-step-val guard';
        keyValBtn.title = 'จิ้มค้างแล้วลากขึ้น/ลงเพื่อปรับคีย์ · แตะเพื่อรีเซ็ต 0 (ORIG)';
        const keyIncBtn = document.createElement('button');
        keyIncBtn.type = 'button';
        keyIncBtn.className = 'q-step-btn guard';
        keyIncBtn.textContent = '+';
        keyIncBtn.setAttribute('aria-label', 'เพิ่มคีย์ 1 กึ่งเสียง');

        const syncKeyStepperUI = () => {
          const st = Math.max(-12, Math.min(12, Math.round(Number(entry.pitchSemitones) || 0)));
          entry.pitchSemitones = st;
          keyStepper.classList.toggle('is-modified', st !== 0);
          keyValBtn.textContent = st === 0 ? 'KEY 0' : `KEY ${st > 0 ? '+' : ''}${st} ↺`;
          keyDecBtn.disabled = st <= -12;
          keyIncBtn.disabled = st >= 12;
        };
        const setKey = (next) => {
          const clamped = Math.max(-12, Math.min(12, Math.round(Number(next) || 0)));
          if (clamped === Math.round(Number(entry.pitchSemitones) || 0)) return;
          entry.pitchSemitones = clamped;
          syncKeyStepperUI();
          persistQueueEntryPerf(entry, true);
        };
        const stepKey = (delta) => setKey((Number(entry.pitchSemitones) || 0) + delta);
        attachStepperScrub(keyValBtn, {
          get: () => Math.round(Number(entry.pitchSemitones) || 0),
          set: setKey,
          onTap: () => { if ((Number(entry.pitchSemitones) || 0) !== 0) setKey(0); }
        });
        syncKeyStepperUI();
        keyStepper.append(keyDecBtn, keyValBtn, keyIncBtn);

        // --- BPM STEPPER (native ±25 BPM, supports press-and-hold) ---
        const loBpm = Math.max(30, nativeBpm - 25);
        const hiBpm = Math.min(280, nativeBpm + 25);
        const bpmStepper = document.createElement('div');
        bpmStepper.className = 'q-stepper';
        const bpmDecBtn = document.createElement('button');
        bpmDecBtn.type = 'button';
        bpmDecBtn.className = 'q-step-btn guard';
        bpmDecBtn.textContent = '−';
        bpmDecBtn.setAttribute('aria-label', 'ลดความเร็ว 1 BPM');
        const bpmValBtn = document.createElement('button');
        bpmValBtn.type = 'button';
        bpmValBtn.className = 'q-step-val guard';
        bpmValBtn.title = `จิ้มค้างแล้วลากขึ้น/ลงเพื่อปรับความเร็ว · แตะเพื่อรีเซ็ต ${nativeBpm} BPM (ORIG)`;
        const bpmIncBtn = document.createElement('button');
        bpmIncBtn.type = 'button';
        bpmIncBtn.className = 'q-step-btn guard';
        bpmIncBtn.textContent = '+';
        bpmIncBtn.setAttribute('aria-label', 'เพิ่มความเร็ว 1 BPM');

        const getEntryBpm = () => (typeof entry.speedBpm === 'number' && entry.speedBpm > 0)
          ? Math.max(loBpm, Math.min(hiBpm, Math.round(entry.speedBpm)))
          : nativeBpm;

        const syncBpmStepperUI = () => {
          const cur = getEntryBpm();
          const modified = cur !== nativeBpm;
          bpmStepper.classList.toggle('is-modified', modified);
          bpmValBtn.textContent = modified ? `${cur} BPM ↺` : `${cur} BPM`;
          bpmDecBtn.disabled = cur <= loBpm;
          bpmIncBtn.disabled = cur >= hiBpm;
        };
        const setEntryBpm = (next) => {
          const clamped = Math.max(loBpm, Math.min(hiBpm, Math.round(Number(next) || 0)));
          if (clamped === getEntryBpm()) return;
          entry.speedBpm = clamped === nativeBpm ? null : clamped;
          syncBpmStepperUI();
          persistQueueEntryPerf(entry, true);
        };
        const stepBpm = (delta) => setEntryBpm(getEntryBpm() + delta);
        const attachHoldRepeat = (btn, delta, stepFn = stepBpm) => {
          let holdTimeout = null;
          let holdInterval = null;
          let didRepeat = false;
          const clearHold = () => {
            clearTimeout(holdTimeout);
            clearInterval(holdInterval);
            holdTimeout = null;
            holdInterval = null;
          };
          btn.addEventListener('pointerdown', (e) => {
            _stopBubble(e);
            didRepeat = false;
            clearHold();
            holdTimeout = setTimeout(() => {
              didRepeat = true;
              stepFn(delta);
              holdInterval = setInterval(() => stepFn(delta), 85);
            }, 340);
          });
          ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => btn.addEventListener(ev, clearHold));
          btn.addEventListener('click', (e) => {
            _stopBubble(e);
            if (!didRepeat) stepFn(delta);
            didRepeat = false;
          });
        };
        attachHoldRepeat(keyDecBtn, -1, stepKey);
        attachHoldRepeat(keyIncBtn, 1, stepKey);
        attachHoldRepeat(bpmDecBtn, -1, stepBpm);
        attachHoldRepeat(bpmIncBtn, 1, stepBpm);
        attachStepperScrub(bpmValBtn, {
          get: getEntryBpm,
          set: setEntryBpm,
          onTap: () => { if (getEntryBpm() !== nativeBpm) setEntryBpm(nativeBpm); }
        });
        syncBpmStepperUI();
        bpmStepper.append(bpmDecBtn, bpmValBtn, bpmIncBtn);

        ctrlWrap.append(keyStepper, bpmStepper);
        [ctrlWrap].forEach((s) => {
          s.addEventListener('mousedown', _stopBubble);
          s.addEventListener('touchstart', _stopBubble, { passive: true });
          s.addEventListener('click', _stopBubble);
        });

        const btns = document.createElement('div');
        btns.className = 'live-queue-actions';

        const upBtn = document.createElement('button');
        upBtn.className = 'btn-sm guard';
        upBtn.textContent = '▲';
        upBtn.disabled = idx === 0;
        upBtn.addEventListener('click', () => moveQueueItem(idx, idx - 1));

        const dnBtn = document.createElement('button');
        dnBtn.className = 'btn-sm guard';
        dnBtn.textContent = '▼';
        dnBtn.disabled = idx === state.setlistItems.length - 1;
        dnBtn.addEventListener('click', () => moveQueueItem(idx, idx + 1));

        const cueBtn = document.createElement('button');
        cueBtn.className = `btn-sm ${isCued ? 'btn-on' : 'btn-arm'} guard`;
        cueBtn.textContent = state.isDataPlaying ? 'CUE' : 'ARM';
        cueBtn.addEventListener('click', () => queueSongForNextBar(idx));

        const playNowBtn = document.createElement('button');
        playNowBtn.className = 'btn-sm btn-go guard';
        playNowBtn.textContent = '▶';
        playNowBtn.title = 'Play now';
        playNowBtn.addEventListener('click', async () => {
          // If Metronome/Percussion is running and AUTO HANDOFF is ON, wait for bar end (Beat 1) instead of cutting mid-bar
          if (state.autoHandoff && state.isRunning && !state.isDataPlaying) {
            await recallSongById(entry.songId, idx, true);
            renderLiveQueuePanel();
            return;
          }
          haltDataPlaybackForLoad();
          const ok = await recallSongById(entry.songId, idx, false);
          if (!ok) return;
          await initAudioGraph();
          await ensureAudioRunning();
          await requestScreenWakeLock();
          if (!state.isRunning) {
            state.isRunning = true;
            startSchedulerTimer();
          }
          launchDataBufferAt(audioCtx.currentTime + 0.01, 0);
          updateModeBadge();
          if (typeof updateToggleButton === 'function') updateToggleButton();
          renderLiveQueuePanel();
        });

        const rmBtn = document.createElement('button');
        rmBtn.className = 'btn-sm btn-panic guard';
        rmBtn.textContent = '×';
        rmBtn.title = 'Remove from queue';
        rmBtn.addEventListener('click', async () => {
          const curIdx = state.setlistItems.findIndex((i) => i.queueId === entry.queueId);
          if (curIdx < 0) return;
          const activeQueueId = state.activeSetlistIndex >= 0 ? state.setlistItems[state.activeSetlistIndex]?.queueId : null;
          await removeSetlistItemFromDB(entry.queueId);
          state.setlistItems = await getAllSetlistItemsFromDB();
          await reorderSetlistInDB(state.setlistItems);
          state.activeSetlistIndex = activeQueueId ? state.setlistItems.findIndex((i) => i.queueId === activeQueueId) : -1;
          // The deck may keep playing the removed song, but it no longer maps to a queue row.
          if (state.currentQueueId === entry.queueId) state.currentQueueId = null;
          state.preloadedNextSong = null;
          reconcileQueuedCue();
          // Free the stored audio blob when no queue entry (or loaded deck) still uses the song (keep Drive cache intact)
          if (!String(entry.songId || '').startsWith('gdrive_') && !state.setlistItems.some((i) => i.songId === entry.songId) && state.currentSongId !== entry.songId) {
            try { await deleteSongFromDB(entry.songId); } catch (_) {}
            refreshOfflineSongCountButton();
          }
          renderSetlistQueueList();
        });

        btns.append(upBtn, dnBtn, cueBtn, playNowBtn, rmBtn);
        topRow.append(leftWrap, btns);
        row.append(topRow, ctrlWrap);
        el.appendChild(row);
      });
      applyStageLockUI();
    }

    async function refreshSavedSongsList() {
      // Saved songs are managed directly via the unified Queue
    }

    document.getElementById('exportJsonBtn').addEventListener('click', async () => {
      const allSongs = await getAllSongsMetaFromDB();
      const settingsBackup = {};
      for (const k of ['console_prefs_v1', 'custom_perc_presets_v2', 'perc_preset_gains_v1', 'perc_tune_v1', 'perc_preset_meta_v1', 'perc_preset_labels_v1', 'custom_perc_groove']) {
        const v = await loadSettingFromDB(k);
        if (v != null) settingsBackup[k] = v;
      }
      const payload = {
        schema: 'soulciety-stage-console-backup-v1',
        credits: 'STAGE CONSOLE',
        exportedAt: new Date().toISOString(),
        songsMetadata: allSongs.map((s) => ({
          id: s.id, title: s.title, fileName: s.fileName || '',
          songBpm: s.songBpm ?? 120, downbeatOffsetSec: s.downbeatOffsetSec ?? 0,
          pitchSemitones: s.pitchSemitones ?? 0, dataGainL: s.dataGainL ?? 1.0, dataGainR: s.dataGainR ?? 1.0,
          trimStartSec: s.trimStartSec ?? null, trimEndSec: s.trimEndSec ?? null
        })),
        percussionGrooves: percussionInstruments.map((i) => ({ id: i.id, name: i.name, steps: [...i.steps] })),
        tempoMapCues: state.tempoMapCues,
        settings: settingsBackup,
        setlistQueue: state.setlistItems.map((item, idx) => ({ ...item, order: idx }))
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `soulciety-stage-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => { try { URL.revokeObjectURL(url); } catch (_) {} }, 10000);
    });

    document.getElementById('importJsonBtn').addEventListener('click', () => {
      importJsonInput.value = ''; importJsonInput.click();
    });

    importJsonInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const parsed = JSON.parse(await file.text());
        window.__importedSettings = false;
        let settingsRestored = false;
        if (parsed.settings && typeof parsed.settings === 'object') {
          const allowedKeys = ['console_prefs_v1', 'custom_perc_presets_v2', 'perc_preset_gains_v1', 'perc_tune_v1', 'perc_preset_meta_v1', 'perc_preset_labels_v1', 'custom_perc_groove'];
          for (const k of allowedKeys) {
            const v = parsed.settings[k];
            if (v && typeof v === 'object') {
              const valToStore = (k === 'console_prefs_v1') ? { ...v, savedAt: Date.now() } : v;
              await saveSettingToDB(k, valToStore);
              if (k === 'console_prefs_v1') {
                try { localStorage.setItem('soulciety_prefs_v1', JSON.stringify(valToStore)); } catch (_) {}
              }
              settingsRestored = true;
            }
          }
          if (settingsRestored) window.__importedSettings = true;
        }
        if (Array.isArray(parsed.percussionGrooves)) {
          parsed.percussionGrooves.forEach((g) => {
            const target = percussionInstruments.find((i) => i.id === g.id);
            if (target && Array.isArray(g.steps)) {
              target.steps = g.steps.slice(0, MAX_SEQ_STEPS).map((v) => Number(v) || 0);
              while (target.steps.length < MAX_SEQ_STEPS) target.steps.push(0);
            }
          });
          await saveSettingToDB('custom_perc_groove', percussionInstruments.map((i) => ({ id: i.id, steps: [...i.steps] })));
          renderSequencerGrid();
        }
        if (Array.isArray(parsed.tempoMapCues)) {
          const ci = (v, lo, hi, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };
          state.tempoMapCues = parsed.tempoMapCues
            .filter((c) => c && typeof c === 'object')
            .map((c) => ({
              bar: ci(c.bar, 1, 999, 1),
              bpm: ci(c.bpm, 30, 280, 120),
              beats: ci(c.beats, 1, 16, 4),
              unit: [2, 4, 8, 16].includes(Number(c.unit)) ? Number(c.unit) : 4
            }));
          renderTempoMapList();
          if (!settingsRestored) persistConsolePreferences();
        }
        if (Array.isArray(parsed.songsMetadata)) {
          for (const meta of parsed.songsMetadata) {
            if (!meta?.id) continue;
            // Metadata restore only: spread the stored record so its audio payload is preserved
            // (legacy inline records carry audioData along and get migrated by the save).
            const prev = await getSongMetaByIdFromDB(meta.id);
            await saveSongRecordToDB({
              ...(prev || {}),
              id: meta.id, title: meta.title || prev?.title || 'Untitled',
              fileName: meta.fileName || prev?.fileName || '',
              songBpm: Number(meta.songBpm) || 120, downbeatOffsetSec: Number(meta.downbeatOffsetSec) || 0,
              pitchSemitones: Number(meta.pitchSemitones) || 0,
              dataGainL: meta.dataGainL ?? 1.0, dataGainR: meta.dataGainR ?? 1.0,
              trimStartSec: (meta.trimStartSec != null ? Number(meta.trimStartSec) : prev?.trimStartSec) ?? null,
              trimEndSec: (meta.trimEndSec != null ? Number(meta.trimEndSec) : prev?.trimEndSec) ?? null
            });
          }
          await refreshSavedSongsList();
          refreshOfflineSongCountButton();
        }
        if (Array.isArray(parsed.setlistQueue)) {
          await clearAndReplaceSetlistInDB(parsed.setlistQueue);
          try { localStorage.setItem('soulciety_keep_imported_queue', '1'); } catch (_) {}
          state.setlistItems = await getAllSetlistItemsFromDB();
          state.activeSetlistIndex = -1; renderSetlistQueueList();
        }
        // STAGE PACKAGE (จาก Rhythm Box ผ่าน shared/schema.js) — Common UX Standard layer 3
        if (parsed.schema === 'stage-rhythm/schema') {
          // Phase 3: นำ velocity preset ของ Rhythm Box ไปใส่ percussion sequencer จริง ๆ
          // steps ของ SC เป็น value 0..3 (0=เงียบ, 1/2/3=ชั้นตัวอย่าง); map จาก velocity 1..127
          const v2layer = (v) => { const n = Number(v); if (!(n > 0)) return 0; if (n <= 48) return 1; if (n <= 90) return 2; return 3; };
          let applied = 0;
          const vp = parsed.velocityPreset;
          if (vp && vp.grid && typeof vp.grid === 'object') {
            for (const inst of percussionInstruments) {
              const row = vp.grid[inst.id];
              if (Array.isArray(row)) {
                inst.steps = row.slice(0, MAX_SEQ_STEPS).map(v2layer);
                while (inst.steps.length < MAX_SEQ_STEPS) inst.steps.push(0);
                applied++;
              }
            }
          }
          if (applied) {
            try { await saveSettingToDB('custom_perc_groove', percussionInstruments.map((i) => ({ id: i.id, steps: [...i.steps] }))); } catch (_) {}
            if (typeof renderSequencerGrid === 'function') renderSequencerGrid();
          }
          try { await saveSettingToDB('stage_package_v1', { ...parsed, importedAt: Date.now() }); } catch (_) {}
          // Phase 3: master volume ใช้เป็นตัวคูณกับ gain ต่อ instrument
          if (Number.isFinite(parsed.masterDrumVol)) {
            try { localStorage.setItem('soulciety_stage_master_v1', String(parsed.masterDrumVol)); } catch (_) {}
            const factor = Math.max(0.4, Math.min(1.6, Number(parsed.masterDrumVol)));
            percussionInstruments.forEach((inst) => { if (inst.gain) inst.gain = Math.max(0, Math.min(1.6, inst.gain * factor)); });
          }
          window.__importedSettings = true;
          notify(`🎛 STAGE PACKAGE (จาก Rhythm Box) นำเข้าแล้ว — velocity ${vp ? Object.keys(vp.grid || {}).length : 0} กลุ่ม ใช้กับ ${applied} กลอง${parsed.kit && parsed.kit.name ? ' · kit: ' + parsed.kit.name : ''}. รีโหลดแอปเพื่อให้มีผล`, 6500);
          return;
        }
        notify(window.__importedSettings ? 'IMPORT OK — รีโหลดแอปเพื่อใช้การตั้งค่าทั้งหมด' : 'IMPORT OK', 6000);
      } catch (err) { notify('IMPORT FAILED: ' + ((err && err.message) || 'INVALID JSON'), 6000); }
    });

    // Phase 4 (SC -> Composer): ส่งขั้นเปอร์คัสชัน/เวโลซิตี้ไป Rhythm Box เป็น Stage Package
    document.getElementById('exportStagePackBtn')?.addEventListener('click', () => {
      const grid = {};
      for (const inst of percussionInstruments) {
        const steps = inst.steps || [];
        grid[inst.id] = steps.map((s) => (s === 0 ? 0 : s === 1 ? 45 : s === 2 ? 80 : 115));
      }
      let master = 1;
      try { const m = Number(localStorage.getItem('soulciety_stage_master_v1')); if (Number.isFinite(m)) master = m; } catch (_) {}
      const pkg = {
        schema: 'stage-rhythm/schema',
        version: '1.0',
        exportedFrom: 'soulciety',
        exportedAt: new Date().toISOString(),
        kit: { id: 'soulciety', name: 'STAGE CONSOLE Percussion' },
        velocityPreset: { id: 'from_soulciety', name: 'From STAGE CONSOLE (Stage)', builtin: false, description: 'ส่งจาก STAGE CONSOLE ผ่าน Stage Package', grid },
        masterDrumVol: master,
        routes: {}
      };
      const blob = new Blob([JSON.stringify(pkg, null, 2)], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'stage-rhythm-package.json'; a.click();
      notify('🎛 EXPORTED TO COMPOSER (RHYTHM BOX) — stage-rhythm-package.json', 6000);
    });

    document.getElementById('nextSetlistBtn').addEventListener('click', async () => {
      if (!state.setlistItems.length) return notify('Setlist queue is empty.');
      const nextIdx = (state.activeSetlistIndex + 1) % state.setlistItems.length;
      await queueSongForNextBar(nextIdx);
    });
    document.getElementById('prevSetlistBtn')?.addEventListener('click', async () => {
      if (!state.setlistItems.length) return notify('Setlist queue is empty.');
      const prevIdx = state.activeSetlistIndex > 0
        ? state.activeSetlistIndex - 1
        : state.setlistItems.length - 1;
      await queueSongForNextBar(prevIdx);
    });

    const autoChainBtn = document.getElementById('autoChainBtn');
    autoChainBtn.addEventListener('click', () => {
      state.autoChainSongs = !state.autoChainSongs;
      autoChainBtn.classList.toggle('btn-on', state.autoChainSongs);
      autoChainBtn.setAttribute('aria-pressed', String(state.autoChainSongs));
      autoChainBtn.textContent = state.autoChainSongs ? 'AUTO-NEXT\nON' : 'AUTO-NEXT\nOFF';
      renderLiveQueuePanel();
      updateNextUpBannerUI();
      persistConsolePreferences();
    });

    async function persistSfxPadToDB(idx, overrideAudioData = undefined) {
      const pad = sfxPads[idx];
      if (!pad) return;
      const existing = await loadSettingFromDB(`sfx_pad_${idx}`);
      const audioData = overrideAudioData !== undefined ? overrideAudioData : (existing?.audioData || null);
      await saveSettingToDB(`sfx_pad_${idx}`, {
        name: pad.name,
        synth: pad.synth || null,
        bundledUrl: pad.bundledUrl || '',
        fileName: pad.fileName || '',
        mode: pad.mode || 'oneshot',
        poly: pad.poly || 'mono',
        muteGrp: pad.muteGrp || 0,
        level: pad.level ?? 1.0,
        tune: pad.tune || 0,
        color: pad.color || 'amber',
        route: pad.route || '',
        trimStart: Number(pad.trimStart) || 0,
        trimEnd: Number(pad.trimEnd) || 0,
        release: (typeof pad.release === 'number') ? pad.release : 0.45,
        audioData
      });
    }

    function syncSetupMpcPadSelect() {
      const sel = document.getElementById('setupMpcPadSelect');
      if (!sel) return;
      const curIdx = Math.max(0, Math.min(sfxPads.length - 1, state.sfxSelectedPad || 0));
      sel.innerHTML = sfxPads.map((p, i) => `<option value="${i}">${escapeUpdateHtml(p.code)} · ${escapeUpdateHtml(p.name)}</option>`).join('');
      sel.value = String(curIdx);
    }

    const setupMpcPadSelectEl = document.getElementById('setupMpcPadSelect');
    if (setupMpcPadSelectEl) {
      setupMpcPadSelectEl.addEventListener('change', (e) => {
        state.sfxSelectedPad = Number(e.target.value) || 0;
        if (!state.sfxEditMode) {
          state.sfxEditMode = true;
          const editBtn = document.getElementById('sfxEditModeBtn');
          if (editBtn) {
            editBtn.classList.add('btn-on');
            editBtn.setAttribute('aria-pressed', 'true');
            editBtn.textContent = 'DONE';
          }
        }
        renderMpcEditPanel();
        renderSfxPads();
      });
    }

    function renderMpcEditPanel() {
      syncSetupMpcPadSelect();
      const panel = document.getElementById('mpcEditPanel');
      if (!panel) return;
      panel.classList.toggle('open', Boolean(state.sfxEditMode));
      if (!state.sfxEditMode) return;

      const idx = Math.max(0, Math.min(sfxPads.length - 1, state.sfxSelectedPad || 0));
      const pad = sfxPads[idx];
      if (!pad) return;

      document.getElementById('mpcEditTitle').textContent = `PROGRAM EDIT · ${pad.code} ${pad.name}`;
      document.getElementById('mpcPlayModeSel').value = pad.mode || 'oneshot';
      document.getElementById('mpcPolySel').value = pad.poly || 'mono';
      document.getElementById('mpcMuteGrpSel').value = String(pad.muteGrp || 0);
      document.getElementById('mpcTuneSel').value = String(pad.tune || 0);
      document.getElementById('mpcColorSel').value = pad.color || 'amber';
      const lvl = pad.level ?? 1.0;
      document.getElementById('mpcPadLevelSlider').value = lvl;
      document.getElementById('mpcPadLevelVal').textContent = `${Math.round(lvl * 100)}%`;
      document.getElementById('mpcResetPadBtn').textContent = pad.bundledUrl ? 'RESTORE DEF' : 'CLEAR PAD';
    }

    function renderSfxPads() {
      const grid = document.getElementById('sfxPadGrid');
      if (!grid) return;
      grid.innerHTML = '';

      const bankOffsetMap = { A: 0, B: 8, C: 16, D: 24, E: 32, F: 40, G: 48, H: 56 };
      const bankOffset = bankOffsetMap[state.sfxBank] || 0;
      ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].forEach((b) => {
        const elBtn = document.getElementById(`mpcBank${b}Btn`);
        if (elBtn) {
          elBtn.classList.toggle('active', state.sfxBank === b);
          elBtn.setAttribute('aria-selected', String(state.sfxBank === b));
        }
      });

      const fullBtn = document.getElementById('sfxFullLevelBtn');
      if (fullBtn) fullBtn.classList.toggle('btn-on', state.sfxFullLevel);

      for (let slot = 0; slot < 8; slot++) {
        const idx = bankOffset + slot;
        const pad = sfxPads[idx];
        const isEmpty = !pad.buffer && !pad.synth;
        const isSelected = state.sfxEditMode && state.sfxSelectedPad === idx;

        const el = document.createElement('div');
        el.className = `sfx-pad ${isEmpty ? 'empty-pad' : ''} ${isSelected ? 'selected' : ''} ${sfxSwapMode ? 'swap-mode' : ''} ${sfxSwapMode && sfxSwapSourceIdx === idx ? 'swap-source' : ''}`;
        el.dataset.sfxIdx = idx;
        el.dataset.padColor = pad.color || 'steel';
        if (!isEmpty) el.dataset.padMode = pad.mode === 'hold' ? 'hold' : (pad.mode === 'loop' ? 'loop' : 'oneshot');

        const top = document.createElement('div');
        top.className = 'sfx-pad-top';

        const num = document.createElement('span');
        num.className = 'sfx-pad-num';
        num.textContent = pad.code;

        const modeIcon = pad.mode === 'hold' ? '●' : (pad.mode === 'loop' ? '↻' : '▶');
        const modeLabel = pad.mode === 'hold' ? 'HOLD' : (pad.mode === 'loop' ? 'LOOP' : 'SHOT');
        const routeTag = (pad.route === 'CLICK') ? 'CLK' : (pad.route === 'DATA' ? 'DATA' : ((pad.route === 'L' || pad.route === 'R' || pad.route === 'LR') ? pad.route : ''));
        const tuneTag = (pad.tune && Number(pad.tune) !== 0) ? `${Number(pad.tune) > 0 ? '+' : ''}${pad.tune}ST` : '';
        const lvlPct = Math.round((pad.level ?? 1.0) * 100);
        const lvlTag = lvlPct !== 100 ? `${lvlPct}%` : '';

        const right = document.createElement('span');
        right.className = 'sfx-pad-right';

        if (!isEmpty) {
          const modePill = document.createElement('span');
          modePill.className = 'sfx-pad-mode';
          modePill.textContent = `${modeIcon} ${modeLabel}`;
          right.append(modePill);
        }

        const extra = [routeTag, tuneTag, lvlTag].filter(Boolean);
        if (!isEmpty && extra.length) {
          const meta = document.createElement('span');
          meta.className = 'sfx-pad-meta';
          meta.textContent = extra.join(' · ');
          right.append(meta);
        }

        top.append(num, right);

        const title = document.createElement('div');
        title.className = 'sfx-pad-name';
        title.textContent = pad.name;

        const prog = document.createElement('div');
        prog.className = 'sfx-pad-prog';

        el.append(top, title, prog);

        el.addEventListener('touchstart', (e) => { e.preventDefault(); }, { passive: false });
        el.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          // In SWAP mode the whole pad is a reorder tap — no sound, no long-press edit
          if (sfxSwapMode) { handleSfxSwapTap(idx); return; }
          const rect = el.getBoundingClientRect();
          const relY = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
          const padRef = sfxPads[idx];

          // Top header strip (top 34%): 100% SILENT long-press edit zone for ALL pads (1-SHOT, HOLD, LOOP) — zero sound emitted!
          if (relY <= 0.34) {
            const startX = e.clientX;
            const startY = e.clientY;
            const holdTimer = setTimeout(() => {
              sfxHoldEditTimers.delete(e.pointerId);
              if (typeof openMpcPadEditor === 'function') openMpcPadEditor(idx);
            }, 420);
            sfxHoldEditTimers.set(e.pointerId, { timer: holdTimer, startX, startY });
            return;
          }

          // Main pad body (lower 66%): instant zero-latency live trigger!
          sfxHeld.set(e.pointerId, idx);
          // Double-tap this pad to STOP its playback (prevents getting stuck on long sounds)
          const tapNow = performance.now() / 1000;
          if (sfxLastTap[idx] && (tapNow - sfxLastTap[idx]) < 0.3) {
            sfxLastTap[idx] = 0;
            stopSfxPadVoices(idx, 0.03);
            return;
          }
          sfxLastTap[idx] = tapNow;
          // MPC-style Y-axis velocity when FULL LEVEL is OFF (bottom=soft, top=hard)
          const bodyRelY = Math.max(0, Math.min(1, (relY - 0.34) / 0.66));
          const touchVel = 0.35 + (1 - bodyRelY) * 0.65;
          triggerSfxPad(idx, touchVel);
          if (state.sfxNoteRepeat && padRef && padRef.mode !== 'hold' && padRef.mode !== 'loop') {
            const periodMs = Math.max(40, (60 / Math.max(30, state.bpm || 120) / (state.sfxRepeatDiv || 4)) * 1000);
            const timer = setInterval(() => {
              if (!sfxHeld.has(e.pointerId)) { clearInterval(timer); sfxRepeatTimers.delete(e.pointerId); return; }
              const jitter = (Math.random() * 2 - 1) * 0.08;
              triggerSfxPad(idx, Math.max(0.3, Math.min(1, touchVel + jitter)));
            }, periodMs);
            sfxRepeatTimers.set(e.pointerId, timer);
          }
        });
        el.addEventListener('pointermove', (e) => {
          const rec = sfxHoldEditTimers.get(e.pointerId);
          if (!rec) return;
          if (Math.hypot(e.clientX - rec.startX, e.clientY - rec.startY) > 16) {
            clearTimeout(rec.timer);
            sfxHoldEditTimers.delete(e.pointerId);
          }
        });


        grid.appendChild(el);
      }
      renderMpcEditPanel();
    }

    async function loadSavedSfxPadsFromDB() {
      for (let i = 0; i < sfxPads.length; i++) {
        const saved = await loadSettingFromDB(`sfx_pad_${i}`);
        if (!saved) continue;
        if (saved.name) sfxPads[i].name = saved.name;
        if (saved.synth !== undefined) sfxPads[i].synth = saved.synth || null;
        if (saved.bundledUrl !== undefined) sfxPads[i].bundledUrl = saved.bundledUrl || '';
        if (saved.fileName !== undefined) sfxPads[i].fileName = saved.fileName;
        if (saved.mode) sfxPads[i].mode = saved.mode;
        if (saved.poly) sfxPads[i].poly = saved.poly;
        if (saved.muteGrp !== undefined) sfxPads[i].muteGrp = Number(saved.muteGrp) || 0;
        if (saved.level !== undefined) sfxPads[i].level = Number(saved.level);
        if (saved.tune !== undefined) sfxPads[i].tune = Number(saved.tune) || 0;
        if (saved.color) sfxPads[i].color = saved.color;
        if (saved.route !== undefined) sfxPads[i].route = saved.route || '';
        if (saved.trimStart !== undefined) sfxPads[i].trimStart = Number(saved.trimStart) || 0;
        if (saved.trimEnd !== undefined) sfxPads[i].trimEnd = Number(saved.trimEnd) || 0;
        if (saved.release !== undefined) sfxPads[i].release = Number(saved.release);
        if (saved.audioData) {
          try {
            await initAudioGraph();
            sfxPads[i].buffer = await decodeAudio(audioCtx, saved.audioData.slice(0));
          } catch (_) {}
        }
      }
      renderSfxPads();
    }

    document.getElementById('sfxFileInput').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file || pendingSfxPadIdx === null) return;
      const idx = pendingSfxPadIdx;
      pendingSfxPadIdx = null;
      try {
        await initAudioGraph();
        await ensureAudioRunning();
        const raw = await file.arrayBuffer();
        const decoded = await decodeAudio(audioCtx, raw.slice(0));
        sfxPads[idx].buffer = decoded;
        sfxPads[idx].fileName = file.name;
        sfxPads[idx].name = file.name.replace(/\.[^/.]+$/, '').slice(0, 18).toUpperCase();
        sfxPads[idx].trimStart = 0;
        sfxPads[idx].trimEnd = Number(decoded.duration.toFixed(3));
        if (sfxPads[idx].color === 'steel') sfxPads[idx].color = 'cyan';
        await persistSfxPadToDB(idx, raw.slice(0));
        renderSfxPads();
        if (typeof refreshMpcPadEditorUI === 'function' && mpcPadEditorIdx === idx) refreshMpcPadEditorUI();
      } catch (_) {
        notify(`ไม่สามารถถอดรหัสไฟล์เสียง "${file.name}" ได้`, 5000);
      }
    });

    ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].forEach((bankKey, bankIdx) => {
      const btn = document.getElementById(`mpcBank${bankKey}Btn`);
      if (!btn) return;
      btn.addEventListener('click', () => {
        const slot = (state.sfxSelectedPad || 0) % 8;
        state.sfxBank = bankKey;
        state.sfxSelectedPad = bankIdx * 8 + slot;
        renderSfxPads();
        persistConsolePreferences();
      });
    });

    const PERC_ALL_BANKS = ['F1', 'F2', 'F3', 'F4', 'U1', 'U2', 'U3', 'U4'];
    const LEGACY_PERC_BANK_MAP = { A: 'U1', B: 'U2', C: 'U3', D: 'U4' };

    function normalizePercBankKey(bankKey) {
      if (LEGACY_PERC_BANK_MAP[bankKey]) return LEGACY_PERC_BANK_MAP[bankKey];
      return PERC_ALL_BANKS.includes(bankKey) ? bankKey : 'F1';
    }

    function setPercBank(bankKey) {
      const resolved = normalizePercBankKey(bankKey);
      state.percBank = resolved;
      const vp = document.getElementById('view-percussion');
      if (vp) vp.dataset.percBank = resolved;
      PERC_ALL_BANKS.forEach((b) => {
        const elBtn = document.getElementById(`percBank${b}Btn`);
        if (elBtn) {
          elBtn.classList.toggle('active', b === resolved);
          elBtn.setAttribute('aria-selected', String(b === resolved));
        }
      });
    }
    PERC_ALL_BANKS.forEach((bankKey) => {
      const btn = document.getElementById(`percBank${bankKey}Btn`);
      if (btn) btn.addEventListener('click', () => { setPercBank(bankKey); persistConsolePreferences(); });
    });

    // ===== Percussion preset pad SWAP (two-tap reorder, cross-bank) =====
    function percPresetButtons() {
      return Array.from(document.querySelectorAll('#view-percussion .perc-preset-grid button[data-preset]'));
    }

    function syncPercSwapUI() {
      const vp = document.getElementById('view-percussion');
      if (vp) vp.classList.toggle('perc-swap-mode', percSwapMode);
      percPresetButtons().forEach((b, i) => b.classList.toggle('perc-swap-source', percSwapMode && percSwapSourceIdx === i));
    }

    function percSwapToggle() {
      percSwapMode = !percSwapMode;
      percSwapSourceIdx = null;
      const btn = document.getElementById('percSwapBtn');
      if (btn) { btn.classList.toggle('btn-on', percSwapMode); btn.textContent = percSwapMode ? '✅ DONE' : '↔ SWAP PAD'; }
      syncPercSwapUI();
      if (percSwapMode) notify('แตะแพดต้น แล้วแตะแพดปลายเพื่อสลับ (กดช่องเดิมซ้ำ = ยกเลิก · สลับข้าม Bank ได้)', 5000);
    }

    function handlePercSwapTap(btn) {
      const btns = percPresetButtons();
      const idx = btns.indexOf(btn);
      if (idx < 0) return;
      if (percSwapSourceIdx === null) { percSwapSourceIdx = idx; syncPercSwapUI(); return; }
      if (percSwapSourceIdx === idx) { percSwapSourceIdx = null; syncPercSwapUI(); return; }
      const a = percSwapSourceIdx;
      percSwapSourceIdx = null;
      swapPercPresetPads(a, idx);
      syncPercSwapUI();
    }

    function readPercPadLayout() {
      return percPresetButtons().map((b) => ({
        preset: b.dataset.preset,
        bank: b.dataset.percBank,
        color: b.dataset.padColor,
        label: b.textContent.trim(),
        defaultLabel: b.dataset.defaultLabel || b.textContent.trim()
      }));
    }

    function applyPercPadLayout(layout) {
      if (!Array.isArray(layout) || !layout.length) return;
      const btns = percPresetButtons();
      // Legacy 4-bank (48-pad) layout -> automatically migrate to the 48 User slots (U1–U4) on the right
      const isLegacy48 = layout.length <= 48 && layout.every((it) => !it || !it.preset || !String(it.preset).startsWith('fac_'));
      const offset = isLegacy48 ? 48 : 0;
      layout.forEach((it, i) => {
        const b = btns[offset + i]; if (!b || !it || !it.preset) return;
        b.dataset.preset = it.preset;
        b.dataset.percBank = normalizePercBankKey(it.bank || (isLegacy48 ? 'A' : 'F1'));
        b.dataset.padColor = it.color || 'steel';
        b.dataset.defaultLabel = it.defaultLabel || it.label || b.textContent.trim();
        b.textContent = it.label || b.textContent;
      });
    }

    async function persistPercPadLayout() {
      try { await saveSettingToDB('perc_pad_order_v1', readPercPadLayout()); } catch (_) {}
    }

    async function swapPercPresetPads(a, b) {
      if (a === b) return;
      const btns = percPresetButtons();
      const ba = btns[a]; const bb = btns[b];
      if (!ba || !bb) return;
      const attrKeys = ['preset', 'percBank', 'padColor', 'defaultLabel'];
      const tmp = {};
      attrKeys.forEach((k) => { tmp[k] = ba.dataset[k]; ba.dataset[k] = bb.dataset[k]; bb.dataset[k] = tmp[k]; });
      const tmpText = ba.textContent; ba.textContent = bb.textContent; bb.textContent = tmpText;
      await persistPercPadLayout();
    }

    document.getElementById('percSwapBtn')?.addEventListener('click', percSwapToggle);

    (function initPercHumanAndRepeat() {
      try {
        const h = localStorage.getItem('soulciety_perc_human_ms');
        state.percHumanMs = h == null ? 3 : Math.max(0, Math.min(12, Number(h) || 0));
        state.sfxNoteRepeat = localStorage.getItem('soulciety_sfx_repeat') === '1';
      } catch (_) { state.percHumanMs = 3; }
      const hs = document.getElementById('percHumanSlider'), hv = document.getElementById('percHumanVal');
      hs.value = String(state.percHumanMs); hv.textContent = `${state.percHumanMs} ms`;
      hs.addEventListener('input', (e) => {
        state.percHumanMs = Number(e.target.value); hv.textContent = `${state.percHumanMs} ms`;
        try { localStorage.setItem('soulciety_perc_human_ms', String(state.percHumanMs)); } catch (_) {}
        persistConsolePreferences();
      });
      const rr = document.getElementById('sfxRepeatRate');
      try { state.sfxRepeatDiv = Number(localStorage.getItem('soulciety_sfx_repeat_div')) || 4; } catch (_) { state.sfxRepeatDiv = 4; }
      rr.value = String(state.sfxRepeatDiv);
      rr.addEventListener('change', () => {
        state.sfxRepeatDiv = Number(rr.value) || 4;
        try { localStorage.setItem('soulciety_sfx_repeat_div', String(state.sfxRepeatDiv)); } catch (_) {}
        persistConsolePreferences();
      });
      const rb = document.getElementById('sfxRepeatBtn');
      rb.classList.toggle('btn-on', state.sfxNoteRepeat); rb.setAttribute('aria-pressed', String(state.sfxNoteRepeat));
      rb.addEventListener('click', () => {
        state.sfxNoteRepeat = !state.sfxNoteRepeat;
        rb.classList.toggle('btn-on', state.sfxNoteRepeat); rb.setAttribute('aria-pressed', String(state.sfxNoteRepeat));
        try { localStorage.setItem('soulciety_sfx_repeat', state.sfxNoteRepeat ? '1' : '0'); } catch (_) {}
        persistConsolePreferences();
      });
    })();

    document.getElementById('sfxFullLevelBtn').addEventListener('click', () => {
      state.sfxFullLevel = !state.sfxFullLevel;
      renderSfxPads();
      persistConsolePreferences();
    });

    document.getElementById('sfxEditModeBtn').addEventListener('click', (e) => {
      state.sfxEditMode = !state.sfxEditMode;
      // Entering PROG EDIT cancels any lingering swap mode
      if (state.sfxEditMode) { sfxSwapMode = false; sfxSwapSourceIdx = null; }
      e.currentTarget.classList.toggle('btn-on', state.sfxEditMode);
      e.currentTarget.textContent = state.sfxEditMode ? 'DONE' : 'PROG EDIT';
      renderSfxPads();
    });

    document.getElementById('sfxSwapBtn').addEventListener('click', (e) => {
      sfxSwapMode = !sfxSwapMode;
      sfxSwapSourceIdx = null;
      if (sfxSwapMode) { state.sfxEditMode = false; const eb = document.getElementById('sfxEditModeBtn'); if (eb) { eb.classList.remove('btn-on'); eb.textContent = 'PROG EDIT'; } }
      e.currentTarget.classList.toggle('btn-on', sfxSwapMode);
      e.currentTarget.textContent = sfxSwapMode ? '✅ DONE' : '↔ SWAP PAD';
      renderSfxPads();
      if (sfxSwapMode) notify('แตะแป้นต้น แล้วแตะแป้นปลายเพื่อสลับตำแหน่ง (กดช่องเดิมซ้ำ = ยกเลิก)', 5000);
    });

    function setSfxSwapSource(idx) {
      sfxSwapSourceIdx = idx;
      renderSfxPads();
    }

    async function swapSfxPads(a, b) {
      if (a === b || a == null || b == null) return;
      const pa = sfxPads[a]; const pb = sfxPads[b];
      const contentKeys = ['synth', 'bundledUrl', 'name', 'fileName', 'mode', 'poly', 'muteGrp', 'level', 'tune', 'color', 'route', 'trimStart', 'trimEnd', 'buffer', 'bundledBuffer'];
      const tmp = {};
      contentKeys.forEach((k) => { tmp[k] = pa[k]; pa[k] = pb[k]; pb[k] = tmp[k]; });
      // Swap persisted records (raw audio + overrides) so the sound follows the pad across reloads
      const recA = await loadSettingFromDB(`sfx_pad_${a}`);
      const recB = await loadSettingFromDB(`sfx_pad_${b}`);
      await persistSfxPadToDB(a, recB ? recB.audioData : null);
      await persistSfxPadToDB(b, recA ? recA.audioData : null);
      renderSfxPads();
      syncSetupMpcPadSelect();
    }

    function handleSfxSwapTap(idx) {
      if (sfxSwapSourceIdx === null) { setSfxSwapSource(idx); return; }
      if (sfxSwapSourceIdx === idx) { sfxSwapSourceIdx = null; renderSfxPads(); return; }
      const a = sfxSwapSourceIdx;
      sfxSwapSourceIdx = null;
      swapSfxPads(a, idx);
    }

    document.getElementById('mpcLoadWavBtn').addEventListener('click', () => {
      pendingSfxPadIdx = state.sfxSelectedPad;
      const input = document.getElementById('sfxFileInput');
      input.value = '';
      input.click();
    });

    document.getElementById('mpcRenameBtn').addEventListener('click', async () => {
      const idx = state.sfxSelectedPad;
      const pad = sfxPads[idx];
      if (!pad) return;
      const nextName = await askText(`Rename ${pad.code}:`, pad.name);
      if (nextName && nextName.trim()) {
        pad.name = nextName.trim().slice(0, 18).toUpperCase();
        await persistSfxPadToDB(idx);
        renderSfxPads();
      }
    });

    document.getElementById('mpcResetPadBtn').addEventListener('click', async () => {
      const idx = state.sfxSelectedPad;
      const def = SFX_DEFAULT_PADS[idx];
      const pad = sfxPads[idx];
      if (!def || !pad) return;
      stopSfxPadVoices(idx, 0.015);
      pad.name = def.name;
      pad.fileName = def.fileName;
      pad.mode = def.mode;
      pad.poly = def.poly;
      pad.muteGrp = def.muteGrp;
      pad.level = def.level;
      pad.tune = def.tune;
      pad.color = def.color;
      pad.buffer = pad.bundledBuffer || null;
      await persistSfxPadToDB(idx, null);
      renderSfxPads();
    });

    document.getElementById('mpcPlayModeSel').addEventListener('change', async (e) => {
      const idx = state.sfxSelectedPad;
      stopSfxPadVoices(idx, 0.015);
      sfxPads[idx].mode = e.target.value;
      await persistSfxPadToDB(idx);
      renderSfxPads();
    });

    document.getElementById('mpcPolySel').addEventListener('change', async (e) => {
      const idx = state.sfxSelectedPad;
      sfxPads[idx].poly = e.target.value;
      await persistSfxPadToDB(idx);
      renderSfxPads();
    });

    document.getElementById('mpcMuteGrpSel').addEventListener('change', async (e) => {
      const idx = state.sfxSelectedPad;
      sfxPads[idx].muteGrp = Number(e.target.value) || 0;
      await persistSfxPadToDB(idx);
      renderSfxPads();
    });

    document.getElementById('mpcTuneSel').addEventListener('change', async (e) => {
      const idx = state.sfxSelectedPad;
      sfxPads[idx].tune = Number(e.target.value) || 0;
      await persistSfxPadToDB(idx);
      renderSfxPads();
    });

    document.getElementById('mpcColorSel').addEventListener('change', async (e) => {
      const idx = state.sfxSelectedPad;
      sfxPads[idx].color = e.target.value;
      await persistSfxPadToDB(idx);
      renderSfxPads();
    });

    document.getElementById('mpcPadLevelSlider').addEventListener('input', (e) => {
      const idx = state.sfxSelectedPad;
      const val = Number(e.target.value);
      sfxPads[idx].level = val;
      document.getElementById('mpcPadLevelVal').textContent = `${Math.round(val * 100)}%`;
      const padEl = document.querySelector(`.sfx-pad[data-sfx-idx="${idx}"] .sfx-pad-meta`);
      if (padEl) {
        const pad = sfxPads[idx];
        const routeTag = (pad.route === 'CLICK') ? 'CLK' : (pad.route === 'DATA' ? 'DATA' : ((pad.route === 'L' || pad.route === 'R' || pad.route === 'LR') ? pad.route : ''));
        const tuneTag = (pad.tune && Number(pad.tune) !== 0) ? `${Number(pad.tune) > 0 ? '+' : ''}${pad.tune}ST` : '';
        const lvlTag = Math.round(val * 100) !== 100 ? `${Math.round(val * 100)}%` : '';
        const parts = [routeTag, tuneTag, lvlTag].filter(Boolean);
        padEl.textContent = parts.join(' · ');
      }
    });

    document.getElementById('mpcPadLevelSlider').addEventListener('change', async () => {
      await persistSfxPadToDB(state.sfxSelectedPad);
    });

    document.getElementById('mpcSavePadBtn').addEventListener('click', async (e) => {
      const idx = state.sfxSelectedPad;
      const btn = e.currentTarget;
      const pad = sfxPads[idx];
      if (!pad) return;
      await persistSfxPadToDB(idx);
      if (btn) btn.textContent = 'SAVED ✓';
      transitionStatusEl.textContent = `PAD ${pad.code} SAVED (${Math.round((pad.level ?? 1) * 100)}%)`;
      notify(`บันทึก PAD ${pad.code} แล้ว ✓`);
      setTimeout(() => { if (btn) btn.textContent = 'SAVE PAD'; }, 1400);
      renderSfxPads();
    });

    document.getElementById('sfxRouteBtn').addEventListener('click', (e) => {
      const musicSide = state.clickChannel === 'L' ? 'R' : 'L';
      state.sfxRoute = state.sfxRoute === 'LR' ? musicSide : 'LR';
      e.currentTarget.textContent = state.sfxRoute === 'LR' ? 'OUT: L+R' : `OUT: ${state.sfxRoute}`;
      applySfxGains();
      try { rewireActiveSfxVoices(); } catch (_) {}
      syncAllMixerSlidersUI();
      persistConsolePreferences();
    });

    document.getElementById('sfxStopAllBtn').addEventListener('click', () => { sfxHeld.clear(); stopAllSfx(); });

    const sfxHoldEditTimers = new Map(); // pointerId -> { timer, startX, startY }

    // Window-level release per pointerId so multi-touch HOLD pads release independently
    const releaseHeldSfxPointer = (e) => {
      if (sfxHoldEditTimers.has(e.pointerId)) {
        clearTimeout(sfxHoldEditTimers.get(e.pointerId).timer);
        sfxHoldEditTimers.delete(e.pointerId);
      }
      if (sfxRepeatTimers.has(e.pointerId)) { clearInterval(sfxRepeatTimers.get(e.pointerId)); sfxRepeatTimers.delete(e.pointerId); }
      if (!sfxHeld.has(e.pointerId)) return;
      const padIdx = sfxHeld.get(e.pointerId);
      sfxHeld.delete(e.pointerId);
      if (![...sfxHeld.values()].includes(padIdx)) {
        releaseSfxPad(padIdx);
      }
    };
    window.addEventListener('pointerup', releaseHeldSfxPointer);
    window.addEventListener('pointercancel', releaseHeldSfxPointer);

    document.getElementById('sfxGainSlider').addEventListener('input', (e) => {
      state.sfxGain = Number(e.target.value);
      document.getElementById('sfxGainVal').textContent = `${Math.round(state.sfxGain * 100)}%`;
      applySfxGains();
      syncAllMixerSlidersUI();
      // Keep the SFX fader on the MIXER in step with the Setup slider (it used to drift).
      try { if (typeof window.__scSyncLevelsFromState === 'function') window.__scSyncLevelsFromState(null, false); } catch (_) {}
      persistConsolePreferences();
    });

    // ==================== MPC PAD LONG-PRESS EDITOR MODAL CONTROLLER ====================
    let mpcPadEditorIdx = -1;
    let padEdWaveDragMode = null; // 'start' | 'end' | null

    function drawPadEditorWaveform(pad) {
      const canvas = document.getElementById('padEdWaveCanvas');
      const emptyEl = document.getElementById('padEdWaveEmpty');
      if (!canvas) return;
      const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
      const w = Math.max(240, canvas.clientWidth || 560);
      const h = Math.max(80, canvas.clientHeight || 112);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      const ctx = canvas.getContext('2d');
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.fillStyle = '#070a0f';
      ctx.fillRect(0, 0, w, h);

      // Center zero line
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.stroke();

      if (!pad || !pad.buffer) {
        if (emptyEl) emptyEl.style.display = 'flex';
        ctx.restore();
        return;
      }
      if (emptyEl) emptyEl.style.display = 'none';

      const buf = pad.buffer;
      const dur = Math.max(0.01, buf.duration);
      const ch0 = buf.getChannelData(0);
      const ch1 = buf.numberOfChannels > 1 ? buf.getChannelData(1) : null;
      const samplesPerPx = Math.max(1, Math.floor(ch0.length / w));

      const tStart = Math.max(0, Math.min(dur - 0.01, Number(pad.trimStart) || 0));
      const tEnd = (Number(pad.trimEnd) > tStart + 0.01) ? Math.min(dur, Number(pad.trimEnd)) : dur;
      const startX = (tStart / dur) * w;
      const endX = (tEnd / dur) * w;

      // Draw waveform bars
      for (let x = 0; x < w; x++) {
        const s0 = Math.floor((x / w) * ch0.length);
        const s1 = Math.min(ch0.length, s0 + samplesPerPx);
        let peak = 0;
        const step = Math.max(1, Math.floor((s1 - s0) / 32));
        for (let i = s0; i < s1; i += step) {
          let v = Math.abs(ch0[i]);
          if (ch1) v = Math.max(v, Math.abs(ch1[i]));
          if (v > peak) peak = v;
        }
        const barH = Math.max(1.5, peak * (h * 0.88));
        const inRegion = x >= startX && x <= endX;
        ctx.fillStyle = inRegion ? '#38bdf8' : 'rgba(100, 116, 139, 0.35)';
        ctx.fillRect(x, (h - barH) / 2, 1.2, barH);
      }

      // Shaded trimmed-out areas
      ctx.fillStyle = 'rgba(2, 6, 14, 0.58)';
      if (startX > 0) ctx.fillRect(0, 0, startX, h);
      if (endX < w) ctx.fillRect(endX, 0, w - endX, h);

      // IN (Head) marker - green
      ctx.strokeStyle = '#4ade80';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(startX, 0); ctx.lineTo(startX, h); ctx.stroke();
      ctx.fillStyle = '#4ade80';
      ctx.fillRect(Math.max(0, Math.min(w - 28, startX)), 0, 28, 16);
      ctx.fillStyle = '#052e16';
      ctx.font = 'bold 10px monospace';
      ctx.fillText('IN', Math.max(4, Math.min(w - 22, startX + 6)), 12);

      // OUT (Tail) marker - red
      ctx.strokeStyle = '#f87171';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(endX, 0); ctx.lineTo(endX, h); ctx.stroke();
      ctx.fillStyle = '#f87171';
      ctx.fillRect(Math.max(0, Math.min(w - 32, endX - 32)), h - 16, 32, 16);
      ctx.fillStyle = '#450a0a';
      ctx.font = 'bold 10px monospace';
      ctx.fillText('OUT', Math.max(4, Math.min(w - 28, endX - 28)), h - 4);

      ctx.restore();
    }

    function refreshMpcPadEditorUI() {
      if (mpcPadEditorIdx < 0 || !sfxPads[mpcPadEditorIdx]) return;
      const pad = sfxPads[mpcPadEditorIdx];
      document.getElementById('padEdCodeBadge').textContent = `PAD ${pad.code}`;
      const padSel = document.getElementById('padEdPadSelect');
      if (padSel) {
        padSel.innerHTML = sfxPads.map((p, i) => `<option value="${i}">${escapeUpdateHtml(p.code)} · ${escapeUpdateHtml(p.name)}${p.mode === 'hold' ? ' (HOLD)' : ''}</option>`).join('');
        padSel.value = String(mpcPadEditorIdx);
      }
      document.getElementById('padEdName').value = pad.name || '';

      const effRoute = (pad.route === 'L' || pad.route === 'R' || pad.route === 'LR' || pad.route === 'CLICK' || pad.route === 'DATA') ? pad.route : (state.sfxRoute || 'L');
      ['L', 'LR', 'R', 'CLICK', 'DATA'].forEach((r) => {
        const b = document.getElementById(`padEdRoute${r}`);
        if (b) b.classList.toggle('active', effRoute === r);
      });

      const lvl = pad.level ?? 1.0;
      document.getElementById('padEdLevel').value = lvl;
      document.getElementById('padEdLevelVal').textContent = `${Math.round(lvl * 100)}%`;

      const tune = Number(pad.tune || 0);
      document.getElementById('padEdTune').value = tune;
      document.getElementById('padEdTuneVal').textContent = `${tune > 0 ? '+' : ''}${tune} ST`;
      document.getElementById('padEdMode').value = pad.mode || 'oneshot';
      document.getElementById('padEdPoly').value = pad.poly || 'mono';
      document.getElementById('padEdMuteGrp').value = String(pad.muteGrp || 0);
      document.getElementById('padEdColor').value = pad.color || 'steel';

      const isHoldMode = pad.mode === 'hold';
      const rel = (typeof pad.release === 'number') ? pad.release : 0.45;
      const relSlider = document.getElementById('padEdRelease');
      if (relSlider) {
        relSlider.value = rel;
        relSlider.disabled = !isHoldMode;
        relSlider.style.opacity = isHoldMode ? '' : '0.4';
      }
      document.getElementById('padEdReleaseVal').textContent = `${rel.toFixed(2)}s`;

      const hasBuf = Boolean(pad.buffer);
      const dur = hasBuf ? Math.max(0.01, pad.buffer.duration) : 0;
      document.getElementById('padEdFileName').textContent = hasBuf
        ? `${pad.fileName || 'Custom Sample'} (${dur.toFixed(2)}s)`
        : (pad.synth ? `Built-in Synth (${pad.synth}) — โหลดไฟล์เสียงมาแทนที่ได้` : 'ยังไม่มีไฟล์เสียง (กดโหลดไฟล์ Sampling)');
      document.getElementById('padEdResetBtn').textContent = pad.bundledUrl ? '↺ คืนค่าเริ่มต้น' : '🗑 ล้างแพด';

      const sSlider = document.getElementById('padEdTrimStartSlider');
      const eSlider = document.getElementById('padEdTrimEndSlider');
      const autoBtn = document.getElementById('padEdAutoTrimBtn');
      const fullBtn = document.getElementById('padEdResetTrimBtn');

      if (hasBuf) {
        const tStart = Math.max(0, Math.min(dur - 0.01, Number(pad.trimStart) || 0));
        const tEnd = (Number(pad.trimEnd) > tStart + 0.01) ? Math.min(dur, Number(pad.trimEnd)) : dur;
        pad.trimStart = Number(tStart.toFixed(3));
        pad.trimEnd = Number(tEnd.toFixed(3));

        sSlider.disabled = false; eSlider.disabled = false;
        autoBtn.disabled = false; fullBtn.disabled = false;
        sSlider.max = dur.toFixed(3); eSlider.max = dur.toFixed(3);
        sSlider.value = pad.trimStart; eSlider.value = pad.trimEnd;
        document.getElementById('padEdTrimStartVal').textContent = `${pad.trimStart.toFixed(3)}s`;
        document.getElementById('padEdTrimEndVal').textContent = `${pad.trimEnd.toFixed(3)}s`;
        document.getElementById('padEdTrimLenVal').textContent = `LEN ${Math.max(0.01, pad.trimEnd - pad.trimStart).toFixed(2)}s`;
      } else {
        sSlider.disabled = true; eSlider.disabled = true;
        autoBtn.disabled = true; fullBtn.disabled = true;
        sSlider.max = 1; eSlider.max = 1; sSlider.value = 0; eSlider.value = 1;
        document.getElementById('padEdTrimStartVal').textContent = '0.000s';
        document.getElementById('padEdTrimEndVal').textContent = '0.000s';
        document.getElementById('padEdTrimLenVal').textContent = 'NO SAMPLE';
      }

      requestAnimationFrame(() => drawPadEditorWaveform(pad));
    }

    function openMpcPadEditor(idx) {
      if (idx < 0 || !sfxPads[idx]) return;
      mpcPadEditorIdx = idx;
      state.sfxSelectedPad = idx;
      const bd = document.getElementById('mpcPadEditorBackdrop');
      if (bd) bd.classList.add('open');
      refreshMpcPadEditorUI();
    }

    function closeMpcPadEditor() {
      const bd = document.getElementById('mpcPadEditorBackdrop');
      if (bd) bd.classList.remove('open');
      mpcPadEditorIdx = -1;
      renderSfxPads();
    }

    document.getElementById('padEdCloseBtn').addEventListener('click', closeMpcPadEditor);
    document.getElementById('padEdSaveCloseBtn').addEventListener('click', async () => {
      if (mpcPadEditorIdx >= 0) {
        await persistSfxPadToDB(mpcPadEditorIdx);
        notify(`บันทึก PAD ${sfxPads[mpcPadEditorIdx].code} แล้ว ✓`, 2000);
      }
      closeMpcPadEditor();
    });
    document.getElementById('mpcPadEditorBackdrop').addEventListener('click', (e) => {
      if (e.target.id === 'mpcPadEditorBackdrop') closeMpcPadEditor();
    });

    document.getElementById('padEdPadSelect').addEventListener('change', (e) => {
      const nextIdx = Number(e.target.value);
      if (Number.isFinite(nextIdx) && sfxPads[nextIdx]) {
        mpcPadEditorIdx = nextIdx;
        state.sfxSelectedPad = nextIdx;
        refreshMpcPadEditorUI();
      }
    });

    document.getElementById('padEdTestBtn').addEventListener('click', () => {
      if (mpcPadEditorIdx < 0) return;
      const testIdx = mpcPadEditorIdx;
      const testPad = sfxPads[testIdx];
      if (testPad && testPad.mode === 'hold') {
        // Hold pads require a held pointer; simulate one for TEST, then stop shortly after
        const fakeId = 'test-' + Math.random();
        sfxHeld.set(fakeId, testIdx);
        stopSfxPadVoices(testIdx, 0.015);
        triggerSfxPad(testIdx, 1.0);
        setTimeout(() => { stopSfxPadVoices(testIdx, 0.03); sfxHeld.delete(fakeId); }, 550);
      } else {
        triggerSfxPad(testIdx, 1.0);
      }
    });

    document.getElementById('padEdName').addEventListener('input', (e) => {
      if (mpcPadEditorIdx < 0) return;
      sfxPads[mpcPadEditorIdx].name = e.target.value.slice(0, 20);
      renderSfxPads();
    });
    document.getElementById('padEdName').addEventListener('change', async () => {
      if (mpcPadEditorIdx >= 0) await persistSfxPadToDB(mpcPadEditorIdx);
    });

    ['L', 'LR', 'R', 'CLICK', 'DATA'].forEach((r) => {
      document.getElementById(`padEdRoute${r}`).addEventListener('click', async () => {
        if (mpcPadEditorIdx < 0) return;
        sfxPads[mpcPadEditorIdx].route = r;
        refreshMpcPadEditorUI();
        renderSfxPads();
        await persistSfxPadToDB(mpcPadEditorIdx);
      });
    });

    document.getElementById('padEdLevel').addEventListener('input', (e) => {
      if (mpcPadEditorIdx < 0) return;
      const v = Number(e.target.value);
      sfxPads[mpcPadEditorIdx].level = v;
      document.getElementById('padEdLevelVal').textContent = `${Math.round(v * 100)}%`;
      renderSfxPads();
    });
    document.getElementById('padEdLevel').addEventListener('change', async () => {
      if (mpcPadEditorIdx >= 0) await persistSfxPadToDB(mpcPadEditorIdx);
    });

    document.getElementById('padEdTune').addEventListener('input', (e) => {
      if (mpcPadEditorIdx < 0) return;
      const v = Number(e.target.value) || 0;
      sfxPads[mpcPadEditorIdx].tune = v;
      document.getElementById('padEdTuneVal').textContent = `${v > 0 ? '+' : ''}${v} ST`;
      renderSfxPads();
    });
    document.getElementById('padEdTune').addEventListener('change', async () => {
      if (mpcPadEditorIdx >= 0) await persistSfxPadToDB(mpcPadEditorIdx);
    });

    document.getElementById('padEdMode').addEventListener('change', async (e) => {
      if (mpcPadEditorIdx < 0) return;
      sfxPads[mpcPadEditorIdx].mode = e.target.value;
      renderSfxPads();
      refreshMpcPadEditorUI();
      await persistSfxPadToDB(mpcPadEditorIdx);
    });
    document.getElementById('padEdPoly').addEventListener('change', async (e) => {
      if (mpcPadEditorIdx < 0) return;
      sfxPads[mpcPadEditorIdx].poly = e.target.value;
      renderSfxPads();
      await persistSfxPadToDB(mpcPadEditorIdx);
    });
    document.getElementById('padEdRelease').addEventListener('input', (e) => {
      if (mpcPadEditorIdx < 0) return;
      const v = Math.max(0.02, Math.min(2, Number(e.target.value) || 0.02));
      sfxPads[mpcPadEditorIdx].release = v;
      document.getElementById('padEdReleaseVal').textContent = `${v.toFixed(2)}s`;
    });
    document.getElementById('padEdRelease').addEventListener('change', async () => {
      if (mpcPadEditorIdx >= 0) await persistSfxPadToDB(mpcPadEditorIdx);
    });
    document.getElementById('padEdMuteGrp').addEventListener('change', async (e) => {
      if (mpcPadEditorIdx < 0) return;
      sfxPads[mpcPadEditorIdx].muteGrp = Number(e.target.value) || 0;
      renderSfxPads();
      await persistSfxPadToDB(mpcPadEditorIdx);
    });
    document.getElementById('padEdColor').addEventListener('change', async (e) => {
      if (mpcPadEditorIdx < 0) return;
      sfxPads[mpcPadEditorIdx].color = e.target.value;
      renderSfxPads();
      await persistSfxPadToDB(mpcPadEditorIdx);
    });

    document.getElementById('padEdLoadBtn').addEventListener('click', () => {
      if (mpcPadEditorIdx < 0) return;
      pendingSfxPadIdx = mpcPadEditorIdx;
      const inp = document.getElementById('sfxFileInput');
      inp.value = '';
      inp.click();
    });

    document.getElementById('padEdResetBtn').addEventListener('click', async () => {
      if (mpcPadEditorIdx < 0) return;
      const idx = mpcPadEditorIdx;
      const pad = sfxPads[idx];
      const def = SFX_DEFAULT_PADS[idx];
      // Stop any currently-playing voice on this pad (e.g. a looping pad) so reset takes effect cleanly
      stopSfxPadVoices(idx, 0.015);
      pad.buffer = pad.bundledBuffer || null;
      pad.fileName = pad.bundledBuffer ? 'bundled' : '';
      pad.name = def.name;
      pad.level = def.level ?? 1.0;
      pad.tune = def.tune || 0;
      pad.mode = def.mode || 'oneshot';
      pad.poly = def.poly || 'mono';
      pad.muteGrp = def.muteGrp || 0;
      pad.color = def.color || 'steel';
      pad.route = '';
      pad.release = 0.45;
      pad.trimStart = 0;
      pad.trimEnd = pad.buffer ? Number(pad.buffer.duration.toFixed(3)) : 0;
      await persistSfxPadToDB(idx, null);
      refreshMpcPadEditorUI();
      renderSfxPads();
      notify(`รีเซ็ต PAD ${pad.code} แล้ว`, 2000);
    });

    function updatePadTrimValues(newStart, newEnd, persist = false) {
      if (mpcPadEditorIdx < 0) return;
      const pad = sfxPads[mpcPadEditorIdx];
      if (!pad || !pad.buffer) return;
      const dur = Math.max(0.02, pad.buffer.duration);
      const minGap = Math.min(0.02, dur * 0.25);
      let s = Math.max(0, Math.min(dur - minGap, Number(newStart) || 0));
      let e = Math.max(s + minGap, Math.min(dur, Number.isFinite(Number(newEnd)) ? Math.max(0, Number(newEnd)) : dur));
      pad.trimStart = Number(s.toFixed(3));
      pad.trimEnd = Number(e.toFixed(3));
      document.getElementById('padEdTrimStartSlider').value = pad.trimStart;
      document.getElementById('padEdTrimEndSlider').value = pad.trimEnd;
      document.getElementById('padEdTrimStartVal').textContent = `${pad.trimStart.toFixed(3)}s`;
      document.getElementById('padEdTrimEndVal').textContent = `${pad.trimEnd.toFixed(3)}s`;
      document.getElementById('padEdTrimLenVal').textContent = `LEN ${(pad.trimEnd - pad.trimStart).toFixed(2)}s`;
      drawPadEditorWaveform(pad);
      if (persist) persistSfxPadToDB(mpcPadEditorIdx);
    }

    document.getElementById('padEdTrimStartSlider').addEventListener('input', (e) => {
      if (mpcPadEditorIdx < 0) return;
      const pad = sfxPads[mpcPadEditorIdx];
      updatePadTrimValues(Number(e.target.value), pad.trimEnd || pad.buffer?.duration || 1, false);
    });
    document.getElementById('padEdTrimStartSlider').addEventListener('change', async () => {
      if (mpcPadEditorIdx >= 0) await persistSfxPadToDB(mpcPadEditorIdx);
    });

    document.getElementById('padEdTrimEndSlider').addEventListener('input', (e) => {
      if (mpcPadEditorIdx < 0) return;
      const pad = sfxPads[mpcPadEditorIdx];
      updatePadTrimValues(pad.trimStart || 0, Number(e.target.value), false);
    });
    document.getElementById('padEdTrimEndSlider').addEventListener('change', async () => {
      if (mpcPadEditorIdx >= 0) await persistSfxPadToDB(mpcPadEditorIdx);
    });

    document.getElementById('padEdAutoTrimBtn').addEventListener('click', async () => {
      if (mpcPadEditorIdx < 0) return;
      const pad = sfxPads[mpcPadEditorIdx];
      if (!pad || !pad.buffer) return;
      const auto = detectTightWaveformTrim(pad.buffer);
      updatePadTrimValues(auto.startSec, auto.endSec, true);
      notify(`✂ AUTO TRIM: ${auto.startSec.toFixed(3)}s – ${auto.endSec.toFixed(3)}s`, 2200);
    });

    document.getElementById('padEdResetTrimBtn').addEventListener('click', async () => {
      if (mpcPadEditorIdx < 0) return;
      const pad = sfxPads[mpcPadEditorIdx];
      if (!pad || !pad.buffer) return;
      updatePadTrimValues(0, pad.buffer.duration, true);
    });

    // Touch/Mouse drag directly on Pad Waveform Canvas to adjust IN / OUT handles
    const padEdWaveCanvas = document.getElementById('padEdWaveCanvas');
    const applyPadWavePointer = (clientX) => {
      if (mpcPadEditorIdx < 0 || !padEdWaveDragMode) return;
      const pad = sfxPads[mpcPadEditorIdx];
      if (!pad || !pad.buffer) return;
      const rect = padEdWaveCanvas.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      const sec = ratio * pad.buffer.duration;
      if (padEdWaveDragMode === 'start') {
        updatePadTrimValues(sec, pad.trimEnd || pad.buffer.duration, false);
      } else {
        updatePadTrimValues(pad.trimStart || 0, sec, false);
      }
    };
    padEdWaveCanvas.addEventListener('pointerdown', (e) => {
      if (mpcPadEditorIdx < 0) return;
      const pad = sfxPads[mpcPadEditorIdx];
      if (!pad || !pad.buffer) return;
      e.preventDefault();
      try { padEdWaveCanvas.setPointerCapture(e.pointerId); } catch (_) {}
      const rect = padEdWaveCanvas.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
      const dur = Math.max(0.01, pad.buffer.duration);
      const startRatio = (Number(pad.trimStart) || 0) / dur;
      const endRatio = ((Number(pad.trimEnd) || dur) / dur);
      padEdWaveDragMode = Math.abs(ratio - startRatio) <= Math.abs(ratio - endRatio) ? 'start' : 'end';
      applyPadWavePointer(e.clientX);
    });
    padEdWaveCanvas.addEventListener('pointermove', (e) => {
      if (!padEdWaveDragMode) return;
      e.preventDefault();
      applyPadWavePointer(e.clientX);
    });
    const finishPadWaveDrag = async () => {
      if (!padEdWaveDragMode) return;
      padEdWaveDragMode = null;
      if (mpcPadEditorIdx >= 0) await persistSfxPadToDB(mpcPadEditorIdx);
    };
    padEdWaveCanvas.addEventListener('pointerup', finishPadWaveDrag);
    padEdWaveCanvas.addEventListener('pointercancel', finishPadWaveDrag);

    document.getElementById('saveSongToDbBtn').addEventListener('click', async () => {
      const rawTitle = (songTitleInput.value || state.currentFileName || 'Untitled').trim();
      const recordId = state.currentSongId || `song_${Date.now()}`;
      const pitchVal = state.pitchSemitones || 0;
      let audioToStore = state.currentAudioArrayBuffer || null;
      let audioFromStore = false;
      if (!audioToStore && recordId) {
        // The deck no longer keeps a 60 MB raw copy in RAM: read the payload back only when saving.
        try {
          const stored = await getSongByIdFromDB(recordId);
          audioToStore = (stored && stored.audioData) || null;
          audioFromStore = Boolean(stored && stored.audioFromStore);
        } catch (_) {}
      }
      if (!audioToStore) return notify('SELECT AUDIO FIRST');
      // Keep whatever the stored record already knows (cached analysis, fingerprint, Drive source...):
      // writing a fresh object here used to drop the analysis cache and forced a re-analysis.
      let storedMeta = null;
      try { storedMeta = await getSongMetaByIdFromDB(recordId); } catch (_) {}
      await saveSongRecordToDB({
        ...(storedMeta || {}),
        id: recordId, title: rawTitle, fileName: state.currentFileName,
        audioData: audioToStore, audioFromStore,
        songBpm: state.songBpm, downbeatOffsetSec: state.trimStartSec,
        trimStartSec: state.trimStartSec, trimEndSec: state.trimEndSec,
        pitchSemitones: pitchVal, dataGainL: state.dataGainL, dataGainR: state.dataGainR
      });
      if (state.currentFileName) {
        await saveSettingToDB(`trim_by_file::${state.currentFileName}`, {
          trimStartSec: state.trimStartSec,
          trimEndSec: state.trimEndSec,
          songBpm: state.songBpm
        });
      }
      state.currentSongId = recordId; state.currentSongTitle = rawTitle;
      for (const item of state.setlistItems) {
        if (item.songId === recordId) {
          item.title = rawTitle; item.songBpm = state.songBpm; item.pitchSemitones = pitchVal;
          item.dataGainL = state.dataGainL; item.dataGainR = state.dataGainR;
          await addSetlistItemToDB(item);
        }
      }
      if (!state.setlistItems.some((i) => i.songId === recordId)) {
        await addSetlistItemToDB({
          queueId: `q_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          songId: recordId, title: rawTitle, songBpm: state.songBpm, pitchSemitones: pitchVal,
          dataGainL: state.dataGainL, dataGainR: state.dataGainR, order: state.setlistItems.length
        });
      }
      state.setlistItems = await getAllSetlistItemsFromDB();
      const savedIdx = state.setlistItems.findIndex((i) => i.songId === recordId);
      if (savedIdx >= 0 && state.activeSetlistIndex < 0) state.activeSetlistIndex = savedIdx;
      await refreshSavedSongsList(); renderSetlistQueueList();
      refreshOfflineSongCountButton();
      notify('SAVED');
    });

    const factoryPercGains = {};
    percussionInstruments.forEach((i) => { factoryPercGains[i.id] = i.gain ?? 1.0; });
    const presetMixerGains = {};
    const presetGrooveMeta = {};
    const customPresetLabels = {};

    async function savePercTuneToDB() {
      const o = {};
      percussionInstruments.forEach((i) => { o[i.id] = i.tune || 0; });
      try { await saveSettingToDB('perc_tune_v1', o); } catch (_) {}
    }

    async function savePercMixerGainsToDB() {
      const key = state.activePresetKey || 'samcha';
      if (key === 'clear') return;
      const gains = {};
      percussionInstruments.forEach((i) => { gains[i.id] = i.gain ?? 1.0; });
      presetMixerGains[key] = gains;
      await saveSettingToDB('perc_preset_gains_v1', presetMixerGains);
    }

    const DEFAULT_PERC_META = { percTimeSig: '4_4', percQuantize: 'sixteenth', percGridMode: '16_4', percRate: 1, percSwing: 50, percSwingBase: '16', percBars: 1 };
    function applyPercMeta(m) {
      const mm = Object.assign({}, DEFAULT_PERC_META, m || {});
      const __migTQ = LEGACY_GRID_TQ[mm.percGridMode] || ['4_4', 'sixteenth'];
      state.percTimeSig = mm.percTimeSig && PERC_TS[mm.percTimeSig] ? mm.percTimeSig : __migTQ[0];
      state.percQuantize = PERC_QUANT.some((x) => x.key === mm.percQuantize) ? mm.percQuantize : __migTQ[1];
      state.percGridMode = '16_4'; // kept for legacy fallback only
      state.percRate = typeof mm.percRate === 'number' ? mm.percRate : 1;
      const rawSw = typeof mm.percSwing === 'number' ? mm.percSwing : 50;
      state.percSwing = rawSw < 50 ? Math.round(50 + (rawSw / 75) * 25) : Math.max(50, Math.min(75, rawSw));
      state.percSwingBase = (mm.percSwingBase === '8' || mm.percSwingBase === '16') ? mm.percSwingBase : '16';
      state.percBars = [1, 2, 4, 8].includes(mm.percBars) ? mm.percBars : 1;
      state.activeStepLength = getPercTotalSteps();
      state.editingSeqBar = 0;
      state.seqStepIndex = 0;
      syncPercGrooveControlsUI();
      syncPercBarButtonsUI();
    }

    async function savePercPresetMetaToDB(key) {
      if (!key || key === 'clear') return;
      presetGrooveMeta[key] = {
        percTimeSig: state.percTimeSig,
        percQuantize: state.percQuantize,
        percGridMode: state.percGridMode,
        percRate: state.percRate,
        percSwing: state.percSwing,
        percSwingBase: state.percSwingBase,
        percBars: state.percBars
      };
      await saveSettingToDB('perc_preset_meta_v1', presetGrooveMeta);
    }

    document.getElementById('saveGrooveBtn').addEventListener('click', async () => {
      const key = state.activePresetKey || 'samcha';
      const snapshot = {};
      percussionInstruments.forEach((i) => { snapshot[i.id] = [...i.steps]; });
      if (key !== 'clear') {
        groovePresets[key] = snapshot;
        const savedAll = (await loadSettingFromDB('custom_perc_presets_v2')) || {};
        savedAll[key] = snapshot;
        await saveSettingToDB('custom_perc_presets_v2', savedAll);
        await savePercPresetMetaToDB(key);
      }
      await saveSettingToDB('custom_perc_groove', percussionInstruments.map((i) => ({ id: i.id, steps: [...i.steps] })));
      await savePercMixerGainsToDB();
      const btn = document.getElementById('saveGrooveBtn');
      btn.textContent = 'SAVED ✓';
      transitionStatusEl.textContent = `GROOVE & VOLUMES SAVED (${key.toUpperCase()})`;
      setTimeout(() => { btn.textContent = 'SAVE OVERWRITE'; }, 1400);
    });

    let resetGrooveConfirmTimer = null;
    document.getElementById('resetGrooveBtn').addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      if (btn.dataset.confirmArmed !== '1') {
        btn.dataset.confirmArmed = '1';
        btn.textContent = 'CONFIRM RESET?';
        btn.classList.add('btn-panic');
        clearTimeout(resetGrooveConfirmTimer);
        resetGrooveConfirmTimer = setTimeout(() => {
          btn.dataset.confirmArmed = '0';
          btn.textContent = 'RESET';
          btn.classList.remove('btn-panic');
        }, 3000);
        notify('กดปุ่ม CONFIRM RESET อีกครั้งภายใน 3 วินาทีเพื่อรีเซ็ตจังหวะนี้', 2800);
        return;
      }
      clearTimeout(resetGrooveConfirmTimer);
      btn.dataset.confirmArmed = '0';
      btn.textContent = 'RESET';
      btn.classList.remove('btn-panic');

      const key = state.activePresetKey || 'samcha';
      const orig = factoryGroovePresets[key];
      if (!orig) return;
      groovePresets[key] = JSON.parse(JSON.stringify(orig));
      percussionInstruments.forEach((inst) => {
        if (orig[inst.id]) inst.steps = [...orig[inst.id]];
        inst.gain = factoryPercGains[inst.id] ?? 1.0;
      });
      delete presetMixerGains[key];
      delete presetGrooveMeta[key];
      const savedAll = (await loadSettingFromDB('custom_perc_presets_v2')) || {};
      delete savedAll[key];
      await saveSettingToDB('custom_perc_presets_v2', savedAll);
      await saveSettingToDB('perc_preset_gains_v1', presetMixerGains);
      await saveSettingToDB('perc_preset_meta_v1', presetGrooveMeta);
      applyPercMeta(null);
      renderSequencerGrid();
      transitionStatusEl.textContent = `RESET PRESET (${key.toUpperCase()})`;
    });

    function loadPercPresetPattern(key) {
      const p = groovePresets[key];
      if (!p) return false;
      if (key !== 'clear') { state.activePresetKey = key; persistConsolePreferences(); }
      document.querySelectorAll('[data-preset]').forEach((b) => {
        if (b.dataset.preset !== 'clear') b.classList.toggle('btn-on', b.dataset.preset === key);
      });
      const targetGains = (key !== 'clear' && presetMixerGains[key]) ? presetMixerGains[key] : factoryPercGains;
      percussionInstruments.forEach((inst) => {
        if (p[inst.id]) inst.steps = [...p[inst.id]];
        else inst.steps = Array(MAX_SEQ_STEPS).fill(0);
        if (key !== 'clear' && typeof targetGains[inst.id] === 'number') {
          inst.gain = targetGains[inst.id];
        }
      });
      if (key !== 'clear') applyPercMeta(presetGrooveMeta[key] || DEFAULT_PERC_META);
      renderSequencerGrid();
      return true;
    }

    document.querySelectorAll('[data-preset]').forEach((btn) => {
      let clearConfirmTimer = null;
      btn.addEventListener('click', async () => {
        const key = btn.dataset.preset;
        // In SWAP mode, tapping a percussion preset pad selects/swaps instead of playing/cueing
        if (percSwapMode && btn.dataset.percBank) { handlePercSwapTap(btn); return; }
        if (key === 'clear') {
          if (btn.dataset.confirmArmed !== '1') {
            btn.dataset.confirmArmed = '1';
            btn.textContent = 'CONFIRM CLEAR?';
            clearTimeout(clearConfirmTimer);
            clearConfirmTimer = setTimeout(() => {
              btn.dataset.confirmArmed = '0';
              btn.textContent = 'CLEAR';
            }, 3000);
            notify('กด CONFIRM CLEAR อีกครั้งภายใน 3 วินาทีเพื่อล้างแพตเทิร์น', 2800);
            return;
          }
          clearTimeout(clearConfirmTimer);
          btn.dataset.confirmArmed = '0';
          btn.textContent = 'CLEAR';
          loadPercPresetPattern('clear');
          return;
        }

        // 1) Tap currently playing pad -> STOP Percussion immediately (and clear any queued switch)
        if (state.activePresetKey === key && state.percPlaying) {
          state.pendingPercPresetKey = null;
          setPercPlaying(false);
          return;
        }
        // 2) Tap a pad that is already queued for Next Bar -> cancel queue
        if (state.pendingPercPresetKey === key) {
          state.pendingPercPresetKey = null;
          updatePercPlayButtonUI();
          transitionStatusEl.textContent = state.percPlaying ? 'CANCELLED NEXT PERC' : 'READY';
          return;
        }
        if (state.isDataPlaying) {
          notify('Data Track กำลังเล่น — เพอคัสชันเล่นพร้อมกันไม่ได้');
          return;
        }
        if (!groovePresets[key]) return;
        if (!state.percEnabled) {
          state.percEnabled = true;
          const enBtn = document.getElementById('percEnableBtn');
          if (enBtn) { enBtn.classList.add('btn-on'); enBtn.textContent = 'PERC: ON'; enBtn.setAttribute('aria-pressed', 'true'); }
        }
        await initAudioGraph();
        await ensureAudioRunning();
        await requestScreenWakeLock();

        // 3) If master clock is NOT running yet -> load & start cleanly from Beat 1 right away
        if (!state.isRunning) {
          state.pendingPercPresetKey = null;
          if (!loadPercPresetPattern(key)) return;
          await Promise.all([
            ensureActiveMetroKitLoaded(),
            ensurePatternBuffersLoaded(groovePresets[key])
          ]);
          state.percStartBarNumber = 1;
          setPercPlaying(true);
          await startMasterClock();
          return;
        }

        // 4) Master clock IS running -> preload the new pattern's WAV buffers immediately so it
        //    plays cleanly on Beat 1 of the next bar!
        state.pendingPercPresetKey = key;
        ensurePatternBuffersLoaded(groovePresets[key]).catch(() => {});
        updatePercPlayButtonUI();
        const padLabel = (btn.textContent || key).trim();
        transitionStatusEl.textContent = state.percPlaying
          ? `NEXT BAR → ${padLabel} (BEAT 1)`
          : `PERC ARMED → ${padLabel} (NEXT BAR BEAT 1)`;
      });
    });

    // ===== USER-TRIGGERED PERCUSSION TRANSPORT =====
    function updatePercPlayButtonUI() {
      const b = document.getElementById('percPlayBtn');
      if (b) {
        b.textContent = state.percPlaying ? '🥁 ■ PERC' : '🥁 ▶ PERC';
        b.classList.toggle('running', state.percPlaying);
      }
      document.querySelectorAll('#view-percussion .perc-preset-grid button[data-preset]').forEach((padBtn) => {
        const isPlayingThis = Boolean(state.percPlaying && padBtn.dataset.preset === state.activePresetKey);
        const isQueuedThis = Boolean(state.pendingPercPresetKey && padBtn.dataset.preset === state.pendingPercPresetKey);
        padBtn.classList.toggle('perc-pad-playing', isPlayingThis);
        padBtn.classList.toggle('perc-pad-queued', isQueuedThis);
      });
    }

    function setPercPlaying(on) {
      on = Boolean(on);
      if (on && state.isDataPlaying) on = false;
      if (state.percPlaying === on) { updatePercPlayButtonUI(); return; }
      state.percPlaying = on;
      const badge = document.getElementById('autoLinkBadge');
      if (badge) badge.classList.toggle('linked', on);
      if (!on) {
        seqUiQueue.length = 0;
        highlightSequencerStep(-1);
        if (audioCtx) chokeActiveChingVoices(audioCtx.currentTime);
      }
      applyPercGains();
      updatePercPlayButtonUI();
      updateModeBadge();
    }

    document.getElementById('percPlayBtn').addEventListener('click', async () => {
      if (state.percPlaying) {
        setPercPlaying(false);
        return;
      }
      if (state.isDataPlaying) { notify('Data Track กำลังเล่น — เพอคัสชันเล่นพร้อมกันไม่ได้'); return; }
      if (!state.percEnabled) {
        state.percEnabled = true;
        percEnableBtn.classList.add('btn-on');
        percEnableBtn.textContent = 'PERC: ON';
      }
      if (!state.isRunning) {
        setPercPlaying(true);
        await startMasterClock(); // starts clock with percussion at step 1
        return;
      }
      await initAudioGraph();
      await ensureAudioRunning();
      await ensurePatternBuffersLoaded();
      ensureActiveMetroKitLoaded().catch(() => {});
      if (!state.isRunning || state.isDataPlaying) return;
      // Join on the exact next unscheduled main beat of the running metronome (never clamp/shift phase!)
      const g = getActivePercGrid();
      const total = Math.max(1, getPercTotalSteps());
      let beat = state.currentBeat + (state.currentSubStep === 0 ? 0 : 1);
      let barNum = state.currentBarNumber;
      if (beat >= state.beatsPerBar) { beat = 0; barNum += 1; }
      let beatTime = state.nextNoteTime;
      if (state.currentSubStep !== 0) {
        const count = getActiveSubPattern().durations.length;
        for (let s = state.currentSubStep; s < count; s++) beatTime += getStepDurationSec(s);
      }
      const beatDur = getQuarterNoteDurationSec();
      while (beatTime < audioCtx.currentTime + 0.015) {
        beatTime += beatDur;
        beat += 1;
        if (beat >= state.beatsPerBar) { beat = 0; barNum += 1; }
      }
      const stepInBar = Math.round((beat / state.beatsPerBar) * g.stepsPerBar) % g.stepsPerBar;
      const bars = [1, 2, 4, 8].includes(state.percBars) ? state.percBars : 1;
      const barOffset = bars > 1 ? ((barNum - 1) % bars) * g.stepsPerBar : 0;
      state.seqStepIndex = (barOffset + stepInBar) % total;
      state.nextSeqStepTime = beatTime;
      seqUiQueue.length = 0;
      setPercPlaying(true);
    });

    const percEnableBtn = document.getElementById('percEnableBtn');
    percEnableBtn.addEventListener('click', () => {
      state.percEnabled = !state.percEnabled;
      percEnableBtn.classList.toggle('btn-on', state.percEnabled);
      percEnableBtn.textContent = `PERC: ${state.percEnabled ? 'ON' : 'OFF'}`;
      applyPercGains();
      persistConsolePreferences();
    });

    document.getElementById('percGainLSlider').addEventListener('input', (e) => {
      state.percGainL = Number(e.target.value);
      document.getElementById('percGainLVal').textContent = `${Math.round(state.percGainL * 100)}%`;
      applyPercGains();
      syncAllMixerSlidersUI();
      try { if (typeof window.__scSyncLevelsFromState === 'function') window.__scSyncLevelsFromState(null, false); } catch (_) {}
      persistConsolePreferences();
    });

    document.getElementById('percGainRSlider').addEventListener('input', (e) => {
      state.percGainR = Number(e.target.value);
      document.getElementById('percGainRVal').textContent = `${Math.round(state.percGainR * 100)}%`;
      applyPercGains();
      syncAllMixerSlidersUI();
      try { if (typeof window.__scSyncLevelsFromState === 'function') window.__scSyncLevelsFromState(null, false); } catch (_) {}
      persistConsolePreferences();
    });

    function populateDataSpeedDropdown() {
      if (!dataSpeedSelectEl) return;
      const baseBpm = Math.max(30, Math.min(280, Math.round(state.songBpm || 120)));
      const minDelta = Math.max(-25, 30 - baseBpm);
      const maxDelta = Math.min(25, 280 - baseBpm);
      dataSpeedSelectEl.innerHTML = '';
      for (let d = minDelta; d <= maxDelta; d++) {
        const target = baseBpm + d;
        const opt = document.createElement('option');
        opt.value = String(d);
        if (d === 0) opt.textContent = `${target} BPM (ORIG)`;
        else if (d > 0) opt.textContent = `${target} BPM (+${d})`;
        else opt.textContent = `${target} BPM (${d})`;
        dataSpeedSelectEl.appendChild(opt);
      }
      const clamped = Math.max(minDelta, Math.min(maxDelta, Math.round(state.dataSpeedBpmDelta || 0)));
      state.dataSpeedBpmDelta = clamped;
      dataSpeedSelectEl.value = String(clamped);
    }

    function setPitchSemitones(st) {
      state.pitchSemitones = Math.max(-12, Math.min(12, Math.round(st || 0)));
      if (pitchSelectEl) pitchSelectEl.value = String(state.pitchSemitones);
      applyPitchRatioToActiveNodes();
      autoSaveLoadedSongMeta();
    }

    function setDataSpeedBpmDelta(delta) {
      state.dataSpeedBpmDelta = Math.max(-25, Math.min(25, Math.round(delta || 0)));
      if (dataSpeedSelectEl) dataSpeedSelectEl.value = String(state.dataSpeedBpmDelta);
      // Pre-render the pitch-preserving stretched copy so PLAY / the switch is clean
      if (state.dataBuffer && audioCtx) requestStretch(state.dataBuffer, getEffectiveDataSpeedRate());
      // Keep the metronome tempo locked to the data tempo so the handoff after the song stays in time
      if (state.expressionMode === 'none') {
        setBpm(Math.max(30, Math.min(280, (state.songBpm || 120) + state.dataSpeedBpmDelta)), false);
      }
      updatePlaybackRateIfPlaying();
      applyPitchRatioToActiveNodes();
      updateDataProgressMeter();
    }

    function resetTempKeyAndSpeed() {
      state.pitchSemitones = 0;
      state.dataSpeedBpmDelta = 0;
      if (pitchSelectEl) pitchSelectEl.value = '0';
      populateDataSpeedDropdown();
      updatePlaybackRateIfPlaying();
      applyPitchRatioToActiveNodes();
    }

    if (pitchSelectEl) {
      pitchSelectEl.addEventListener('change', (e) => setPitchSemitones(Number(e.target.value)));
    }
    if (dataSpeedSelectEl) {
      dataSpeedSelectEl.addEventListener('change', (e) => setDataSpeedBpmDelta(Number(e.target.value)));
    }
    document.getElementById('resetPitchBtn')?.addEventListener('click', () => setPitchSemitones(0));
    document.getElementById('resetSpeedBtn')?.addEventListener('click', () => setDataSpeedBpmDelta(0));
    populateDataSpeedDropdown();

    function updatePlaybackRateIfPlaying() {
      if (!(audioCtx && state.dataSourceNode && state.isDataPlaying)) return;
      const speedRate = getEffectiveDataSpeedRate();
      // Only act when the DATA speed really changed (BPM edits of the metronome must not restart the song)
      if (Math.abs(speedRate - (state.dataSpeedRate || 1)) < 1e-6) return;
      const curFileSec = getCurrentDataFileSec();
      const { startSec } = getEffectiveTrimBounds();
      launchDataBufferAt(audioCtx.currentTime, Math.max(0, (curFileSec - startSec) / speedRate));
      updateDataProgressMeter();
    }

    function shouldDeferToBar() {
      return !!(state.isRunning && !state.isDataPlaying && state.percPlaying);
    }
    function requestBpmChange(val) {
      val = Math.max(30, Math.min(280, Math.round(val)));
      if (shouldDeferToBar()) {
        state.pendingBpm = val;
        transitionStatusEl.textContent = 'NEXT BAR: ' + val + ' BPM';
        return;
      }
      setBpm(val, true);
    }

    // Loading/queuing a song while the metronome is audibly running must NOT change its tempo.
    // The song tempo is applied only once the data actually starts (metronome is silent then, so the handoff stays in time).
    function applyLoadedSongBpm(arming) {
      const metroAudible = state.isRunning && !state.isDataPlaying;
      if (metroAudible) { state.deferredSongBpm = true; return; }
      state.deferredSongBpm = false;
      state.baseAnchorBpm = state.songBpm;
      setBpm(state.songBpm);
    }

    function setBpm(nextBpm, shouldPersist = true, keepAnchor = false) {
      state.bpm = Math.max(30, Math.min(280, Math.round(nextBpm)));
      if (!keepAnchor) state.baseAnchorBpm = state.bpm;
      bpmDisplay.textContent = state.bpm;
      if (typeof syncVerticalBpmFaderUI === 'function') syncVerticalBpmFaderUI(state.bpm);
      if (typeof updateToggleButton === 'function') updateToggleButton();
      updatePlaybackRateIfPlaying();
      updateDataProgressMeter();
      if (shouldPersist) persistConsolePreferences();
    }

    function updateModeBadge() {
      modeBadgeEl.classList.remove('data', 'armed', 'panic');
      armDataBtn.classList.toggle('armed', state.armDataNextBar);
      updateToggleButton();

      if (state.panicMutedAll) {
        modeBadgeEl.textContent = 'PANIC MUTED'; modeBadgeEl.classList.add('panic');
        transitionStatusEl.textContent = 'MUTED ALL'; return;
      }
      if (!state.isRunning) {
        modeBadgeEl.textContent = 'STOPPED'; transitionStatusEl.textContent = 'READY'; return;
      }
      if (state.expressionMode === 'hold') {
        modeBadgeEl.textContent = 'HOLD / FERMATA'; modeBadgeEl.classList.add('armed');
        transitionStatusEl.textContent = 'PAUSED ON HOLD';
        return;
      }
      if (state.expressionMode === 'ritard') {
        modeBadgeEl.textContent = 'RITARDANDO'; modeBadgeEl.classList.add('armed');
        transitionStatusEl.textContent = 'SLOWING DOWN...';
        return;
      }
      if (state.expressionMode === 'accel') {
        modeBadgeEl.textContent = 'ACCELERANDO'; modeBadgeEl.classList.add('armed');
        transitionStatusEl.textContent = 'SPEEDING UP...';
        return;
      }
      if (state.armDataNextBar) {
        modeBadgeEl.textContent = 'ARMED → BAR 1'; modeBadgeEl.classList.add('armed');
        transitionStatusEl.textContent = 'WAIT BEAT 1';
      } else if (state.isDataPlaying && state.exitToLiveNextBar) {
        modeBadgeEl.textContent = 'QUEUED → LIVE'; modeBadgeEl.classList.add('armed');
        transitionStatusEl.textContent = 'EXIT BEAT 1';
      } else if (state.isDataPlaying) {
        modeBadgeEl.textContent = 'DATA ACTIVE'; modeBadgeEl.classList.add('data');
        transitionStatusEl.textContent = state.currentSongTitle || 'PLAYING';
      } else {
        modeBadgeEl.textContent = 'LIVE RUNNING';
        transitionStatusEl.textContent = state.percPlaying ? 'METRO + PERC PLAYING' : 'METRO RUNNING';
      }
    }

    function syncTimeSigButtonsUI() {
      const currentTs = `${state.beatsPerBar}/${state.beatUnit}`;
      const tsSelectEl = document.getElementById('tsSelect');
      if (tsSelectEl) {
        let opt = Array.from(tsSelectEl.options).find((o) => o.value === currentTs);
        if (!opt) {
          opt = document.createElement('option');
          opt.value = currentTs;
          opt.textContent = `${currentTs} (Custom)`;
          opt.dataset.custom = '1';
          tsSelectEl.appendChild(opt);
        }
        tsSelectEl.value = currentTs;
      }
      document.querySelectorAll('[data-quick-ts]').forEach((btn) => {
        const isAct = btn.dataset.quickTs === currentTs;
        btn.classList.toggle('active', isAct);
        btn.setAttribute('aria-pressed', String(isAct));
      });
      if (tsSelectEl) {
        const isQuickTs = ['4/4', '3/4', '6/8'].includes(currentTs);
        tsSelectEl.classList.toggle('is-active', !isQuickTs);
      }
      document.getElementById('beatsInput').value = state.beatsPerBar;
      document.getElementById('unitSelect').value = String(state.beatUnit);
    }

    function buildBeatLeds() {
      beatLedsEl.innerHTML = '';
      for (let i = 0; i < state.beatsPerBar; i++) {
        const d = document.createElement('div');
        d.className = 'b-cell'; d.textContent = i + 1;
        beatLedsEl.appendChild(d);
      }
      document.getElementById('tsLabel').textContent = `${state.beatsPerBar}/${state.beatUnit}`;
      syncTimeSigButtonsUI();
      updateBarIndicatorUI();
    }

    function getNaturalBeatLedClass(beatIndex, isTrueBeat1) {
      if (beatIndex === 0 || isTrueBeat1) return 'lit1';
      const ts = `${state.beatsPerBar}/${state.beatUnit}`;
      if (ts === '4/4' && beatIndex === 2) return 'lit2';
      if (ts === '5/4' && beatIndex === 3) return 'lit2';
      if (ts === '6/8' && beatIndex === 3) return 'lit2';
      if (ts === '7/8' && (beatIndex === 2 || beatIndex === 4)) return 'lit2';
      if (ts === '9/8' && (beatIndex === 3 || beatIndex === 6)) return 'lit2';
      if (ts === '12/8' && (beatIndex === 3 || beatIndex === 6 || beatIndex === 9)) return 'lit2';
      return 'litn';
    }

    function clearBeatLights() {
      document.querySelectorAll('.b-cell').forEach((el) => el.classList.remove('lit1', 'lit2', 'litn'));
      subIndicatorEl.textContent = 'B- / - · S- / -';
    }

    function renderBeatIndicator(beatIndex, subStepIndex, isTrueBeat1) {
      if (subStepIndex === 0) {
        const cls = getNaturalBeatLedClass(beatIndex, isTrueBeat1);
        document.querySelectorAll('.b-cell').forEach((el, idx) => {
          el.classList.remove('lit1', 'lit2', 'litn');
          if (idx === beatIndex) el.classList.add(cls);
        });
      }
      subIndicatorEl.textContent = `B${beatIndex + 1}/${state.beatsPerBar} · S${subStepIndex + 1}/${state.subdivision}`;
    }

    function updateToggleButton() {
      const metroActive = state.isRunning && !state.isDataPlaying;
      const pendingNext = metroActive && (state.armNextTempoCountIn || state.nextTempoCountInActive || hasPendingNextCue());
      toggleBtn.classList.remove('running', 'btn-stop', 'btn-go', 'btn-arm', 'btn-live', 'next-tempo-blink', 'next-tempo-blink-fast');
      if (!metroActive) {
        toggleBtn.textContent = '▶ START METRO';
        toggleBtn.classList.add('btn-go');
      } else if (state.nextTempoCountInActive) {
        toggleBtn.textContent = `🎙 COUNT → ${state.nextCueBpm}`;
        toggleBtn.classList.add('running', 'btn-live', 'next-tempo-blink-fast');
      } else if (state.armNextTempoCountIn) {
        toggleBtn.textContent = `⏳ NEXT (${state.nextCueBpm})`;
        toggleBtn.classList.add('running', 'btn-arm', 'next-tempo-blink-fast');
      } else if (pendingNext) {
        const tsTxt = state.nextCueTs && state.nextCueTs !== 'SAME' ? ` ${state.nextCueTs}` : '';
        toggleBtn.textContent = `🎙 NEXT (${state.nextCueBpm}${tsTxt})`;
        toggleBtn.classList.add('running', 'btn-arm', 'next-tempo-blink');
      } else {
        toggleBtn.textContent = '■ STOP METRO';
        toggleBtn.classList.add('running', 'btn-stop');
      }

      const deckReadyBadgeEl = document.getElementById('deckReadyBadge');
      if (deckReadyBadgeEl) {
        deckReadyBadgeEl.style.display = (!state.isDataPlaying && state.deckAutoAdvanced && state.dataBuffer) ? '' : 'none';
      }
      const playDataBtnEl = document.getElementById('playDataBtn');
      if (playDataBtnEl) {
        if (state.deckLoadingSongId) {
          // A song is still being decoded/analysed: never let PLAY launch the PREVIOUS buffer.
          playDataBtnEl.textContent = '⏳ LOADING…';
          playDataBtnEl.classList.remove('running', 'btn-stop');
          playDataBtnEl.classList.add('btn-go');
          playDataBtnEl.disabled = true;
        } else {
          playDataBtnEl.disabled = false;
          playDataBtnEl.textContent = state.isDataPlaying ? '❚❚ PAUSE DATA' : (state.deckAutoAdvanced ? '▶ เริ่มเพลงถัดไป' : '▶ PLAY DATA');
          playDataBtnEl.classList.toggle('running', state.isDataPlaying);
          playDataBtnEl.classList.toggle('btn-stop', state.isDataPlaying);
          playDataBtnEl.classList.toggle('btn-go', !state.isDataPlaying);
        }
      }
      if (typeof syncVerticalBpmFaderUI === 'function') syncVerticalBpmFaderUI();
    }

    document.getElementById('dataFileInput').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        await initAudioGraph();
        await ensureAudioRunning();
        const raw = await file.arrayBuffer();
        const decoded = await decodeAudio(audioCtx, raw.slice(0));
        haltDataPlaybackForLoad();
        state.currentSongId = null; state.activeSetlistIndex = -1; state.currentQueueId = null;
        state.currentAudioArrayBuffer = raw; state.currentFileName = file.name;
        songTitleInput.value = file.name.replace(/\.[^/.]+$/, '');
        state.currentSongTitle = songTitleInput.value.trim();
        state.dataBuffer = decoded;
        state.waveformPeaks = computeWaveformPeaks(decoded);
        state.seekOffsetSec = 0; state.currentBarNumber = 1;
        const detected = await analyzeRightChannelClicksAsync(decoded);
        state.detectedClickSync = detected;
        const savedFileTrim = await loadSettingFromDB(`trim_by_file::${file.name}`);
        if (savedFileTrim) {
          state.trimStartSec = savedFileTrim.trimStartSec ?? 0;
          state.trimEndSec = savedFileTrim.trimEndSec ?? Number(decoded.duration.toFixed(3));
          state.downbeatOffsetSec = state.trimStartSec;
          state.songBpm = savedFileTrim.songBpm || (detected.found ? detected.bpm : 120);
          document.getElementById('songBpmInput').value = state.songBpm;
          document.getElementById('offsetSecInput').value = state.downbeatOffsetSec.toFixed(3);
          applyLoadedSongBpm(false);
          transitionStatusEl.textContent = 'SAVED TRIM RESTORED';
        } else {
          const autoTrim = detectTightWaveformTrim(decoded);
          state.trimStartSec = autoTrim.startSec;
          state.trimEndSec = autoTrim.endSec;
          state.downbeatOffsetSec = state.trimStartSec;
          if (detected.found) {
            state.songBpm = detected.bpm;
            document.getElementById('songBpmInput').value = state.songBpm;
            applyLoadedSongBpm(false);
          } else {
            // No click detected in the new file: reset to a neutral 120 (don't carry over the previous track's tempo)
            state.songBpm = 120;
            document.getElementById('songBpmInput').value = '120';
            applyLoadedSongBpm(false);
          }
          document.getElementById('offsetSecInput').value = state.downbeatOffsetSec.toFixed(3);
          transitionStatusEl.textContent = `AUTO-TRIMMED (${formatClockTime(state.trimStartSec)}–${formatClockTime(state.trimEndSec)})`;
        }
        resetTempKeyAndSpeed();
        updateRClickSyncBadge();
        document.getElementById('dataFileName').textContent = file.name;
        document.getElementById('dataDurationLabel').textContent = `${decoded.duration.toFixed(1)}s`;
        updateDataProgressMeter();
      } catch (_) {
        notify(`ไม่สามารถถอดรหัสไฟล์เสียง "${file.name}" ได้`, 5000);
      }
    });

    let songMetaSaveTimer = null;
    function autoSaveLoadedSongMeta() {
      if (!state.currentSongId) return;
      clearTimeout(songMetaSaveTimer);
      // Snapshot values at edit time: if the user loads/switches a different track within the
      // 350ms debounce window, this pending save writes the OLD track's snapshot, not the new one.
      const savedId = state.currentSongId;
      const meta = {
        title: (state.currentSongTitle || '').trim(),
        songBpm: state.songBpm,
        trimStartSec: state.trimStartSec,
        trimEndSec: state.trimEndSec,
        downbeatOffsetSec: state.trimStartSec,
        pitchSemitones: state.pitchSemitones || 0,
        dataGainL: state.dataGainL,
        dataGainR: state.dataGainR,
        fileName: state.currentFileName
      };
      songMetaSaveTimer = setTimeout(async () => {
        try {
          const song = await getSongMetaByIdFromDB(savedId);
          if (!song) return;
          const cleanTitle = meta.title || song.title || 'Untitled';
          song.title = cleanTitle;
          song.songBpm = meta.songBpm;
          song.trimStartSec = meta.trimStartSec;
          song.trimEndSec = meta.trimEndSec;
          song.downbeatOffsetSec = meta.downbeatOffsetSec;
          song.pitchSemitones = meta.pitchSemitones;
          song.dataGainL = meta.dataGainL;
          song.dataGainR = meta.dataGainR;
          await saveSongMetaToDB(song);
          if (meta.fileName) {
            await saveSettingToDB(`trim_by_file::${meta.fileName}`, {
              trimStartSec: meta.trimStartSec,
              trimEndSec: meta.trimEndSec,
              songBpm: meta.songBpm
            });
          }
          let queueChanged = false;
          for (const item of state.setlistItems) {
            if (item.songId === savedId) {
              item.title = cleanTitle;
              item.songBpm = meta.songBpm;
              item.pitchSemitones = meta.pitchSemitones;
              item.dataGainL = meta.dataGainL;
              item.dataGainR = meta.dataGainR;
              await addSetlistItemToDB(item);
              queueChanged = true;
            }
          }
          if (queueChanged) renderLiveQueuePanel();
        } catch (_) {}
      }, 350);
    }

    // Explicit save: persists TRIM + L/R volume (+ BPM/pitch) immediately for this song, with feedback.
    async function saveSongSettingsNow() {
      if (!state.currentSongId && !state.currentFileName) return notify('โหลดเพลงก่อนจึงจะบันทึกค่าได้ครับ', 3000);
      clearTimeout(songMetaSaveTimer);
      const meta = {
        songBpm: state.songBpm,
        trimStartSec: state.trimStartSec,
        trimEndSec: state.trimEndSec,
        downbeatOffsetSec: state.trimStartSec,
        pitchSemitones: state.pitchSemitones || 0,
        dataGainL: state.dataGainL,
        dataGainR: state.dataGainR
      };
      if (state.currentSongId) {
        const song = await getSongMetaByIdFromDB(state.currentSongId);
        if (song) {
          song.songBpm = meta.songBpm;
          song.trimStartSec = meta.trimStartSec;
          song.trimEndSec = meta.trimEndSec;
          song.downbeatOffsetSec = meta.downbeatOffsetSec;
          song.pitchSemitones = meta.pitchSemitones;
          song.dataGainL = meta.dataGainL;
          song.dataGainR = meta.dataGainR;
          await saveSongMetaToDB(song);
        }
      }
      if (state.currentFileName) {
        await saveSettingToDB(`trim_by_file::${state.currentFileName}`, {
          trimStartSec: meta.trimStartSec,
          trimEndSec: meta.trimEndSec,
          songBpm: meta.songBpm
        });
      }
      for (const item of state.setlistItems) {
        if (item.songId === state.currentSongId) {
          item.songBpm = meta.songBpm;
          item.pitchSemitones = meta.pitchSemitones;
          item.dataGainL = meta.dataGainL;
          item.dataGainR = meta.dataGainR;
          await addSetlistItemToDB(item);
        }
      }
      notify(`บันทึก TRIM + ความดัง L/R แล้ว ✓ (${formatClockTime(state.trimStartSec)}–${formatClockTime(state.trimEndSec)} · L ${Math.round(state.dataGainL * 100)}% / R ${Math.round(state.dataGainR * 100)}%)`, 3500);
    }

    songTitleInput.addEventListener('input', (e) => {
      state.currentSongTitle = e.target.value;
      if (state.dataBuffer) {
        document.getElementById('dataFileName').textContent = state.currentSongTitle.trim() || state.currentFileName || 'No Track Loaded';
      }
      autoSaveLoadedSongMeta();
    });
    document.getElementById('songBpmInput').addEventListener('input', (e) => {
      state.songBpm = Math.max(30, Math.min(280, Number(e.target.value) || 120));
      populateDataSpeedDropdown();
      updatePlaybackRateIfPlaying();
      updateDataProgressMeter();
      autoSaveLoadedSongMeta();
    });
    document.getElementById('offsetSecInput').addEventListener('input', (e) => {
      state.downbeatOffsetSec = Math.max(0, Number(e.target.value) || 0);
      state.trimStartSec = state.downbeatOffsetSec;
      updateDataProgressMeter();
      autoSaveLoadedSongMeta();
    });

    armDataBtn.addEventListener('click', async () => {
      if (!state.dataBuffer) return notify('LOAD DATA TRACK FIRST');
      if (!state.isRunning) await startMasterClock();
      state.exitToLiveNextBar = false; state.armDataNextBar = !state.armDataNextBar;
      updateModeBadge();
    });

    autoHandoffBtn.addEventListener('click', () => {
      state.autoHandoff = !state.autoHandoff;
      autoHandoffBtn.classList.toggle('btn-on', state.autoHandoff);
      autoHandoffBtn.textContent = state.autoHandoff ? 'AUTO HANDOFF: ON' : 'AUTO HANDOFF: OFF';
      if (!state.autoHandoff) {
        state.exitToLiveNextBar = false;
      }
      updateModeBadge();
      persistConsolePreferences();
    });

    document.getElementById('dataGainLSlider').addEventListener('input', (e) => {
      state.dataGainL = Number(e.target.value);
      applyDataGains(); syncAllMixerSlidersUI();
      try { if (typeof window.__scSyncLevelsFromState === 'function') window.__scSyncLevelsFromState(null, false); } catch (_) {}
      persistConsolePreferences(); autoSaveLoadedSongMeta();
    });
    document.getElementById('dataGainRSlider').addEventListener('input', (e) => {
      state.dataGainR = Number(e.target.value);
      applyDataGains(); syncAllMixerSlidersUI();
      try { if (typeof window.__scSyncLevelsFromState === 'function') window.__scSyncLevelsFromState(null, false); } catch (_) {}
      persistConsolePreferences(); autoSaveLoadedSongMeta();
    });
    document.getElementById('saveSongSettingsBtn').addEventListener('click', () => {
      saveSongSettingsNow();
    });

    document.getElementById('playDataBtn').addEventListener('pointerdown', () => {
      try { initAudioGraph().catch(() => {}); } catch (_) {}
      try { ensureBundledSamplesLoaded().catch(() => {}); } catch (_) {}
    });
    document.getElementById('playDataBtn').addEventListener('click', async () => {
      if (state.deckLoadingSongId) return;
      if (!state.dataBuffer) return notify('กรุณาโหลดเพลงดาต้าก่อนครับ');
      state.deckAutoAdvanced = false;
      // Measured from the tap until the audio node is actually running (see launchDataBufferAt).
      perfBegin('play');
      await initAudioGraph();
      await ensureAudioRunning();
      // Single Play/Pause toggle (djay Pro style): tap while playing to pause in-place
      if (state.isDataPlaying) {
        const pausedElapsed = Math.max(0, getCurrentElapsedSec());
        stopMasterClock();
        state.seekOffsetSec = pausedElapsed;
        updateDataProgressMeter();
        updateToggleButton();
        updateModeBadge();
        perfEnd('play', { mode: 'pause' });
        return;
      }
      await requestScreenWakeLock();
      if (state.autoHandoff && state.isRunning && !state.isDataPlaying) {
        state.exitToLiveNextBar = false;
        state.armDataNextBar = true;
        updateModeBadge();
        perfEnd('play', { mode: 'arm' });
        return;
      }
      if (!state.isRunning) {
        state.isRunning = true;
        startSchedulerTimer();
      }
      launchDataBufferAt(audioCtx.currentTime + 0.01, state.seekOffsetSec || 0);
      updateToggleButton();
      updateModeBadge();
    });

    // djay Pro CUE button: stop (if playing) and jump cleanly to Trim-In (มาร์คตัดหัวเพลง)
    document.getElementById('cueTrimStartBtn')?.addEventListener('click', () => {
      if (state.deckLoadingSongId) return notify('กำลังโหลดเพลงใหม่ — รอสักครู่');
      if (!state.dataBuffer) return notify('กรุณาโหลดเพลงดาต้าก่อนครับ');
      if (state.isDataPlaying) {
        stopMasterClock();
      }
      state.seekOffsetSec = 0;
      state.currentBarNumber = 1;
      updateDataProgressMeter();
      updateBarIndicatorUI();
      updateToggleButton();
      updateModeBadge();
      transitionStatusEl.textContent = `CUE → IN (${formatClockTime(state.trimStartSec || 0)})`;
    });

    // Long-press on START/NEXT/STOP button always stops metronome immediately
    let toggleHoldTimer = null;
    let toggleDidHoldStop = false;
    toggleBtn.addEventListener('pointerdown', () => {
      toggleDidHoldStop = false;
      clearTimeout(toggleHoldTimer);
      // Warm the audio context + decode bundled samples on finger-down so START/STOP reacts instantly.
      try { initAudioGraph().catch(() => {}); } catch (_) {}
      try { ensureBundledSamplesLoaded().catch(() => {}); } catch (_) {}
      if (state.isRunning && !state.isDataPlaying) {
        toggleHoldTimer = setTimeout(() => {
          toggleDidHoldStop = true;
          stopMasterClock();
          if (typeof notify === 'function') notify('■ หยุดเมโทรนอมแล้ว', 1600);
        }, 480);
      }
    });
    const cancelToggleHold = () => { if (toggleHoldTimer) { clearTimeout(toggleHoldTimer); toggleHoldTimer = null; } };
    toggleBtn.addEventListener('pointerup', cancelToggleHold);
    toggleBtn.addEventListener('pointercancel', cancelToggleHold);
    toggleBtn.addEventListener('pointerleave', cancelToggleHold);
    toggleBtn.addEventListener('contextmenu', (e) => e.preventDefault());

    toggleBtn.addEventListener('click', async () => {
      if (toggleDidHoldStop) {
        toggleDidHoldStop = false;
        return;
      }
      if (state.isDataPlaying && audioCtx) {
        // Always wait for the end of the Data Track's current bar before entering Metronome
        state.queuedManualNextSong = null;
        state.exitToLiveNextBar = !state.exitToLiveNextBar;
        transitionStatusEl.textContent = state.exitToLiveNextBar
          ? 'QUEUED: DATA → METRO (NEXT BAR)'
          : 'DATA PLAYING';
        updateToggleButton();
        updateModeBadge();
      } else if (state.isRunning) {
        if (state.armNextTempoCountIn || hasPendingNextCue()) {
          const nextBtn = document.getElementById('countInNextBtn');
          if (nextBtn) nextBtn.click();
        } else {
          stopMasterClock();
        }
      } else {
        state.percAuditionOnly = false; // normal metronome start brings back the click
        await startMasterClock();
      }
    });


    function syncVerticalBpmFaderUI() {
      const nowBpm = Math.max(30, Math.min(280, Math.round(Number(state.bpm) || 120)));
      const nextBpm = Math.max(30, Math.min(280, Math.round(Number(state.nextCueBpm) || nowBpm)));
      const hasNext = typeof hasPendingNextCue === 'function' ? hasPendingNextCue() : (nextBpm !== nowBpm);
      const nextDispEl = document.getElementById('nextBpmDisplay');
      const nextCardEl = document.getElementById('bpmNextCard');
      if (nextDispEl) nextDispEl.textContent = String(nextBpm);
      if (nextCardEl) nextCardEl.classList.toggle('has-next', hasNext);
    }

    (function initInlineBpmSteppers() {
      const applyInlineStep = (target, delta) => {
        if (state.stageLocked) return;
        if (target === 'next') {
          const base = Number(state.nextCueBpm) || Number(state.bpm) || 120;
          if (typeof setNextCueBpm === 'function') setNextCueBpm(base + delta);
        } else {
          const hadNext = typeof hasPendingNextCue === 'function' && hasPendingNextCue();
          const base = Number(state.pendingBpm || state.bpm) || 120;
          const nextVal = Math.max(30, Math.min(280, Math.round(base + delta)));
          requestBpmChange(nextVal);
          if (!hadNext && typeof setNextCueBpm === 'function') setNextCueBpm(nextVal);
        }
      };

      document.querySelectorAll('[data-inline-bpm-target]').forEach((btn) => {
        const target = btn.dataset.inlineBpmTarget;
        const delta = Number(btn.dataset.inlineBpmDelta) || 0;
        let holdTimer = null;
        let repeatTimer = null;
        let handledByPointer = false;

        const stopRepeat = () => {
          clearTimeout(holdTimer); holdTimer = null;
          clearInterval(repeatTimer); repeatTimer = null;
        };

        btn.addEventListener('pointerdown', (e) => {
          if (state.stageLocked) return;
          if (e.button !== undefined && e.button !== 0) return;
          e.stopPropagation();
          e.preventDefault();
          handledByPointer = true;
          applyInlineStep(target, delta);
          stopRepeat();
          holdTimer = setTimeout(() => {
            repeatTimer = setInterval(() => applyInlineStep(target, delta), 90);
          }, 360);
        });

        btn.addEventListener('pointerup', stopRepeat);
        btn.addEventListener('pointercancel', stopRepeat);
        btn.addEventListener('pointerleave', stopRepeat);

        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (handledByPointer) {
            handledByPointer = false;
            return;
          }
          applyInlineStep(target, delta);
        });
      });

      syncVerticalBpmFaderUI();
    })();

    // Universal double-tap / double-click reset to default value for all range sliders.
    // Exposed locally so the custom fader can share the exact same reset rule.
    function resetRangeDefaultValue(el) {
      if (!el || el.disabled) return;
      let defVal = el.dataset.defaultValue;
      if (defVal === undefined || defVal === '') {
        // In SEND mode the channel faders send reverb → their neutral value is 0%, not 100%.
        const bay = el.closest && el.closest('.rb-mix-console');
        if (bay && bay.classList.contains('sc-send-mode') && el.id && el.id.indexOf('scCtlFader-') === 0) {
          defVal = '0';
        } else {
          defVal = el.defaultValue;
        }
      }
      if (defVal === undefined || defVal === '') return;
      el.value = String(defVal);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }
    (function initUniversalSliderDoubleTapReset() {
      const tapState = new WeakMap();
      function resetRangeToDefault(el) { resetRangeDefaultValue(el); }
      document.addEventListener('pointerdown', (e) => {
        const el = e.target;
        if (!el || el.tagName !== 'INPUT' || el.type !== 'range' || el.disabled) return;
        const nowTs = performance.now();
        const prev = tapState.get(el);
        if (prev && (nowTs - prev.ts) < 340 && Math.abs(e.clientX - prev.x) < 28 && Math.abs(e.clientY - prev.y) < 28) {
          e.preventDefault();
          tapState.delete(el);
          resetRangeToDefault(el);
          return;
        }
        tapState.set(el, { ts: nowTs, x: e.clientX, y: e.clientY });
      }, true);
      document.addEventListener('dblclick', (e) => {
        const el = e.target;
        if (!el || el.tagName !== 'INPUT' || el.type !== 'range' || el.disabled) return;
        resetRangeToDefault(el);
      });
    })();

    // Vertical mixer faders: the CSS-rotated <input type=range> renders its thumb
    // misaligned and lets it overflow/bury at the extremes on touch. Replace it with a
    // fully custom div fader (whole well = drag target, thumb stays in bounds).
    // The original <input> remains as an invisible value store so ALL the existing mixer
    // logic (f.value / min / max / step / input & change events) keeps working untouched.
    (function initCustomVFader() {
      const INSET = 6;
      const cache = new WeakMap();

      function syncVisual(well, input) {
        well.classList.toggle('is-disabled', !!input.disabled);
        const thumb = well.querySelector('.v-fader-custom-thumb');
        if (!thumb) return;
        const H = well.offsetHeight || well.clientHeight || (INSET * 2 + 22);
        const thumbH = thumb.offsetHeight || 22;
        const low = Number.isFinite(parseFloat(input.min)) ? parseFloat(input.min) : 0;
        const high = Number.isFinite(parseFloat(input.max)) ? parseFloat(input.max) : 100;
        const val = Number(input.value);
        let r = (high !== low) ? (val - low) / (high - low) : 0;
        r = r < 0 ? 0 : (r > 1 ? 1 : r);
        const travel = Math.max(0, H - INSET * 2 - thumbH);
        const top = travel * (1 - r) + INSET;
        if (cache.get(well) !== top) {
          cache.set(well, top);
          thumb.style.top = top + 'px';
        }
      }

      function buildVFader(well, input) {
        if (well.__vfBuilt) return;
        well.__vfBuilt = true;
        const track = document.createElement('div');
        track.className = 'v-fader-custom-track';
        const thumb = document.createElement('div');
        thumb.className = 'v-fader-custom-thumb';
        well.appendChild(track);
        well.appendChild(thumb);

        let dragging = false;
        let lastTapTs = 0, lastTapX = 0, lastTapY = 0;
        const stop = () => { dragging = false; };
        function valueFromY(clientY) {
          if (input.disabled) return;
          const rect = well.getBoundingClientRect();
          const H = rect.height || 1;
          const thumbH = thumb.offsetHeight || 22;
          const travel = Math.max(1, H - INSET * 2 - thumbH);
          const low = Number.isFinite(parseFloat(input.min)) ? parseFloat(input.min) : 0;
          const high = Number.isFinite(parseFloat(input.max)) ? parseFloat(input.max) : 100;
          const step = parseFloat(input.step);
          // track the thumb CENTER so the handle follows the finger naturally when grabbed
          let r = 1 - ((clientY - thumbH / 2) - (rect.top + INSET)) / travel;
          r = r < 0 ? 0 : (r > 1 ? 1 : r);
          let v = low + (high - low) * r;
          if (Number.isFinite(step) && step > 0) {
            v = Math.round(v / step) * step;
            const decimals = (String(step).split('.')[1] || '').length;
            v = Number(v.toFixed(Math.min(decimals, 4)));
          }
          v = Math.max(low, Math.min(high, v));
          if (String(input.value) !== String(v)) {
            input.value = String(v);
            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.dispatchEvent(new Event('change', { bubbles: true }));
          }
        }
        well.addEventListener('pointerdown', (e) => {
          if (e.button !== undefined && e.button !== 0) return;
          if (input.disabled) return; // SEND mode locks the DATA CLICK strip
          if (e.defaultPrevented) return; // global double-tap-to-reset already handled it
          // The custom thumb div sits on top of the hidden <input>, so the document-level
          // double-tap handler never sees these taps — detect the double-tap here instead.
          const ts = performance.now();
          if (ts - lastTapTs < 340 && Math.abs(e.clientX - lastTapX) < 28 && Math.abs(e.clientY - lastTapY) < 28) {
            e.preventDefault();
            lastTapTs = 0;
            dragging = false;
            resetRangeDefaultValue(input);
            syncVisual(well, input);
            return;
          }
          lastTapTs = ts; lastTapX = e.clientX; lastTapY = e.clientY;
          e.preventDefault();
          dragging = true;
          try { well.setPointerCapture(e.pointerId); } catch (_) {}
          valueFromY(e.clientY);
          syncVisual(well, input);
        });
        well.addEventListener('pointermove', (e) => {
          if (!dragging) return;
          e.preventDefault();
          valueFromY(e.clientY);
          syncVisual(well, input);
        });
        well.addEventListener('pointerup', stop);
        well.addEventListener('pointercancel', stop);
        well.addEventListener('lostpointercapture', stop);
        input.addEventListener('input', () => syncVisual(well, input));
        input.addEventListener('change', () => syncVisual(well, input));
        syncVisual(well, input);
      }

      function syncAllVFaders() {
        document.querySelectorAll('input[type="range"].v-fader-input').forEach((inp) => {
          const well = inp.closest('.v-fader-well');
          if (!well) return;
          buildVFader(well, inp);
          syncVisual(well, inp);
        });
      }

      // Sync fader visuals on load, resize, and only when the mixer view is visible (zero idle
      // DOM polling on iPadOS while playing live on other tabs).
      window.__scSyncVFaders = syncAllVFaders;
      document.addEventListener('DOMContentLoaded', syncAllVFaders);
      syncAllVFaders();
      window.addEventListener('resize', syncAllVFaders);
      const mixerView = document.getElementById('view-mixer');
      if (mixerView && typeof MutationObserver !== 'undefined') {
        new MutationObserver(() => {
          if (mixerView.classList.contains('active')) syncAllVFaders();
        }).observe(mixerView, { attributes: true, attributeFilter: ['class'] });
      }
    })();

    // Long-press on Percussion Rhythm Pads -> Full-Screen Percussion Groove Studio (with custom pad name & color)
    (function initPercussionPadStudio() {
      const META_KEY = 'soulciety_perc_pad_meta_v1';
      let padMeta = {};
      try { padMeta = JSON.parse(localStorage.getItem(META_KEY) || '{}') || {}; } catch (_) { padMeta = {}; }
      let editingPresetKey = null;

      function applyAllPercPadMetaUI() {
        document.querySelectorAll('#view-percussion .perc-preset-grid button[data-preset]').forEach((btn) => {
          const key = btn.dataset.preset;
          if (!key || key === 'clear') return;
          if (!btn.dataset.defaultLabel) btn.dataset.defaultLabel = btn.textContent.trim();
          const m = padMeta[key];
          if (m?.name) btn.textContent = m.name;
          if (m?.color) btn.dataset.padColor = m.color;
        });
      }

      function savePercPadMeta() {
        try { localStorage.setItem(META_KEY, JSON.stringify(padMeta)); } catch (_) {}
      }

      function openPercEditorForPreset(presetKey, btn) {
        if (!presetKey || presetKey === 'clear') return;
        // Pre-fill Web Audio lookahead queue BEFORE touching DOM so rhythm never stutters on iPadOS
        if (state.isRunning && typeof scheduler === 'function') {
          try { scheduler(); } catch (_) {}
        }
        editingPresetKey = presetKey;
        // Skip redundant pattern reload & IndexedDB write if this preset is already loaded
        if (state.activePresetKey !== presetKey && typeof loadPercPresetPattern === 'function') {
          loadPercPresetPattern(presetKey);
        }
        const curName = padMeta[presetKey]?.name || btn?.textContent?.trim() || presetKey;
        const curColor = padMeta[presetKey]?.color || btn?.dataset?.padColor || 'teal';
        const nameInp = document.getElementById('percPadNameInput');
        const colorSel = document.getElementById('percPadColorSelect');
        const badge = document.getElementById('percEditorPadBadge');
        if (nameInp) nameInp.value = curName;
        if (colorSel) colorSel.value = curColor;
        if (badge) badge.textContent = curName;
        const bd = document.getElementById('percEditorModalBackdrop');
        if (bd) bd.classList.add('open');
        syncPercSelectedInstsForCurrentPattern();
        const pickerDrawer = document.getElementById('ezInstPickerDrawer');
        if (pickerDrawer) pickerDrawer.classList.remove('open');
        // Always land on the GROOVE grid view (LIVE PAD is opened only from the main-page button now)
        state.livePadMode = false;
        const _seqGrid = document.getElementById('sequencerGrid');
        const _liveView = document.getElementById('livePadView');
        if (_seqGrid) _seqGrid.style.display = '';
        if (_liveView) _liveView.style.display = 'none';
        if (pickerDrawer) pickerDrawer.style.display = '';
        requestAnimationFrame(() => {
          if (state.isRunning && typeof scheduler === 'function') {
            try { scheduler(); } catch (_) {}
          }
          renderSequencerGrid(true);
        });
      }

      function closePercEditorModal() {
        const bd = document.getElementById('percEditorModalBackdrop');
        if (bd) bd.classList.remove('open');
        // Leaving LIVE PAD active would make the next GROOVE open show the pads; reset to grid.
        state.livePadMode = false;
        editingPresetKey = null;
      }

      document.querySelectorAll('#view-percussion .perc-preset-grid button[data-preset]').forEach((btn) => {
        if (!btn.dataset.preset || btn.dataset.preset === 'clear') return;
        let holdTimer = null;
        let startX = 0;
        let startY = 0;
        let didHold = false;

        btn.addEventListener('pointerdown', (e) => {
          if (state.stageLocked) return;
          const liveKey = btn.dataset.preset;
          if (!liveKey || liveKey === 'clear') return;
          didHold = false;
          startX = e.clientX;
          startY = e.clientY;
          clearTimeout(holdTimer);
          holdTimer = setTimeout(() => {
            didHold = true;
            openPercEditorForPreset(liveKey, btn);
          }, 480);
        });
        btn.addEventListener('pointermove', (e) => {
          if (!holdTimer) return;
          if (Math.abs(e.clientX - startX) > 12 || Math.abs(e.clientY - startY) > 12) {
            clearTimeout(holdTimer);
            holdTimer = null;
          }
        });
        const cancelHold = () => {
          if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
        };
        btn.addEventListener('pointerup', cancelHold);
        btn.addEventListener('pointercancel', cancelHold);
        btn.addEventListener('contextmenu', (e) => e.preventDefault());
        btn.addEventListener('click', (e) => {
          if (didHold) {
            e.preventDefault();
            e.stopImmediatePropagation();
            didHold = false;
          }
        }, true);
      });

      const nameInp = document.getElementById('percPadNameInput');
      const colorSel = document.getElementById('percPadColorSelect');
      if (nameInp) {
        nameInp.addEventListener('input', () => {
          if (!editingPresetKey) return;
          const val = nameInp.value.trim();
          const badge = document.getElementById('percEditorPadBadge');
          if (badge && val) badge.textContent = val;
        });
      }

      const saveCloseBtn = document.getElementById('percEditorSaveCloseBtn');
      if (saveCloseBtn) {
        saveCloseBtn.addEventListener('click', () => {
          if (editingPresetKey) {
            const newName = (nameInp?.value || '').trim();
            const newColor = colorSel?.value || 'teal';
            padMeta[editingPresetKey] = {
              name: newName || editingPresetKey,
              color: newColor
            };
            savePercPadMeta();
            applyAllPercPadMetaUI();
          }
          // Trigger existing groove overwrite save so pattern edits persist too
          const saveGrooveBtn = document.getElementById('saveGrooveBtn');
          if (saveGrooveBtn) saveGrooveBtn.click();
          closePercEditorModal();
        });
      }

      const closeBtn = document.getElementById('percEditorCloseBtn');
      if (closeBtn) closeBtn.addEventListener('click', closePercEditorModal);

      const bd = document.getElementById('percEditorModalBackdrop');
      if (bd) {
        bd.addEventListener('click', (e) => {
          if (e.target === bd) closePercEditorModal();
        });
      }

      window.applyAllPercPadMetaUI = applyAllPercPadMetaUI;
      applyAllPercPadMetaUI();
    })();
    document.querySelectorAll('[data-bpm-delta]').forEach((b) => b.addEventListener('click', () => requestBpmChange((state.pendingBpm || state.bpm) + Number(b.dataset.bpmDelta))));

    const bpmKeypadBox = document.getElementById('bpmKeypadBox');
    const bpmKeypadReadout = document.getElementById('bpmKeypadReadout');
    let bpmKeypadBuffer = '';

    let bpmKeypadTarget = 'now'; // 'now' | 'next'

    function toggleBpmKeypad(forceState = null, targetMode = null) {
      if (targetMode) bpmKeypadTarget = targetMode;
      const isCurrentlyOpen = bpmKeypadBox.classList.contains('open');
      const nextOpen = forceState !== null ? forceState : !isCurrentlyOpen;
      bpmKeypadBox.classList.toggle('open', nextOpen);
      bpmKeypadBox.classList.toggle('target-next', bpmKeypadTarget === 'next');
      const titleEl = document.getElementById('bpmKeypadTitle');
      if (titleEl) {
        titleEl.textContent = bpmKeypadTarget === 'next' ? 'ENTER NEXT BPM (30–280)' : 'ENTER BPM (30–280)';
        titleEl.style.color = bpmKeypadTarget === 'next' ? '#38bdf8' : '#f0a13a';
      }
      if (nextOpen) {
        bpmKeypadBuffer = '';
        bpmKeypadReadout.textContent = String(bpmKeypadTarget === 'next' ? (state.nextCueBpm || state.bpm) : state.bpm);
      }
    }

    const bpmNowTapEl = document.getElementById('bpmNowTapArea');
    const bpmNextTapEl = document.getElementById('bpmNextTapArea');
    const bpmNowCardEl = document.getElementById('bpmNowCard');
    const bpmNextCardEl = document.getElementById('bpmNextCard');

    function bindBpmReadoutTapAndScrub(tapEl, cardEl, targetMode) {
      if (!tapEl) return;
      const HOLD_MS = 220;
      const DRAG_THRESHOLD_PX = 10;
      const PX_PER_BPM = 4;

      let pointerActive = false;
      let pointerId = null;
      let holdTimer = null;
      let scrubActive = false;
      let suppressNextClick = false;
      let startY = 0;
      let anchorY = 0;
      let startVal = 120;
      let lastAppliedVal = 120;
      let hadNextAtStart = false;

      const openKeypad = () => {
        if (state.stageLocked) return;
        const shouldOpen = !(bpmKeypadBox.classList.contains('open') && bpmKeypadTarget === targetMode);
        toggleBpmKeypad(shouldOpen, targetMode);
      };

      const applyScrubVal = (val) => {
        const clamped = Math.max(30, Math.min(280, Math.round(val)));
        if (clamped === lastAppliedVal) return;
        lastAppliedVal = clamped;
        if (targetMode === 'next') {
          if (typeof setNextCueBpm === 'function') setNextCueBpm(clamped);
        } else {
          requestBpmChange(clamped);
          if (!hadNextAtStart && typeof setNextCueBpm === 'function') setNextCueBpm(clamped);
        }
      };

      const enterScrubMode = (currentY, vibrateFeedback = false) => {
        if (scrubActive) return;
        scrubActive = true;
        anchorY = currentY;
        if (cardEl) cardEl.classList.add('scrubbing');
        if (vibrateFeedback && navigator.vibrate) {
          try { navigator.vibrate(12); } catch (_) {}
        }
      };

      const endPointer = () => {
        if (!pointerActive) return;
        clearTimeout(holdTimer); holdTimer = null;
        if (scrubActive) {
          suppressNextClick = true;
          setTimeout(() => { suppressNextClick = false; }, 350);
        }
        pointerActive = false;
        pointerId = null;
        scrubActive = false;
        if (cardEl) cardEl.classList.remove('scrubbing');
      };

      tapEl.addEventListener('contextmenu', (e) => e.preventDefault());

      tapEl.addEventListener('pointerdown', (e) => {
        if (state.stageLocked) return;
        if (e.button !== undefined && e.button !== 0) return;
        pointerActive = true;
        pointerId = e.pointerId;
        scrubActive = false;
        suppressNextClick = false;
        startY = e.clientY;
        anchorY = e.clientY;
        hadNextAtStart = typeof hasPendingNextCue === 'function' && hasPendingNextCue();
        startVal = targetMode === 'next'
          ? (Number(state.nextCueBpm) || Number(state.bpm) || 120)
          : (Number(state.pendingBpm || state.bpm) || 120);
        lastAppliedVal = Math.round(startVal);
        try { tapEl.setPointerCapture(e.pointerId); } catch (_) {}

        clearTimeout(holdTimer);
        holdTimer = setTimeout(() => {
          if (!pointerActive) return;
          enterScrubMode(anchorY, true);
        }, HOLD_MS);
      });

      tapEl.addEventListener('pointermove', (e) => {
        if (!pointerActive || (pointerId !== null && e.pointerId !== pointerId)) return;
        if (!scrubActive) {
          anchorY = e.clientY;
          if (Math.abs(e.clientY - startY) < DRAG_THRESHOLD_PX) return;
          clearTimeout(holdTimer); holdTimer = null;
          enterScrubMode(e.clientY, false);
          return;
        }
        e.preventDefault();
        const dy = anchorY - e.clientY; // Drag UP = faster, Drag DOWN = slower
        applyScrubVal(startVal + dy / PX_PER_BPM);
      });

      tapEl.addEventListener('pointerup', endPointer);
      tapEl.addEventListener('pointercancel', endPointer);

      tapEl.addEventListener('click', (e) => {
        if (suppressNextClick) {
          e.preventDefault();
          e.stopPropagation();
          suppressNextClick = false;
          return;
        }
        openKeypad();
      });

      tapEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openKeypad(); }
      });
    }

    bindBpmReadoutTapAndScrub(bpmNowTapEl, bpmNowCardEl, 'now');
    bindBpmReadoutTapAndScrub(bpmNextTapEl, bpmNextCardEl, 'next');

    document.querySelectorAll('[data-kp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.kp;
        if (key === 'close') {
          toggleBpmKeypad(false);
        } else if (key === 'clr') {
          bpmKeypadBuffer = '';
          bpmKeypadReadout.textContent = '---';
        } else if (key === 'bksp') {
          bpmKeypadBuffer = bpmKeypadBuffer.slice(0, -1);
          bpmKeypadReadout.textContent = bpmKeypadBuffer || '---';
        } else if (key === 'set') {
          const val = Number(bpmKeypadBuffer);
          if (Number.isFinite(val) && val >= 30 && val <= 280) {
            if (bpmKeypadTarget === 'next') {
              setNextCueBpm(val);
            } else {
              const hadNext = typeof hasPendingNextCue === 'function' && hasPendingNextCue();
              requestBpmChange(val);
              if (!hadNext) setNextCueBpm(val);
            }
          }
          toggleBpmKeypad(false);
        } else if (key === 'setnext') {
          const val = Number(bpmKeypadBuffer || state.bpm);
          if (Number.isFinite(val) && val >= 30 && val <= 280) {
            setNextCueBpm(val);
          }
          toggleBpmKeypad(false);
        } else {
          if (bpmKeypadBuffer.length >= 3) bpmKeypadBuffer = '';
          bpmKeypadBuffer += key;
          bpmKeypadReadout.textContent = bpmKeypadBuffer;
        }
      });
    });

    // Close floating BPM keypad when tapping outside the card on the dimmed backdrop
    bpmKeypadBox.addEventListener('click', (e) => {
      if (e.target === bpmKeypadBox) toggleBpmKeypad(false);
    });

    // Live +/- stepper buttons inside the floating BPM keypad (-5, -1, +1, +5)
    document.querySelectorAll('[data-kp-delta]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const delta = Number(btn.dataset.kpDelta) || 0;
        const fallback = bpmKeypadTarget === 'next' ? (state.nextCueBpm || state.bpm) : state.bpm;
        const currentVal = Number(bpmKeypadBuffer) || fallback;
        const nextVal = Math.max(30, Math.min(280, Math.round(currentVal + delta)));
        bpmKeypadBuffer = String(nextVal);
        bpmKeypadReadout.textContent = String(nextVal);
        if (bpmKeypadTarget === 'next') {
          setNextCueBpm(nextVal);
        } else {
          const hadNext = typeof hasPendingNextCue === 'function' && hasPendingNextCue();
          requestBpmChange(nextVal);
          if (!hadNext) setNextCueBpm(nextVal);
        }
      });
    });

    document.querySelectorAll('[data-bpm-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = Number(btn.dataset.bpmPreset);
        if (bpmKeypadTarget === 'next') {
          setNextCueBpm(val);
        } else {
          const hadNext = typeof hasPendingNextCue === 'function' && hasPendingNextCue();
          requestBpmChange(val);
          if (!hadNext) setNextCueBpm(val);
        }
        toggleBpmKeypad(false);
      });
    });

    tapBtn.addEventListener('click', () => {
      const now = performance.now();
      if (state.tapTimes.length && now - state.tapTimes[state.tapTimes.length - 1] > 2000) state.tapTimes = [];
      state.tapTimes.push(now);
      if (state.tapTimes.length > 5) state.tapTimes.shift();
      if (state.tapTimes.length >= 2) {
        let sum = 0;
        for (let i = 1; i < state.tapTimes.length; i++) sum += state.tapTimes[i] - state.tapTimes[i - 1];
        requestBpmChange(60000 / (sum / (state.tapTimes.length - 1)));
      }
    });

    document.getElementById('tsSelect').addEventListener('change', (e) => {
      const val = e.target.value;
      const [beats, unit] = val.split('/').map(Number);
      if (!beats || !unit) return;
      if (shouldDeferToBar()) { state.pendingMeter = { beats, unit }; transitionStatusEl.textContent = 'NEXT BAR: ' + beats + '/' + unit; return; }
      state.beatsPerBar = beats; state.beatUnit = unit; state.currentBeat = 0; state.currentSubStep = 0;
      state.pendingOneBarCut = null; state.activeOneBarCut = null;
      updateOneBarCutButtonsUI();
      buildBeatLeds();
      persistConsolePreferences();
    });

    document.querySelectorAll('#oneBarCutStrip [data-onebar-cut]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const label = btn.dataset.onebarCut;
        const [beats, unit] = label.split('/').map(Number);
        if (!beats || !unit) return;
        if (state.pendingOneBarCut && state.pendingOneBarCut.label === label) {
          state.pendingOneBarCut = null;
          updateOneBarCutButtonsUI();
          transitionStatusEl.textContent = '1-BAR CUT CANCELLED';
          return;
        }
        state.pendingOneBarCut = { beats, unit, label };
        updateOneBarCutButtonsUI();
        const baseLabel = state.activeOneBarCut
          ? `${state.activeOneBarCut.prevBeats}/${state.activeOneBarCut.prevUnit}`
          : `${state.beatsPerBar}/${state.beatUnit}`;
        transitionStatusEl.textContent = `NEXT CUT ${label} → ${baseLabel}`;
      });
    });

    document.getElementById('applyCustomTsBtn').addEventListener('click', () => {
      if (shouldDeferToBar()) {
        state.pendingMeter = { beats: Math.max(1, Math.min(16, Math.round(Number(document.getElementById('beatsInput').value) || 4))), unit: Number(document.getElementById('unitSelect').value) || 4 };
        transitionStatusEl.textContent = 'NEXT BAR: ' + state.pendingMeter.beats + '/' + state.pendingMeter.unit;
        return;
      }
      state.beatsPerBar = Math.max(1, Math.min(16, Math.round(Number(document.getElementById('beatsInput').value) || 4)));
      state.beatUnit = Number(document.getElementById('unitSelect').value) || 4;
      state.pendingOneBarCut = null;
      state.activeOneBarCut = null;
      updateOneBarCutButtonsUI();
      state.currentBeat = 0; state.currentSubStep = 0;
      buildBeatLeds();
      persistConsolePreferences();
    });

    const nextCueTsSelect = document.getElementById('nextCueTsSelect');
    const countInNextBtn = document.getElementById('countInNextBtn');

    function setNextCueBpm(val) {
      state.nextCueBpm = Math.max(30, Math.min(280, Math.round(Number(val) || 120)));
      updateNextCueButtonUI();
      persistConsolePreferences();
    }

    document.querySelectorAll('[data-next-bpm-delta]').forEach((btn) => {
      btn.addEventListener('click', () => {
        setNextCueBpm(state.nextCueBpm + Number(btn.dataset.nextBpmDelta));
      });
    });

    if (nextCueTsSelect) {
      nextCueTsSelect.addEventListener('change', (e) => {
        state.nextCueTs = e.target.value || 'SAME';
        updateNextCueButtonUI();
        persistConsolePreferences();
      });
    }

    if (countInNextBtn) {
      countInNextBtn.addEventListener('click', async () => {
        await initAudioGraph();
        await ensureAudioRunning();

        // Toggle off if already armed (also undo the exit-to-live we armed ourselves)
        if (state.armNextTempoCountIn) {
          state.armNextTempoCountIn = false;
          if (state.countInArmedExit) {
            state.exitToLiveNextBar = false;
            state.countInArmedExit = false;
          }
          updateNextCueButtonUI();
          updateModeBadge();
          return;
        }

        // If Data Track is playing, arm handoff to Live + Count-In into Next Tempo at bar boundary
        if (state.isDataPlaying) {
          state.armNextTempoCountIn = true;
          state.queuedManualNextSong = null;
          state.exitToLiveNextBar = true;
          state.countInArmedExit = true;
          updateNextCueButtonUI();
          updateModeBadge();
          transitionStatusEl.textContent = `ARMED: DATA → 1-2-3-4 → ${state.nextCueBpm} BPM`;
          return;
        }

        // If Metronome is STOPPED: switch immediately to Next Tempo, count 1-2-3-4, and continue playing!
        if (!state.isRunning) {
          applyNextCueTempoNow();
          state.voiceCountState = 'counting';
          state.voiceCountBeatsLeft = Math.max(1, state.beatsPerBar || 4);
          state.nextTempoCountInActive = true;
          updateVoiceCountButtonUI();
          transitionStatusEl.textContent = `COUNT-IN 1-2-3-4 → ${state.bpm} BPM`;
          await startMasterClock();
          return;
        }

        // If Metronome/Percussion is RUNNING: arm for exact Beat 1 of next bar!
        state.armNextTempoCountIn = true;
        updateNextCueButtonUI();
        transitionStatusEl.textContent = `ARMED NEXT BAR: 1-2-3-4 → ${state.nextCueBpm} BPM`;
      });
    }

    const voiceCountBtn = document.getElementById('voiceCountBtn');
    voiceCountBtn.addEventListener('click', async () => {
      if (state.isDataPlaying) return;
      if (state.voiceCountState !== 'idle') {
        state.voiceCountState = 'idle';
        state.voiceCountBeatsLeft = 0;
        state.nextTempoCountInActive = false;
        state.armNextTempoCountIn = false;
        updateVoiceCountButtonUI();
        return;
      }
      if (!state.isRunning) {
        state.voiceCountState = 'counting';
        state.voiceCountBeatsLeft = Math.max(1, state.beatsPerBar || 4);
        updateVoiceCountButtonUI();
        await startMasterClock();
      } else {
        state.voiceCountState = 'armed';
        state.voiceCountBeatsLeft = Math.max(1, state.beatsPerBar || 4);
        updateVoiceCountButtonUI();
      }
    });

    document.querySelectorAll('[data-vc-load]').forEach((btn) => {
      btn.addEventListener('click', () => {
        pendingVoiceCountIdx = Number(btn.dataset.vcLoad);
        const inp = document.getElementById('voiceCountFileInput');
        inp.value = '';
        inp.click();
      });
    });

    document.getElementById('voiceCountFileInput').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file || pendingVoiceCountIdx === null) return;
      const idx = pendingVoiceCountIdx;
      pendingVoiceCountIdx = null;
      try {
        await initAudioGraph();
        await ensureAudioRunning();
        const raw = await file.arrayBuffer();
        voiceCountSlots[idx].buffer = await decodeAudio(audioCtx, raw.slice(0));
        voiceCountSlots[idx].name = file.name;
        voiceCountSlots[idx].cleared = false;
        await saveSettingToDB(`voice_count_${idx}`, { name: file.name, audioData: raw.slice(0) });
        refreshVoiceCountUI();
      } catch (_) {
        notify(`ไม่สามารถถอดรหัสไฟล์เสียง "${file.name}" ได้`, 5000);
      }
    });

    document.querySelectorAll('[data-vc-test]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await initAudioGraph();
        await ensureAudioRunning();
        await ensureVoiceCountLoaded();
        triggerVoiceCountBeat(Number(btn.dataset.vcTest), audioCtx.currentTime);
      });
    });

    document.querySelectorAll('[data-vc-clr]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const idx = Number(btn.dataset.vcClr);
        const restored = await restoreVoiceCountSlot(idx);
        notify(restored
          ? `COUNT ${idx + 1}: คืนเสียงนับในตัวแล้ว ✓`
          : `COUNT ${idx + 1}: ล้างเสียงที่โหลดเองแล้ว (จะใช้เสียงนับในตัวเมื่อโหลดได้)`,
        2600);
      });
    });

    async function loadSavedVoiceCountsFromDB() {
      // Pass 1: read flags first (no audio needed) so a user CLR is honoured before bundled WAVs load
      const saved = [];
      let restoredLegacyClear = false;
      for (let i = 0; i < voiceCountSlots.length; i++) {
        let s = null;
        try { s = await loadSettingFromDB(`voice_count_${i}`); } catch (_) {}
        saved.push(s);
        if (s && s.cleared && !s.audioData) {
          // Older builds saved { cleared: true } and that permanently muted the bundled
          // 1-2-3-4 voice. CLR now means "restore the built-in voice", so drop the stale flag.
          try { await saveSettingToDB(`voice_count_${i}`, null); } catch (_) {}
          voiceCountSlots[i].cleared = false;
          voiceCountSlots[i].name = `Count ${i + 1}.wav`;
          restoredLegacyClear = true;
        }
      }
      // Pass 2: custom WAVs (bundled defaults are loaded once by ensureBundledSamplesLoaded)
      for (let i = 0; i < voiceCountSlots.length; i++) {
        const s = saved[i];
        if (s && s.audioData) {
          try {
            await initAudioGraph();
            voiceCountSlots[i].buffer = await decodeAudio(audioCtx, s.audioData.slice(0));
            voiceCountSlots[i].name = s.name || `Count ${i + 1}`;
            voiceCountSlots[i].cleared = false;
          } catch (_) {}
        }
      }
      refreshVoiceCountUI();
      if (restoredLegacyClear && audioCtx) {
        // The bundled promise may have resolved while these slots were muted.
        bundledSamplesPromise = null;
        ensureBundledSamplesLoaded().catch(() => {});
      }
    }

    const accentBtn = document.getElementById('accentBtn');
    accentBtn.addEventListener('click', () => {
      state.accentBeat1 = !state.accentBeat1;
      accentBtn.classList.toggle('btn-on', state.accentBeat1);
      accentBtn.textContent = `ACCENT 1: ${state.accentBeat1 ? 'ON' : 'OFF'}`;
      document.querySelectorAll('#metroKitPresets button').forEach((b) => {
        b.classList.toggle('btn-on', Number(b.dataset.metroKit) === state.metroSoundKit);
      });
      updateVoiceCountButtonUI();
      persistConsolePreferences();
    });

    document.querySelectorAll('#metroKitPresets button').forEach((btn) => {
      btn.addEventListener('click', async () => {
        state.metroSoundKit = Number(btn.dataset.metroKit) || 1;
        document.querySelectorAll('#metroKitPresets button').forEach((b) => {
          b.classList.toggle('btn-on', Number(b.dataset.metroKit) === state.metroSoundKit);
        });
        persistConsolePreferences();
        await initAudioGraph();
        await ensureAudioRunning();
        await ensureActiveMetroKitLoaded(state.metroSoundKit);
        if (!state.isRunning) {
          triggerMetroSlotType('accent', audioCtx.currentTime, state.metroAccentVol ?? 1.0);
        }
        refreshMetroSlotUI();
      });
    });

    document.addEventListener('pointerdown', () => {
      if (!audioCtx) initAudioGraph().catch(() => {});
    }, { once: true });

    function applySubdivisionPatternUI() {
      const displayKey = state.pendingSubdivisionPattern || state.subdivisionPattern;
      const pat = SUBDIVISION_PATTERNS[displayKey] || getActiveSubPattern();
      state.subdivision = getActiveSubPattern().durations.length;
      const lbl = document.getElementById('subLabel');
      if (lbl) lbl.textContent = pat.name;
      const sel = document.getElementById('subSelect');
      if (sel && sel.value !== displayKey) sel.value = displayKey;
      document.querySelectorAll('[data-quick-sub]').forEach((btn) => {
        const isAct = btn.dataset.quickSub === displayKey;
        btn.classList.toggle('active', isAct);
        btn.setAttribute('aria-pressed', String(isAct));
      });
      if (sel) {
        const isQuickSub = ['quarter', 'eighth', 'triplet'].includes(displayKey);
        sel.classList.toggle('is-active', !isQuickSub);
      }
    }

    document.querySelectorAll('[data-quick-ts]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sel = document.getElementById('tsSelect');
        if (!sel) return;
        sel.value = btn.dataset.quickTs;
        sel.dispatchEvent(new Event('change', { bubbles: true }));
      });
    });
    document.querySelectorAll('[data-quick-sub]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sel = document.getElementById('subSelect');
        if (!sel) return;
        sel.value = btn.dataset.quickSub;
        sel.dispatchEvent(new Event('change', { bubbles: true }));
      });
    });

    const subSelectEl = document.getElementById('subSelect');
    if (subSelectEl) {
      subSelectEl.addEventListener('change', (e) => {
        const key = e.target.value;
        if (!SUBDIVISION_PATTERNS[key]) return;
        // If running mid-beat, defer switch to exact next main beat so main tempo never drifts or freezes
        if (state.isRunning && !state.isDataPlaying && state.currentSubStep !== 0) {
          state.pendingSubdivisionPattern = key;
        } else {
          state.pendingSubdivisionPattern = null;
          state.subdivisionPattern = key;
          state.subdivision = SUBDIVISION_PATTERNS[key].durations.length;
          state.currentSubStep = 0;
        }
        applySubdivisionPatternUI();
        persistConsolePreferences();
      });
    }

    function syncAllMixerSlidersUI() {
      const pct = (v) => `${Math.round((v ?? 0) * 100)}%`;
      const pairs = [
        ['dataGainLSlider', 'dataGainLVal', state.dataGainL],
        ['dataGainRSlider', 'dataGainRVal', state.dataGainR],
        ['gainLSlider', 'gainLVal', state.gainL],
        ['gainRSlider', 'gainRVal', state.gainR],
        ['percGainLSlider', 'percGainLVal', state.percGainL],
        ['percGainRSlider', 'percGainRVal', state.percGainR],
        ['sfxGainSlider', 'sfxGainVal', state.sfxGain]
      ];
      pairs.forEach(([sliderId, valId, val]) => {
        const s = document.getElementById(sliderId);
        const l = document.getElementById(valId);
        if (s) s.value = val;
        if (l) l.textContent = pct(val);
      });
    }


    // StageRhythm-style vertical-fader MIXER shared state
    const scGain = {
      data: state[getDataMusicStateKey()] || 0,
      dataclick: state[getDataClickStateKey()] || 0,
      metro: state.clickChannel === 'L' ? (state.gainL || 0) : (state.gainR || 0),
      perc: Math.max(state.percGainL || 0, state.percGainR || 0),
      sfx: state.sfxGain
    };
    const scDb = (g) => (g <= 0.0001 ? '-∞ dB' : (20 * Math.log10(g)).toFixed(1) + ' dB');
    const scMeterPeak = {};
    function scSetMeter(id, val) {
      const stripEl = document.querySelector('.fader-strip[data-bus="' + id + '"]');
      if (!stripEl) return;
      const p = Math.min(100, Math.max(0, (Math.max(0, Number(val) || 0) / 1.5) * 80));
      const mf = stripEl.querySelector('.ch-v-meter-fill');
      if (mf) mf.style.height = p.toFixed(1) + '%';
      // Peak-hold marker: jumps up with the level and falls back slowly (never sticks at 0%).
      const prev = scMeterPeak[id] || 0;
      const hold = Math.max(p, prev - 0.9);
      scMeterPeak[id] = hold;
      const peak = stripEl.querySelector('.ch-v-meter-peak');
      if (peak) {
        peak.style.bottom = Math.min(100, hold).toFixed(1) + '%';
        peak.style.opacity = hold > 1 ? '0.9' : '0';
      }
    }


    async function applyClickChannelSetting(ch, resetFaders = false) {
      const side = ch === 'L' ? 'L' : 'R';
      state.clickChannel = side;
      state.route = side;
      const sel = document.getElementById('clickChannelSelect');
      if (sel) sel.value = side;

      const dL = document.getElementById('dataGainLLabel');
      const dR = document.getElementById('dataGainRLabel');
      const leftDataText = side === 'L' ? 'METRONOME DATA' : 'DATA';
      const rightDataText = side === 'L' ? 'DATA' : 'METRONOME DATA';
      if (dL) dL.textContent = leftDataText;
      if (dR) dR.textContent = rightDataText;

      const mL = document.getElementById('metroGainLLabel');
      const mR = document.getElementById('metroGainRLabel');
      const pL = document.getElementById('percGainLLabel');
      const pR = document.getElementById('percGainRLabel');
      if (mL) mL.textContent = side === 'L' ? 'METRO L (MAIN)' : 'METRO L';
      if (mR) mR.textContent = side === 'R' ? 'METRO R (MAIN)' : 'METRO R';
      if (pL) pL.textContent = side === 'R' ? 'PERC L (MAIN)' : 'PERC L';
      if (pR) pR.textContent = side === 'L' ? 'PERC R (MAIN)' : 'PERC R';

      // Sync double-tap reset defaults to match selected Click Channel
      const metroLDef = side === 'L' ? '1' : '0';
      const metroRDef = side === 'R' ? '1' : '0';
      const percLDef = side === 'R' ? '1' : '0';
      const percRDef = side === 'L' ? '1' : '0';
      ['gainLSlider'].forEach((id) => { const e = document.getElementById(id); if (e) e.dataset.defaultValue = metroLDef; });
      ['gainRSlider'].forEach((id) => { const e = document.getElementById(id); if (e) e.dataset.defaultValue = metroRDef; });
      ['percGainLSlider'].forEach((id) => { const e = document.getElementById(id); if (e) e.dataset.defaultValue = percLDef; });
      ['percGainRSlider'].forEach((id) => { const e = document.getElementById(id); if (e) e.dataset.defaultValue = percRDef; });

      const routingSummaryL = document.getElementById('routingSummaryL');
      const routingSummaryR = document.getElementById('routingSummaryR');
      if (routingSummaryL && routingSummaryR) {
        if (side === 'L') {
          routingSummaryL.textContent = 'APP METRONOME · DATA CLICK';
          routingSummaryR.textContent = 'DATA MUSIC · PERCUSSION · MPC PAD';
        } else {
          routingSummaryL.textContent = 'DATA MUSIC · PERCUSSION · MPC PAD';
          routingSummaryR.textContent = 'APP METRONOME · DATA CLICK';
        }
      }
      const autoLinkBadgeEl = document.getElementById('autoLinkBadge');
      if (autoLinkBadgeEl) {
        autoLinkBadgeEl.textContent = side === 'L' ? 'METRO → L · PERC → R' : 'METRO → R · PERC → L';
      }

      if (resetFaders) {
        state.gainL = side === 'L' ? 1.0 : 0.0;
        state.gainR = side === 'R' ? 1.0 : 0.0;
        state.percGainL = side === 'R' ? 1.0 : 0.0;
        state.percGainR = side === 'L' ? 1.0 : 0.0;
        state.sfxRoute = side === 'R' ? 'L' : 'R';
        const sfxBtn = document.getElementById('sfxRouteBtn');
        if (sfxBtn) sfxBtn.textContent = state.sfxRoute === 'LR' ? 'OUT: L+R' : `OUT: ${state.sfxRoute}`;
        applyClickGains();
        applyPercGains();
        if (typeof applySfxGains === 'function') applySfxGains();
        syncAllMixerSlidersUI();
      }
      if (state.dataBuffer) {
        // Click-side switch re-analyses the deck song — keep it off the main thread too.
        try { state.detectedClickSync = await analyzeRightChannelClicksAsync(state.dataBuffer); } catch (_) {}
        try { updateRClickSyncBadge(); } catch (_) {}
      }
      if (audioCtx && dataGainNodeL && dataGainNodeR) {
        rewireDataBusAudioGraph();
      }
      try { rewireActiveSfxVoices(); } catch (_) {}
      try { if (typeof window.__scSyncConsole === 'function') window.__scSyncConsole(); } catch (_) {}
      try { if (typeof window.__scSyncLevelsFromState === 'function') window.__scSyncLevelsFromState(null, false); } catch (_) {}
      updateRClickSyncBadge();
    }

    const clickChannelSelEl = document.getElementById('clickChannelSelect');
    if (clickChannelSelEl) {
      clickChannelSelEl.addEventListener('change', (e) => {
        applyClickChannelSetting(e.target.value, true);
        persistConsolePreferences();
        notify(`ตั้งแชนแนลเมโทรนอมเป็นข้าง ${state.clickChannel === 'L' ? 'ซ้าย (L)' : 'ขวา (R)'} เรียบร้อย`);
      });
    }

    document.getElementById('gainLSlider').addEventListener('input', (e) => {
      state.gainL = Number(e.target.value);
      applyClickGains(); syncAllMixerSlidersUI();
      try { if (typeof window.__scSyncLevelsFromState === 'function') window.__scSyncLevelsFromState(null, false); } catch (_) {}
      persistConsolePreferences();
    });
    document.getElementById('gainRSlider').addEventListener('input', (e) => {
      state.gainR = Number(e.target.value);
      applyClickGains(); syncAllMixerSlidersUI();
      try { if (typeof window.__scSyncLevelsFromState === 'function') window.__scSyncLevelsFromState(null, false); } catch (_) {}
      persistConsolePreferences();
    });

    function syncMetroAndPercLayerSliders() {
      const pairs = [
        ['metroAccentVolSlider',   'metroAccentVolVal',   state.metroAccentVol ?? 1.0],
        ['metroBeatVolSlider',     'metroBeatVolVal',     state.metroBeatVol ?? 1.0],
        ['metroSubVolSlider',      'metroSubVolVal',      state.metroSubVol ?? 1.0],
        ['voiceCountVolSlider',    'voiceCountVolVal',    state.voiceCountVol ?? 1.0],
        ['voiceCountVolSliderSlot','voiceCountVolValSlot',state.voiceCountVol ?? 1.0],
        ['percVelSSlider',         'percVelSVal',         state.percVelS ?? 0.50],
        ['percVelMSlider',         'percVelMVal',         state.percVelM ?? 0.75],
        ['percVelHSlider',         'percVelHVal',         state.percVelH ?? 1]
      ];
      pairs.forEach(([sliderId, valId, v]) => {
        const s = document.getElementById(sliderId);
        const l = document.getElementById(valId);
        if (s) s.value = v;
        if (l) l.textContent = `${Math.round(v * 100)}%`;
      });
    }

    [
      ['metroAccentVolSlider',    'metroAccentVolVal',    'metroAccentVol'],
      ['metroBeatVolSlider',      'metroBeatVolVal',      'metroBeatVol'],
      ['metroSubVolSlider',       'metroSubVolVal',       'metroSubVol'],
      ['voiceCountVolSlider',     'voiceCountVolVal',     'voiceCountVol'],
      ['voiceCountVolSliderSlot', 'voiceCountVolValSlot', 'voiceCountVol'],
      ['percVelSSlider',          'percVelSVal',          'percVelS'],
      ['percVelMSlider',          'percVelMVal',          'percVelM'],
      ['percVelHSlider',          'percVelHVal',          'percVelH']
    ].forEach(([sliderId, valId, stateKey]) => {
      const s = document.getElementById(sliderId);
      const l = document.getElementById(valId);
      if (!s) return;
      s.addEventListener('input', (e) => {
        const v = Number(e.target.value);
        state[stateKey] = v;
        if (l) l.textContent = `${Math.round(v * 100)}%`;
        if (stateKey === 'voiceCountVol') syncMetroAndPercLayerSliders();
      });
      s.addEventListener('change', () => persistConsolePreferences());
    });

    document.getElementById('testVoiceCountAllBtn')?.addEventListener('click', async () => {
      await initAudioGraph();
      await ensureAudioRunning();
      await ensureVoiceCountLoaded();
      const beatSec = 60 / Math.max(30, Math.min(280, state.bpm || 120));
      const base = audioCtx.currentTime + 0.03;
      for (let i = 0; i < 4; i++) {
        triggerVoiceCountBeat(i, base + i * beatSec);
      }
    });

    document.getElementById('saveMetroLevelsBtn')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      await persistConsolePreferencesNow();
      if (btn) btn.textContent = 'SAVED ✓';
      transitionStatusEl.textContent = 'METRONOME LEVELS SAVED';
      notify('บันทึกความดังเมโทรนอมและเสียงนับ 1-2-3-4 แล้ว ✓');
      setTimeout(() => { if (btn) btn.textContent = 'SAVE LEVELS'; }, 1400);
    });

    document.getElementById('resetMetroLevelsBtn')?.addEventListener('click', async () => {
      state.metroAccentVol = 1.0;
      state.metroBeatVol = 1.0;
      state.metroSubVol = 1.0;
      state.voiceCountVol = 1.0;
      syncMetroAndPercLayerSliders();
      await persistConsolePreferences();
      transitionStatusEl.textContent = 'METRONOME LEVELS RESET';
    });

    document.getElementById('savePercLayersBtn')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      await persistConsolePreferencesNow();
      if (btn) btn.textContent = 'SAVED ✓';
      transitionStatusEl.textContent = `PERC LAYERS SAVED (S:${Math.round(state.percVelS * 100)}% M:${Math.round(state.percVelM * 100)}% H:${Math.round(state.percVelH * 100)}%)`;
      notify('บันทึกความดัง Percussion Velocity Layers แล้ว ✓');
      setTimeout(() => { if (btn) btn.textContent = 'SAVE LAYERS'; }, 1400);
    });

    document.getElementById('resetPercLayersBtn')?.addEventListener('click', async () => {
      state.percVelS = 0.50;
      state.percVelM = 0.75;
      state.percVelH = 1;
      syncMetroAndPercLayerSliders();
      await persistConsolePreferences();
      transitionStatusEl.textContent = 'PERC LAYERS RESET';
    });

    const percRateSelect = document.getElementById('percRateSelect');
    const percSwingSlider = document.getElementById('percSwingSlider');
    const percSwingVal = document.getElementById('percSwingVal');

    function syncPercGrooveControlsUI() {
      const tsSel = document.getElementById('percTimeSigSelect');
      const qSel = document.getElementById('percQuantizeSelect');
      if (tsSel) tsSel.value = state.percTimeSig || '4_4';
      if (qSel) qSel.value = state.percQuantize || 'sixteenth';
      if (percRateSelect) percRateSelect.value = String(state.percRate || 1);
      const swDisplay = Math.max(50, Math.min(75, Math.round(state.percSwing || 50)));
      if (percSwingSlider) percSwingSlider.value = String(swDisplay);
      if (percSwingVal) percSwingVal.textContent = `${swDisplay}%`;
      const swBaseSel = document.getElementById('percSwingBaseSelect');
      if (swBaseSel) swBaseSel.value = state.percSwingBase || '16';
      const edHumSl = document.getElementById('percEditorHumanSlider');
      const edHumVl = document.getElementById('percEditorHumanVal');
      if (edHumSl) edHumSl.value = String(state.percHumanMs || 0);
      if (edHumVl) edHumVl.textContent = `${state.percHumanMs || 0}ms`;
      document.querySelectorAll('[data-swing-preset]').forEach((b) => {
        b.classList.toggle('btn-on', Math.abs(Number(b.dataset.swingPreset) - swDisplay) <= 1);
      });
      state.activeStepLength = getPercTotalSteps();
    }

    const percTimeSigSelect = document.getElementById('percTimeSigSelect');
    const percQuantizeSelect = document.getElementById('percQuantizeSelect');
    const applyGridChange = () => {
      state.activeStepLength = getPercTotalSteps();
      state.seqStepIndex = 0;
      renderSequencerGrid();
      syncPercGrooveControlsUI();
      persistConsolePreferences();
    };
    percTimeSigSelect?.addEventListener('change', (e) => {
      state.percTimeSig = PERC_TS[e.target.value] ? e.target.value : '4_4';
      // Auto-link the metronome beat count to the selected time signature
      const ts = PERC_TS[state.percTimeSig];
      if (ts) { state.beatsPerBar = ts.metroBeats || ts.beats || 4; state.beatUnit = ts.den || 4; }
      if (typeof buildBeatLeds === 'function') { try { buildBeatLeds(); } catch (_) {} }
      applyGridChange();
    });
    percQuantizeSelect?.addEventListener('change', (e) => {
      if (PERC_QUANT.some((x) => x.key === e.target.value)) state.percQuantize = e.target.value;
      applyGridChange();
    });

    // PLAY button in the pattern editor: play ONLY the percussion groove (metronome is SILENT)
    const edPlayBtn = document.getElementById('percEditorPlayBtn');
    if (edPlayBtn) {
      const syncEdPlayLbl = () => {
        const on = !!(state.isRunning && state.percAuditionOnly);
        edPlayBtn.textContent = on ? '■ STOP' : '▶ PLAY';
        edPlayBtn.classList.toggle('btn-go', !on);
        edPlayBtn.classList.toggle('btn-panic', on);
      };
      edPlayBtn.addEventListener('click', async () => {
        if (state.isDataPlaying) { notify('Data Track กำลังเล่น — เพอคัสชันเล่นพร้อมกันไม่ได้'); return; }
        if (state.isRunning && state.percAuditionOnly) {
          state.percAuditionOnly = false;
          stopMasterClock();
          syncEdPlayLbl();
          return;
        }
        // Stop any normal metronome first, then start percussion-only audition
        if (state.isRunning) stopMasterClock();
        if (!state.percEnabled) {
          state.percEnabled = true;
          const pe = document.getElementById('percEnableBtn');
          if (pe) { pe.classList.add('btn-on'); pe.textContent = 'PERC: ON'; }
        }
        state.percAuditionOnly = true;
        setPercPlaying(true);
        try { await startMasterClock(); } catch (_) {}
        setTimeout(syncEdPlayLbl, 80);
      });
      syncEdPlayLbl();
      const edBackdrop = document.getElementById('percEditorModalBackdrop');
      if (edBackdrop) {
        edBackdrop.addEventListener('click', () => { if (edBackdrop.classList.contains('open')) syncEdPlayLbl(); });
      }
    }

    if (percRateSelect) {
      percRateSelect.addEventListener('change', (e) => {
        state.percRate = Number(e.target.value) || 1.0;
        persistConsolePreferences();
      });
    }

    if (percSwingSlider) {
      percSwingSlider.addEventListener('input', (e) => {
        state.percSwing = Math.max(50, Math.min(75, Number(e.target.value) || 50));
        syncPercGrooveControlsUI();
      });
      percSwingSlider.addEventListener('change', () => persistConsolePreferences());
    }
    const percSwingBaseSelectEl = document.getElementById('percSwingBaseSelect');
    if (percSwingBaseSelectEl) {
      percSwingBaseSelectEl.addEventListener('change', (e) => {
        state.percSwingBase = e.target.value === '8' ? '8' : '16';
        syncPercGrooveControlsUI();
        persistConsolePreferences();
      });
    }
    document.querySelectorAll('[data-swing-preset]').forEach((b) => {
      b.addEventListener('click', () => {
        state.percSwing = Math.max(50, Math.min(75, Number(b.dataset.swingPreset) || 50));
        syncPercGrooveControlsUI();
        persistConsolePreferences();
      });
    });
    const percEditorHumanSliderEl = document.getElementById('percEditorHumanSlider');
    if (percEditorHumanSliderEl) {
      percEditorHumanSliderEl.addEventListener('input', (e) => {
        state.percHumanMs = Math.max(0, Math.min(12, Number(e.target.value) || 0));
        const hs = document.getElementById('percHumanSlider');
        const hv = document.getElementById('percHumanVal');
        if (hs) hs.value = String(state.percHumanMs);
        if (hv) hv.textContent = `${state.percHumanMs} ms`;
        syncPercGrooveControlsUI();
        try { localStorage.setItem('soulciety_perc_human_ms', String(state.percHumanMs)); } catch (_) {}
        persistConsolePreferences();
      });
    }

    (async function bootApp() {
      let idbPrefs = null;
      let lsPrefs = null;
      try { idbPrefs = await loadSettingFromDB('console_prefs_v1'); } catch (_) {}
      try {
        const rawLs = localStorage.getItem('soulciety_prefs_v1');
        if (rawLs) lsPrefs = JSON.parse(rawLs);
      } catch (_) {}
      const prefs = (lsPrefs && (!idbPrefs || (lsPrefs.savedAt || 0) > (idbPrefs.savedAt || 0)))
        ? lsPrefs
        : (idbPrefs || lsPrefs);
      if (prefs) {
        if (typeof prefs.bpm === 'number') {
          state.bpm = prefs.bpm;
          state.baseAnchorBpm = prefs.bpm;
        }
        if (typeof prefs.beatsPerBar === 'number') state.beatsPerBar = prefs.beatsPerBar;
        if (typeof prefs.beatUnit === 'number') state.beatUnit = prefs.beatUnit;
        if (typeof prefs.subdivisionPattern === 'string' && SUBDIVISION_PATTERNS[prefs.subdivisionPattern]) {
          state.subdivisionPattern = prefs.subdivisionPattern;
          state.subdivision = SUBDIVISION_PATTERNS[prefs.subdivisionPattern].durations.length;
        } else if (typeof prefs.subdivision === 'number') {
          const legacyMap = { 1: 'quarter', 2: 'eighth', 3: 'triplet', 4: 'sixteenth' };
          state.subdivisionPattern = legacyMap[prefs.subdivision] || 'quarter';
          state.subdivision = SUBDIVISION_PATTERNS[state.subdivisionPattern].durations.length;
        }
        if (typeof prefs.accentBeat1 === 'boolean') state.accentBeat1 = prefs.accentBeat1;
        if (typeof prefs.metroSoundKit === 'number' && prefs.metroSoundKit >= 1 && prefs.metroSoundKit <= 12) state.metroSoundKit = prefs.metroSoundKit;
        if (typeof prefs.metroAccentVol === 'number') state.metroAccentVol = prefs.metroAccentVol;
        if (typeof prefs.metroBeatVol === 'number') state.metroBeatVol = prefs.metroBeatVol;
        if (typeof prefs.metroSubVol === 'number') state.metroSubVol = prefs.metroSubVol;
        if (typeof prefs.voiceCountVol === 'number') state.voiceCountVol = prefs.voiceCountVol;
        if (typeof prefs.percVelS === 'number') state.percVelS = prefs.percVelS;
        if (typeof prefs.percVelM === 'number') state.percVelM = prefs.percVelM;
        if (typeof prefs.percVelH === 'number') state.percVelH = prefs.percVelH;
        if (typeof prefs.percHumanMs === 'number') state.percHumanMs = Math.max(0, Math.min(12, prefs.percHumanMs));
        if (typeof prefs.sfxNoteRepeat === 'boolean') state.sfxNoteRepeat = prefs.sfxNoteRepeat;
        if (typeof prefs.sfxRepeatDiv === 'number') state.sfxRepeatDiv = [2, 4, 6, 8].includes(Math.round(prefs.sfxRepeatDiv)) ? Math.round(prefs.sfxRepeatDiv) : 4;
        if (typeof prefs.percEnabled === 'boolean') state.percEnabled = prefs.percEnabled;
        if (typeof prefs.route === 'string') state.route = prefs.route;
        if (typeof prefs.clickChannel === 'string') state.clickChannel = prefs.clickChannel === 'L' ? 'L' : 'R';
        if (typeof prefs.gainL === 'number') state.gainL = prefs.gainL;
        if (typeof prefs.gainR === 'number') state.gainR = prefs.gainR;
        applyClickChannelSetting(state.clickChannel || 'R', false);
        if (typeof prefs.dataGainL === 'number') state.dataGainL = prefs.dataGainL;
        if (typeof prefs.dataGainR === 'number') state.dataGainR = prefs.dataGainR;
        if (typeof prefs.percRoute === 'string') state.percRoute = prefs.percRoute;
        if (typeof prefs.percGainL === 'number') state.percGainL = prefs.percGainL;
        if (typeof prefs.percGainR === 'number') state.percGainR = prefs.percGainR;
        if (typeof prefs.autoMuteClickOnData === 'boolean') state.autoMuteClickOnData = prefs.autoMuteClickOnData;
        if (typeof prefs.autoMutePercOnData === 'boolean') state.autoMutePercOnData = prefs.autoMutePercOnData;
        if (typeof prefs.percTimeSig === 'string' && PERC_TS[prefs.percTimeSig]) state.percTimeSig = prefs.percTimeSig;
        if (typeof prefs.percQuantize === 'string' && PERC_QUANT.some((x) => x.key === prefs.percQuantize)) state.percQuantize = prefs.percQuantize;
        if (typeof prefs.percGridMode === 'string') { const tq = LEGACY_GRID_TQ[prefs.percGridMode]; if (tq && !PERC_TS[state.percTimeSig]) { state.percTimeSig = tq[0]; state.percQuantize = tq[1]; } }
        if (typeof prefs.percRate === 'number' && prefs.percRate >= 0.5 && prefs.percRate <= 2) state.percRate = prefs.percRate;
        if (typeof prefs.percSwing === 'number') {
        state.percSwing = prefs.percSwing < 50 ? Math.round(50 + (prefs.percSwing / 75) * 25) : Math.max(50, Math.min(75, prefs.percSwing));
      }
      if (prefs.percSwingBase === '8' || prefs.percSwingBase === '16') state.percSwingBase = prefs.percSwingBase;
        if ([1, 2, 4, 8].includes(prefs.percBars)) state.percBars = prefs.percBars;
        else if (prefs.activeStepLength === 128) state.percBars = 8;
        else if (prefs.activeStepLength === 64) state.percBars = 4;
        else if (prefs.activeStepLength === 32) state.percBars = 2;
        state.activeStepLength = getPercTotalSteps();
        if (typeof prefs.tempoMapEnabled === 'boolean') state.tempoMapEnabled = prefs.tempoMapEnabled;
        if (Array.isArray(prefs.tempoMapCues)) state.tempoMapCues = prefs.tempoMapCues;
        if (typeof prefs.autoHandoff === 'boolean') state.autoHandoff = prefs.autoHandoff;
        if (typeof prefs.autoChainSongs === 'boolean') state.autoChainSongs = prefs.autoChainSongs;
        if (typeof prefs.nextCueBpm === 'number') state.nextCueBpm = Math.max(30, Math.min(280, Math.round(prefs.nextCueBpm)));
        if (typeof prefs.nextCueTs === 'string') state.nextCueTs = prefs.nextCueTs;
        if (typeof prefs.sfxGain === 'number') state.sfxGain = prefs.sfxGain;
        if (typeof prefs.sfxIemGain === 'number') state.sfxIemGain = prefs.sfxIemGain;
        if (typeof prefs.sfxRoute === 'string' && ['L', 'R', 'LR'].includes(prefs.sfxRoute)) state.sfxRoute = prefs.sfxRoute;
        if (typeof prefs.sfxFullLevel === 'boolean') state.sfxFullLevel = prefs.sfxFullLevel;
        if (typeof prefs.masterOutGain === 'number') state.masterOutGain = Math.max(0, Math.min(2, prefs.masterOutGain));
        // Migrate the old limiter default (-1.0 dB threshold) that made everything sound compressed.
        if (prefs.limiterThresh === -1.0 && prefs.limiterCeiling === -0.5) {
          prefs.limiterThresh = 0;
        }
        if (typeof prefs.limiterOn === 'boolean') state.limiterOn = prefs.limiterOn;
        if (typeof prefs.limiterThresh === 'number') state.limiterThresh = Math.max(-30, Math.min(0, prefs.limiterThresh));
        if (typeof prefs.limiterCeiling === 'number') state.limiterCeiling = Math.max(-12, Math.min(0, prefs.limiterCeiling));
        try { applyLimiterSettings(); } catch (_) {}
        try { scEnsureRevState(); } catch (_) {}
        if (prefs.scMixerEq) {
          state.scMixerEq = prefs.scMixerEq;
          // Load the saved curve into the runtime buses immediately (they exist already), so
          // the mixer shows the real EQ before the first note is played.
          try { restoreScBusEq(prefs.scMixerEq); } catch (_) {}
        }
        if (prefs.scMixerRev) {
          if (typeof prefs.scMixerRev.on === 'boolean') state.revOn = prefs.scMixerRev.on;
          if (typeof prefs.scMixerRev.muted === 'boolean') state.revMuted = prefs.scMixerRev.muted;
          if (typeof prefs.scMixerRev.amount === 'number') state.revAmount = Math.max(0, Math.min(1, prefs.scMixerRev.amount));
          if (typeof prefs.scMixerRev.decay === 'number') state.revDecay = Math.max(0.3, Math.min(4.5, prefs.scMixerRev.decay));
          const sends = prefs.scMixerRev.sends || {};
          ['data','metro','perc','sfx'].forEach((k) => { if (typeof sends[k] === 'number') state.busRev[k] = Math.max(0, Math.min(1, sends[k])); });
          if (typeof scApplyRevAll === 'function') { try { scApplyRevAll(); } catch (_) {} }
        }
        if (['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].includes(prefs.sfxBank)) state.sfxBank = prefs.sfxBank;
      if (PERC_ALL_BANKS.includes(prefs.percBank) || LEGACY_PERC_BANK_MAP[prefs.percBank]) {
        setPercBank(prefs.percBank);
      }
      if (typeof prefs.keepScreenAwake === 'boolean') {
        state.keepScreenAwake = prefs.keepScreenAwake;
        if (typeof updateKeepAwakeButtonUI === 'function') updateKeepAwakeButtonUI();
      }
      if (typeof prefs.ritardBars === 'number') state.ritardBars = Math.max(1, Math.min(4, Math.round(prefs.ritardBars)));
      if (typeof prefs.ritardEndPct === 'number') state.ritardEndPct = Math.max(35, Math.min(85, prefs.ritardEndPct));
      if (typeof prefs.ritardCurveExp === 'number') state.ritardCurveExp = Math.max(0.4, Math.min(2.6, prefs.ritardCurveExp));
      if (typeof prefs.ritardAutoSubEnabled === 'boolean') state.ritardAutoSubEnabled = prefs.ritardAutoSubEnabled;
      if (typeof prefs.ritardAutoSubBpm === 'number') state.ritardAutoSubBpm = Math.max(40, Math.min(100, prefs.ritardAutoSubBpm));
      if (typeof prefs.accelBars === 'number') state.accelBars = Math.max(1, Math.min(4, Math.round(prefs.accelBars)));
      if (typeof prefs.accelEndPct === 'number') state.accelEndPct = Math.max(110, Math.min(180, prefs.accelEndPct));
      if (typeof prefs.accelCurveExp === 'number') state.accelCurveExp = Math.max(0.4, Math.min(2.6, prefs.accelCurveExp));
        if (typeof prefs.activePresetKey === 'string' && prefs.activePresetKey !== 'clear' && groovePresets[prefs.activePresetKey]) {
          state.activePresetKey = prefs.activePresetKey;
        }
        if (typeof prefs.driveAutoSync === 'boolean' && typeof driveState !== 'undefined') {
          driveState.autoCacheEnabled = prefs.driveAutoSync;
        }
        if (typeof prefs.driveFolderUrl === 'string' && typeof driveState !== 'undefined') {
          driveState.folderUrl = prefs.driveFolderUrl.trim();
        }
        if (typeof prefs.driveFolderId === 'string' && typeof driveState !== 'undefined') {
          driveState.folderId = prefs.driveFolderId.trim();
        }
      }

      percEnableBtn.classList.toggle('btn-on', state.percEnabled);
      percEnableBtn.textContent = `PERC: ${state.percEnabled ? 'ON' : 'OFF'}`;
      if (nextCueTsSelect) nextCueTsSelect.value = state.nextCueTs || 'SAME';
      updateNextCueButtonUI();

      autoHandoffBtn.classList.toggle('btn-on', state.autoHandoff);
      autoHandoffBtn.textContent = state.autoHandoff ? 'AUTO HANDOFF: ON' : 'AUTO HANDOFF: OFF';
      autoChainBtn.classList.toggle('btn-on', state.autoChainSongs);
      autoChainBtn.setAttribute('aria-pressed', String(state.autoChainSongs));
      autoChainBtn.textContent = state.autoChainSongs ? 'AUTO-NEXT\nON' : 'AUTO-NEXT\nOFF';
      updateNextUpBannerUI();
      document.getElementById('sfxGainSlider').value = state.sfxGain;
      document.getElementById('sfxGainVal').textContent = `${Math.round(state.sfxGain * 100)}%`;
      document.getElementById('sfxRouteBtn').textContent = state.sfxRoute === 'LR' ? 'OUT: L+R' : `OUT: ${state.sfxRoute}`;

      const _phSlider = document.getElementById('percHumanSlider');
      const _phVal = document.getElementById('percHumanVal');
      if (_phSlider) _phSlider.value = String(state.percHumanMs);
      if (_phVal) _phVal.textContent = `${state.percHumanMs} ms`;
      const _sfxRepeatRateEl = document.getElementById('sfxRepeatRate');
      if (_sfxRepeatRateEl) _sfxRepeatRateEl.value = String(state.sfxRepeatDiv);
      const _sfxRepeatBtnEl = document.getElementById('sfxRepeatBtn');
      if (_sfxRepeatBtnEl) { _sfxRepeatBtnEl.classList.toggle('btn-on', state.sfxNoteRepeat); _sfxRepeatBtnEl.setAttribute('aria-pressed', String(state.sfxNoteRepeat)); }

      setBpm(state.bpm, false);
      buildBarQuickMap();
      buildBeatLeds();

      accentBtn.classList.toggle('btn-on', state.accentBeat1);
      accentBtn.textContent = `ACCENT 1: ${state.accentBeat1 ? 'ON' : 'OFF'}`;
      document.querySelectorAll('#metroKitPresets button').forEach((b) => {
        b.classList.toggle('btn-on', Number(b.dataset.metroKit) === state.metroSoundKit);
      });
      updateVoiceCountButtonUI();

      toggleTempoMapBtn.classList.toggle('btn-on', state.tempoMapEnabled);
      toggleTempoMapBtn.textContent = `MAP: ${state.tempoMapEnabled ? 'ON' : 'OFF'}`;
      renderTempoMapList();

      applySubdivisionPatternUI();

      syncAllMixerSlidersUI();
      syncMetroAndPercLayerSliders();
      try {
        if (typeof window.__scSyncLevelsFromState === 'function') {
          window.__scSyncLevelsFromState(prefs && prefs.scLevels ? prefs.scLevels : null, true);
        }
        // Push the restored EQ / reverb / master / RTA state into the mixer UI now that prefs
        // have finished loading (the mixer IIFE initialised before this await completed).
        if (typeof window.__scSyncConsole === 'function') window.__scSyncConsole();
      } catch (_) {}

      syncPercGrooveControlsUI();
      syncPercBarButtonsUI();

      refreshMetroSlotUI();
      updateDataProgressMeter();

      const savedPresets = await loadSettingFromDB('custom_perc_presets_v2');
      if (savedPresets && typeof savedPresets === 'object') {
        Object.keys(savedPresets).forEach((k) => {
          if (groovePresets[k]) groovePresets[k] = savedPresets[k];
        });
      }
      const savedPresetGains = await loadSettingFromDB('perc_preset_gains_v1');
      if (savedPresetGains && typeof savedPresetGains === 'object') {
        Object.assign(presetMixerGains, savedPresetGains);
      }
      const savedPresetMeta = await loadSettingFromDB('perc_preset_meta_v1');
      if (savedPresetMeta && typeof savedPresetMeta === 'object') {
        Object.assign(presetGrooveMeta, savedPresetMeta);
      }
      // Restore any reordered percussion pad layout (SWAP PAD) — must run BEFORE
      // applying custom preset labels so swapped textContent gets overwritten with the
      // correct per-preset custom name.
      let migratedFromLegacy4Banks = false;
      try {
        const savedPercPadOrder = await loadSettingFromDB('perc_pad_order_v1');
        if (Array.isArray(savedPercPadOrder) && savedPercPadOrder.length) {
          if (savedPercPadOrder.length <= 48 && savedPercPadOrder.every((it) => !it || !it.preset || !String(it.preset).startsWith('fac_'))) {
            migratedFromLegacy4Banks = true;
          }
          applyPercPadLayout(savedPercPadOrder);
          if (migratedFromLegacy4Banks) await persistPercPadLayout();
        }
      } catch (_) {}
      const savedPresetLabels = await loadSettingFromDB('perc_preset_labels_v1');
      if (savedPresetLabels && typeof savedPresetLabels === 'object') {
        Object.assign(customPresetLabels, savedPresetLabels);
        document.querySelectorAll('[data-preset]').forEach((b) => {
          const k = b.dataset.preset;
          if (k && customPresetLabels[k]) b.textContent = customPresetLabels[k];
        });
      }
      if (typeof window.applyAllPercPadMetaUI === 'function') window.applyAllPercPadMetaUI();

      // One-time automatic migration for existing users updating to 8 Percussion Banks (Factory F1–F4 + User U1–U4)
      try {
        const alreadyMigrated8 = localStorage.getItem('soulciety_perc_8bank_migrated_v1') === '1';
        if (!alreadyMigrated8) {
          const hasLegacyBankPref = Boolean(prefs && LEGACY_PERC_BANK_MAP[prefs.percBank]);
          const hasLegacyUserData = Boolean(
            migratedFromLegacy4Banks ||
            hasLegacyBankPref ||
            (savedPresets && Object.keys(savedPresets).length > 0) ||
            (savedPresetLabels && Object.keys(savedPresetLabels).length > 0) ||
            (localStorage.getItem('soulciety_perc_pad_meta_v1') && localStorage.getItem('soulciety_perc_pad_meta_v1') !== '{}')
          );
          if (hasLegacyUserData) {
            if (!state.percBank || !['U1', 'U2', 'U3', 'U4'].includes(state.percBank)) {
              setPercBank(LEGACY_PERC_BANK_MAP[prefs?.percBank] || 'U1');
            }
            persistConsolePreferences();
            setTimeout(() => {
              if (typeof notify === 'function') {
                notify('อัปเดต 8 Bank: ย้ายจังหวะเดิมของคุณไปฝั่ง USER (U1–U4) อัตโนมัติแล้ว · ฝั่ง FACTORY (F1–F4) มีจังหวะมาตรฐาน 48 แบบ', 6500);
              }
            }, 900);
          }
          localStorage.setItem('soulciety_perc_8bank_migrated_v1', '1');
        }
      } catch (_) {}

      const activeKey = state.activePresetKey || 'fac_f1_01';
      document.querySelectorAll('[data-preset]').forEach((b) => {
        if (b.dataset.preset !== 'clear') b.classList.toggle('btn-on', b.dataset.preset === activeKey);
      });
      if (presetMixerGains[activeKey]) {
        percussionInstruments.forEach((inst) => {
          if (typeof presetMixerGains[activeKey][inst.id] === 'number') {
            inst.gain = presetMixerGains[activeKey][inst.id];
          }
        });
      }
      // Safety: never let a slow/hung IndexedDB read block the rest of startup.
      const dbT = (p) => { let t; return Promise.race([p, new Promise((r) => { t = setTimeout(() => r(null), 3000); })]).then((v) => { clearTimeout(t); return v; }); };
      try {
        const savedTune = await dbT(loadSettingFromDB('perc_tune_v1'));
        if (savedTune) percussionInstruments.forEach((i) => { if (typeof savedTune[i.id] === 'number') i.tune = savedTune[i.id]; });
      } catch (_) {}
      const savedGroove = await dbT(loadSettingFromDB('custom_perc_groove'));
      if (Array.isArray(savedGroove)) {
        savedGroove.forEach((savedInst) => {
          const target = percussionInstruments.find((i) => i.id === savedInst.id);
          if (target && Array.isArray(savedInst.steps)) target.steps = [...savedInst.steps];
        });
      }

      // Keep an imported queue across the post-import reload; otherwise start with a clean empty Queue
      let keepImportedQueue = false;
      try {
        if (localStorage.getItem('soulciety_keep_imported_queue') === '1') {
          keepImportedQueue = true;
          localStorage.removeItem('soulciety_keep_imported_queue');
        }
      } catch (_) {}
      if (keepImportedQueue) {
        state.setlistItems = (await dbT(getAllSetlistItemsFromDB())) || [];
      } else {
        await dbT(clearAndReplaceSetlistInDB([]));
        state.setlistItems = [];
      }
      state.activeSetlistIndex = -1;
      renderSequencerGrid();
      renderSfxPads();
      refreshVoiceCountUI();
      loadSavedVoiceCountsFromDB().catch(() => {}).then(() => loadSavedMetroSlotsFromDB()).then(() => loadSavedSfxPadsFromDB()).catch(() => {});
      updateModeBadge();
      await refreshSavedSongsList();
      renderSetlistQueueList();
      applyStageLockUI();
      initInstallAppPrompt();
      initOfflineSongPicker();
      initGoogleDriveLibrary();
      // One-time background compaction (move legacy inline audio out of the metadata store), then
      // auto-clean byte-identical duplicate cached songs. Neither may block the deck.
      setTimeout(async () => {
        try { await migrateInlineSongAudio(); } catch (_) {}
        setTimeout(() => { dedupeDuplicateSongs().catch(() => {}); }, 800);
      }, 1500);
      // Silently cache bundled WAVs into persistent stage-console-audio-v1 so offline stage use
      // works 100% and survives future code updates without re-downloading 80 MB.
      setTimeout(() => { scheduleOfflineAudioPrecache().catch(() => {}); }, 3000);
    })();

    let offlineAudioPrecacheRunning = false;
    let offlineAudioPrecacheDone = false;
    async function scheduleOfflineAudioPrecache() {
      if (offlineAudioPrecacheRunning || offlineAudioPrecacheDone) return;
      if (typeof caches === 'undefined' || !navigator.onLine) return;
      offlineAudioPrecacheRunning = true;
      try {
        const audioCache = await caches.open('stage-console-audio-v1');
        const seen = new Set();
        const urls = [];
        const addUrl = (u) => {
          if (!u || seen.has(u)) return;
          seen.add(u);
          urls.push(u);
        };

        const activeKit = bundledMetroKits[state.metroSoundKit] || bundledMetroKits[11] || bundledMetroKits[1];
        if (activeKit && activeKit.urls) {
          ['accent', 'beat', 'sub'].forEach((s) => addUrl(activeKit.urls[s]));
        }
        voiceCountSlots.forEach((slot) => addUrl(slot.bundledUrl));
        percussionInstruments.forEach((inst) => {
          if (inst && inst.urls) Object.values(inst.urls).forEach(addUrl);
        });
        Object.values(bundledMetroKits).forEach((kit) => {
          if (kit && kit.urls) ['accent', 'beat', 'sub'].forEach((s) => addUrl(kit.urls[s]));
        });
        sfxPads.forEach((pad) => addUrl(pad.bundledUrl));

        for (const relUrl of urls) {
          if (!navigator.onLine) return;
          while (state.isRunning || state.isDataPlaying || state.percPlaying) {
            await new Promise((r) => setTimeout(r, 1500));
            if (!navigator.onLine) return;
          }
          const absUrl = new URL(relUrl, location.href).href;
          const existing = await audioCache.match(absUrl, { ignoreSearch: true });
          if (existing) continue;
          try {
            const resp = await fetch(absUrl);
            if (resp && resp.ok && resp.type === 'basic') {
              await audioCache.put(absUrl, resp);
            }
          } catch (_) {}
          await new Promise((r) => setTimeout(r, 40));
        }
        offlineAudioPrecacheDone = true;
      } catch (_) {
      } finally {
        offlineAudioPrecacheRunning = false;
      }
    }
    window.addEventListener('online', () => {
      if (!offlineAudioPrecacheDone) {
        setTimeout(() => { scheduleOfflineAudioPrecache().catch(() => {}); }, 2500);
      }
      if (audioCtx && !backgroundWarmDone) {
        setTimeout(() => {
          ensureActiveMetroKitLoaded().catch(() => {});
          ensureVoiceCountLoaded().catch(() => {});
          warmRemainingBundledAudioInBackground().catch(() => {});
        }, 2800);
      }
    });

    // ===== KEYBOARD-AWARE SEARCH LAYOUT (iPad on-screen keyboard) =====
    // Measures the height of the iPad software keyboard via window.visualViewport
    // and re-flows the two song-search surfaces (Google Drive library + offline
    // picker modal) so the results always sit above the keyboard instead of being
    // covered by it while typing.
    function applySearchListCaps(isOpen) {
      const vv = window.visualViewport;
      const targets = [
        ['driveLibraryList', '46dvh'],
        ['offlinePickerList', '58dvh'],
      ];
      for (const [id, fallback] of targets) {
        const el = document.getElementById(id);
        if (!el) continue;
        if (!isOpen || !vv) { el.style.maxHeight = fallback; continue; }
        // Cap the list so its bottom edge stays above the keyboard. getBoundingClientRect
        // is relative to the visual viewport (already scroll-adjusted), so this is
        // accurate even after Safari scrolls the focused input into view.
        const top = el.getBoundingClientRect().top || 0;
        const space = vv.height - top - 12;
        const capped = Math.max(110, Math.min(Math.floor(space), Math.floor(vv.height * 0.9)));
        el.style.maxHeight = capped + 'px';
      }
    }

    function applyKeyboardInset() {
      const vv = window.visualViewport;
      const root = document.documentElement;
      if (!vv || typeof vv.height !== 'number') {
        root.classList.remove('kbd-open');
        root.style.removeProperty('--kbd-h');
        applySearchListCaps(false);
        return;
      }
      const kbdH = Math.max(0, Math.round(window.innerHeight - vv.height - (vv.offsetTop || 0)));
      root.style.setProperty('--kbd-h', kbdH + 'px');
      const isOpen = kbdH > 100;
      root.classList.toggle('kbd-open', isOpen);
      applySearchListCaps(isOpen);
    }

    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', applyKeyboardInset);
      window.visualViewport.addEventListener('scroll', applyKeyboardInset);
    }
    window.addEventListener('resize', applyKeyboardInset);
    window.addEventListener('orientationchange', () => setTimeout(applyKeyboardInset, 80));
    ['driveSearchInput', 'offlinePickerSearchInput'].forEach((id) => {
      const el = document.getElementById(id);
      el?.addEventListener('focus', () => {
        setTimeout(applyKeyboardInset, 60);
        setTimeout(applyKeyboardInset, 280);
      });
      el?.addEventListener('blur', () => setTimeout(applyKeyboardInset, 60));
    });
    applyKeyboardInset();

    // ===== PWA AUTOMATIC INSTALL PROMPT (iPad Safari + Chrome/Edge/Android) =====
    let deferredInstallPrompt = null;
    function isRunningStandalonePwa() {
      return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    }

    function initInstallAppPrompt() {
      if (DISABLE_UPDATE_AND_INSTALL_NUDGES) return;
      const btn = document.getElementById('installAppBtn');
      const banner = document.getElementById('installAppBanner');
      const goBtn = document.getElementById('installBannerGoBtn');
      const dismissBtn = document.getElementById('installBannerDismissBtn');
      const iosModal = document.getElementById('iosInstallBackdrop');
      const closeIos = () => iosModal?.classList.remove('open');
      document.getElementById('iosInstallCloseBtn')?.addEventListener('click', closeIos);
      document.getElementById('iosInstallOkBtn')?.addEventListener('click', closeIos);

      if (isRunningStandalonePwa()) return;

      const showInstallUI = () => {
        if (isRunningStandalonePwa()) return;
        if (btn) btn.style.display = '';
        if (banner && !sessionStorage.getItem('soulciety_install_dismissed')) {
          banner.classList.add('show');
        }
      };

      const triggerInstall = async () => {
        if (deferredInstallPrompt) {
          deferredInstallPrompt.prompt();
          try {
            const choice = await deferredInstallPrompt.userChoice;
            if (choice?.outcome === 'accepted') {
              if (banner) banner.classList.remove('show');
              if (btn) btn.style.display = 'none';
            }
          } catch (_) {}
          deferredInstallPrompt = null;
        } else {
          // iPad / iPhone Safari or browsers without beforeinstallprompt: show clear visual guide
          iosModal?.classList.add('open');
        }
      };

      window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();
        deferredInstallPrompt = e;
        showInstallUI();
      });

      window.addEventListener('appinstalled', () => {
        deferredInstallPrompt = null;
        if (banner) banner.classList.remove('show');
        if (btn) btn.style.display = 'none';
        notify('ติดตั้ง STAGE CONSOLE เรียบร้อย ✓');
      });

      btn?.addEventListener('click', triggerInstall);
      goBtn?.addEventListener('click', triggerInstall);
      dismissBtn?.addEventListener('click', () => {
        banner?.classList.remove('show');
        try { sessionStorage.setItem('soulciety_install_dismissed', '1'); } catch (_) {}
      });

      // Automatically surface install recommendation on non-standalone devices (especially iPad Safari)
      setTimeout(showInstallUI, 1200);
    }

    // ===== GOOGLE DRIVE USER-LINK DATA TRACK SYNC & ORGANIZED OFFLINE LIBRARY =====
    const DRIVE_SYNC_API = 'https://soulciety-drive-sync.krumum-piano.workers.dev';
    const VALID_DRIVE_ID_RE = /^[a-zA-Z0-9_-]{10,80}$/;

    function parseDriveFolderIdFromInput(rawInput) {
      const text = String(rawInput || '').trim();
      if (!text) return '';
      // Match /folders/<ID> (supports /drive/folders/, /drive/u/0/folders/, /drive/mobile/folders/)
      const folderMatch = text.match(/\/folders\/([a-zA-Z0-9_-]{10,80})/);
      if (folderMatch) return folderMatch[1];
      // Match ?id=<ID> or &id=<ID> (e.g. open?id= or embeddedfolderview?id=)
      try {
        const u = new URL(text);
        const idParam = (u.searchParams.get('id') || '').trim();
        if (VALID_DRIVE_ID_RE.test(idParam)) return idParam;
        return '';
      } catch (_) {}
      const idFallback = text.match(/[?&]id=([a-zA-Z0-9_-]{10,80})/);
      if (idFallback) return idFallback[1];
      // Accept raw Google Drive Folder ID (typically 25–44 chars; require >= 15 chars to reject casual words)
      if (/^[a-zA-Z0-9_-]{15,80}$/.test(text)) return text;
      return '';
    }

    function formatByteSize(bytes) {
      const b = Number(bytes) || 0;
      if (b <= 0) return '0 MB';
      if (b < 1024 * 1024) return `${(b / 1024).toFixed(0)} KB`;
      if (b < 1024 * 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(1)} MB`;
      return `${(b / (1024 * 1024 * 1024)).toFixed(2)} GB`;
    }

    async function requestPersistentOfflineStorage() {
      try {
        if (navigator.storage && typeof navigator.storage.persist === 'function') {
          const already = navigator.storage.persisted ? await navigator.storage.persisted() : false;
          if (!already) await navigator.storage.persist();
        }
      } catch (_) {}
    }

    const driveState = {
      folderUrl: '',
      folderId: '',
      files: [],
      cachedIds: new Set(),
      cachedSizeById: new Map(),
      orphanDriveIds: [],
      downloadingIds: new Set(),
      filterMode: 'all', // 'all' | 'offline' | 'cloud'
      syncing: false,
      autoCacheEnabled: true,
      bgRunning: false,
      manualDownloadActive: false,
      quotaHit: false,
      lastSyncedAt: null
    };

    async function refreshDriveCachedIdSet() {
      try {
        const metas = await getAllSongsMetaFromDB();
        const nextIds = new Set();
        const nextSizes = new Map();
        const currentFolderFileIds = new Set(driveState.files.map((f) => `gdrive_${f.id}`));
        const orphans = [];
        for (const m of metas) {
          if (!m || !m.hasAudio) continue;
          if (String(m.id).startsWith('gdrive_')) {
            nextIds.add(m.id);
            nextSizes.set(m.id, m.fileSizeBytes || 0);
            if (driveState.files.length > 0 && !currentFolderFileIds.has(m.id)) {
              orphans.push(m.id);
            }
          }
        }
        driveState.cachedIds = nextIds;
        driveState.cachedSizeById = nextSizes;
        driveState.orphanDriveIds = orphans;
      } catch (_) {}
    }

    function updateDriveProgressUI(active, label = '', done = 0, total = 0) {
      const wrap = document.getElementById('driveSyncProgressWrap');
      const lblEl = document.getElementById('driveSyncProgressLabel');
      const pctEl = document.getElementById('driveSyncProgressPct');
      const barEl = document.getElementById('driveSyncProgressBar');
      if (!wrap) return;
      if (!active || total <= 0) {
        wrap.style.display = 'none';
        return;
      }
      const pct = Math.max(0, Math.min(100, Math.round((done / total) * 100)));
      wrap.style.display = 'flex';
      if (lblEl) lblEl.textContent = label || `กำลังจัดเก็บออฟไลน์ (${done}/${total})`;
      if (pctEl) pctEl.textContent = `${done}/${total} (${pct}%)`;
      if (barEl) barEl.style.transform = `scaleX(${pct / 100})`;
    }

    function updateDriveBadges() {
      const cntEl = document.getElementById('driveCountLabel');
      const badgeEl = document.getElementById('driveOfflineBadge');
      const storageEl = document.getElementById('driveStorageBadge');
      const metaEl = document.getElementById('driveFolderMetaText');
      const orphanBtn = document.getElementById('driveCleanOrphansBtn');
      const total = driveState.files.length;
      let cachedCount = 0;
      let folderBytes = 0;
      for (const f of driveState.files) {
        const sid = `gdrive_${f.id}`;
        if (driveState.cachedIds.has(sid)) {
          cachedCount++;
          folderBytes += driveState.cachedSizeById.get(sid) || 0;
        }
      }
      if (cntEl) cntEl.textContent = String(total);
      if (badgeEl) {
        badgeEl.textContent = `OFFLINE ${cachedCount}/${total}`;
        badgeEl.classList.toggle('data', total > 0 && cachedCount === total);
      }
      if (storageEl) {
        let totalDriveBytes = 0;
        driveState.cachedSizeById.forEach((sz) => { totalDriveBytes += sz; });
        storageEl.textContent = formatByteSize(folderBytes || totalDriveBytes);
      }
      if (orphanBtn) {
        const nOrphan = driveState.orphanDriveIds.length;
        orphanBtn.style.display = nOrphan > 0 ? '' : 'none';
        if (nOrphan > 0) orphanBtn.textContent = `ล้างไฟล์เก่า (${nOrphan})`;
      }
      if (metaEl) {
        if (!driveState.folderId) {
          metaEl.textContent = 'ยังไม่ได้ใส่ลิ้งก์ Google Drive — วางลิ้งก์โฟลเดอร์ด้านบนแล้วกด "บันทึก & ซิงก์" (ตั้งค่าแชร์: ทุกคนที่มีลิ้งก์ดูได้)';
        } else {
          const syncTime = driveState.lastSyncedAt
            ? `ซิงก์ล่าสุด ${new Date(driveState.lastSyncedAt).toLocaleString('th-TH', { hour12: false })}`
            : 'พร้อมซิงก์';
          const netTxt = navigator.onLine ? 'ออนไลน์' : 'โหมดออฟไลน์ (เล่นเพลงที่เก็บไว้ได้ทันที)';
          metaEl.textContent = `โฟลเดอร์: ${driveState.folderId.slice(0, 12)}… · ${syncTime} · ${netTxt}`;
        }
      }
    }

    // ===== OFFLINE SONG PICKER MODAL (FRONT PAGE QUEUE) =====
    let cachedOfflineSongsSnapshot = [];

    // ===== LIBRARY PREVIEW (mono, CLICK side only) =====
    // Plays music+click summed to mono through the click output only, so the operator can check
    // the track in their in-ear monitor without anything going to the PA.
    let deckPreviewSrc = null;
    let deckPreviewGain = null;
    let deckPreviewSongId = null;
    let deckPreviewLoadingId = null;
    let deckPreviewTimer = null;
    let deckPreviewCache = { id: null, buf: null };

    function stopDeckPreview() {
      if (deckPreviewTimer) { clearTimeout(deckPreviewTimer); deckPreviewTimer = null; }
      const src = deckPreviewSrc;
      const gain = deckPreviewGain;
      deckPreviewSrc = null;
      deckPreviewGain = null;
      deckPreviewSongId = null;
      deckPreviewLoadingId = null;
      if (src) {
        try { src.onended = null; } catch (_) {}
        try { src.stop(); } catch (_) {}
        try { src.disconnect(); } catch (_) {}
      }
      if (gain) { try { gain.disconnect(); } catch (_) {} }
    }

    function clearDeckPreviewCache() {
      stopDeckPreview();
      deckPreviewCache = { id: null, buf: null };
    }

    async function toggleDeckPreview(song) {
      if (!song || !song.id) return;
      if (deckPreviewSongId === song.id && !deckPreviewLoadingId) {
        stopDeckPreview();
        renderOfflinePickerList();
        return;
      }
      stopDeckPreview();
      deckPreviewLoadingId = song.id;
      renderOfflinePickerList();
      try {
        await initAudioGraph();
        await ensureAudioRunning();
        if (!audioCtx) throw new Error('no-audio-context');
        if (deckPreviewLoadingId !== song.id) return;
        const full = await getSongByIdFromDB(song.id);
        if (!full || !full.audioData) throw new Error('no-audio-data');
        if (deckPreviewLoadingId !== song.id) return;
        let buf = (deckPreviewCache.id === song.id) ? deckPreviewCache.buf : null;
        if (!buf) {
          buf = await decodeAudio(audioCtx, full.audioData.slice(0));
          deckPreviewCache = { id: song.id, buf };
        }
        if (deckPreviewLoadingId !== song.id) return;
        const clickNode = getDataClickNode();
        if (!clickNode) throw new Error('no-click-bus');
        const startSec = Math.max(0, Math.min(Math.max(0, buf.duration - 0.6), Number(full.trimStartSec) || 0));
        const dur = Math.max(1, Math.min(12, buf.duration - startSec));
        const src = audioCtx.createBufferSource();
        src.buffer = buf;
        const gain = audioCtx.createGain();
        // The click-side gain node is already MONO (channelCount=1, explicit) → L+R downmix.
        gain.gain.value = 0.8;
        src.connect(gain);
        gain.connect(clickNode);
        const t0 = audioCtx.currentTime + 0.02;
        gain.gain.setValueAtTime(0.8, t0);
        gain.gain.setValueAtTime(0.8, t0 + Math.max(0.1, dur - 0.5));
        gain.gain.linearRampToValueAtTime(0.0001, t0 + dur);
        src.onended = () => {
          if (deckPreviewSrc === src) {
            deckPreviewSrc = null; deckPreviewGain = null; deckPreviewSongId = null; deckPreviewLoadingId = null;
            if (document.getElementById('offlinePickerBackdrop')?.classList.contains('open')) renderOfflinePickerList();
          }
        };
        src.start(t0, startSec, dur);
        deckPreviewSrc = src;
        deckPreviewGain = gain;
        deckPreviewSongId = song.id;
        deckPreviewLoadingId = null;
        if (deckPreviewTimer) clearTimeout(deckPreviewTimer);
        deckPreviewTimer = setTimeout(() => {
          deckPreviewTimer = null;
          if (deckPreviewSongId === song.id) {
            stopDeckPreview();
            if (document.getElementById('offlinePickerBackdrop')?.classList.contains('open')) renderOfflinePickerList();
          }
        }, (dur + 0.2) * 1000);
        renderOfflinePickerList();
        notify('🎧 พรีวิวฝั่งคลิก (โมโน = เพลง+คลิก) 12 วิ — PA ไม่ดัง', 3200);
      } catch (_) {
        if (deckPreviewLoadingId === song.id) {
          deckPreviewLoadingId = null;
          deckPreviewSongId = null;
          renderOfflinePickerList();
          notify('พรีวิวไม่ได้ — ไฟล์นี้อาจเสียหรือยังโหลดไม่ครบ', 4000);
        }
      }
    }

    async function loadAllOfflineSongsMeta() {
      try {
        const all = await getAllSongsMetaFromDB();
        cachedOfflineSongsSnapshot = all
          .filter((s) => s && s.hasAudio)
          .map((s) => ({
            id: s.id,
            source: s.source || (String(s.id || '').startsWith('gdrive_') ? 'gdrive' : 'local'),
            driveFolderId: s.driveFolderId || null,
            fileSizeBytes: s.fileSizeBytes || 0,
            title: s.title || (s.fileName || '').replace(/\.[^/.]+$/, '') || 'Untitled',
            fileName: s.fileName || '',
            songBpm: s.songBpm || 120
          }))
          .sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' }));
      } catch (_) {
        cachedOfflineSongsSnapshot = [];
      }
      const btnCnt = document.getElementById('offlineSongCountBtn');
      if (btnCnt) btnCnt.textContent = String(cachedOfflineSongsSnapshot.length);
      return cachedOfflineSongsSnapshot;
    }

    function refreshOfflineSongCountButton() {
      loadAllOfflineSongsMeta().then(() => {
        const bd = document.getElementById('offlinePickerBackdrop');
        if (bd && bd.classList.contains('open')) renderOfflinePickerList();
      }).catch(() => {});
    }

    const queueAddLocks = new Map();
    async function ensureSongInQueue(song) {
      const existingIdx = state.setlistItems.findIndex((i) => i.songId === song.id);
      if (existingIdx >= 0) return existingIdx;
      if (queueAddLocks.has(song.id)) return queueAddLocks.get(song.id);
      const task = (async () => {
        try {
          const againIdx = state.setlistItems.findIndex((i) => i.songId === song.id);
          if (againIdx >= 0) return againIdx;
          const nextOrder = state.setlistItems.reduce((m, i) => Math.max(m, Number(i.order) || 0), -1) + 1;
          await addSetlistItemToDB({
            queueId: `q_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            songId: song.id,
            title: song.title,
            songBpm: song.songBpm || 120,
            pitchSemitones: song.pitchSemitones || 0,
            dataGainL: song.dataGainL ?? 1.0,
            dataGainR: song.dataGainR ?? 1.0,
            order: nextOrder
          });
          state.setlistItems = await getAllSetlistItemsFromDB();
          renderSetlistQueueList();
          return state.setlistItems.findIndex((i) => i.songId === song.id);
        } finally {
          queueAddLocks.delete(song.id);
        }
      })();
      queueAddLocks.set(song.id, task);
      return task;
    }

    // ---- On-device library management (v1.2.16) --------------------------------------------
    // Removing a song only drops the app's own copy (IndexedDB 'songs' + its queue entry).
    // The original audio file on disk / on the Drive folder is NEVER touched.
    async function deleteLibrarySong(song) {
      if (!song || !song.id) return;
      if (state.currentSongId === song.id) {
        return notify('เพลงนี้โหลดอยู่ในเดค — เลือกเพลงอื่นก่อนแล้วค่อยลบ', 3800);
      }
      try {
        if (deckPreviewSongId === song.id) stopDeckPreview();
        await deleteSongFromDB(song.id);
        cachedOfflineSongsSnapshot = cachedOfflineSongsSnapshot.filter((s) => s.id !== song.id);
        state.setlistItems = await getAllSetlistItemsFromDB();
        renderSetlistQueueList();
        try { await refreshDriveCachedIdSet(); } catch (_) {}
        renderOfflinePickerList();
        refreshOfflineSongCountButton();
        notify(`ลบ "${song.title}" ออกจากคลังในเครื่องแล้ว ✓ (ไฟล์ต้นฉบับไม่ถูกแตะ)`, 3200);
      } catch (err) {
        notify('ลบไม่สำเร็จ: ' + (err && err.message ? err.message : err), 4200);
      }
    }

    async function purgeOfflineLibrary() {
      if (state.isDataPlaying) return notify('หยุดเล่นเพลงก่อนลบคลังครับ', 3500);
      const keepId = state.currentSongId;
      const targets = cachedOfflineSongsSnapshot.filter((s) => s.id !== keepId);
      if (!targets.length) return notify('ไม่มีเพลงให้ลบ (เหลือเพลงที่โหลดอยู่ในเดค)', 3500);
      let n = 0;
      for (const s of targets) {
        try { await deleteSongFromDB(s.id); n++; } catch (_) {}
      }
      state.setlistItems = await getAllSetlistItemsFromDB();
      renderSetlistQueueList();
      try { await refreshDriveCachedIdSet(); } catch (_) {}
      await loadAllOfflineSongsMeta();
      renderOfflinePickerList();
      notify(`ลบออกจากคลังในเครื่อง ${n} เพลง — ไฟล์ต้นฉบับยังอยู่ครบ กด "+ นำเข้าไฟล์" เพื่อนำชุดใหม่เข้าได้เลย`, 5200);
    }

    function renderOfflinePickerList() {
      const listEl = document.getElementById('offlinePickerList');
      const badgeEl = document.getElementById('offlinePickerCountBadge');
      if (!listEl) return;
      const q = (document.getElementById('offlinePickerSearchInput')?.value || '').trim().toLowerCase();
      const all = cachedOfflineSongsSnapshot;
      if (badgeEl) badgeEl.textContent = `${all.length} เพลงพร้อมเล่น`;
      listEl.innerHTML = '';

      if (!all.length) {
        const empty = document.createElement('div');
        empty.className = 'dim-txt';
        empty.style.padding = '12px';
        empty.style.textAlign = 'center';
        empty.textContent = 'ยังไม่มีเพลงออฟไลน์ในเครื่อง — กด "+ นำเข้าไฟล์" ด้านบนเพื่อเลือกเพลงจาก Files / iCloud Drive ของ iPad หรือซิงก์จาก Google Drive ในแท็บ SETUP';
        listEl.appendChild(empty);
        return;
      }

      const filtered = q
        ? all.filter((s) => s.title.toLowerCase().includes(q) || s.fileName.toLowerCase().includes(q) || String(s.songBpm).includes(q))
        : all;

      if (!filtered.length) {
        const none = document.createElement('div');
        none.className = 'dim-txt';
        none.style.padding = '10px';
        none.textContent = `ไม่พบเพลงออฟไลน์ที่ตรงกับ "${q}"`;
        listEl.appendChild(none);
        return;
      }

      const queuedIds = new Set(state.setlistItems.map((i) => i.songId));
      const slice = filtered.slice(0, 200);
      slice.forEach((song) => {
        const inQueue = queuedIds.has(song.id);
        const row = document.createElement('div');
        row.className = 'drive-row offline-ready';

        const meta = document.createElement('div');
        meta.className = 'drive-row-meta';
        const titleEl = document.createElement('div');
        titleEl.className = 'drive-row-title';
        titleEl.textContent = song.title;

        const sub = document.createElement('div');
        sub.className = 'drive-row-sub';
        const bpmEl = document.createElement('span');
        bpmEl.textContent = `${song.songBpm} BPM`;
        const srcEl = document.createElement('span');
        srcEl.textContent = song.source === 'gdrive' ? '☁ DRIVE' : '📁 LOCAL';
        const szEl = document.createElement('span');
        if (song.fileSizeBytes > 0) szEl.textContent = formatByteSize(song.fileSizeBytes);
        const okEl = document.createElement('span');
        okEl.style.color = '#4ade80';
        okEl.style.fontWeight = '700';
        okEl.textContent = inQueue ? '✓ IN QUEUE' : '✓ OFFLINE';
        sub.append(bpmEl, srcEl);
        if (song.fileSizeBytes > 0) sub.append(szEl);
        sub.append(okEl);
        meta.append(titleEl, sub);

        const btns = document.createElement('div');
        btns.style.display = 'flex';
        btns.style.gap = '4px';
        btns.style.flexShrink = '0';

        const prevBtn = document.createElement('button');
        prevBtn.className = 'btn-sm';
        prevBtn.style.minWidth = '38px';
        prevBtn.title = 'พรีวิวฝั่งคลิก (โมโน: เพลง + คลิก) — ไม่ออก PA';
        prevBtn.textContent = deckPreviewLoadingId === song.id ? '⏳' : (deckPreviewSongId === song.id ? '⏹' : '🎧');
        prevBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          toggleDeckPreview(song);
        });

        const addBtn = document.createElement('button');
        addBtn.className = 'btn-sm btn-on';
        addBtn.textContent = '+ คิว';
        addBtn.addEventListener('click', async () => {
          const qIdx = await ensureSongInQueue(song);
          if (!state.dataBuffer && !state.isDataPlaying && qIdx >= 0) {
            await recallSongById(song.id, qIdx, false);
          }
          renderOfflinePickerList();
          notify(`เพิ่ม "${song.title}" เข้าคิวแล้ว ✓`);
        });

        const loadBtn = document.createElement('button');
        loadBtn.className = 'btn-sm btn-go';
        loadBtn.textContent = '▶ โหลด';
        loadBtn.addEventListener('click', async () => {
          haltDataPlaybackForLoad();
          const qIdx = await ensureSongInQueue(song);
          await recallSongById(song.id, qIdx, false);
          document.getElementById('offlinePickerBackdrop')?.classList.remove('open');
          notify(`โหลด "${song.title}" ลงคิวและแสดง Waveform แล้ว ✓`);
        });

        // Two-tap delete: first tap arms the button for 3 s, second tap removes the song.
        const delBtn = document.createElement('button');
        delBtn.className = 'btn-sm btn-panic';
        delBtn.style.minWidth = '38px';
        delBtn.title = 'ลบเพลงนี้ออกจากคลังในเครื่อง (ไฟล์ต้นฉบับไม่ถูกลบ)';
        delBtn.textContent = '🗑';
        delBtn.addEventListener('click', async (e) => {
          e.stopPropagation();
          if (delBtn.dataset.armed !== '1') {
            delBtn.dataset.armed = '1';
            delBtn.textContent = 'แน่ใจ?';
            clearTimeout(delBtn._armTimer);
            delBtn._armTimer = setTimeout(() => { delBtn.dataset.armed = '0'; delBtn.textContent = '🗑'; }, 3000);
            return;
          }
          clearTimeout(delBtn._armTimer);
          delBtn.disabled = true;
          try { await deleteLibrarySong(song); } finally {
            // On success the list is re-rendered (button is detached); on a guarded no-op the
            // button stays in place and must be re-enabled.
            delBtn.disabled = false;
            delBtn.dataset.armed = '0';
            delBtn.textContent = '🗑';
          }
        });

        btns.append(prevBtn, addBtn, loadBtn, delBtn);
        row.append(meta, btns);
        listEl.appendChild(row);
      });

      if (filtered.length > 200) {
        const more = document.createElement('div');
        more.className = 'dim-txt';
        more.style.padding = '6px';
        more.style.textAlign = 'center';
        more.textContent = `แสดง 200 จาก ${filtered.length} เพลง — พิมพ์ค้นหาด้านบนเพื่อกรอง`;
        listEl.appendChild(more);
      }
    }

    function initOfflineSongPicker() {
      const bd = document.getElementById('offlinePickerBackdrop');
      const openBtn = document.getElementById('openOfflinePickerBtn');
      const closeBtn = document.getElementById('offlinePickerCloseBtn');
      const searchEl = document.getElementById('offlinePickerSearchInput');
      openBtn?.addEventListener('click', async () => {
        perfBegin('lib');
        await loadAllOfflineSongsMeta();
        perfLap('lib', 'meta');
        if (searchEl) searchEl.value = '';
        renderOfflinePickerList();
        perfLap('lib', 'render');
        bd?.classList.add('open');
        setTimeout(() => searchEl?.focus(), 40);
        perfEnd('lib', { songs: cachedOfflineSongsSnapshot.length });
      });
      closeBtn?.addEventListener('click', () => { bd?.classList.remove('open'); clearDeckPreviewCache(); });
      document.getElementById('offlinePickerImportBtn')?.addEventListener('click', () => {
        const inp = document.getElementById('quickAddQueueInput');
        if (!inp) return;
        inp.value = '';
        inp.click();
      });

      // Whole-library purge, two-tap armed so a stray tap on stage cannot wipe the library.
      const purgeBtn = document.getElementById('offlinePickerPurgeBtn');
      purgeBtn?.addEventListener('click', async () => {
        const total = cachedOfflineSongsSnapshot.length;
        if (!total) return notify('คลังว่างอยู่แล้ว', 2500);
        if (purgeBtn.dataset.armed !== '1') {
          purgeBtn.dataset.armed = '1';
          purgeBtn.textContent = `แน่ใจ? ลบ ${total} เพลง`;
          clearTimeout(purgeBtn._armTimer);
          purgeBtn._armTimer = setTimeout(() => {
            purgeBtn.dataset.armed = '0';
            purgeBtn.textContent = '🗑 ลบทั้งคลัง';
          }, 4000);
          return;
        }
        clearTimeout(purgeBtn._armTimer);
        purgeBtn.dataset.armed = '0';
        purgeBtn.textContent = '🗑 ลบทั้งคลัง';
        purgeBtn.disabled = true;
        try { await purgeOfflineLibrary(); } finally { purgeBtn.disabled = false; }
      });
      bd?.addEventListener('click', (e) => { if (e.target === bd) { bd.classList.remove('open'); clearDeckPreviewCache(); } });
      searchEl?.addEventListener('input', () => renderOfflinePickerList());
      refreshOfflineSongCountButton();
    }

    async function downloadDriveFileToDB(item, silent = false) {
      const songId = `gdrive_${item.id}`;
      // Dedup synchronously: share any in-flight download for the same Drive file so two rapid
      // concurrent calls never start a duplicate download (the previous check ran after an await).
      if (driveState.downloadingPromises && driveState.downloadingPromises.has(item.id)) {
        return driveState.downloadingPromises.get(item.id);
      }
      if (!driveState.downloadingPromises) driveState.downloadingPromises = new Map();
      driveState.downloadingIds.add(item.id);
      if (!silent) renderDriveLibraryList();

      const task = (async () => {
      try {
        const existing = await getSongByIdFromDB(songId);
        if (existing && existing.audioData) {
          driveState.cachedIds.add(songId);
          return existing;
        }
        // Try Worker proxy first (guaranteed CORS + virus-scan bypass), fallback to direct usercontent
        let resp = null;
        try {
          resp = await fetch(`${DRIVE_SYNC_API}/download?id=${encodeURIComponent(item.id)}`);
          if (!resp.ok) resp = null;
        } catch (_) { resp = null; }
        if (!resp) {
          resp = await fetch(`https://drive.usercontent.google.com/download?id=${encodeURIComponent(item.id)}&export=download&confirm=t`);
        }
        if (!resp || !resp.ok) throw new Error(`HTTP ${resp ? resp.status : 'NET'}`);
        const ct = (resp.headers.get('content-type') || '').toLowerCase();
        if (ct.includes('text/html')) throw new Error('Drive returned HTML instead of audio');
        const expectedLen = Number(resp.headers.get('content-length') || 0);
        const raw = await resp.arrayBuffer();
        if (raw.byteLength < 2048) throw new Error('Audio payload too small');
        if (expectedLen > 0 && raw.byteLength < expectedLen * 0.98) throw new Error('Truncated audio download');

        const savedTrim = await loadSettingFromDB(`trim_by_file::${item.name}`);
        const record = {
          id: songId,
          source: 'gdrive',
          driveFolderId: driveState.folderId || null,
          driveFileId: item.id,
          fileSizeBytes: raw.byteLength,
          syncedAt: Date.now(),
          title: item.title || item.name.replace(/\.[^/.]+$/, ''),
          fileName: item.name,
          audioData: raw,
          songBpm: savedTrim?.songBpm ?? null,
          downbeatOffsetSec: savedTrim?.trimStartSec ?? null,
          trimStartSec: savedTrim?.trimStartSec ?? null,
          trimEndSec: savedTrim?.trimEndSec ?? null,
          pitchSemitones: 0,
          dataGainL: 1.0,
          dataGainR: 1.0
        };
        await requestPersistentOfflineStorage();
        await saveSongRecordToDB(record);
        driveState.cachedIds.add(songId);
        driveState.cachedSizeById.set(songId, raw.byteLength);
        updateDriveBadges();
        refreshOfflineSongCountButton();
        return record;
      } catch (err) {
        if (err && err.name === 'QuotaExceededError') {
          driveState.quotaHit = true;
          driveState.autoCacheEnabled = false;
          driveState.manualDownloadActive = false;
          const btn = document.getElementById('driveCacheAllBtn');
          if (btn) { btn.textContent = 'AUTO-CACHE: FULL'; btn.classList.remove('btn-on'); }
          notify('พื้นที่แคชบนอุปกรณ์เต็ม — เพลงที่โหลดไว้แล้วเล่นออฟไลน์ได้ปกติ', 6000);
        } else if (!silent) {
          notify(`โหลดเพลง "${item.title}" ไม่สำเร็จ (ตรวจสอบอินเทอร์เน็ต)`, 5000);
        }
        return null;
      } finally {
        driveState.downloadingIds.delete(item.id);
        driveState.downloadingPromises?.delete(item.id);
        renderDriveLibraryList();
      }
      })();
      driveState.downloadingPromises.set(item.id, task);
      return task;
    }

    async function runDriveBackgroundCache(forceManual = false) {
      if (forceManual) driveState.manualDownloadActive = true;
      if (driveState.bgRunning || driveState.quotaHit || !navigator.onLine) return;
      if (!driveState.autoCacheEnabled && !driveState.manualDownloadActive) return;
      if (!driveState.files.length) return;
      driveState.bgRunning = true;
      await requestPersistentOfflineStorage();
      const attempted = new Set();
      const dlAllBtn = document.getElementById('driveDownloadAllBtn');
      if (dlAllBtn && driveState.manualDownloadActive) dlAllBtn.textContent = '⬇ กำลังโหลด...';
      try {
        while ((driveState.autoCacheEnabled || driveState.manualDownloadActive) && !driveState.quotaHit && navigator.onLine) {
          const total = driveState.files.length;
          let cachedCount = 0;
          for (const f of driveState.files) {
            if (driveState.cachedIds.has(`gdrive_${f.id}`)) cachedCount++;
          }
          // Pick next uncached item from the latest driveState.files so newly synced items are included
          const item = driveState.files.find((f) => !driveState.cachedIds.has(`gdrive_${f.id}`) && !attempted.has(f.id));
          if (!item) {
            updateDriveProgressUI(false);
            if (driveState.manualDownloadActive) {
              notify(`จัดเก็บเพลงออฟไลน์ครบแล้ว (${cachedCount}/${total} เพลง) ✓`, 4500);
            }
            break;
          }
          updateDriveProgressUI(true, `กำลังเก็บลงเครื่อง: ${item.title}`, cachedCount, total);
          // Pause background downloading while live audio is running to guarantee zero stage stutter
          while ((state.isRunning || state.isDataPlaying) && (driveState.autoCacheEnabled || driveState.manualDownloadActive) && navigator.onLine) {
            updateDriveProgressUI(true, 'พักการดาวน์โหลดชั่วคราวขณะเล่นสด...', cachedCount, total);
            await new Promise((r) => setTimeout(r, 1500));
          }
          if ((!driveState.autoCacheEnabled && !driveState.manualDownloadActive) || driveState.quotaHit || !navigator.onLine) break;
          attempted.add(item.id);
          await downloadDriveFileToDB(item, true);
          await new Promise((r) => setTimeout(r, 200));
        }
      } finally {
        driveState.bgRunning = false;
        driveState.manualDownloadActive = false;
        updateDriveProgressUI(false);
        if (dlAllBtn) dlAllBtn.textContent = '⬇ โหลดทั้งหมด';
        await refreshDriveCachedIdSet();
        updateDriveBadges();
        renderDriveLibraryList();
      }
    }

    function renderDriveLibraryList() {
      const el = document.getElementById('driveLibraryList');
      if (!el) return;
      const q = (document.getElementById('driveSearchInput')?.value || '').trim().toLowerCase();
      el.innerHTML = '';

      if (!driveState.folderId && !driveState.files.length) {
        const empty = document.createElement('div');
        empty.className = 'dim-txt';
        empty.style.padding = '8px';
        empty.textContent = 'ยังไม่ได้ตั้งค่าลิ้งก์โฟลเดอร์ Google Drive — วางลิ้งก์ด้านบนแล้วกด "บันทึก & ซิงก์"';
        el.appendChild(empty);
        updateDriveBadges();
        return;
      }

      if (!driveState.files.length) {
        const empty = document.createElement('div');
        empty.className = 'dim-txt';
        empty.style.padding = '8px';
        empty.textContent = navigator.onLine
          ? (driveState.syncing ? 'กำลังดึงรายชื่อเพลงจาก Google Drive...' : 'กด ↻ SYNC NOW เพื่อดึงเพลงจากโฟลเดอร์ Google Drive ของคุณ')
          : 'ออฟไลน์ — ยังไม่มีรายชื่อเพลงในแคช (เชื่อมต่อเน็ตแล้วกด ↻ SYNC NOW ครั้งแรก)';
        el.appendChild(empty);
        updateDriveBadges();
        return;
      }

      let filtered = driveState.files;
      if (driveState.filterMode === 'offline') {
        filtered = filtered.filter((f) => driveState.cachedIds.has(`gdrive_${f.id}`));
      } else if (driveState.filterMode === 'cloud') {
        filtered = filtered.filter((f) => !driveState.cachedIds.has(`gdrive_${f.id}`));
      }
      if (q) {
        filtered = filtered.filter((f) => f.title.toLowerCase().includes(q) || f.name.toLowerCase().includes(q));
      }

      const MAX_VISIBLE = 150;
      const slice = filtered.slice(0, MAX_VISIBLE);

      if (!slice.length) {
        const none = document.createElement('div');
        none.className = 'dim-txt';
        none.style.padding = '8px';
        none.textContent = q
          ? `ไม่พบเพลงที่ตรงกับ "${q}"`
          : (driveState.filterMode === 'offline' ? 'ยังไม่มีเพลงที่โหลดออฟไลน์ไว้' : 'โหลดครบทุกเพลงแล้ว ✓');
        el.appendChild(none);
        updateDriveBadges();
        return;
      }

      slice.forEach((item) => {
        const songId = `gdrive_${item.id}`;
        const isCached = driveState.cachedIds.has(songId);
        const isDl = driveState.downloadingIds.has(item.id);
        const szBytes = driveState.cachedSizeById.get(songId) || 0;

        const row = document.createElement('div');
        row.className = `drive-row ${isCached ? 'offline-ready' : ''}`;

        const meta = document.createElement('div');
        meta.className = 'drive-row-meta';
        const titleEl = document.createElement('div');
        titleEl.className = 'drive-row-title';
        titleEl.textContent = item.title;

        const sub = document.createElement('div');
        sub.className = 'drive-row-sub';
        // BPM is never read from the filename — it is detected from the metronome click when the track is loaded.
        const st = document.createElement('span');
        st.style.fontWeight = '700';
        if (isDl) { st.style.color = '#fbbf24'; st.textContent = '⬇ LOADING...'; }
        else if (isCached) { st.style.color = '#4ade80'; st.textContent = szBytes > 0 ? `✓ OFFLINE (${formatByteSize(szBytes)})` : '✓ OFFLINE'; }
        else { st.style.color = '#7aa3f0'; st.textContent = '☁ DRIVE'; }
        sub.appendChild(st);
        meta.append(titleEl, sub);

        const btns = document.createElement('div');
        btns.style.display = 'flex';
        btns.style.gap = '4px';
        btns.style.flexShrink = '0';

        const loadBtn = document.createElement('button');
        loadBtn.className = 'btn-sm btn-go guard';
        loadBtn.textContent = '▶';
        loadBtn.title = 'Load track to deck';
        loadBtn.addEventListener('click', async () => {
          const rec = await downloadDriveFileToDB(item, false);
          if (!rec) return;
          haltDataPlaybackForLoad();
          const qIdx = await ensureSongInQueue(rec);
          await recallSongById(rec.id, qIdx, false);
          notify(`โหลด "${rec.title}" ลงคิวพร้อมเล่น ✓`);
        });

        const addQBtn = document.createElement('button');
        addQBtn.className = 'btn-sm btn-on guard';
        addQBtn.textContent = '+Q';
        addQBtn.title = 'Add to Queue';
        addQBtn.addEventListener('click', async () => {
          const rec = await downloadDriveFileToDB(item, false);
          if (!rec) return;
          const alreadyInQueue = state.setlistItems.some((i) => i.songId === rec.id);
          await ensureSongInQueue(rec);
          notify(alreadyInQueue ? `"${rec.title}" อยู่ในคิวแล้ว` : `เพิ่ม "${rec.title}" เข้าคิวแล้ว ✓`);
        });

        btns.append(loadBtn, addQBtn);

        if (isCached) {
          const delBtn = document.createElement('button');
          delBtn.className = 'btn-sm btn-panic guard';
          delBtn.textContent = '🗑';
          delBtn.title = 'ลบแคชออฟไลน์ของเพลงนี้';
          delBtn.addEventListener('click', async () => {
            try { await deleteSongFromDB(songId); } catch (_) {}
            driveState.cachedIds.delete(songId);
            driveState.cachedSizeById.delete(songId);
            state.setlistItems = await getAllSetlistItemsFromDB();
            renderSetlistQueueList();
            refreshOfflineSongCountButton();
            renderDriveLibraryList();
            notify(`ลบแคชออฟไลน์ "${item.title}" แล้ว`);
          });
          btns.append(delBtn);
        }

        row.append(meta, btns);
        el.appendChild(row);
      });

      if (filtered.length > MAX_VISIBLE) {
        const more = document.createElement('div');
        more.className = 'dim-txt';
        more.style.padding = '6px';
        more.style.textAlign = 'center';
        more.textContent = `แสดง ${MAX_VISIBLE} จาก ${filtered.length} เพลง — พิมพ์ค้นหาด้านบนเพื่อกรอง`;
        el.appendChild(more);
      }
      updateDriveBadges();
      applyStageLockUI();
    }

    async function syncDriveCatalog(forceNoCache = false) {
      if (!driveState.folderId) {
        if (forceNoCache) notify('กรุณาวางลิ้งก์โฟลเดอร์ Google Drive ก่อนกดซิงก์ครับ', 4500);
        renderDriveLibraryList();
        return;
      }
      if (!navigator.onLine) return;
      // Allow a manual (forceNoCache) retry to break out of a stuck "syncing" state.
      if (driveState.syncing && !forceNoCache) return;
      driveState.syncing = true;
      const syncBtn = document.getElementById('driveSyncNowBtn');
      if (syncBtn) syncBtn.textContent = '↻ SYNCING...';
      try {
        const url = `${DRIVE_SYNC_API}/list?folderId=${encodeURIComponent(driveState.folderId)}${forceNoCache ? '&nocache=1' : ''}`;
        // 15s timeout so a slow/hung request can never leave the catalog stuck "syncing".
        const driveCtl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const driveTimer = driveCtl ? setTimeout(() => driveCtl.abort(), 15000) : null;
        let resp;
        try {
          resp = await fetch(url, driveCtl ? { signal: driveCtl.signal } : {});
        } finally {
          if (driveTimer) clearTimeout(driveTimer);
        }
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const data = await resp.json();
        if (Array.isArray(data.files)) {
          driveState.files = data.files;
          driveState.lastSyncedAt = Date.now();
          const catPayload = {
            folderId: driveState.folderId,
            folderUrl: driveState.folderUrl,
            syncedAt: driveState.lastSyncedAt,
            files: data.files
          };
          await saveSettingToDB('drive_catalog_v1', catPayload);
          try { localStorage.setItem('soulciety_drive_catalog_v1', JSON.stringify(catPayload)); } catch (_) {}
          await refreshDriveCachedIdSet();
          renderDriveLibraryList();
          if (forceNoCache) {
            notify(data.files.length
              ? `ซิงก์ Google Drive สำเร็จ: พบ ${data.files.length} เพลง ✓`
              : 'ซิงก์เสร็จแล้วแต่พบ 0 เพลง — โฟลเดอร์ต้องแชร์สาธารณะ (\'ทุกคนที่มีลิ้งก์ดูได้\') และต้องมีไฟล์เสียง (.mp3/.wav/.m4a…) อยู่', 8000);
          }
          runDriveBackgroundCache(false);
        }
      } catch (_) {
        if (forceNoCache) notify('ซิงก์ Google Drive ไม่สำเร็จ — โฟลเดอร์ต้องแชร์เป็น \'ทุกคนที่มีลิ้งก์ดูได้\' (เปิดเองใน incognito เช็คก่อนได้) และต้องใช้ลิงก์โฟลเดอร์ /folders ไม่ใช่ลิงก์ไฟล์', 8500);
      } finally {
        driveState.syncing = false;
        if (syncBtn) syncBtn.textContent = '↻ SYNC NOW';
        renderDriveLibraryList();
      }
    }

    async function initGoogleDriveLibrary() {
      const linkInput = document.getElementById('driveFolderLinkInput');
      const saveLinkBtn = document.getElementById('saveDriveLinkBtn');
      const clearLinkBtn = document.getElementById('clearDriveLinkBtn');
      const downloadAllBtn = document.getElementById('driveDownloadAllBtn');
      const cleanOrphansBtn = document.getElementById('driveCleanOrphansBtn');
      const searchEl = document.getElementById('driveSearchInput');

      searchEl?.addEventListener('input', () => renderDriveLibraryList());

      document.querySelectorAll('[data-drive-filter]').forEach((btn) => {
        btn.addEventListener('click', () => {
          driveState.filterMode = btn.dataset.driveFilter || 'all';
          document.querySelectorAll('[data-drive-filter]').forEach((b) => {
            b.classList.toggle('btn-on', b === btn);
          });
          renderDriveLibraryList();
        });
      });

      const applyAndSaveDriveLink = async () => {
        const raw = (linkInput?.value || '').trim();
        const parsedId = parseDriveFolderIdFromInput(raw);
        if (!parsedId) {
          const isFileLink = /\/file\/d\/[a-zA-Z0-9_-]{10,80}/.test(raw);
          notify(isFileLink
            ? 'ลิงก์นี้เป็นลิงก์ไฟล์ (ไฟล์เดียว) ไม่ใช่โฟลเดอร์ — ให้เปิดโฟลเดอร์นั้น แล้ว copy ลิงก์จากแถบที่อยู่ (/drive/folders/…)'
            : 'ลิ้งก์โฟลเดอร์ Google Drive ไม่ถูกต้อง — กรุณาวางลิ้งก์โฟลเดอร์ (/drive/folders/…) หรือ Folder ID', 7500);
          return;
        }
        const canonicalUrl = raw.startsWith('http') ? raw : `https://drive.google.com/drive/folders/${parsedId}`;
        const folderChanged = driveState.folderId && driveState.folderId !== parsedId;
        driveState.folderId = parsedId;
        driveState.folderUrl = canonicalUrl;
        driveState.quotaHit = false;
        if (folderChanged) {
          driveState.files = [];
          driveState.lastSyncedAt = null;
        }
        if (linkInput) linkInput.value = canonicalUrl;
        persistConsolePreferences();
        updateDriveBadges();
        if (navigator.onLine) {
          await syncDriveCatalog(true);
          // Auto-clean: when the folder link changed, delete cached songs that no
          // longer belong to the newly-synced folder (keeps the device from being
          // cluttered with old downloads). Only files not in the new folder are removed.
          if (folderChanged) {
            const nRemoved = await cleanDriveOrphans();
            if (nRemoved > 0) notify(`สลับโฟลเดอร์แล้ว: ลบไฟล์เก่าที่ไม่ตรงกับโฟลเดอร์ใหม่ (${nRemoved} ไฟล์) ✓`, 5200);
          }
        } else {
          notify('บันทึกลิ้งก์โฟลเดอร์แล้ว — ระบบจะซิงก์ให้เมื่อเชื่อมต่ออินเทอร์เน็ต ✓', 5000);
          renderDriveLibraryList();
        }
      };

      saveLinkBtn?.addEventListener('click', applyAndSaveDriveLink);
      linkInput?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); applyAndSaveDriveLink(); }
      });
      // Auto-load as soon as a valid Drive folder link is pasted/typed — no need to
      // press ไป บันทึก & ซิงก์ manually.
      let driveLinkAutoTimer = null;
      linkInput?.addEventListener('input', () => {
        clearTimeout(driveLinkAutoTimer);
        driveLinkAutoTimer = setTimeout(() => {
          const raw = (linkInput.value || '').trim();
          if (!raw) return;
          if (parseDriveFolderIdFromInput(raw)) { applyAndSaveDriveLink(); return; }
          // Give feedback instead of staying silent when the pasted link is not recognized.
          if (/drive\.google\.com|drive\.usercontent\.google/.test(raw)) {
            const isFileLink = /\/file\/d\/[a-zA-Z0-9_-]{10,80}/.test(raw);
            notify(isFileLink
              ? 'ลิงก์นี้เป็นไฟล์ (ไฟล์เดียว) ไม่ใช่โฟลเดอร์ — เปิดโฟลเดอร์ แล้ว copy ลิงก์จากแถบที่อยู่ (/drive/folders/…)'
              : 'ลิงก์ Google Drive ที่วางยังจำไม่ได้ (ควรเป็น /drive/folders/<ID>) — ลองกดปุ่ม บันทึก & ซิงก์ หรือส่ง Folder ID มาให้ผมตรวจ', 9000);
          }
        }, 700);
      });

      clearLinkBtn?.addEventListener('click', async () => {
        driveState.folderId = '';
        driveState.folderUrl = '';
        driveState.files = [];
        driveState.lastSyncedAt = null;
        driveState.manualDownloadActive = false;
        if (linkInput) linkInput.value = '';
        persistConsolePreferences();
        try { await saveSettingToDB('drive_catalog_v1', { folderId: '', folderUrl: '', syncedAt: null, files: [] }); } catch (_) {}
        try { localStorage.removeItem('soulciety_drive_catalog_v1'); } catch (_) {}
        await refreshDriveCachedIdSet();
        renderDriveLibraryList();
        notify('ล้างลิ้งก์ Google Drive แล้ว (ไฟล์ที่โหลดออฟไลน์ไว้ยังคงอยู่ในเครื่อง)');
      });

      document.getElementById('driveSyncNowBtn')?.addEventListener('click', () => {
        if (!driveState.folderId) return notify('กรุณาวางลิ้งก์โฟลเดอร์ Google Drive แล้วกด "บันทึก & ซิงก์" ก่อนครับ', 4500);
        if (!navigator.onLine) return notify('ขณะนี้ออฟไลน์ — เชื่อมต่อเน็ตเพื่อซิงก์เพลงใหม่');
        syncDriveCatalog(true);
      });

      downloadAllBtn?.addEventListener('click', async () => {
        if (!driveState.folderId) return notify('กรุณาวางลิ้งก์โฟลเดอร์ Google Drive ก่อนครับ', 4500);
        if (!navigator.onLine) return notify('ขณะนี้ออฟไลน์ — ต้องเชื่อมต่อเน็ตเพื่อดาวน์โหลดเพลงลงเครื่อง', 4500);
        driveState.quotaHit = false;
        if (!driveState.files.length) await syncDriveCatalog(true);
        runDriveBackgroundCache(true);
      });

      // Delete every cached song that is NOT in the currently-synced drive folder.
      // Shared by the manual "ล้างไฟล์เก่า" button AND the automatic cleanup that
      // runs when the user swaps the Google Drive folder link.
      const cleanDriveOrphans = async () => {
        const targets = [...driveState.orphanDriveIds];
        if (!targets.length) return 0;
        for (const sid of targets) {
          try { await deleteSongFromDB(sid); } catch (_) {}
        }
        state.setlistItems = await getAllSetlistItemsFromDB();
        renderSetlistQueueList();
        await refreshDriveCachedIdSet();
        refreshOfflineSongCountButton();
        renderDriveLibraryList();
        return targets.length;
      };
      cleanOrphansBtn?.addEventListener('click', async () => {
        const targets = [...driveState.orphanDriveIds];
        if (!targets.length) return;
        // Deleting cached audio is irreversible, so always show what will be removed first.
        let preview = '';
        try {
          const metas = await getAllSongsMetaFromDB();
          const byId = new Map(metas.map((m) => [m.id, m]));
          preview = targets.slice(0, 6).map((id) => {
            const m = byId.get(id);
            const label = (m && (m.title || m.fileName)) || id;
            return `• ${label.length > 38 ? label.slice(0, 38) + '…' : label}`;
          }).join('\n');
        } catch (_) {}
        const more = targets.length > 6 ? `\n…และอีก ${targets.length - 6} ไฟล์` : '';
        const ok = window.confirm(
          `ลบไฟล์เพลงที่โหลดไว้ออฟไลน์ ${targets.length} ไฟล์ ที่ไม่พบในโฟลเดอร์ Google Drive ปัจจุบัน?\n\n${preview}${more}\n\nไฟล์ต้นฉบับบน Drive ยังอยู่ แต่ต้องโหลดลงเครื่องใหม่ — การลบนี้ย้อนกลับไม่ได้`
        );
        if (!ok) return;
        const n = await cleanDriveOrphans();
        if (n > 0) notify(`ล้างไฟล์แคชเก่าที่ไม่ตรงกับโฟลเดอร์ปัจจุบันแล้ว (${n} ไฟล์) ✓`, 4500);
      });

      const cacheBtn = document.getElementById('driveCacheAllBtn');
      if (cacheBtn) {
        cacheBtn.classList.toggle('btn-on', driveState.autoCacheEnabled);
        cacheBtn.textContent = driveState.autoCacheEnabled ? 'AUTO-CACHE: ON' : 'AUTO-CACHE: OFF';
        cacheBtn.addEventListener('click', () => {
          driveState.quotaHit = false;
          driveState.autoCacheEnabled = !driveState.autoCacheEnabled;
          cacheBtn.classList.toggle('btn-on', driveState.autoCacheEnabled);
          cacheBtn.textContent = driveState.autoCacheEnabled ? 'AUTO-CACHE: ON' : 'AUTO-CACHE: OFF';
          persistConsolePreferences();
          if (driveState.autoCacheEnabled && driveState.folderId) runDriveBackgroundCache(false);
        });
      }

      // 1. Restore saved folder link & cached catalog immediately so offline use works 100% without internet
      let savedCat = null;
      try { savedCat = await loadSettingFromDB('drive_catalog_v1'); } catch (_) {}
      if (!savedCat) {
        try {
          const ls = localStorage.getItem('soulciety_drive_catalog_v1');
          if (ls) {
            const parsed = JSON.parse(ls);
            savedCat = Array.isArray(parsed) ? { files: parsed } : parsed;
          }
        } catch (_) {}
      }
      if (!driveState.folderId && savedCat?.folderId) {
        driveState.folderId = savedCat.folderId;
        driveState.folderUrl = savedCat.folderUrl || `https://drive.google.com/drive/folders/${savedCat.folderId}`;
      }
      if (savedCat && Array.isArray(savedCat.files) && (!savedCat.folderId || savedCat.folderId === driveState.folderId)) {
        driveState.files = savedCat.files;
        driveState.lastSyncedAt = savedCat.syncedAt || null;
      }
      if (linkInput && (driveState.folderUrl || driveState.folderId)) {
        linkInput.value = driveState.folderUrl || `https://drive.google.com/drive/folders/${driveState.folderId}`;
      }

      await refreshDriveCachedIdSet();
      refreshOfflineSongCountButton();
      renderDriveLibraryList();

      // 2. Auto-sync catalog on boot & reconnect ONLY if user has configured a folder link
      if (navigator.onLine && driveState.folderId) {
        syncDriveCatalog(false);
      }
      window.addEventListener('online', () => {
        driveState.quotaHit = false;
        updateDriveBadges();
        if (!driveState.folderId) return;
        notify(driveState.autoCacheEnabled
          ? 'เชื่อมต่ออินเทอร์เน็ตแล้ว — กำลังซิงก์และโหลดเพลงออฟไลน์อัตโนมัติ'
          : 'เชื่อมต่ออินเทอร์เน็ตแล้ว — กำลังซิงก์รายชื่อเพลง (AUTO-CACHE: OFF)');
        syncDriveCatalog(true);
      });
      window.addEventListener('offline', () => {
        updateDriveBadges();
        notify('เข้าสู่โหมดออฟไลน์ — สามารถเล่นเพลงที่เก็บไว้ในเครื่องได้ตามปกติ', 4000);
      });
    }

    // ==================== GLOBAL NATIVE-APP ANTI-TEXT-SELECT & ANTI-CALLOUT GUARDS ====================
    (() => {
      const isEditableTextTarget = (el) => {
        if (!el || el.nodeType !== 1) return false;
        const tag = el.tagName;
        if (tag === 'TEXTAREA') return true;
        if (tag === 'INPUT') {
          const t = (el.type || 'text').toLowerCase();
          return !['range', 'checkbox', 'radio', 'button', 'submit', 'file', 'reset', 'color'].includes(t);
        }
        return Boolean(el.isContentEditable);
      };
      document.addEventListener('selectstart', (e) => {
        if (!isEditableTextTarget(e.target)) e.preventDefault();
      }, { capture: true });
      document.addEventListener('contextmenu', (e) => {
        if (!isEditableTextTarget(e.target)) e.preventDefault();
      }, { capture: true });
      document.addEventListener('dragstart', (e) => {
        if (!isEditableTextTarget(e.target)) e.preventDefault();
      }, { capture: true });
      // Nuclear iPadOS Safari guard: immediately collapse any accidental text selection outside text inputs
      document.addEventListener('selectionchange', () => {
        if (isEditableTextTarget(document.activeElement)) return;
        const sel = window.getSelection ? window.getSelection() : null;
        if (sel && !sel.isCollapsed) {
          try { sel.removeAllRanges(); } catch (_) {}
        }
      });
    })();
  

/* =========================================================================
   MIXER CONSOLE · Rhythm Box (StageRhythm Pro) look & feel
   Wired to SoulCiety's existing 4-bus audio graph (DATA / METRO / PERC / SFX)
   ========================================================================= */
(function () {
  const $ = (id) => document.getElementById(id);
  const canvas = $('scEqCanvas');
  if (!$('scConsoleBank')) return;

  const BUSES = ['data', 'dataclick', 'sfx', 'sfxiem', 'perc', 'metro'];
  const EQ_TARGETS = ['data', 'dataclick', 'sfx', 'sfxiem', 'perc', 'metro', 'reverb', 'master'];
  const BUS_LABELS = { data: 'DATA', dataclick: 'CLICK', sfx: 'PAD PA', sfxiem: 'PAD IEM', perc: 'PERC', metro: 'METRO', reverb: 'REVERB', master: 'MAIN PA' };
  const BUS_FULL_LABELS = {
    data: 'DATA TRACK · MUSIC (PA)',
    dataclick: 'DATA TRACK · CLICK (IEM)',
    sfx: 'MPC PAD · PA SPEAKERS',
    sfxiem: 'MPC PAD · IN-EAR (IEM)',
    perc: 'APP LIVE · PERCUSSION (PA)',
    metro: 'APP LIVE · METRONOME (IEM)',
    reverb: 'FX RETURN · REVERB (PA)',
    master: 'MAIN OUT · MASTER EQ (PA)'
  };
  const BUS_ZONES = { data: 'data', dataclick: 'data', sfx: 'pad', sfxiem: 'pad', perc: 'perc', metro: 'metro', reverb: 'reverb', master: 'master' };
  const BAND_DEFAULTS = [
    { type: 'lowshelf',  freq: 80,   q: 0.7, gain: 0 },
    { type: 'peaking',   freq: 350,  q: 1.0, gain: 0 },
    { type: 'peaking',   freq: 2500, q: 1.0, gain: 0 },
    { type: 'highshelf', freq: 8000, q: 0.7, gain: 0 }
  ];
  const BAND_FREQ_EL = [['scEqFreq0','scEqFreqVal0'], ['scEqFreq1','scEqFreqVal1'], ['scEqFreq2','scEqFreqVal2'], ['scEqFreq3','scEqFreqVal3']];
  const BAND_GAIN_EL = [['scEqGain0','scEqGainVal0'], ['scEqGain1','scEqGainVal1'], ['scEqGain2','scEqGainVal2'], ['scEqGain3','scEqGainVal3']];
  const BAND_Q_EL    = [['scEqQ0','scEqQVal0'], ['scEqQ1','scEqQVal1'], ['scEqQ2','scEqQVal2'], ['scEqQ3','scEqQVal3']];
  const BAND_PWR     = ['scEqBandPwr0','scEqBandPwr1','scEqBandPwr2','scEqBandPwr3'];
  const BAND_RESET   = ['scEqBandReset0','scEqBandReset1','scEqBandReset2','scEqBandReset3'];
  const BAND_TYPE    = ['scEqType0','scEqType1','scEqType2','scEqType3'];

  // Stage EQ presets (ported from Rhythm Box drum-EQ) — applied to the currently-edited bus
  const STAGE_EQ_PRESETS = {
    flat: { hpfEnabled: false, hpfFreq: 30, eqBypass: false, eq: [
      { enabled: true, type: 'lowshelf',  freq: 80,    gain: 0,    q: 0.7 },
      { enabled: true, type: 'peaking',   freq: 350,   gain: 0,    q: 1.0 },
      { enabled: true, type: 'peaking',   freq: 2500,  gain: 0,    q: 1.0 },
      { enabled: true, type: 'highshelf', freq: 8000,  gain: 0,    q: 0.7 }
    ] },
    kick_punch: { hpfEnabled: true, hpfFreq: 30, eqBypass: false, eq: [
      { enabled: true, type: 'lowshelf',  freq: 65,    gain: 4.5,  q: 0.7 },
      { enabled: true, type: 'peaking',   freq: 360,   gain: -4.0, q: 1.5 },
      { enabled: true, type: 'peaking',   freq: 3400,  gain: 3.5,  q: 1.4 },
      { enabled: true, type: 'highshelf', freq: 8000,  gain: 0,    q: 0.7 }
    ] },
    snare_crack: { hpfEnabled: true, hpfFreq: 90, eqBypass: false, eq: [
      { enabled: true, type: 'lowshelf',  freq: 180,   gain: 2.0,  q: 0.7 },
      { enabled: true, type: 'peaking',   freq: 450,   gain: -2.5, q: 1.4 },
      { enabled: true, type: 'peaking',   freq: 2800,  gain: 4.5,  q: 1.3 },
      { enabled: true, type: 'highshelf', freq: 9000,  gain: 2.5,  q: 0.7 }
    ] },
    cut_mud: { hpfEnabled: true, hpfFreq: 80, eqBypass: false, eq: [
      { enabled: true, type: 'lowshelf',  freq: 80,    gain: 0,    q: 0.7 },
      { enabled: true, type: 'peaking',   freq: 380,   gain: -4.5, q: 1.5 },
      { enabled: true, type: 'peaking',   freq: 2600,  gain: 1.5,  q: 1.4 },
      { enabled: true, type: 'highshelf', freq: 8000,  gain: 1.0,  q: 0.7 }
    ] },
    cymbal_air: { hpfEnabled: true, hpfFreq: 180, eqBypass: false, eq: [
      { enabled: true, type: 'lowshelf',  freq: 120,   gain: -3.0, q: 0.7 },
      { enabled: true, type: 'peaking',   freq: 600,   gain: -2.0, q: 1.4 },
      { enabled: true, type: 'peaking',   freq: 4000,  gain: 1.0,  q: 1.4 },
      { enabled: true, type: 'highshelf', freq: 10500, gain: 4.5,  q: 0.7 }
    ] },
    warm_live: { hpfEnabled: true, hpfFreq: 35, eqBypass: false, eq: [
      { enabled: true, type: 'lowshelf',  freq: 70,    gain: 2.5,  q: 0.7 },
      { enabled: true, type: 'peaking',   freq: 350,   gain: -1.5, q: 1.4 },
      { enabled: true, type: 'peaking',   freq: 2800,  gain: 1.5,  q: 1.3 },
      { enabled: true, type: 'highshelf', freq: 10000, gain: 2.0,  q: 0.7 }
    ] }
  };

  if (!state.busPan) state.busPan = { data: 0, dataclick: 0, sfx: 0, sfxiem: 0, perc: 0, metro: 0 };

  let curBus = 'perc';
  let masterOn = true;
  let rtaOn = true;
  let _rtaTarget = 'perc'; // must match _rtaFollowBus from the very first paint
  let _rtaFollowBus = true; // true => RTA follows the channel being edited; false => always MAIN OUT
  let _rtaTapped = [];

  const fmtFreq = (f) => (f >= 1000 ? (f / 1000).toFixed(f >= 10000 ? 0 : 1) + ' kHz' : Math.round(f) + ' Hz');
  const fmtQ = (q) => Number(q || 1).toFixed(1);
  const toDb = (g) => (g <= 0.0001 ? '-inf dB' : (20 * Math.log10(g)).toFixed(1) + ' dB');
  const pct = (v) => Math.round((v || 0) * 100) + '%';
  const freqToLogSlider = (f) => {
    const clamped = Math.max(20, Math.min(20000, Number(f) || 1000));
    return Math.round((Math.log10(clamped / 20) / 3) * 1000);
  };
  const logSliderToFreq = (v) => {
    const norm = Math.max(0, Math.min(1, (Number(v) || 0) / 1000));
    const raw = 20 * Math.pow(1000, norm);
    if (raw < 100) return Math.round(raw);
    if (raw < 1000) return Math.round(raw / 5) * 5;
    if (raw < 5000) return Math.round(raw / 20) * 20;
    return Math.round(raw / 50) * 50;
  };

  function ensureBusEq(id) {
    if (!scBusEq[id]) {
      scBusEq[id] = {
        on: false,
        hpfEnabled: false, hpfFreq: 30, hpfSlope: 12,
        lpfEnabled: false, lpfFreq: 18000, lpfSlope: 12,
        bands: BAND_DEFAULTS.map((d) => ({ type: d.type, freq: d.freq, Q: d.q, gain: d.gain, enabled: true }))
      };
    } else {
      const s = scBusEq[id];
      if (typeof s.hpfEnabled !== 'boolean') s.hpfEnabled = false;
      if (!Number.isFinite(s.hpfFreq)) s.hpfFreq = 30;
      s.hpfSlope = normalizeCutSlope(s.hpfSlope);
      if (typeof s.lpfEnabled !== 'boolean') s.lpfEnabled = false;
      if (!Number.isFinite(s.lpfFreq)) s.lpfFreq = 18000;
      s.lpfSlope = normalizeCutSlope(s.lpfSlope);
    }
  }
  EQ_TARGETS.forEach(ensureBusEq);

  /* ---------------- REVERB SEND MODE (channel faders become send sliders) ---------------- */
  let _scRevSendMode = false;
  function scEnableRevReturn() {
    if (!state.revOn) {
      state.revOn = true;
      state.revMuted = false;
      try { scApplyRevAll(); } catch (_) {}
      try { syncReverbUI(); } catch (_) {}
    }
  }
  function scSyncFaderUIMode() {
    const bay = document.querySelector('.rb-mix-console');
    if (bay) bay.classList.toggle('sc-send-mode', _scRevSendMode);
    const revStrip = $('scFxReverbStrip');
    if (revStrip) revStrip.classList.toggle('send-active', _scRevSendMode);
    const rn = $('scSendModeBtn');
    if (rn) { rn.textContent = _scRevSendMode ? 'VOL' : 'SEND'; rn.classList.toggle('is-on', _scRevSendMode); }
    BUSES.forEach((id) => {
      const f = $('scCtlFader-' + id), db = $('scDb-' + id);
      if (_scRevSendMode) {
        if (id === 'dataclick' || id === 'sfxiem' || id === 'metro') {
          if (f) { f.min = '0'; f.max = '1'; f.step = '0.01'; f.value = '0'; f.disabled = true; }
          if (db) db.textContent = 'OFF';
        } else {
          if (f) { f.disabled = false; f.min = '0'; f.max = '1'; f.step = '0.01'; f.value = String(state.busRev[id] || 0); }
          if (db) db.textContent = Math.round((state.busRev[id] || 0) * 100) + '%';
        }
      } else {
        const v = scGain[id] != null ? scGain[id] : 1;
        if (f) { f.disabled = false; f.min = '0'; f.max = '2.0'; f.step = '0.01'; f.value = String(v); }
        if (db) db.textContent = scDb(v);
      }
      // Reflect the disabled state on the custom fader immediately (pointer lock + styling).
      if (f) {
        const well = f.closest('.v-fader-well');
        if (well) well.classList.toggle('is-disabled', !!f.disabled);
      }
    });
  }
  function setScSendMode(on) { _scRevSendMode = on; scSyncFaderUIMode(); }
  $('scSendModeBtn')?.addEventListener('click', () => setScSendMode(!_scRevSendMode));

  /* ---------------- Channel strip faders / mute / solo / pan ---------------- */
  function setBusLevel(id, val) {
    const v = Math.max(0, Math.min(2.0, Number(val) || 0));
    const pan = state.busPan[id] || 0;
    if (id === 'data') { state[getDataMusicStateKey()] = v; try { applyDataGains(); } catch (_) {} }
    else if (id === 'dataclick') { state[getDataClickStateKey()] = v; try { applyDataGains(); } catch (_) {} }
    else if (id === 'metro') {
      // The METRO fader is a LEVEL trim for the click side only.
      // The other side keeps whatever the user set on the L/R faders in SETUP.
      if (state.clickChannel === 'L') { state.gainL = v; state.gainR = 0; } else { state.gainR = v; state.gainL = 0; }
      try { applyClickGains(); } catch (_) {}
    }
    else if (id === 'perc') {
      // PERC is dual-mono and hard-routed (e.g. ≥1.0 on PERC R, 0.0 on the click side). Rescale
      // the existing L/R ratio instead of forcing two equal sides on every fader move.
      const curL = Math.max(0, Number(state.percGainL) || 0);
      const curR = Math.max(0, Number(state.percGainR) || 0);
      const curMax = Math.max(curL, curR);
      let ratioL = 0, ratioR = 0;
      if (curMax > 0.001) { ratioL = curL / curMax; ratioR = curR / curMax; }
      else if ((state.clickChannel === 'R')) ratioL = 1; else ratioR = 1;
      let L = v * ratioL, R = v * ratioR;
      if (pan > 0) L *= (1 - pan); else if (pan < 0) R *= (1 + pan);
      state.percGainL = Math.max(0, Math.min(2.0, L));
      state.percGainR = Math.max(0, Math.min(2.0, R));
      try { applyPercGains(); } catch (_) {}
    }
    else if (id === 'sfx') {
      state.sfxGain = v;
      try { applySfxGains(); } catch (_) {}
    }
    else if (id === 'sfxiem') {
      state.sfxIemGain = v;
      try { applySfxGains(); } catch (_) {}
    }
  }
  function applyStrip(id) {
    const ownVal = Number.isFinite(scGain[id]) ? scGain[id] : 1;
    // The fader only ever writes the channel's real level. Mute/Solo is a separate
    // post-EQ gain stage, so a muted channel no longer flattens its saved gain to 0.
    setBusLevel(id, ownVal);
    scApplyBusMuteSolo(id);
    if (!_scRevSendMode) {
      const f = $('scCtlFader-' + id);
      if (f) f.value = String(ownVal);
      const db = $('scDb-' + id);
      if (db) db.textContent = scDb(ownVal);
    }
    const strip = document.querySelector('.fader-strip[data-bus="' + id + '"]');
    if (strip) strip.classList.toggle('is-silenced', !scIsBusAudible(id));
    try { syncAllMixerSlidersUI(); } catch (_) {}
  }
  BUSES.forEach((id) => {
    const f = $('scCtlFader-' + id);
    if (f) f.value = String(scGain[id] != null ? scGain[id] : 1);
    f?.addEventListener('input', () => {
      if (_scRevSendMode) {
        if (id === 'dataclick' || id === 'sfxiem' || id === 'metro') { f.value = '0'; return; }
        state.busRev[id] = Number(f.value);
        if (!state.revOn && state.busRev[id] > 0) scEnableRevReturn();
        try { scApplyRevAll(); } catch (_) {}
        const db = $('scDb-' + id); if (db) db.textContent = Math.round(state.busRev[id] * 100) + '%';
        $('scBusRev')?.setAttribute('aria-valuenow', String(state.busRev[id]));
        try { persistConsolePreferences(); } catch (_) {}
      } else {
        scGain[id] = Number(f.value);
        applyStrip(id);
        try { persistConsolePreferences(); } catch (_) {}
        if (typeof autoSaveLoadedSongMeta === 'function') try { autoSaveLoadedSongMeta(); } catch (_) {}
      }
    });
  });
  document.querySelectorAll('[data-sc-mute]').forEach((b) => {
    b.addEventListener('click', () => {
      const id = b.dataset.scMute;
      scMute[id] = !scMute[id];
      b.classList.toggle('is-muted', scMute[id]);
      b.setAttribute('aria-pressed', String(scMute[id]));
      applyStrip(id);
      try { persistConsolePreferences(); } catch (_) {}
    });
  });
  document.querySelectorAll('[data-sc-solo]').forEach((b) => {
    b.addEventListener('click', () => {
      const id = b.dataset.scSolo;
      scSolo = (scSolo === id) ? null : id;
      document.querySelectorAll('[data-sc-solo]').forEach((x) => {
        const on = x.dataset.scSolo === scSolo;
        x.classList.toggle('is-solo', on);
        x.setAttribute('aria-pressed', String(on));
      });
      BUSES.forEach((k) => applyStrip(k));
      try { persistConsolePreferences(); } catch (_) {}
    });
  });

  /* ---------------- Bus selection (target for EQ / pan / reverb) ---------------- */
  function syncBusTarget() {
    const lbl = BUS_LABELS[curBus] || curBus;
    const t = $('scActiveTargetName'); if (t) t.textContent = lbl;
    const tg = $('scEqTargetTag'); if (tg) tg.textContent = lbl;
    const fullWrap = $('scEqActiveChannelFull');
    const fullTxt = $('scEqActiveChannelFullText');
    if (fullWrap) fullWrap.dataset.zone = BUS_ZONES[curBus] || 'perc';
    if (fullTxt) fullTxt.textContent = BUS_FULL_LABELS[curBus] || lbl;
    const sel = $('scEqBusSel'); if (sel) sel.value = curBus;
    document.querySelectorAll('[data-sc-bus]').forEach((p) => p.classList.toggle('active', p.dataset.scBus === curBus));
    document.querySelectorAll('.fader-strip[data-bus]').forEach((s) => s.classList.toggle('is-selected', s.dataset.bus === curBus));
    $('scFxReverbStrip')?.classList.toggle('is-selected', curBus === 'reverb');
    $('scMasterStrip')?.classList.toggle('is-selected', curBus === 'master');
    const pan = $('scBusPan'); if (pan) pan.value = String(state.busPan[curBus] || 0);
    const pv = $('scBusPanVal'); if (pv) pv.textContent = (state.busPan[curBus] || 0) < -0.02 ? 'L' : (state.busPan[curBus] || 0) > 0.02 ? 'R' : 'C';
    const rev = $('scBusRev'); if (rev) rev.value = String(state.busRev[curBus] || 0);
    const rv = $('scBusRevVal'); if (rv) rv.textContent = pct(state.busRev[curBus] || 0);
    loadEqUI();
    try { scEqSyncSinglePanel(); } catch (_) {} // keep the active-band panel in sync on bus change/init
  }

  // RTA follows the selected bus (ported from Rhythm Box setRtaSource). It taps the POST-EQ
  // output of the bus, so EQ moves are visible in the spectrum. MAIN OUT taps the master.
  function setRtaSource(target) {
    if (!rtaAnalyserNode) return;
    _rtaTapped.forEach((n) => { if (n) try { n.disconnect(rtaAnalyserNode); } catch (_) {} });
    _rtaTapped = [];
    try { if (mergerNode) mergerNode.disconnect(rtaAnalyserNode); } catch (_) {}
    const map = {
      data: scGetBusPostNodes('data'),
      dataclick: scGetBusPostNodes('dataclick'),
      metro: scGetBusPostNodes('metro'),
      perc: scGetBusPostNodes('perc'),
      sfx: scGetBusPostNodes('sfx'),
      sfxiem: scGetBusPostNodes('sfxiem'),
      reverb: scGetBusPostNodes('reverb'),
      master: scGetBusPostNodes('master')
    };
    const nodes = (target === 'main_all' || !map[target] || !map[target].length) ? [mergerNode] : map[target];
    nodes.forEach((n) => { if (!n) return; try { n.connect(rtaAnalyserNode); _rtaTapped.push(n); } catch (_) {} });
  }
  const switchRtaSource = (followBus) => { _rtaFollowBus = followBus; _rtaTarget = followBus ? curBus : 'main_all'; setRtaSource(_rtaTarget); syncRtaSourceBtn(); };
  function syncRtaSourceBtn() {
    const b = $('scRtaSourceBtn');
    if (!b) return;
    b.textContent = _rtaFollowBus ? 'RTA: BUS' : 'RTA: MAIN';
    b.classList.toggle('btn-eq-on', _rtaFollowBus);
    b.setAttribute('aria-pressed', String(_rtaFollowBus));
  }
  $('scRtaSourceBtn')?.addEventListener('click', () => switchRtaSource(!_rtaFollowBus));
  document.querySelectorAll('[data-sc-bus]').forEach((p) => p.addEventListener('click', () => { curBus = p.dataset.scBus; curBus = BUSES.includes(curBus) ? curBus : 'perc'; syncBusTarget(); if (_rtaFollowBus) { _rtaTarget = curBus; setRtaSource(_rtaTarget); } }));
  document.querySelectorAll('[data-sc-sel]').forEach((b) => b.addEventListener('click', () => { curBus = b.dataset.scSel; curBus = BUSES.includes(curBus) ? curBus : 'perc'; syncBusTarget(); if (_rtaFollowBus) { _rtaTarget = curBus; setRtaSource(_rtaTarget); } }));
  $('scEqBusSel')?.addEventListener('change', (e) => { curBus = e.target.value; curBus = BUSES.includes(curBus) ? curBus : 'perc'; syncBusTarget(); if (_rtaFollowBus) { _rtaTarget = curBus; setRtaSource(_rtaTarget); } });
  // FX REVERB & MAIN OUT (PA) can be selected directly to edit their 4-Band EQ + HPF/LPF.
  $('scSelectReverb')?.addEventListener('click', () => {
    curBus = 'reverb';
    syncBusTarget();
    if (_rtaFollowBus) { _rtaTarget = 'reverb'; setRtaSource('reverb'); }
  });
  $('scSelectMaster')?.addEventListener('click', () => {
    curBus = 'master';
    syncBusTarget();
    if (_rtaFollowBus) { _rtaTarget = 'master'; setRtaSource('master'); }
  });

  $('scBusPan')?.addEventListener('input', () => {
    state.busPan[curBus] = Number($('scBusPan').value);
    const pv = $('scBusPanVal'); if (pv) pv.textContent = state.busPan[curBus] < -0.02 ? 'L' : state.busPan[curBus] > 0.02 ? 'R' : 'C';
    applyStrip(curBus);
    try { persistConsolePreferences(); } catch (_) {}
  });
  $('scBusRev')?.addEventListener('input', () => {
    state.busRev[curBus] = Number($('scBusRev').value);
    // Raising a reverb send auto-enables the return so the effect is immediately audible
    // (otherwise the wet gain stays 0 while revOn is off -> "เอฟเฟกต์ไม่ออก").
    if (!state.revOn && state.busRev[curBus] > 0) {
      state.revOn = true;
      state.revMuted = false;
      try { syncReverbUI(); } catch (_) {}
    }
    const rv = $('scBusRevVal'); if (rv) rv.textContent = pct(state.busRev[curBus]);
    try { scApplyRevAll(); } catch (_) {}
    try { persistConsolePreferences(); } catch (_) {}
  });
  $('scBusRevClear')?.addEventListener('click', () => {
    state.busRev[curBus] = 0;
    const rev = $('scBusRev'); if (rev) rev.value = '0';
    const rv = $('scBusRevVal'); if (rv) rv.textContent = '0%';
    try { scApplyRevAll(); } catch (_) {}
    try { persistConsolePreferences(); } catch (_) {}
  });

  /* ---------------- EQ band UI ---------------- */
  function loadEqUI() {
    const s = scBusEq[curBus] || (scBusEq[curBus] = { on: false, bands: BAND_DEFAULTS.map((d) => ({ type: d.type, freq: d.freq, Q: d.q, gain: d.gain, enabled: true })) });
    const on = !!s.on;
    const eo = $('scEqOnBtn');
    if (eo) { eo.setAttribute('aria-pressed', String(on)); eo.textContent = on ? 'EQ: ON' : 'EQ: OFF'; eo.classList.toggle('is-on', on); eo.classList.toggle('btn-eq-on', on); }
    const hB = $('btnStageHpf'); if (hB) { hB.textContent = s.hpfEnabled ? 'HPF: ON' : 'HPF: OFF'; hB.classList.toggle('is-on', !!s.hpfEnabled); }
    const hR = $('rngStageHpfFreq'); if (hR) hR.value = String(Math.round(s.hpfFreq || 30));
    const hV = $('valStageHpfFreq'); if (hV) hV.textContent = fmtFreq(s.hpfFreq || 30);
    const hS = $('selStageHpfSlope'); if (hS) hS.value = String(normalizeCutSlope(s.hpfSlope));
    const lB = $('btnStageLpf'); if (lB) { lB.textContent = s.lpfEnabled ? 'LPF: ON' : 'LPF: OFF'; lB.classList.toggle('is-on', !!s.lpfEnabled); }
    const lR = $('rngStageLpfFreq'); if (lR) lR.value = String(Math.round(s.lpfFreq || 18000));
    const lV = $('valStageLpfFreq'); if (lV) lV.textContent = fmtFreq(s.lpfFreq || 18000);
    const lS = $('selStageLpfSlope'); if (lS) lS.value = String(normalizeCutSlope(s.lpfSlope));
    s.bands.forEach((b, i) => {
      const pwr = $(BAND_PWR[i]); if (pwr) pwr.classList.toggle('is-on', b.enabled !== false);
      const ty = $(BAND_TYPE[i]); if (ty && b.type) ty.value = b.type;
      const gl = $('scEqGain' + i); if (gl) gl.value = String(b.gain || 0);
      const gv = $('scEqGainVal' + i); if (gv) gv.textContent = (b.gain || 0).toFixed(1) + ' dB';
      const fx = $('scEqFreq' + i); if (fx) fx.value = String(freqToLogSlider(b.freq || BAND_DEFAULTS[i].freq));
      const fv = $('scEqFreqVal' + i); if (fv) fv.textContent = fmtFreq(b.freq || BAND_DEFAULTS[i].freq);
      const qq = $('scEqQ' + i); if (qq) qq.value = String(b.Q || BAND_DEFAULTS[i].q);
      const qv = $('scEqQVal' + i); if (qv) qv.textContent = fmtQ(b.Q || BAND_DEFAULTS[i].q);
    });
    drawEqCurve();
  }
  for (let i = 0; i < 4; i++) {
    $('scEqGain' + i)?.addEventListener('input', () => {
      const s = scBusEq[curBus]; if (!s) return;
      const v = Number($('scEqGain' + i).value);
      s.bands[i].gain = v; s.on = true; scEqHydrated = true;
      const gv = $('scEqGainVal' + i); if (gv) gv.textContent = v.toFixed(1) + ' dB';
      try { scApplyBusEq(curBus); } catch (_) {}
      drawEqCurve(); syncEqLed();
      try { persistConsolePreferences(); } catch (_) {}
    });
    $('scEqFreq' + i)?.addEventListener('input', () => {
      const s = scBusEq[curBus]; if (!s) return;
      const v = logSliderToFreq(Number($('scEqFreq' + i).value));
      s.bands[i].freq = v; s.on = true; scEqHydrated = true;
      const fv = $('scEqFreqVal' + i); if (fv) fv.textContent = fmtFreq(v);
      try { scApplyBusEq(curBus); } catch (_) {}
      drawEqCurve(); syncEqLed();
      try { persistConsolePreferences(); } catch (_) {}
    });
    $('scEqQ' + i)?.addEventListener('input', () => {
      const s = scBusEq[curBus]; if (!s) return;
      const v = Number($('scEqQ' + i).value);
      s.bands[i].Q = v; s.on = true; scEqHydrated = true;
      const qv = $('scEqQVal' + i); if (qv) qv.textContent = fmtQ(v);
      try { scApplyBusEq(curBus); } catch (_) {}
      drawEqCurve(); syncEqLed();
      try { persistConsolePreferences(); } catch (_) {}
    });
    $(BAND_TYPE[i])?.addEventListener('change', () => {
      const s = scBusEq[curBus]; if (!s) return;
      s.bands[i].type = $(BAND_TYPE[i]).value; s.on = true; scEqHydrated = true;
      try { scApplyBusEq(curBus); } catch (_) {}
      drawEqCurve(); syncEqLed();
      try { persistConsolePreferences(); } catch (_) {}
    });
    $(BAND_PWR[i])?.addEventListener('click', () => {
      const s = scBusEq[curBus]; if (!s) return;
      s.bands[i].enabled = (s.bands[i].enabled !== false) ? false : true; scEqHydrated = true;
      $(BAND_PWR[i]).classList.toggle('is-on', s.bands[i].enabled);
      try { scApplyBusEq(curBus); } catch (_) {}
      drawEqCurve(); syncEqLed();
      try { persistConsolePreferences(); } catch (_) {}
    });
    $(BAND_RESET[i])?.addEventListener('click', () => {
      const s = scBusEq[curBus]; if (!s) return;
      const d = BAND_DEFAULTS[i];
      s.bands[i] = { type: d.type, freq: d.freq, Q: d.q, gain: d.gain, enabled: true }; scEqHydrated = true;
      $(BAND_PWR[i]).classList.add('is-on');
      try { scApplyBusEq(curBus); } catch (_) {}
      loadEqUI(); syncEqLed();
      try { persistConsolePreferences(); } catch (_) {}
    });
  }
  $('scEqOnBtn')?.addEventListener('click', () => {
    const s = scBusEq[curBus]; if (!s) return;
    s.on = !s.on; scEqHydrated = true;
    loadEqUI(); syncEqLed();
    try { scApplyBusEq(curBus); } catch (_) {}
    try { persistConsolePreferences(); } catch (_) {}
  });
  // HPF (Low-Cut) controls
  $('btnStageHpf')?.addEventListener('click', () => {
    const s = scBusEq[curBus]; if (!s) return;
    s.hpfEnabled = !s.hpfEnabled; scEqHydrated = true;
    loadEqUI(); syncEqLed(); drawEqCurve();
    try { scApplyBusEq(curBus); } catch (_) {}
    try { persistConsolePreferences(); } catch (_) {}
  });
  $('rngStageHpfFreq')?.addEventListener('input', () => {
    const s = scBusEq[curBus]; if (!s) return;
    s.hpfFreq = parseInt($('rngStageHpfFreq').value, 10) || 30;
    s.hpfEnabled = true; scEqHydrated = true;
    const v = $('valStageHpfFreq'); if (v) v.textContent = fmtFreq(s.hpfFreq);
    const b = $('btnStageHpf'); if (b) { b.textContent = 'HPF: ON'; b.classList.add('is-on'); }
    try { scApplyBusEq(curBus); } catch (_) {}
    drawEqCurve(); syncEqLed();
    try { persistConsolePreferences(); } catch (_) {}
  });
  $('selStageHpfSlope')?.addEventListener('change', () => {
    const s = scBusEq[curBus]; if (!s) return;
    s.hpfSlope = normalizeCutSlope($('selStageHpfSlope').value);
    s.hpfEnabled = true; scEqHydrated = true;
    const b = $('btnStageHpf'); if (b) { b.textContent = 'HPF: ON'; b.classList.add('is-on'); }
    try { scApplyBusEq(curBus); } catch (_) {}
    drawEqCurve(); syncEqLed();
    try { persistConsolePreferences(); } catch (_) {}
  });
  // LPF (High-Cut) controls
  $('btnStageLpf')?.addEventListener('click', () => {
    const s = scBusEq[curBus]; if (!s) return;
    s.lpfEnabled = !s.lpfEnabled; scEqHydrated = true;
    loadEqUI(); syncEqLed(); drawEqCurve();
    try { scApplyBusEq(curBus); } catch (_) {}
    try { persistConsolePreferences(); } catch (_) {}
  });
  $('rngStageLpfFreq')?.addEventListener('input', () => {
    const s = scBusEq[curBus]; if (!s) return;
    s.lpfFreq = parseInt($('rngStageLpfFreq').value, 10) || 18000;
    s.lpfEnabled = true; scEqHydrated = true;
    const v = $('valStageLpfFreq'); if (v) v.textContent = fmtFreq(s.lpfFreq);
    const b = $('btnStageLpf'); if (b) { b.textContent = 'LPF: ON'; b.classList.add('is-on'); }
    try { scApplyBusEq(curBus); } catch (_) {}
    drawEqCurve(); syncEqLed();
    try { persistConsolePreferences(); } catch (_) {}
  });
  $('selStageLpfSlope')?.addEventListener('change', () => {
    const s = scBusEq[curBus]; if (!s) return;
    s.lpfSlope = normalizeCutSlope($('selStageLpfSlope').value);
    s.lpfEnabled = true; scEqHydrated = true;
    const b = $('btnStageLpf'); if (b) { b.textContent = 'LPF: ON'; b.classList.add('is-on'); }
    try { scApplyBusEq(curBus); } catch (_) {}
    drawEqCurve(); syncEqLed();
    try { persistConsolePreferences(); } catch (_) {}
  });
  // EQ preset
  $('selStageEqPreset')?.addEventListener('change', () => {
    const sel = $('selStageEqPreset');
    const p = STAGE_EQ_PRESETS[sel.value];
    sel.value = '';
    const s = scBusEq[curBus]; if (!s || !p) return;
    s.hpfEnabled = Boolean(p.hpfEnabled);
    s.hpfFreq = p.hpfFreq ?? 30;
    s.hpfSlope = normalizeCutSlope(p.hpfSlope ?? 12);
    s.lpfEnabled = Boolean(p.lpfEnabled);
    s.lpfFreq = p.lpfFreq ?? 18000;
    s.lpfSlope = normalizeCutSlope(p.lpfSlope ?? 12);
    s.on = !Boolean(p.eqBypass); scEqHydrated = true;
    s.bands = (p.eq || []).map((b) => ({ type: b.type || 'peaking', freq: b.freq, Q: b.q, gain: b.gain, enabled: b.enabled !== false }));
    try { scApplyBusEq(curBus); } catch (_) {}
    loadEqUI(); syncEqLed();
    try { persistConsolePreferences(); } catch (_) {}
  });
  $('scEqFlatBtn')?.addEventListener('click', () => {
    const s = scBusEq[curBus];
    if (!s) return;
    s.bands = BAND_DEFAULTS.map((d) => ({ type: d.type, freq: d.freq, Q: d.q, gain: d.gain, enabled: true }));
    s.on = false; scEqHydrated = true;
    s.hpfEnabled = false; s.hpfFreq = 30; s.hpfSlope = 12;
    s.lpfEnabled = false; s.lpfFreq = 18000; s.lpfSlope = 12;
    try { scApplyBusEq(curBus); } catch (_) {}
    loadEqUI(); syncEqLed();
    try { scEqSyncSinglePanel(); } catch (_) {}
    try { persistConsolePreferences(); } catch (_) {}
  });
  $('btnScEqFlat')?.addEventListener('click', () => $('scEqFlatBtn') && $('scEqFlatBtn').click());
  function syncEqLed() {
    EQ_TARGETS.forEach((k) => {
      const led = $('scEqLed-' + k);
      if (led) led.classList.toggle('is-active', !!(scBusEq[k] && scBusEq[k].on));
    });
  }

  /* ---------------- Click-to-type inline value editing (ported from Rhythm Box) ---------------- */
  function parseTypedFreqHz(raw) {
    const s = String(raw || '').trim().toLowerCase().replace(/hz/g, '').trim();
    if (!s) return NaN;
    if (s.endsWith('k')) { const n = parseFloat(s.slice(0, -1)); return Number.isFinite(n) ? n * 1000 : NaN; }
    const n = parseFloat(s);
    return Number.isFinite(n) ? n : NaN;
  }
  const NO_GAIN_EQ_TYPES = { highpass: 1, lowpass: 1, notch: 1 };
  const curEqCfg = () => scBusEq[curBus];
  const curEqBand = (i) => { const s = curEqCfg(); return (s && s.bands && s.bands[i]) || null; };
  function eqCommit() {
    scEqHydrated = true; // an edit is authoritative: persist the runtime curve from now on
    try { scApplyBusEq(curBus); } catch (_) {}
    drawEqCurve(); syncEqLed();
    try { persistConsolePreferences(); } catch (_) {}
  }
  function attachInlineEqEdit(el, getInitStr, onCommit) {
    if (!el) return;
    el.classList.add('eq-val-editable');
    el.title = 'คลิกเพื่อพิมพ์ตัวเลขโดยตรง (รองรับเช่น 250 หรือ 2.5k)';
    el.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (el.dataset.editing === '1') return;
      const initStr = getInitStr();
      if (initStr === null) return;
      el.dataset.editing = '1';
      const inp = document.createElement('input');
      inp.type = 'text';
      inp.inputMode = 'decimal';
      inp.className = 'eq-inline-input';
      inp.value = String(initStr);
      el.textContent = '';
      el.appendChild(inp);
      inp.focus();
      inp.select();
      let finished = false;
      const finish = (apply) => {
        if (finished) return;
        finished = true;
        delete el.dataset.editing;
        const valStr = inp.value;
        if (apply) onCommit(valStr);
        loadEqUI();
      };
      inp.addEventListener('keydown', (ke) => {
        if (ke.key === 'Enter') { ke.preventDefault(); finish(true); }
        else if (ke.key === 'Escape') { ke.preventDefault(); finish(false); }
      });
      inp.addEventListener('blur', () => finish(true));
      inp.addEventListener('click', (ce) => ce.stopPropagation());
    });
  }

  attachInlineEqEdit($('valStageHpfFreq'),
    () => Math.round((curEqCfg() || {}).hpfFreq || 30),
    (raw) => {
      const hz = parseTypedFreqHz(raw);
      if (!Number.isFinite(hz)) return;
      const s = curEqCfg(); if (!s) return;
      s.hpfFreq = Math.max(20, Math.min(500, Math.round(hz)));
      s.hpfEnabled = true;
      eqCommit();
    });

  attachInlineEqEdit($('valStageLpfFreq'),
    () => Math.round((curEqCfg() || {}).lpfFreq || 18000),
    (raw) => {
      const hz = parseTypedFreqHz(raw);
      if (!Number.isFinite(hz)) return;
      const s = curEqCfg(); if (!s) return;
      s.lpfFreq = Math.max(1000, Math.min(20000, Math.round(hz)));
      s.lpfEnabled = true;
      eqCommit();
    });

  for (let idx = 0; idx < 4; idx++) {
    attachInlineEqEdit($('scEqGainVal' + idx),
      () => {
        const b = curEqBand(idx);
        if (!b || NO_GAIN_EQ_TYPES[b.type]) return null;
        return Number(b.gain ?? 0).toFixed(1);
      },
      (raw) => {
        const n = parseFloat(String(raw).replace(/db/i, '').trim());
        if (!Number.isFinite(n)) return;
        const s = curEqCfg(); const b = curEqBand(idx);
        if (!s || !b) return;
        b.gain = Math.max(-15, Math.min(15, Math.round(n * 10) / 10));
        b.enabled = true;
        s.on = true;
        eqCommit();
      });

    attachInlineEqEdit($('scEqFreqVal' + idx),
      () => Math.round((curEqBand(idx) || { freq: 1000 }).freq || 1000),
      (raw) => {
        const hz = parseTypedFreqHz(raw);
        if (!Number.isFinite(hz)) return;
        const s = curEqCfg(); const b = curEqBand(idx);
        if (!s || !b) return;
        b.freq = Math.max(20, Math.min(20000, Math.round(hz)));
        b.enabled = true;
        s.on = true;
        eqCommit();
      });

    attachInlineEqEdit($('scEqQVal' + idx),
      () => Number((curEqBand(idx) || { Q: 1.0 }).Q || 1.0).toFixed(1),
      (raw) => {
        const n = parseFloat(String(raw).trim());
        if (!Number.isFinite(n)) return;
        const b = curEqBand(idx);
        if (!b) return;
        b.Q = Math.max(0.3, Math.min(10, Math.round(n * 10) / 10));
        eqCommit();
      });
  }

  /* ---------------- FX REVERB strip ---------------- */
  function rebuildReverbImpulse(decay) {
    if (!audioCtx || !scRevConvolverL || !scRevConvolverR) return;
    if (!scRevConnected) { scRevImpulseDirty = true; return; }
    try {
      // Same damped-noise generator as the initial build, so changing DECAY no longer turns
      // the reverb from a warm tail into raw white noise.
      scRevConvolverL.buffer = scMakeRevImpulse(audioCtx, decay);
      scRevConvolverR.buffer = scMakeRevImpulse(audioCtx, decay);
      scRevImpulseDirty = false;
    } catch (_) {}
  }
  // One place that paints the whole reverb UI from state, so it also stays correct after the
  // saved settings load (the controls used to initialise before prefs finished loading).
  function syncReverbUI() {
    scEnsureRevState();
    const on = !!state.revOn;
    const muted = !!state.revMuted;
    const btn = $('btnScRevOn');
    if (btn) {
      btn.setAttribute('aria-pressed', String(on));
      btn.textContent = on ? 'REVERB: ON' : 'REVERB: OFF';
      btn.classList.toggle('btn-eq-on', on);
    }
    const mix = $('scFxReverbMix');
    if (mix) { mix.classList.toggle('is-on', on); mix.textContent = on ? 'MIX: ON' : 'MIX: OFF'; }
    const mute = $('scFxReverbMute');
    if (mute) { mute.classList.toggle('is-muted', muted); mute.setAttribute('aria-pressed', String(muted)); }
    const rr = $('scRevReturn');
    if (rr) rr.value = String(state.revAmount ?? 0.5);
    const rrv = $('scRevReturnVal');
    if (rrv) rrv.textContent = pct(state.revAmount ?? 0.5);
    const rd = $('scRevDecay');
    if (rd) rd.value = String(state.revDecay ?? 1.6);
    const rdv = $('scRevDecayVal');
    if (rdv) rdv.textContent = Number(state.revDecay ?? 1.6).toFixed(1) + 's';
  }
  const revReturn = $('scRevReturn');
  if (revReturn) {
    revReturn.addEventListener('input', () => {
      state.revAmount = Number(revReturn.value);
      const rv = $('scRevReturnVal'); if (rv) rv.textContent = pct(state.revAmount);
      if (!state.revOn) state.revOn = true;
      try { scSetRevWet(); } catch (_) {}
      syncReverbUI();
      try { persistConsolePreferences(); } catch (_) {}
    });
  }
  const revDecay = $('scRevDecay');
  if (revDecay) {
    revDecay.addEventListener('input', () => {
      state.revDecay = Number(revDecay.value);
      const rv = $('scRevDecayVal'); if (rv) rv.textContent = state.revDecay.toFixed(1) + 's';
      rebuildReverbImpulse(state.revDecay);
      try { persistConsolePreferences(); } catch (_) {}
    });
  }
  $('scFxReverbMix')?.addEventListener('click', () => {
    state.revOn = !state.revOn;
    if (state.revOn) state.revMuted = false; // unmute when explicitly turning the return on
    try { scSetRevWet(); } catch (_) {}
    syncReverbUI();
    try { persistConsolePreferences(); } catch (_) {}
  });
  $('scFxReverbMute')?.addEventListener('click', () => {
    // Mute is its own state: pressing M while the return is already off must NOT switch it on.
    state.revMuted = !state.revMuted;
    try { scSetRevWet(); } catch (_) {}
    syncReverbUI();
    try { persistConsolePreferences(); } catch (_) {}
  });
  $('btnScRevOn')?.addEventListener('click', () => {
    state.revOn = !state.revOn;
    if (state.revOn) state.revMuted = false;
    try { scSetRevWet(); } catch (_) {}
    syncReverbUI();
    try { persistConsolePreferences(); } catch (_) {}
  });
  syncReverbUI();

  /* ---------------- Master output ---------------- */
  function getMasterGain() {
    // NOTE: `|| 1` turned a legitimate 0 (fader at -∞) into full scale. Use a nullish check so
    // pulling MAIN OUT all the way down really mutes the mix instead of slamming back to 0 dB.
    const g = Number(state.masterOutGain);
    return Number.isFinite(g) ? Math.max(0, Math.min(2.0, g)) : 1;
  }
  function setMaster() {
    if (!audioCtx || (!masterOutGainL && !masterOutGainR)) return;
    const target = masterOn ? getMasterGain() : 0;
    const now = audioCtx.currentTime;
    try { if (masterOutGainL) masterOutGainL.gain.setTargetAtTime(target, now, 0.006); } catch (_) {}
    try { if (masterOutGainR) masterOutGainR.gain.setTargetAtTime(target, now, 0.006); } catch (_) {}
  }

  function syncLimiterUI() {
    const on = state.limiterOn === true;
    const th = Number.isFinite(state.limiterThresh) ? state.limiterThresh : -1;
    const ce = Number.isFinite(state.limiterCeiling) ? state.limiterCeiling : -0.5;
    const btn = $('limiterOnBtn');
    if (btn) { btn.classList.toggle('btn-on', on); btn.setAttribute('aria-pressed', String(on)); btn.textContent = on ? 'LIM: ON' : 'LIM: OFF'; }
    const ths = $('limiterThreshSlider'); if (ths) ths.value = String(th);
    const ces = $('limiterCeilingSlider'); if (ces) ces.value = String(ce);
    const thv = $('limiterThreshVal'); if (thv) thv.textContent = th.toFixed(1);
    const cev = $('limiterCeilingVal'); if (cev) cev.textContent = ce.toFixed(1);
  }
  $('limiterOnBtn')?.addEventListener('click', () => {
    state.limiterOn = !state.limiterOn;
    applyLimiterSettings(); syncLimiterUI();
    try { persistConsolePreferences(); } catch (_) {}
  });
  $('limiterThreshSlider')?.addEventListener('input', (e) => {
    state.limiterThresh = Number(e.target.value);
    applyLimiterSettings(); syncLimiterUI();
  });
  $('limiterThreshSlider')?.addEventListener('change', () => { try { persistConsolePreferences(); } catch (_) {} });
  $('limiterCeilingSlider')?.addEventListener('input', (e) => {
    state.limiterCeiling = Number(e.target.value);
    applyLimiterSettings(); syncLimiterUI();
  });
  $('limiterCeilingSlider')?.addEventListener('change', () => { try { persistConsolePreferences(); } catch (_) {} });
  const mf = $('scMasterFader');
  if (mf) {
    mf.value = String(getMasterGain());
    const md = $('scMasterDb'); if (md) md.textContent = toDb(getMasterGain());
    mf.addEventListener('input', () => {
      state.masterOutGain = Number(mf.value);
      const md = $('scMasterDb'); if (md) md.textContent = toDb(state.masterOutGain);
      setMaster();
      try { persistConsolePreferences(); } catch (_) {}
    });
  }
  $('scMasterPower')?.addEventListener('click', () => {
    masterOn = !masterOn;
    const p = $('scMasterPower'); if (p) { p.classList.toggle('is-on', masterOn); p.textContent = masterOn ? 'MASTER: ON' : 'MASTER: OFF'; }
    setMaster();
  });
  function resetMixerAllToDefaults() {
    if (!window.confirm('รีเซ็ต Fader ทุกช่อง, Mute/Solo, Master, Limiter และ Reverb กลับค่าเริ่มต้นทั้งหมดหรือไม่?')) return;
    // Reset also clears MUTE/SOLO, otherwise a forgotten solo keeps other channels silent.
    scSolo = null;
    BUSES.forEach((k) => { scMute[k] = false; });
    document.querySelectorAll('[data-sc-solo]').forEach((b) => { b.classList.remove('is-solo'); b.setAttribute('aria-pressed', 'false'); });
    document.querySelectorAll('[data-sc-mute]').forEach((b) => { b.classList.remove('is-muted'); b.setAttribute('aria-pressed', 'false'); });
    [['data', 1], ['dataclick', 1], ['sfx', 1], ['sfxiem', 1], ['perc', 1], ['metro', 1]].forEach(([k, v]) => {
      scGain[k] = v;
      state.busPan[k] = 0;
      if (k === 'perc') { state.percGainL = (state.clickChannel === 'R') ? v : 0; state.percGainR = (state.clickChannel === 'R') ? 0 : v; }
      if (k === 'metro') { if (state.clickChannel === 'L') { state.gainL = v; state.gainR = 0; } else { state.gainR = v; state.gainL = 0; } }
      applyStrip(k);
    });
    state.masterOutGain = 1; masterOn = true;
    state.limiterOn = true; state.limiterThresh = 0; state.limiterCeiling = -0.5; // reset returns limiter to ON (transparent default)
    try { applyLimiterSettings(); } catch (_) {}
    syncLimiterUI();
    const p = $('scMasterPower'); if (p) { p.classList.add('is-on'); p.textContent = 'MASTER: ON'; }
    const mf2 = $('scMasterFader'); if (mf2) mf2.value = '1';
    const md = $('scMasterDb'); if (md) md.textContent = '0.0 dB';
    setMaster();
    state.revOn = false;
    state.revMuted = false;
    state.revAmount = 0.5;
    state.revDecay = 1.6;
    if (state.busRev) BUSES.forEach((k) => { state.busRev[k] = 0; });
    try { rebuildReverbImpulse(state.revDecay); } catch (_) {}
    try { scApplyRevAll(); } catch (_) {}
    try { syncReverbUI(); } catch (_) {}
    try { scSyncFaderUIMode(); } catch (_) {}
    scActiveSceneId = null;
    try { persistScScenes(); } catch (_) {}
    try { scUpdateSceneButtonUI(); } catch (_) {}
    try { renderScSceneList(); } catch (_) {}
    try { closeScSceneModal(); } catch (_) {}
    syncBusTarget();
    try { persistConsolePreferences(); } catch (_) {}
  }
  // Same action reachable from two places: the mixer toolbar RESET and the SCENE manager footer.
  $('btnScMasterReset')?.addEventListener('click', resetMixerAllToDefaults);
  $('btnScSceneResetAll')?.addEventListener('click', resetMixerAllToDefaults);

  /* ---------------- EQ curve canvas (frequency response + RTA) ---------------- */
  const EQ_FREQS = (() => { const n = 128, a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = 20 * Math.pow(1000, i / (n - 1)); return a; })();
  function biquadMagSq(type, fc, q, gainDb, freq, fs) {
    fs = fs || 48000;
    const w0 = (2 * Math.PI * Math.max(20, Math.min(fs * 0.45, fc))) / fs;
    const cosW0 = Math.cos(w0), sinW0 = Math.sin(w0);
    const A = Math.pow(10, gainDb / 40);
    const safeQ = Math.max(0.2, Number(q) || 0.707);
    const alpha = sinW0 / (2 * safeQ);
    let b0 = 1, b1 = 0, b2 = 0, a0 = 1, a1 = 0, a2 = 0;
    if (type === 'highpass') { b0 = (1 + cosW0) / 2; b1 = -(1 + cosW0); b2 = (1 + cosW0) / 2; a0 = 1 + alpha; a1 = -2 * cosW0; a2 = 1 - alpha; }
    else if (type === 'lowpass') { b0 = (1 - cosW0) / 2; b1 = 1 - cosW0; b2 = (1 - cosW0) / 2; a0 = 1 + alpha; a1 = -2 * cosW0; a2 = 1 - alpha; }
    else if (type === 'notch') { b0 = 1; b1 = -2 * cosW0; b2 = 1; a0 = 1 + alpha; a1 = -2 * cosW0; a2 = 1 - alpha; }
    else if (type === 'lowshelf') { const beta = Math.sqrt(A) * Math.SQRT2 * sinW0; b0 = A * ((A + 1) - (A - 1) * cosW0 + beta); b1 = 2 * A * ((A - 1) - (A + 1) * cosW0); b2 = A * ((A + 1) - (A - 1) * cosW0 - beta); a0 = (A + 1) + (A - 1) * cosW0 + beta; a1 = -2 * ((A - 1) + (A + 1) * cosW0); a2 = (A + 1) + (A - 1) * cosW0 - beta; }
    else if (type === 'highshelf') { const beta = Math.sqrt(A) * Math.SQRT2 * sinW0; b0 = A * ((A + 1) + (A - 1) * cosW0 + beta); b1 = -2 * A * ((A - 1) + (A + 1) * cosW0); b2 = A * ((A + 1) + (A - 1) * cosW0 - beta); a0 = (A + 1) - (A - 1) * cosW0 + beta; a1 = 2 * ((A - 1) - (A + 1) * cosW0); a2 = (A + 1) - (A - 1) * cosW0 - beta; }
    else { b0 = 1 + alpha * A; b1 = -2 * cosW0; b2 = 1 - alpha * A; a0 = 1 + alpha / A; a1 = -2 * cosW0; a2 = 1 - alpha / A; }
    const w = (2 * Math.PI * freq) / fs, c1 = Math.cos(w), s1 = Math.sin(w), c2 = 2 * c1 * c1 - 1, s2 = 2 * s1 * c1;
    const numRe = b0 + b1 * c1 + b2 * c2, numIm = -(b1 * s1 + b2 * s2);
    const denRe = a0 + a1 * c1 + a2 * c2, denIm = -(a1 * s1 + a2 * s2);
    const den = denRe * denRe + denIm * denIm;
    return den > 1e-12 ? (numRe * numRe + numIm * numIm) / den : 1;
  }
  function eqResponseDb(freqs) {
    const s = scBusEq[curBus];
    const db = new Float32Array(freqs.length);
    const fs = (audioCtx && audioCtx.sampleRate) || 48000;
    const on = !!(s && s.on);
    const bypassed = !on;
    if (bypassed) return db;
    const bands = (s && s.bands) || [];
    const hpfStages = (!bypassed && s.hpfEnabled) ? (CUT_SLOPE_STAGES[normalizeCutSlope(s.hpfSlope)] || []) : [];
    const hpfBase = Math.max(20, Math.min(500, Number(s.hpfFreq) || 30));
    const lpfStages = (!bypassed && s.lpfEnabled) ? (CUT_SLOPE_STAGES[normalizeCutSlope(s.lpfSlope)] || []) : [];
    const lpfBase = Math.max(1000, Math.min(20000, Number(s.lpfFreq) || 18000));
    const NOGAIN = { highpass: 1, lowpass: 1, notch: 1 };
    for (let i = 0; i < freqs.length; i++) {
      let magSq = 1;
      for (let stage = 0; stage < hpfStages.length; stage++) { const st = hpfStages[stage]; magSq *= biquadMagSq('highpass', hpfBase * st.mult, st.q, 0, freqs[i], fs); }
      for (let j = 0; j < bands.length; j++) {
        const b = bands[j];
        if (!b || b.enabled === false) continue;
        const bType = b.type || 'peaking';
        const bGain = b.gain || 0;
        if (!NOGAIN[bType] && Math.abs(bGain) < 0.01) continue;
        magSq *= biquadMagSq(bType, Number(b.freq) || 1000, Number(b.Q) || 1.4, bGain, freqs[i], fs);
      }
      for (let stage = 0; stage < lpfStages.length; stage++) { const st = lpfStages[stage]; const invMult = st.mult ? (1 / st.mult) : 1.0; magSq *= biquadMagSq('lowpass', lpfBase * invMult, st.q, 0, freqs[i], fs); }
      db[i] = 10 * Math.log10(Math.max(1e-8, magSq));
    }
    return db;
  }
  const RTA_BINS = 96;
  const rtaPeaks = new Float32Array(RTA_BINS);
  let rtaData = new Float32Array(RTA_BINS);
  let _eqCanvasDragBand = -1;
  let _eqCanvasHoverBand = -1;
  let _eqActiveBand = 0; // 0-3 EQ band, 4 = HPF, 5 = LPF — drives the single control panel below the RTA
  const eqFreqToX = (f) => (Math.log10(Math.max(20, Math.min(20000, f)) / 20) / 3) * canvas.width;
  const eqDbToY = (db) => { const c = Math.max(-16, Math.min(16, db)); return canvas.height / 2 - (c / 16) * (canvas.height / 2 - 8); };
  function eqCanvasCoords(ev) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((ev.clientX - rect.left) / Math.max(1, rect.width)) * canvas.width,
      y: ((ev.clientY - rect.top) / Math.max(1, rect.height)) * canvas.height
    };
  }
  // Adjustable points on the RTA canvas: 0-3 = EQ bands, 4 = HPF, 5 = LPF.
  function scEqNode(idx) {
    const s = scBusEq[curBus] || {};
    if (idx >= 0 && idx < 4) return { kind: 'band', idx, b: (s.bands && s.bands[idx]) };
    if (idx === 4) return { kind: 'cut', which: 'hpf', key: 'hpfFreq', slope: 'hpfSlope', en: 'hpfEnabled', def: 30, min: 20, max: 500 };
    if (idx === 5) return { kind: 'cut', which: 'lpf', key: 'lpfFreq', slope: 'lpfSlope', en: 'lpfEnabled', def: 18000, min: 1000, max: 20000 };
    return null;
  }
  function eqHitTestBand(x, y) {
    const s = scBusEq[curBus];
    if (!s) return -1;
    let bestIdx = -1, bestDist = 28 * eqCanvasDpr; // generous tap target for touch (scaled to device pixels)
    const consider = (idx, x0, y0) => { const d = Math.hypot(x - x0, y - y0); if (d < bestDist) { bestDist = d; bestIdx = idx; } };
    if (Array.isArray(s.bands)) s.bands.forEach((b, i) => {
      if (!b) return;
      const bx = eqFreqToX(Number(b.freq) || 1000);
      const isNoGain = !!NO_GAIN_EQ_TYPES[b.type];
      const nodeDb = isNoGain ? (b.type === 'notch' ? -8 : -3) : (b.gain || 0);
      consider(i, bx, eqDbToY(nodeDb));
    });
    // HPF / LPF draggable points on the zero line
    consider(4, eqFreqToX(Number(s.hpfFreq) || 30), eqDbToY(0));
    consider(5, eqFreqToX(Number(s.lpfFreq) || 18000), eqDbToY(0));
    return bestIdx;
  }
  // Keep the canvas buffer at its on-screen size (× devicePixelRatio) so the
  // EQ curve / RTA waveform render sharp instead of being CSS-stretched into
  // a low-res, pixelated image. Guarded, so it only reallocates on a real change.
  // The canvas backing store is in DEVICE pixels, so every dot radius / font size / tap
  // radius in drawEqCurve() must be scaled by the same factor or it shrinks on iPad/Retina.
  let eqCanvasDpr = 1;
  function fitEqCanvas() {
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const pr = Math.min(3, Math.max(1, window.devicePixelRatio || 1));
    eqCanvasDpr = pr;
    const w = Math.max(320, Math.round(rect.width * pr));
    const h = Math.max(120, Math.round(rect.height * pr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
  }
  fitEqCanvas();
  window.addEventListener('resize', fitEqCanvas);
  function drawEqCurve() {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;
    const k = eqCanvasDpr || 1;
    ctx.clearRect(0, 0, w, h);
    const f2x = eqFreqToX;
    const d2y = eqDbToY;
    ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.lineWidth = Math.max(1, k * 0.8);
    [50, 100, 250, 500, 1000, 2000, 5000, 10000].forEach((f) => { const x = Math.round(f2x(f)) + 0.5; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); });
    [-12, -6, 0, 6, 12].forEach((db) => { const y = Math.round(d2y(db)) + 0.5; ctx.strokeStyle = db === 0 ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.07)'; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); });
    if (rtaOn && rtaData && rtaData.length) {
      let any = false;
      for (let i = 0; i < RTA_BINS; i++) { if (rtaData[i] > 0.01 || rtaPeaks[i] > 0.01) any = true; }
      if (any) {
        const grad = ctx.createLinearGradient(0, 8 * k, 0, h);
        grad.addColorStop(0, 'rgba(92,232,200,0.50)'); grad.addColorStop(0.55, 'rgba(63,193,165,0.24)'); grad.addColorStop(1, 'rgba(63,193,165,0.03)');
        ctx.beginPath(); ctx.moveTo(0, h);
        for (let i = 0; i < RTA_BINS; i++) { const x = ((i + 0.5) / RTA_BINS) * w, y = h - rtaData[i] * (h - 10 * k); ctx.lineTo(x, y); }
        ctx.lineTo(w, h); ctx.closePath(); ctx.fillStyle = grad; ctx.fill();
        ctx.beginPath();
        for (let i = 0; i < RTA_BINS; i++) { const x = ((i + 0.5) / RTA_BINS) * w, y = h - rtaData[i] * (h - 10 * k); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
        ctx.strokeStyle = 'rgba(110,240,210,0.68)'; ctx.lineWidth = 1.25 * k; ctx.stroke();
        ctx.beginPath();
        for (let i = 0; i < RTA_BINS; i++) { const x = ((i + 0.5) / RTA_BINS) * w, y = h - rtaPeaks[i] * (h - 10 * k); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
        ctx.strokeStyle = 'rgba(190,255,240,0.42)'; ctx.lineWidth = k; ctx.stroke();
      }
      ctx.fillStyle = 'rgba(110,240,210,0.62)'; ctx.font = `bold ${9 * k}px monospace`; ctx.textAlign = 'right';
      ctx.fillText('RTA - ' + (_rtaTarget === 'master' ? 'MAIN OUT' : (BUS_LABELS[_rtaTarget] || BUS_LABELS[curBus] || 'MAIN OUT')), w - 6 * k, 11 * k); ctx.textAlign = 'left';
    }
    ctx.fillStyle = 'rgba(255,255,255,0.38)'; ctx.font = `${9 * k}px monospace`;
    [['100', 100], ['500', 500], ['1k', 1000], ['4k', 4000], ['10k', 10000]].forEach(([lbl, f]) => ctx.fillText(lbl, f2x(f) + 2 * k, h - 3 * k));
    const s = scBusEq[curBus];
    const bypass = !(s && s.on);
    const dbArr = eqResponseDb(EQ_FREQS);
    const zeroY = d2y(0);
    ctx.beginPath(); ctx.moveTo(0, zeroY);
    for (let i = 0; i < EQ_FREQS.length; i++) ctx.lineTo(f2x(EQ_FREQS[i]), d2y(dbArr[i]));
    ctx.lineTo(w, zeroY); ctx.closePath();
    ctx.fillStyle = bypass ? 'rgba(140,148,160,0.12)' : 'rgba(229,147,38,0.22)'; ctx.fill();
    ctx.beginPath();
    for (let i = 0; i < EQ_FREQS.length; i++) { const x = f2x(EQ_FREQS[i]), y = d2y(dbArr[i]); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
    ctx.strokeStyle = bypass ? '#7a828f' : '#f5a623'; ctx.lineWidth = 2 * k; ctx.stroke();
    // Points stay visible (dimmed) while EQ is bypassed, otherwise turning the EQ off made
    // every draggable point disappear and there was no way to select a band again.
    if (s && s.bands) {
      const colors = bypass
        ? ['#6f7683', '#6f7683', '#6f7683', '#6f7683']
        : ['#e86b43', '#e5a926', '#3fc1a5', '#5aa6ff'];
      const bandNames = ['LOW', 'LO-MID', 'HI-MID', 'HIGH'];
      s.bands.forEach((b, i) => {
        if (!b) return;
        const bx = eqFreqToX(Number(b.freq) || 1000);
        const isNoGain = !!NO_GAIN_EQ_TYPES[b.type];
        const nodeDb = isNoGain ? (b.type === 'notch' ? -8 : -3) : (b.gain || 0);
        const by = eqDbToY(nodeDb);
        const isActive = i === _eqCanvasDragBand || i === _eqCanvasHoverBand;
        const off = b.enabled === false;
        const col = colors[i] || '#f5a623';
        if (isActive) { ctx.beginPath(); ctx.arc(bx, by, 9 * k, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.fill(); }
        ctx.beginPath(); ctx.arc(bx, by, (isActive ? 9 : 7) * k, 0, Math.PI * 2);
        ctx.fillStyle = off ? '#1b2028' : col;
        ctx.fill(); ctx.strokeStyle = off ? col : '#0b0d10'; ctx.lineWidth = (isActive ? 3 : 2) * k; ctx.stroke();
      });
      // HPF / LPF draggable points (on the zero line)
      const cutCols = { hpf: '#5aa6ff', lpf: '#c792ea' };
      [4, 5].forEach((idx) => {
        const n = scEqNode(idx); if (!n) return;
        const f = Number(s[n.key]) || n.def;
        const bx = eqFreqToX(f), by = eqDbToY(0);
        const isActive = idx === _eqActiveBand || idx === _eqCanvasDragBand || idx === _eqCanvasHoverBand;
        if (isActive) { ctx.beginPath(); ctx.arc(bx, by, 9 * k, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.fill(); }
        ctx.beginPath(); ctx.arc(bx, by, (isActive ? 8.5 : 6.5) * k, 0, Math.PI * 2);
        ctx.fillStyle = bypass ? '#6f7683' : cutCols[n.which]; ctx.fill(); ctx.strokeStyle = '#0b0d10'; ctx.lineWidth = (isActive ? 3 : 2) * k; ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.font = `bold ${8 * k}px monospace`; ctx.textAlign = 'center';
        ctx.fillText(n.which.toUpperCase(), Math.max(8 * k, Math.min(w - 8 * k, bx)), by - 13 * k); ctx.textAlign = 'left';
      });
      // white selection ring around the currently active point
      if (_eqActiveBand >= 0) {
        const n = scEqNode(_eqActiveBand);
        if (n) {
          let ax, ay;
          if (n.kind === 'band' && n.b) { const ig = !!NO_GAIN_EQ_TYPES[n.b.type]; const adb = ig ? (n.b.type === 'notch' ? -8 : -3) : (n.b.gain || 0); ax = eqFreqToX(Number(n.b.freq) || 1000); ay = eqDbToY(adb); }
          else if (n.kind === 'cut') { ax = eqFreqToX(Number(s[n.key]) || n.def); ay = eqDbToY(0); }
          if (ax != null) {
            // Strong, touch-friendly selection ring: outer accent halo + bright core ring
            ctx.beginPath(); ctx.arc(ax, ay, 12 * k, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,255,255,0.10)'; ctx.fill(); ctx.strokeStyle = 'rgba(120,255,225,0.45)'; ctx.lineWidth = k; ctx.stroke();
            ctx.beginPath(); ctx.arc(ax, ay, 8 * k, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 2 * k; ctx.stroke();
          }
        }
      }
      const hudIdx = _eqCanvasDragBand >= 0 ? _eqCanvasDragBand : _eqCanvasHoverBand;
      if (hudIdx >= 0 && s.bands[hudIdx]) {
        const hb = s.bands[hudIdx];
        const gainTxt = NO_GAIN_EQ_TYPES[hb.type]
          ? hb.type.toUpperCase()
          : ((hb.gain || 0) > 0 ? '+' : '') + (hb.gain || 0).toFixed(1) + ' dB';
        const hudText = `${bandNames[hudIdx]} · ${fmtFreq(hb.freq)} · ${gainTxt} · Q ${Number(hb.Q || 1).toFixed(1)}`;
        ctx.font = `bold ${9 * k}px monospace`;
        const tw = ctx.measureText(hudText).width + 10 * k;
        ctx.fillStyle = 'rgba(11,13,16,0.86)';
        ctx.fillRect(4 * k, 3 * k, tw, 14 * k);
        ctx.strokeStyle = colors[hudIdx] || '#f5a623';
        ctx.lineWidth = k;
        ctx.strokeRect(4.5 * k, 3.5 * k, tw - k, 13 * k);
        ctx.fillStyle = '#f2f5f9';
        ctx.fillText(hudText, 9 * k, 13 * k);
      }
    }
  }

  // ---- Single active-band panel (below the RTA canvas) ----
  function scEqSyncSinglePanel() {
    const panel = $('scEqSinglePanel'); if (!panel) return;
    const n = scEqNode(_eqActiveBand); const s = scBusEq[curBus];
    if (!n || !s) { panel.hidden = true; return; }
    panel.hidden = false;
    const colors = ['#e86b43', '#e5a926', '#3fc1a5', '#5aa6ff'];
    const cutCols = { hpf: '#5aa6ff', lpf: '#c792ea' };
    const col = n.kind === 'band' ? (colors[n.idx] || '#f5a623') : cutCols[n.which];
    const dot = $('scEqActiveDot'); if (dot) dot.style.background = col;
    const name = $('scEqActiveName'); if (name) name.textContent = n.kind === 'band' ? (['LOW', 'LO-MID', 'HI-MID', 'HIGH'][n.idx]) : n.which.toUpperCase();
    const typeSel = $('scEqActiveType'), slopeSel = $('scEqActiveSlope');
    if (typeSel) typeSel.style.display = n.kind === 'band' ? '' : 'none';
    if (slopeSel) slopeSel.style.display = n.kind === 'cut' ? '' : 'none';
    const gainRow = panel.querySelector('[data-sc-row="gain"]');
    const qRow = panel.querySelector('[data-sc-row="q"]');
    if (gainRow) gainRow.style.display = (n.kind === 'band' && !NO_GAIN_EQ_TYPES[(n.b && n.b.type) || 'peaking']) ? '' : 'none';
    if (qRow) qRow.style.display = (n.kind === 'band') ? '' : 'none';
    const pwr = $('scEqActivePwr'); if (pwr) {
      const on = n.kind === 'band' ? (n.b && n.b.enabled !== false) : !!s[n.en];
      const sOn = !!(s.on && on);
      pwr.setAttribute('aria-pressed', String(sOn)); pwr.textContent = sOn ? 'ON' : 'OFF'; pwr.classList.toggle('btn-eq-on', sOn);
    }
    document.querySelectorAll('[data-sc-eq-point]').forEach((b) => b.classList.toggle('is-active', Number(b.dataset.scEqPoint) === _eqActiveBand));
    if (typeSel && n.kind === 'band' && n.b) typeSel.value = n.b.type || 'peaking';
    if (slopeSel && n.kind === 'cut') slopeSel.value = String(normalizeCutSlope(s[n.slope]));
    const gainEl = $('scEqActiveGain'), gainVal = $('scEqActiveGainVal');
    const freqEl = $('scEqActiveFreq'), freqVal = $('scEqActiveFreqVal');
    const qEl = $('scEqActiveQ'), qVal = $('scEqActiveQVal');
    if (n.kind === 'band' && n.b) {
      if (gainEl) gainEl.value = String(n.b.gain || 0);
      if (gainVal) gainVal.textContent = ((n.b.gain || 0) > 0 ? '+' : '') + (n.b.gain || 0).toFixed(1) + ' dB';
      if (freqEl) freqEl.value = String(freqToLogSlider(n.b.freq || 1000));
      if (freqVal) freqVal.textContent = fmtFreq(n.b.freq || 1000);
      if (qEl) qEl.value = String(n.b.Q || 1);
      if (qVal) qVal.textContent = Number(n.b.Q || 1).toFixed(1);
    } else if (n.kind === 'cut') {
      const f = Number(s[n.key]) || n.def;
      if (freqEl) freqEl.value = String(freqToLogSlider(f));
      if (freqVal) freqVal.textContent = fmtFreq(f);
      if (gainVal) gainVal.textContent = '—'; if (qVal) qVal.textContent = '—';
    }
  }
  function bindScEqSinglePanel() {
    const gainEl = $('scEqActiveGain'), freqEl = $('scEqActiveFreq'), qEl = $('scEqActiveQ');
    const gainVal = $('scEqActiveGainVal'), freqVal = $('scEqActiveFreqVal'), qVal = $('scEqActiveQVal');
    const typeSel = $('scEqActiveType'), slopeSel = $('scEqActiveSlope'), pwr = $('scEqActivePwr'), reset = $('scEqActiveReset');
    const markEqOnUI = () => {
      const s = scBusEq[curBus]; if (!s || s.on) return;
      s.on = true;
      const eo = $('scEqOnBtn');
      if (eo) { eo.setAttribute('aria-pressed', 'true'); eo.textContent = 'EQ: ON'; eo.classList.add('btn-eq-on', 'is-on'); }
    };
    const apply = () => {
      const n = scEqNode(_eqActiveBand); if (!n) return;
      const s = scBusEq[curBus]; if (!s) return;
      // Editing any parameter (or pressing the panel power button) turns the EQ on, matching
      // the behaviour of the band cards. Previously it stayed stuck on "OFF".
      markEqOnUI();
      if (n.kind === 'band' && n.b) {
        if (typeSel && typeSel.value) n.b.type = typeSel.value;
        if (gainEl) { n.b.gain = Number(gainEl.value); if (gainVal) gainVal.textContent = (n.b.gain > 0 ? '+' : '') + n.b.gain.toFixed(1) + ' dB'; }
      } else if (n.kind === 'cut') { if (slopeSel) s[n.slope] = normalizeCutSlope(slopeSel.value); }
      if (freqEl) { const v = logSliderToFreq(Number(freqEl.value)); if (n.kind === 'band' && n.b) n.b.freq = v; else if (n.kind === 'cut') s[n.key] = Math.max(n.min, Math.min(n.max, v)); if (freqVal) freqVal.textContent = fmtFreq(n.kind === 'band' ? (n.b ? n.b.freq : 1000) : (s[n.key] || n.def)); }
      if (qEl && n.kind === 'band' && n.b) { n.b.Q = Number(qEl.value); if (qVal) qVal.textContent = Number(n.b.Q).toFixed(1); }
      eqCommit();
      scEqSyncSinglePanel();
    };
    gainEl?.addEventListener('input', apply); freqEl?.addEventListener('input', apply); qEl?.addEventListener('input', apply);
    typeSel?.addEventListener('change', apply); slopeSel?.addEventListener('change', apply);
    pwr?.addEventListener('click', () => {
      const n = scEqNode(_eqActiveBand); if (!n) return; const s = scBusEq[curBus]; if (!s) return;
      if (n.kind === 'band') { if (n.b) n.b.enabled = !(n.b.enabled === false); } else { s[n.en] = !s[n.en]; }
      if (n.kind === 'band' ? (n.b && n.b.enabled !== false) : !!s[n.en]) markEqOnUI();
      scEqSyncSinglePanel(); eqCommit();
    });
    reset?.addEventListener('click', () => {
      const n = scEqNode(_eqActiveBand); if (!n) return; const s = scBusEq[curBus]; if (!s) return;
      if (n.kind === 'band' && n.b) { n.b.gain = 0; n.b.freq = BAND_DEFAULTS[n.idx].freq; n.b.Q = BAND_DEFAULTS[n.idx].q; n.b.enabled = true; }
      else if (n.kind === 'cut') { s[n.key] = n.def; s[n.slope] = 12; s[n.en] = true; }
      scEqSyncSinglePanel(); eqCommit();
    });
    attachInlineEqEdit(gainVal, () => { const n = scEqNode(_eqActiveBand); const b = n && n.kind === 'band' ? n.b : null; return b ? Number(b.gain ?? 0).toFixed(1) : null; }, (raw) => {
      const n = scEqNode(_eqActiveBand); const b = n && n.kind === 'band' ? n.b : null; if (!b) return;
      const v = parseFloat(String(raw).replace(/db/i, '')); if (!Number.isFinite(v)) return; b.gain = Math.max(-15, Math.min(15, Math.round(v * 10) / 10)); markEqOnUI(); eqCommit();
    });
    attachInlineEqEdit(freqVal, () => { const n = scEqNode(_eqActiveBand); if (!n) return null; return n.kind === 'band' ? (n.b ? Math.round(n.b.freq || 1000) : 1000) : Math.round((scBusEq[curBus] || {})[n.key] || n.def); }, (raw) => {
      const n = scEqNode(_eqActiveBand); if (!n) return; const hz = parseTypedFreqHz(raw); if (!Number.isFinite(hz)) return;
      const s = scBusEq[curBus]; if (!s) return; if (n.kind === 'band' && n.b) { n.b.freq = Math.max(20, Math.min(20000, Math.round(hz))); n.b.enabled = true; s.on = true; } else { s[n.key] = Math.max(n.min, Math.min(n.max, Math.round(hz))); s[n.en] = true; s.on = true; } eqCommit();
    });
    attachInlineEqEdit(qVal, () => { const n = scEqNode(_eqActiveBand); const b = n && n.kind === 'band' ? n.b : null; return b ? Number(b.Q || 1).toFixed(1) : null; }, (raw) => {
      const n = scEqNode(_eqActiveBand); const b = n && n.kind === 'band' ? n.b : null; if (!b) return;
      const v = parseFloat(raw); if (!Number.isFinite(v)) return; b.Q = Math.max(0.3, Math.min(10, Math.round(v * 10) / 10)); markEqOnUI(); eqCommit();
    });
  }
  bindScEqSinglePanel();

  // Compact point selector: LOW / LO-MID / HI-MID / HIGH / HPF / LPF. The 4-band cards are
  // hidden inside the mixer layout, so this keeps every band reachable even when EQ is OFF.
  function selectEqPoint(idx) {
    _eqActiveBand = idx;
    _eqCanvasHoverBand = idx;
    scEqSyncSinglePanel();
    if (canvas && canvas.scrollIntoView) { /* canvas already on screen */ }
    drawEqCurve();
  }
  document.querySelectorAll('[data-sc-eq-point]').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectEqPoint(Number(btn.dataset.scEqPoint));
      document.querySelectorAll('[data-sc-eq-point]').forEach((b) => b.classList.toggle('is-active', Number(b.dataset.scEqPoint) === _eqActiveBand));
    });
  });

  // Interactive EQ canvas (only bound if canvas exists)
  if (canvas) {
  canvas.addEventListener('pointerdown', (ev) => {
    const { x, y } = eqCanvasCoords(ev);
    const hit = eqHitTestBand(x, y);
    if (hit < 0) return;
    const s = scBusEq[curBus]; if (!s) return;
    const n = scEqNode(hit); if (!n) return;
    _eqActiveBand = hit; _eqCanvasDragBand = hit; _eqCanvasHoverBand = hit;
    if (n.kind === 'band') { if (n.b) { n.b.enabled = true; s.on = true; } } else { s[n.en] = true; s.on = true; }
    scEqSyncSinglePanel();
    canvas.setPointerCapture?.(ev.pointerId);
    drawEqCurve();
  });
  canvas.addEventListener('pointermove', (ev) => {
    const { x, y } = eqCanvasCoords(ev);
    const s = scBusEq[curBus];
    if (_eqCanvasDragBand >= 0) {
      if (!s) return;
      const n = scEqNode(_eqCanvasDragBand);
      const w = canvas.width, h = canvas.height;
      const normX = Math.max(0, Math.min(1, x / w));
      if (n && n.kind === 'band' && n.b) {
        n.b.freq = logSliderToFreq(normX * 1000);
        if (!NO_GAIN_EQ_TYPES[n.b.type]) {
          const rawDb = ((h / 2 - y) / (h / 2 - 8)) * 16;
          n.b.gain = Math.max(-15, Math.min(15, Math.round(rawDb * 2) / 2));
        }
      } else if (n && n.kind === 'cut') {
        s[n.key] = Math.max(n.min, Math.min(n.max, logSliderToFreq(normX * 1000)));
      }
      scEqSyncSinglePanel();
      eqCommit();
    } else {
      const hit = eqHitTestBand(x, y);
      if (hit !== _eqCanvasHoverBand) {
        _eqCanvasHoverBand = hit;
        canvas.style.cursor = hit >= 0 ? 'grab' : 'crosshair';
        drawEqCurve();
      }
    }
  });
  const endEqDrag = () => {
    if (_eqCanvasDragBand >= 0) {
      _eqCanvasDragBand = -1;
      loadEqUI();
      eqCommit();
    }
  };
  canvas.addEventListener('pointerup', endEqDrag);
  canvas.addEventListener('pointercancel', endEqDrag);
  canvas.addEventListener('pointerleave', () => {
    if (_eqCanvasDragBand < 0 && _eqCanvasHoverBand >= 0) {
      _eqCanvasHoverBand = -1;
      drawEqCurve();
    }
  });
  canvas.addEventListener('wheel', (ev) => {
    const { x, y } = eqCanvasCoords(ev);
    const idx = _eqCanvasDragBand >= 0 ? _eqCanvasDragBand : eqHitTestBand(x, y);
    if (idx < 0 || idx >= 4) return; // wheel (Q) only applies to the 4 peaking/shelf bands
    const s = scBusEq[curBus]; if (!s || !s.bands[idx]) return;
    ev.preventDefault();
    const delta = ev.deltaY < 0 ? 0.2 : -0.2;
    const curQ = Number(s.bands[idx].Q) || 1.0;
    s.bands[idx].Q = Math.max(0.3, Math.min(10, Math.round((curQ + delta) * 10) / 10));
    scEqSyncSinglePanel();
    eqCommit();
  }, { passive: false });
  canvas.addEventListener('dblclick', (ev) => {
    const { x, y } = eqCanvasCoords(ev);
    const hit = eqHitTestBand(x, y);
    if (hit < 0 || hit >= 4) return;
    const s = scBusEq[curBus]; if (!s || !s.bands[hit]) return;
    s.bands[hit].gain = 0;
    scEqSyncSinglePanel();
    eqCommit();
  });
  }

  /* ---------------- RTA live capture + meters (dedicated RAF loop) ---------------- */
  const ANALYSER_SCRATCH = new Float32Array(4096);
  function analyserLevel(a) {
    if (!a || !a.getFloatTimeDomainData || !audioCtx) return 0;
    try {
      const buf = ANALYSER_SCRATCH;
      const n = a.fftSize;
      a.getFloatTimeDomainData(buf);
      let sum = 0; for (let i = 0; i < n; i++) sum += buf[i] * buf[i];
      return Math.sqrt(sum / n);
    } catch (_) { return 0; }
  }
  let rtaFreq = null;
  let _lastMixerTickTs = 0;
  const mixerViewEl = $('view-mixer');
  function tick(ts) {
    if (document.hidden || !mixerViewEl || !mixerViewEl.classList.contains('active')) {
      requestAnimationFrame(tick);
      return;
    }
    const nowTs = ts || performance.now();
    if ((nowTs - _lastMixerTickTs) < 32) {
      requestAnimationFrame(tick);
      return;
    }
    _lastMixerTickTs = nowTs;
    try {
      BUSES.forEach((id) => {
        let peak = 0;
        if (id === 'data') {
          peak = analyserLevel(getDataMusicAnalyser());
        } else if (id === 'dataclick') {
          peak = analyserLevel(getDataClickAnalyser());
        } else if (id === 'sfx') {
          const ana = meterAnalysers && (isClickOnLeft() ? meterAnalysers.sfxR : meterAnalysers.sfxL);
          peak = analyserLevel(ana);
        } else if (id === 'sfxiem') {
          const ana = meterAnalysers && (isClickOnLeft() ? meterAnalysers.sfxL : meterAnalysers.sfxR);
          peak = analyserLevel(ana);
        } else {
          const al = meterAnalysers && meterAnalysers[id + 'L'];
          const ar = meterAnalysers && meterAnalysers[id + 'R'];
          peak = Math.max(analyserLevel(al), analyserLevel(ar));
        }
        try { scSetMeter(id, peak * 1.5); } catch (_) {}
      });
      if (rtaAnalyserNode && !_rtaTapped.length) setRtaSource(_rtaTarget);
      const rtaAna = rtaAnalyserNode || masterAnalyser;
      if (rtaOn && rtaAna) {
        if (!rtaFreq || rtaFreq.length !== rtaAna.frequencyBinCount) rtaFreq = new Uint8Array(rtaAna.frequencyBinCount);
        rtaAna.getByteFrequencyData(rtaFreq);
        // AnalyserNode has no `.sampleRate` — read the sample rate from the AudioContext
        // (matches Rhythm Box getRtaSpectrum(); the old rtaAna.sampleRate was undefined → NaN).
        const binHz = ((audioCtx && audioCtx.sampleRate) || 48000) / rtaAna.fftSize;
        for (let i = 0; i < RTA_BINS; i++) {
          const fLo = 20 * Math.pow(1000, i / RTA_BINS), fHi = 20 * Math.pow(1000, (i + 1) / RTA_BINS);
          const idx = Math.max(1, Math.min(rtaFreq.length - 1, Math.floor(fLo / binHz)));
          let mag = 0;
          for (let b = Math.max(1, Math.floor(fLo / binHz)); b <= Math.min(rtaFreq.length - 1, Math.ceil(fHi / binHz)); b++) if (rtaFreq[b] > mag) mag = rtaFreq[b];
          if (idx >= 0 && rtaFreq[idx] > mag) mag = rtaFreq[idx];
          const norm = mag / 255;
          rtaData[i] = norm;
          if (norm > rtaPeaks[i]) rtaPeaks[i] = norm; else rtaPeaks[i] = Math.max(0, rtaPeaks[i] - 0.008);
        }
      }
      const mL = $('scMasterMeterL'), mR = $('scMasterMeterR');
      if (mL || mR) {
        const toPct = (lvl) => Math.max(0, Math.min(100, (Math.max(-48, 20 * Math.log10(Math.max(1e-4, lvl))) + 48) / 48 * 100));
        // L and R are metered independently: a click-only signal on the right must not move
        // the left (FOH) meter.
        if (mL) mL.style.height = toPct(analyserLevel(masterAnalyserL || masterAnalyser)).toFixed(1) + '%';
        if (mR) mR.style.height = toPct(analyserLevel(masterAnalyserR || masterAnalyser)).toFixed(1) + '%';
      }
      fitEqCanvas();
      drawEqCurve();
    } catch (e) {
      // Throttled: surface silent mixer-loop errors in the console instead of hiding them
      const now = Date.now();
      if (!window.__scMixErrT || now - window.__scMixErrT > 1500) {
        window.__scMixErrT = now;
        console.warn('[SC-MIXER loop error]', e);
      }
    }
    requestAnimationFrame(tick);
  }
  $('btnScRta')?.addEventListener('click', () => {
    rtaOn = !rtaOn;
    const b = $('btnScRta');
    if (b) { b.setAttribute('aria-pressed', String(rtaOn)); b.textContent = rtaOn ? 'RTA: ON' : 'RTA: OFF'; b.classList.toggle('btn-eq-on', rtaOn); }
  });

  /* ---------------- init ---------------- */
  EQ_TARGETS.forEach((k) => { ensureBusEq(k); try { scApplyBusEq(k); } catch (_) {} });
  syncBusTarget();
  syncEqLed();
  syncRtaSourceBtn();
  try { setMaster(); } catch (_) {}
  try { syncReverbUI(); } catch (_) {}
  window.__scGetLevels = function () {
    return { data: scGain.data, dataclick: scGain.dataclick, sfx: scGain.sfx, sfxiem: scGain.sfxiem, perc: scGain.perc, metro: scGain.metro };
  };
  window.__scSyncConsole = function () {
    EQ_TARGETS.forEach(function (k) { ensureBusEq(k); try { scApplyBusEq(k); } catch (_) {} });
    try { scApplyAllBusMuteSolo(); } catch (_) {}
    syncBusTarget();
    syncEqLed();
    if (_rtaFollowBus) { _rtaTarget = curBus; setRtaSource(_rtaTarget); }
    setMaster();
    try { syncReverbUI(); } catch (_) {}
    const mf2 = $('scMasterFader');
    if (mf2) { mf2.value = String(getMasterGain()); const md = $('scMasterDb'); if (md) md.textContent = toDb(getMasterGain()); }
  };
  window.__scSyncLevelsFromState = function (savedPos = null, applyAudio = true) {
    scGain.metro = state.clickChannel === 'L'
      ? Math.max(0, Number(state.gainL) || 0)
      : Math.max(0, Number(state.gainR) || 0);
    scGain.data = Math.max(0, Number(state[getDataMusicStateKey()]) || 0);
    scGain.dataclick = Math.max(0, Number(state[getDataClickStateKey()]) || 0);
    scGain.perc = Math.max(0, Number(state.percGainL) || 0, Number(state.percGainR) || 0);
    scGain.sfx = Math.max(0, Number(state.sfxGain) || 0);
    scGain.sfxiem = Math.max(0, Number(state.sfxIemGain ?? state.sfxGain) || 0);
    if (savedPos && typeof savedPos === 'object') {
      BUSES.forEach(function (k) {
        const saved = Number(savedPos[k]);
        if (Number.isFinite(saved) && saved > 0.02 && scGain[k] <= 0.001) {
          scGain[k] = Math.max(0, Math.min(2.0, saved));
        }
      });
    }
    if (applyAudio) {
      BUSES.forEach(function (id) { try { applyStrip(id); } catch (_) {} });
    } else if (!_scRevSendMode) {
      BUSES.forEach(function (id) {
        const ownVal = Number.isFinite(scGain[id]) ? scGain[id] : 1;
        const f = $('scCtlFader-' + id); if (f) f.value = String(ownVal);
        const db = $('scDb-' + id); if (db) db.textContent = scDb(ownVal);
      });
    }
    const mf3 = $('scMasterFader');
    if (mf3) {
      mf3.value = String(getMasterGain());
      const md3 = $('scMasterDb'); if (md3) md3.textContent = toDb(getMasterGain());
    }
    try { syncLimiterUI(); } catch (_) {}
  };
  /* ---------------- MIXER SCENE MANAGER (Save/Recall Venue & Stage Presets) ---------------- */
  const SC_SCENES_KEY = 'sc_mixer_scenes_v1';
  let scSavedScenes = [];
  let scActiveSceneId = null;

  function scCaptureSceneSnapshot(name, existingId = null) {
    const levels = {};
    const mutes = {};
    const pans = {};
    const revSends = {};
    BUSES.forEach((k) => {
      levels[k] = Number.isFinite(scGain[k]) ? scGain[k] : 1;
      mutes[k] = !!scMute[k];
      pans[k] = Number.isFinite(state.busPan && state.busPan[k]) ? state.busPan[k] : 0;
      revSends[k] = Number.isFinite(state.busRev && state.busRev[k]) ? state.busRev[k] : 0;
    });
    return {
      id: existingId || ('scn_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6)),
      name: String(name || 'Untitled Scene').trim(),
      updatedAt: Date.now(),
      levels,
      mutes,
      solo: scSolo || null,
      pans,
      eq: typeof serializeScBusEq === 'function' ? serializeScBusEq() : null,
      rev: {
        on: !!state.revOn,
        muted: !!state.revMuted,
        amount: Number.isFinite(state.revAmount) ? state.revAmount : 0.5,
        decay: Number.isFinite(state.revDecay) ? state.revDecay : 1.6,
        sends: revSends
      },
      master: {
        gain: Number.isFinite(state.masterOutGain) ? state.masterOutGain : 1,
        on: !!masterOn,
        limiterOn: state.limiterOn !== false,
        limiterThresh: Number.isFinite(state.limiterThresh) ? state.limiterThresh : 0,
        limiterCeiling: Number.isFinite(state.limiterCeiling) ? state.limiterCeiling : -0.5
      }
    };
  }

  function scApplySceneSnapshot(scene) {
    if (!scene) return;
    scActiveSceneId = scene.id;
    scSolo = scene.solo || null;
    BUSES.forEach((k) => {
      if (scene.levels && Number.isFinite(scene.levels[k])) scGain[k] = Math.max(0, Math.min(2.0, scene.levels[k]));
      scMute[k] = !!(scene.mutes && scene.mutes[k]);
      if (scene.pans && Number.isFinite(scene.pans[k])) state.busPan[k] = scene.pans[k];
      if (k === 'perc' && scene.levels && Number.isFinite(scene.levels.perc)) {
        const v = scGain.perc;
        state.percGainL = (state.clickChannel === 'R') ? v : 0;
        state.percGainR = (state.clickChannel === 'R') ? 0 : v;
      }
    });
    document.querySelectorAll('[data-sc-mute]').forEach((b) => {
      const on = !!scMute[b.dataset.scMute];
      b.classList.toggle('is-muted', on);
      b.setAttribute('aria-pressed', String(on));
    });
    document.querySelectorAll('[data-sc-solo]').forEach((b) => {
      const on = b.dataset.scSolo === scSolo;
      b.classList.toggle('is-solo', on);
      b.setAttribute('aria-pressed', String(on));
    });
    BUSES.forEach((k) => applyStrip(k));

    if (scene.eq && typeof restoreScBusEq === 'function') {
      try { restoreScBusEq(scene.eq, true); } catch (_) {}
      scEqHydrated = true;
    }
    if (scene.rev) {
      state.revOn = !!scene.rev.on;
      state.revMuted = !!scene.rev.muted;
      if (Number.isFinite(scene.rev.amount)) state.revAmount = Math.max(0, Math.min(1, scene.rev.amount));
      if (Number.isFinite(scene.rev.decay)) state.revDecay = Math.max(0.3, Math.min(4.5, scene.rev.decay));
      if (scene.rev.sends) {
        BUSES.forEach((k) => {
          if (k === 'dataclick' || k === 'sfxiem' || k === 'metro') state.busRev[k] = 0;
          else if (Number.isFinite(scene.rev.sends[k])) state.busRev[k] = Math.max(0, Math.min(1, scene.rev.sends[k]));
        });
      }
      try { rebuildReverbImpulse(state.revDecay); } catch (_) {}
      try { scApplyRevAll(); } catch (_) {}
      try { syncReverbUI(); } catch (_) {}
    }
    if (scene.master) {
      if (Number.isFinite(scene.master.gain)) state.masterOutGain = Math.max(0, Math.min(2, scene.master.gain));
      masterOn = scene.master.on !== false;
      state.limiterOn = scene.master.limiterOn !== false;
      if (Number.isFinite(scene.master.limiterThresh)) state.limiterThresh = Math.max(-30, Math.min(0, scene.master.limiterThresh));
      if (Number.isFinite(scene.master.limiterCeiling)) state.limiterCeiling = Math.max(-12, Math.min(0, scene.master.limiterCeiling));
      try { applyLimiterSettings(); } catch (_) {}
      try { syncLimiterUI(); } catch (_) {}
      const p = $('scMasterPower'); if (p) { p.classList.toggle('is-on', masterOn); p.textContent = masterOn ? 'MASTER: ON' : 'MASTER: OFF'; }
      const mf = $('scMasterFader'); if (mf) mf.value = String(state.masterOutGain);
      const md = $('scMasterDb'); if (md) md.textContent = toDb(state.masterOutGain);
      setMaster();
    }
    loadEqUI();
    syncEqLed();
    try { scEqSyncSinglePanel(); } catch (_) {}
    try { scSyncFaderUIMode(); } catch (_) {}
    try { persistConsolePreferences(); } catch (_) {}
    scUpdateSceneButtonUI();
    renderScSceneList();
  }

  function scUpdateSceneButtonUI() {
    const btn = $('btnScScenes');
    if (!btn) return;
    const active = scSavedScenes.find((s) => s.id === scActiveSceneId);
    btn.textContent = active ? ('💾 ' + active.name) : '💾 SCENE';
  }

  async function persistScScenes() {
    try { await saveSettingToDB(SC_SCENES_KEY, { activeId: scActiveSceneId, scenes: scSavedScenes }); } catch (_) {}
  }

  function renderScSceneList() {
    const list = $('scSceneList');
    if (!list) return;
    list.innerHTML = '';
    if (!scSavedScenes.length) {
      list.innerHTML = '<div class="dim-txt" style="padding:16px;text-align:center;font-size:0.82rem;">ยังไม่มีซีนที่บันทึกไว้ — พิมพ์ชื่อสถานที่หรือพรีเซ็ตด้านบนแล้วกด "+ บันทึกซีนใหม่"</div>';
      return;
    }
    scSavedScenes.forEach((sc) => {
      const row = document.createElement('div');
      row.className = 'sc-scene-row' + (sc.id === scActiveSceneId ? ' is-active' : '');
      const info = document.createElement('div');
      info.className = 'sc-scene-info';
      const nm = document.createElement('div');
      nm.className = 'sc-scene-name';
      nm.textContent = sc.name;
      const meta = document.createElement('div');
      meta.className = 'sc-scene-meta';
      const dt = sc.updatedAt ? new Date(sc.updatedAt).toLocaleString('th-TH', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
      meta.textContent = (sc.id === scActiveSceneId ? '● กำลังใช้งาน · ' : '') + 'อัปเดต ' + dt;
      info.append(nm, meta);

      const acts = document.createElement('div');
      acts.className = 'sc-scene-actions';
      const loadBtn = document.createElement('button');
      loadBtn.type = 'button';
      loadBtn.className = 'btn-sm btn-go';
      loadBtn.textContent = 'โหลด';
      loadBtn.addEventListener('click', () => {
        scApplySceneSnapshot(sc);
        persistScScenes();
        if (typeof notify === 'function') notify('โหลดซีน "' + sc.name + '" แล้ว ✓', 2200);
        closeScSceneModal();
      });
      const updBtn = document.createElement('button');
      updBtn.type = 'button';
      updBtn.className = 'btn-sm';
      updBtn.title = 'บันทึกทับซีนนี้ด้วยค่ามิกเซอร์ปัจจุบัน';
      updBtn.textContent = 'อัปเดต';
      updBtn.addEventListener('click', async () => {
        const idx = scSavedScenes.findIndex((x) => x.id === sc.id);
        if (idx >= 0) {
          scSavedScenes[idx] = scCaptureSceneSnapshot(sc.name, sc.id);
          scActiveSceneId = sc.id;
          await persistScScenes();
          scUpdateSceneButtonUI();
          renderScSceneList();
          if (typeof notify === 'function') notify('อัปเดตซีน "' + sc.name + '" เรียบร้อย ✓', 2200);
        }
      });
      const renBtn = document.createElement('button');
      renBtn.type = 'button';
      renBtn.className = 'btn-sm';
      renBtn.title = 'ตั้งชื่อซีนใหม่';
      renBtn.textContent = 'เปลี่ยนชื่อ';
      renBtn.addEventListener('click', () => {
        if (info.querySelector('input')) return;
        const editInp = document.createElement('input');
        editInp.type = 'text';
        editInp.maxLength = 48;
        editInp.value = sc.name;
        editInp.style.cssText = 'width:100%;min-height:30px;padding:3px 7px;background:var(--well);border:1px solid var(--accent);border-radius:4px;color:var(--ink);font-size:16px;font-weight:700;';
        const commitRename = async () => {
          const nextName = editInp.value.trim();
          if (nextName && nextName !== sc.name) {
            sc.name = nextName;
            sc.updatedAt = Date.now();
            await persistScScenes();
            scUpdateSceneButtonUI();
            if (typeof notify === 'function') notify('เปลี่ยนชื่อซีนเป็น "' + nextName + '" แล้ว ✓', 2000);
          }
          renderScSceneList();
        };
        editInp.addEventListener('keydown', (ev) => {
          if (ev.key === 'Enter') { ev.preventDefault(); commitRename(); }
          else if (ev.key === 'Escape') { ev.preventDefault(); renderScSceneList(); }
        });
        editInp.addEventListener('blur', commitRename);
        nm.replaceWith(editInp);
        editInp.focus();
        editInp.select();
      });
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn-sm btn-panic';
      delBtn.textContent = '×';
      delBtn.title = 'ลบซีนนี้';
      delBtn.addEventListener('click', async () => {
        scSavedScenes = scSavedScenes.filter((x) => x.id !== sc.id);
        if (scActiveSceneId === sc.id) scActiveSceneId = null;
        await persistScScenes();
        scUpdateSceneButtonUI();
        renderScSceneList();
        if (typeof notify === 'function') notify('ลบซีน "' + sc.name + '" แล้ว', 1800);
      });
      acts.append(loadBtn, updBtn, renBtn, delBtn);
      row.append(info, acts);
      list.appendChild(row);
    });
  }

  function openScSceneModal() {
    const m = $('scSceneModal');
    if (!m) return;
    renderScSceneList();
    m.classList.add('open');
    m.setAttribute('aria-hidden', 'false');
  }
  function closeScSceneModal() {
    const m = $('scSceneModal');
    if (!m) return;
    m.classList.remove('open');
    m.setAttribute('aria-hidden', 'true');
  }
  $('btnScScenes')?.addEventListener('click', openScSceneModal);
  $('btnCloseScSceneModal')?.addEventListener('click', closeScSceneModal);
  $('scSceneModal')?.addEventListener('click', (e) => { if (e.target === $('scSceneModal')) closeScSceneModal(); });
  async function handleSaveNewScene() {
    const inp = $('scSceneNameInput');
    const raw = (inp ? inp.value : '').trim();
    const name = raw || ('ซีน ' + (scSavedScenes.length + 1));
    const snap = scCaptureSceneSnapshot(name);
    scSavedScenes.unshift(snap);
    scActiveSceneId = snap.id;
    if (inp) inp.value = '';
    await persistScScenes();
    scUpdateSceneButtonUI();
    renderScSceneList();
    if (typeof notify === 'function') notify('บันทึกซีน "' + name + '" เรียบร้อย ✓', 2400);
  }
  $('btnScSceneSaveNew')?.addEventListener('click', handleSaveNewScene);
  $('scSceneNameInput')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') handleSaveNewScene(); });
  (async () => {
    try {
      const saved = await loadSettingFromDB(SC_SCENES_KEY);
      if (saved && Array.isArray(saved.scenes)) {
        scSavedScenes = saved.scenes;
        scActiveSceneId = saved.activeId || null;
        scUpdateSceneButtonUI();
      }
    } catch (_) {}
  })();

  if (canvas) requestAnimationFrame(tick);
})();

/* =============================================================================
   BLUETOOTH FOOT SWITCH · Learn-based mapping (Keyboard-HID + Web MIDI)
   -----------------------------------------------------------------------------
   ผู้ใช้จับคู่ฟุตสวิต Bluetooth ใน การตั้งค่า → Bluetooth ของ iPad จากนั้นเข้าหน้า
   SETUP → FOOT SWITCH เลือกปุ่มที่ต้องการ → LEARN → เหยียบสวิต ระบบจะจำสัญญาณ
   (คีย์บอร์ดหรือโน้ต/CC ของ MIDI) แล้วเรียกปุ่มนั้นทันทีที่เหยียบในครั้งถัดไป
   ============================================================================= */
(function () {
  if (typeof document === 'undefined') return;
  const $ = (id) => document.getElementById(id);
  const LS_KEY = 'soulciety_footswitch_v1';

  // ปุ่มบนเวทีที่ฟุตสวิตเรียกได้ — ทุกปุ่มเรียก DOM เดิมของแอปจึงได้ logic ครบ
  const ACTIONS = [
    { id: 'playData',   label: '▶ PLAY / PAUSE DATA',                  target: () => $('playDataBtn') },
    { id: 'cue',        label: '⏮ CUE (กลับต้นเพลง)',                   target: () => $('cueTrimStartBtn') },
    { id: 'next',       label: '⏭ NEXT (เพลงถัดไป)',                    target: () => $('nextSetlistBtn') },
    { id: 'prev',       label: '⏮ PREV (เพลงก่อนหน้า)',                 target: () => $('prevSetlistBtn') },
    { id: 'metro',      label: '▶ METRO (แตะ=เล่น/หยุด · ค้าง=หยุด)',   hold: true, target: () => $('toggleBtn') },
    { id: 'tap',        label: '🎻 TAP TEMPO',                           target: () => $('tapBtn') },
    { id: 'beat1',      label: '↺ BEAT 1 SYNC',                         target: () => $('metroBeat1Btn') },
    { id: 'countin',    label: '🎙 COUNT-IN 1-2-3-4',                    target: () => $('voiceCountBtn') },
    { id: 'countnext',  label: '🎙 1-2-3-4 → NEXT (TEMPO)',             target: () => $('countInNextBtn') },
    { id: 'panic',      label: '🔴 PANIC MUTE',                          target: () => $('panicMuteBtn') },
    { id: 'autonext',   label: '🔁 AUTO-NEXT (เปิด/ปิด)',                target: () => $('autoChainBtn') },
    { id: 'stopallsfx', label: '■ STOP ALL SFX',                         target: () => $('sfxStopAllBtn') },
    { id: 'perc',       label: '🥁 PERCUSSION (เปิด/หยุด)',              target: () => $('percPlayBtn') },
    { id: 'ritard',     label: '🐢 RITARD',                              target: () => $('ritardBtn') },
    { id: 'accel',      label: '🐇 ACCEL',                               target: () => $('accelBtn') },
    { id: 'hold',       label: '✋ HOLD (Fermata)',                       target: () => $('holdFermataBtn') },
    { id: 'atempo',     label: 'A TEMPO',                                target: () => $('aTempoBtn') },
    { id: 'bar-1',      label: 'BAR JUMP -1',                            target: () => document.querySelector('[data-bar-jump="-1"]') },
    { id: 'bar+1',      label: 'BAR JUMP +1',                            target: () => document.querySelector('[data-bar-jump="+1"]') },
    { id: 'bar+4',      label: 'BAR JUMP +4',                            target: () => document.querySelector('[data-bar-jump="+4"]') },
  ];

  let mappings = {};     // { [actionId]: signal }
  let learnTarget = null; // actionId ที่กำลังรอรับสัญญาณ
  let midiOk = false;
  let midiInputs = [];
  let activePresses = {}; // signalId -> actionId (ปุ่มที่กดค้างอยู่)
  let releaseTimers = {}; // signalId -> กันกรณีอุปกรณ์ไม่ส่งสัญญาณปล่อย

  function loadMappings() {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && parsed.mappings) mappings = parsed.mappings;
      }
    } catch (_) { mappings = {}; }
  }
  function saveMappings() {
    try { localStorage.setItem(LS_KEY, JSON.stringify({ mappings })); } catch (_) {}
  }

  function signalLabel(sig) {
    if (!sig) return '—';
    if (sig.kind === 'key') return 'KEY ' + (sig.code || sig.key || '?');
    if (sig.kind === 'midi') return 'MIDI CH' + (sig.channel + 1) + (sig.type === 'cc' ? ' CC' : ' NOTE') + ' ' + sig.data1;
    return '?';
  }
  function actionOf(id) { return ACTIONS.find((a) => a.id === id); }

  function signalIdOf(sig) {
    if (!sig) return '';
    if (sig.kind === 'key') return 'key:' + (sig.code || ('k' + sig.key));
    return 'midi:' + sig.channel + ':' + sig.type + ':' + sig.data1;
  }
  function sigMatchesKey(sig, e) {
    if (!sig || sig.kind !== 'key') return false;
    if (sig.code && e.code && sig.code === e.code) return true;
    if (sig.key && e.key && sig.key === e.key) return true;
    return false;
  }
  function decodeMidi(data) {
    if (!data || data.length < 2) return null;
    const status = data[0];
    const top = status & 0xF0;
    const channel = status & 0x0F;
    const data1 = data[1];
    const data2 = data.length > 2 ? data[2] : 0;
    if (top === 0x90) return { channel, type: 'note', data1, down: data2 > 0 };
    if (top === 0x80) return { channel, type: 'note', data1, down: false };
    if (top === 0xB0) return { channel, type: 'cc', data1, down: data2 > 0 };
    return null;
  }
  function synthPointer(type, el) {
    if (!el) return;
    try {
      el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'touch', isPrimary: true }));
    } catch (_) {
      el.dispatchEvent(new Event(type, { bubbles: true, cancelable: true }));
    }
  }
  // กด (down): ปุ่มทั่วไป trigger ทันที; ปุ่มแบบค้าง (hold) ส่ง pointerdown ให้ logic เดิม (จับเวลาค้าง)
  function pressAction(action) {
    const el = (typeof action.target === 'function') ? action.target() : null;
    if (!action.hold) { el?.click(); return; }
    synthPointer('pointerdown', el);
    const sid = signalIdOf(mappings[action.id]);
    activePresses[sid] = action.id;
    clearTimeout(releaseTimers[sid]);
    releaseTimers[sid] = setTimeout(() => releaseAction(sid), 1600);
  }
  // ปล่อย (up): ปุ่มค้างจะได้ pointerup แล้ว click (ถ้ายังไม่ถูก hold-จนหยุดไปแล้ว)
  function releaseAction(sid) {
    clearTimeout(releaseTimers[sid]);
    delete releaseTimers[sid];
    const actionId = activePresses[sid];
    if (!actionId) return;
    delete activePresses[sid];
    const action = actionOf(actionId);
    if (!action) return;
    const el = (typeof action.target === 'function') ? action.target() : null;
    synthPointer('pointerup', el);
    synthPointer('pointercancel', el);
    el?.click();
  }

  function render() {
    const list = $('footswitchActionList');
    if (!list) return;
    list.textContent = '';
    for (const action of ACTIONS) {
      const sig = mappings[action.id] || null;
      const learning = learnTarget === action.id;

      const row = document.createElement('div');
      row.className = 'footswitch-row' + (learning ? ' learning' : '');

      const label = document.createElement('div');
      label.className = 'footswitch-label';
      label.textContent = action.label;

      const map = document.createElement('div');
      map.className = 'footswitch-mapping' + (sig ? '' : ' empty');
      map.textContent = learning ? '🔴 เหยียบสวิตตอนนี้…' : signalLabel(sig);

      const learnBtn = document.createElement('button');
      learnBtn.type = 'button';
      learnBtn.className = 'btn-sm ' + (learning ? 'btn-on' : 'guard');
      learnBtn.textContent = learning ? 'รอรับ…' : 'LEARN';
      learnBtn.addEventListener('click', () => startLearn(action.id));

      const clearBtn = document.createElement('button');
      clearBtn.type = 'button';
      clearBtn.className = 'btn-sm btn-panic';
      clearBtn.textContent = '×';
      clearBtn.title = 'ล้างการเชื่อมโยงนี้';
      clearBtn.disabled = !sig;
      clearBtn.addEventListener('click', () => {
        delete mappings[action.id];
        if (learnTarget === action.id) learnTarget = null;
        saveMappings();
        render();
      });

      row.append(label, map, learnBtn, clearBtn);
      list.appendChild(row);
    }
    renderMidiStatus();
  }

  function startLearn(id) {
    if (learnTarget === id) { learnTarget = null; render(); return; }
    learnTarget = id;
    render();
    focusKeyCatcher(); // iPad/iOS: ต้องมี element ที่ focus ถึงจะได้ key event จากฟุตสวิต
    if (typeof notify === 'function') notify('โหมด LEARN: เหยียบฟุตสวิตที่ต้องการเชื่อมต่อ…', 3200);
  }

  function assignSignal(sig) {
    if (!learnTarget) return false;
    const id = learnTarget;
    learnTarget = null;
    mappings[id] = sig;
    saveMappings();
    render();
    const action = actionOf(id);
    if (typeof notify === 'function') notify('เชื่อมต่อแล้ว: ' + signalLabel(sig) + ' → ' + (action ? action.label : id), 2800);
    return true;
  }

  function isEditableTarget(e) {
    if (e.target && e.target.id === 'footswitchKeyCatcher') return false;
    const tag = (e.target && e.target.tagName || '').toUpperCase();
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target && e.target.isContentEditable);
  }

  // ---- iPad/iOS keyboard-focus catcher ----
  // Safari บน iPad ส่ง key event จากคีย์บอร์ด/HID footswitch เฉพาะเมื่อมี element ที่ focus อยู่
  // (ถ้าไม่มี element focus จะไม่มี keydown/keyup เลย). จึงคงช่องล่องหนนี้ให้ focus ไว้เสมอ
  const keyCatcher = document.getElementById('footswitchKeyCatcher');
  function focusKeyCatcher() {
    if (!keyCatcher) return;
    if (document.activeElement === keyCatcher) return;
    try { keyCatcher.focus({ preventScroll: true }); } catch (_) { try { keyCatcher.focus(); } catch (__) {} }
  }
  if (keyCatcher) {
    keyCatcher.addEventListener('input', () => { keyCatcher.value = ''; });
    keyCatcher.addEventListener('keydown', (e) => { keyCatcher.value = ''; try { e.preventDefault(); } catch (_) {} });
    // คง focus หลังการแตะ เพื่อให้เหยียบสวิตใช้ได้ทุกหน้า — แต่ไม่แย่ง focus จากช่องกรอกข้อความจริง
    window.addEventListener('pointerup', (e) => {
      if (!learnTarget && Object.keys(mappings).length === 0) return;
      const t = e.target;
      let field = null;
      try { field = (t && t.closest) ? t.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]') : null; } catch (_) {}
      if (field && field !== keyCatcher) return;
      const ae = document.activeElement;
      if (ae && ae !== keyCatcher) {
        const tag = (ae.tagName || '').toUpperCase();
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || ae.isContentEditable) return;
      }
      focusKeyCatcher();
    }, false);
  }

  // คอนโทรลคีย์บอร์ด (รวมทั้งฟุตสวิตแบบคีย์บอร์ด) — capture phase เพื่อกันชนกับชอร์ตคัตเดิม
  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;

    if (e.key === 'Escape' && learnTarget) {
      learnTarget = null;
      render();
      if (typeof notify === 'function') notify('ยกเลิกโหมด LEARN', 1500);
      return;
    }

    if (!learnTarget) {
      if (isEditableTarget(e) || e.repeat) return;
      for (const action of ACTIONS) {
        const sig = mappings[action.id];
        if (sigMatchesKey(sig, e)) {
          e.preventDefault();
          e.stopImmediatePropagation();
          pressAction(action);
          return;
        }
      }
      return;
    }

    // โหมด LEARN
    if (isEditableTarget(e) || e.repeat) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    assignSignal({ kind: 'key', code: e.code || '', key: e.key || '' });
  }, true);

  // ปล่อยคีย์ (สำหรับปุ่มแบบค้างที่ต้องแยกแตะ vs ค้าง เช่น METRO)
  window.addEventListener('keyup', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    for (const action of ACTIONS) {
      const sig = mappings[action.id];
      if (sig && sig.kind === 'key' && sigMatchesKey(sig, e)) {
        releaseAction(signalIdOf(sig));
        return;
      }
    }
  }, true);

  // ---- Web MIDI (ฟุตสวิตแบบ MIDI เช่น iRig BlueBoard) ----
  function onMidiMessage(evt) {
    const m = decodeMidi(evt.data);
    if (!m) return;
    const sig = { kind: 'midi', channel: m.channel, type: m.type, data1: m.data1 };

    if (learnTarget) { if (m.down) assignSignal(sig); return; }

    for (const action of ACTIONS) {
      const mm = mappings[action.id];
      if (mm && mm.kind === 'midi' && mm.channel === m.channel && mm.type === m.type && mm.data1 === m.data1) {
        if (m.down) pressAction(action);
        else releaseAction(signalIdOf(sig));
        return;
      }
    }
  }

  function setupMidi() {
    if (!('requestMIDIAccess' in navigator)) { midiOk = false; renderMidiStatus(); return; }
    navigator.requestMIDIAccess({ sysex: false }).then((midi) => {
      midiOk = true;
      const attach = () => {
        midiInputs = [];
        for (const input of midi.inputs.values()) {
          midiInputs.push({ name: input.name || 'MIDI Device' });
          input.onmidimessage = onMidiMessage;
        }
        renderMidiStatus();
      };
      attach();
      midi.onstatechange = () => attach();
    }).catch(() => { midiOk = false; renderMidiStatus(); });
  }

  function renderMidiStatus() {
    const badge = $('footswitchMidiBadge');
    if (!badge) return;
    if (!('requestMIDIAccess' in navigator)) { badge.textContent = 'MIDI: ไม่รองรับ'; return; }
    if (midiOk && midiInputs.length) { badge.textContent = 'MIDI: ' + midiInputs.length + ' อุปกรณ์'; return; }
    if (midiOk) { badge.textContent = 'MIDI: รออุปกรณ์'; return; }
    badge.textContent = 'MIDI: —';
  }

  function init() {
    loadMappings();
    render();
    setupMidi();
    $('footswitchClearAllBtn')?.addEventListener('click', () => {
      mappings = {};
      learnTarget = null;
      saveMappings();
      render();
      if (typeof notify === 'function') notify('ล้างการเชื่อมโยงฟุตสวิตทั้งหมดแล้ว', 1800);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
