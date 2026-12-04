let token = localStorage.getItem("taskora_admin_token") || "";
let dbState = { services: [], orders: [] };
let revenueChartInstance = null;
let statusChartInstance = null;

function formatIDR(num) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(num || 0);
}

function getStatusClass(status) {
  const map = {
    "Pesanan Diterima": "status-diterima",
    "Sedang Dikerjakan": "status-dikerjakan",
    "Sudah Selesai": "status-selesai",
    Pending: "status-pending",
    Dibatalkan: "status-dibatalkan",
  };
  return map[status] || "status-diterima";
}

function normalizeWaNumber(phone) {
  let cleaned = String(phone || "").replace(/\D/g, "");
  if (cleaned.startsWith("0")) {
    cleaned = "62" + cleaned.slice(1);
  }
  return cleaned;
}

function generateNextOrderCode() {
  const yearPrefix = String(new Date().getFullYear()).slice(-2);
  let maxNum = Number(`${yearPrefix}00`);

  dbState.orders.forEach((o) => {
    const match = String(o.orderCode || "").match(/TSK-(\d+)/i);
    if (match) {
      const num = Number(match[1]);
      if (num > maxNum) maxNum = num;
    }
  });

  return `TSK-${maxNum + 1}`;
}

function copyOrderCode(code, el) {
  navigator.clipboard.writeText(code).then(() => {
    const original = el.textContent;
    el.textContent = "Tersalin!";
    setTimeout(() => {
      el.textContent = original;
    }, 1200);
  });
}

function sendTrackingWA(orderId) {
  const order = dbState.orders.find((o) => o.id === orderId);
  if (!order) return;

  const waNumber = normalizeWaNumber(order.whatsapp);
  if (!waNumber) {
    alert("Nomor WhatsApp pelanggan belum diisi.");
    return;
  }

  const trackingUrl = `${window.location.origin}/#tracking`;
  const message =
    `Halo *${order.customerName}*, pesanan Anda di *Taskora.id* telah kami catat.\n\n` +
    `*Kode Tracking:* ${order.orderCode}\n` +
    `*Layanan:* ${order.serviceTitle}\n` +
    `*Nominal:* ${formatIDR(order.amount)}\n` +
    `*Pembayaran:* ${order.paymentMethod}\n` +
    `*Status:* ${order.status}\n\n` +
    `Pantau progres pengerjaan secara langsung di:\n${trackingUrl}\n` +
    `Masukkan kode *${order.orderCode}* pada kolom Lacak Tugas. Terima kasih!`;

  window.open(
    `https://wa.me/${waNumber}?text=${encodeURIComponent(message)}`,
    "_blank",
    "noopener,noreferrer",
  );
}

function closeModal(id) {
  const modal = document.getElementById(id);
  if (modal) modal.classList.remove("open");
}

function switchTab(tabName, btn) {
  ["overview", "orders", "services"].forEach((t) => {
    const el = document.getElementById(`tab-${t}`);
    if (el) el.style.display = t === tabName ? "block" : "none";
  });
  document
    .querySelectorAll(".admin-nav-btn")
    .forEach((b) => b.classList.remove("active"));
  if (btn) btn.classList.add("active");
}

function handleUnauthorized() {
  localStorage.removeItem("taskora_admin_token");
  token = "";
  alert("Sesi admin berakhir atau belum login. Silakan login kembali.");
  document.getElementById("dashboard-view").style.display = "none";
  document.getElementById("login-view").style.display = "flex";
}

// ==================== LOGIN & LOGOUT ====================
document.getElementById("login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = document.getElementById("login-email").value.trim();
  const password = document.getElementById("login-pass").value;
  const errEl = document.getElementById("login-error");
  errEl.textContent = "";

  try {
    const res = await fetch("/api/admin/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      errEl.textContent =
        errData.error || errData.message || "Email atau password tidak sesuai.";
      return;
    }

    const data = await res.json();
    token = data.token;
    localStorage.setItem("taskora_admin_token", token);
    showDashboard();
  } catch (err) {
    errEl.textContent = "Gagal terhubung ke server.";
  }
});

