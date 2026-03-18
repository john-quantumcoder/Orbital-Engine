class OrbitalAudio {
    constructor() {
        this.ctx = null; 
        this.masterGain = null;
        this.oscillator = null;
        this.noiseNode = null;
        this.filter = null;
        
        this.initialized = false;
        this.baseHz = 60; 
        this.lastCrashState = false; 
        this.warningTimer = 0; // NEW: For energy alerts
    }

    init() {
        if (this.initialized) return;

        try {
            this.ctx = new (window.AudioContext || window.webkitAudioContext)();
            this.masterGain = this.ctx.createGain();
            this.masterGain.gain.value = 0.15; 
            this.masterGain.connect(this.ctx.destination);

            this.oscillator = this.ctx.createOscillator();
            this.oscillator.type = 'sawtooth';
            this.oscillator.frequency.setValueAtTime(this.baseHz, this.ctx.currentTime);
            
            this.filter = this.ctx.createBiquadFilter();
            this.filter.type = "lowpass";
            this.filter.frequency.value = 400;
            this.filter.Q.value = 8; 

            this.oscillator.connect(this.filter);
            this.filter.connect(this.masterGain);
            this.oscillator.start();

            this.noiseNode = this.createWindNode();
            this.windGain = this.ctx.createGain();
            this.windGain.gain.value = 0; 
            
            this.windFilter = this.ctx.createBiquadFilter();
            this.windFilter.type = "highpass";
            this.windFilter.frequency.value = 1000;

            this.noiseNode.connect(this.windFilter);
            this.windFilter.connect(this.windGain);
            this.windGain.connect(this.masterGain);

            this.initialized = true;
            console.log("AUDIO_SUBSYSTEM: ONLINE");
        } catch (e) {
            console.error("AUDIO_BLOCKED: Interact with canvas first.");
        }
    }

    createWindNode() {
        const bufferSize = 2 * this.ctx.sampleRate;
        const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
        const output = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
            output[i] = Math.random() * 2 - 1;
        }
        const whiteNoise = this.ctx.createBufferSource();
        whiteNoise.buffer = buffer;
        whiteNoise.loop = true;
        whiteNoise.start();
        return whiteNoise;
    }

    playSyncSFX() {
        if (!this.initialized) return;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(880, this.ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(1760, this.ctx.currentTime + 0.1);
        g.gain.setValueAtTime(0.2, this.ctx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + 0.4);
        osc.connect(g);
        g.connect(this.masterGain);
        osc.start();
        osc.stop(this.ctx.currentTime + 0.4);
    }

    // NEW: Low fuel warning "Beep"
    playWarningSFX() {
        if (!this.initialized) return;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(440, this.ctx.currentTime);
        g.gain.setValueAtTime(0.1, this.ctx.currentTime);
        g.gain.linearRampToValueAtTime(0, this.ctx.currentTime + 0.1);
        osc.connect(g);
        g.connect(this.masterGain);
        osc.start();
        osc.stop(this.ctx.currentTime + 0.1);
    }

    playCrashSFX() {
        if (!this.initialized) return;
        const osc = this.ctx.createOscillator();
        const noise = this.ctx.createBufferSource();
        noise.buffer = this.noiseNode.buffer;
        const g = this.ctx.createGain();
        const filter = this.ctx.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.setValueAtTime(2000, this.ctx.currentTime);
        filter.frequency.exponentialRampToValueAtTime(40, this.ctx.currentTime + 0.4);
        osc.type = 'square';
        osc.frequency.setValueAtTime(100, this.ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(10, this.ctx.currentTime + 0.4);
        g.gain.setValueAtTime(0.4, this.ctx.currentTime);
        g.gain.linearRampToValueAtTime(0, this.ctx.currentTime + 0.4);
        osc.connect(filter);
        noise.connect(filter);
        filter.connect(g);
        g.connect(this.ctx.destination);
        osc.start();
        osc.stop(this.ctx.currentTime + 0.4);
    }

    update(speed, isCrashed, energy = 100) { // Added energy parameter
        if (!this.initialized) return;

        if (isCrashed && !this.lastCrashState) {
            this.playCrashSFX();
        }
        this.lastCrashState = isCrashed;

        if (isCrashed || energy <= 0) {
            // Engine stutters or dies
            const targetHz = energy <= 0 ? 20 : 10;
            this.oscillator.frequency.setTargetAtTime(targetHz, this.ctx.currentTime, 0.1);
            this.windGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
            return;
        }

        // Handle Low Energy Warning Beeps
        if (energy < 20) {
            this.warningTimer++;
            if (this.warningTimer > 60) { // Every 1 second at 60fps
                this.playWarningSFX();
                this.warningTimer = 0;
            }
        }

        const pitchFreq = this.baseHz + (speed * 8);
        this.oscillator.frequency.setTargetAtTime(pitchFreq, this.ctx.currentTime, 0.1);

        const filterFreq = 400 + (speed * 120);
        this.filter.frequency.setTargetAtTime(Math.min(12000, filterFreq), this.ctx.currentTime, 0.1);

        const windVol = Math.min(0.5, (speed / 28) * 0.4);
        this.windGain.gain.setTargetAtTime(windVol, this.ctx.currentTime, 0.1);
        
        const windF = 800 + (speed * 60);
        this.windFilter.frequency.setTargetAtTime(Math.min(10000, windF), this.ctx.currentTime, 0.1);
    }
}