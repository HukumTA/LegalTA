/**
 * LEGALTA Prisma Client & Repository Layer
 * Powered by @prisma/client & Prisma ORM
 */

const crypto = require('crypto');
const { PrismaClient } = require('@prisma/client');
require('dotenv').config({ quiet: true });

function matchesPhoneLast4(fullPhone, phoneLast4) {
  if (typeof fullPhone !== 'string' || typeof phoneLast4 !== 'string') return false;
  const digits = fullPhone.replace(/\D/g, '');
  const cleanLast4 = phoneLast4.replace(/\D/g, '');
  if (digits.length < 4 || cleanLast4.length !== 4) return false;
  const actual = Buffer.from(digits.slice(-4), 'utf8');
  const provided = Buffer.from(cleanLast4, 'utf8');
  return crypto.timingSafeEqual(actual, provided);
}

let prismaInstance = null;

function isPrismaConfigured() {
  const dbUrl = process.env.DATABASE_URL || '';
  return Boolean(
    dbUrl &&
    !dbUrl.includes('YOUR-PROJECT-REF') &&
    !dbUrl.includes('[') &&
    !dbUrl.includes('user:password@host:port') &&
    !dbUrl.includes('postgres://postgres:password@') &&
    (dbUrl.startsWith('postgresql://') || dbUrl.startsWith('postgres://'))
  );
}

function getPrisma() {
  if (!prismaInstance) {
    prismaInstance = new PrismaClient({
      log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error']
    });
  }
  return prismaInstance;
}

async function testPrismaConnection() {
  if (!isPrismaConfigured()) {
    return {
      connected: false,
      reason: 'DATABASE_URL belum dikonfigurasi di file .env'
    };
  }
  try {
    const prisma = getPrisma();
    await prisma.$queryRaw`SELECT 1 as connected`;
    return { connected: true, message: 'Terhubung ke PostgreSQL via Prisma ORM secara sukses.' };
  } catch (err) {
    console.error('[PRISMA TEST ERROR]', err.message);
    return { connected: false, error: 'Gagal terhubung ke PostgreSQL via Prisma ORM.' };
  }
}

// ==========================================================
// REPOSITORY METHODS VIA PRISMA ORM
// ==========================================================

async function getPrismaCategories() {
  const prisma = getPrisma();
  const categories = await prisma.serviceCategory.findMany({
    orderBy: { id: 'asc' }
  });
  return categories.map(c => ({
    ...c,
    id: Number(c.id)
  }));
}

async function getPrismaServices(categorySlug = null) {
  const prisma = getPrisma();
  const services = await prisma.service.findMany({
    where: categorySlug ? { category: { slug: categorySlug } } : undefined,
    include: {
      category: {
        select: {
          name: true,
          slug: true
        }
      }
    },
    orderBy: { id: 'asc' }
  });

  return services.map(s => ({
    ...s,
    id: Number(s.id),
    category_id: Number(s.categoryId),
    base_price: Number(s.basePrice),
    estimated_days: s.estimatedDays,
    category_name: s.category ? s.category.name : null,
    category_slug: s.category ? s.category.slug : null
  }));
}

async function getPrismaServiceBySlug(slug) {
  const prisma = getPrisma();
  const service = await prisma.service.findUnique({
    where: { slug },
    include: {
      category: {
        select: {
          name: true,
          slug: true
        }
      }
    }
  });

  if (!service) return null;

  return {
    ...service,
    id: Number(service.id),
    category_id: Number(service.categoryId),
    base_price: Number(service.basePrice),
    estimated_days: service.estimatedDays,
    category_name: service.category ? service.category.name : null,
    category_slug: service.category ? service.category.slug : null
  };
}

async function getPrismaOrderWithDetails(cleanId, phoneLast4) {
  const prisma = getPrisma();
  const orderData = await prisma.order.findUnique({
    where: { id: cleanId },
    select: {
      id: true,
      userId: true,
      title: true,
      status: true,
      totalAmount: true,
      voucherCode: true,
      kemenkumhamId: true,
      createdAt: true,
      service: {
        select: {
          title: true,
          category: { select: { name: true } }
        }
      },
      user: {
        select: {
          name: true,
          phoneNumber: true
        }
      },
      pla: {
        select: {
          name: true,
          avatarUrl: true
        }
      },
      trackingSteps: {
        orderBy: { stepNumber: 'asc' },
        select: {
          id: true,
          stepNumber: true,
          stepName: true,
          status: true,
          description: true,
          completedAt: true
        }
      },
      documents: {
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          fileName: true,
          fileSize: true,
          docType: true,
          createdAt: true
        }
      }
    }
  });

  if (!orderData || !orderData.user || !matchesPhoneLast4(orderData.user.phoneNumber, phoneLast4)) {
    return null;
  }

  const createdDateStr = orderData.createdAt
    ? new Date(orderData.createdAt).toISOString().slice(0, 10)
    : '-';

  const plaName = orderData.pla ? orderData.pla.name : 'Najwa';

  // Strict allowlist — never leak passwordHash, client email/phone, or internal IDs
  const order = {
    id: orderData.id,
    title: orderData.title,
    status: orderData.status,
    total_amount: Number(orderData.totalAmount || 0),
    voucher_code: orderData.voucherCode || '-',
    kemenkumham_id: orderData.kemenkumhamId || '-',
    created_at: createdDateStr,
    service_title: orderData.service ? orderData.service.title : 'Layanan Legalitas',
    category_name: orderData.service && orderData.service.category ? orderData.service.category.name : 'Badan Usaha',
    client_name: orderData.user.name || 'Klien HUKUMTA'
  };

  const steps = (orderData.trackingSteps || []).map(s => ({
    id: Number(s.id),
    step_number: s.stepNumber,
    step_name: s.stepName,
    status: s.status,
    description: s.description,
    completed_at: s.completedAt
      ? new Date(s.completedAt).toISOString().replace('T', ' ').slice(0, 16)
      : null
  }));

  const documents = (orderData.documents || []).map(d => ({
    id: d.id,
    file_name: d.fileName,
    file_size: d.fileSize,
    doc_type: d.docType,
    created_at: d.createdAt ? new Date(d.createdAt).toISOString().slice(0, 10) : null
  }));

  return {
    order,
    steps,
    documents,
    pla: {
      name: plaName,
      title: plaName === 'Wildan'
        ? 'Chief Technology Officer / Head of Product'
        : 'Chief Legal Officer',
      specialization: plaName === 'Wildan'
        ? 'Arsitektur Otomasi Legaltech & Integrasi API AHU/OSS'
        : 'Hukum Perseroan & Perizinan OSS-RBA',
      email: 'hukumta.unhas@gmail.com',
      avatar: (orderData.pla && orderData.pla.avatarUrl) || 'assets/najwa.jpg'
    }
  };
}

