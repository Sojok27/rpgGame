// Sound effects synthesized with the Web Audio API. No audio files, nothing to download,
// and nothing to license. Each effect is a small recipe of oscillators and filtered noise.

const sfx = (() => {
    const MUTE_KEY = "dragons-reckoning-muted";
    let ctx = null;
    let master = null;
    let noiseBuffer = null;
    let muted = false;
    try { muted = localStorage.getItem(MUTE_KEY) === "1"; } catch { /* storage unavailable */ }

    function ensureContext() {
        if (ctx) return ctx;
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = 0.55;
        master.connect(ctx.destination);
        const seconds = 1.5;
        noiseBuffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
        const data = noiseBuffer.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
        return ctx;
    }

    // Browsers only let audio start after a user gesture; wake the context on the first one.
    function unlock() {
        const c = ensureContext();
        if (c && c.state === "suspended") c.resume();
    }
    ["pointerdown", "keydown"].forEach(evt => document.addEventListener(evt, unlock, { passive: true }));

    function env(gainNode, t, attack, peak, decay) {
        const g = gainNode.gain;
        g.cancelScheduledValues(t);
        g.setValueAtTime(0.0001, t);
        g.linearRampToValueAtTime(peak, t + attack);
        g.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    }

    function tone({ type = "sine", from, to = from, at = 0, attack = 0.005, decay = 0.2, peak = 0.3, slide = "exp" }) {
        const t = ctx.currentTime + at;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(from, t);
        if (to !== from) {
            if (slide === "exp") osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + attack + decay);
            else osc.frequency.linearRampToValueAtTime(to, t + attack + decay);
        }
        env(gain, t, attack, peak, decay);
        osc.connect(gain).connect(master);
        osc.start(t);
        osc.stop(t + attack + decay + 0.05);
    }

    function noise({ at = 0, attack = 0.005, decay = 0.15, peak = 0.3, filter = "highpass", freq = 1000, q = 0.7, sweepTo = null }) {
        const t = ctx.currentTime + at;
        const src = ctx.createBufferSource();
        src.buffer = noiseBuffer;
        const biquad = ctx.createBiquadFilter();
        biquad.type = filter;
        biquad.frequency.setValueAtTime(freq, t);
        if (sweepTo) biquad.frequency.exponentialRampToValueAtTime(sweepTo, t + attack + decay);
        biquad.Q.value = q;
        const gain = ctx.createGain();
        env(gain, t, attack, peak, decay);
        src.connect(biquad).connect(gain).connect(master);
        src.start(t);
        src.stop(t + attack + decay + 0.05);
    }

    const recipes = {
        click:  () => tone({ type: "square", from: 1800, decay: 0.03, peak: 0.05 }),
        slash:  () => { noise({ filter: "bandpass", freq: 2500, sweepTo: 600, decay: 0.18, peak: 0.35, q: 1.2 }); tone({ type: "triangle", from: 900, to: 200, decay: 0.12, peak: 0.12 }); },
        heavy:  () => { noise({ filter: "lowpass", freq: 900, sweepTo: 150, decay: 0.3, peak: 0.5 }); tone({ type: "sawtooth", from: 180, to: 50, decay: 0.3, peak: 0.3 }); },
        crit:   () => { recipes.slash(); tone({ type: "sine", from: 1400, to: 2200, at: 0.05, decay: 0.25, peak: 0.18 }); tone({ type: "sine", from: 2100, to: 3200, at: 0.1, decay: 0.3, peak: 0.12 }); },
        miss:   () => noise({ filter: "bandpass", freq: 600, sweepTo: 1800, decay: 0.25, peak: 0.2, q: 2 }),
        hurt:   () => { tone({ type: "sawtooth", from: 140, to: 55, decay: 0.25, peak: 0.35 }); noise({ filter: "lowpass", freq: 700, decay: 0.12, peak: 0.3 }); },
        monsterHit: () => { tone({ type: "square", from: 300, to: 90, decay: 0.15, peak: 0.2 }); noise({ filter: "lowpass", freq: 1500, sweepTo: 300, decay: 0.12, peak: 0.25 }); },
        fire:   () => { noise({ filter: "lowpass", freq: 2500, sweepTo: 400, attack: 0.03, decay: 0.55, peak: 0.4, q: 0.5 }); tone({ type: "sawtooth", from: 90, to: 60, decay: 0.5, peak: 0.12 }); },
        poison: () => [0, 0.08, 0.16].forEach((at, i) => tone({ type: "sine", from: 520 - i * 90, to: 380 - i * 90, at, decay: 0.12, peak: 0.15 })),
        stun:   () => { tone({ type: "triangle", from: 2600, to: 2400, decay: 0.5, peak: 0.15 }); tone({ type: "sine", from: 3900, decay: 0.4, peak: 0.08, at: 0.02 }); },
        defend: () => { tone({ type: "square", from: 1100, to: 900, decay: 0.08, peak: 0.12 }); noise({ filter: "highpass", freq: 3000, decay: 0.08, peak: 0.2 }); },
        heal:   () => [0, 0.09, 0.18].forEach((at, i) => tone({ type: "sine", from: [523, 659, 784][i], decay: 0.3, peak: 0.16, at })),
        coin:   () => { tone({ type: "sine", from: 1760, decay: 0.12, peak: 0.15 }); tone({ type: "sine", from: 2349, decay: 0.25, peak: 0.15, at: 0.07 }); },
        equip:  () => { noise({ filter: "highpass", freq: 2000, decay: 0.05, peak: 0.2 }); tone({ type: "square", from: 700, to: 500, decay: 0.06, peak: 0.08 }); },
        levelup: () => [523, 659, 784, 1047].forEach((f, i) => tone({ type: "triangle", from: f, decay: 0.35, peak: 0.2, at: i * 0.11 })),
        roar:   () => { tone({ type: "sawtooth", from: 70, to: 110, attack: 0.1, decay: 0.8, peak: 0.35 }); tone({ type: "sawtooth", from: 105, to: 140, attack: 0.1, decay: 0.8, peak: 0.2, at: 0.02 }); noise({ filter: "lowpass", freq: 500, attack: 0.1, decay: 0.8, peak: 0.3 }); },
        charge: () => { tone({ type: "sawtooth", from: 60, to: 240, attack: 0.3, decay: 0.7, peak: 0.25, slide: "linear" }); noise({ filter: "bandpass", freq: 300, sweepTo: 1600, attack: 0.3, decay: 0.7, peak: 0.2, q: 3 }); },
        death:  () => { tone({ type: "sawtooth", from: 220, to: 40, attack: 0.05, decay: 1.6, peak: 0.3 }); tone({ type: "sine", from: 110, to: 30, attack: 0.05, decay: 1.8, peak: 0.25, at: 0.1 }); noise({ filter: "lowpass", freq: 400, attack: 0.2, decay: 1.4, peak: 0.25 }); },
        monsterDeath: () => { tone({ type: "square", from: 400, to: 60, decay: 0.5, peak: 0.2 }); noise({ filter: "lowpass", freq: 1200, sweepTo: 200, decay: 0.5, peak: 0.3 }); },
        victory: () => [[523, 0], [659, 0.12], [784, 0.24], [1047, 0.36], [1319, 0.6]].forEach(([f, at]) => tone({ type: "triangle", from: f, decay: 0.45, peak: 0.2, at })),
        flee:   () => noise({ filter: "bandpass", freq: 400, sweepTo: 3000, decay: 0.35, peak: 0.25, q: 1.5 }),
        summon: () => { tone({ type: "sawtooth", from: 900, to: 300, decay: 0.4, peak: 0.15 }); noise({ filter: "highpass", freq: 1500, decay: 0.3, peak: 0.2 }); }
    };

    function play(name) {
        if (muted || !recipes[name]) return;
        const c = ensureContext();
        if (!c || c.state !== "running") return;
        try { recipes[name](); } catch { /* audio is best-effort */ }
    }

    function setMuted(value) {
        muted = value;
        try { localStorage.setItem(MUTE_KEY, muted ? "1" : "0"); } catch { /* storage unavailable */ }
        return muted;
    }

    return { play, setMuted, isMuted: () => muted };
})();
