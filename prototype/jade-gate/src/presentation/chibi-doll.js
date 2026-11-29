/**
 * Cute Q-Mode (2-head-tall Chibi Doll) 60fps Walking & Sprint Animator for Roam Mode.
 *
 * Uses dedicated hand-crafted 2-head chibi doll sprites (`assets/chibi/<id>.jpg`)
 * with 3-band articulated head-bob / body-waddle / kicking-boot animation, AND
 * synthesizes matching 2-head chibi dolls (anime head crop + cute animated cel-shaded
 * chibi tunic & stepping boots) for any character without a dedicated chibi file yet.
 */
import {
  chibiSpritePath,
  chibiStripPath,
  isekaiPortraitPath,
  getCutoutCanvasSync,
  getSpriteStripFramesSync,
  facingSignFor,
} from "../platform/isekai-sprite.js";

/**
 * Pure deterministic 10 FPS (5 frames per 0.5s) chibi walk/sprint frame selector.
 * Walking cycles at exact 10 FPS (`5 sprites / 0.5s`), Qinggong sprint at 14 FPS, sneaking at 6 FPS.
 */
export function selectChibiWalkFrame({ moving = false, sprinting = false, sneaking = false, timeS = 0, phaseOffset = 0, frameCount = 5 } = {}) {
  const count = Math.max(1, frameCount | 0);
  if (!moving) return 0;
  const fps = sprinting ? 14 : sneaking ? 6 : 10;
  const idx = Math.floor(Math.max(0, timeS + phaseOffset * 0.1) * fps);
  return idx % count;
}

/**
 * Pure deterministic kinematics for Q-Mode Chibi locomotion (property-testable in Node!).
 * Returns bounce height, body waddle tilt, forward sprint lean, squash/stretch, and leg swing.
 */
export function computeChibiStride({ moving = false, sprinting = false, sneaking = false, timeS = 0, phaseOffset = 0 } = {}) {
  const cadence = sprinting ? 17.5 : sneaking ? 6.2 : 11.2;
  const phase = timeS * cadence + phaseOffset;
  if (!moving) {
    const idle = Math.sin(timeS * 3.1 + phaseOffset);
    return {
      hopPx: 0,
      tiltDeg: idle * 1.4,
      leanDeg: 0,
      headBobPx: idle * 1.6,
      squashX: 1 - idle * 0.018,
      squashY: 1 + idle * 0.022,
      legSwing: 0,
      shadowScale: 1,
    };
  }
  const stepWave = Math.sin(phase);
  const absStep = Math.abs(stepWave);
  const hopAmp = sprinting ? 12 : sneaking ? 3.5 : 7.5;
  const hopPx = absStep * hopAmp;
  const tiltAmp = sprinting ? 8.5 : sneaking ? 3.5 : 6.2;
  const leanDeg = sprinting ? 16 : sneaking ? 8 : 5;
  const impactSquash = absStep < 0.25 ? 0.08 : -0.04;
  return {
    hopPx,
    tiltDeg: stepWave * tiltAmp,
    leanDeg,
    headBobPx: Math.sin(phase - 0.55) * (sprinting ? 4.5 : 2.6),
    squashX: 1 + impactSquash,
    squashY: 1 - impactSquash,
    legSwing: stepWave,
    shadowScale: Math.max(0.65, 1 - absStep * (sprinting ? 0.28 : 0.18)),
  };
}

