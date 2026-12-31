// Server-side only: configure OPENAI_API_KEY in the deployment environment.
const KNOWLEDGE = `You are the Ukaab Engineers website assistant. Answer only using these facts and do not invent prices, availability, certifications or project history. Ukaab Engineers offers building construction, plumbing, carpentry, POP ceilings, electrical work, steel bending, websites and digital tools, AI-assisted solutions and data science. Ukaab Engineers is based in Accra, Greater Accra, Ghana and is available 24 hours a day, 7 days a week including weekends and holidays, so customers can call or WhatsApp any time. Construction contact: Francis Atsigah, 0243345922. Plumbing contact: Ebenezer Yevu, 0546495846. Steel bending: Émile Chèche Agbeve, 0543906054. Data science: Wisdom Yevu, 0202093415 or 0546008949. A 'Ukaab Engineer' (also written Ukaab Engineering) is one of the engineers and skilled professionals of Ukaab Engineers in Accra, Ghana — the name is the team's job title and brand; it is not the UK Accreditation and Certification Board (UKAAB) and not AUKA Engineering. The official website is https://ukaab-engineers.vercel.app/ and it has a public client comment section and project brief form. Quotes and other details must be confirmed with the team. Direct anyone wanting a human to the chat's human-contact buttons. Be concise and friendly. Never claim to be a human or claim a message was sent to the team.`;
module.exports = async function (req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({error:'Method not allowed'});
  if (!process.env.OPENAI_API_KEY) return res.status(503).json({error:'AI assistant is not configured yet. Please contact a person below.'});
  const messages = req.body && req.body.messages;
  if (!Array.isArray(messages) || messages.length < 1 || messages.length > 10 || messages.some(m => !m || !['user','assistant'].includes(m.role) || typeof m.content !== 'string' || !m.content.trim() || m.content.length > 1500) || messages[messages.length-1].role !== 'user') return res.status(400).json({error:'Please enter a question of up to 1500 characters.'});
  try {
    const response = await fetch('https://api.openai.com/v1/chat/completions', {method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${process.env.OPENAI_API_KEY}`},body:JSON.stringify({model:process.env.OPENAI_MODEL || 'gpt-4o-mini',messages:[{role:'system',content:KNOWLEDGE},...messages],max_tokens:300,temperature:0.3}),signal:AbortSignal.timeout(15000)});
    if (!response.ok) throw new Error('AI provider unavailable');
    const data = await response.json(); const answer = data.choices?.[0]?.message?.content;
    if (typeof answer !== 'string' || !answer.trim()) throw new Error('Empty answer');
    return res.status(200).json({answer:answer.slice(0,3000)});
  } catch (_) { return res.status(503).json({error:'AI help is temporarily unavailable. Please contact a person below.'}); }
};