async function logout() {
  try {
    await fetch("/api/admin/logout", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch (_) {}
  localStorage.removeItem("taskora_admin_token");
  token = "";
  document.getElementById("dashboard-view").style.display = "none";
  document.getElementById("login-view").style.display = "flex";
}

async function showDashboard() {
  if (!token) {
    document.getElementById("login-view").style.display = "flex";
    document.getElementById("dashboard-view").style.display = "none";
    return;
  }

  const res = await fetch("/api/admin/dashboard", {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (res.status === 401) {
    localStorage.removeItem("taskora_admin_token");
    token = "";
    document.getElementById("login-view").style.display = "flex";
    document.getElementById("dashboard-view").style.display = "none";
    return;
  }

  if (!res.ok) {
    alert("Gagal memuat data dashboard.");
    return;
  }

  dbState = await res.json();
  document.getElementById("login-view").style.display = "none";
  document.getElementById("dashboard-view").style.display = "grid";
  renderAll();
}

function renderAll() {
  renderKPIs();
  renderCharts();
  renderOrdersTable();
  renderServicesTable();
  populateServiceSuggestions();
  if (window.lucide && typeof window.lucide.createIcons === "function") {
    window.lucide.createIcons();
  }
}

// ==================== SARAN LAYANAN UNTUK INPUT MANUAL ====================
function populateServiceSuggestions() {
  const datalist = document.getElementById("aom-service-list");
  if (!datalist) return;
  datalist.innerHTML = dbState.services
    .map((s) => `<option value="${s.title}"></option>`)
    .join("");
}

const aomServiceInput = document.getElementById("aom-service");
if (aomServiceInput) {
  aomServiceInput.addEventListener("change", (e) => {
    const amountInput = document.getElementById("aom-amount");
    const matched = dbState.services.find(
      (s) => s.title.toLowerCase() === e.target.value.trim().toLowerCase(),
    );
    if (matched && amountInput && !amountInput.value) {
      amountInput.value = matched.price;
    }
  });
}

// ==================== KPI & KALKULATOR MANUAL ====================
function renderKPIs() {
  const completedRevenue = dbState.orders
    .filter((o) => o.status === "Sudah Selesai")
    .reduce((sum, o) => sum + Number(o.amount || 0), 0);

  const activeRevenue = dbState.orders
    .filter(
      (o) =>
        o.status === "Pesanan Diterima" || o.status === "Sedang Dikerjakan",
    )
    .reduce((sum, o) => sum + Number(o.amount || 0), 0);

  const grossInput = document.getElementById("calc-gross");
  if (grossInput) grossInput.value = completedRevenue;
  calculateManualRevenue();

  document.getElementById("kpi-container").innerHTML = `
    <div class="kpi-card">
      <div style="font-size:0.8rem; color:var(--slate-600); font-weight:600;">Pendapatan Selesai</div>
      <div style="font-size:1.45rem; font-weight:800; color:#047857; margin-top:6px;">${formatIDR(completedRevenue)}</div>
    </div>
    <div class="kpi-card">
      <div style="font-size:0.8rem; color:var(--slate-600); font-weight:600;">Potensi Berjalan</div>
      <div style="font-size:1.45rem; font-weight:800; color:var(--old-blue); margin-top:6px;">${formatIDR(activeRevenue)}</div>
    </div>
    <div class="kpi-card">
      <div style="font-size:0.8rem; color:var(--slate-600); font-weight:600;">Total Pesanan</div>
      <div style="font-size:1.45rem; font-weight:800; color:var(--old-blue); margin-top:6px;">${dbState.orders.length}</div>
    </div>
    <div class="kpi-card">
      <div style="font-size:0.8rem; color:var(--slate-600); font-weight:600;">Layanan Aktif</div>
      <div style="font-size:1.45rem; font-weight:800; color:var(--old-blue); margin-top:6px;">${dbState.services.length}</div>
    </div>
  `;
}

function calculateManualRevenue() {
  const grossEl = document.getElementById("calc-gross");
  const costEl = document.getElementById("calc-cost");
  const discEl = document.getElementById("calc-disc");
  const outEl = document.getElementById("calc-output");
  if (!grossEl || !costEl || !discEl || !outEl) return;

  const gross = Number(grossEl.value) || 0;
  const cost = Number(costEl.value) || 0;
  const disc = Number(discEl.value) || 0;
  const net = gross - cost - disc;
  const margin = gross > 0 ? ((net / gross) * 100).toFixed(1) : 0;

  outEl.innerHTML = `
    Pendapatan Bersih: <span style="color:${net >= 0 ? "#047857" : "#B91C1C"};">${formatIDR(net)}</span>
    &nbsp;|&nbsp; Margin Bersih: <span>${margin}%</span>
  `;
}

// ==================== CHARTS ====================
function renderCharts() {
  const revCanvas = document.getElementById("revenueChart");
  const stCanvas = document.getElementById("statusChart");
  if (!revCanvas || !stCanvas || typeof Chart === "undefined") return;

  const validOrders = dbState.orders
    .filter((o) => o.status !== "Dibatalkan")
    .slice(0, 8)
    .reverse();
  const revCtx = revCanvas.getContext("2d");
  if (revenueChartInstance) revenueChartInstance.destroy();
  revenueChartInstance = new Chart(revCtx, {
    type: "bar",
    data: {
      labels: validOrders.map((o) => o.orderCode),
      datasets: [
        {
          label: "Nominal (Rp)",
          data: validOrders.map((o) => o.amount),
          backgroundColor: "#1A365D",
          borderRadius: 8,
        },
      ],
    },
    options: { responsive: true, plugins: { legend: { display: false } } },
  });

  const statuses = [
    "Pesanan Diterima",
    "Sedang Dikerjakan",
    "Sudah Selesai",
    "Pending",
    "Dibatalkan",
  ];
  const counts = statuses.map(
    (st) => dbState.orders.filter((o) => o.status === st).length,
  );

  const stCtx = stCanvas.getContext("2d");
  if (statusChartInstance) statusChartInstance.destroy();
  statusChartInstance = new Chart(stCtx, {
    type: "doughnut",
    data: {
      labels: statuses,
      datasets: [
        {
          data: counts,
          backgroundColor: [
            "#2563EB",
            "#7C3AED",
            "#059669",
            "#D97706",
            "#DC2626",
          ],
        },
      ],
    },
    options: { responsive: true },
  });
}

// ==================== CRUD PESANAN (INPUT MANUAL) ====================
function renderOrdersTable() {
  const tbody = document.getElementById("orders-tbody");
  tbody.innerHTML = dbState.orders
    .map(
      (o) => `
    <tr>
      <td class="font-mono" style="font-weight:700;">
        <button
          type="button"
          title="Klik untuk salin kode tracking"
          style="background:none; border:none; padding:0; font:inherit; color:inherit; cursor:pointer;"
          onclick="copyOrderCode('${o.orderCode}', this)"
        >${o.orderCode}</button>
      </td>
      <td>
        <div style="font-weight:700;">${o.customerName}</div>
        <div style="font-size:0.78rem; color:var(--slate-600);">${o.whatsapp}</div>
      </td>
      <td>${o.serviceTitle}</td>
      <td style="font-weight:700;">${formatIDR(o.amount)}</td>
      <td>${o.paymentMethod}</td>
      <td>
        <select class="status-badge ${getStatusClass(o.status)}" style="border:none; cursor:pointer; font-family:inherit;" onchange="quickUpdateStatus('${o.id}', this.value)">
          ${[
            "Pesanan Diterima",
            "Sedang Dikerjakan",
            "Sudah Selesai",
            "Pending",
            "Dibatalkan",
          ]
            .map(
              (st) =>
                `<option value="${st}" ${o.status === st ? "selected" : ""}>${st}</option>`,
            )
            .join("")}
        </select>
      </td>
      <td>
        <div style="display:flex; gap:6px; flex-wrap:wrap;">
          <button class="btn btn-sm" style="padding:6px 10px; background:#DCFCE7; color:#166534;" title="Kirim Kode Tracking ke WA Pelanggan" onclick="sendTrackingWA('${o.id}')">WA</button>
          <button class="btn btn-primary btn-sm" style="padding:6px 10px;" title="Cetak Struk PDF" onclick="generateReceiptPDF('${o.id}')">PDF</button>
          <button class="btn btn-ghost btn-sm" style="padding:6px 10px; color:var(--old-blue); border-color:var(--border-light);" onclick="openAdminOrderModal('${o.id}')">Edit</button>
          <button class="btn btn-sm" style="padding:6px 10px; background:#FEE2E2; color:#B91C1C;" onclick="deleteOrder('${o.id}')">Hapus</button>
        </div>
      </td>
    </tr>`,
    )
    .join("");
}

async function quickUpdateStatus(id, status) {
  try {
    const res = await fetch(`/api/admin/orders/${id}`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ status }),
    });
    if (res.status === 401) return handleUnauthorized();
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      alert(errData.error || errData.message || "Gagal mengubah status.");
      return;
    }
    showDashboard();
  } catch (err) {
    alert("Gagal terhubung ke server saat mengubah status.");
  }
}

