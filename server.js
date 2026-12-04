const express = require("express");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const app = express();
const PORT = process.env.PORT || 3000;

const DATA_DIR = path.join(__dirname, "data");
const DB_PATH = path.join(DATA_DIR, "db.json");

// Kredensial Admin (bisa di-override lewat environment variable saat deploy)
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || "Taskora@gmail.com";
const ADMIN_PASS = process.env.ADMIN_PASS || "TaskoraHere123";
const activeTokens = new Set();

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

// Data awal (seeding) agar website & grafik admin langsung hidup saat pertama dijalankan
const defaultData = {
  services: [
    {
      id: "srv-1",
      title: "Makalah, Esai & Jurnal Ilmiah",
      category: "Akademik",
      price: 75000,
      unit: "mulai / dokumen",
      turnaround: "1 - 3 Hari",
      badge: "Terpopuler",
      icon: "file-text",
      description:
        "Penulisan terstruktur dengan referensi jurnal kredibel, format APA/IEEE/Chicago, serta bebas plagiarisme.",
    },
    {
      id: "srv-2",
      title: "Presentasi PPT & Pitch Deck",
      category: "Desain & PPT",
      price: 55000,
      unit: "mulai / 10 slide",
      turnaround: "12 - 24 Jam",
      badge: "Cepat",
      icon: "presentation",
      description:
        "Desain slide modern bergaya korporat maupun akademik lengkap dengan infografis dan catatan presenter.",
    },
    {
      id: "srv-3",
      title: "Pemrograman Web & Tugas IT",
      category: "Teknologi & Data",
      price: 150000,
      unit: "mulai / proyek",
      turnaround: "2 - 5 Hari",
      badge: "Pro",
      icon: "code-2",
      description:
        "Pengerjaan tugas HTML/CSS/JS, Python, Java, PHP, Node.js, hingga perancangan basis data SQL & dokumentasi.",
    },
    {
      id: "srv-4",
      title: "Olah Data Statistik & SPSS/R",
      category: "Teknologi & Data",
      price: 120000,
      unit: "mulai / uji",
      turnaround: "1 - 3 Hari",
      badge: "Akurat",
      icon: "bar-chart-3",
      description:
        "Analisis regresi, validitas, reliabilitas, SEM-PLS, hingga interpretasi tabel siap masuk bab pembahasan.",
    },
    {
      id: "srv-5",
      title: "Parafrase & Penurunan Turnitin",
      category: "Akademik",
      price: 45000,
      unit: "mulai / 1.000 kata",
      turnaround: "6 - 24 Jam",
      badge: "Hemat",
      icon: "shield-check",
      description:
        "Parafrase manual menjaga makna ilmiah untuk menurunkan skor plagiarisme di bawah batas kampus.",
    },
    {
      id: "srv-6",
      title: "Tugas Sekolah, Rangkuman & Resume",
      category: "Sekolah",
      price: 35000,
      unit: "mulai / tugas",
      turnaround: "6 - 12 Jam",
      badge: "Kilat",
      icon: "book-open",
      description:
        "Penyelesaian soal latihan SMA/SMK, rangkuman buku/jurnal, serta penyusunan laporan praktikum rapi.",
    },
  ],
  orders: [
    {
      id: "ord-101",
      orderCode: "TSK-2601",
      customerName: "Nadia Putri",
      whatsapp: "081299881122",
      serviceTitle: "Makalah, Esai & Jurnal Ilmiah",
      notes: "Makalah Manajemen Strategis 12 halaman, format APA 7.",
      amount: 125000,
      paymentMethod: "DANA",
      status: "Sudah Selesai",
      createdAt: "2026-11-28T09:15:00.000Z",
    },
    {
      id: "ord-102",
      orderCode: "TSK-2602",
      customerName: "Raka Pratama",
      whatsapp: "085611223344",
      serviceTitle: "Pemrograman Web & Tugas IT",
      notes: "CRUD Inventaris barang menggunakan Node.js & Express.",
      amount: 275000,
      paymentMethod: "Bank Mandiri",
      status: "Sedang Dikerjakan",
      createdAt: "2026-12-01T14:30:00.000Z",
    },
    {
      id: "ord-103",
      orderCode: "TSK-2603",
      customerName: "Aulia Rahma",
      whatsapp: "081377665544",
      serviceTitle: "Presentasi PPT & Pitch Deck",
      notes: "18 slide tema minimalis biru untuk seminar proposal.",
      amount: 95000,
      paymentMethod: "GoPay",
      status: "Pesanan Diterima",
      createdAt: "2026-12-03T11:05:00.000Z",
    },
    {
      id: "ord-104",
      orderCode: "TSK-2604",
      customerName: "Dimas Saputra",
      whatsapp: "082144556677",
      serviceTitle: "Olah Data Statistik & SPSS/R",
      notes:
        "Uji regresi linear berganda 100 responden, menunggu kuesioner final.",
      amount: 160000,
      paymentMethod: "Bank Mandiri",
      status: "Pending",
      createdAt: "2026-12-04T08:40:00.000Z",
    },
    {
      id: "ord-105",
      orderCode: "TSK-2605",
      customerName: "Fajar Nugroho",
      whatsapp: "087899001122",
      serviceTitle: "Parafrase & Penurunan Turnitin",
      notes: "Dibatalkan karena revisi dosen berubah.",
      amount: 60000,
      paymentMethod: "DANA",
      status: "Dibatalkan",
      createdAt: "2026-12-02T16:20:00.000Z",
    },
  ],
};

