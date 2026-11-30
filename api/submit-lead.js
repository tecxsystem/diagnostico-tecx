// Edge function: recebe dados do lead do diagnóstico e envia para o CRM TECX
// As credenciais ficam aqui (server-side), nunca expostas no client

export const config = { runtime: 'edge' };

const CRM_AUTH_URL = 'https://omni.tecxsystems.com/w/v2/auth/token';
const CRM_LEADS_URL = 'https://omni.tecxsystems.com/w/v2/leads';
const CLIENT_ID = process.env.CRM_CLIENT_ID;
const CLIENT_SECRET = process.env.CRM_CLIENT_SECRET;

export default async function handler(req) {
  // Responder OPTIONS para CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: corsHeaders()
    });
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { ...corsHeaders(), 'Content-Type': 'application/json' }
    });
  }

  let dadosLead;
  try {
    dadosLead = await req.json();
  } catch {
    return new Response(JSON.stringify({ error: 'Invalid JSON' }), {
      status: 400,
      headers: { ...corsHeaders(), 'Content-Type': 'application/json' }
    });
  }

  // Validação mínima
  if (!dadosLead.nome || !dadosLead.whatsapp) {
    return new Response(JSON.stringify({ error: 'nome e whatsapp são obrigatórios' }), {
      status: 400,
      headers: { ...corsHeaders(), 'Content-Type': 'application/json' }
    });
  }

  try {
    // 1. Autenticar na API CRM
    const authResp = await fetch(CRM_AUTH_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_id: CLIENT_ID,
        client_secret: CLIENT_SECRET
      })
    });

    if (!authResp.ok) {
      const errText = await authResp.text();
      console.error('[TECX] Falha auth CRM:', authResp.status, errText);
      return new Response(JSON.stringify({ error: 'CRM auth failed', status: authResp.status }), {
        status: 502,
        headers: { ...corsHeaders(), 'Content-Type': 'application/json' }
      });
    }

    const { access_token } = await authResp.json();

    // 2. Normalizar telefone para formato internacional
    const phone = dadosLead.whatsapp.replace(/\D/g, '');
    const phoneIntl = phone.startsWith('55') ? phone : '55' + phone;

    // 3. Criar lead no CRM
    const leadPayload = {
      name: dadosLead.nome,
      phone: phoneIntl,
      source: 'diagnostico-tecx',
      custom_fields: {
        empresa: dadosLead.empresa || '',
        equipe: dadosLead.equipe || '',
        nicho: dadosLead.nicho || '',
        perda_estimada: dadosLead.perdaEstimada || '',
        leads_mes: String(dadosLead.leadsMes || ''),
        ticket_medio: String(dadosLead.ticketMedio || ''),
        origem: 'diagnostico.tecxsystems.com'
      }
    };

    if (dadosLead.email) {
      leadPayload.email = dadosLead.email;
    }

    const leadResp = await fetch(CRM_LEADS_URL, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${access_token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(leadPayload)
    });

    const leadData = await leadResp.json().catch(() => ({}));
    console.log('[TECX] Lead criado:', leadResp.status, leadData?.lead?.id || '');

    return new Response(JSON.stringify({
      ok: leadResp.ok,
      lead_id: leadData?.lead?.id || null,
      status: leadResp.status
    }), {
      status: leadResp.ok ? 200 : 502,
      headers: { ...corsHeaders(), 'Content-Type': 'application/json' }
    });

  } catch (err) {
    console.error('[TECX] Erro ao enviar lead:', err.message);
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { ...corsHeaders(), 'Content-Type': 'application/json' }
    });
  }
}

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': 'https://diagnostico.tecxsystems.com',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type'
  };
}