function openAdminOrderModal(id = "") {
  const modal = document.getElementById("admin-order-modal");
  const order = dbState.orders.find((o) => o.id === id);
  document.getElementById("aom-title").textContent = order
    ? "Edit Pesanan"
    : "Input Pesanan Manual";
  document.getElementById("aom-id").value = order ? order.id : "";

  const codeInput = document.getElementById("aom-code");
  if (codeInput) {
    codeInput.value = order ? order.orderCode : generateNextOrderCode();
  }

  document.getElementById("aom-name").value = order ? order.customerName : "";
  document.getElementById("aom-wa").value = order ? order.whatsapp : "";
  document.getElementById("aom-service").value = order
    ? order.serviceTitle
    : "";
  document.getElementById("aom-amount").value = order ? order.amount : "";
  document.getElementById("aom-payment").value = order
    ? order.paymentMethod
    : "DANA";
  document.getElementById("aom-status").value = order
    ? order.status
    : "Pesanan Diterima";
  document.getElementById("aom-notes").value = order ? order.notes : "";
  modal.classList.add("open");
}

document
  .getElementById("admin-order-form")
  .addEventListener("submit", async (e) => {
    e.preventDefault();
    const submitBtn = e.target.querySelector('button[type="submit"]');
    if (submitBtn) submitBtn.disabled = true;

    try {
      const id = document.getElementById("aom-id").value;
      const codeInput = document.getElementById("aom-code");

      const payload = {
        customerName: document.getElementById("aom-name").value.trim(),
        whatsapp: document.getElementById("aom-wa").value.trim(),
        serviceTitle: document.getElementById("aom-service").value.trim(),
        amount: Number(document.getElementById("aom-amount").value) || 0,
        paymentMethod: document.getElementById("aom-payment").value,
        status: document.getElementById("aom-status").value,
        notes: document.getElementById("aom-notes").value.trim(),
      };

      if (!payload.customerName || !payload.serviceTitle) {
        alert("Nama pelanggan dan layanan wajib diisi.");
        return;
      }

      if (codeInput && codeInput.value.trim()) {
        payload.orderCode = codeInput.value.trim().toUpperCase();
      }

      const url = id ? `/api/admin/orders/${id}` : "/api/admin/orders";
      const method = id ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });

      if (res.status === 401) {
        handleUnauthorized();
        return;
      }

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        alert(
          errData.error ||
            errData.message ||
            "Gagal menyimpan pesanan. Periksa data kembali.",
        );
        return;
      }

      closeModal("admin-order-modal");
      showDashboard();
    } catch (err) {
      alert("Gagal terhubung ke server saat menyimpan pesanan.");
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });

