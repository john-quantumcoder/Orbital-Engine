class OrbitalEngine {
    constructor() {
        this.canvas = document.getElementById('mainCanvas');
        this.ctx = this.canvas.getContext('2d');
        
        // --- HUD & UI ELEMENT MAPPING ---
        this.fpsEl = document.getElementById('fps-val');
        this.coordEl = document.getElementById('coord-val');
        this.speedEl = document.getElementById('speed-val');
        this.altEl = document.getElementById('alt-val');
        this.pitchEl = document.getElementById('pitch-val');
        this.statusEl = document.getElementById('status-text');
        this.warningOverlay = document.getElementById('warning-overlay');
        this.uiLayer = document.getElementById('ui-container');
        this.energyEl = document.getElementById('energy-bar');
        if (!this.energyEl) console.warn('Energy bar element not found');

        this.width = 0;
        this.height = 0;
        this.lastTime = 0;

        // --- PROGRESSION & TELEMETRY ---
        this.distance = 0;
        this.sector = 1; 
        this.score = 0;
        this.energy = 100;
        this.maxEnergy = 100;
        this.warpActive = false; // Internal state for the warp filter logic
        this.highScore = parseFloat(localStorage.getItem('orbital_high_score')) || 0;

        // --- CORE MODULES ---
        this.world = new WorldGenerator();
        this.camera = new Camera();
        this.audio = new OrbitalAudio();
        this.fx = new FXEngine(this.camera);
        // We integrate the new Renderer here, which we will define in renderer.js
        this.renderer = new Renderer(this.canvas);

        this.config = {
            gridSize: 26,
            spacing: 55,     
            renderDist: 1500,
            starCount: 220, // Increased density for depth
            baseFOV: 450,
            warpThreshold: 16.5 // Refined distortion threshold
        };

        this.stars = [];
        this.generateStars();
        this.isWarningActive = false;

        this.init();
    }

    init() {
        // Handle window scaling
        window.addEventListener('resize', () => this.resize());
        this.resize();

        // Pointer Lock & Audio context initiation on first interaction
        this.canvas.addEventListener('click', () => {
            if (!document.pointerLockElement) {
                this.canvas.requestPointerLock();
                this.audio.init();
                this.log("SENSORS_LOCKED: MANUAL_PILOT_ACTIVE");
            }
        });

        this.log("ATMOSPHERE_LOADED: PROXIMA_B_SURFACE");
        this.animate(0);
    }

    generateStars() {
        // Generates deterministic starfield relative to current view
        this.stars = [];
        for (let i = 0; i < this.config.starCount; i++) {
            this.stars.push({
                x: Math.random() * 2400 - 1200,
                y: Math.random() * 2400 - 1200,
                z: Math.random() * 1200 + 600,
                size: Math.random() * 2.2 + 0.5,
                brightness: Math.random() * 0.8 + 0.2
            });
        }
    }

    resize() {
        this.width = this.canvas.width = window.innerWidth;
        this.height = this.canvas.height = window.innerHeight;
        // Sync the renderer dimensions
        if (this.renderer) {
            this.renderer.width = this.width;
            this.renderer.height = this.height;
        }
    }

    log(msg) {
        const consoleLog = document.getElementById('log-console');
        if (!consoleLog) return;
        const div = document.createElement('div');
        div.className = 'log-line';
        // Detailed timestamp log for the console panel
        div.innerText = `[${new Date().toLocaleTimeString([], {hour12: false})}] > ${msg}`;
        consoleLog.prepend(div);
        // Maintain scrollback limit
        if(consoleLog.childNodes.length > 9) consoleLog.lastChild.remove();
    }

    updateHUD() {
        // Standard Telemetry Updates
        if(this.coordEl) this.coordEl.innerText = `${Math.floor(this.camera.x)}, ${Math.floor(this.camera.y)}, ${Math.floor(this.camera.z)}`;
        if(this.speedEl) this.speedEl.innerText = Math.abs(Math.floor(this.camera.speed * 14.5));
        if(this.altEl) this.altEl.innerText = Math.floor(this.camera.z);
        if(this.pitchEl) this.pitchEl.innerText = (this.camera.pitch * (180/Math.PI)).toFixed(1) + "°";

        // Energy Bar logic with critical warning state
        if (this.energyEl) {
            this.energyEl.style.width = `${this.energy}%`;
            if (this.energy < 25) {
                this.energyEl.style.background = '#ff0078';
                this.energyEl.classList.add('low-energy-blink');
            } else {
                this.energyEl.style.background = '#00f2ff';
                this.energyEl.classList.remove('low-energy-blink');
            }
        }

        // Logic for Pilot Status feedback
        if (this.camera.isCrashed) {
            this.statusEl.innerText = "SYSTEM_REBOOTING...";
            this.statusEl.className = "danger glitch";
            if(this.uiLayer) this.uiLayer.classList.add('shake');
        } else if (this.energy <= 0) {
            this.statusEl.innerText = "CRITICAL: NO_ENERGY";
            this.statusEl.className = "danger";
        } else if (this.isWarningActive) {
            this.statusEl.innerText = "WARNING: IMPACT_IMMINENT";
            this.statusEl.className = "danger";
            if(this.uiLayer) this.uiLayer.classList.remove('shake');
        } else {
            this.statusEl.innerText = "NOMINAL";
            this.statusEl.className = "white";
            if(this.uiLayer) this.uiLayer.classList.remove('shake');
        }
    }

    // --- RE-IMPLEMENTED RENDER METHODS (Internal for now, to be moved to Renderer.js) ---

    renderTacticalHUD() {
        const cx = this.width / 2;
        const cy = this.height / 2;
        const roll = this.camera.roll;
        this.ctx.save();
        
        // 1. Distance & Score Display
        this.ctx.font = "bold 14px 'Courier New', monospace";
        this.ctx.textAlign = "center";
        this.ctx.fillStyle = "rgba(0, 242, 255, 0.8)";
        this.ctx.fillText(`SECTOR: 0${this.sector} | SCORE: ${Math.floor(this.score)}`, cx, 40);
        this.ctx.fillStyle = "rgba(255, 0, 120, 0.6)";
        this.ctx.font = "10px 'Courier New', monospace";
        this.ctx.fillText(`RECORD: ${Math.floor(this.highScore)}`, cx, 55);

        this.ctx.translate(cx, cy);
        
        // Drift / Vector Indicator
        const driftX = -this.camera.vel.yaw * 1400;
        const driftY = -this.camera.vel.pitch * 1400;
        this.ctx.strokeStyle = "rgba(0, 242, 255, 0.7)";
        this.ctx.lineWidth = 1.5;
        this.ctx.beginPath();
        this.ctx.moveTo(driftX - 12, driftY); this.ctx.lineTo(driftX + 12, driftY);
        this.ctx.moveTo(driftX, driftY - 12); this.ctx.lineTo(driftX, driftY + 12);
        this.ctx.stroke();

        this.ctx.rotate(-roll);
        
        // Horizon Wings (Static Aircraft Reference)
        this.ctx.strokeStyle = "rgba(0, 242, 255, 0.4)";
        this.ctx.beginPath();
        this.ctx.moveTo(-65, 0); this.ctx.lineTo(-35, 0); this.ctx.lineTo(-35, 6);
        this.ctx.stroke();
        this.ctx.beginPath();
        this.ctx.moveTo(65, 0); this.ctx.lineTo(35, 0); this.ctx.lineTo(35, 6);
        this.ctx.stroke();

        // Pitch Ladder Bars
        const pitchOffset = this.camera.pitch * 220;
        for(let i = -6; i <= 6; i++) {
            if (i === 0) continue;
            let py = -i * 65 + (pitchOffset % 65);
            this.ctx.globalAlpha = 1.1 - Math.abs(py / 160);
            this.ctx.beginPath();
            this.ctx.moveTo(-25, py); this.ctx.lineTo(25, py);
            this.ctx.stroke();
        }
    }

    renderStars() {
        this.ctx.fillStyle = "#fff";
        // Batch render stars by depth for better performance
        const visibleStars = [];
        for (const star of this.stars) {
            const p = this.camera.project(star.x + this.camera.x, star.y + this.camera.y, star.z + this.camera.z, this.width, this.height);
            if (p && p.visible) {
                visibleStars.push({ ...star, ...p });
            }
        }
        
        // Sort by depth and render
        visibleStars.sort((a, b) => b.depth - a.depth);
        for (const star of visibleStars) {
            this.ctx.globalAlpha = (1.1 - (star.depth / 2200)) * star.brightness;
            this.ctx.fillRect(star.x, star.y, star.size, star.size);
        }
        this.ctx.globalAlpha = 1.0;
    }

    renderGlitch() {
        // Post-crash visual noise effect
        const imageData = this.ctx.createImageData(this.width, this.height);
        const data = imageData.data;
        for (let i = 0; i < data.length; i += 4) {
            const v = Math.random() * 255;
            data[i] = v; data[i+1] = v; data[i+2] = v; data[i+3] = 55;
        }
        this.ctx.putImageData(imageData, 0, 0);
    }

    // --- MAIN LOOP ---

    animate(timeStamp) {
        // Calculate Delta Time (standardized to 60fps)
        const dt = Math.min(2.0, (timeStamp - this.lastTime) / 16.67);
        this.lastTime = timeStamp;
        if (dt > 0 && this.fpsEl) this.fpsEl.innerText = Math.round(60 / dt);

        // Adjust FOV based on speed for kinetic feel
        this.camera.fov = this.config.baseFOV + (Math.abs(this.camera.speed) * 5.5);

        if (!this.camera.isCrashed) {
            // Engine Energy & Distance Logic
            if (Math.abs(this.camera.speed) > 0.4) {
                // Scaling energy drain based on Sector difficulty
                const drainFactor = 0.035 + (this.sector * 0.006);
                this.energy -= drainFactor * dt;
                this.distance += (Math.abs(this.camera.speed) * 0.12) * dt;
            }

            // Forced stall if energy reaches zero
            if (this.energy <= 0) {
                this.energy = 0;
                this.camera.speed *= 0.994;
                this.camera.vel.pitch += 0.007;
            }

            // DETAILED COLLISION CHECK FOR TARGET NODES
            const gridX = Math.round(this.camera.x / 55) * 55;
            const gridY = Math.round(this.camera.y / 55) * 55;
            const target = this.world.getTarget(gridX, gridY, this.sector);
            
            if (target && !target.collected) {
                const distSq = (this.camera.x - target.x)**2 + (this.camera.y - target.y)**2 + (this.camera.z - target.z)**2;
                
                if (distSq < 6000) { // Optimized sphere check
                    target.collected = true;
                    this.energy = Math.min(100, this.energy + 38);
                    this.score += 180 * this.sector;
                    this.audio.playSyncSFX();
                    this.fx.createExplosion(target.x, target.y, target.z, "0, 242, 255", 32);
                    this.log(`NODE_SYNC: SECTOR_0${this.sector} [+${180 * this.sector}pts]`);
                }
            }

            // SECTOR PROGRESSION LOGIC
            const nextSectorThreshold = 1400 * this.sector;
            if (this.distance > nextSectorThreshold) {
                this.sector++;
                this.log(`WARP_JUMP: ENTERING_SECTOR_0${this.sector}`);
                this.generateStars(); // Refresh starfield
            }

            // Update High Score persistency
            if (this.distance > this.highScore) {
                this.highScore = this.distance;
                localStorage.setItem('orbital_high_score', this.highScore);
            }
        }

        // PHYSICAL COLLISION LOGIC
        const collision = this.world.checkCollision(this.camera.x, this.camera.y, this.camera.z, this.sector);
        if (collision.hit && !this.camera.isCrashed) {
            this.camera.crash();
            this.log(`COLLISION: ${collision.type}`);
            this.fx.createExplosion(this.camera.x, this.camera.y, this.camera.z, "255, 0, 120", 65);
        }

        // Update Sub-Modules
        this.camera.update(this.energy, this.sector); 
        this.fx.update();
        this.audio.update(Math.abs(this.camera.speed), (collision.hit || this.camera.isCrashed));

        // --- RENDER PASS ---
        // Use the dedicated renderer for better performance
        this.renderer.render(this);
        
        // Fallback HUD rendering if renderer fails
        if (!this.camera.isCrashed && this.renderer.ctx) {
            this.renderTacticalHUD();
        }

        // Applying Post-Process Warp Filter via CSS for performance
        this.warpActive = Math.abs(this.camera.speed) > this.config.warpThreshold;
        this.canvas.style.filter = this.warpActive ? "url(#warp)" : "none";

        // Global visual state for the HUD warning system
        if (this.camera.isCrashed) {
            this.renderGlitch();
            this.warningOverlay.style.display = "block";
            this.warningOverlay.innerText = "CRITICAL_FAILURE: REBOOTING";
        } else {
            this.isWarningActive = collision.hit || (this.camera.z < 115);
            this.warningOverlay.style.display = this.isWarningActive ? "block" : "none";
            this.warningOverlay.innerText = "TERRAIN_COLLISION_IMMINENT";
        }

        this.updateHUD();
        requestAnimationFrame((t) => this.animate(t));
    }
}

// Global Engine Instance
const engine = new OrbitalEngine();