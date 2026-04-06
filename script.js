(() => {
  "use strict";

  const prefersReducedMotion = () =>
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const reduced = prefersReducedMotion();

  // --- GSAP + ScrollTrigger helpers ---
  const waitFor = (condition, timeoutMs = 4000) =>
    new Promise((resolve, reject) => {
      const start = performance.now();
      const tick = () => {
        if (condition()) return resolve();
        if (performance.now() - start > timeoutMs) return reject(new Error("Timeout"));
        requestAnimationFrame(tick);
      };
      tick();
    });

  const once = (fn) => {
    let done = false;
    return (...args) => {
      if (done) return;
      done = true;
      fn(...args);
    };
  };

  // --- Cursor glow (desktop-only) ---
  const initCursor = () => {
    if (!("gsap" in window)) return;
    const cursor = document.querySelector(".cursor");
    if (!cursor) return;

    const glow = cursor.querySelector(".cursor__glow");
    const dot = cursor.querySelector(".cursor__dot");
    if (!glow || !dot) return;

    const isFinePointer = window.matchMedia && window.matchMedia("(pointer: fine)").matches;
    if (!isFinePointer) return;

    let mx = window.innerWidth / 2;
    let my = window.innerHeight / 2;
    let x = mx;
    let y = my;
    let visible = true;

    const setPos = (el, px, py) => {
      el.style.left = `${px}px`;
      el.style.top = `${py}px`;
    };

    const rafLoop = () => {
      // Lerp for buttery motion
      x += (mx - x) * 0.14;
      y += (my - y) * 0.14;
      setPos(glow, x, y);
      setPos(dot, x, y);
      requestAnimationFrame(rafLoop);
    };

    rafLoop();

    window.addEventListener(
      "mousemove",
      (e) => {
        mx = e.clientX;
        my = e.clientY;
        if (!visible) {
          visible = true;
          cursor.style.opacity = "1";
        }
      },
      { passive: true }
    );

    window.addEventListener(
      "mouseleave",
      () => {
        visible = false;
        cursor.style.opacity = "0";
      },
      { passive: true }
    );

    // Hover affordance: brighten cursor glow for interactive elements
    const interactive = document.querySelectorAll("a, button, [role='button']");
    interactive.forEach((el) => {
      el.addEventListener("mouseenter", () => cursor.classList.add("is-interacting"));
      el.addEventListener("mouseleave", () => cursor.classList.remove("is-interacting"));
    });
  };

  // --- Preloader ---
  const initPreloader = async () => {
    const preloader = document.querySelector(".preloader");
    if (!preloader) return;
    if (reduced || !window.gsap) {
      // Ensure the page remains usable if animations can't run.
      preloader.style.display = "none";
      preloader.setAttribute("aria-hidden", "true");
      return;
    }

    const percentEl = document.getElementById("preloaderPercent");
    const barFill = document.getElementById("preloaderBarFill");
    if (!percentEl || !barFill) return;

    let proxy = { p: 0 };
    const setProgress = (v) => {
      const clamped = Math.max(0, Math.min(100, v));
      percentEl.textContent = `${Math.round(clamped)}%`;
      barFill.style.width = `${clamped}%`;
    };

    setProgress(0);
    const animation = gsap.to(proxy, {
      p: 100,
      duration: 1.35,
      ease: "power2.out",
      onUpdate: () => setProgress(proxy.p),
    });

    const hide = once(() => {
      gsap
        .timeline()
        .to(preloader, { autoAlpha: 0, duration: 0.35, ease: "power2.out" })
        .set(preloader, { display: "none" });
    });

    // Ensure we don't hide before page is ready (so the experience feels stable)
    const onLoad = () => hide();
    if (document.readyState === "complete") onLoad();
    else window.addEventListener("load", onLoad, { once: true });

    // In case load is very fast, avoid long layout shifts
    await animation;
  };

  // --- Smooth scrolling (Lenis) + anchor handling ---
  const initSmoothScroll = async () => {
    // Wait for Lenis availability
    if (!window.Lenis || reduced) return { lenis: null };

    // Some browsers may block external scripts; keep graceful fallback
    const lenis = new window.Lenis({
      duration: 1.1,
      smoothWheel: true,
      smoothTouch: false,
      lerp: 0.1,
    });

    const raf = (t) => {
      lenis.raf(t);
      requestAnimationFrame(raf);
    };
    requestAnimationFrame(raf);

    return { lenis };
  };

  // --- Navbar blur on scroll + mobile drawer ---
  const initNav = (lenis) => {
    const nav = document.querySelector(".nav");
    const burger = document.querySelector(".nav__burger");
    const drawer = document.querySelector(".navDrawer");
    const drawerClose = drawer ? drawer.querySelector(".navDrawer__close") : null;

    const setScrolled = () => {
      const y = window.scrollY || document.documentElement.scrollTop || 0;
      nav && nav.classList.toggle("nav--scrolled", y > 18);
    };

    setScrolled();
    window.addEventListener("scroll", setScrolled, { passive: true });
    if (lenis) lenis.on("scroll", setScrolled);

    const open = () => {
      if (!drawer) return;
      drawer.classList.add("navDrawer--open");
      drawer.setAttribute("aria-hidden", "false");
      if (burger) burger.setAttribute("aria-expanded", "true");
      document.body.style.overflow = "hidden";
    };

    const close = () => {
      if (!drawer) return;
      drawer.classList.remove("navDrawer--open");
      drawer.setAttribute("aria-hidden", "true");
      if (burger) burger.setAttribute("aria-expanded", "false");
      document.body.style.overflow = "";
    };

    if (burger) {
      burger.addEventListener("click", () => (drawer.classList.contains("navDrawer--open") ? close() : open()));
    }
    if (drawerClose) drawerClose.addEventListener("click", close);

    // Close on backdrop click
    if (drawer) {
      drawer.addEventListener("click", (e) => {
        if (e.target === drawer) close();
      });
    }

    // Close on nav link click (mobile)
    drawer?.querySelectorAll("a").forEach((a) => {
      a.addEventListener("click", () => close());
    });
  };

  // --- Reveal animations + parallax ---
  const initMotion = (lenis) => {
    if (!window.gsap || !window.ScrollTrigger || reduced) return;

    gsap.registerPlugin(ScrollTrigger);

    // Connect Lenis scroll -> ScrollTrigger update
    if (lenis) lenis.on("scroll", () => ScrollTrigger.update());

    // Reusable reveal
    const revealEls = Array.from(document.querySelectorAll("[data-reveal]"));
    revealEls.forEach((el) => {
      gsap.fromTo(
        el,
        { opacity: 0, y: 24 },
        {
          opacity: 1,
          y: 0,
          duration: 0.9,
          ease: "power3.out",
          scrollTrigger: {
            trigger: el,
            start: "top 88%",
            once: true,
          },
        }
      );
    });

    // Hero parallax
    gsap.to(".hero__bg", {
      yPercent: 8,
      ease: "none",
      scrollTrigger: {
        trigger: "#hero",
        start: "top top",
        end: "bottom top",
        scrub: true,
      },
    });

    // Animated counters (hero stats)
    const statValues = Array.from(document.querySelectorAll(".stat__value[data-count]"));
    statValues.forEach((el) => {
      const target = Number(el.getAttribute("data-count")) || 0;
      gsap.fromTo(
        el,
        { innerText: 0 },
        {
          innerText: target,
          duration: 1.15,
          ease: "power2.out",
          delay: 0.15,
          snap: { innerText: 1 },
          onUpdate: function () {
            el.textContent = `${Math.round(Number(el.textContent))}`;
          },
        }
      );
    });

    // Collection horizontal scroll (scroll-driven)
    const collectionSection = document.getElementById("collection");
    const track = document.querySelector(".collectionTrack");
    const scrollContainer = document.querySelector(".collectionScroll");

    if (collectionSection && track && scrollContainer) {
      let st;

      const setup = () => {
        st && st.kill();
        const paddingComp = 0; // keep simple; track uses fixed padding
        const maxX = track.scrollWidth - scrollContainer.clientWidth + paddingComp;
        if (maxX <= 40) return;

        gsap.set(track, { x: 0 });

        st = gsap.to(track, {
          x: -maxX,
          ease: "none",
          scrollTrigger: {
            trigger: collectionSection,
            start: "top top",
            end: () => `+=${Math.ceil(maxX)}`,
            scrub: true,
            pin: scrollContainer,
            anticipatePin: 1,
          },
        });
      };

      setup();
      window.addEventListener("resize", () => {
        // Debounce-like behavior
        window.clearTimeout(window.__su_susee_coll_to);
        window.__su_susee_coll_to = window.setTimeout(setup, 150);
      });
    }
  };

  // --- Bike card hover glow (mousemove-driven) ---
  const initBikeCardHover = () => {
    const cards = Array.from(document.querySelectorAll("[data-bike-card]"));
    if (!cards.length) return;

    // Reduced motion fallback: keep hover styles from CSS only
    if (reduced) return;

    cards.forEach((card) => {
      const img = card.querySelector("img");
      card.addEventListener("mousemove", (e) => {
        const r = card.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width; // 0..1
        const y = (e.clientY - r.top) / r.height; // 0..1

        const mx = x * 100;
        const my = y * 100;
        card.style.setProperty("--mx", `${mx}%`);
        card.style.setProperty("--my", `${my}%`);

        // 3D plate tilt variables (used by CSS ::before layers)
        const maxDeg = 10;
        const ry = (x - 0.5) * maxDeg; // rotate Y with horizontal movement
        const rx = (0.5 - y) * maxDeg; // rotate X with vertical movement
        card.style.setProperty("--rx", `${rx.toFixed(2)}deg`);
        card.style.setProperty("--ry", `${ry.toFixed(2)}deg`);
        // Slight image highlight for premium feel
        if (img) img.style.transform = "scale(1.14)";
      });
      card.addEventListener("mouseleave", () => {
        card.style.removeProperty("--mx");
        card.style.removeProperty("--my");
        card.style.removeProperty("--rx");
        card.style.removeProperty("--ry");
        if (img) img.style.transform = "";
      });
    });
  };

  // Topic-aware GT650 plate background (CSS variable)
  const initGt650TopicBackground = () => {
    const els = Array.from(document.querySelectorAll("[data-gt650-topic]"));
    if (!els.length) return;

    const cache = new Map();
    els.forEach((el) => {
      const topic = (el.getAttribute("data-gt650-topic") || "").trim();
      if (!topic) return;

      if (!cache.has(topic)) {
        const url = `https://source.unsplash.com/1600x1000/?motorcycle,gt650,${encodeURIComponent(topic)}`;
        cache.set(topic, url);
      }

      const bgUrl = cache.get(topic);
      el.style.setProperty("--gt650-bg", `url("${bgUrl}")`);
    });
  };

  // Adds subtle 3D tilt to gallery tiles for the GT650 model plate
  const initGalleryTilt = () => {
    const items = Array.from(document.querySelectorAll(".galleryItem"));
    if (!items.length) return;
    if (reduced) return;

    items.forEach((item) => {
      const r = item.getBoundingClientRect();
      void r;
      item.addEventListener("mousemove", (e) => {
        const rect = item.getBoundingClientRect();
        const x = (e.clientX - rect.left) / rect.width;
        const y = (e.clientY - rect.top) / rect.height;

        const maxDeg = 8;
        const ry = (x - 0.5) * maxDeg;
        const rx = (0.5 - y) * maxDeg;

        item.style.setProperty("--rx", `${rx.toFixed(2)}deg`);
        item.style.setProperty("--ry", `${ry.toFixed(2)}deg`);
      });

      item.addEventListener("mouseleave", () => {
        item.style.removeProperty("--rx");
        item.style.removeProperty("--ry");
      });
    });
  };

  // --- Lightbox ---
  const initLightbox = () => {
    const lightbox = document.getElementById("lightbox");
    const backdrop = lightbox?.querySelector("[data-close]");
    const panel = lightbox?.querySelector(".lightbox__panel");
    const imgEl = document.getElementById("lightboxImg");
    const captionEl = document.getElementById("lightboxCaption");
    const lightboxMedia = lightbox?.querySelector(".lightbox__media");
    const closeBtns = Array.from(lightbox?.querySelectorAll("[data-close]") || []);
    const prevBtn = lightbox?.querySelector('[data-nav="prev"]');
    const nextBtn = lightbox?.querySelector('[data-nav="next"]');

    const items = Array.from(document.querySelectorAll("[data-lightbox]"));
    if (!lightbox || !items.length) return;

    const topicCache = new Map();
    const getBgForTopic = (topic) => {
      if (!topic) return "";
      if (topicCache.has(topic)) return topicCache.get(topic);
      const url = `https://source.unsplash.com/1600x1000/?motorcycle,gt650,${encodeURIComponent(topic)}`;
      topicCache.set(topic, url);
      return url;
    };

    const gallery = items.map((btn) => {
      const img = btn.querySelector("img");
      return {
        src: img?.src || "",
        alt: img?.alt || "Gallery",
        topic: btn.getAttribute("data-gt650-topic") || "",
      };
    });

    let index = 0;
    let lastActive = null;
    let animInFlight = false;

    const setOpen = (open) => {
      lightbox.setAttribute("aria-hidden", open ? "false" : "true");
      if (open) {
        document.body.style.overflow = "hidden";
      } else {
        document.body.style.overflow = "";
      }
    };

    const openAt = (i) => {
      if (!gallery[i]) return;
      index = i;
      const { src, alt, topic } = gallery[index];
      imgEl.src = src;
      captionEl.textContent = alt || "Gallery";

      if (lightboxMedia && topic) {
        const bgUrl = getBgForTopic(topic);
        lightboxMedia.style.setProperty("--gt650-bg", `url("${bgUrl}")`);
      }

      lastActive = document.activeElement;
      setOpen(true);

      if (reduced || !window.gsap) return;
      if (animInFlight) return;
      animInFlight = true;

      const backdropEl = lightbox.querySelector(".lightbox__backdrop");
      gsap.set(panel, { scale: 0.98, y: 14, opacity: 0 });
      gsap.set(backdropEl, { opacity: 0 });

      gsap
        .timeline({
          onComplete: () => {
            animInFlight = false;
          },
        })
        .to(backdropEl, { opacity: 1, duration: 0.22, ease: "power2.out" })
        .to(panel, { scale: 1, y: 0, opacity: 1, duration: 0.42, ease: "power3.out" }, "<");

      // Focus for accessibility
      const closeBtn = closeBtns[0];
      if (closeBtn) closeBtn.focus();
    };

    const close = () => {
      if (lightboxMedia) lightboxMedia.style.removeProperty("--gt650-bg");

      if (reduced || !window.gsap) {
        setOpen(false);
        return;
      }
      if (animInFlight) return;
      animInFlight = true;

      const backdropEl = lightbox.querySelector(".lightbox__backdrop");
      gsap
        .timeline({
          onComplete: () => {
            animInFlight = false;
            setOpen(false);
          },
        })
        .to(backdropEl, { opacity: 0, duration: 0.18, ease: "power2.out" })
        .to(panel, { scale: 0.985, y: 10, opacity: 0, duration: 0.24, ease: "power2.in" }, "<")
        .set(panel, { clearProps: "all" });

      if (lastActive && lastActive.focus) lastActive.focus();
    };

    const next = () => openAt((index + 1) % gallery.length);
    const prev = () => openAt((index - 1 + gallery.length) % gallery.length);

    items.forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.getAttribute("data-img")) || 0;
        openAt(idx);
      });
    });

    closeBtns.forEach((b) => b.addEventListener("click", close));
    prevBtn && prevBtn.addEventListener("click", (e) => (e.stopPropagation(), prev()));
    nextBtn && nextBtn.addEventListener("click", (e) => (e.stopPropagation(), next()));

    // Backdrop click
    const backdropEl = lightbox.querySelector(".lightbox__backdrop");
    backdropEl?.addEventListener("click", close);

    document.addEventListener("keydown", (e) => {
      const isOpen = lightbox.getAttribute("aria-hidden") === "false";
      if (!isOpen) return;
      if (e.key === "Escape") close();
      if (e.key === "ArrowRight") next();
      if (e.key === "ArrowLeft") prev();
    });
  };

  // --- Testimonials slider (premium fade motion) ---
  const initTestimonials = () => {
    const quotes = Array.from(document.querySelectorAll(".quote"));
    if (!quotes.length) return;

    const prevBtn = document.getElementById("testiPrev");
    const nextBtn = document.getElementById("testiNext");
    const progressFill = document.getElementById("testiProgress");
    const totalSlides = quotes.length;
    let index = 0;
    let timer = null;
    const intervalMs = 6500;
    const transitionMs = 520;

    const setActiveInstant = (idx) => {
      quotes.forEach((q, i) => {
        q.classList.toggle("quote--active", i === idx);
      });
    };

    // Start with first slide visible
    setActiveInstant(index);

    const show = (nextIndex, { resetTimer = true } = {}) => {
      if (nextIndex === index) return;

      const current = quotes[index];
      const next = quotes[nextIndex];
      index = nextIndex;

      if (reduced || !window.gsap) {
        setActiveInstant(index);
        if (resetTimer) reset();
        return;
      }

      next.classList.add("quote--active");

      const tl = gsap.timeline();
      tl.to(current, { opacity: 0, y: 10, duration: transitionMs / 1000, ease: "power3.out" });
      tl.to(next, { opacity: 1, y: 0, duration: transitionMs / 1000, ease: "power3.out" }, "<");
      tl.eventCallback("onComplete", () => {
        quotes.forEach((q, i) => q.classList.toggle("quote--active", i === index));
        if (resetTimer) reset();
      });
    };

    const resetProgress = () => {
      if (!progressFill || reduced || !window.gsap) return;
      gsap.set(progressFill, { width: "0%" });
      gsap.to(progressFill, {
        width: "100%",
        duration: intervalMs / 1000,
        ease: "none",
      });
    };

    const reset = () => {
      if (timer) window.clearInterval(timer);
      resetProgress();
      timer = window.setInterval(() => {
        show((index + 1) % totalSlides);
      }, intervalMs);
    };

    resetProgress();
    timer = window.setInterval(() => show((index + 1) % totalSlides), intervalMs);

    prevBtn?.addEventListener("click", () => show((index - 1 + totalSlides) % totalSlides));
    nextBtn?.addEventListener("click", () => show((index + 1) % totalSlides));
  };

  // --- Contact form + lead topic prefill ---
  const initContact = () => {
    const form = document.getElementById("contactForm");
    if (!form) return;
    const toast = document.getElementById("toast");
    const toastText = document.getElementById("toastText");

    const messageEl = form.querySelector('textarea[name="message"]');
    const emailEl = form.querySelector('input[name="email"]');
    const nameEl = form.querySelector('input[name="name"]');

    const presets = {
      book:
        "Hi Susee Bike Gallery—I'd like to book a private visit.\n\nPreferred date/time:\nLocation / city:\nWhat bikes I want to see:\n\nThank you!",
      sell:
        "Hi Susee—I'm looking to sell my bike.\n\nBrand / model:\nYear:\nCondition (brief):\nAsking price (optional):\nLocation:\n\nThank you!",
      partner:
        "Hi Susee—I'd like to partner with you.\n\nBrand / studio:\nGoals for the partnership:\nTimeline:\nWhere you operate:\n\nThank you!",
    };

    const prefill = (topic) => {
      const preset = presets[topic] || "";
      if (!messageEl) return;

      const current = messageEl.value.trim();
      if (!current) messageEl.value = preset;
      else if (preset && !current.includes(preset.split("\n")[0])) messageEl.value = `${current}\n\n${preset}`;

      // Scroll to contact smoothly
      const contactSection = document.getElementById("contact");
      if (contactSection) contactSection.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
      window.setTimeout(() => messageEl.focus(), 250);
    };

    document.querySelectorAll(".js-featureBtn, .js-book").forEach((btn) => {
      btn.addEventListener("click", () => {
        const topic = btn.getAttribute("data-topic") || "book";
        prefill(topic);
      });
    });

    const showToast = (text) => {
      if (toastText) toastText.textContent = text;
      toast?.setAttribute("aria-hidden", "false");

      if (!reduced && window.gsap) {
        gsap.fromTo(
          toast.querySelector(".toast__inner"),
          { y: 8, opacity: 0 },
          { y: 0, opacity: 1, duration: 0.25, ease: "power3.out" }
        );
        gsap.to(toast.querySelector(".toast__inner"), {
          y: 6,
          opacity: 0,
          delay: 2.6,
          duration: 0.45,
          ease: "power3.in",
          onComplete: () => toast.setAttribute("aria-hidden", "true"),
        });
      } else {
        window.setTimeout(() => toast?.setAttribute("aria-hidden", "true"), 2800);
      }
    };

    form.addEventListener("submit", async (e) => {
      e.preventDefault();

      const name = (nameEl?.value || "").trim();
      const email = (emailEl?.value || "").trim();
      const message = (messageEl?.value || "").trim();

      if (!name || !email || !message) {
        showToast("Please complete all fields.");
        return;
      }

      // Basic email validation
      const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
      if (!emailOk) {
        showToast("Please enter a valid email address.");
        return;
      }

      showToast("Sending your message…");

      try {
        const res = await fetch("/api/contact", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name, email, message, source: "website" }),
        });

        if (!res.ok) throw new Error(`HTTP ${res.status}`);

        showToast("Message sent. We’ll reach out shortly.");
        form.reset();
        // Keep focus context after reset
        window.setTimeout(() => form.querySelector("input[name='name']")?.focus(), 200);
      } catch (err) {
        // Backend not available (or offline). Keep UX graceful.
        showToast("Could not send right now. Please try again.");
      }
    });
  };

  // --- Tickets form submission ---
  const initTickets = () => {
    const form = document.getElementById("ticketForm");
    if (!form) return;

    const toast = document.getElementById("toast");
    const toastText = document.getElementById("toastText");
    const nameEl = form.querySelector('input[name="name"]');
    const emailEl = form.querySelector('input[name="email"]');
    const phoneEl = form.querySelector('input[name="phone"]');
    const eventEl = form.querySelector('select[name="event"]');
    const qtyEl = form.querySelector('input[name="quantity"]');

    const showToast = (text) => {
      if (toastText) toastText.textContent = text;
      toast?.setAttribute("aria-hidden", "false");

      if (!reduced && window.gsap && toast?.querySelector(".toast__inner")) {
        gsap.fromTo(
          toast.querySelector(".toast__inner"),
          { y: 8, opacity: 0 },
          { y: 0, opacity: 1, duration: 0.25, ease: "power3.out" }
        );
        gsap.to(toast.querySelector(".toast__inner"), {
          y: 6,
          opacity: 0,
          delay: 2.6,
          duration: 0.45,
          ease: "power3.in",
          onComplete: () => toast.setAttribute("aria-hidden", "true"),
        });
      } else {
        window.setTimeout(() => toast?.setAttribute("aria-hidden", "true"), 2800);
      }
    };

    // Prefill + scroll to tickets when user clicks event CTAs
    document.querySelectorAll(".js-ticketBtn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const eventName = btn.getAttribute("data-event") || "";
        if (eventEl && eventName) eventEl.value = eventName;

        const ticketsSection = document.getElementById("tickets");
        if (ticketsSection) ticketsSection.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
        window.setTimeout(() => qtyEl?.focus(), 250);
      });
    });

    form.addEventListener("submit", async (e) => {
      e.preventDefault();

      const name = (nameEl?.value || "").trim();
      const email = (emailEl?.value || "").trim();
      const phone = (phoneEl?.value || "").trim();
      const eventName = (eventEl?.value || "").trim();
      const quantity = Number(qtyEl?.value || 0);

      if (!name || !email || !phone || !eventName || !quantity) {
        showToast("Please complete all ticket fields.");
        return;
      }

      const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
      if (!emailOk) {
        showToast("Please enter a valid email address.");
        return;
      }

      if (Number.isNaN(quantity) || quantity < 1 || quantity > 8) {
        showToast("Ticket quantity must be between 1 and 8.");
        return;
      }

      showToast("Reserving tickets…");

      try {
        const res = await fetch("/api/tickets", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name, email, phone, event: eventName, quantity, source: "website" }),
        });

        if (!res.ok) throw new Error(`HTTP ${res.status}`);

        showToast("Booked request received. Check your email to confirm.");
        form.reset();
      } catch (err) {
        showToast("Could not book right now. Please try again.");
      }
    });
  };

  // --- Anchor scrolling integration with Lenis ---
  const initAnchorScrolling = (lenis) => {
    const anchors = Array.from(document.querySelectorAll('a[href^="#"]'));
    anchors.forEach((a) => {
      a.addEventListener("click", (e) => {
        const href = a.getAttribute("href") || "";
        if (href === "#") {
          e.preventDefault();
          return;
        }
        const id = href.startsWith("#") ? href.slice(1) : "";
        if (!id) return;
        const target = document.getElementById(id);
        if (!target) return;

        e.preventDefault();
        if (lenis) lenis.scrollTo(target, { offset: 8 });
        else target.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
      });
    });
  };

  // --- Wire up CTA hover micro interactions ---
  const initTrackButtons = () => {
    document.querySelectorAll(".js-track").forEach((el) => {
      el.addEventListener("mouseenter", () => {
        // subtle "active" style via transform is already in CSS; keep JS minimal
      });
    });
  };

  // --- Theme Toggle (Light/Dark Mode) ---
  const initTheme = () => {
    const toggle = document.querySelector(".js-theme-toggle");
    if (!toggle) return;
    const icon = toggle.querySelector(".theme-icon");

    const getTheme = () => localStorage.getItem("susee-theme") || (window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark");
    const setTheme = (theme) => {
      document.documentElement.setAttribute("data-theme", theme);
      localStorage.setItem("susee-theme", theme);
      if (icon) icon.textContent = theme === "light" ? "☀" : "☾";
    };

    setTheme(getTheme());

    toggle.addEventListener("click", () => {
      const current = document.documentElement.getAttribute("data-theme");
      const next = current === "light" ? "dark" : "light";
      setTheme(next);
    });
  };

  // --- Main initialization ---
  const start = async () => {
    // Ensure theme is set immediately for visual stability
    initTheme();

    // Ensure GSAP is loaded for motion features
    if (!reduced) {
      try {
        await waitFor(() => window.gsap && window.ScrollTrigger, 5000);
      } catch {
        // If CDN fails, the page still renders beautifully without motion.
      }
    }

    initCursor();
    await initPreloader();

    const { lenis } = await initSmoothScroll();
    initNav(lenis);
    initAnchorScrolling(lenis);
    initContact();
    initTickets();
    initGt650TopicBackground();
    initBikeCardHover();
    initGalleryTilt();
    initLightbox();
    initTestimonials();
    initTrackButtons();
    initMotion(lenis);

    // Update footer year
    const yearEl = document.getElementById("year");
    if (yearEl) yearEl.textContent = `${new Date().getFullYear()}`;
  };

  document.addEventListener("DOMContentLoaded", start);
})();