async function deleteOrder(id) {
  if (!confirm("Hapus pesanan ini secara permanen?")) return;
  try {
    const res = await fetch(`/api/admin/orders/${id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.status === 401) return handleUnauthorized();
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      alert(errData.error || errData.message || "Gagal menghapus pesanan.");
      return;
    }
    showDashboard();
  } catch (err) {
    alert("Gagal terhubung ke server saat menghapus pesanan.");
  }
}

// ==================== CRUD LAYANAN ====================
function renderServicesTable() {
  const tbody = document.getElementById("services-tbody");
  tbody.innerHTML = dbState.services
    .map(
      (s) => `
    <tr>
      <td style="font-weight:700;">${s.title}</td>
      <td>${s.category}</td>
      <td style="font-weight:700;">${formatIDR(s.price)}</td>
      <td>${s.turnaround}</td>
      <td><span class="service-badge">${s.badge}</span></td>
      <td>
        <div style="display:flex; gap:6px;">
          <button class="btn btn-ghost btn-sm" style="padding:6px 10px; color:var(--old-blue); border-color:var(--border-light);" onclick="openServiceModal('${s.id}')">Edit</button>
          <button class="btn btn-sm" style="padding:6px 10px; background:#FEE2E2; color:#B91C1C;" onclick="deleteService('${s.id}')">Hapus</button>
        </div>
      </td>
    </tr>`,
    )
    .join("");
}

function openServiceModal(id = "") {
  const modal = document.getElementById("service-modal");
  const srv = dbState.services.find((s) => s.id === id);
  document.getElementById("sm-title").textContent = srv
    ? "Edit Layanan"
    : "Tambah Layanan Baru";
  document.getElementById("sm-id").value = srv ? srv.id : "";
  document.getElementById("sm-name").value = srv ? srv.title : "";
  document.getElementById("sm-category").value = srv
    ? srv.category
    : "Akademik";
  document.getElementById("sm-price").value = srv ? srv.price : "";
  document.getElementById("sm-unit").value = srv ? srv.unit : "mulai / tugas";
  document.getElementById("sm-turnaround").value = srv
    ? srv.turnaround
    : "1 - 2 Hari";
  document.getElementById("sm-badge").value = srv ? srv.badge : "Standar";
  document.getElementById("sm-desc").value = srv ? srv.description : "";
  modal.classList.add("open");
}

document
  .getElementById("service-form")
  .addEventListener("submit", async (e) => {
    e.preventDefault();
    const submitBtn = e.target.querySelector('button[type="submit"]');
    if (submitBtn) submitBtn.disabled = true;

    try {
      const id = document.getElementById("sm-id").value;
      const payload = {
        title: document.getElementById("sm-name").value.trim(),
        category: document.getElementById("sm-category").value.trim(),
        price: Number(document.getElementById("sm-price").value) || 0,
        unit: document.getElementById("sm-unit").value.trim(),
        turnaround: document.getElementById("sm-turnaround").value.trim(),
        badge: document.getElementById("sm-badge").value.trim(),
        description: document.getElementById("sm-desc").value.trim(),
      };

      if (!payload.title || !payload.category) {
        alert("Judul dan kategori layanan wajib diisi.");
        return;
      }

      const url = id ? `/api/admin/services/${id}` : "/api/admin/services";
      const method = id ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });

      if (res.status === 401) {
        handleUnauthorized();
        return;
      }

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        alert(errData.error || errData.message || "Gagal menyimpan layanan.");
        return;
      }

      closeModal("service-modal");
      showDashboard();
    } catch (err) {
      alert("Gagal terhubung ke server saat menyimpan layanan.");
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });

async function deleteService(id) {
  if (!confirm("Hapus layanan ini dari katalog website?")) return;
  try {
    const res = await fetch(`/api/admin/services/${id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.status === 401) return handleUnauthorized();
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      alert(errData.error || errData.message || "Gagal menghapus layanan.");
      return;
    }
    showDashboard();
  } catch (err) {
    alert("Gagal terhubung ke server saat menghapus layanan.");
  }
}

