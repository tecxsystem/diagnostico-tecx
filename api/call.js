export const config = { runtime: 'edge' };

// Vapi.ai outbound call integration
// Env vars necessárias no Vercel:
//   VAPI_API_KEY       — chave privada da Vapi (Settings > API Keys)
//   VAPI_PHONE_NUMBER_ID — ID do número comprado/importado na Vapi
// assistantId fixo: agent_gwonk57gmsnp1dge

const VAPI_ASSISTANT_ID = 'agent_gwonk57gmsnp1dge';
const VAPI_ENDPOINT = 'https://api.vapi.ai/call';

export default async function handler(req) {
  if (req.method === 'OPTIONS') {
    return new Response(null, {
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'POST',
        'Access-Control-Allow-Headers': 'Content-Type',
      },
    });
  }

  if (req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 });
  }

  try {
    const { phone, niche, nome } = await req.json();

    if (!phone) {
      return new Response(JSON.stringify({ success: false, error: 'Número de telefone obrigatório' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      });
    }

    const digits = phone.replace(/\D/g, '');
    const e164 = digits.startsWith('55') ? `+${digits}` : `+55${digits}`;

    const vapiKey = process.env.VAPI_API_KEY;
    const phoneNumberId = process.env.VAPI_PHONE_NUMBER_ID;

    if (!vapiKey || !phoneNumberId) {
      // Modo demo — retorna sucesso sem ligar de verdade
      console.log(`[Demo] Call to ${e164}, niche: ${niche}, nome: ${nome}`);
      return new Response(JSON.stringify({
        success: true,
        message: 'Ligação iniciada com sucesso',
        phone: e164,
        demo: true,
      }), {
        status: 200,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      });
    }

    // Disparar ligação via Vapi.ai
    const vapiBody = {
      assistantId: VAPI_ASSISTANT_ID,
      phoneNumberId,
      customer: {
        number: e164,
        name: nome || undefined,
      },
      // Metadados passados ao assistente via variáveis de contexto
      assistantOverrides: {
        variableValues: {
          niche: niche || '',
          nome: nome || '',
        },
      },
    };

    const vapiResp = await fetch(VAPI_ENDPOINT, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${vapiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(vapiBody),
    });

    if (!vapiResp.ok) {
      const errText = await vapiResp.text();
      console.error(`Vapi error ${vapiResp.status}:`, errText);
      return new Response(JSON.stringify({
        success: false,
        error: 'Não foi possível iniciar a ligação. Tente novamente em instantes.',
      }), {
        status: 502,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      });
    }

    const vapiData = await vapiResp.json();
    console.log(`[Vapi] Call initiated: ${vapiData.id} → ${e164}`);

    return new Response(JSON.stringify({
      success: true,
      message: 'Ligação iniciada com sucesso',
      phone: e164,
      callId: vapiData.id,
    }), {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
    });

  } catch (err) {
    console.error('Call handler error:', err);
    return new Response(JSON.stringify({ success: false, error: 'Erro ao iniciar ligação' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
    });
  }
}
