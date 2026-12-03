/*
 * Shvasa One: WhatsApp button (only for /online-yoga-classes-india and its copy page).
 *
 * - Returning visitor (saved details in this browser): the button opens WhatsApp directly, as before.
 * - New visitor: the button opens the Shvasa One popup instead. On the details screen,
 *   "Chat with our counsellor" saves their number and then sends them to WhatsApp.
 *
 * The popup side of this flow lives in the page's popup code (window.shvasaOpenSurveyForWhatsapp).
 * If that code is missing, the button falls back to opening WhatsApp directly.
 */
(function () {
  'use strict';

  if (window.shvasaOneWhatsappLoaded) return;
  window.shvasaOneWhatsappLoaded = true;

  var WA_URL =
    'https://wa.me/918123268686?text=' + encodeURIComponent('Hey, I would like to know more about Shvasa One');

  // Same saved-details key and expiry as the popup code.
  var STORE_KEY = 'shvasa_one_user_v1';
  var STORE_TTL_MS = 60 * 24 * 60 * 60 * 1000;

  var TRACK_EVENT = 'shvasa-chat-to-support';

  // The popup's "Chat with our counsellor" button sends people to this same URL.
  window.shvasaOneWhatsappUrl = WA_URL;

  function hasStoredUser() {
    if (typeof window.shvasaHasStoredUser === 'function') {
      return window.shvasaHasStoredUser();
    }

    try {
      var saved = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
      return Boolean(saved && saved.phone && saved.savedAt && Date.now() - saved.savedAt <= STORE_TTL_MS);
    } catch (error) {
      return false;
    }
  }

  function track(flow) {
    var props = { button_text: 'WhatsApp', whatsapp_flow: flow };

    if (typeof window.shvasaTrack === 'function') {
      window.shvasaTrack(TRACK_EVENT, props);
      return;
    }

    if (typeof window.clarity === 'function') window.clarity('event', TRACK_EVENT);
    if (window.posthog && typeof window.posthog.capture === 'function') {
      window.posthog.capture(TRACK_EVENT, Object.assign({ page_path: location.pathname }, props));
    }
  }

  function addStyles() {
    var style = document.createElement('style');
    style.textContent =
      '#shvasa-one-wa-btn{position:fixed;bottom:20px;right:20px;z-index:9999;width:60px;height:60px;' +
      'border-radius:50%;background:#25d366;display:flex;align-items:center;justify-content:center;' +
      'box-shadow:0 4px 12px rgba(0,0,0,.15);transition:transform .3s ease,box-shadow .3s ease,bottom .2s ease;text-decoration:none}' +
      '#shvasa-one-wa-btn:hover{transform:scale(1.1);box-shadow:0 6px 16px rgba(0,0,0,.2)}' +
      '#shvasa-one-wa-btn svg{width:32px;height:32px;fill:#fff}' +
      '@media (max-width:480px){#shvasa-one-wa-btn{bottom:65px;right:20px}}';
    document.head.appendChild(style);
  }

  function createButton() {
    var link = document.createElement('a');
    link.id = 'shvasa-one-wa-btn';
    link.href = WA_URL;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.setAttribute('aria-label', 'Chat with us on WhatsApp');
    link.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/></svg>';

    link.addEventListener('click', function (event) {
      var popupReady = typeof window.shvasaOpenSurveyForWhatsapp === 'function';

      // New visitor: collect their details in the popup first.
      if (!hasStoredUser() && popupReady) {
        event.preventDefault();
        track('popup');
        window.shvasaOpenSurveyForWhatsapp();
        return;
      }

      // Returning visitor (or popup unavailable): the link opens WhatsApp as before.
      track('direct');
    });

    document.body.appendChild(link);
    return link;
  }

  // Keep the button above the page's sticky bottom CTA bar when that bar is on screen.
  function keepAboveStickyBar(button) {
    var ticking = false;

    function place() {
      ticking = false;

      var bar = document.querySelector('#lp .lp-sticky');
      var lift = 0;

      if (bar && window.getComputedStyle(bar).display !== 'none') {
        var barRect = bar.getBoundingClientRect();

        // The button's usual spot: 20px from the bottom (65px on screens up to 480px), 60px tall.
        var usualBottom = window.innerWidth <= 480 ? 65 : 20;
        var spotBottom = window.innerHeight - usualBottom;
        var spotTop = spotBottom - 60;

        // Only lift the button when the bar covers that spot.
        if (barRect.top < spotBottom && barRect.bottom > spotTop) {
          lift = window.innerHeight - barRect.top + 12;
        }
      }

      button.style.bottom = lift ? lift + 'px' : '';
    }

    function onScroll() {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(place);
      }
    }

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    place();
  }

  // Hide the button while the Shvasa One popup is open, so it never covers the popup's buttons.
  function hideWhilePopupOpen(button) {
    var overlay = document.getElementById('pq-overlay');
    if (!overlay) return;

    function sync() {
      button.style.display = overlay.classList.contains('is-open') ? 'none' : '';
    }

    new MutationObserver(sync).observe(overlay, { attributes: true, attributeFilter: ['class'] });
    sync();
  }

  // Show the button only after the visitor scrolls past one screen height, like the old widget.
  function start() {
    var shown = false;

    function check() {
      if (shown || window.scrollY < window.innerHeight) return;

      shown = true;
      window.removeEventListener('scroll', check);

      addStyles();
      var button = createButton();
      keepAboveStickyBar(button);
      hideWhilePopupOpen(button);
    }

    window.addEventListener('scroll', check, { passive: true });
    check(); // page opened already scrolled down (anchor link, back button)
  }

  if (document.readyState === 'complete') {
    start();
  } else {
    window.addEventListener('load', start);
  }
})();
