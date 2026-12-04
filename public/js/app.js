let allServices = [];
const WA_NUMBER = "6281273005048";

function escapeHTML(str = "") {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatIDR(num) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(Number(num) || 0);
}

function formatOrderCode(code = "") {
  return String(code).trim().toUpperCase();
}

function formatPaymentMethod(method = "") {
  return String(method).trim();
}

function getStatusClass(status) {
  const map = {
    "Pesanan Diterima": "status-diterima",
    "Sedang Dikerjakan": "status-dikerjakan",
    "Sudah Selesai": "status-selesai",
    Revisi: "status-revisi",
    Pending: "status-pending",
    Dibatalkan: "status-dibatalkan",
  };
  return map[status] || "status-diterima";
}

function refreshIcons() {
  if (window.lucide && typeof window.lucide.createIcons === "function") {
    window.lucide.createIcons();
  }
}

function initSecretAdminLogo() {
  const navLogo = document.querySelector("header .brand-logo");
  if (!navLogo || navLogo.dataset.adminTriggerBound) return;
  navLogo.dataset.adminTriggerBound = "true";

  const REQUIRED_CLICKS = 5;
  const RESET_MS = 1800;
  let clickCount = 0;
  let resetTimer = null;

  navLogo.addEventListener("click", (e) => {
    clickCount += 1;
    clearTimeout(resetTimer);

    if (clickCount >= REQUIRED_CLICKS) {
      e.preventDefault();
      clickCount = 0;
      window.location.assign("/admin");
      return;
    }

    resetTimer = setTimeout(() => {
      clickCount = 0;
    }, RESET_MS);
  });
}

function initNavbarActiveState() {
  const navLinks = [...document.querySelectorAll(".nav-links a, .mobile-tab")];
  if (!navLinks.length) return;

  let manualLockUntil = 0;

  const normalizeHash = (raw = "") => {
    if (!raw) return "";
    const hashPart = raw.includes("#") ? raw.split("#")[1] : raw;
    return hashPart ? `#${hashPart.replace(/^#/, "")}` : "";
  };

  const setActiveNav = (targetHash) => {
    const cleanHash = normalizeHash(targetHash);
    if (!cleanHash) return;

    navLinks.forEach((link) => {
      const linkHash = normalizeHash(link.getAttribute("href") || "");
      const isMatch = linkHash && linkHash === cleanHash;

      link.classList.toggle("active", isMatch);
      link.classList.toggle("is-active", isMatch);

      if (isMatch) {
        link.setAttribute("aria-current", "page");
      } else {
        link.removeAttribute("aria-current");
      }
    });
  };

  // Kumpulkan semua section yang dituju oleh navbar / mobile tab
  const sectionMap = new Map();
  navLinks.forEach((link) => {
    const h = normalizeHash(link.getAttribute("href") || "");
    if (h) {
      const id = h.slice(1);
      const sec = document.getElementById(id);
      if (sec) sectionMap.set(id, sec);
    }
  });
  const sections = [...sectionMap.values()];

  navLinks.forEach((link) => {
    link.addEventListener("click", () => {
      const h = normalizeHash(link.getAttribute("href") || "");
      if (h) {
        setActiveNav(h);
        // Kunci sementara selama smooth scroll agar tidak lompat balik ke beranda
        manualLockUntil = Date.now() + 850;
      }
    });
  });

  const syncWithScroll = () => {
    if (Date.now() < manualLockUntil || !sections.length) return;

    const scrollOffset = window.scrollY + 140;
    let activeId = sections[0].id;

    for (const sec of sections) {
      if (sec.offsetTop <= scrollOffset) {
        activeId = sec.id;
      }
    }

    // Jika sudah sampai paling bawah halaman, aktifkan section paling bawah
    const nearBottom =
      window.innerHeight + window.scrollY >=
      document.documentElement.scrollHeight - 40;
    if (nearBottom) {
      activeId = sections[sections.length - 1].id;
    }

    setActiveNav(`#${activeId}`);
  };

  if (window.location.hash) {
    setActiveNav(window.location.hash);
    manualLockUntil = Date.now() + 850;
  } else {
    syncWithScroll();
  }

  window.addEventListener("scroll", syncWithScroll, { passive: true });
  window.addEventListener("hashchange", () => {
    if (window.location.hash) {
      setActiveNav(window.location.hash);
      manualLockUntil = Date.now() + 850;
    }
  });
}

