'use strict';
/**
 * Payment gateway adapter.
 *
 * The site ships with a built-in *simulated* gateway so that card and UPI
 * checkout can be demonstrated end-to-end without a merchant account.
 * It validates the instrument (Luhn check, expiry, CVV length, UPI handle),
 * then "approves" the payment and returns a reference. No card data is stored
 * — only the last 4 digits and the generated reference.
 *
 * To go live, set PAYMENT_PROVIDER=razorpay (or another provider) and add the
 * provider keys as environment variables; implement createPayment() below to
 * call the provider's Orders API. Keys never appear in client code.
 */
const crypto = require('crypto');

const upiRe = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z][a-zA-Z0-9.]{1,32}$/;

function luhn(num) {
  let sum = 0, alt = false;
  for (let i = num.length - 1; i >= 0; i--) {
    let d = num.charCodeAt(i) - 48;
    if (d < 0 || d > 9) return false;
    if (alt) { d *= 2; if (d > 9) d -= 9; }
    sum += d; alt = !alt;
  }
  return sum % 10 === 0;
}

function brandOf(num) {
  if (/^4/.test(num)) return 'Visa';
  if (/^5[1-5]/.test(num) || /^2[2-7]/.test(num)) return 'Mastercard';
  if (/^3[47]/.test(num)) return 'Amex';
  if (/^6/.test(num)) return 'RuPay';
  return 'Card';
}

const testCards = {
  '4111111111111111': 'TEST-VISA',
  '5555555555554444': 'TEST-MC',
  '6521111111111117': 'TEST-RUPAY'
};

/**
 * Simulated gateway. Returns { ok, ref, last4, network } or { ok:false, error }.
 * Amount is validated by the caller (never trusted from the client).
 */
function createPayment({ method, amount, card, upi, purpose }) {
  if (!Number.isInteger(amount) || amount <= 0 || amount > 500000) return { ok: false, error: 'Invalid amount.' };
  const ref = (purpose === 'reservation' ? 'RSV-' : 'PAY-') + crypto.randomBytes(5).toString('hex').toUpperCase();

  if (method === 'upi') {
    const id = String(upi || '').trim().toLowerCase();
    if (!upiRe.test(id)) return { ok: false, error: 'Enter a valid UPI ID like yourname@bank.' };
    return { ok: true, ref, network: 'UPI', vpa: id };
  }

  if (method === 'card') {
    const num = String((card && card.number) || '').replace(/[\s-]/g, '');
    const name = String((card && card.name) || '').trim();
    const exp = String((card && card.expiry) || '').trim();
    const cvv = String((card && card.cvv) || '').trim();
    if (!/^\d{13,19}$/.test(num) || !luhn(num)) return { ok: false, error: 'Card number is not valid.' };
    if (name.length < 2) return { ok: false, error: 'Enter the name on the card.' };
    const m = /^(\d{2})\s*\/\s*(\d{2})$/.exec(exp);
    if (!m) return { ok: false, error: 'Expiry must be in MM/YY format.' };
    const mm = Number(m[1]), yy = Number(m[2]);
    if (mm < 1 || mm > 12) return { ok: false, error: 'Expiry month is invalid.' };
    const expDate = new Date(2000 + yy, mm, 1);
    if (expDate <= new Date()) return { ok: false, error: 'This card has expired.' };
    if (!/^\d{3,4}$/.test(cvv)) return { ok: false, error: 'CVV must be 3 or 4 digits.' };
    return { ok: true, ref, network: brandOf(num), last4: num.slice(-4) };
  }

  if (method === 'pay_at_restaurant') {
    return { ok: true, ref, network: 'Pay at restaurant', last4: null };
  }
  return { ok: false, error: 'Choose card, UPI or pay at the restaurant.' };
}

module.exports = { createPayment, luhn, brandOf, testCards };
