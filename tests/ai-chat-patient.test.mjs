import assert from 'node:assert/strict';
import {
    detectEmergencyRedFlag,
    checkReceptionWaitTimeout,
    isReceptionistOnDuty,
    WAITING_RECEPTION_TIMEOUT_MS
} from '../frontend/js/services/ai-chat-service.js';

// 1. Red-flag detection: accented & unaccented
assert.equal(detectEmergencyRedFlag('Tôi bị đau ngực dữ dội').isEmergency, true);
assert.equal(detectEmergencyRedFlag('toi bi dau nguc qua').isEmergency, true);
assert.equal(detectEmergencyRedFlag('Bệnh nhân khó thở, mặt tím tái').isEmergency, true);
assert.equal(detectEmergencyRedFlag('kho tho va bat tinh').isEmergency, true);
assert.equal(detectEmergencyRedFlag('chay mau nhieu o tay').isEmergency, true);

// 2. Negation handling (MUST NOT trigger 115)
assert.equal(detectEmergencyRedFlag('Tôi không đau ngực, chỉ hơi mệt').isEmergency, false);
assert.equal(detectEmergencyRedFlag('khong dau nguc').isEmergency, false);
assert.equal(detectEmergencyRedFlag('em khong bi kho tho').isEmergency, false);
assert.equal(detectEmergencyRedFlag('tôi không đau ngực nhưng hơi ho').isEmergency, false);

// 3. Contrast clause with red flag AFTER negation (MUST trigger 115)
assert.equal(detectEmergencyRedFlag('không sốt nhưng đau ngực').isEmergency, true);
assert.equal(detectEmergencyRedFlag('khong ho nhung kho tho').isEmergency, true);

// 4. 3-minute waiting timeout
const baseMs = Date.now();
assert.equal(
    checkReceptionWaitTimeout({ status: 'waiting_reception', handedOffAt: new Date(baseMs - 60_000).toISOString() }, baseMs),
    false
);
assert.equal(
    checkReceptionWaitTimeout({ status: 'waiting_reception', handedOffAt: new Date(baseMs - WAITING_RECEPTION_TIMEOUT_MS).toISOString() }, baseMs),
    true
);

// 5. Working hours check (Asia/Ho_Chi_Minh)
assert.equal(isReceptionistOnDuty(null, new Date('2026-12-26T10:00:00+07:00')), true);  // Sat 10:00
assert.equal(isReceptionistOnDuty(null, new Date('2026-12-26T22:00:00+07:00')), false); // Sat 22:00
assert.equal(isReceptionistOnDuty(null, new Date('2026-12-27T15:00:00+07:00')), false); // Sun 15:00

console.log('PASS ai-chat-patient.test.mjs');