/** Draw a synthesized cute 2-head chibi doll body + boots + cropped 17–18 anime head for heroes without a dedicated chibi file. */
function drawSynthesizedChibiDoll(ctx, portraitCanvas, stride, { sizePx, color = "#7cf5e2", isGhost = false } = {}) {
  const h = sizePx;
  const bodyH = h * 0.44;
  const headR = h * 0.30;
  const legSwing = stride.legSwing;

  ctx.save();
  // Left & right cute stubby chibi boots kicking alternately!
  const footY = -4;
  const footSpread = h * 0.13;
  const drawBoot = (side, kick) => {
    ctx.save();
    ctx.translate(side * footSpread + kick * h * 0.10, footY - Math.max(0, kick * side) * 6);
    ctx.rotate(kick * 0.45);
    ctx.fillStyle = "#1c242b";
    ctx.strokeStyle = "#0b1116";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, h * 0.085, h * 0.055, 0, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    ctx.restore();
  };
  drawBoot(-1, -legSwing);
  drawBoot(1, legSwing);

  // Cute stylized chibi cloak / martial tunic
  ctx.save();
  ctx.translate(0, -bodyH * 0.22);
  ctx.rotate((stride.tiltDeg * Math.PI) / 180);
  ctx.fillStyle = isGhost ? color : "#1b2c32";
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-h * 0.17, -bodyH * 0.68);
  ctx.lineTo(h * 0.17, -bodyH * 0.68);
  ctx.lineTo(h * 0.24, 0);
  ctx.lineTo(-h * 0.24, 0);
  ctx.closePath();
  ctx.fill(); ctx.stroke();
  // Cute sash belt
  ctx.fillStyle = color;
  ctx.fillRect(-h * 0.19, -bodyH * 0.35, h * 0.38, h * 0.06);
  ctx.restore();

  // Oversized cute 17–18 anime head badge clipped cleanly into a rounded chibi head portrait
  const headCenterY = -bodyH * 0.92 - headR * 0.55 + stride.headBobPx;
  ctx.save();
  ctx.translate(0, headCenterY);
  ctx.rotate(((stride.tiltDeg * 0.65) * Math.PI) / 180);
  ctx.beginPath();
  ctx.arc(0, 0, headR, 0, Math.PI * 2);
  ctx.closePath();
  ctx.save();
  ctx.clip();
  if (portraitCanvas) {
    const sw = portraitCanvas.width || portraitCanvas.naturalWidth || 1;
    const sh = portraitCanvas.height || portraitCanvas.naturalHeight || 1;
    // Focus tightly on the upper 40% (17–18 anime head & eyes)
    const crop = Math.min(sw, sh * 0.44);
    const sx = (sw - crop) * 0.5;
    const sy = sh * 0.02;
    ctx.drawImage(portraitCanvas, sx, sy, crop, crop, -headR * 1.1, -headR * 1.1, headR * 2.2, headR * 2.2);
  } else {
    ctx.fillStyle = color;
    ctx.fillRect(-headR, -headR, headR * 2, headR * 2);
  }
  ctx.restore();
  // Crisp cel-shaded outline ring around chibi head
  ctx.strokeStyle = "#ffffffdd";
  ctx.lineWidth = 2.6;
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

/**
 * Draw a single animated 60fps Cute Q-Mode Chibi Doll on the Roam Canvas!
 */
