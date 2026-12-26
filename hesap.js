// © İsmet Yüksel. Tüm hakları saklıdır.
// Site hesabı: e-posta + şifre (Firebase Authentication) ya da misafir. Şifre bu sitede saklanmaz.
import { FIREBASE_ANAHTAR } from './hesap-ayar.js';

const yerel = ['localhost', '127.0.0.1'].includes(location.hostname) && !FIREBASE_ANAHTAR;            // bilgisayarda deneme
const UC = yerel ? '/_kimlik/v1/accounts:' : 'https://identitytoolkit.googleapis.com/v1/accounts:', JETON = yerel ? '/_kimlik/v1/token' : 'https://securetoken.googleapis.com/v1/token';
export const acik = !!FIREBASE_ANAHTAR || yerel;
const oku = k => { try { return localStorage.getItem(k); } catch { return null; } }, yaz = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* depolama kapalı */ } };
let oturum_ = null; try { oturum_ = JSON.parse(oku('hesap') || 'null'); } catch { /* bozuk kayıt */ }
let kimlik = null, bitis = 0; const dinleyen = new Set(), bildir = () => dinleyen.forEach(f => f(oturum_));
export const oturum = () => oturum_, misafir = () => oku('misafir') === '1', dinle = f => { dinleyen.add(f); return () => dinleyen.delete(f); };
const HATA = { EMAIL_EXISTS: 'Bu e-posta ile zaten bir hesap var. Giriş yapmayı dene.', INVALID_LOGIN_CREDENTIALS: 'E-posta ya da şifre yanlış.', EMAIL_NOT_FOUND: 'E-posta ya da şifre yanlış.', INVALID_PASSWORD: 'E-posta ya da şifre yanlış.', INVALID_EMAIL: 'E-posta adresi geçerli değil.', WEAK_PASSWORD: 'Şifre en az 6 karakter olmalı.', TOO_MANY_ATTEMPTS_TRY_LATER: 'Çok fazla deneme yapıldı. Biraz sonra yeniden dene.', USER_DISABLED: 'Bu hesap kapatılmış.', OPERATION_NOT_ALLOWED: 'E-posta ile giriş henüz açılmamış.' };