function cloneDefaultData() {
  return JSON.parse(JSON.stringify(defaultData));
}

function normalizeDB(parsed) {
  const base = cloneDefaultData();
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return base;
  }
  return {
    services: Array.isArray(parsed.services) ? parsed.services : base.services,
    orders: Array.isArray(parsed.orders) ? parsed.orders : base.orders,
  };
}

function writeDB(data) {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const normalized = normalizeDB(data);
  const payload = JSON.stringify(normalized, null, 2);
  const tempPath = `${DB_PATH}.${process.pid}.tmp`;
  fs.writeFileSync(tempPath, payload, "utf-8");
  fs.renameSync(tempPath, DB_PATH);
}

function initDB() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DB_PATH)) {
    writeDB(defaultData);
  }
}

function readDB() {
  initDB();
  try {
    const raw = fs.readFileSync(DB_PATH, "utf-8").trim();
    if (!raw) {
      const seeded = cloneDefaultData();
      writeDB(seeded);
      return seeded;
    }
    const parsed = JSON.parse(raw);
    return normalizeDB(parsed);
  } catch (err) {
    console.warn(
      "db.json kosong atau tidak valid, melakukan reset otomatis ke defaultData:",
      err.message,
    );
    const seeded = cloneDefaultData();
    writeDB(seeded);
    return seeded;
  }
}

function generateOrderCode(existingOrders = []) {
  const usedCodes = new Set(
    existingOrders.map((o) => String(o.orderCode || "").toUpperCase()),
  );
  let code = "";
  let attempts = 0;
  do {
    const random = Math.floor(1000 + Math.random() * 9000);
    code = `TSK-${random}`;
    attempts += 1;
  } while (usedCodes.has(code) && attempts < 20);
  return code;
}

// Middleware proteksi Admin
function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!token || !activeTokens.has(token)) {
    return res
      .status(401)
      .json({ error: "Akses ditolak. Silakan login kembali." });
  }
  next();
}

// ==================== ROUTES HALAMAN ====================
app.get("/admin", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "admin.html"));
});

// ==================== PUBLIC API ====================
app.get("/api/services", (req, res) => {
  const db = readDB();
  res.json(db.services);
});

