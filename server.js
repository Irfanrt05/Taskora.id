require("dotenv").config();
const express = require("express");
const path = require("path");
const crypto = require("crypto");
const { Pool } = require("pg");

const app = express();
const PORT = process.env.PORT || 3000;

// Kredensial Admin (bisa di-override lewat environment variable saat deploy)
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || "Taskora@gmail.com";
const ADMIN_PASS = process.env.ADMIN_PASS || "TaskoraHere123";
const AUTH_SECRET =
  process.env.AUTH_SECRET ||
  crypto
    .createHash("sha256")
    .update(`${ADMIN_EMAIL}:${ADMIN_PASS}`)
    .digest("hex");

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

function signAdminToken(email) {
  const payload = Buffer.from(
    JSON.stringify({ email, exp: Date.now() + 1000 * 60 * 60 * 24 }),
  ).toString("base64url");
  const sig = crypto
    .createHmac("sha256", AUTH_SECRET)
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

function verifyAdminToken(token) {
  if (!token || !token.includes(".")) return null;
  const [payload, sig] = token.split(".");
  const expectedSig = crypto
    .createHmac("sha256", AUTH_SECRET)
    .update(payload)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (
    sigBuf.length !== expBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expBuf)
  ) {
    return null;
  }

  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!data.exp || Date.now() > data.exp) return null;
    return data;
  } catch {
    return null;
  }
}

function mapService(row) {
  return {
    id: row.id,
    title: row.title,
    category: row.category,
    price: Number(row.price) || 0,
    unit: row.unit,
    turnaround: row.turnaround,
    badge: row.badge,
    icon: row.icon,
    description: row.description,
  };
}

function mapOrder(row) {
  return {
    id: row.id,
    orderCode: row.order_code,
    customerName: row.customer_name,
    whatsapp: row.whatsapp,
    serviceTitle: row.service_title,
    notes: row.notes,
    amount: Number(row.amount) || 0,
    paymentMethod: row.payment_method,
    status: row.status,
    createdAt: row.created_at,
  };
}

async function generateOrderCode() {
  for (let i = 0; i < 20; i++) {
    const code = `TSK-${Math.floor(1000 + Math.random() * 9000)}`;
    const { rowCount } = await pool.query(
      "SELECT 1 FROM orders WHERE UPPER(order_code) = UPPER($1) LIMIT 1",
      [code],
    );
    if (rowCount === 0) return code;
  }
  return `TSK-${Date.now().toString().slice(-4)}`;
}

// Middleware proteksi Admin
function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  const session = verifyAdminToken(token);
  if (!session) {
    return res
      .status(401)
      .json({ error: "Akses ditolak. Silakan login kembali." });
  }
  req.admin = session;
  next();
}

// ==================== ROUTES HALAMAN ====================
app.get("/admin", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "admin.html"));
});

// ==================== PUBLIC API ====================
app.get("/api/services", async (req, res) => {
  try {
    const { rows } = await pool.query("SELECT * FROM services ORDER BY id ASC");
    res.json(rows.map(mapService));
  } catch (err) {
    console.error("GET /api/services error:", err);
    res.status(500).json({ error: "Gagal mengambil data layanan." });
  }
});

app.post("/api/orders", async (req, res) => {
  try {
    const {
      customerName,
      whatsapp,
      serviceTitle,
      notes,
      amount,
      paymentMethod,
    } = req.body || {};
    if (
      !String(customerName || "").trim() ||
      !String(whatsapp || "").trim() ||
      !String(serviceTitle || "").trim()
    ) {
      return res
        .status(400)
        .json({ error: "Nama, WhatsApp, dan layanan wajib diisi." });
    }

    const id = `ord-${Date.now()}`;
    const orderCode = await generateOrderCode();
    const numericAmount = Number(amount);
    const safeAmount =
      Number.isFinite(numericAmount) && numericAmount >= 0
        ? Math.round(numericAmount)
        : 0;

    const { rows } = await pool.query(
      `INSERT INTO orders
        (id, order_code, customer_name, whatsapp, service_title, notes, amount, payment_method, status, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())
       RETURNING *`,
      [
        id,
        orderCode,
        String(customerName).trim(),
        String(whatsapp).trim(),
        String(serviceTitle).trim(),
        String(notes || "").trim(),
        safeAmount,
        String(paymentMethod || "DANA").trim() || "DANA",
        "Pesanan Diterima",
      ],
    );

    res.status(201).json(mapOrder(rows[0]));
  } catch (err) {
    console.error("POST /api/orders error:", err);
    res.status(500).json({ error: "Gagal membuat pesanan." });
  }
});

