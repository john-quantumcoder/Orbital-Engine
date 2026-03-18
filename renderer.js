class Renderer {
    constructor(canvas) {
        this.canvas = canvas;
        // Optimization: Disable alpha for the main context to speed up fillRect calls
        this.ctx = canvas.getContext('2d', { alpha: false, desynchronized: true }); 
        this.width = canvas.width;
        this.height = canvas.height;
        
        // Sorting queue for Painter's Algorithm
        this.drawQueue = [];
        
        // Static Buffer for HUD elements to reduce draw calls
        this.uiAlpha = 0;
        this.scanlinePos = 0;
    }

    render(engine) {
        const { camera, world, sector, energy, warpActive, isWarningActive } = engine;
        const ctx = this.ctx;

        // 1. FRAME RESET
        // Deep space depth color
        ctx.fillStyle = '#01020a'; 
        ctx.fillRect(0, 0, this.width, this.height);

        // 2. BACKGROUND LAYER (Horizon & Atmosphere)
        // This is rendered first as it's at infinity
        if (world && typeof world.renderHorizon === 'function') {
            world.renderHorizon(ctx, camera, this.width, this.height, sector);
        }

        // 3. STARFIELD PASS
        // We render stars before the queue because they are always "behind" everything
        if (engine.renderStars) {
            engine.renderStars();
        }

        // 4. PIPELINE: COLLECTION
        this.drawQueue = [];
        this.collectTerrain(engine);
        this.collectStructures(engine);
        this.collectTargets(engine);

        // 5. THE PAINTER'S ALGORITHM
        // Sort objects so the furthest (highest depth) are drawn first
        this.drawQueue.sort((a, b) => b.depth - a.depth);

        // 6. PIPELINE: EXECUTION
        ctx.lineCap = 'round';
        this.drawQueue.forEach(obj => {
            if (obj.depth < 2500) { // Culling distant invisible points
                obj.draw(ctx);
            }
        });

        // 7. FX ENGINE INTEGRATION
        if (engine.fx && typeof engine.fx.render === 'function') {
            engine.fx.render(ctx, this.width, this.height);
        }

        // 8. POST-PROCESS & UI
        if (warpActive) this.drawWarpEffect(engine);
        if (camera.isCrashed) this.drawGlitchOverlay();
        
        this.drawHUD(engine);
        this.drawScanlines();
    }

    collectTerrain(engine) {
        const { camera, world, sector } = engine;
        const spacing = 55; // Matching OrbitalEngine config
        const range = 16;   // Render radius in grid units

        const anchorX = Math.floor(camera.x / spacing);
        const anchorY = Math.floor(camera.y / spacing);

        for (let x = anchorX - range; x < anchorX + range; x++) {
            for (let y = anchorY - range; y < anchorY + range; y++) {
                const wx = x * spacing;
                const wy = y * spacing;
                const wz = world.getHeight(wx * 0.002, wy * 0.002, sector);

                const proj = camera.project(wx, wy, wz, this.width, this.height);

                if (proj && proj.visible) {
                    const color = world.getBiomeColor(wz, proj.depth, false, sector);
                    const depthValue = proj.depth;
                    
                    this.drawQueue.push({
                        depth: depthValue,
                        draw: (ctx) => {
                            const size = Math.max(1.2, (400 / depthValue) * 1.5);
                            ctx.fillStyle = color;
                            ctx.fillRect(proj.x - size/2, proj.y - size/2, size, size);
                            
                            // Occasional Grid Lines (X-Axis)
                            if (x % 2 === 0) {
                                let nx = wx + spacing;
                                let p2 = camera.project(nx, wy, world.getHeight(nx * 0.002, wy * 0.002, sector), this.width, this.height);
                                if (p2 && p2.visible) {
                                    ctx.strokeStyle = color;
                                    ctx.lineWidth = Math.max(0.5, 1.0 - (depthValue / 1500));
                                    ctx.beginPath();
                                    ctx.moveTo(proj.x, proj.y);
                                    ctx.lineTo(p2.x, p2.y);
                                    ctx.stroke();
                                }
                            }
                        }
                    });
                }
            }
        }
    }

    collectStructures(engine) {
        const { camera, world, sector } = engine;
        const spacing = 55;
        const range = 14;

        const anchorX = Math.floor(camera.x / spacing);
        const anchorY = Math.floor(camera.y / spacing);

        for (let x = anchorX - range; x < anchorX + range; x++) {
            for (let y = anchorY - range; y < anchorY + range; y++) {
                const wx = x * spacing;
                const wy = y * spacing;
                const struct = world.getStructure(wx, wy, sector);

                if (struct) {
                    const wz = world.getHeight(wx * 0.002, wy * 0.002, sector);
                    const base = camera.project(wx, wy, wz, this.width, this.height);
                    
                    if (base && base.visible) {
                        const tip = camera.project(wx, wy, wz + struct.height, this.width, this.height);
                        const color = world.getBiomeColor(wz, base.depth, true, sector);

                        this.drawQueue.push({
                            depth: base.depth,
                            draw: (ctx) => {
                                ctx.strokeStyle = color;
                                const scaleAdjust = Math.max(0.5, base.scale * 0.08);
                                ctx.lineWidth = (struct.type === 'MONOLITH' ? 5 : 2.5) * scaleAdjust;
                                
                                ctx.beginPath();
                                ctx.moveTo(base.x, base.y);
                                ctx.lineTo(tip.x, tip.y);
                                ctx.stroke();

                                // Structure "Cap" or Beacon
                                if (struct.type === 'MONOLITH') {
                                    ctx.fillStyle = '#fff';
                                    ctx.globalAlpha = 0.6 + Math.sin(Date.now() * 0.005) * 0.4;
                                    ctx.fillRect(tip.x - 2, tip.y - 2, 4, 4);
                                    ctx.globalAlpha = 1.0;
                                }
                            }
                        });
                    }
                }
            }
        }
    }

    collectTargets(engine) {
        const { camera, world, sector } = engine;
        const spacing = 55;
        const range = 20;

        const anchorX = Math.floor(camera.x / spacing);
        const anchorY = Math.floor(camera.y / spacing);

        for (let x = anchorX - range; x < anchorX + range; x++) {
            for (let y = anchorY - range; y < anchorY + range; y++) {
                const wx = x * spacing;
                const wy = y * spacing;
                const target = world.getTarget(wx, wy, sector);

                if (target && !target.collected) {
                    const proj = camera.project(target.x, target.y, target.z, this.width, this.height);
                    if (proj && proj.visible) {
                        this.drawQueue.push({
                            depth: proj.depth,
                            draw: (ctx) => {
                                const time = Date.now() * 0.008;
                                const pulse = Math.sin(time + x) * 6;
                                const size = (28 + pulse) * (proj.scale * 0.12);
                                const alpha = Math.max(0, 1.1 - proj.depth / 1600);
                                
                                ctx.strokeStyle = `hsla(${190 + (sector * 35)}, 100%, 75%, ${alpha})`;
                                ctx.lineWidth = 3;
                                ctx.beginPath();
                                ctx.arc(proj.x, proj.y, size, 0, Math.PI * 2);
                                ctx.stroke();
                                
                                // Inner geometric core
                                ctx.lineWidth = 1;
                                ctx.strokeRect(proj.x - size/2, proj.y - size/2, size, size);
                            }
                        });
                    }
                }
            }
        }
    }

    drawWarpEffect(engine) {
        const ctx = this.ctx;
        const speedRatio = Math.min(1.0, engine.camera.speed / engine.camera.maxSpeed);
        
        ctx.save();
        const grad = ctx.createRadialGradient(this.width/2, this.height/2, 50, this.width/2, this.height/2, this.width);
        grad.addColorStop(0, 'rgba(0, 242, 255, 0)');
        grad.addColorStop(0.7, 'rgba(0, 50, 100, 0.05)');
        grad.addColorStop(1, `rgba(0, 242, 255, ${0.2 * speedRatio})`);
        
        ctx.fillStyle = grad;
        ctx.globalCompositeOperation = 'screen';
        ctx.fillRect(0, 0, this.width, this.height);
        ctx.restore();
    }

    drawGlitchOverlay() {
        const ctx = this.ctx;
        ctx.save();
        for (let i = 0; i < 5; i++) {
            ctx.fillStyle = `rgba(255, 0, 120, ${Math.random() * 0.15})`;
            ctx.fillRect(0, Math.random() * this.height, this.width, Math.random() * 30);
        }
        ctx.restore();
    }

    drawHUD(engine) {
        const { camera, sector, score, highScore } = engine;
        const ctx = this.ctx;
        const cx = this.width / 2;
        const cy = this.height / 2;

        ctx.save();
        
        // 1. HEADER DATA
        ctx.font = "bold 14px 'Courier New', monospace";
        ctx.textAlign = "center";
        ctx.shadowBlur = 4;
        ctx.shadowColor = "#0ff";
        
        ctx.fillStyle = "rgba(0, 242, 255, 0.9)";
        ctx.fillText(`PROXIMA_V_SECTOR: 0${sector}`, cx, 40);
        
        ctx.fillStyle = "rgba(255, 255, 255, 0.8)";
        ctx.font = "11px 'Courier New', monospace";
        ctx.fillText(`SCORE: ${Math.floor(score).toLocaleString()}`, cx, 58);

        // 2. FLIGHT INSTRUMENTATION (PFD)
        ctx.translate(cx, cy);
        
        // Dynamic Drift Indicator
        const driftX = -camera.vel.yaw * 1800;
        const driftY = -camera.vel.pitch * 1800;
        ctx.strokeStyle = "rgba(0, 242, 255, 0.8)";
        ctx.lineWidth = 1.5;
        
        ctx.beginPath();
        ctx.arc(driftX, driftY, 10, 0, Math.PI * 2);
        ctx.moveTo(driftX - 18, driftY); ctx.lineTo(driftX + 18, driftY);
        ctx.moveTo(driftX, driftY - 18); ctx.lineTo(driftX, driftY + 18);
        ctx.stroke();

        // Roll Rotation for Horizon
        ctx.rotate(-camera.roll);

        // Horizon Crosshair
        ctx.strokeStyle = "rgba(0, 242, 255, 0.5)";
        ctx.beginPath();
        ctx.moveTo(-80, 0); ctx.lineTo(-40, 0); ctx.lineTo(-40, 10);
        ctx.moveTo(80, 0); ctx.lineTo(40, 0); ctx.lineTo(40, 10);
        ctx.stroke();

        // Pitch Ladder
        const pitchOffset = camera.pitch * 280;
        ctx.font = "10px monospace";
        ctx.fillStyle = "rgba(0, 242, 255, 0.6)";
        for (let i = -6; i <= 6; i++) {
            if (i === 0) continue;
            let py = -i * 60 + (pitchOffset % 60);
            let alpha = 1.0 - Math.abs(py / 180);
            if (alpha > 0) {
                ctx.globalAlpha = alpha;
                ctx.beginPath();
                ctx.moveTo(-25, py); ctx.lineTo(25, py);
                ctx.stroke();
                ctx.fillText(Math.abs(i * 10), 40, py + 4);
            }
        }

        ctx.restore();
    }

    drawScanlines() {
        this.scanlinePos = (this.scanlinePos + 2) % this.height;
        this.ctx.fillStyle = 'rgba(0, 242, 255, 0.03)';
        this.ctx.fillRect(0, this.scanlinePos, this.width, 2);
    }

    resize(w, h) {
        this.width = w;
        this.height = h;
    }
}