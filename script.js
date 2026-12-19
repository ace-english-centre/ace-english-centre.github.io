// URL веб-застосунку Google Apps Script (приймає заявки й пише їх у Google Таблицю).
const SHEETS_URL = 'https://script.google.com/macros/s/AKfycbzWE0NDRKLMn_GP5qE-c_IEsHulhEtVgkcFaXpBte9GvuzhWcV5qFRuCSIhYQkKlpPzpA/exec';

(function () {
  'use strict';

  /* ---------- Липка кнопка «Записатися» (мобільний) ---------- */
  const sticky = document.getElementById('sticky-cta');
  const hero = document.querySelector('.hero'); // кнопка з'являється лише після першого екрана
  const formSection = document.getElementById('form');
  if (sticky && 'IntersectionObserver' in window) {
    const visible = new Set();
    const io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) visible.add(e.target); else visible.delete(e.target);
      });
      sticky.classList.toggle('is-hidden', visible.size > 0);
    }, { threshold: 0 });
    if (hero) io.observe(hero);
    if (formSection) io.observe(formSection);
    // унизу сторінки кнопка ховається, щоб не перекривати футер
    const footer = document.querySelector('.footer');
    if (footer) io.observe(footer);
  } else if (sticky) {
    sticky.classList.remove('is-hidden'); // старі браузери без IntersectionObserver
  }

  // Логотип у шапці — плавно на самий верх сторінки
  document.querySelectorAll('[data-top]').forEach(function (a) {
    a.addEventListener('click', function (e) {
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    });
  });

  // Після переходу до форми — фокус на першому полі (без стрибка прокрутки)
  document.querySelectorAll('[data-scroll]').forEach(function (a) {
    a.addEventListener('click', function () {
      const input = document.getElementById('f-name');
      if (!input) return;
      setTimeout(function () { input.focus({ preventScroll: true }); }, 600);
    });
  });

  /* ---------- Галерея + лайтбокс ---------- */
  const lightbox = document.getElementById('lightbox');
  const lbImg = document.getElementById('lightbox-img');
  const items = Array.prototype.slice.call(document.querySelectorAll('.gallery__item'));
  let current = 0;

  function show(i) {
    current = (i + items.length) % items.length;
    const btn = items[current];
    const thumb = btn.querySelector('img');
    lbImg.src = btn.getAttribute('data-full');
    lbImg.alt = thumb ? thumb.alt : '';
  }
  function openLb(i) {
    show(i);
    if (typeof lightbox.showModal === 'function') lightbox.showModal();
    else lightbox.setAttribute('open', '');
    document.body.style.overflow = 'hidden';
  }
  function closeLb() {
    if (typeof lightbox.close === 'function') lightbox.close();
    else lightbox.removeAttribute('open');
  }

  if (lightbox && lbImg && items.length) {
    items.forEach(function (btn, i) { btn.addEventListener('click', function () { openLb(i); }); });
    lightbox.querySelector('[data-close]').addEventListener('click', closeLb);
    lightbox.querySelector('[data-prev]').addEventListener('click', function () { show(current - 1); });
    lightbox.querySelector('[data-next]').addEventListener('click', function () { show(current + 1); });
    lightbox.addEventListener('click', function (e) { if (e.target === lightbox) closeLb(); });
    lightbox.addEventListener('close', function () { document.body.style.overflow = ''; });
    lightbox.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowLeft') show(current - 1);
      if (e.key === 'ArrowRight') show(current + 1);
    });
    // свайп у лайтбоксі
    let sx = null;
    lightbox.addEventListener('touchstart', function (e) { sx = e.touches[0].clientX; }, { passive: true });
    lightbox.addEventListener('touchend', function (e) {
      if (sx === null) return;
      const dx = e.changedTouches[0].clientX - sx;
      if (Math.abs(dx) > 40) show(current + (dx < 0 ? 1 : -1));
      sx = null;
    });
  }

  /* ---------- Слайдери (викладачі, галерея, відгуки): точки ---------- */
  document.querySelectorAll('[data-slider]').forEach(function (slider) {
    const dotsWrap = document.querySelector('[data-dots="' + slider.getAttribute('data-slider') + '"]');
    if (!dotsWrap) return;
    const slides = slider.children;
    for (let i = 0; i < slides.length; i++) dotsWrap.appendChild(document.createElement('span'));
    const dots = dotsWrap.children;
    function updateDots() {
      const center = slider.scrollLeft + slider.clientWidth / 2;
      let best = 0, bestDist = Infinity;
      for (let i = 0; i < slides.length; i++) {
        const s = slides[i];
        const d = Math.abs(s.offsetLeft + s.offsetWidth / 2 - center);
        if (d < bestDist) { bestDist = d; best = i; }
      }
      for (let i = 0; i < dots.length; i++) dots[i].classList.toggle('is-active', i === best);
    }
    slider.addEventListener('scroll', function () { window.requestAnimationFrame(updateDots); }, { passive: true });
    window.addEventListener('resize', updateDots);
    updateDots();
  });

  /* ---------- Форма ---------- */
  const form = document.getElementById('lead-form');
  if (!form) return;

  const nameInput = form.elements.name;
  const phoneInput = form.elements.phone;
  const consentInput = form.elements.consent;
  const submitBtn = document.getElementById('f-submit');
  const statusEl = document.getElementById('f-status');
  const SUBMIT_TEXT = submitBtn.textContent;
  const COOLDOWN_MS = 60 * 1000;
  const LS_KEY = 'ace_lead_sent_at';
  let sending = false;

  // Маска +380 XX XXX XX XX
  function phoneDigits(value) {
    let d = String(value).replace(/\D/g, '');
    if (d.startsWith('380')) d = d.slice(3);      // «+380 », що підставляється саме
    // людина ввела/вставила номер повністю (+380…, 380…, 8 0…, 0…) — прибираємо повтор коду
    if (d.startsWith('380')) d = d.slice(3);
    else if (d.startsWith('80')) d = d.slice(2);
    if (d.startsWith('0')) d = d.slice(1);
    return d.slice(0, 9); // 9 цифр після +380
  }
  function formatPhone(d) {
    let out = '+380';
    if (d.length) out += ' ' + d.slice(0, 2);
    if (d.length > 2) out += ' ' + d.slice(2, 5);
    if (d.length > 5) out += ' ' + d.slice(5, 7);
    if (d.length > 7) out += ' ' + d.slice(7, 9);
    return out;
  }
  phoneInput.addEventListener('focus', function () {
    if (!phoneInput.value) phoneInput.value = '+380 ';
  });
  phoneInput.addEventListener('blur', function () {
    if (phoneDigits(phoneInput.value).length === 0) phoneInput.value = '';
  });
  phoneInput.addEventListener('input', function () {
    // зберігаємо позицію курсора, щоб можна було виправити цифру в середині номера
    const pos = phoneInput.selectionStart;
    const digitsBefore = String(phoneInput.value.slice(0, pos)).replace(/\D/g, '').length;
    const d = phoneDigits(phoneInput.value);
    phoneInput.value = d.length ? formatPhone(d) : '+380 ';
    if (document.activeElement === phoneInput && pos !== phoneInput.value.length) {
      let seen = 0, i = 0;
      const v = phoneInput.value;
      for (; i < v.length && seen < digitsBefore; i++) if (/\d/.test(v[i])) seen++;
      phoneInput.setSelectionRange(Math.max(i, 5), Math.max(i, 5));
    }
    if (fieldOf(phoneInput).classList.contains('is-invalid')) validatePhone();
  });

  function fieldOf(el) { return el.closest('.field'); }
  function setError(el, errId, msg) {
    const f = fieldOf(el);
    const err = document.getElementById(errId);
    f.classList.toggle('is-invalid', !!msg);
    el.setAttribute('aria-invalid', msg ? 'true' : 'false');
    if (err) err.textContent = msg || '';
    return !msg;
  }
  function validateName() {
    const v = nameInput.value.trim();
    return setError(nameInput, 'e-name', v.length < 2 ? "Вкажіть, будь ласка, ваше ім'я" : '');
  }
  function validatePhone() {
    const d = phoneDigits(phoneInput.value);
    let msg = '';
    if (!d.length) msg = 'Вкажіть номер телефону';
    else if (d.length < 9) msg = 'Номер неповний: потрібно +380 і ще 9 цифр';
    return setError(phoneInput, 'e-phone', msg);
  }
  function validateConsent() {
    return setError(consentInput, 'e-consent', consentInput.checked ? '' : 'Потрібна ваша згода на обробку даних');
  }

  nameInput.addEventListener('blur', validateName);
  nameInput.addEventListener('input', function () { if (fieldOf(nameInput).classList.contains('is-invalid')) validateName(); });
  phoneInput.addEventListener('blur', function () { if (phoneInput.value) validatePhone(); });
  consentInput.addEventListener('change', validateConsent);

  function setStatus(type, text) {
    statusEl.className = 'form__status' + (type ? ' is-' + type : '');
    statusEl.textContent = text || '';
  }

  function sentRecently() {
    try {
      const t = Number(localStorage.getItem(LS_KEY) || 0);
      return Date.now() - t < COOLDOWN_MS;
    } catch (e) { return false; }
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (sending) return;

    const ok = [validateName(), validatePhone(), validateConsent()];
    if (ok.indexOf(false) !== -1) {
      setStatus('err', 'Перевірте, будь ласка, виділені поля.');
      const firstBad = form.querySelector('.is-invalid input, .is-invalid textarea');
      if (firstBad) firstBad.focus();
      return;
    }

    if (sentRecently()) {
      setStatus('ok', 'Ви щойно надіслали заявку — ми вже її отримали і скоро зв\'яжемося з вами.');
      return;
    }

    if (!SHEETS_URL) {
      setStatus('err', 'Форма тимчасово не працює. Напишіть нам в Instagram або зателефонуйте: +380 68 671 30 66.');
      return;
    }

    const payload = {
      name: nameInput.value.trim(),
      phone: '+380' + phoneDigits(phoneInput.value),
      comment: form.elements.comment.value.trim(),
      consent: consentInput.checked,
      website: form.elements.website.value // honeypot: у людей порожнє
    };

    sending = true;
    submitBtn.disabled = true;
    submitBtn.textContent = 'Надсилаємо…';
    setStatus('', '');

    const ctrl = 'AbortController' in window ? new AbortController() : null;
    const timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 20000);

    fetch(SHEETS_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
      redirect: 'follow',
      signal: ctrl ? ctrl.signal : undefined
    })
      .then(function (r) { return r.json(); })
      .then(function (res) {
        if (!res || res.ok !== true) throw new Error((res && res.error) || 'bad_response');
        try { localStorage.setItem(LS_KEY, String(Date.now())); } catch (err) { /* ignore */ }
        form.reset();
        setStatus('ok', 'Дякуємо! Заявку надіслано. Ми зв\'яжемося з вами найближчим часом, щоб домовитися про безкоштовне пробне заняття.');
        submitBtn.textContent = 'Заявку надіслано ✓';
        // повторна відправка доступна лише після паузи
        setTimeout(function () {
          submitBtn.disabled = false;
          submitBtn.textContent = SUBMIT_TEXT;
        }, COOLDOWN_MS);
      })
      .catch(function () {
        setStatus('err', 'Не вдалося надіслати заявку. Перевірте інтернет і спробуйте ще раз або напишіть нам в Instagram @ace_english_course чи зателефонуйте: +380 68 671 30 66.');
        submitBtn.disabled = false;
        submitBtn.textContent = SUBMIT_TEXT;
      })
      .finally(function () {
        clearTimeout(timer);
        sending = false;
      });
  });
})();

/* ---------- Відео в «Як проходять заняття»: грають лише на екрані, без звуку ---------- */
(function () {
  const videos = document.querySelectorAll('.online__video');
  if (!videos.length) return;
  // «Зменшити рух» у налаштуваннях телефона — лишаємо статичний кадр (poster)
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce || !('IntersectionObserver' in window)) return;

  const play = function (v) {
    v.muted = true;
    const p = v.play();
    if (p && p.catch) p.catch(function () { /* iOS Low Power Mode тощо — лишається poster */ });
  };
  const io = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (e.isIntersecting) play(e.target);
      else e.target.pause();
    });
  }, { threshold: 0.25 });
  videos.forEach(function (v) { io.observe(v); });
})();