app.get("/api/orders/track/:code", async (req, res) => {
  try {
    const code = String(req.params.code || "")
      .trim()
      .toUpperCase();
    if (!code) {
      return res.status(400).json({ error: "Kode pesanan wajib diisi." });
    }

    const { rows } = await pool.query(
      "SELECT * FROM orders WHERE UPPER(order_code) = $1 LIMIT 1",
      [code],
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: "Kode pesanan tidak ditemukan." });
    }

    const order = mapOrder(rows[0]);
    res.json({
      orderCode: order.orderCode,
      customerName: order.customerName,
      serviceTitle: order.serviceTitle,
      amount: order.amount,
      paymentMethod: order.paymentMethod,
      status: order.status,
      createdAt: order.createdAt,
    });
  } catch (err) {
    console.error("GET /api/orders/track/:code error:", err);
    res.status(500).json({ error: "Gagal melacak pesanan." });
  }
});

// ==================== ADMIN AUTH API ====================
app.post("/api/admin/login", (req, res) => {
  const { email, password } = req.body || {};
  if (email === ADMIN_EMAIL && password === ADMIN_PASS) {
    const token = signAdminToken(ADMIN_EMAIL);
    return res.json({ token, email: ADMIN_EMAIL });
  }
  res.status(401).json({ error: "Email atau password salah." });
});

app.post("/api/admin/logout", requireAuth, (req, res) => {
  res.json({ success: true });
});

// ==================== ADMIN CRUD API ====================
app.get("/api/admin/dashboard", requireAuth, async (req, res) => {
  try {
    const [srvRes, ordRes] = await Promise.all([
      pool.query("SELECT * FROM services ORDER BY id ASC"),
      pool.query("SELECT * FROM orders ORDER BY created_at DESC"),
    ]);
    res.json({
      services: srvRes.rows.map(mapService),
      orders: ordRes.rows.map(mapOrder),
    });
  } catch (err) {
    console.error("GET /api/admin/dashboard error:", err);
    res.status(500).json({ error: "Gagal memuat dashboard admin." });
  }
});