function initGSAP() {
  if (!window.gsap) return;

  if (window.ScrollTrigger) {
    gsap.registerPlugin(ScrollTrigger);
  }

  // Animasi Hero
  if (document.querySelector(".gs-hero")) {
    gsap.from(".gs-hero", {
      y: 32,
      opacity: 0,
      duration: 0.85,
      stagger: 0.12,
      ease: "power3.out",
      clearProps: "transform,opacity",
    });
  }

  // Parallax Scroll
  if (window.ScrollTrigger) {
    document.querySelectorAll("[data-parallax]").forEach((el) => {
      const speed = parseFloat(el.dataset.parallax) || 0;
      gsap.to(el, {
        yPercent: speed * 100,
        ease: "none",
        scrollTrigger: {
          trigger: ".hero",
          start: "top top",
          end: "bottom top",
          scrub: true,
        },
      });
    });

    // Scroll Reveal per elemen
    gsap.utils.toArray(".gs-reveal").forEach((elem) => {
      gsap.from(elem, {
        y: 36,
        opacity: 0,
        duration: 0.75,
        ease: "power2.out",
        clearProps: "transform,opacity",
        scrollTrigger: {
          trigger: elem,
          start: "top 86%",
          once: true,
        },
      });
    });
  }
}

function hideSkeleton() {
  const skeleton = document.getElementById("skeleton-overlay");
  if (skeleton) {
    skeleton.classList.add("hidden");
  }
}

async function loadServices() {
  try {
    const res = await fetch("/api/services");
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    const data = await res.json();
    allServices = Array.isArray(data)
      ? data
      : Array.isArray(data.services)
        ? data.services
        : Array.isArray(data.data)
          ? data.data
          : [];

    renderCategoryFilters();
    renderServices("Semua");
  } catch (err) {
    console.error("Gagal memuat layanan:", err);
    const grid = document.getElementById("services-grid");
    if (grid) {
      grid.innerHTML = `<div class="empty-state">Gagal memuat daftar layanan. Silakan muat ulang halaman.</div>`;
    }
  } finally {
    setTimeout(() => {
      hideSkeleton();
      refreshIcons();
      initGSAP();
      if (window.ScrollTrigger) {
        ScrollTrigger.refresh();
      }
    }, 650);
  }
}

function renderCategoryFilters() {
  const container = document.getElementById("category-filters");
  if (!container) return;

  const uniqueCats = [
    ...new Set(allServices.map((s) => s.category).filter(Boolean)),
  ];
  const categories = ["Semua", ...uniqueCats];

  container.innerHTML = categories
    .map(
      (cat, idx) =>
        `<button type="button" class="filter-pill ${idx === 0 ? "active" : ""}" data-category="${escapeHTML(cat)}" onclick="filterServices('${escapeHTML(cat)}', this)">${escapeHTML(cat)}</button>`,
    )
    .join("");
}

function filterServices(category, btn) {
  document
    .querySelectorAll(".filter-pill")
    .forEach((b) => b.classList.remove("active"));

  if (btn) {
    btn.classList.add("active");
  }

  renderServices(category);

  if (window.ScrollTrigger) {
    requestAnimationFrame(() => ScrollTrigger.refresh());
  }
}

function renderServices(category) {
  const grid = document.getElementById("services-grid");
  if (!grid) return;

  const filtered =
    category === "Semua"
      ? allServices
      : allServices.filter((s) => s.category === category);

  if (!filtered.length) {
    grid.innerHTML = `<div class="empty-state">Belum ada layanan pada kategori ini.</div>`;
    return;
  }

  grid.innerHTML = filtered
    .map((s) => {
      const id = s.id ?? s._id ?? "";
      const iconName = escapeHTML(s.icon || "layers");
      const badgeText = escapeHTML(s.badge || s.category || "Layanan");
      const titleText = escapeHTML(s.title || "");
      const descText = escapeHTML(s.description || "");
      const turnaroundText = escapeHTML(s.turnaround || "-");
      const categoryText = escapeHTML(s.category || "Umum");
      const unitText = s.unit ? escapeHTML(s.unit) : "";
      const featuredClass = s.featured ? " featured" : "";

      return `
      <article class="service-card${featuredClass}">
        <div class="service-card-top">
          <div class="service-icon">
            <i data-lucide="${iconName}" width="22" height="22"></i>
          </div>
          <span class="service-badge">${badgeText}</span>
        </div>

        <div class="service-body">
          <h3 class="service-title">${titleText}</h3>
          <p class="service-desc">${descText}</p>
        </div>

        <div class="service-tags">
          <span class="service-tag-item">
            <i data-lucide="clock" width="14" height="14"></i>
            <span>${turnaroundText}</span>
          </span>
          <span class="service-tag-item">
            <i data-lucide="tag" width="14" height="14"></i>
            <span>${categoryText}</span>
          </span>
        </div>

        <div class="service-meta">
          <div class="service-price">
            <small>Mulai dari</small>
            ${formatIDR(s.price)}
            ${unitText ? `<span class="service-unit">${unitText}</span>` : ""}
          </div>
        </div>

        <div class="service-footer">
          <button type="button" class="btn btn-primary" onclick="orderViaWA('${escapeHTML(String(id))}')">
            <span>Pesan Sekarang</span>
            <i data-lucide="arrow-right" width="16" height="16"></i>
          </button>
        </div>
      </article>`;
    })
    .join("");

  refreshIcons();

  if (window.gsap) {
    gsap.fromTo(
      ".service-card",
      { y: 20, opacity: 0 },
      {
        y: 0,
        opacity: 1,
        duration: 0.45,
        stagger: 0.07,
        ease: "power2.out",
        clearProps: "all",
      },
    );
  }
}

