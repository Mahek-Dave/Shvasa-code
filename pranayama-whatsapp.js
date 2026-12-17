/*
 * Shvasa Pranayama: WhatsApp button (only for /online-pranayama-classes and its copy page).
 *
 * Same behaviour as shvasa-one-whatsapp.js on the Shvasa One page:
 * - Returning visitor (details saved by the Pranayama popup in this browser): the button opens WhatsApp directly.
 * - New visitor: the button opens the Pranayama popup instead. On the details screen,
 *   "Chat with our counsellor" becomes the main button: it submits the details like the normal flow
 *   (account + saved details), then sends them to WhatsApp. "Continue to secure checkout" becomes a text link.
 *
 * Works with the popup already embedded on the page (#pq-overlay, #pq-contact-form, localStorage key pq_user_v1).
 * No change is needed in that embed. If the popup is missing, the button falls back to opening WhatsApp directly.
 */
(function () {
  'use strict';

  if (window.shvasaPranayamaWhatsappLoaded) return;
  window.shvasaPranayamaWhatsappLoaded = true;

  var WA_URL =
    'https://wa.me/918123268686?text=' +
    encodeURIComponent('Hey, I would like to know more about Shvasa Pranayama Program');

  // Same saved-details key and expiry as the Pranayama popup (readStored in the popup code).
  var STORE_KEY = 'pq_user_v1';
  var STORE_TTL_MS = 60 * 24 * 60 * 60 * 1000;

  var NEW_USER_URL = /\/api\/user\/newUser(V2)?(\?|$)/;

  var TRACK_EVENT = 'shvasa-chat-to-support';
  var COUNSELLOR_TRACK_EVENT = 'pranayama-popup-whatsapp-counsellor-CTA';

  var WHATSAPP_ICON =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/></svg>';

  // ---------- Helpers ----------

  function readStored() {
    try {
      var saved = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
      return saved && saved.email && saved.savedAt && Date.now() - saved.savedAt <= STORE_TTL_MS ? saved : null;
    } catch (error) {
      return null;
    }
  }

  function hasStoredUser() {
    return Boolean(readStored());
  }

  // Saves the details in the same shape the popup uses, so the next visit goes straight to WhatsApp
  // (and the popup's own "Continue as ..." screen works too). Never overwrites what the popup saved.
  function saveDetails(details) {
    if (!details || !details.email || readStored()) return;
    try {
      localStorage.setItem(
        STORE_KEY,
        JSON.stringify({
          name: details.name,
          email: details.email,
          phone: details.phone,
          answers: {},
          savedAt: Date.now(),
        })
      );
    } catch (error) {}
  }

  function track(eventName, props) {
    props = props || {};

    if (typeof window.shvasaTrack === 'function') {
      window.shvasaTrack(eventName, props);
      return;
    }

    if (typeof window.clarity === 'function') window.clarity('event', eventName);
    if (window.posthog && typeof window.posthog.capture === 'function') {
      window.posthog.capture(eventName, Object.assign({ page_path: location.pathname }, props));
    }
  }

  function popupReady() {
    return Boolean(
      document.getElementById('pq-overlay') &&
        document.getElementById('pq-contact-form') &&
        document.querySelector('[data-show="fixed-form"]')
    );
  }

  // ---------- WhatsApp mode inside the Pranayama popup ----------

  var whatsappMode = false;
  var pendingLead = null; // { tab, details } while "Chat with our counsellor" is being submitted
  var counsellorButton = null;
  var checkoutButton = null;

  function resetCounsellorButton() {
    if (counsellorButton) counsellorButton.innerHTML = WHATSAPP_ICON + '<span>Chat with our counsellor</span>';
  }

  function setWhatsappMode(on) {
    whatsappMode = Boolean(on);
    if (!counsellorButton || !checkoutButton) return;

    counsellorButton.style.display = whatsappMode ? '' : 'none';
    checkoutButton.classList.toggle('pq-btn-primary', !whatsappMode);
    checkoutButton.classList.toggle('pq-btn-form', !whatsappMode);
    checkoutButton.classList.toggle('pq-btn-tertiary', whatsappMode);
  }

  // Opens the popup the same way the page's "Start Now" buttons do, without sending their CTA event
  // and without the "#" link scrolling the page.
  function openPopup() {
    var buttons = Array.prototype.slice.call(document.querySelectorAll('[data-show="fixed-form"]'));
    var cta =
      buttons.filter(function (b) {
        return !b.getAttribute('data-button-details');
      })[0] || buttons[0];

    if (!cta) return false;

    var trackName = cta.getAttribute('data-track');
    var stopJump = function (event) {
      event.preventDefault();
    };

    cta.removeAttribute('data-track');
    cta.addEventListener('click', stopJump);
    try {
      cta.click();
    } finally {
      cta.removeEventListener('click', stopJump);
      if (trackName !== null) cta.setAttribute('data-track', trackName);
    }
    return true;
  }

  // Opens a new tab straight away, while the tap still counts as a click (browsers block new tabs
  // opened later, after the sign-up request). It shows a short message until WhatsApp loads in it.
  function openWhatsappTab() {
    var tab = null;

    try {
      tab = window.open('', '_blank');
    } catch (error) {}

    if (tab) {
      try {
        tab.document.title = 'Opening WhatsApp';
        tab.document.body.innerHTML =
          '<p style="font:16px/1.5 -apple-system,BlinkMacSystemFont,sans-serif;color:#333;text-align:center;margin-top:40vh">' +
          'Connecting you to our counsellor on WhatsApp…</p>';
      } catch (error) {}
    }

    return tab;
  }

  function finishLead(ok, userType) {
    var lead = pendingLead;
    pendingLead = null;
    if (!lead) return;

    if (counsellorButton) {
      counsellorButton.classList.remove('pq-wa-loading');
      resetCounsellorButton();
      syncCounsellorDisabled();
    }

    if (!ok) {
      // Sign-up failed (number taken, error): the popup shows the error. Close the waiting tab.
      if (lead.tab) {
        try {
          lead.tab.close();
        } catch (error) {}
      }
      return;
    }

    saveDetails(lead.details);
    track(COUNSELLOR_TRACK_EVENT, { button_text: 'Chat with our counsellor', user_type: userType });

    if (lead.tab && !lead.tab.closed) {
      lead.tab.opener = null;
      lead.tab.location.href = WA_URL;
    } else if (!window.open(WA_URL, '_blank')) {
      // New tabs are blocked in this browser: use this tab instead.
      window.location.href = WA_URL;
    }
    // This tab carries on with the popup's normal flow (checkout / "already active" screen).
  }

  // Reads the popup's sign-up request (newUserV2) to know whether the details went through.
  // Same outcomes as callNewUserV2 in the popup code.
  function watchSignup() {
    if (typeof window.fetch !== 'function') return;

    var nativeFetch = window.fetch;

    window.fetch = function (input, init) {
      var request = nativeFetch.apply(this, arguments);

      try {
        var url = typeof input === 'string' ? input : (input && input.url) || '';

        if (pendingLead && NEW_USER_URL.test(url)) {
          try {
            var body = JSON.parse((init && init.body) || '{}');
            pendingLead.details = { name: body.name, email: body.email, phone: body.phone };
          } catch (error) {}

          request
            .then(function (res) {
              return res.clone().json();
            })
            .then(function (data) {
              var created = Boolean(data && data.success && data.body && data.body.accessToken);
              var user = data && data.body && data.body.user && data.body.user[0];
              var exists = Boolean(user && typeof user.isSubscriptionAlreadyExist === 'boolean');

              finishLead(created || exists, created ? 'created' : exists ? 'exists' : 'error');
            })
            .catch(function () {
              finishLead(false);
            });
        }
      } catch (error) {}

      return request;
    };
  }

  function syncCounsellorDisabled() {
    if (!counsellorButton || !checkoutButton) return;
    counsellorButton.disabled = Boolean(pendingLead) || checkoutButton.disabled;
  }

  function setupPopup() {
    var form = document.getElementById('pq-contact-form');
    var overlay = document.getElementById('pq-overlay');
    if (!form || !overlay) return;

    checkoutButton = form.querySelector('[type="submit"]');
    if (!checkoutButton) return;

    var style = document.createElement('style');
    style.textContent =
      '#pq-contact-form .pq-wa-counsellor-btn{display:flex;align-items:center;justify-content:center;gap:8px;background:#1da851;margin-bottom:10px}' +
      '#pq-contact-form .pq-wa-counsellor-btn svg{width:20px;height:20px;fill:#fff;flex:none}' +
      '#pq-contact-form .pq-wa-counsellor-btn[disabled]{opacity:.6;cursor:not-allowed}' +
      '#pq-contact-form .pq-btn-tertiary[disabled]{opacity:.5;cursor:not-allowed}';
    document.head.appendChild(style);

    counsellorButton = document.createElement('button');
    counsellorButton.type = 'button';
    counsellorButton.id = 'pq-whatsapp-counsellor-btn';
    counsellorButton.className = 'pq-btn-primary pq-btn-form pq-wa-counsellor-btn';
    counsellorButton.style.display = 'none';
    checkoutButton.parentNode.insertBefore(counsellorButton, checkoutButton);
    resetCounsellorButton();

    // The popup enables/disables its checkout button as the fields are filled. Mirror that.
    new MutationObserver(syncCounsellorDisabled).observe(checkoutButton, {
      attributes: true,
      attributeFilter: ['disabled'],
    });
    syncCounsellorDisabled();

    counsellorButton.addEventListener('click', function () {
      if (pendingLead || checkoutButton.disabled) return;

      // Let the browser show its own messages for empty / invalid fields.
      if (!form.checkValidity()) {
        form.reportValidity();
        return;
      }

      pendingLead = { tab: openWhatsappTab(), details: null };
      counsellorButton.disabled = true;
      counsellorButton.classList.add('pq-wa-loading');
      counsellorButton.textContent = 'Connecting you to a counsellor…';

      // Submit through the popup's own handler (validation, sign-up, survey, saved details).
      if (typeof form.requestSubmit === 'function') {
        form.requestSubmit(checkoutButton);
      } else {
        checkoutButton.click();
      }

      // The popup stopped before signing up (for example an invalid phone number).
      setTimeout(function () {
        if (pendingLead && !pendingLead.details) finishLead(false);
      }, 1500);
    });

    // Leave WhatsApp mode when the popup closes, so the page's own buttons open the normal popup.
    new MutationObserver(function () {
      if (!overlay.classList.contains('is-open') && !pendingLead) setWhatsappMode(false);
    }).observe(overlay, { attributes: true, attributeFilter: ['class'] });
  }

  // ---------- Floating WhatsApp button ----------

  function addButtonStyles() {
    var style = document.createElement('style');
    style.textContent =
      '#shvasa-pranayama-wa-btn{position:fixed;bottom:20px;right:20px;z-index:9999;width:60px;height:60px;' +
      'border-radius:50%;background:#25d366;display:flex;align-items:center;justify-content:center;' +
      'box-shadow:0 4px 12px rgba(0,0,0,.15);transition:transform .3s ease,box-shadow .3s ease,bottom .2s ease;text-decoration:none}' +
      '#shvasa-pranayama-wa-btn:hover{transform:scale(1.1);box-shadow:0 6px 16px rgba(0,0,0,.2)}' +
      '#shvasa-pranayama-wa-btn svg{width:32px;height:32px;fill:#fff}' +
      '@media (max-width:480px){#shvasa-pranayama-wa-btn{bottom:65px;right:20px}}';
    document.head.appendChild(style);
  }

  function createButton() {
    var link = document.createElement('a');
    link.id = 'shvasa-pranayama-wa-btn';
    link.href = WA_URL;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.setAttribute('aria-label', 'Chat with us on WhatsApp');
    link.innerHTML = WHATSAPP_ICON;

    link.addEventListener('click', function (event) {
      // New visitor: collect their details in the popup first.
      if (!hasStoredUser() && popupReady()) {
        event.preventDefault();
        track(TRACK_EVENT, { button_text: 'WhatsApp', whatsapp_flow: 'popup' });
        setWhatsappMode(true);
        if (!openPopup()) {
          setWhatsappMode(false);
          window.open(WA_URL, '_blank');
        }
        return;
      }

      // Returning visitor (or popup unavailable): the link opens WhatsApp directly.
      track(TRACK_EVENT, { button_text: 'WhatsApp', whatsapp_flow: 'direct' });
    });

    document.body.appendChild(link);
    return link;
  }

  // Keep the button above the page's sticky bottom CTA bar (.fixed-cta) when that bar is on screen.
  function keepAboveStickyBar(button) {
    var ticking = false;

    function place() {
      ticking = false;

      var bar = document.querySelector('.fixed-cta');
      var lift = 0;

      if (bar && window.getComputedStyle(bar).display !== 'none') {
        var barRect = bar.getBoundingClientRect();

        // The button's usual spot: 20px from the bottom (65px on screens up to 480px), 60px tall.
        var usualBottom = window.innerWidth <= 480 ? 65 : 20;
        var spotBottom = window.innerHeight - usualBottom;
        var spotTop = spotBottom - 60;

        // Only lift the button when the bar covers that spot.
        if (barRect.height > 0 && barRect.top < spotBottom && barRect.bottom > spotTop) {
          lift = window.innerHeight - barRect.top + 12;
        }
      }

      button.style.bottom = lift ? lift + 'px' : '';
    }

    function onChange() {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(place);
      }
    }

    window.addEventListener('scroll', onChange, { passive: true });
    window.addEventListener('resize', onChange);

    // The bar is shown/hidden by the page's controlFixedCTAVisibility, so also follow its style changes.
    var bar = document.querySelector('.fixed-cta');
    if (bar) new MutationObserver(onChange).observe(bar, { attributes: true, attributeFilter: ['style', 'class'] });

    place();
  }

  // Hide the button while the Pranayama popup is open, so it never covers the popup's buttons.
  function hideWhilePopupOpen(button) {
    var overlay = document.getElementById('pq-overlay');
    if (!overlay) return;

    function sync() {
      button.style.display = overlay.classList.contains('is-open') ? 'none' : '';
    }

    new MutationObserver(sync).observe(overlay, { attributes: true, attributeFilter: ['class'] });
    sync();
  }

  // ---------- Start ----------

  // Show the button only after the visitor scrolls past one screen height, like the old widget.
  function start() {
    setupPopup();

    var shown = false;

    function check() {
      if (shown || window.scrollY < window.innerHeight) return;

      shown = true;
      window.removeEventListener('scroll', check);

      addButtonStyles();
      var button = createButton();
      keepAboveStickyBar(button);
      hideWhilePopupOpen(button);
    }

    window.addEventListener('scroll', check, { passive: true });
    check(); // page opened already scrolled down (anchor link, back button)
  }

  // Wrap fetch right away, so the popup's sign-up request is seen whenever it happens.
  watchSignup();

  if (document.readyState === 'complete') {
    start();
  } else {
    window.addEventListener('load', start);
  }
})();
