const { saveConsultation, getConsultations: fetchConsultations } = require('../../../database/db');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_REGEX = /^[0-9+\-\s()]{8,25}$/;
const ALLOWED_METHODS = new Set(['whatsapp', 'gmeet', 'office']);
const SLUG_REGEX = /^[a-z0-9-]{1,60}$/i;

function cleanString(val, maxLen) {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

async function createConsultation(req, res) {
  try {
    const body = req.body || {};
    const name = cleanString(body.name, 120);
    const phone = cleanString(body.phone, 25);
    const email = cleanString(body.email, 150);
    const city = cleanString(body.city, 100);
    const rawService = cleanString(body.service, 60) || 'pt-standar';
    const rawMethod = cleanString(body.method, 20).toLowerCase() || 'whatsapp';
    const notes = cleanString(body.notes, 1000);

    if (!name || !phone || !email) {
      return res.status(400).json({
        success: false,
        message: 'Nama lengkap, nomor WhatsApp, dan email wajib diisi.'
      });
    }

    if (!EMAIL_REGEX.test(email)) {
      return res.status(400).json({
        success: false,
        message: 'Format alamat email tidak valid.'
      });
    }

    if (!PHONE_REGEX.test(phone)) {
      return res.status(400).json({
        success: false,
        message: 'Format nomor WhatsApp tidak valid.'
      });
    }

    const service = SLUG_REGEX.test(rawService) ? rawService : 'pt-standar';
    const method = ALLOWED_METHODS.has(rawMethod) ? rawMethod : 'whatsapp';

    await saveConsultation({ name, phone, email, city, service, method, notes });

    // Build prefilled WhatsApp message link
    const waText = `Halo Tim HUKUMTA, saya telah menjadwalkan konsultasi via web:\n\n- Nama: ${name}\n- WhatsApp: ${phone}\n- Email: ${email}\n- Domisili: ${city || '-'}\n- Layanan: ${service}\n- Metode: ${method.toUpperCase()}\n- Catatan: ${notes || '-'}\n\nMohon konfirmasi jadwal temu. Terima kasih!`;
    const waLink = `https://wa.me/6285398049013?text=${encodeURIComponent(waText)}`;

    res.json({
      success: true,
      message: 'Jadwal konsultasi berhasil dicatat.',
      data: {
        clientName: name,
        whatsappLink: waLink
      }
    });
  } catch (error) {
    console.error('[ConsultationsController] createConsultation error:', error.message);
    res.status(500).json({
      success: false,
      message: 'Gagal menyimpan permohonan konsultasi. Silakan coba lagi nanti.'
    });
  }
}

async function getConsultations(req, res) {
  try {
    const requestedLimit = parseInt(req.query.limit, 10);
    const limit = Number.isFinite(requestedLimit)
      ? Math.min(Math.max(requestedLimit, 1), 100)
      : 50;

    const leads = await fetchConsultations(limit);
    res.json({ success: true, data: leads });
  } catch (error) {
    console.error('[ConsultationsController] getConsultations error:', error.message);
    res.status(500).json({
      success: false,
      message: 'Gagal memuat data konsultasi.'
    });
  }
}

module.exports = {
  createConsultation,
  getConsultations
};