app.post("/api/orders", (req, res) => {
  const { customerName, whatsapp, serviceTitle, notes, amount, paymentMethod } =
    req.body || {};
  if (
    !String(customerName || "").trim() ||
    !String(whatsapp || "").trim() ||
    !String(serviceTitle || "").trim()
  ) {
    return res
      .status(400)
      .json({ error: "Nama, WhatsApp, dan layanan wajib diisi." });
  }
  const db = readDB();
  const numericAmount = Number(amount);
  const newOrder = {
    id: `ord-${Date.now()}`,
    orderCode: generateOrderCode(db.orders),
    customerName: String(customerName).trim(),
    whatsapp: String(whatsapp).trim(),
    serviceTitle: String(serviceTitle).trim(),
    notes: String(notes || "").trim(),
    amount:
      Number.isFinite(numericAmount) && numericAmount >= 0 ? numericAmount : 0,
    paymentMethod: String(paymentMethod || "DANA").trim() || "DANA",
    status: "Pesanan Diterima",
    createdAt: new Date().toISOString(),
  };
  db.orders.unshift(newOrder);
  writeDB(db);
  res.status(201).json(newOrder);
});

app.get("/api/orders/track/:code", (req, res) => {
  const code = String(req.params.code || "")
    .trim()
    .toUpperCase();
  if (!code) {
    return res.status(400).json({ error: "Kode pesanan wajib diisi." });
  }
  const db = readDB();
  const order = db.orders.find(
    (o) => String(o.orderCode || "").toUpperCase() === code,
  );
  if (!order) {
    return res.status(404).json({ error: "Kode pesanan tidak ditemukan." });
  }
  res.json({
    orderCode: order.orderCode,
    customerName: order.customerName,
    serviceTitle: order.serviceTitle,
    amount: order.amount,
    paymentMethod: order.paymentMethod,
    status: order.status,
    createdAt: order.createdAt,
  });
});

// ==================== ADMIN AUTH API ====================
app.post("/api/admin/login", (req, res) => {
  const { email, password } = req.body || {};
  if (email === ADMIN_EMAIL && password === ADMIN_PASS) {
    const token = crypto.randomBytes(24).toString("hex");
    activeTokens.add(token);
    return res.json({ token, email: ADMIN_EMAIL });
  }
  res.status(401).json({ error: "Email atau password salah." });
});

app.post("/api/admin/logout", requireAuth, (req, res) => {
  const token = (req.headers.authorization || "")
    .replace(/^Bearer\s+/i, "")
    .trim();
  activeTokens.delete(token);
  res.json({ success: true });
});

// ==================== ADMIN CRUD API ====================
app.get("/api/admin/dashboard", requireAuth, (req, res) => {
  const db = readDB();
  res.json(db);
});

// CRUD Layanan
app.post("/api/admin/services", requireAuth, (req, res) => {
  const { title, category, price, unit, turnaround, badge, icon, description } =
    req.body || {};
  if (!String(title || "").trim() || !String(category || "").trim()) {
    return res
      .status(400)
      .json({ error: "Judul dan kategori layanan wajib diisi." });
  }
  const db = readDB();
  const numericPrice = Number(price);
  const newService = {
    id: `srv-${Date.now()}`,
    title: String(title).trim(),
    category: String(category).trim(),
    price:
      Number.isFinite(numericPrice) && numericPrice >= 0 ? numericPrice : 0,
    unit: String(unit || "mulai / tugas").trim(),
    turnaround: String(turnaround || "1 - 2 Hari").trim(),
    badge: String(badge || "Standar").trim(),
    icon: String(icon || "layers").trim(),
    description: String(description || "").trim(),
  };
  db.services.push(newService);
  writeDB(db);
  res.status(201).json(newService);
});

