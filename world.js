class WorldGenerator {
    constructor() {
        this.seed = Math.random() * 100;
        this.config = {
            amplitude: 165,
            frequency: 0.011, // Broader landscapes for high-speed flight
            octaves: 8,       // Increased for micro-detail in terrain
            persistence: 0.52,
            lacunarity: 2.15,
            erosion: 0.85     // Sharper ridges and deeper valleys
        };
        
        // Caching systems for performance optimization
        this.structureCache = new Map();
        this.targetCache = new Map();
        this.sectorState = new Map(); // Tracks environmental changes per sector
        
        // Animation and state timers
        this.atmospherePulse = 0;
        this.weatherShift = 0;
        this.noiseTable = new Float32Array(256).map(() => Math.random());
    }

    // Deterministic LCG-based noise with internal permutation
    getNoise(x, y) {
        const X = Math.sin(x * 12.9898 + y * 78.233 + this.seed) * 43758.5453;
        return (X - Math.floor(X));
    }

    // Implementation of Quintic Interpolation for smooth C2 continuity
    smoothNoise(x, y) {
        let ix = Math.floor(x);
        let iy = Math.floor(y);
        let fx = x - ix;
        let fy = y - iy;
        
        // Quintic S-curve: 6t^5 - 15t^4 + 10t^3
        let ux = fx * fx * fx * (fx * (6 * fx - 15) + 10);
        let uy = fy * fy * fy * (fy * (6 * fy - 15) + 10);

        let a = this.getNoise(ix, iy);
        let b = this.getNoise(ix + 1, iy);
        let c = this.getNoise(ix, iy + 1);
        let d = this.getNoise(ix + 1, iy + 1);

        const res = a * (1 - ux) * (1 - uy) +
                   b * ux * (1 - uy) +
                   c * (1 - ux) * uy +
                   d * ux * uy;
        return res;
    }

    // Fractional Brownian Motion (fBm) with Ridged Multi-fractal pass
    getHeight(x, y, sector = 1) {
        let total = 0;
        let freq = this.config.frequency;
        // Terrain scale intensifies as the player progresses through sectors
        let amp = this.config.amplitude * (1 + (sector - 1) * 0.28);
        let maxValue = 0;

        for (let i = 0; i < this.config.octaves; i++) {
            let n = this.smoothNoise(x * freq, y * freq);
            
            // Ridged Noise Pass: Inverts the noise to create sharp mountain peaks
            n = 1.0 - Math.abs(n * 2.0 - 1.0);
            n = Math.pow(n, this.config.erosion);
            
            total += n * amp;
            maxValue += amp;
            amp *= this.config.persistence;
            freq *= this.config.lacunarity;
        }

        let result = total / maxValue;
        // Apply non-linear "Valley" curve for better flight paths between peaks
        const heightCurve = 1.2 + (sector * 0.12);
        result = Math.pow(result, 2.9) * (this.config.amplitude * heightCurve);
        
        return result;
    }

    // Procedural structure generation with sector-based density scaling
    getStructure(wx, wy, sector = 1) {
        const key = `${Math.floor(wx)}|${Math.floor(wy)}`;
        if (this.structureCache.has(key)) return this.structureCache.get(key);

        const spawnChance = this.getNoise(wx * 0.85, wy * 0.85);
        // Density increases as the game gets harder
        const sectorDensity = 0.992 - (sector * 0.0015); 

        if (spawnChance > sectorDensity) {
            const typeRoll = this.getNoise(wx * 0.22, wy * 0.22);
            let structure;

            // Varied archetypes for visual storytelling and obstacle mechanics
            if (typeRoll > 0.80) {
                structure = {
                    height: 180 + (this.getNoise(wx, wy) * 220 * sector),
                    width: 75 + (this.getNoise(wy, wx) * 55),
                    type: 'FORAMEN', x: wx, y: wy,
                    isPassable: false,
                    colorShift: this.getNoise(wx, 1)
                };
            } else if (typeRoll > 0.40) {
                structure = {
                    height: 650 + (this.getNoise(wx, wy) * 950),
                    width: 25 + (this.getNoise(wy, wx) * 18),
                    type: 'OBELISK', x: wx, y: wy,
                    isPassable: false,
                    colorShift: this.getNoise(wx, 2)
                };
            } else {
                structure = {
                    height: 280 + (this.getNoise(wx, wy) * 450),
                    width: 40 + (this.getNoise(wy, wx) * 50),
                    type: 'PYLON', x: wx, y: wy,
                    isPassable: false,
                    colorShift: this.getNoise(wx, 3)
                };
            }

            this.structureCache.set(key, structure);
            return structure;
        }
        return null;
    }

    // Target (Energy Orb) placement using high-frequency noise clusters
    getTarget(wx, wy, sector = 1) {
        const key = `${Math.floor(wx)}|${Math.floor(wy)}`;
        if (this.targetCache.has(key)) return this.targetCache.get(key);

        const spawnNoise = this.getNoise(wx * 0.58, wy * 0.58);
        // Orbs spawn in high-elevation regions predominantly
        if (spawnNoise > 0.981 && spawnNoise < 0.989) {
            const groundH = this.getHeight(wx * 0.002, wy * 0.002, sector);
            const target = {
                x: wx,
                y: wy,
                // Adaptive Altitude: Targets are placed relative to the rugged terrain
                z: groundH + 70 + (this.getNoise(wx, wy) * (160 + sector * 25)),
                collected: false,
                id: key,
                pulseOffset: Math.random() * Math.PI,
                value: 125 * sector
            };
            this.targetCache.set(key, target);
            return target;
        }
        return null;
    }

    // Atmospheric rendering with altitude-dependent light scattering
    renderHorizon(ctx, camera, width, height, sector = 1) {
        const horizonShift = (camera.pitch * (camera.fov * 0.92));
        const horizonY = (height / 2) + horizonShift;
        const altFactor = Math.max(0, Math.min(1, camera.z / 1500));
        
        // Hue shifts per sector for distinct planet vibes
        const hue = 190 + (sector - 1) * 60;
        this.atmospherePulse += 0.012;
        this.weatherShift += 0.005;
        
        const gradient = ctx.createRadialGradient(
            width / 2, horizonY, 0,
            width / 2, horizonY, width * 1.4
        );
        
        // Light scattering: Atmosphere becomes darker/thinner at high altitudes
        const glowStrength = 0.28 - (altFactor * 0.22) + (Math.sin(this.atmospherePulse) * 0.025);
        gradient.addColorStop(0, `hsla(${hue}, 100%, 78%, ${glowStrength})`);
        gradient.addColorStop(0.35, `hsla(${hue + 25}, 65%, 12%, 0.18)`);
        gradient.addColorStop(0.7, `hsla(${hue + 45}, 80%, 5%, 0.05)`);
        gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
        
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, width, height);

        // Distant Horizon Line with dynamic transparency
        ctx.strokeStyle = `hsla(${hue}, 100%, 88%, ${0.42 * (1 - altFactor)})`;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(0, horizonY);
        ctx.lineTo(width, horizonY);
        ctx.stroke();
    }

    // Multi-layered Biome coloring with Depth-Fog integration
    getBiomeColor(z, depth, isStructure = false, sector = 1) {
        const maxDrawDistance = 2200;
        let fog = Math.max(0, Math.min(1, 1 - (depth / maxDrawDistance)));
        const hueBase = 190 + (sector - 1) * 68;

        if (isStructure) {
            // Neon-tech colors for artificial objects
            return `hsla(${hueBase - 45}, 100%, 82%, ${fog})`;
        }

        // Height-based stratification (Snow peaks, rock slopes, dark valleys)
        if (z > 200) {
            return `hsla(${hueBase + 5}, 95%, 90%, ${fog})`; 
        } else if (z > 110) {
            return `hsla(${hueBase}, 75%, 55%, ${fog})`;      
        } else if (z > 45) {
            return `hsla(${hueBase + 25}, 55%, 28%, ${fog})`; 
        } else {
            return `hsla(${hueBase + 50}, 45%, 12%, ${fog})`; 
        }
    }

    // Spatial Hashing Collision detection for high-performance physics
    checkCollision(cx, cy, cz, sector = 1) {
        const groundHeight = this.getHeight(cx * 0.002, cy * 0.002, sector);
        const hullBuffer = 16; // Ship size safety radius

        // 1. Terrain Collision (Floor)
        if (cz <= groundHeight + hullBuffer) {
            return { hit: true, type: 'TERRAIN', impactZ: groundHeight };
        }

        // 2. Localized Structure Grid Check (Avoids O(n) search)
        const spacing = 55;
        const gridX = Math.floor(cx / spacing) * spacing;
        const gridY = Math.floor(cy / spacing) * spacing;

        // Check 3x3 grid around player position
        for (let ox = -1; ox <= 1; ox++) {
            for (let oy = -1; oy <= 1; oy++) {
                const wx = gridX + (ox * spacing);
                const wy = gridY + (oy * spacing);
                const struct = this.getStructure(wx, wy, sector);

                if (struct) {
                    const dx = cx - struct.x;
                    const dy = cy - struct.y;
                    const hitRadius = struct.width * 0.95;
                    
                    // Cylindrical hitbox calculation
                    if ((dx * dx + dy * dy) < (hitRadius * hitRadius)) {
                        const baseElevation = this.getHeight(struct.x * 0.002, struct.y * 0.002, sector);
                        if (cz < baseElevation + struct.height) {
                            return { 
                                hit: true, 
                                type: `STRUCT_${struct.type}`,
                                x: struct.x,
                                y: struct.y
                            };
                        }
                    }
                }
            }
        }
        return { hit: false };
    }
}