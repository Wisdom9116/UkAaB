/* ==========================================================================
   Comfort Yevu — gift / contributions
   --------------------------------------------------------------------------
   HOW CARD PAYMENTS WORK
   1. Create a Payment Link (or a page) in your Flutterwave dashboard and
      paste its URL into CONFIG.flutterwaveLink below.
      Flutterwave dashboard → Store / Payment Links → New.
   2. That's it. "Pay with card" unlocks automatically and sends guests to the
      secure Flutterwave page in their own currency.

   OPTIONAL — inline checkout on this page instead of a link:
   Set CONFIG.publicKey + CONFIG.txRef and call initFlutterwaveInline().
   NOTE: an inline public key cannot hide an amount without a backend that
   creates the payment server-side. Never put a SECRET key in this file — it
   would be visible to everyone. For a birthday page, a Payment Link is the
   safest and simplest option.
   ========================================================================== */

(function () {
  "use strict";

  const CONFIG = {
    momo: "0553588151",
    momoDisplay: "0553 588 151",
    // Paste a Flutterwave payment link here to switch card payments on, e.g.
    // flutterwaveLink: "https://flutterwave.com/pay/comfort-birthday",
    flutterwaveLink: "",
    // Optional inline checkout (only with a PUBLIC key + a real tx_ref):
    publicKey: "",
    txRef: "",
    // Where the "let her know" note goes (optional, e.g. a mailto: link)
    thanksHref: "",
  };

  const $ = (s, r) => (r || document).querySelector(s);

  /* ------------------------------------------------ copy the MoMo number */
  function copyNumber(button) {
    const number = button.dataset.copy || CONFIG.momo;
    const label = $("span", button);
    const done = () => {
      button.classList.add("is-copied");
      if (label) label.textContent = "Copied!";
      setTimeout(() => {
        button.classList.remove("is-copied");
        if (label) label.textContent = "Copy number";
      }, 2200);
    };
    const fallback = () => {
      const ta = document.createElement("textarea");
      ta.value = number;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); done(); } catch (_) { window.prompt("Copy the number:", number); }
      document.body.removeChild(ta);
    };
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(number).then(done).catch(fallback);
    } else {
      fallback();
    }
  }

  /* ------------------------------------------- Flutterwave: link or inline */
  function initFlutterwaveInline(containerId) {
    if (!CONFIG.publicKey || !CONFIG.txRef || !window.FlutterwaveCheckout) return false;
    window.FlutterwaveCheckout({
      public_key: CONFIG.publicKey,
      tx_ref: CONFIG.txRef + "-" + Date.now(),
      amount: 1, // guests choose the amount; a backend can enforce real values
      currency: "GHS",
      payment_options: "card,banktransfer,ussd,mobilemoneyghana",
      customer: { name: "Comfort's guest", email: "gift@example.com" },
      customizations: {
        title: "A gift for Comfort Yevu",
        description: "Blessing her journey — happy birthday!",
        logo: new URL("assets/img/icon-512.png", document.baseURI).href,
      },
      callback: (response) => {
        if (response && response.status === "successful") showThanks();
      },
      onclose: () => {},
    });
    return true;
  }

  function showThanks() {
    const dlg = $("#thanks-dialog");
    if (dlg && typeof dlg.showModal === "function") {
      dlg.showModal();
    } else if (dlg) {
      dlg.setAttribute("open", "");
    }
  }

  function wireFlutterwave() {
    const button = $("#flutter-pay");
    const note = $("#flutter-note");
    if (!button) return;

    if (CONFIG.flutterwaveLink) {
      button.disabled = false;
      button.classList.remove("is-disabled");
      button.addEventListener("click", () => {
        window.open(CONFIG.flutterwaveLink, "_blank", "noopener");
      });
      if (note) {
        note.textContent = "Card, Apple Pay and bank payments are handled securely by Flutterwave — you'll be charged in your own currency.";
      }
    } else if (CONFIG.publicKey && CONFIG.txRef) {
      button.disabled = false;
      button.classList.remove("is-disabled");
      button.addEventListener("click", () => {
        if (!initFlutterwaveInline("#flutter-pay")) {
          if (note) note.textContent = "Card checkout is loading — please refresh, or use mobile money above.";
        }
      });
      if (note) note.textContent = "Secure card checkout powered by Flutterwave.";
    }
    // else: stays disabled with the friendly fallback message already in the HTML.
  }

  /* -------------------------------------------------- quick amounts */
  function amounts() {
    const chips = Array.from(document.querySelectorAll(".amount-chip"));
    const echo = $("#amount-echo");
    if (!chips.length) return;

    const setEcho = (value) => {
      if (!echo) return;
      if (value === "custom") {
        echo.innerHTML = "Sending <strong>your own amount</strong> — every cedi counts!";
      } else {
        echo.innerHTML = "Sending <strong>GH₵ " + value + "</strong> — thank you!";
      }
    };

    chips.forEach((chip) => {
      chip.addEventListener("click", () => {
        let value = chip.dataset.amount;
        if (value === "custom") {
          const typed = window.prompt("How much would you like to send? (GH₵)", "150");
          if (!typed) return;
          value = String(typed).replace(/[^0-9.]/g, "") || "custom";
        }
        chips.forEach((c) => c.classList.toggle("is-active", c === chip));
        setEcho(value);
      });
    });
  }

  /* -------------------------------------------------- share + QR */
  function share() {
    const native = $("#share-btn");
    const url = "https://wisdom9116.github.io/UkAaB/comfort-birthday/";
    if (native && navigator.share) {
      native.hidden = false;
      native.addEventListener("click", () => {
        navigator
          .share({
            title: "Happy Birthday, Comfort Yevu 🎂",
            text: "Our dearest Gɔmpɔ — a little page made with love.",
            url,
          })
          .catch(() => {});
      });
    }

    const qrBtn = $("#qr-btn");
    const qrDlg = $("#qr-dialog");
    if (qrBtn && qrDlg) {
      qrBtn.addEventListener("click", () => {
        if (typeof qrDlg.showModal === "function") qrDlg.showModal();
        else qrDlg.setAttribute("open", "");
      });
      qrDlg.addEventListener("click", (e) => {
        const r = qrDlg.getBoundingClientRect();
        const outside = e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right;
        if (outside) qrDlg.close();
      });
    }
  }

  /* ---------------------------------------- floating Contribute tab */
  function giftTab() {
    const fab = $("#gift-fab");
    if (!fab) return;
    const gift = $("#gift");

    const sync = () => {
      // Keep the tab visible at every scroll position (it is position:fixed).
      // Only step aside while the gift section itself fills the screen,
      // so it never covers the very card it points to.
      const inGift = gift
        ? (() => {
            const r = gift.getBoundingClientRect();
            return r.top < window.innerHeight * 0.55 && r.bottom > window.innerHeight * 0.45;
          })()
        : false;
      fab.classList.toggle("is-hidden", inGift);
      fab.classList.toggle("is-active", inGift);
    };

    sync();
    window.addEventListener("scroll", sync, { passive: true });
    window.addEventListener("resize", sync);
  }

  /* --------------------------------------------------------------- boot */  /* --------------------------------------------------------------- boot */
  function init() {
    document.querySelectorAll("[data-copy]").forEach((b) => {
      b.addEventListener("click", () => copyNumber(b));
    });

    const thanks = $("#gift-thanks");
    if (thanks) {
      thanks.addEventListener("click", (e) => {
        if (CONFIG.thanksHref) {
          window.location.href = CONFIG.thanksHref;
        } else {
          showThanks();
        }
        e.preventDefault();
      });
    }

    wireFlutterwave();
    amounts();
    share();
    giftTab();

    const dlg = $("#thanks-dialog");
    if (dlg) {
      dlg.addEventListener("click", (e) => {
        const r = dlg.getBoundingClientRect();
        const outside = e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right;
        if (outside) dlg.close();
      });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
