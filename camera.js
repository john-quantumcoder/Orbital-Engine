class Camera {
    constructor() {
        // 1. POSITION & ORIENTATION
        this.x = 0;
        this.y = 0;
        this.z = 250; 
        this.yaw = 0;   
        this.pitch = 0.3; 
        this.roll = 0; 
        this.fov = 480; // Slightly widened for better peripheral speed sensation

        // 2. PHYSICS ENGINE
        this.vel = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0 };
        this.speed = 0;       
        this.maxSpeed = 38;   
        this.accel = 0.92;    
        this.friction = 0.982; 
        this.velocityVector = { x: 0, y: 0, z: 0 }; // Required for FX Engine streaks

        // 3. STATE & EFFECTS
        this.isCrashed = false;
        this.rebootTimer = 0;
        this.bobCycle = 0; 
        this.shake = 0; 
        this.hasFuel = true;
        this.gForce = 0; // New: Tracks vertical stress for screen FX
        this.altitudeDrag = 0;

        // 4. INPUT STATE
        this.keys = {};
        this.initListeners();
    }

    initListeners() {
        window.addEventListener('keydown', (e) => this.keys[e.key.toLowerCase()] = true);
        window.addEventListener('keyup', (e) => this.keys[e.key.toLowerCase()] = false);
        
        window.addEventListener('mousemove', (e) => {
            if (document.pointerLockElement && !this.isCrashed) {
                // Adaptive sensitivity: faster you go, the "heavier" the ship feels
                const speedMult = 1 + (Math.abs(this.speed) / this.maxSpeed);
                const sens = 0.00075 * (this.fov / 450) / speedMult;
                this.vel.yaw -= e.movementX * sens;
                this.vel.pitch -= e.movementY * sens;
            }
        });
    }

    crash(impactType = 'GENERAL') {
        if (this.isCrashed) return;
        this.isCrashed = true;
        
        // Impact physics based on type
        this.speed = impactType === 'TERRAIN' ? -2.5 : -1.0; 
        this.rebootTimer = 100; 
        this.shake = 45; 
        
        // Violent tumble physics
        const force = 0.5 + Math.random();
        this.vel.yaw = (Math.random() - 0.5) * force;
        this.vel.pitch = (Math.random() - 0.5) * force;
        this.vel.roll = (Math.random() - 0.5) * force * 2.5;
    }

    update(currentEnergy, sector = 1) {
        this.hasFuel = currentEnergy > 0;
        const dt = 1.0; // Delta time constant

        if (this.isCrashed) {
            this.rebootTimer--;
            if (this.rebootTimer <= 0) {
                this.isCrashed = false;
                // Auto-recovery altitude boost
                if (this.z < 120) this.z += (150 - this.z) * 0.1; 
            }
            // Rapid decay of movement
            this.speed *= 0.88;
            this.shake *= 0.82;
            this.vel.roll *= 0.97;
            this.vel.pitch += 0.005; // Tumble downward
        } else {
            // --- THRUST & DRAG ---
            if (this.keys['w'] && this.hasFuel) {
                this.speed += this.accel;
            } else if (this.keys['s']) {
                this.speed -= this.accel * 0.7;
            }
            
            // Lateral strafing/rudder controls
            if (this.keys['a']) this.vel.yaw += 0.014;
            if (this.keys['d']) this.vel.yaw -= 0.014;

            // --- ATMOSPHERIC PHYSICS ---
            // Thinner air at high alt = less drag, but less lift
            this.altitudeDrag = Math.max(0, (this.z - 500) * 0.0001);
            const effectiveFriction = this.friction + this.altitudeDrag;

            // --- FLAME-OUT & GRAVITY ---
            if (!this.hasFuel) {
                this.vel.pitch += 0.012; // Nose heavy
                this.speed *= 0.975;
                this.vel.roll += 0.004; // Spiral of doom
            }

            // --- GROUND EFFECT (Cushioning) ---
            if (this.z < 150 && this.hasFuel && this.pitch > 0) {
                const proximity = (150 - this.z) / 150;
                this.vel.pitch -= 0.008 * Math.pow(proximity, 2);
            }

            // --- DYNAMIC VIEW BOBBING ---
            this.bobCycle += 0.035 + (Math.abs(this.speed) * 0.018);
            const bobIntensity = (this.speed / this.maxSpeed);
            this.z += Math.sin(this.bobCycle) * 0.85 * bobIntensity;

            // Engine vibration intensity
            this.shake = (Math.abs(this.speed) / this.maxSpeed) * 2.2;
            
            // G-Force calculation for visual feedback (pitch changes)
            this.gForce = this.vel.pitch * this.speed * 5;
        }

        // --- MOMENTUM SYSTEM ---
        this.speed = Math.max(-this.maxSpeed/3, Math.min(this.maxSpeed, this.speed * this.friction));
        this.vel.yaw *= 0.80;
        this.vel.pitch *= 0.80;

        // Dynamic Banking (Roll follows Yaw)
        const targetRoll = (-this.vel.yaw * 22) + (this.gForce * 0.5);
        this.roll += (targetRoll - this.roll) * 0.12;

        this.yaw += this.vel.yaw;
        this.pitch += this.vel.pitch;

        // Mechanical Safety Limits
        const PITCH_LIMIT = Math.PI / 2.15;
        if (this.pitch > PITCH_LIMIT) this.pitch = PITCH_LIMIT;
        if (this.pitch < -PITCH_LIMIT) this.pitch = -PITCH_LIMIT;

        // --- CONVERT TO 3D DIRECTION VECTOR ---
        const cosP = Math.cos(this.pitch);
        this.velocityVector.x = Math.sin(this.yaw) * cosP;
        this.velocityVector.y = Math.cos(this.yaw) * cosP;
        this.velocityVector.z = -Math.sin(this.pitch);

        // Update World Position
        this.x += this.velocityVector.x * this.speed;
        this.y += this.velocityVector.y * this.speed;
        this.z += this.velocityVector.z * this.speed;
    }

    project(worldX, worldY, worldZ, screenWidth, screenHeight) {
        let dx = worldX - this.x;
        let dy = worldY - this.y;
        let dz = worldZ - this.z;

        // Camera Shake implementation
        if (this.shake > 0.15) {
            const intensity = this.shake;
            dx += (Math.random() - 0.5) * intensity;
            dy += (Math.random() - 0.5) * intensity;
            dz += (Math.random() - 0.5) * intensity;
        }

        // 1. World Space -> Camera Space (Yaw)
        const cosY = Math.cos(-this.yaw);
        const sinY = Math.sin(-this.yaw);
        const rx = dx * cosY - dy * sinY;
        const ry = dx * sinY + dy * cosY;

        // 2. Camera Space -> Pitch Rotation
        const cosP = Math.cos(-this.pitch);
        const sinP = Math.sin(-this.pitch);
        const tx = rx;
        const ty = ry * cosP - dz * sinP;
        const tz = ry * sinP + dz * cosP;

        // 3. Screen Space -> Roll Rotation
        const cosR = Math.cos(this.roll);
        const sinR = Math.sin(this.roll);
        const finalX = tx * cosR - ty * sinR;
        const finalY = tx * sinR + ty * cosR;

        // Near-plane culling to prevent inverse projection
        const NEAR_CLIP = 8;
        if (tz <= NEAR_CLIP) return null;

        const projectionScale = this.fov / tz;
        const screenX = finalX * projectionScale + screenWidth / 2;
        const screenY = finalY * projectionScale + screenHeight / 2;

        return {
            x: screenX,
            y: screenY,
            scale: projectionScale,
            depth: tz,
            // Visibility range with overdraw padding
            visible: (screenX > -screenWidth * 0.5 && screenX < screenWidth * 1.5 && 
                      screenY > -screenHeight * 0.5 && screenY < screenHeight * 1.5)
        };
    }
}