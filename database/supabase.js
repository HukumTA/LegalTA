/**
 * LEGALTA Supabase Database Client & Repository Layer
 * Powered by @supabase/supabase-js
 */

const crypto = require('crypto');
const { createClient } = require('@supabase/supabase-js');

// Load environment variables if not already loaded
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

const SUPABASE_URL = process.env.SUPABASE_URL || '';
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_KEY || '';

let supabaseClient = null;

function isSupabaseConfigured() {
  return Boolean(
    SUPABASE_URL && 
    SUPABASE_KEY && 
    !SUPABASE_URL.includes('your-project-ref') && 
    !SUPABASE_KEY.includes('your-supabase-key')
  );
}

function getSupabase() {
  if (!isSupabaseConfigured()) {
    return null;
  }
  if (!supabaseClient) {
    supabaseClient = createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false
      }
    });
  }
  return supabaseClient;
}

/**
 * Health check & connection validation for Supabase
 */
async function testConnection() {
  if (!isSupabaseConfigured()) {
    return {
      connected: false,
      reason: 'Kredensial SUPABASE_URL atau SUPABASE_ANON_KEY belum diisi di file .env'
    };
  }
  try {
    const client = getSupabase();
    const { data, error } = await client.from('service_categories').select('count', { count: 'exact', head: true });
    if (error) {
      return { connected: false, error: error.message };
    }
    return { connected: true, message: 'Terhubung ke Supabase PostgreSQL secara sukses.' };
  } catch (err) {
    const causeMsg = err.cause ? ` (${err.cause.code || err.cause.message})` : '';
    const isNotFound = (err.cause && err.cause.code === 'ENOTFOUND') || (err.message && err.message.includes('ENOTFOUND'));
    return {
      connected: false,
      error: isNotFound
        ? 'Host Supabase tidak ditemukan (ENOTFOUND). Project Supabase mungkin sedang di-pause atau dihapus.'
        : `Gagal terhubung ke Supabase${causeMsg}`
    };
  }
}

// ==========================================================
// REPOSITORY METHODS FOR LEGALTA BACKEND
// ==========================================================

async function getSupabaseCategories() {
  const client = getSupabase();
  const { data, error } = await client
    .from('service_categories')
    .select('*')
    .order('id', { ascending: true });
  if (error) throw error;
  return data || [];
}

async function getSupabaseServices(categorySlug = null) {
  const client = getSupabase();
  let query = client
    .from('services')
    .select(`
      *,
      service_categories (
        name,
        slug
      )
    `)
    .order('id', { ascending: true });

  const { data, error } = await query;
  if (error) throw error;

  // Flatten joined category
  const formatted = (data || []).map(s => ({
    ...s,
    category_name: s.service_categories ? s.service_categories.name : null,
    category_slug: s.service_categories ? s.service_categories.slug : null
  }));

  if (categorySlug) {
    return formatted.filter(s => s.category_slug === categorySlug);
  }
  return formatted;
}

async function getSupabaseServiceBySlug(slug) {
  const client = getSupabase();
  const { data, error } = await client
    .from('services')
    .select(`
      *,
      service_categories (
        name,
        slug
      )
    `)
    .eq('slug', slug)
    .single();

  if (error) {
    if (error.code === 'PGRST116') return null; // Not found
    throw error;
  }
  if (!data) return null;

  return {
    ...data,
    category_name: data.service_categories ? data.service_categories.name : null,
    category_slug: data.service_categories ? data.service_categories.slug : null
  };
}

