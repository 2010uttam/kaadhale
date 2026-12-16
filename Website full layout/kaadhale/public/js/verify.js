/* Email verification landing page logic (external file — CSP-friendly). */
import { api } from './api.js';

const params = new URLSearchParams(location.search);
const token = params.get('token');
const ico = document.getElementById('ico'), title = document.getElementById('title'), text = document.getElementById('text'), go = document.getElementById('go');

const ICON = {
  ok: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="m8 12.5 2.8 2.8L16 9.5"/></svg>',
  bad: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="M12 7.5V13M12 16.3v.3"/></svg>'
};

async function run() {
  if (!token) {
    ico.className = 'v-ico bad'; ico.innerHTML = ICON.bad;
    title.textContent = 'No token found';
    text.textContent = 'Open the verification link from your email again, or sign in and request a fresh link from Your Account.';
    go.hidden = false; go.textContent = 'Go to sign in'; return;
  }
  const r = await api('/auth/verify-email', { method: 'POST', body: { token } });
  if (r.ok) {
    ico.className = 'v-ico ok'; ico.innerHTML = ICON.ok;
    title.textContent = 'Email verified!';
    text.textContent = 'Thank you — your account is active. You can now reserve tables and place orders.';
    go.hidden = false; go.textContent = 'Go to your account';
  } else {
    ico.className = 'v-ico bad'; ico.innerHTML = ICON.bad;
    title.textContent = 'This link has expired';
    text.textContent = r.data.error || 'Verification links last 30 minutes. Sign in and we will send you a fresh one.';
    go.hidden = false; go.textContent = 'Sign in to get a new link';
  }
}
run();
