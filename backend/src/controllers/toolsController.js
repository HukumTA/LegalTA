const { validatePTName } = require('../services/ptValidator');
const { searchTrademarkSimilarity } = require('../services/merekMatcher');
const { searchKBLI } = require('../services/kbliEngine');

async function handleCheckPT(req, res) {
  try {
    const { name } = req.body || {};
    if (typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ success: false, message: 'Usulan nama PT wajib diisi.' });
    }
    if (name.trim().length > 120) {
      return res.status(400).json({ success: false, message: 'Nama PT maksimal 120 karakter.' });
    }
    const result = await validatePTName(name.trim());
    res.json({ success: true, data: result });
  } catch (error) {
    console.error('[ToolsController] handleCheckPT error:', error.message);
    res.status(500).json({ success: false, message: 'Gagal memproses pemeriksaan nama PT.' });
  }
}

async function handleCheckMerek(req, res) {
  try {
    const { brandName, niceClass } = req.body || {};
    if (typeof brandName !== 'string' || !brandName.trim()) {
      return res.status(400).json({ success: false, message: 'Nama merek wajib diisi.' });
    }
    if (brandName.trim().length > 100) {
      return res.status(400).json({ success: false, message: 'Nama merek maksimal 100 karakter.' });
    }

    const parsedClass = niceClass !== undefined ? parseInt(niceClass, 10) : 42;
    if (!Number.isInteger(parsedClass) || parsedClass < 1 || parsedClass > 45) {
      return res.status(400).json({ success: false, message: 'Kelas Nice harus antara 1 sampai 45.' });
    }

    const result = await searchTrademarkSimilarity(brandName.trim(), parsedClass);
    res.json({ success: true, data: result });
  } catch (error) {
    console.error('[ToolsController] handleCheckMerek error:', error.message);
    res.status(500).json({ success: false, message: 'Gagal memproses pemeriksaan merek.' });
  }
}

async function handleCheckKBLI(req, res) {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
    const sector = typeof req.query.sector === 'string' ? req.query.sector.trim().slice(0, 40) : 'all';
    const result = await searchKBLI(q, sector);
    res.json({ success: true, data: result });
  } catch (error) {
    console.error('[ToolsController] handleCheckKBLI error:', error.message);
    res.status(500).json({ success: false, message: 'Gagal memuat pencarian KBLI.' });
  }
}

module.exports = {
  handleCheckPT,
  handleCheckMerek,
  handleCheckKBLI
};