app.put("/api/admin/services/:id", requireAuth, (req, res) => {
  const db = readDB();
  const idx = db.services.findIndex((s) => s.id === req.params.id);
  if (idx === -1) {
    return res.status(404).json({ error: "Layanan tidak ditemukan." });
  }

  const current = db.services[idx];
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const nextPrice =
    body.price !== undefined ? Number(body.price) : Number(current.price);

  db.services[idx] = {
    ...current,
    title: body.title !== undefined ? String(body.title).trim() : current.title,
    category:
      body.category !== undefined
        ? String(body.category).trim()
        : current.category,
    price:
      Number.isFinite(nextPrice) && nextPrice >= 0 ? nextPrice : current.price,
    unit: body.unit !== undefined ? String(body.unit).trim() : current.unit,
    turnaround:
      body.turnaround !== undefined
        ? String(body.turnaround).trim()
        : current.turnaround,
    badge: body.badge !== undefined ? String(body.badge).trim() : current.badge,
    icon: body.icon !== undefined ? String(body.icon).trim() : current.icon,
    description:
      body.description !== undefined
        ? String(body.description).trim()
        : current.description,
  };
  writeDB(db);
  res.json(db.services[idx]);
});

app.delete("/api/admin/services/:id", requireAuth, (req, res) => {
  const db = readDB();
  db.services = db.services.filter((s) => s.id !== req.params.id);
  writeDB(db);
  res.json({ success: true });
});

// CRUD Pesanan
app.post("/api/admin/orders", requireAuth, (req, res) => {
  const {
    customerName,
    whatsapp,
    serviceTitle,
    notes,
    amount,
    paymentMethod,
    status,
  } = req.body || {};
  if (
    !String(customerName || "").trim() ||
    !String(serviceTitle || "").trim()
  ) {
    return res
      .status(400)
      .json({ error: "Nama pelanggan dan layanan wajib diisi." });
  }
  const db = readDB();
  const numericAmount = Number(amount);
  const newOrder = {
    id: `ord-${Date.now()}`,
    orderCode: generateOrderCode(db.orders),
    customerName: String(customerName).trim(),
    whatsapp: String(whatsapp || "-").trim(),
    serviceTitle: String(serviceTitle).trim(),
    notes: String(notes || "").trim(),
    amount:
      Number.isFinite(numericAmount) && numericAmount >= 0 ? numericAmount : 0,
    paymentMethod: String(paymentMethod || "DANA").trim() || "DANA",
    status: String(status || "Pesanan Diterima").trim() || "Pesanan Diterima",
    createdAt: new Date().toISOString(),
  };
  db.orders.unshift(newOrder);
  writeDB(db);
  res.status(201).json(newOrder);
});

app.put("/api/admin/orders/:id", requireAuth, (req, res) => {
  const db = readDB();
  const idx = db.orders.findIndex((o) => o.id === req.params.id);
  if (idx === -1) {
    return res.status(404).json({ error: "Pesanan tidak ditemukan." });
  }

  const current = db.orders[idx];
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const nextAmount =
    body.amount !== undefined ? Number(body.amount) : Number(current.amount);

  db.orders[idx] = {
    ...current,
    customerName:
      body.customerName !== undefined
        ? String(body.customerName).trim()
        : current.customerName,
    whatsapp:
      body.whatsapp !== undefined
        ? String(body.whatsapp).trim()
        : current.whatsapp,
    serviceTitle:
      body.serviceTitle !== undefined
        ? String(body.serviceTitle).trim()
        : current.serviceTitle,
    notes: body.notes !== undefined ? String(body.notes).trim() : current.notes,
    amount:
      Number.isFinite(nextAmount) && nextAmount >= 0
        ? nextAmount
        : current.amount,
    paymentMethod:
      body.paymentMethod !== undefined
        ? String(body.paymentMethod).trim()
        : current.paymentMethod,
    status:
      body.status !== undefined ? String(body.status).trim() : current.status,
  };
  writeDB(db);
  res.json(db.orders[idx]);
});

app.delete("/api/admin/orders/:id", requireAuth, (req, res) => {
  const db = readDB();
  db.orders = db.orders.filter((o) => o.id !== req.params.id);
  writeDB(db);
  res.json({ success: true });
});

initDB();
app.listen(PORT, () => {
  console.log(`Taskora.id berjalan di http://localhost:${PORT}`);
  console.log(`Panel Admin tersedia di http://localhost:${PORT}/admin`);
});
