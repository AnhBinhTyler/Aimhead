/**
 * @file AimAssist.js
 * @version 3.0.0-PRO
 * @description Advanced Aim Assist Subsystem with Predictive Tracking, Recoil Compensation, and Maximum Aggressiveness.
 * @environment Shadowrocket (JS Execution Environment)
 * @author GameDev_Engineering
 */

const AIM_CONFIG = Object.freeze({
    // MAXIMUM STATS CONFIGURATION
    FOV_RADIUS: 999999,             // Infinite FOV
    SMOOTHING_TAP: 1.0,             // 100% snap instantly on tap
    SMOOTHING_HOLD: 1.0,            // 100% snap instantly on hold (zero delay)
    PREDICTION_SCALE: 1.0,          // Perfect velocity prediction
    RECOIL_COMPENSATION: 1.0,       // 100% recoil elimination
    STICKY_FRICTION: 1.0,           // Maximum crosshair stickiness
    HEAD_OFFSET_X: 0,
    HEAD_OFFSET_Y: -35,
    TAP_THRESHOLD_MS: 150,
    LOCK_ON_DELAY: 0                // Zero latency lock-on
});

/**
 * 2D Vector Mathematics Utility
 */
class Vector2 {
    constructor(x = 0, y = 0) {
        this.x = x;
        this.y = y;
    }

    static distance(v1, v2) {
        return Math.hypot(v1.x - v2.x, v1.y - v2.y);
    }

    static lerp(start, end, amount) {
        return new Vector2(
            start.x + (end.x - start.x) * amount,
            start.y + (end.y - start.y) * amount
        );
    }

    add(v) {
        return new Vector2(this.x + v.x, this.y + v.y);
    }

    subtract(v) {
        return new Vector2(this.x - v.x, this.y - v.y);
    }

    multiply(scalar) {
        return new Vector2(this.x * scalar, this.y * scalar);
    }
}

/**
 * State Management for Player Actions
 */
class PlayerState {
    constructor() {
        this.isFiring = false;
        this.fireStartTimestamp = 0;
        this.currentCrosshair = new Vector2(0, 0);
        this.recoilOffset = new Vector2(0, 0);
        this.velocity = new Vector2(0, 0);
    }

    updateFiringState(isFiringNow, timestamp) {
        if (isFiringNow && !this.isFiring) {
            this.isFiring = true;
            this.fireStartTimestamp = timestamp;
        } else if (!isFiringNow) {
            this.isFiring = false;
        }
    }

    getFiringMode(timestamp) {
        if (!this.isFiring) return 'IDLE';
        const duration = timestamp - this.fireStartTimestamp;
        return duration > AIM_CONFIG.TAP_THRESHOLD_MS ? 'HOLD' : 'TAP';
    }
}

/**
 * Target Analysis and Prediction Engine
 */
class TargetAnalyzer {
    constructor() {
        this.targetHistory = new Map(); // Tracks enemy velocities
    }

    _calculateVelocity(enemyId, currentPos, timestamp) {
        if (!this.targetHistory.has(enemyId)) {
            this.targetHistory.set(enemyId, { pos: currentPos, time: timestamp, vel: new Vector2(0, 0) });
            return new Vector2(0, 0);
        }

        const history = this.targetHistory.get(enemyId);
        const dt = (timestamp - history.time) / 1000.0; // Delta time in seconds

        if (dt > 0) {
            const velX = (currentPos.x - history.pos.x) / dt;
            const velY = (currentPos.y - history.pos.y) / dt;
            history.vel = new Vector2(velX, velY);
            history.pos = currentPos;
            history.time = timestamp;
            return history.vel;
        }
        return history.vel;
    }

