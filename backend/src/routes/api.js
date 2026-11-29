const express = require('express');
const router = express.Router();

const { getCategories, getServices, getServiceBySlug } = require('../controllers/servicesController');
const { getOrderTracking, uploadDocument } = require('../controllers/ordersController');
const { handleCheckPT, handleCheckMerek, handleCheckKBLI } = require('../controllers/toolsController');
const { createConsultation, getConsultations } = require('../controllers/consultationsController');
const { createRateLimiter, requireAdminAuth } = require('../middleware/security');
const {
  isPrismaConfigured,
  testPrisma,
  isSupabaseConfigured,
  testSupabase,
  getActiveEngine
} = require('../../../database/db');

// Rate limiters
const generalLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 120
});

const trackingLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: 'Terlalu banyak percobaan pelacakan order. Silakan tunggu 15 menit.'
});

const consultationLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: 'Terlalu banyak permintaan konsultasi dari perangkat Anda. Silakan coba lagi nanti.'
});

router.use(generalLimiter);

// Services & Categories (Public)
router.get('/categories', getCategories);
router.get('/services', getServices);
router.get('/services/:slug', getServiceBySlug);

// Live Tracking & Orders (Verified by Order ID + Last 4 digits of client WhatsApp)
router.post('/orders/track', trackingLimiter, getOrderTracking);
router.get('/orders/:id', trackingLimiter, getOrderTracking);
router.post('/orders/:orderId/documents', trackingLimiter, uploadDocument);

// Public Tools
router.post('/tools/cek-pt', handleCheckPT);
router.post('/tools/cek-merek', handleCheckMerek);
router.get('/tools/cek-kbli', handleCheckKBLI);

// Consultations Leads (POST public with rate limit; GET strictly admin-only)
router.post('/consultations', consultationLimiter, createConsultation);
router.get('/consultations', requireAdminAuth, getConsultations);

// Database & Engine Status Endpoints (Strictly Admin-Only)
router.get('/database/status', requireAdminAuth, async (req, res) => {
  const prismaConfigured = isPrismaConfigured();
  const supabaseConfigured = isSupabaseConfigured();
  const prismaTest = await testPrisma();
  const supabaseTest = await testSupabase();
  res.json({
    activeEngine: getActiveEngine(),
    prisma: {
      isConfigured: prismaConfigured,
      connected: Boolean(prismaTest.connected)
    },
    supabase: {
      isConfigured: supabaseConfigured,
      connected: Boolean(supabaseTest.connected)
    }
  });
});

router.get('/supabase/status', requireAdminAuth, async (req, res) => {
  const configured = isSupabaseConfigured();
  const test = await testSupabase();
  res.json({
    isConfigured: configured,
    connected: Boolean(test.connected)
  });
});

// Minimal API Health Check (no internal infrastructure disclosure)
router.get('/health', (req, res) => {
  res.json({
    status: 'ONLINE',
    service: 'HUKUMTA API'
  });
});

module.exports = router;
