
export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Yalnızca POST isteği kabul edilir.' });
  }

  if (!process.env.OPENAI_API_KEY) {
    return res.status(500).json({ error: 'Sunucu API anahtarı yapılandırılmamış.' });
  }

  try {
    const { category, device, problem, duration } = req.body || {};

    if (typeof problem !== 'string' || !problem.trim()) {
      return res.status(400).json({ error: 'Lütfen sorunu açıklayın.' });
    }

    const prompt = `Kullanıcı ArızaNedir adlı ön teşhis platformunda bir cihaz sorununu anlatıyor. Türkçe, açık ve pratik yanıt ver. Kesin teşhis iddiasında bulunma; olası nedenleri olasılık sırasıyla, güvenli kontrol adımlarını, ne zaman profesyonel servis gerektiğini ve yaklaşık önem seviyesini belirt. Tehlikeli işlemlere yönlendirme; güvenlik kritik durumlarda kullanmayı durdurmasını söyle.

Kategori: ${String(category || 'Belirtilmedi').slice(0,100)}
Cihaz/model: ${String(device || 'Belirtilmedi').slice(0,300)}
Sorun: ${problem.trim().slice(0,4000)}
Süre: ${String(duration || 'Belirtilmedi').slice(0,100)}

Yanıtı şu başlıklarla ver:
1. İlk değerlendirme
2. Olası nedenler (öncelik sırasıyla)
3. Kullanıcının güvenle kontrol edebileceği adımlar
4. Servise gitme / kullanmayı bırakma kriterleri
5. 1-3 net takip sorusu (gerekliyse)`;

    const upstream = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${process.env.OPENAI_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: 'gpt-4.1-mini',
        input: prompt,
        max_output_tokens: 900
      })
    });

    const data = await upstream.json();

    if (!upstream.ok) {
      console.error('OpenAI API error:', data);
      return res.status(502).json({ error: 'Analiz servisine ulaşılamadı. Biraz sonra tekrar deneyin.' });
    }

    const answer = (data.output || [])
      .flatMap(item => item.content || [])
      .filter(part => part.type === 'output_text')
      .map(part => part.text)
      .join('\n').trim();

    if (!answer) {
      return res.status(502).json({ error: 'Analiz yanıtı alınamadı.' });
    }

    return res.status(200).json({ answer });

  } catch (error) {
    console.error('Analyze handler error:', error);
    return res.status(500).json({ error: 'Beklenmeyen bir sunucu hatası oluştu.' });
  }
}