// Langsung arahkan pesanan ke WhatsApp
function orderViaWA(serviceId = "") {
  const selected = allServices.find(
    (s) => String(s.id ?? s._id ?? "") === String(serviceId),
  );

  const message = selected
    ? `Halo Taskora.id, saya ingin memesan layanan *${selected.title}* (${formatIDR(selected.price)}). Mohon info selanjutnya.`
    : `Halo Taskora.id, saya ingin mulai memesan layanan. Mohon info lebih lanjut.`;

  const url = `https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(message)}`;
  window.open(url, "_blank", "noopener,noreferrer");
}

// Alias agar tombol HTML lama tetap mengarah ke WhatsApp
function openOrderModal(serviceId = "") {
  orderViaWA(serviceId);
}

// Lacak Pesanan (dari kode yang diinput manual di admin)
const trackForm = document.getElementById("track-form");
if (trackForm) {
  trackForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const inputEl = document.getElementById("track-code");
    const resultEl = document.getElementById("track-result");
    const code = inputEl ? formatOrderCode(inputEl.value) : "";

    if (!code || !resultEl) return;

    try {
      const res = await fetch(`/api/orders/track/${encodeURIComponent(code)}`);

      if (!res.ok) {
        resultEl.innerHTML = `<div class="track-error">Kode pesanan <strong>${escapeHTML(code)}</strong> tidak ditemukan.</div>`;
        return;
      }

      const order = await res.json();
      const paymentLabel = formatPaymentMethod(order.paymentMethod);
      const paymentText = paymentLabel ? ` • ${escapeHTML(paymentLabel)}` : "";

      resultEl.innerHTML = `
        <div class="track-card">
          <div class="track-header">
            <div>
              <div class="font-mono" style="font-size: 0.85rem; color: var(--blue-ice);">${escapeHTML(formatOrderCode(order.orderCode))}${paymentText}</div>
              <div style="font-weight: 700; font-size: 1.05rem;">${escapeHTML(order.serviceTitle)}</div>
              <div style="font-size: 0.86rem; color: rgba(235,248,255,0.75);">Pemesan: ${escapeHTML(order.customerName)} • Estimasi: ${formatIDR(order.amount)}</div>
            </div>
            <span class="status-badge ${getStatusClass(order.status)}">${escapeHTML(order.status)}</span>
          </div>
        </div>
      `;
    } catch (err) {
      resultEl.innerHTML = `<div class="track-error">Gagal mengecek pesanan. Silakan coba lagi.</div>`;
    }
  });
}

async function copyText(text, btn) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      const temp = document.createElement("textarea");
      temp.value = text;
      temp.setAttribute("readonly", "");
      temp.style.position = "absolute";
      temp.style.left = "-9999px";
      document.body.appendChild(temp);
      temp.select();
      document.execCommand("copy");
      document.body.removeChild(temp);
    }
  } catch (err) {
    console.error("Gagal menyalin teks:", err);
  }

  if (!btn) return;
  const original = btn.innerHTML;
  btn.classList.add("copied");
  btn.innerHTML = "Tersalin";
  setTimeout(() => {
    btn.classList.remove("copied");
    btn.innerHTML = original;
    refreshIcons();
  }, 1500);
}

function initApp() {
  initSecretAdminLogo();
  initNavbarActiveState();
  loadServices();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initApp);
} else {
  initApp();
}
