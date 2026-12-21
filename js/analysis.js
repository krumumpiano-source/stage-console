/* =============================================================================
   STAGE CONSOLE · DATA click/BPM analysis
   -----------------------------------------------------------------------------
   Used by BOTH the page (as a classic script, global SCAnalyzeClickChannelData) and
   the click-analysis worker (via importScripts). Keep this file self-contained:
   no DOM, no app state, no imports. The exported names are part of the contract —
   js/app.js and the worker resolve them by name, so do not rename them.
   ========================================================================== */
(function () {
  'use strict';

  // DJ-pro tempo estimation: normalized autocorrelation of the onset envelope.
  // IOI (real click intervals) is preferred by the caller; this supplies the period for when
  // the click onsets are too sparse or noisy, and confirms the IOI when they agree.
  function SCTempoFromOnsetAutocorr(env, N, envRate) {
    // Autocorrelation of a metronome click envelope frequently scores its sub-harmonic highest
    // (a 108 BPM click often peaks at 54, a 106 BPM click at 53) because the accent/loudness
    // pattern repeats every bar. So we never trust the global max: we take the SHORTEST lag with
    // a strong local peak (that is the true click period) and refine it with parabolic
    // interpolation for fractional BPM precision.
    if (N < 40) return 0;
    const minLag = Math.max(4, Math.round(envRate * 0.25)); // 240 BPM upper bound
    const maxLag = Math.round(envRate * 1.5);               // 40 BPM lower bound
    if (maxLag - minLag < 4 || maxLag >= N) return 0;
    let mean = 0;
    for (let i = 0; i < N; i++) mean += env[i];
    mean /= N;
    const ac = new Float32Array(maxLag + 1);
    for (let lag = minLag; lag <= maxLag; lag++) {
      let s = 0, nn = 0;
      for (let i = 0; i + lag < N; i++) { s += (env[i] - mean) * (env[i + lag] - mean); nn++; }
      ac[lag] = nn ? s / nn : 0;
    }
    let gMax = -Infinity;
    for (let lag = minLag; lag <= maxLag; lag++) if (ac[lag] > gMax) gMax = ac[lag];
    if (gMax <= 0) return 0;
    let bestLag = -1;
    for (let lag = minLag; lag < maxLag; lag++) {
      if (ac[lag] >= gMax * 0.6 && ac[lag] >= ac[lag - 1] && ac[lag] >= ac[lag + 1]) {
        bestLag = lag; break;
      }
    }
    if (bestLag < 0) {
      for (let lag = minLag; lag <= maxLag; lag++) { if (ac[lag] === gMax) { bestLag = lag; break; } }
    }
    let refined = bestLag;
    if (bestLag > minLag && bestLag < maxLag) {
      const y0 = ac[bestLag - 1], y1 = ac[bestLag], y2 = ac[bestLag + 1];
      const denom = y0 - 2 * y1 + y2;
      if (denom !== 0) {
        const delta = 0.5 * (y0 - y2) / denom;
        if (delta > -1 && delta < 1) refined = bestLag + delta;
      }
    }
    return Math.max(40, Math.min(240, envRate * 60 / refined));
  }

  // Analyse ONE channel of samples (the channel that carries the metronome click) and return
  // { found, clicks[], intervalSec, bpm }. Pure: same input -> same output, always.
  function SCAnalyzeClickChannelData(chR, sr) {
    const totalSamples = chR.length;
    const hop = Math.max(1, Math.floor(sr * 0.005)); // 5 ms frames
    const numFrames = Math.floor(totalSamples / hop);
    if (numFrames < 40) return { found: false, clicks: [], intervalSec: 0, bpm: 0 };

    // ---- Onset strength envelope: half-wave-rectified energy rise (time-domain novelty) ----
    const env = new Float32Array(numFrames);
    let maxE = 0;
    {
      let prev = 0;
      for (let f = 0; f < numFrames; f++) {
        const start = f * hop;
        const end = Math.min(totalSamples, start + hop);
        let e = 0;
        for (let i = start; i < end; i++) { const v = chR[i]; e += v * v; }
        e /= (end - start);
        const rise = Math.max(0, e - prev);
        env[f] = rise;
        if (rise > maxE) maxE = rise;
        prev = (prev + e) / 2;
      }
    }
    if (maxE < 1e-7) return { found: false, clicks: [], intervalSec: 0, bpm: 0 };
    for (let f = 0; f < numFrames; f++) env[f] /= maxE;

    // ---- DJ-pro tempo estimate: autocorrelation of the envelope + octave resolution ----
    const envRate = sr / hop; // envelope frames per second (~200 Hz)
    const bpmAC = SCTempoFromOnsetAutocorr(env, numFrames, envRate);

    // ---- Click onsets via local peak picking (feeds R-click sync + IOI cross-check) ----
    const threshold = 0.15;
    const minLockoutFrames = Math.max(1, Math.floor(0.17 / 0.005));
    const rawClicks = [];
    let lastClickFrame = -minLockoutFrames;
    for (let f = 1; f < numFrames - 1; f++) {
      if (f - lastClickFrame < minLockoutFrames) continue;
      if (env[f] >= threshold && env[f] > env[f - 1] * 1.35) {
        const searchStart = Math.max(0, (f - 1) * hop);
        const searchEnd = Math.min(totalSamples, (f + 2) * hop);
        let localPeak = 0;
        for (let i = searchStart; i < searchEnd; i++) {
          const v = Math.abs(chR[i]);
          if (v > localPeak) localPeak = v;
        }
        const onsetLevel = localPeak * 0.25;
        let onsetSample = f * hop;
        for (let i = searchStart; i < searchEnd; i++) {
          if (Math.abs(chR[i]) >= onsetLevel) { onsetSample = i; break; }
        }
        rawClicks.push(onsetSample / sr);
        lastClickFrame = f;
      }
    }

    // ---- BPM from inter-onset intervals (secondary / cross-check with the autocorr estimate) ----
    let ioiBpm = 0, intervalSec = 0;
    if (rawClicks.length >= 4) {
      const iois = [];
      for (let i = 1; i < rawClicks.length; i++) {
        const dt = rawClicks[i] - rawClicks[i - 1];
        if (dt >= 0.2 && dt <= 2.0) iois.push(dt);
      }
      if (iois.length) {
        let bestCenter = iois[0], bestCount = 0;
        const stride = Math.max(1, Math.floor(iois.length / 120));
        for (let i = 0; i < iois.length; i += stride) {
          const c = iois[i]; let count = 0;
          for (let j = 0; j < iois.length; j++) { if (Math.abs(iois[j] - c) <= c * 0.03) count++; }
          if (count > bestCount) { bestCount = count; bestCenter = c; }
        }
        let sum = 0, cnt = 0;
        for (let j = 0; j < iois.length; j++) {
          if (Math.abs(iois[j] - bestCenter) <= bestCenter * 0.03) { sum += iois[j]; cnt++; }
        }
        if (cnt > 0 && cnt / iois.length >= 0.45) {
          intervalSec = sum / cnt;
          ioiBpm = 60 / intervalSec;
        }
      }
    }

    // ---- Combine autocorrelation + IOI into the final BPM ----
    // The IOI (real metronome-click intervals) is ground truth when reliable; autocorrelation
    // confirms it and fills in when click-onset detection was too sparse / noisy.
    let bpm = 0;
    if (ioiBpm > 0) {
      bpm = (bpmAC > 0 && Math.abs(bpmAC - ioiBpm) <= Math.max(2, ioiBpm * 0.04))
        ? (bpmAC + ioiBpm) / 2
        : ioiBpm;
    } else if (bpmAC > 0) {
      bpm = bpmAC;
    }

    if (bpm >= 40 && bpm <= 240) {
      const finalInterval = intervalSec > 0 ? intervalSec : 60 / bpm;
      return { found: true, clicks: rawClicks, intervalSec: finalInterval, bpm: Number(bpm.toFixed(1)) };
    }
    return { found: false, clicks: rawClicks.length >= 4 ? rawClicks : [], intervalSec: 0, bpm: 0 };
  }

  // Classic script: expose on the global object so both the page and the worker can find them.
  const g = typeof self !== 'undefined' ? self : (typeof window !== 'undefined' ? window : this);
  if (g) {
    g.SCAnalyzeClickChannelData = SCAnalyzeClickChannelData;
    g.SCTempoFromOnsetAutocorr = SCTempoFromOnsetAutocorr;
  }
})();