    getBestTarget(crosshair, enemies, timestamp) {
        let bestTarget = null;
        let minDistance = AIM_CONFIG.FOV_RADIUS;

        for (let i = 0; i < enemies.length; i++) {
            const enemy = enemies[i];
            const enemyPos = new Vector2(enemy.x, enemy.y);
            
            // Calculate velocity for prediction
            const enemyId = enemy.id || `enemy_${i}`;
            const velocity = this._calculateVelocity(enemyId, enemyPos, timestamp);

            // Apply target prediction and head offset
            const predictedX = enemyPos.x + (velocity.x * AIM_CONFIG.PREDICTION_SCALE) + AIM_CONFIG.HEAD_OFFSET_X;
            const predictedY = enemyPos.y + (velocity.y * AIM_CONFIG.PREDICTION_SCALE) + AIM_CONFIG.HEAD_OFFSET_Y;
            const predictedHeadPos = new Vector2(predictedX, predictedY);

            const distance = Vector2.distance(crosshair, predictedHeadPos);

            if (distance < minDistance) {
                minDistance = distance;
                bestTarget = {
                    position: predictedHeadPos,
                    distance: distance,
                    velocity: velocity
                };
            }
        }

        return bestTarget;
    }
}

/**
 * Core Aim Assist Controller
 */
class AimController {
    constructor() {
        this.playerState = new PlayerState();
        this.analyzer = new TargetAnalyzer();
    }

    processFrame(requestData) {
        const timestamp = Date.now();
        const response = { ...requestData, aimAssistActive: false, lockOnTarget: null };

        // 1. Update State
        this.playerState.updateFiringState(requestData.isFiring === true, timestamp);
        if (requestData.crosshair) {
            this.playerState.currentCrosshair = new Vector2(requestData.crosshair.x, requestData.crosshair.y);
        }

        // 2. Execute Aim Assist Logic
        if (this.playerState.isFiring && requestData.enemies && Array.isArray(requestData.enemies)) {
            response.aimAssistActive = true;
            
            const firingMode = this.playerState.getFiringMode(timestamp);
            const activeSmoothFactor = firingMode === 'HOLD' ? AIM_CONFIG.SMOOTHING_HOLD : AIM_CONFIG.SMOOTHING_TAP;

            const target = this.analyzer.getBestTarget(this.playerState.currentCrosshair, requestData.enemies, timestamp);

            if (target) {
                // Apply instantaneous max interpolation (Snap)
                let newCrosshair = Vector2.lerp(
                    this.playerState.currentCrosshair, 
                    target.position, 
                    activeSmoothFactor
                );

                // Anti-Recoil Compensation Injection
                if (requestData.recoil && AIM_CONFIG.RECOIL_COMPENSATION > 0) {
                    newCrosshair.y -= (requestData.recoil.y || 0) * AIM_CONFIG.RECOIL_COMPENSATION;
                    newCrosshair.x -= (requestData.recoil.x || 0) * AIM_CONFIG.RECOIL_COMPENSATION;
                }

                this.playerState.currentCrosshair = newCrosshair;
                response.lockOnTarget = target.position;
            }
        }

        // 3. Serialize Output
        response.crosshair = {
            x: Number(this.playerState.currentCrosshair.x.toFixed(4)),
            y: Number(this.playerState.currentCrosshair.y.toFixed(4))
        };
        response.telemetry = {
            mode: this.playerState.getFiringMode(timestamp),
            ping: 0 // Max stat simulation implies 0 latency
        };

        return response;
    }
}

// ==========================================
// SHADOWROCKET EXECUTION ENVIRONMENT BOOTSTRAP
// ==========================================

try {
    const rawBody = typeof $request !== 'undefined' && $request.body ? $request.body : "{}";
    const requestData = JSON.parse(rawBody);
    
    // Initialize Singleton Controller
    if (typeof globalThis.aimControllerInstance === 'undefined') {
        globalThis.aimControllerInstance = new AimController();
    }
    
    const processedData = globalThis.aimControllerInstance.processFrame(requestData);
    
    if (typeof $done !== 'undefined') {
        $done({
            status: "HTTP/1.1 200 OK",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(processedData)
        });
    } else {
        console.log(JSON.stringify(processedData, null, 2));
    }
} catch (fatalError) {
    if (typeof $done !== 'undefined') {
        $done({ 
            status: "HTTP/1.1 500 Internal Server Error",
            body: JSON.stringify({ error: "AimAssist Kernel Panic", details: fatalError.message }) 
        });
    }
}