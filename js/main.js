(() => {
  "use strict";

  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const root = document.documentElement;

  /* ---------------- Footer year ---------------- */
  const yearEl = document.getElementById("year");
  if (yearEl) yearEl.textContent = new Date().getFullYear();

  /* ---------------- Theme toggle ---------------- */
  const themeToggle = document.getElementById("theme-toggle");
  const storedTheme = localStorage.getItem("qm-theme");
  if (storedTheme) root.setAttribute("data-theme", storedTheme);

  themeToggle?.addEventListener("click", () => {
    const current = root.getAttribute("data-theme") === "light" ? "light" : "dark";
    const next = current === "light" ? "dark" : "light";
    root.setAttribute("data-theme", next);
    localStorage.setItem("qm-theme", next);
  });

  /* ---------------- Mobile menu ---------------- */
  const menuToggle = document.getElementById("menu-toggle");
  const navLinks = document.getElementById("nav-links");
  const menuIcon = document.getElementById("menu-icon");

  const closeMenu = () => {
    navLinks.classList.remove("is-open");
    menuToggle.setAttribute("aria-expanded", "false");
    menuIcon.innerHTML = '<use href="#i-menu"/>';
  };

  menuToggle?.addEventListener("click", () => {
    const isOpen = navLinks.classList.toggle("is-open");
    menuToggle.setAttribute("aria-expanded", String(isOpen));
    menuIcon.innerHTML = isOpen ? '<use href="#i-close"/>' : '<use href="#i-menu"/>';
  });

  navLinks?.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", closeMenu);
  });

  /* ---------------- Navbar scroll state + scroll-spy ---------------- */
  const navbar = document.getElementById("navbar");
  const sections = document.querySelectorAll("section[id]");
  const navAnchors = document.querySelectorAll(".nav-links a");

  const onScroll = () => {
    navbar.classList.toggle("is-scrolled", window.scrollY > 12);

    let currentId = sections[0]?.id;
    const scrollPos = window.scrollY + 120;
    sections.forEach((sec) => {
      if (sec.offsetTop <= scrollPos) currentId = sec.id;
    });

    navAnchors.forEach((a) => {
      a.classList.toggle("is-active", a.getAttribute("href") === `#${currentId}`);
    });
  };

  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  /* ---------------- Certifications expand ---------------- */
  const certsToggle = document.getElementById("certs-toggle");
  const certsHidden = document.getElementById("certs-hidden");

  certsToggle?.addEventListener("click", () => {
    const isOpen = certsHidden.classList.toggle("is-open");
    certsToggle.textContent = isOpen ? "Show less" : "Show all 20";
  });

  /* ---------------- Count-up stats ---------------- */
  const counters = document.querySelectorAll("[data-count]");

  const animateCount = (el) => {
    const target = parseFloat(el.dataset.count);
    const decimals = parseInt(el.dataset.decimals || "0", 10);
    if (prefersReducedMotion) {
      el.textContent = target.toFixed(decimals);
      return;
    }
    const duration = 1200;
    const start = performance.now();

    const tick = (now) => {
      const progress = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      el.textContent = (target * eased).toFixed(decimals);
      if (progress < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };

  const counterObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          animateCount(entry.target);
          counterObserver.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.6 }
  );
  counters.forEach((el) => counterObserver.observe(el));

  /* ---------------- GSAP scroll reveals + motion layer ---------------- */
  const CARD_SELECTOR =
    ".project-card, .timeline-item, .gallery-item, .edu-card, .cert-item, .info-card, .stat";
  const TILT_SELECTOR =
    ".project-card, .timeline-card, .gallery-item, .edu-card, .cert-item, .info-card, .stat";

  if (window.gsap && window.ScrollTrigger) {
    gsap.registerPlugin(ScrollTrigger);

    if (prefersReducedMotion) {
      gsap.set(".reveal", { opacity: 1, y: 0, scale: 1 });
    } else {
      const isHeroReveal = (el) => el.closest(".hero-inner") || el.closest(".hero-photo-wrap");
      const heroEls = Array.from(document.querySelectorAll(".reveal")).filter(isHeroReveal);
      const scrollEls = Array.from(document.querySelectorAll(".reveal")).filter((el) => !isHeroReveal(el));

      scrollEls.forEach((el) => {
        const isCard = el.matches(CARD_SELECTOR);
        gsap.fromTo(
          el,
          isCard ? { opacity: 0, y: 28, scale: 0.94 } : { opacity: 0, y: 22 },
          {
            opacity: 1,
            y: 0,
            scale: 1,
            duration: isCard ? 0.55 : 0.65,
            ease: isCard ? "back.out(1.5)" : "power3.out",
            scrollTrigger: {
              trigger: el,
              start: "top 90%",
              toggleActions: "play none none none",
            },
          }
        );
      });

      /* Hero entrance timeline: word-split headline + coordinated cascade */
      const splitWords = (el) => {
        const words = el.textContent.trim().split(/\s+/);
        el.innerHTML = "";
        const spans = [];
        words.forEach((word, i) => {
          const outer = document.createElement("span");
          outer.className = "split-word";
          const inner = document.createElement("span");
          inner.textContent = word;
          outer.appendChild(inner);
          el.appendChild(outer);
          spans.push(inner);
          if (i < words.length - 1) el.appendChild(document.createTextNode(" "));
        });
        return spans;
      };

      const heroH1 = document.querySelector(".hero h1");
      const heroWordSpans = heroH1 ? splitWords(heroH1) : [];

      gsap.set(heroWordSpans, { yPercent: 130, rotateX: -55, opacity: 0 });
      gsap.set(heroEls, { opacity: 0, y: 24 });

      const heroTl = gsap.timeline({ defaults: { ease: "power3.out" } });
      heroTl
        .to(heroWordSpans, {
          yPercent: 0,
          rotateX: 0,
          opacity: 1,
          duration: 0.8,
          stagger: 0.06,
          ease: "expo.out",
        })
        .to(
          heroEls,
          { opacity: 1, y: 0, duration: 0.6, stagger: 0.09 },
          "-=0.35"
        );
    }

    /* ---------------- Magnetic hover: buttons + icon buttons ---------------- */
    if (!prefersReducedMotion && matchMedia("(hover: hover) and (pointer: fine)").matches) {
      document.querySelectorAll(".btn, .icon-btn").forEach((el) => {
        el.classList.add("magnetic");
        const xTo = gsap.quickTo(el, "x", { duration: 0.4, ease: "elastic.out(1,0.4)" });
        const yTo = gsap.quickTo(el, "y", { duration: 0.4, ease: "elastic.out(1,0.4)" });

        el.addEventListener("mousemove", (e) => {
          const r = el.getBoundingClientRect();
          xTo((e.clientX - r.left - r.width / 2) * 0.35);
          yTo((e.clientY - r.top - r.height / 2) * 0.35);
        });
        el.addEventListener("mouseleave", () => {
          xTo(0);
          yTo(0);
        });
      });

      /* ---------------- Card tilt on hover ---------------- */
      document.querySelectorAll(TILT_SELECTOR).forEach((card) => {
        card.classList.add("tilt-target");
        const rxTo = gsap.quickTo(card, "rotationX", { duration: 0.4, ease: "power3.out" });
        const ryTo = gsap.quickTo(card, "rotationY", { duration: 0.4, ease: "power3.out" });
        const yTo = gsap.quickTo(card, "y", { duration: 0.4, ease: "power3.out" });

        card.addEventListener("mousemove", (e) => {
          const r = card.getBoundingClientRect();
          const px = (e.clientX - r.left) / r.width - 0.5;
          const py = (e.clientY - r.top) / r.height - 0.5;
          rxTo(py * -6);
          ryTo(px * 6);
          yTo(-4);
        });
        card.addEventListener("mouseleave", () => {
          rxTo(0);
          ryTo(0);
          yTo(0);
        });
      });

      /* ---------------- Ambient cursor glow ---------------- */
      const glow = document.getElementById("cursor-glow");
      if (glow) {
        const glowX = gsap.quickTo(glow, "x", { duration: 0.5, ease: "power3.out" });
        const glowY = gsap.quickTo(glow, "y", { duration: 0.5, ease: "power3.out" });
        window.addEventListener("mousemove", (e) => {
          glow.classList.add("is-active");
          glowX(e.clientX);
          glowY(e.clientY);
        });
        document.addEventListener("mouseleave", () => glow.classList.remove("is-active"));
      }
    }
  } else {
    // GSAP failed to load (offline/CDN blocked) — ensure content is still visible.
    document.querySelectorAll(".reveal").forEach((el) => {
      el.style.opacity = "1";
      el.style.transform = "none";
    });
  }
})();