async function cagir(is, veri) {
  if (!acik) throw new Error('Hesap sistemi henüz açılmadı. Misafir olarak devam edebilirsin.'); let r;
  try { r = await fetch(`${UC}${is}?key=${encodeURIComponent(FIREBASE_ANAHTAR)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(veri) }); } catch { throw new Error('Sunucuya ulaşılamadı. İnternetini kontrol et.'); }
  const j = await r.json().catch(() => ({})); if (!r.ok) { const k = String(j.error?.message || '').split(' ')[0]; throw Object.assign(new Error(HATA[k] || 'İşlem yapılamadı. Yeniden dene.'), { kod: k }); } return j;
}
function kur(j) { kimlik = j.idToken; bitis = Date.now() + (+j.expiresIn || 3600) * 1000 - 60000; oturum_ = { id: j.localId, eposta: j.email, ad: j.displayName || oturum_?.ad || '', yenile: j.refreshToken }; yaz('hesap', JSON.stringify(oturum_)); yaz('misafir', null); bildir(); return oturum_; }
export const giris = async (email, password) => kur(await cagir('signInWithPassword', { email, password, returnSecureToken: true }));
export const kayit = async (email, password) => kur(await cagir('signUp', { email, password, returnSecureToken: true }));
export const sifreSifirla = email => cagir('sendOobCode', { requestType: 'PASSWORD_RESET', email });
export function cikis() { oturum_ = null; kimlik = null; yaz('hesap', null); yaz('misafir', null); bildir(); }
export function misafirOl() { yaz('misafir', '1'); bildir(); }
async function taze() { if (kimlik && Date.now() < bitis) return kimlik; const r = await fetch(`${JETON}?key=${encodeURIComponent(FIREBASE_ANAHTAR)}`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: oturum_.yenile }) }); const j = await r.json(); if (!r.ok) { if (r.status === 400) cikis(); throw new Error('Oturumun süresi doldu. Yeniden giriş yap.'); } kimlik = j.id_token; bitis = Date.now() + (+j.expires_in || 3600) * 1000 - 60000; oturum_.yenile = j.refresh_token; yaz('hesap', JSON.stringify(oturum_)); return kimlik; }
/** oyundaki ad hesapta da tutulur, başka cihazda da gelir */
export async function adKaydet(ad) { if (!oturum_ || oturum_.ad === ad) return; oturum_.ad = ad; yaz('hesap', JSON.stringify(oturum_)); try { await cagir('update', { idToken: await taze(), displayName: ad, returnSecureToken: false }); } catch { /* ad bu cihazda kalır */ } }

/** formu verilen kutuya kurar; bitti(oturum | null) */
export function form(kutu, bitti, { misafirli = true } = {}) {
  let yeni = false; kutu.classList.add('hesap');
  kutu.innerHTML = `<div class="h-sekme" role="tablist"><button type="button" role="tab">Giriş yap</button><button type="button" role="tab">Hesap oluştur</button></div>
    <form novalidate><label>E-posta<input type="email" name="email" autocomplete="email" required></label><label>Şifre<input type="password" name="password" minlength="6" required></label><p class="h-hata" role="alert" hidden></p><button class="h-ana"></button><button type="button" class="h-unut">Şifremi unuttum</button></form>${misafirli ? '<button type="button" class="h-misafir">Misafir olarak devam et</button>' : ''}`;
  const [g, k] = kutu.querySelectorAll('.h-sekme button'), f = kutu.querySelector('form'), h = kutu.querySelector('.h-hata'), ana = kutu.querySelector('.h-ana'), unut = kutu.querySelector('.h-unut'), soyle = (m, iyi) => { h.textContent = m; h.hidden = !m; h.classList.toggle('iyi', !!iyi); };
  const sec = y => { yeni = y; g.setAttribute('aria-selected', !y); k.setAttribute('aria-selected', y); ana.textContent = y ? 'Hesap oluştur' : 'Giriş yap'; f.password.autocomplete = y ? 'new-password' : 'current-password'; unut.hidden = y; soyle(acik ? '' : 'Hesap sistemi henüz açılmadı. Misafir olarak oynayabilirsin.'); }; g.onclick = () => sec(false); k.onclick = () => sec(true); sec(false);
  f.onsubmit = async e => { e.preventDefault(); const m = f.email.value.trim(), s = f.password.value; if (!/^\S+@\S+\.\S+$/.test(m)) { soyle('E-posta adresini kontrol et.'); f.email.focus(); return; } if (s.length < 6) { soyle('Şifre en az 6 karakter olmalı.'); f.password.focus(); return; } ana.disabled = true; soyle(''); try { const o = await (yeni ? kayit : giris)(m, s); f.reset(); bitti(o); } catch (x) { soyle(x.message); } ana.disabled = false; };
  unut.onclick = async () => { const m = f.email.value.trim(); if (!/^\S+@\S+\.\S+$/.test(m)) { soyle('Önce e-posta adresini yaz.'); f.email.focus(); return; } try { await sifreSifirla(m); } catch (x) { if (x.kod !== 'EMAIL_NOT_FOUND') { soyle(x.message); return; } } soyle('Bu adrese ait hesap varsa yenileme bağlantısı gönderildi.', true); };
  const mi = kutu.querySelector('.h-misafir'); if (mi) mi.onclick = () => { misafirOl(); bitti(null); };
}

/** ana sayfadaki hesap düğmesi */
export function dugme(b) {
  const d = document.createElement('dialog'); d.className = 'hesap-pencere'; document.body.append(d); const ciz = () => { b.textContent = oturum_ ? oturum_.ad || oturum_.eposta : 'Giriş yap'; }; ciz(); dinle(ciz);
  b.onclick = () => { d.replaceChildren(); const x = Object.assign(document.createElement('button'), { type: 'button', className: 'h-kapat', textContent: 'Kapat', onclick: () => d.close() }), k = document.createElement('div'); d.append(x, k); if (oturum_) { k.className = 'hesap'; const p = document.createElement('p'); p.className = 'h-kim'; p.textContent = oturum_.eposta; const c = Object.assign(document.createElement('button'), { type: 'button', className: 'h-ana', textContent: 'Çıkış yap', onclick: () => { cikis(); d.close(); } }); k.append(p, c); } else form(k, () => d.close()); d.showModal(); };
  d.onclick = e => { if (e.target === d) d.close(); };
}
