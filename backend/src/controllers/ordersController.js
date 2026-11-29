const path = require('path');
const { getOrderWithDetails, saveDocument } = require('../../../database/db');

const ORDER_ID_REGEX = /^[A-Z0-9-]{4,40}$/;
const PHONE_LAST4_REGEX = /^\d{4}$/;
const ALLOWED_DOC_TYPES = new Set(['KTP', 'NPWP', 'AKTA', 'NIB', 'SK_MENKUMHAM', 'VOUCHER', 'OTHER']);
const ALLOWED_EXTENSIONS = new Set(['.pdf', '.jpg', '.jpeg', '.png']);
const SAFE_FILENAME_REGEX = /^[a-zA-Z0-9._\-() ]{1,150}$/;

function sanitizeFileName(rawName) {
  if (typeof rawName !== 'string') return null;
  const trimmed = rawName.trim();
  if (!trimmed || trimmed.length > 150) return null;
  if (trimmed.includes('..') || trimmed.includes('/') || trimmed.includes('\\')) return null;

  const base = path.basename(trimmed);
  if (!SAFE_FILENAME_REGEX.test(base)) return null;

  const ext = path.extname(base).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) return null;

  return base;
}

async function getOrderTracking(req, res) {
  try {
    const rawId = req.body?.orderId ?? req.params?.id;
    const rawPhoneLast4 = req.body?.phoneLast4 ?? req.query?.phoneLast4 ?? req.headers['x-order-phone-last4'];

    if (typeof rawId !== 'string' || typeof rawPhoneLast4 !== 'string') {
      return res.status(400).json({
        success: false,
        message: 'Nomor order dan 4 digit terakhir nomor WhatsApp wajib diisi.'
      });
    }

    const cleanId = rawId.trim().toUpperCase();
    const cleanPhoneLast4 = rawPhoneLast4.replace(/\D/g, '');

    if (!ORDER_ID_REGEX.test(cleanId) || !PHONE_LAST4_REGEX.test(cleanPhoneLast4)) {
      return res.status(400).json({
        success: false,
        message: 'Format nomor order atau 4 digit terakhir nomor WhatsApp tidak valid.'
      });
    }

    const data = await getOrderWithDetails(cleanId, cleanPhoneLast4);

    if (!data) {
      return res.status(404).json({
        success: false,
        message: 'Data order tidak ditemukan atau 4 digit terakhir nomor WhatsApp tidak sesuai.'
      });
    }

    res.json({
      success: true,
      data
    });
  } catch (error) {
    console.error('[OrdersController] getOrderTracking error:', error.message);
    res.status(500).json({
      success: false,
      message: 'Gagal memuat data order. Silakan coba lagi nanti.'
    });
  }
}

async function uploadDocument(req, res) {
  try {
    const rawOrderId = req.params?.orderId;
    const { fileName, docType = 'OTHER', fileSize = '1.2 MB', phoneLast4 } = req.body || {};

    if (typeof rawOrderId !== 'string' || typeof phoneLast4 !== 'string') {
      return res.status(400).json({
        success: false,
        message: 'Nomor order dan verifikasi 4 digit terakhir WhatsApp wajib disertakan.'
      });
    }

    const cleanOrderId = rawOrderId.trim().toUpperCase();
    const cleanPhoneLast4 = phoneLast4.replace(/\D/g, '');

    if (!ORDER_ID_REGEX.test(cleanOrderId) || !PHONE_LAST4_REGEX.test(cleanPhoneLast4)) {
      return res.status(400).json({
        success: false,
        message: 'Format nomor order atau verifikasi WhatsApp tidak valid.'
      });
    }

    const safeFileName = sanitizeFileName(fileName);
    if (!safeFileName) {
      return res.status(400).json({
        success: false,
        message: 'Nama file tidak valid. Hanya format PDF, JPG, atau PNG dengan karakter standar yang diizinkan.'
      });
    }

    const cleanDocType = typeof docType === 'string' && ALLOWED_DOC_TYPES.has(docType.toUpperCase())
      ? docType.toUpperCase()
      : 'OTHER';

    const cleanFileSize = typeof fileSize === 'string' && /^[0-9., ]{1,12}(B|KB|MB)$/i.test(fileSize.trim())
      ? fileSize.trim()
      : '1.2 MB';

    const saved = await saveDocument({
      orderId: cleanOrderId,
      phoneLast4: cleanPhoneLast4,
      fileName: safeFileName,
      fileSize: cleanFileSize,
      docType: cleanDocType
    });

    if (!saved) {
      return res.status(403).json({
        success: false,
        message: 'Verifikasi gagal. Nomor order atau 4 digit terakhir WhatsApp tidak cocok.'
      });
    }

    res.json({
      success: true,
      message: 'Dokumen berhasil diunggah.',
      data: saved
    });
  } catch (error) {
    console.error('[OrdersController] uploadDocument error:', error.message);
    res.status(500).json({
      success: false,
      message: 'Gagal mengunggah dokumen. Silakan coba lagi nanti.'
    });
  }
}

module.exports = {
  getOrderTracking,
  uploadDocument
};
