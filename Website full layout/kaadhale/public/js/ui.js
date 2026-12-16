/* KAADHALE — UI primitives: toasts, modals, form helpers */
import { icon } from './icons.js';
import { escapeHtml } from './api.js';

/* ───────────── toasts ───────────── */
let toastStack;
export function toast(message, type = 'ok', ms = 3200) {
  if (!toastStack) {
    toastStack = document.createElement('div');
    toastStack.className = 'toast-stack';
    toastStack.setAttribute('role', 'status');
    toastStack.setAttribute('aria-live', 'polite');
    document.body.appendChild(toastStack);
  }
  const el = document.createElement('div');
  el.className = 'toast ' + (type === 'err' ? 'err' : 'ok');
  el.innerHTML = `${icon(type === 'err' ? 'alert' : 'checkCircle')}<span>${escapeHtml(message)}</span>`;
  toastStack.appendChild(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 320); }, ms);
}

/* ───────────── confirmation / info modal ───────────── */
let modalEl, modalResolve;
function ensureModal() {
  if (modalEl) return;
  modalEl = document.createElement('div');
  modalEl.className = 'modal-backdrop';
  modalEl.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-labelledby="m-title">
    <button class="m-close" data-m="close" aria-label="Close dialog">${icon('close')}</button>
    <div class="m-icon ok" data-m="icon"></div>
    <h3 id="m-title" data-m="title"></h3>
    <p data-m="text"></p>
    <div class="m-actions" data-m="actions"></div>
  </div>`;
  document.body.appendChild(modalEl);
  modalEl.addEventListener('click', (e) => {
    if (e.target === modalEl || e.target.closest('[data-m="close"]')) closeModal(false);
    const act = e.target.closest('[data-m-act]');
    if (act) closeModal(act.dataset.mAct === 'ok' ? true : act.dataset.mAct);
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && modalEl.classList.contains('open')) closeModal(false); });
}
function closeModal(result) {
  modalEl.classList.remove('open');
  if (modalResolve) { modalResolve(result); modalResolve = null; }
}
/**
 * openModal({icon:'checkCircle', tone:'ok'|'warn'|'info', title, text, okText, cancelText, hideCancel})
 * resolves true/false (or the string value for extra buttons)
 */
export function openModal({ icon: ico = 'checkCircle', tone = 'ok', title = '', text = '', okText = 'OK', cancelText = 'Cancel', hideCancel = false, extra = null }) {
  ensureModal();
  modalEl.querySelector('[data-m="icon"]').className = 'm-icon ' + tone;
  modalEl.querySelector('[data-m="icon"]').innerHTML = icon(ico);
  modalEl.querySelector('[data-m="title"]').textContent = title;
  modalEl.querySelector('[data-m="text"]').textContent = text;
  let acts = '';
  if (!hideCancel) acts += `<button class="btn btn-ghost" data-m-act="cancel">${escapeHtml(cancelText)}</button>`;
  if (extra) acts += `<button class="btn btn-soft" data-m-act="${escapeHtml(extra.value)}">${escapeHtml(extra.label)}</button>`;
  acts += `<button class="btn btn-primary" data-m-act="ok">${escapeHtml(okText)}</button>`;
  modalEl.querySelector('[data-m="actions"]').innerHTML = acts;
  modalEl.classList.add('open');
  setTimeout(() => modalEl.querySelector('[data-m-act="ok"]').focus(), 60);
  return new Promise((resolve) => { modalResolve = resolve; });
}

/* ───────────── form helpers ───────────── */
export function showError(form, name, msg) {
  const field = form.querySelector(`[name="${name}"]`);
  const err = form.querySelector(`[data-err="${name}"]`);
  if (err) err.textContent = msg || '';
  if (field) field.setAttribute('aria-invalid', msg ? 'true' : 'false');
}
export function clearErrors(form) {
  form.querySelectorAll('[data-err]').forEach((e) => (e.textContent = ''));
  form.querySelectorAll('[aria-invalid]').forEach((e) => e.setAttribute('aria-invalid', 'false'));
}
export function formAlert(el, msg, type = 'error') {
  if (!msg) { el.innerHTML = ''; el.hidden = true; return; }
  el.hidden = false;
  el.className = 'alert alert-' + (type === 'error' ? 'error' : type === 'success' ? 'success' : 'info');
  el.innerHTML = `${icon(type === 'error' ? 'alert' : type === 'success' ? 'checkCircle' : 'info')}<span>${escapeHtml(msg)}</span>`;
}
export function busy(btn, on) {
  if (!btn) return;
  if (on) {
    btn.dataset.label = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = `<span class="spinner" aria-hidden="true"></span><span>${escapeHtml(btn.dataset.busyText || 'Please wait…')}</span>`;
  } else {
    btn.disabled = false;
    if (btn.dataset.label) btn.innerHTML = btn.dataset.label;
  }
}
/** Password visibility toggle — attaches to any input[type=password] with data-pw-toggle sibling */
export function bindPasswordToggles(root = document) {
  root.querySelectorAll('.pw-toggle').forEach((btn) => {
    if (btn.dataset.bound) return;
    btn.dataset.bound = '1';
    btn.addEventListener('click', () => {
      const input = btn.parentElement.querySelector('input');
      if (!input) return;
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.innerHTML = icon(show ? 'eyeOff' : 'eye');
      btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
      btn.setAttribute('aria-pressed', show ? 'true' : 'false');
    });
  });
}
export function passwordStrength(pw) {
  let score = 0;
  if (!pw) return 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
  if (/\d/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  return Math.min(4, score);
}

/* ───────────── copy to clipboard ───────────── */
export async function copyText(text, btn) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch {}
    ta.remove();
  }
  toast('Copied to clipboard');
  if (btn) { btn.innerHTML = icon('check'); setTimeout(() => { btn.innerHTML = icon('copy'); }, 1400); }
}

/* ───────────── scroll reveal ───────────── */
export function observeReveals(root = document) {
  if (!('IntersectionObserver' in window)) { root.querySelectorAll('.reveal').forEach((el) => el.classList.add('in')); return; }
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
  }, { rootMargin: '0px 0px -8% 0px' });
  root.querySelectorAll('.reveal:not(.in)').forEach((el) => io.observe(el));
}