export function drawChibiDoll(ctx, actorRef, {
  x, y, sizePx = 114, moveDir = 1,
  moving = false, sprinting = false, sneaking = false,
  timeS = 0, phaseOffset = 0, color = "#7cf5e2",
  alpha = 1, isGhost = false, alerted = false, firstBlood = false,
  label = "",
} = {}) {
  if (!ctx) return;
  const stride = computeChibiStride({ moving, sprinting, sneaking, timeS, phaseOffset });
  const chibiStripSrc = chibiStripPath(actorRef);
  const chibiStripFrames = chibiStripSrc ? getSpriteStripFramesSync(chibiStripSrc, 5) : null;
  const hasWalkStrip = Array.isArray(chibiStripFrames) && chibiStripFrames.length >= 2;
  const walkFrameIdx = hasWalkStrip
    ? selectChibiWalkFrame({ moving, sprinting, sneaking, timeS, phaseOffset, frameCount: chibiStripFrames.length })
    : 0;
  const chibiSrc = chibiSpritePath(actorRef);
  const portraitSrc = isekaiPortraitPath(actorRef);
  const chibiCanvas = hasWalkStrip ? chibiStripFrames[walkFrameIdx] : (chibiSrc ? getCutoutCanvasSync(chibiSrc) : null);
  const portraitCanvas = !chibiCanvas && portraitSrc ? getCutoutCanvasSync(portraitSrc) : null;
  const desiredDir = moveDir < 0 ? "left" : "right";
  const faceSign = hasWalkStrip
    ? facingSignFor(actorRef, desiredDir, { strip: true })
    : chibiCanvas
    ? facingSignFor(actorRef, desiredDir, { chibi: true })
    : (moveDir < 0 ? -1 : 1);

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha * (sneaking ? 0.65 : 1)));

  // 1. Dynamic contact shadow scaling with chibi step hop
  if (!isGhost) {
    ctx.save();
    ctx.fillStyle = "rgba(4, 14, 12, 0.52)";
    ctx.beginPath();
    ctx.ellipse(x, y + 2, sizePx * 0.28 * stride.shadowScale, sizePx * 0.085 * stride.shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();
    if (sprinting) {
      // Glowing Qinggong wind-ring under sprinting chibi boots!
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(x, y + 2, sizePx * 0.36, sizePx * 0.11, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 2. Transform anchored at ground contact point
  ctx.translate(x, y - stride.hopPx);
  const totalTiltRad = (((stride.leanDeg * (moveDir < 0 ? -1 : 1)) + stride.tiltDeg * 0.5) * Math.PI) / 180;
  ctx.rotate(totalTiltRad);
  ctx.scale(faceSign * stride.squashX, stride.squashY);

  if (isGhost) {
    ctx.filter = `brightness(1.5) saturate(2) drop-shadow(0 0 10px ${color})`;
  } else if (firstBlood) {
    ctx.filter = `drop-shadow(0 0 14px #ff8d5a) saturate(1.35)`;
  } else if (sprinting) {
    ctx.filter = `brightness(1.12) drop-shadow(0 0 10px ${color})`;
  } else {
    ctx.filter = `drop-shadow(0 6px 8px rgba(0,0,0,0.55))`;
  }

  if (chibiCanvas) {
    // Whole-chibi continuous C¹ squash-stretch + bouncy hop + pendulum rock + sprint shear (ZERO horizontal seam tearing!)
    const sw = chibiCanvas.width || chibiCanvas.naturalWidth || 1;
    const sh = chibiCanvas.height || chibiCanvas.naturalHeight || 1;
    const aspect = sw / sh;
    const boost = hasWalkStrip ? (chibiStripFrames.scaleBoost || 1) : 1;
    const dh = sizePx * boost;
    const dw = dh * aspect;
    const shearX = sprinting ? -0.14 : moving ? -stride.legSwing * 0.055 : 0;
    ctx.save();
    ctx.transform(1, 0, shearX, 1, 0, 0);
    ctx.drawImage(chibiCanvas, -dw * 0.5, -dh, dw, dh);
    ctx.restore();
  } else {
    drawSynthesizedChibiDoll(ctx, portraitCanvas, stride, { sizePx, color, isGhost });
  }

  ctx.restore();

  // 3. Cute bouncing `!` Alert Indicator above patrolling chibi rivals who spot you!
  if (!isGhost && alerted) {
    const pop = Math.abs(Math.sin(timeS * 8)) * 6;
    const ay = y - sizePx - 14 - pop;
    ctx.save();
    ctx.fillStyle = "#ff4f45";
    ctx.strokeStyle = "#fff5d6";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(x, ay, 13, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 17px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("!", x, ay + 1);
    ctx.restore();
  }

  // Optional tiny floating name tag for lead/rivals if needed
  if (!isGhost && label) {
    ctx.save();
    ctx.font = "700 11px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(6, 16, 18, 0.72)";
    const tw = ctx.measureText(label).width + 12;
    ctx.fillRect(x - tw / 2, y + 7, tw, 16);
    ctx.fillStyle = "#eef6f0";
    ctx.fillText(label, x, y + 19);
    ctx.restore();
  }
}

/** Paint footstep dust puffs & Qinggong sprint wind particles on the roam canvas. */
export function drawRoamDustAndStreaks(ctx, roam, to) {
  if (!ctx || !roam) return;
  for (const d of roam.dust || []) {
    const p = to(d.x, d.y);
    const ratio = Math.max(0, d.life / Math.max(0.01, d.maxLife || 0.3));
    ctx.save();
    ctx.globalAlpha = ratio * (d.sprint ? 0.65 : 0.42);
    ctx.fillStyle = d.sprint ? "#b8fff0" : "#e5dfcb";
    ctx.beginPath();
    ctx.arc(p.x, p.y, d.r * (1.4 - ratio * 0.4), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}
