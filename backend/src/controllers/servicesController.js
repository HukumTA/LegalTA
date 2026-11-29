const { getCategories: fetchCategories, getServices: fetchServices, getServiceBySlug: fetchServiceBySlug } = require('../../../database/db');

const SLUG_REGEX = /^[a-z0-9-]{1,80}$/i;

async function getCategories(req, res) {
  try {
    const categories = await fetchCategories();
    res.json({ success: true, data: categories });
  } catch (error) {
    console.error('[ServicesController] getCategories error:', error.message);
    res.status(500).json({ success: false, message: 'Gagal memuat kategori layanan.' });
  }
}

async function getServices(req, res) {
  try {
    const { category } = req.query;
    if (category !== undefined && (typeof category !== 'string' || !SLUG_REGEX.test(category))) {
      return res.status(400).json({ success: false, message: 'Parameter kategori tidak valid.' });
    }
    const services = await fetchServices(category || null);
    res.json({ success: true, data: services });
  } catch (error) {
    console.error('[ServicesController] getServices error:', error.message);
    res.status(500).json({ success: false, message: 'Gagal memuat daftar layanan.' });
  }
}

async function getServiceBySlug(req, res) {
  try {
    const { slug } = req.params;
    if (typeof slug !== 'string' || !SLUG_REGEX.test(slug)) {
      return res.status(400).json({ success: false, message: 'Parameter layanan tidak valid.' });
    }
    const service = await fetchServiceBySlug(slug);

    if (!service) {
      return res.status(404).json({ success: false, message: 'Layanan tidak ditemukan.' });
    }
    res.json({ success: true, data: service });
  } catch (error) {
    console.error('[ServicesController] getServiceBySlug error:', error.message);
    res.status(500).json({ success: false, message: 'Gagal memuat detail layanan.' });
  }
}

module.exports = {
  getCategories,
  getServices,
  getServiceBySlug
};