// CRUD Layanan
app.post("/api/admin/services", requireAuth, async (req, res) => {
  try {
    const {
      title,
      category,
      price,
      unit,
      turnaround,
      badge,
      icon,
      description,
    } = req.body || {};
    if (!String(title || "").trim() || !String(category || "").trim()) {
      return res
        .status(400)
        .json({ error: "Judul dan kategori layanan wajib diisi." });
    }

    const id = `srv-${Date.now()}`;
    const numericPrice = Number(price);
    const safePrice =
      Number.isFinite(numericPrice) && numericPrice >= 0
        ? Math.round(numericPrice)
        : 0;

    const { rows } = await pool.query(
      `INSERT INTO services
        (id, title, category, price, unit, turnaround, badge, icon, description)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [
        id,
        String(title).trim(),
        String(category).trim(),
        safePrice,
        String(unit || "mulai / tugas").trim(),
        String(turnaround || "1 - 2 Hari").trim(),
        String(badge || "Standar").trim(),
        String(icon || "layers").trim(),
        String(description || "").trim(),
      ],
    );

    res.status(201).json(mapService(rows[0]));
  } catch (err) {
    console.error("POST /api/admin/services error:", err);
    res.status(500).json({ error: "Gagal menambah layanan." });
  }
});

app.put("/api/admin/services/:id", requireAuth, async (req, res) => {
  try {
    const { rows: existingRows } = await pool.query(
      "SELECT * FROM services WHERE id = $1 LIMIT 1",
      [req.params.id],
    );
    if (existingRows.length === 0) {
      return res.status(404).json({ error: "Layanan tidak ditemukan." });
    }

    const current = existingRows[0];
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const nextPrice =
      body.price !== undefined ? Number(body.price) : Number(current.price);
    const safePrice =
      Number.isFinite(nextPrice) && nextPrice >= 0
        ? Math.round(nextPrice)
        : Number(current.price);

    const { rows } = await pool.query(
      `UPDATE services
       SET title = $1,
           category = $2,
           price = $3,
           unit = $4,
           turnaround = $5,
           badge = $6,
           icon = $7,
           description = $8
       WHERE id = $9
       RETURNING *`,
      [
        body.title !== undefined ? String(body.title).trim() : current.title,
        body.category !== undefined
          ? String(body.category).trim()
          : current.category,
        safePrice,
        body.unit !== undefined ? String(body.unit).trim() : current.unit,
        body.turnaround !== undefined
          ? String(body.turnaround).trim()
          : current.turnaround,
        body.badge !== undefined ? String(body.badge).trim() : current.badge,
        body.icon !== undefined ? String(body.icon).trim() : current.icon,
        body.description !== undefined
          ? String(body.description).trim()
          : current.description,
        req.params.id,
      ],
    );

    res.json(mapService(rows[0]));
  } catch (err) {
    console.error("PUT /api/admin/services/:id error:", err);
    res.status(500).json({ error: "Gagal memperbarui layanan." });
  }
});

app.delete("/api/admin/services/:id", requireAuth, async (req, res) => {
  try {
    await pool.query("DELETE FROM services WHERE id = $1", [req.params.id]);
    res.json({ success: true });
  } catch (err) {
    console.error("DELETE /api/admin/services/:id error:", err);
    res.status(500).json({ error: "Gagal menghapus layanan." });
  }
});

// CRUD Pesanan
app.post("/api/admin/orders", requireAuth, async (req, res) => {
  try {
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

    const id = `ord-${Date.now()}`;
    const orderCode = await generateOrderCode();
    const numericAmount = Number(amount);
    const safeAmount =
      Number.isFinite(numericAmount) && numericAmount >= 0
        ? Math.round(numericAmount)
        : 0;

    const { rows } = await pool.query(
      `INSERT INTO orders
        (id, order_code, customer_name, whatsapp, service_title, notes, amount, payment_method, status, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())
       RETURNING *`,
      [
        id,
        orderCode,
        String(customerName).trim(),
        String(whatsapp || "-").trim(),
        String(serviceTitle).trim(),
        String(notes || "").trim(),
        safeAmount,
        String(paymentMethod || "DANA").trim() || "DANA",
        String(status || "Pesanan Diterima").trim() || "Pesanan Diterima",
      ],
    );

    res.status(201).json(mapOrder(rows[0]));
  } catch (err) {
    console.error("POST /api/admin/orders error:", err);
    res.status(500).json({ error: "Gagal menambah pesanan." });
  }
});

app.put("/api/admin/orders/:id", requireAuth, async (req, res) => {
  try {
    const { rows: existingRows } = await pool.query(
      "SELECT * FROM orders WHERE id = $1 LIMIT 1",
      [req.params.id],
    );
    if (existingRows.length === 0) {
      return res.status(404).json({ error: "Pesanan tidak ditemukan." });
    }

    const current = existingRows[0];
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const nextAmount =
      body.amount !== undefined ? Number(body.amount) : Number(current.amount);
    const safeAmount =
      Number.isFinite(nextAmount) && nextAmount >= 0
        ? Math.round(nextAmount)
        : Number(current.amount);

    const { rows } = await pool.query(
      `UPDATE orders
       SET customer_name = $1,
           whatsapp = $2,
           service_title = $3,
           notes = $4,
           amount = $5,
           payment_method = $6,
           status = $7
       WHERE id = $8
       RETURNING *`,
      [
        body.customerName !== undefined
          ? String(body.customerName).trim()
          : current.customer_name,
        body.whatsapp !== undefined
          ? String(body.whatsapp).trim()
          : current.whatsapp,
        body.serviceTitle !== undefined
          ? String(body.serviceTitle).trim()
          : current.service_title,
        body.notes !== undefined ? String(body.notes).trim() : current.notes,
        safeAmount,
        body.paymentMethod !== undefined
          ? String(body.paymentMethod).trim()
          : current.payment_method,
        body.status !== undefined ? String(body.status).trim() : current.status,
        req.params.id,
      ],
    );

    res.json(mapOrder(rows[0]));
  } catch (err) {
    console.error("PUT /api/admin/orders/:id error:", err);
    res.status(500).json({ error: "Gagal memperbarui pesanan." });
  }
});

app.delete("/api/admin/orders/:id", requireAuth, async (req, res) => {
  try {
    await pool.query("DELETE FROM orders WHERE id = $1", [req.params.id]);
    res.json({ success: true });
  } catch (err) {
    console.error("DELETE /api/admin/orders/:id error:", err);
    res.status(500).json({ error: "Gagal menghapus pesanan." });
  }
});

if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`Taskora.id berjalan di http://localhost:${PORT}`);
    console.log(`Panel Admin tersedia di http://localhost:${PORT}/admin`);
  });
}

module.exports = app;