async function getSupabaseOrderWithDetails(cleanId, phoneLast4) {
  const client = getSupabase();

  const { data: orderData, error } = await client
    .from('orders')
    .select(`
      id,
      user_id,
      title,
      status,
      total_amount,
      voucher_code,
      kemenkumham_id,
      created_at,
      services (
        title,
        service_categories (
          name
        )
      ),
      users!orders_user_id_fkey (
        name,
        phone_number
      ),
      pla:users!orders_pla_id_fkey (
        name,
        avatar_url
      )
    `)
    .eq('id', cleanId)
    .maybeSingle();

  if (error) throw error;
  if (!orderData || !orderData.users || !matchesPhoneLast4(orderData.users.phone_number, phoneLast4)) {
    return null;
  }

  const plaName = orderData.pla ? orderData.pla.name : 'Najwa';

  // Strict allowlist — never leak password_hash, client email/phone, or internal IDs
  const order = {
    id: orderData.id,
    title: orderData.title,
    status: orderData.status,
    total_amount: Number(orderData.total_amount || 0),
    voucher_code: orderData.voucher_code || '-',
    kemenkumham_id: orderData.kemenkumham_id || '-',
    created_at: orderData.created_at ? String(orderData.created_at).slice(0, 10) : '-',
    service_title: orderData.services ? orderData.services.title : 'Layanan Legalitas',
    category_name:
      orderData.services && orderData.services.service_categories
        ? orderData.services.service_categories.name
        : 'Badan Usaha',
    client_name: orderData.users.name || 'Klien HUKUMTA'
  };

  // Fetch tracking steps
  const { data: steps } = await client
    .from('order_tracking')
    .select('id, step_number, step_name, status, description, completed_at')
    .eq('order_id', order.id)
    .order('step_number', { ascending: true });

  // Fetch documents (safe fields only)
  const { data: documents } = await client
    .from('documents')
    .select('id, file_name, file_size, doc_type, created_at')
    .eq('order_id', order.id)
    .order('created_at', { ascending: false });

  return {
    order,
    steps: steps || [],
    documents: documents || [],
    pla: {
      name: plaName,
      title: plaName === 'Wildan'
        ? 'Chief Technology Officer / Head of Product'
        : 'Chief Legal Officer',
      specialization: plaName === 'Wildan'
        ? 'Arsitektur Otomasi Legaltech & Integrasi API AHU/OSS'
        : 'Hukum Perseroan & Perizinan OSS-RBA',
      email: 'hukumta.unhas@gmail.com',
      avatar: (orderData.pla && orderData.pla.avatar_url) || 'assets/najwa.jpg'
    }
  };
}

async function verifySupabaseOrderOwner(orderId, phoneLast4) {
  const client = getSupabase();
  const { data: orderData, error } = await client
    .from('orders')
    .select('id, user_id, users!orders_user_id_fkey ( phone_number )')
    .eq('id', orderId)
    .maybeSingle();

  if (error) throw error;
  if (!orderData || !orderData.users || !matchesPhoneLast4(orderData.users.phone_number, phoneLast4)) {
    return null;
  }
  return orderData.user_id;
}

async function insertSupabaseDocument(docData) {
  const client = getSupabase();
  const { data, error } = await client
    .from('documents')
    .insert([docData])
    .select('id, order_id, file_name, file_size, doc_type, created_at')
    .single();

  if (error) throw error;
  return data;
}

async function insertSupabaseConsultation(consultData) {
  const client = getSupabase();
  const { data, error } = await client
    .from('consultations')
    .insert([consultData])
    .select()
    .single();

  if (error) throw error;
  return data;
}

async function getSupabaseConsultations(limit = 50) {
  const client = getSupabase();
  const { data, error } = await client
    .from('consultations')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) throw error;
  return data || [];
}

async function getSupabaseRegisteredPTs() {
  const client = getSupabase();
  const { data, error } = await client.from('registered_pts').select('name');
  if (error) throw error;
  return data || [];
}

async function getSupabaseRegisteredTrademarks() {
  const client = getSupabase();
  const { data, error } = await client.from('registered_trademarks').select('*');
  if (error) throw error;
  return data || [];
}

async function getSupabaseKBLIItems() {
  const client = getSupabase();
  const { data, error } = await client.from('kbli_items').select('*');
  if (error) throw error;
  return data || [];
}

module.exports = {
  isSupabaseConfigured,
  getSupabase,
  testConnection,
  getSupabaseCategories,
  getSupabaseServices,
  getSupabaseServiceBySlug,
  getSupabaseOrderWithDetails,
  verifySupabaseOrderOwner,
  insertSupabaseDocument,
  insertSupabaseConsultation,
  getSupabaseConsultations,
  getSupabaseRegisteredPTs,
  getSupabaseRegisteredTrademarks,
  getSupabaseKBLIItems
};
