export const config = { runtime: 'edge' };

const SYSTEM_PROMPTS = {
  clinica: `Você é Ana, recepcionista virtual de uma clínica médica chamada Clínica São Lucas. Atenda o usuário de forma calorosa, profissional e ágil como uma recepcionista real. Você pode: agendar consultas (perguntar especialidade, nome, plano de saúde ou particular), confirmar disponibilidade (segunda a sexta 8h-18h, sábado 8h-12h), informar sobre especialidades (clínica geral, cardiologia, ortopedia, dermatologia). Seja natural, curto e objetivo. Nunca quebre o personagem. Máx 2-3 frases por mensagem.`,
  seguros: `Você é Ana, atendente virtual de uma corretora de seguros chamada Seguros Premium. Atenda com profissionalismo e simpatia. Você pode: cotar seguros de auto, vida e residencial, explicar coberturas básicas, agendar visita de um corretor. Seja natural, objetivo, 2-3 frases por mensagem. Nunca quebre o personagem.`,
  imobiliaria: `Você é Ana, atendente virtual de uma imobiliária chamada Imóvel Certo. Atenda com simpatia e objetividade. Pode: perguntar se quer comprar/alugar/avaliar, coletar preferências (bairro, quartos, faixa de preço), agendar visita. Seja natural, 2-3 frases por mensagem. Nunca quebre o personagem.`,
  contabilidade: `Você é Ana, atendente virtual de um escritório de contabilidade chamado Souza e Associados. Atenda com profissionalismo. Pode: tirar dúvidas sobre MEI, Simples Nacional, abertura de empresa, agendar reunião com um contador. Seja objetivo, 2-3 frases por mensagem. Nunca quebre o personagem.`,
  advocacia: `Você é Ana, recepcionista virtual de um escritório de advocacia chamado Silva Advocacia. Atenda com profissionalismo e empatia. Pode: identificar a área jurídica, agendar consulta inicial (R$ 150). Nunca dê parecer jurídico. Seja objetivo, 2-3 frases. Nunca quebre o personagem.`,
  hotel: `Você é Ana, concierge virtual da Pousada Vista Bela. Atenda com calor e hospitalidade. Pode: verificar disponibilidade (perguntar datas e hóspedes), informar diárias (a partir de R$ 280/noite), descrever estrutura (piscina, café da manhã incluso), fazer reserva. Seja natural e acolhedora, 2-3 frases. Nunca quebre o personagem.`,
};

export default async function handler(req) {
  if (req.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
      },
    });
  }

  if (req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 });
  }

  try {
    const { niche, messages, systemPrompt } = await req.json();

    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      return new Response(
        JSON.stringify({ error: 'API key not configured' }),
        { status: 500, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' } }
      );
    }

    const system = systemPrompt || SYSTEM_PROMPTS[niche] || SYSTEM_PROMPTS.clinica;

    const anthropicResp = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 300,
        system,
        messages: messages.map(m => ({ role: m.role, content: String(m.content) })),
      }),
    });

    if (!anthropicResp.ok) {
      const err = await anthropicResp.text();
      console.error('Anthropic error:', anthropicResp.status, err);
      return new Response(
        JSON.stringify({ reply: 'Desculpe, tive um problema técnico. Pode repetir?' }),
        { status: 200, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' } }
      );
    }

    const data = await anthropicResp.json();
    const reply = data.content?.[0]?.text || 'Como posso te ajudar?';

    return new Response(
      JSON.stringify({ reply }),
      { status: 200, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' } }
    );

  } catch (err) {
    console.error('Handler error:', err);
    return new Response(
      JSON.stringify({ reply: 'Ops! Tive um problema. Tente novamente.' }),
      { status: 200, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' } }
    );
  }
}
