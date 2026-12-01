import crypto from 'node:crypto';

export const TOTP_PERIOD_SECONDS = 30;

/**
 * Compute current 30-second time step and remaining seconds.
 */
export function getTotpWindow(nowMs = Date.now()) {
  const epochSec = Math.floor(nowMs / 1000);
  const step = Math.floor(epochSec / TOTP_PERIOD_SECONDS);
  const secondsRemaining = TOTP_PERIOD_SECONDS - (epochSec % TOTP_PERIOD_SECONDS);
  return { step, secondsRemaining, period: TOTP_PERIOD_SECONDS };
}

/**
 * Generate an 8-char uppercase alphanumeric TOTP code + signed QR payload for a resource.
 */
export function generateRotatingToken(resource, nowMs = Date.now()) {
  const { step, secondsRemaining, period } = getTotpWindow(nowMs);
  const hmac = crypto
    .createHmac('sha256', resource.totp_secret)
    .update(`${resource.id}:${step}`)
    .digest('hex');

  const shortCode = hmac.slice(0, 8).toUpperCase();
  const payload = JSON.stringify({
    v: 1,
    resourceId: resource.id,
    step,
    token: shortCode,
    exp: (step + 1) * period * 1000,
  });

  return {
    resourceId: resource.id,
    token: shortCode,
    step,
    secondsRemaining,
    period,
    expiresAt: (step + 1) * period * 1000,
    payload,
  };
}

/**
 * Verify either a raw 8-char token or full JSON QR payload against current 30s window.
 * Rejects stale/photographed QR codes (> 1 step old).
 */
export function verifyRotatingToken(resource, presentedInput, nowMs = Date.now()) {
  if (!presentedInput || typeof presentedInput !== 'string') {
    return { valid: false, reason: 'Missing verification token' };
  }

  let candidateToken = presentedInput.trim().toUpperCase();
  let payloadStep = null;

  if (presentedInput.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(presentedInput);
      if (parsed.resourceId && parsed.resourceId !== resource.id) {
        return { valid: false, reason: 'QR code belongs to a different resource' };
      }
      candidateToken = String(parsed.token || '').trim().toUpperCase();
      payloadStep = Number(parsed.step);
    } catch {
      return { valid: false, reason: 'Malformed QR payload' };
    }
  }

  const { step } = getTotpWindow(nowMs);
  // Check exact current 30s window (and reject any prior windows to prevent dorm-room photo replay)
  const expectedCurrent = generateRotatingTokenForStep(resource, step);
  if (candidateToken === expectedCurrent && (payloadStep === null || payloadStep === step)) {
    return { valid: true, step };
  }

  // Allow 3 seconds grace if clock just ticked over
  const secIntoStep = Math.floor(nowMs / 1000) % TOTP_PERIOD_SECONDS;
  if (secIntoStep <= 3) {
    const expectedPrev = generateRotatingTokenForStep(resource, step - 1);
    if (candidateToken === expectedPrev && (payloadStep === null || payloadStep === step - 1)) {
      return { valid: true, step: step - 1 };
    }
  }

  return {
    valid: false,
    reason: 'Expired or invalid rotating QR token (refreshes every 30s — static photos are rejected)',
  };
}

function generateRotatingTokenForStep(resource, step) {
  return crypto
    .createHmac('sha256', resource.totp_secret)
    .update(`${resource.id}:${step}`)
    .digest('hex')
    .slice(0, 8)
    .toUpperCase();
}
