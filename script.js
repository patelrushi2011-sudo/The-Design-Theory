(function () {
  "use strict";

  const tabs = document.getElementById("tabs");
  const workGrid = document.getElementById("work-grid");
  if (tabs) {
    tabs.addEventListener("click", function (event) {
      const button = event.target.closest("button");
      if (!button) return;

      tabs.querySelectorAll("button").forEach(function (tab) {
        tab.setAttribute("aria-pressed", String(tab === button));
      });

      const filter = button.dataset.f;
      if (workGrid && filter) {
        workGrid.dataset.activeFilter = filter;
      }
      document.querySelectorAll(".c").forEach(function (card) {
        const shouldHide =
          filter === "all" ? card.dataset.c === "web" : card.dataset.c !== filter;
        card.classList.toggle("hide", shouldHide);
      });
      const webExample = document.getElementById("web-example-section");
      if (webExample) {
        webExample.classList.toggle("hide", filter !== "web");
      }
    });
  }

  document.querySelectorAll(".pl").forEach(function (toggleBtn) {
    toggleBtn.addEventListener("click", function (event) {
      event.stopPropagation();
      const card = toggleBtn.closest(".c");
      if (!card) return;
      const isOpen = card.classList.toggle("open");
      toggleBtn.textContent = isOpen ? "×" : "+";
      toggleBtn.setAttribute("aria-label", isOpen ? "Hide details" : "Show details");
    });
  });

  (function initLightbox() {
    const lb = document.getElementById("lightbox");
    const backdrop = document.getElementById("lb-backdrop");
    const closeBtn = document.getElementById("lb-close");
    const prevBtn = document.getElementById("lb-prev");
    const nextBtn = document.getElementById("lb-next");
    const stage = document.getElementById("lb-stage");
    const lbImg = document.getElementById("lb-img");
    const lbSvgWrap = document.getElementById("lb-svg-wrap");
    const lbCount = document.getElementById("lb-count");
    const lbKicker = document.getElementById("lb-kicker");
    const lbTitle = document.getElementById("lb-title");
    const lbDesc = document.getElementById("lb-desc");
    const lbOpen = document.getElementById("lb-open");
    const lbVisit = document.getElementById("lb-visit");
    const lbDownload = document.getElementById("lb-download");
    const cards = Array.from(document.querySelectorAll("#work .c"));

    if (!lb || !stage || !lbImg || !lbSvgWrap || !cards.length) return;

    let activeIndex = 0;
    let activeBlobUrl = null;
    let lastTrigger = null;

    function revokeBlob() {
      if (activeBlobUrl) {
        URL.revokeObjectURL(activeBlobUrl);
        activeBlobUrl = null;
      }
    }

    function getVisibleCards() {
      const visible = cards.filter(function (card) {
        return !card.classList.contains("hide") && !card.closest(".hide");
      });
      return visible.length ? visible : cards;
    }

    function slugify(text) {
      return (text || "artwork").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    }

    function renderCard(card) {
      const visible = getVisibleCards();
      const idx = Math.max(0, visible.indexOf(card));
      activeIndex = idx;

      const kickerText = card.querySelector(":scope > .mono")?.textContent || "";
      const titleText = card.querySelector("h3")?.textContent || "";
      const descText = card.querySelector(".more")?.textContent || "";
      const img = card.querySelector("img.art-img");
      const svg = card.querySelector("svg.art");
      const cardUrl = card.dataset.url || "";
      const cardStyle = window.getComputedStyle(card);

      if (lbVisit) {
        if (cardUrl) {
          lbVisit.href = cardUrl;
          lbVisit.hidden = false;
        } else {
          lbVisit.hidden = true;
          lbVisit.removeAttribute("href");
        }
      }

      lbCount.textContent =
        String(idx + 1).padStart(2, "0") + " / " + String(visible.length).padStart(2, "0");
      lbKicker.textContent = kickerText;
      lbTitle.textContent = titleText;
      lbDesc.textContent = descText;

      stage.style.backgroundImage = cardStyle.backgroundImage !== "none" ? cardStyle.backgroundImage : "";
      stage.style.backgroundColor = cardStyle.backgroundColor || "";

      revokeBlob();
      lbSvgWrap.innerHTML = "";

      if (img) {
        const src = img.getAttribute("src") || img.src;
        lbImg.src = src;
        lbImg.alt = img.alt || titleText;
        lbImg.hidden = false;
        lbSvgWrap.hidden = true;
        lbOpen.href = src;
        lbDownload.href = src;
        lbDownload.setAttribute("download", src.split("/").pop() || "logo");
      } else if (svg) {
        lbImg.hidden = true;
        lbImg.removeAttribute("src");
        const clone = svg.cloneNode(true);
        clone.removeAttribute("class");
        clone.removeAttribute("aria-hidden");
        clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
        lbSvgWrap.appendChild(clone);
        lbSvgWrap.hidden = false;

        const serialized = new XMLSerializer().serializeToString(clone);
        activeBlobUrl = URL.createObjectURL(new Blob([serialized], { type: "image/svg+xml" }));
        lbOpen.href = activeBlobUrl;
        lbDownload.href = activeBlobUrl;
        lbDownload.setAttribute("download", slugify(kickerText || titleText) + ".svg");
      }
    }

    function openLightbox(card, triggerEl) {
      lastTrigger = triggerEl || card;
      renderCard(card);
      lb.hidden = false;
      document.body.style.overflow = "hidden";
      if (closeBtn) closeBtn.focus();
    }

    function closeLightbox() {
      if (lb.hidden) return;
      lb.hidden = true;
      document.body.style.overflow = "";
      revokeBlob();
      if (lastTrigger && typeof lastTrigger.focus === "function") {
        lastTrigger.focus();
      }
    }

    function stepLightbox(delta) {
      const visible = getVisibleCards();
      const nextIdx = (activeIndex + delta + visible.length) % visible.length;
      renderCard(visible[nextIdx]);
    }

    cards.forEach(function (card) {
      const titleText = card.querySelector("h3")?.textContent || "picture";
      const openBtn = document.createElement("button");
      openBtn.type = "button";
      openBtn.className = "open-pic mono";
      openBtn.textContent = "Open ↗";
      openBtn.setAttribute("aria-label", "Open picture: " + titleText);
      card.appendChild(openBtn);

      openBtn.addEventListener("click", function (event) {
        event.stopPropagation();
        openLightbox(card, openBtn);
      });

      card.addEventListener("click", function (event) {
        if (event.target.closest(".pl") || event.target.closest("a")) return;
        openLightbox(card, openBtn);
      });
    });

    if (backdrop) backdrop.addEventListener("click", closeLightbox);
    if (closeBtn) closeBtn.addEventListener("click", closeLightbox);
    if (prevBtn) prevBtn.addEventListener("click", function () { stepLightbox(-1); });
    if (nextBtn) nextBtn.addEventListener("click", function () { stepLightbox(1); });

    document.addEventListener("keydown", function (event) {
      if (lb.hidden) return;
      if (event.key === "Escape") closeLightbox();
      else if (event.key === "ArrowLeft") stepLightbox(-1);
      else if (event.key === "ArrowRight") stepLightbox(1);
    });
  })();

  const themeToggle = document.getElementById("tg");
  try {
    const savedTheme = localStorage.getItem("tdt-theme");
    if (savedTheme === "light" || savedTheme === "dark") {
      document.documentElement.dataset.theme = savedTheme;
    }
  } catch {}
  if (themeToggle) {
    themeToggle.addEventListener("click", function () {
      const root = document.documentElement;
      const isDark = root.dataset.theme
        ? root.dataset.theme === "dark"
        : window.matchMedia("(prefers-color-scheme:dark)").matches;
      const nextTheme = isDark ? "light" : "dark";
      root.dataset.theme = nextTheme;
      try {
        localStorage.setItem("tdt-theme", nextTheme);
      } catch {}
    });
  }

  window.addEventListener("pageshow", function () {
    document.body.classList.remove("is-leaving");
  });

  document.querySelectorAll("a[data-page-link]").forEach(function (link) {
    link.addEventListener("click", function (event) {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const href = link.getAttribute("href");
      if (!href) return;
      const targetUrl = new URL(href, window.location.href);
      if (
        targetUrl.origin === window.location.origin &&
        targetUrl.pathname === window.location.pathname &&
        targetUrl.hash
      ) {
        return;
      }
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      event.preventDefault();
      document.body.classList.add("is-leaving");
      window.setTimeout(function () {
        window.location.href = targetUrl.href;
      }, 170);
    });
  });

  const form = document.getElementById("qf");
  const msg = document.getElementById("qmsg");
  if (form && msg) {
    const showStatus = function (text, isBad) {
      msg.innerHTML = "";
      if (!text) return;
      const box = document.createElement("div");
      box.className = "qmsg" + (isBad ? " bad" : "");
      box.textContent = text;
      msg.appendChild(box);
    };

    const setFieldErrors = function (errorsMap) {
      form.querySelectorAll(".err").forEach(function (errEl) {
        const key = errEl.dataset.for;
        const message = (errorsMap || {})[key] || "";
        errEl.textContent = message;
        const input = form.elements[key];
        if (input) {
          input.setAttribute("aria-invalid", message ? "true" : "false");
        }
      });
    };

    form.addEventListener("submit", function (event) {
      event.preventDefault();
      setFieldErrors();
      showStatus("");

      const data = {};
      new FormData(form).forEach(function (value, key) {
        data[key] = value;
      });

      const submitBtn = form.querySelector("button[type='submit']");
      if (submitBtn) submitBtn.disabled = true;

      const onSuccess = function () {
        form.reset();
        showStatus("Thank you — your request is in. We will reply within two working days.");
      };

      if (form.dataset.mode === "demo") {
        const errors = {};
        if (!data.name || data.name.trim().length < 2) errors.name = "Please enter your name.";
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(data.email || "")) errors.email = "Please enter a valid email.";
        if (!data.service) errors.service = "Please choose a service.";
        if (!data.message || data.message.trim().length < 10) errors.message = "Tell us a little more (10+ characters).";

        if (submitBtn) submitBtn.disabled = false;
        if (Object.keys(errors).length) {
          setFieldErrors(errors);
          showStatus("Please fix the highlighted fields.", true);
          return;
        }
        onSuccess();
        showStatus("Preview mode: form validated, but nothing was sent. Run the backend to store real requests.");
        return;
      }

      fetch("/api/quotes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      })
        .then(function (res) {
          return res.json().catch(function () {
            return {};
          }).then(function (body) {
            return { res: res, body: body };
          });
        })
        .then(function (result) {
          if (submitBtn) submitBtn.disabled = false;
          if (result.res.ok) {
            onSuccess();
            return;
          }
          setFieldErrors(result.body.errors);
          showStatus(result.body.error || "Something went wrong.", true);
        })
        .catch(function () {
          if (submitBtn) submitBtn.disabled = false;
          showStatus("Could not reach the server. Please try again in a moment.", true);
        });
    });
  }
})();
