// api/submit-lead.js — Vercel Edge Function
// Recebe lead do diagnóstico, salva no Supabase E cria lead no omni CRM
// Credenciais ficam APENAS server-side via env vars — nunca no client

export const config = { runtime: 'edge' };

// ── Env vars necessárias no Vercel ──
// SUPABASE_URL              = https://xxxx.supabase.co
// SUPABASE_SERVICE_ROLE_KEY = service_role key (não a anon)
// CRM_CLIENT_ID             = client_id da API do omni
// CRM_CLIENT_SECRET         = client_secret da API do omni

const SUPABASE_URL    = process.env.SUPABASE_URL;
const SUPABASE_KEY    = process.env.SUPABASE_SERVICE_ROLE_KEY;
const CRM_AUTH_URL    = 'https://omni.tecxsystems.com/w/v2/auth/token';
const CRM_LEADS_URL   = 'https://omni.tecxsystems.com/w/v2/leads';
const CRM_CLIENT_ID   = process.env.CRM_CLIENT_ID;
const CRM_CLIENT_SECRET = process.env.CRM_CLIENT_SECRET;

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': 'https://diagnostico.tecxsystems.com',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type'
  };
}

export default async function handler(req) {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders() });
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { ...corsHeaders(), 'Content-Type': 'application/json' }
    });
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return new Response(JSON.stringify({ error: 'Invalid JSON' }), {
      status: 400,
      headers: { ...corsHeaders(), 'Content-Type': 'application/json' }
    });
  }

  const { nome, whatsapp, email, empresa, equipe, nicho, perdaEstimada, leadsMes, ticketMedio } = body;

  if (!nome || !whatsapp) {
    return new Response(JSON.stringify({ error: 'nome e whatsapp são obrigatórios' }), {
      status: 400,
      headers: { ...corsHeaders(), 'Content-Type': 'application/json' }
    });
  }

  const timestamp = new Date().toISOString();
  const results = { supabase: null, crm: null };

  // ══════════════════════════════════════════════
  // 1. SALVAR NO SUPABASE
  // ══════════════════════════════════════════════
  if (SUPABASE_URL && SUPABASE_KEY) {
    try {
      const sbResp = await fetch(`${SUPABASE_URL}/rest/v1/diagnostico_leads`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'apikey': SUPABASE_KEY,
          'Authorization': `Bearer ${SUPABASE_KEY}`,
          'Prefer': 'return=representation'
        },
        body: JSON.stringify({
          nome,
          whatsapp,
          email: email || null,
          empresa: empresa || null,
          equipe: equipe || null,
          nicho: nicho || null,
          perda_estimada: perdaEstimada || null,
          leads_mes: leadsMes ? Number(leadsMes) : null,
          ticket_medio: ticketMedio ? Number(ticketMedio) : null,
          fonte: 'diagnostico-tecx',
          created_at: timestamp
        })
      });
      const sbData = await sbResp.json().catch(() => ({}));
      const lead_id = Array.isArray(sbData) ? sbData[0]?.id : sbData?.id;
      results.supabase = { status: sbResp.status, lead_id };
      console.log('[TECX] Supabase:', sbResp.status, lead_id);
    } catch (e) {
      results.supabase = { error: e.message };
      console.warn('[TECX] Supabase erro:', e.message);
    }
  }

  // ══════════════════════════════════════════════
  // 2. CRIAR LEAD NO OMNI CRM (via OAuth)
  // ══════════════════════════════════════════════
  if (CRM_CLIENT_ID && CRM_CLIENT_SECRET) {
    try {
      // 2a. Autenticar
      const authResp = await fetch(CRM_AUTH_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ client_id: CRM_CLIENT_ID, client_secret: CRM_CLIENT_SECRET })
      });

      if (!authResp.ok) {
        const errText = await authResp.text();
        console.error('[TECX] CRM auth falhou:', authResp.status, errText);
        results.crm = { error: `auth ${authResp.status}` };
      } else {
        const { access_token } = await authResp.json();

        // 2b. Normalizar telefone → E.164 sem o +
        const phone = whatsapp.replace(/\D/g, '');
        const phoneIntl = phone.startsWith('55') ? phone : '55' + phone;

        // 2c. Criar lead
        // Passa dados do diagnóstico como notes (custom_fields não configurados no CRM)
        const notesLines = [
          `Origem: diagnostico.tecxsystems.com`,
          empresa     ? `Empresa: ${empresa}`              : null,
          equipe      ? `Equipe: ${equipe} pessoas`        : null,
          nicho       ? `Nicho: ${nicho}`                  : null,
          perdaEstimada ? `Perda estimada: ${perdaEstimada}` : null,
          leadsMes    ? `Leads/mês: ${leadsMes}`           : null,
          ticketMedio ? `Ticket médio: R$ ${ticketMedio}`  : null,
        ].filter(Boolean).join('\n');

        const leadPayload = {
          name: nome,
          phone: phoneIntl,
          source: 'diagnostico-tecx',
          notes: notesLines
        };
        if (email) leadPayload.email = email;

        const leadResp = await fetch(CRM_LEADS_URL, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${access_token}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(leadPayload)
        });
        const leadData = await leadResp.json().catch(() => ({}));
        const crm_lead_id = leadData?.lead?.id || leadData?.id || null;
        results.crm = { status: leadResp.status, lead_id: crm_lead_id };
        console.log('[TECX] CRM lead criado:', leadResp.status, crm_lead_id);
      }
    } catch (e) {
      results.crm = { error: e.message };
      console.warn('[TECX] CRM erro:', e.message);
    }
  }

  const lead_id = results.supabase?.lead_id || results.crm?.lead_id || null;
  return new Response(JSON.stringify({ ok: true, lead_id, results }), {
    status: 200,
    headers: { ...corsHeaders(), 'Content-Type': 'application/json' }
  });
}
