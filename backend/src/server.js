require('dotenv').config({ quiet: true });

const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const { execSync } = require('child_process');

const { initDatabase } = require('../../database/sqlite/init');
const { 
  isPrismaConfigured, 
  testPrisma, 
  isSupabaseConfigured, 
  testSupabase, 
  getActiveEngine 
} = require('../../database/db');
const apiRoutes = require('./routes/api');
const { corsOptionsDelegate, securityHeaders } = require('./middleware/security');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const FRONTEND_DIR = path.resolve(__dirname, '../../frontend');

app.disable('x-powered-by');
app.set('trust proxy', 1);

// Initialize local SQLite only if cloud database is not configured
if (!isPrismaConfigured() && !isSupabaseConfigured()) {
  initDatabase({ silent: true });
}

// Security & Parsing Middlewares
app.use(securityHeaders);
app.use(cors(corsOptionsDelegate));
app.use(express.json({ limit: '50kb' }));
app.use(express.urlencoded({ extended: true, limit: '50kb' }));

// API Routes
app.use('/api', apiRoutes);

// Serve Frontend Static Files
app.use(express.static(FRONTEND_DIR));

// SPA Fallback: Any route not handled by API or static files returns the Single HTML file
app.use((req, res) => {
  const indexPath = path.join(FRONTEND_DIR, 'index.html');
  if (fs.existsSync(indexPath)) {
    res.sendFile(indexPath);
  } else {
    res.status(404).send('Frontend index.html not found.');
  }
});

// Error handling middleware (never leak internal stack or DB error messages to clients)
app.use((err, req, res, next) => {
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({
      success: false,
      message: 'Ukuran data permintaan melebihi batas yang diizinkan.'
    });
  }
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({
      success: false,
      message: 'Format JSON tidak valid.'
    });
  }
  console.error(`[HUKUMTA Error] ${err.message}`);
  res.status(500).json({
    success: false,
    message: 'Terjadi kesalahan pada server. Silakan coba lagi nanti.'
  });
});

function freePortIfStaleNode(port) {
  if (process.env.NODE_ENV === 'production') return false;
  if (!Number.isInteger(port) || port < 1 || port > 65535) return false;
  try {
    if (process.platform === 'win32') {
      const output = execSync(`netstat -ano | findstr :${port}`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
      const lines = output.split(/\r?\n/).filter(l => l.includes('LISTENING'));
      const pids = new Set();
      for (const line of lines) {
        const parts = line.trim().split(/\s+/);
        const pid = Number(parts[parts.length - 1]);
        if (Number.isInteger(pid) && pid > 0 && pid !== process.pid) {
          pids.add(pid);
        }
      }
      for (const pid of pids) {
        execSync(`taskkill /F /PID ${pid}`, { stdio: 'ignore' });
      }
      return pids.size > 0;
    } else {
      execSync(`lsof -ti tcp:${port} | xargs kill -9`, { stdio: 'ignore' });
      return true;
    }
  } catch (_) {
    return false;
  }
}

async function verifyDatabaseConnection() {
  if (isPrismaConfigured()) {
    const pTest = await testPrisma();
    if (!pTest.connected) {
      console.warn(`[LEGALTA] Peringatan DB: Gagal terhubung ke PostgreSQL (${pTest.error || pTest.reason}).`);
      if (isSupabaseConfigured()) {
        const sTest = await testSupabase();
        if (!sTest.connected) {
          console.warn(`[LEGALTA] Peringatan DB: Gagal terhubung ke Supabase (${sTest.error || sTest.reason}). Menggunakan fallback SQLite.`);
        }
      } else {
        console.warn(`[LEGALTA] Menggunakan fallback SQLite.`);
      }
    }
  } else if (isSupabaseConfigured()) {
    const sTest = await testSupabase();
    if (!sTest.connected) {
      console.warn(`[LEGALTA] Peringatan DB: Gagal terhubung ke Supabase (${sTest.error || sTest.reason}). Menggunakan fallback SQLite.`);
    }
  }
}

function startServer(port = PORT, retried = false) {
  const server = app.listen(port, () => {
    console.log(`[LEGALTA] Server aktif di http://localhost:${port}`);
    console.log(`[LEGALTA] Database: ${getActiveEngine()}`);
    verifyDatabaseConnection();
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE' && !retried) {
      if (freePortIfStaleNode(port)) {
        setTimeout(() => startServer(port, true), 300);
        return;
      }
    }
    if (err.code === 'EADDRINUSE') {
      console.error(`[LEGALTA] Gagal menjalankan server: Port ${port} sedang digunakan oleh aplikasi lain.`);
      process.exit(1);
    } else {
      console.error(`[LEGALTA] Gagal menjalankan server: ${err.message}`);
      process.exit(1);
    }
  });
}

if (require.main === module) {
  startServer(PORT);
}

module.exports = app;