// ==================== GENERATOR STRUK PDF (jsPDF) ====================
function generateReceiptPDF(orderId) {
  const order = dbState.orders.find((o) => o.id === orderId);
  if (!order) return;

  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: "mm", format: "a5" });

  // Header Old Blue
  doc.setFillColor(26, 54, 93);
  doc.rect(0, 0, 148, 36, "F");

  doc.setTextColor(235, 248, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text("TASKORA.ID", 14, 18);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text("Struk Resmi Pembayaran & Layanan Akademik", 14, 25);
  doc.text("WhatsApp: 0812-7300-5048 | Taskora@gmail.com", 14, 30);

  // Info Pesanan
  doc.setTextColor(26, 54, 93);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text(`KODE PESANAN: ${order.orderCode}`, 14, 48);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  const dateStr = new Date(order.createdAt).toLocaleString("id-ID");
  doc.text(`Tanggal       : ${dateStr}`, 14, 56);
  doc.text(`Pelanggan     : ${order.customerName}`, 14, 63);
  doc.text(`WhatsApp      : ${order.whatsapp}`, 14, 70);
  doc.text(`Pembayaran    : ${order.paymentMethod}`, 14, 77);
  doc.text(`Status        : ${order.status}`, 14, 84);

  // Kotak Rincian Blue Ice
  doc.setFillColor(235, 248, 255);
  doc.roundedRect(14, 94, 120, 38, 3, 3, "F");

  doc.setFont("helvetica", "bold");
  doc.text("Rincian Layanan", 19, 103);
  doc.setFont("helvetica", "normal");
  doc.text(order.serviceTitle, 19, 111);
  if (order.notes) {
    doc.setFontSize(8.5);
    doc.text(`Catatan: ${order.notes.slice(0, 65)}`, 19, 118);
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.text(`TOTAL: ${formatIDR(order.amount)}`, 19, 127);

  // Footer Struk
  doc.setDrawColor(26, 54, 93);
  doc.line(14, 150, 134, 150);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    "Terima kasih telah mempercayakan tugas Anda kepada Taskora.id.",
    14,
    158,
  );
  doc.text(
    "Dokumen ini sah dan diterbitkan otomatis oleh sistem Taskora.id.",
    14,
    164,
  );

  doc.save(`Struk-${order.orderCode}-Taskora.pdf`);
}

if (token) {
  showDashboard();
}