async function savePrismaDocument({ orderId, phoneLast4, fileName, fileSize = '1.2 MB', docType = 'OTHER' }) {
  const prisma = getPrisma();
  const orderRecord = await prisma.order.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      userId: true,
      user: { select: { phoneNumber: true } }
    }
  });

  if (!orderRecord || !orderRecord.user || !matchesPhoneLast4(orderRecord.user.phoneNumber, phoneLast4)) {
    return null;
  }

  const docId = 'doc-' + crypto.randomUUID().slice(0, 12);

  const saved = await prisma.document.create({
    data: {
      id: docId,
      orderId: orderRecord.id,
      uploadedBy: orderRecord.userId,
      fileName,
      fileUrl: `/documents/${encodeURIComponent(fileName)}`,
      fileSize,
      docType: docType.toUpperCase()
    }
  });

  return {
    id: saved.id,
    order_id: saved.orderId,
    file_name: saved.fileName,
    file_size: saved.fileSize,
    doc_type: saved.docType
  };
}

// BigInt JSON serialization support
BigInt.prototype.toJSON = function () {
  return this.toString();
};

async function savePrismaConsultation({ name, phone, email, city = '', service = 'pt-standar', method = 'whatsapp', notes = '' }) {
  const prisma = getPrisma();
  const validMethod = (method || 'whatsapp').toLowerCase();

  const saved = await prisma.consultation.create({
    data: {
      clientName: name,
      phoneNumber: phone,
      email,
      city,
      serviceSlug: service,
      consultMethod: ['whatsapp', 'gmeet', 'office'].includes(validMethod) ? validMethod : 'whatsapp',
      notes
    }
  });

  return {
    ...saved,
    id: Number(saved.id),
    client_name: saved.clientName,
    phone_number: saved.phoneNumber,
    service_slug: saved.serviceSlug,
    consult_method: saved.consultMethod
  };
}

async function getPrismaConsultations(limit = 50) {
  const prisma = getPrisma();
  const consultations = await prisma.consultation.findMany({
    orderBy: { createdAt: 'desc' },
    take: limit
  });
  return consultations.map(c => ({
    ...c,
    id: Number(c.id),
    client_name: c.clientName,
    phone_number: c.phoneNumber,
    service_slug: c.serviceSlug,
    consult_method: c.consultMethod,
    created_at: c.createdAt
  }));
}

async function getPrismaRegisteredPTs() {
  const prisma = getPrisma();
  return prisma.registeredPt.findMany({
    select: { name: true }
  });
}

async function getPrismaRegisteredTrademarks() {
  const prisma = getPrisma();
  const marks = await prisma.registeredTrademark.findMany();
  return marks.map(m => ({
    id: Number(m.id),
    brand_name: m.brandName,
    nice_class: m.niceClass,
    application_number: m.applicationNumber,
    owner_name: m.ownerName,
    status: m.status,
    phonetic_key: m.phoneticKey
  }));
}

async function getPrismaKBLIItems() {
  const prisma = getPrisma();
  const items = await prisma.kbliItem.findMany();
  return items.map(k => ({
    code: k.code,
    title: k.title,
    category: k.category,
    sector_name: k.sectorName,
    description: k.description,
    risk_level: k.riskLevel,
    permits_required: k.permitsRequired,
    dpi_rules: k.dpiRules
  }));
}

module.exports = {
  isPrismaConfigured,
  getPrisma,
  testPrismaConnection,
  getPrismaCategories,
  getPrismaServices,
  getPrismaServiceBySlug,
  getPrismaOrderWithDetails,
  savePrismaDocument,
  savePrismaConsultation,
  getPrismaConsultations,
  getPrismaRegisteredPTs,
  getPrismaRegisteredTrademarks,
  getPrismaKBLIItems
};
