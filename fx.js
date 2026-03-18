class FXEngine {
    constructor(camera) {
        this.camera = camera;
        this.particles = []; 
        this.fogParticles = []; 
        this.sparks = []; 
        this.shockwaves = []; 
        
        this.config = {
            streakCount: 185, // Increased for denser high-speed star fields
            fogCount: 100,     // Denser atmospheric layer
            cubeSize: 1200,   // Expanded boundary for extreme speed physics
            fogHeight: 150,
            maxSparks: 250,   // Higher cap for massive chain reactions
            gravity: 0.22,    // Sharper debris drop for realism
            friction: 0.98    // Air resistance for explosion debris
        };
        
        this.init();
    }

    init() {
        // Initialize high-speed space dust / streaks with varied depth and jitter
        for (let i = 0; i < this.config.streakCount; i++) {
            this.particles.push({
                x: (Math.random() - 0.5) * this.config.cubeSize,
                y: (Math.random() - 0.5) * this.config.cubeSize,
                z: (Math.random() - 0.5) * this.config.cubeSize,
                life: Math.random(),
                size: Math.random() * 2.0 + 0.5,
                opacity: 0.25 + Math.random() * 0.5,
                jitter: Math.random() * 0.05
            });
        }

        // Initialize low-altitude atmospheric fog/vapor with advanced density maps
        for (let i = 0; i < this.config.fogCount; i++) {
            this.fogParticles.push({
                x: (Math.random() - 0.5) * (this.config.cubeSize * 2.5),
                y: (Math.random() - 0.5) * (this.config.cubeSize * 2.5),
                z: Math.random() * this.config.fogHeight,
                size: 6 + Math.random() * 10,
                driftSeed: Math.random() * Math.PI * 2,
                opacity: 0.15 + Math.random() * 0.25,
                phase: Math.random() * Math.PI,
                speedMult: 0.8 + Math.random() * 0.4
            });
        }
    }

    createExplosion(x, y, z, color = "255, 0, 120", count = 50) {
        // Add a tactical shockwave ring with expansion physics
        this.shockwaves.push({
            x: x, y: y, z: z,
            radius: 8,
            maxRadius: 180,
            life: 1.2,
            growth: 0.12,
            color: color
        });

        // Generates directional debris on impact with randomized burst velocities
        for (let i = 0; i < count; i++) {
            const force = 12 + Math.random() * 18;
            const theta = Math.random() * Math.PI * 2;
            const phi = Math.acos((Math.random() * 2) - 1);
            
            if (this.sparks.length < this.config.maxSparks) {
                this.sparks.push({
                    x: x, 
                    y: y, 
                    z: z,
                    vx: force * Math.sin(phi) * Math.cos(theta),
                    vy: force * Math.sin(phi) * Math.sin(theta),
                    vz: force * Math.cos(phi),
                    life: 1.0 + Math.random() * 0.7,
                    decay: 0.01 + Math.random() * 0.02,
                    color: color,
                    rotation: Math.random() * Math.PI,
                    spin: (Math.random() - 0.5) * 0.2
                });
            }
        }
    }

    update() {
        const time = Date.now() * 0.001;
        const half = this.config.cubeSize / 2;
        
        // Extract camera state for physics calculations
        const speed = this.camera.speed || 0;
        const vx = Math.sin(this.camera.yaw) * speed;
        const vy = Math.cos(this.camera.yaw) * speed;
        const vz = -Math.sin(this.camera.pitch) * speed;

        // Particle Cube Wrapping Logic with boundary padding
        this.particles.forEach(p => {
            p.x -= vx; p.y -= vy; p.z -= vz;
            
            // Jitter for 'shimmer' effect
            p.x += (Math.random() - 0.5) * p.jitter;

            if (p.x > half) p.x -= this.config.cubeSize;
            else if (p.x < -half) p.x += this.config.cubeSize;
            
            if (p.y > half) p.y -= this.config.cubeSize;
            else if (p.y < -half) p.y += this.config.cubeSize;
            
            if (p.z > half) p.z -= this.config.cubeSize;
            else if (p.z < -half) p.z += this.config.cubeSize;
        });

        // Advanced atmospheric drift and oscillation for fog particles
        this.fogParticles.forEach(p => {
            const driftSpeed = time * p.speedMult;
            p.x += Math.sin(driftSpeed + p.driftSeed) * 0.25;
            p.y += Math.cos(driftSpeed + p.driftSeed) * 0.25;
            p.x -= vx; p.y -= vy; 
            
            const fogArea = this.config.cubeSize * 1.1;
            if (p.x > fogArea) p.x -= fogArea * 2.2;
            else if (p.x < -fogArea) p.x += fogArea * 2.2;
            
            if (p.y > fogArea) p.y -= fogArea * 2.2;
            else if (p.y < -fogArea) p.y += fogArea * 2.2;
        });

        // Update shockwaves lifecycle and expansion rate
        for (let i = this.shockwaves.length - 1; i >= 0; i--) {
            const sw = this.shockwaves[i];
            sw.radius += (sw.maxRadius - sw.radius) * sw.growth;
            sw.life -= 0.035;
            if (sw.life <= 0) this.shockwaves.splice(i, 1);
        }

        // Decay Sparks / Debris with air friction and gravity influence
        for (let i = this.sparks.length - 1; i >= 0; i--) {
            const s = this.sparks[i];
            s.vx *= this.config.friction;
            s.vy *= this.config.friction;
            s.vz *= this.config.friction;
            
            s.x += s.vx; s.y += s.vy; s.z += s.vz;
            s.vz -= this.config.gravity; 
            s.rotation += s.spin;
            s.life -= s.decay;
            
            if (s.life <= 0) this.sparks.splice(i, 1);
        }
    }

    render(ctx, width, height, sector = 1) {
        ctx.save();
        const speedFactor = Math.abs(this.camera.speed || 0);
        
        // Dynamic Sector Coloring (Shift hue by depth)
        const hue = 180 + ((sector - 1) * 52);
        const primaryColor = `hsla(${hue}, 100%, 75%,`;

        // Render Speed Streaks with velocity-based stretching
        this.particles.forEach(p => {
            const wx = this.camera.x + p.x;
            const wy = this.camera.y + p.y;
            const wz = this.camera.z + p.z;
            const proj = this.camera.project(wx, wy, wz, width, height);

            if (proj && proj.visible) {
                const depthFade = Math.max(0, 1 - (proj.depth / (this.config.cubeSize * 0.95)));
                ctx.strokeStyle = `${primaryColor} ${depthFade * p.opacity * 0.55})`;
                ctx.lineWidth = speedFactor > 16 ? 3.5 : 1.5;
                
                ctx.beginPath();
                ctx.moveTo(proj.x, proj.y);
                const trailLen = 1.5 + (speedFactor * 0.8);
                
                const trail = this.camera.project(
                    wx - (this.camera.velocityVector.x * trailLen),
                    wy - (this.camera.velocityVector.y * trailLen),
                    wz - (this.camera.velocityVector.z * trailLen),
                    width, height
                );

                if (trail) ctx.lineTo(trail.x, trail.y);
                ctx.stroke();
            }
        });

        // Render Expanding Shockwaves
        this.shockwaves.forEach(sw => {
            const proj = this.camera.project(sw.x, sw.y, sw.z, width, height);
            if (proj && proj.visible) {
                ctx.strokeStyle = `rgba(${sw.color}, ${sw.life})`;
                ctx.lineWidth = 3 * sw.life;
                ctx.beginPath();
                ctx.arc(proj.x, proj.y, sw.radius * proj.scale * 0.12, 0, Math.PI * 2);
                ctx.stroke();
            }
        });

        // Render Explosion Sparks with localized glow
        this.sparks.forEach(s => {
            const proj = this.camera.project(s.x, s.y, s.z, width, height);
            if (proj && proj.visible) {
                const sSize = 4.0 * proj.scale * s.life;
                ctx.fillStyle = `rgba(${s.color}, ${s.life})`;
                ctx.shadowBlur = 8 * s.life;
                ctx.shadowColor = `rgb(${s.color})`;
                ctx.fillRect(proj.x - sSize/2, proj.y - sSize/2, sSize, sSize);
                ctx.shadowBlur = 0; 
            }
        });

        // Render Atmospheric Fog with density pulsing and distance culling
        if (this.camera.z < 700) {
            this.fogParticles.forEach(p => {
                const proj = this.camera.project(this.camera.x + p.x, this.camera.y + p.y, p.z, width, height);
                if (proj && proj.visible && proj.depth < 1500) {
                    const altFade = Math.max(0, 1 - (p.z / this.config.fogHeight));
                    const distFade = Math.max(0, 1 - (proj.depth / 1500));
                    const pulse = 0.75 + Math.sin(Date.now() * 0.0015 + p.phase) * 0.25;
                    
                    ctx.fillStyle = `hsla(${hue + 25}, 85%, 60%, ${altFade * distFade * p.opacity * pulse})`;
                    ctx.beginPath();
                    ctx.arc(proj.x, proj.y, p.size * proj.scale * 0.1, 0, Math.PI * 2);
                    ctx.fill();
                }
            });
        }
        ctx.restore();
    }
}