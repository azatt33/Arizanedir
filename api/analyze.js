
export const config = {
  api: {
    bodyParser: {
      sizeLimit: '5mb'
    }
  }
};

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({
      error: 'Yalnızca POST isteği kabul edilir.'
    });
  }

  if (!process.env.OPENAI_API_KEY) {
    return res.status(500).json({
      error: 'Sunucu API anahtarı yapılandırılmamış.'
    });
  }

  try {
    const {
      category,
      device,
      problem,
      duration,
      images = []
    } = req.body || {};

    if (typeof problem !== 'string' || !problem.trim()) {
      return res.status(400).json({
        error: 'Lütfen sorunu açıklayın.'
      });
    }

    if (!Array.isArray(images) || images.length > 3) {
      return res.status(400).json({
        error: 'En fazla 3 fotoğraf gönderebilirsiniz.'
      });
    }

    const imageContent = [];
    let totalLength = 0;

    for (const image of images) {
      if (
        typeof image !== 'string' ||
        !/^data:image\/(jpeg|png|webp);base64,/.test(image)
      ) {
        return res.status(400).json({
          error: 'Geçersiz fotoğraf formatı.'
        });
      }

      totalLength += image.length;

      imageContent.push({
        type: 'input_image',
        image_url: image,
        detail: 'auto'
      });
    }

    if (totalLength > 4 * 1024 * 1024) {
      return res.status(413).json({
        error: 'Fotoğraf boyutu çok büyük.'
      });
    }

    const prompt = `ArızaNedir adlı Türkçe ön teşhis platformundasın.

Kullanıcının anlattığı cihaz sorununu ve yüklediği fotoğrafları değerlendir.

Türkçe, açık, anlaşılır ve pratik yanıt ver.
Kesin teşhis iddiasında bulunma.
Olası nedenleri önem sırasıyla belirt.
Güvenli kontrol adımları sun.
Tehlikeli işlemlere yönlendirme.
Güvenlik kritik durumlarda kullanmayı bırakmasını öner.

Kategori: ${String(category || 'Belirtilmedi').slice(0,100)}
Cihaz/model: ${String(device || 'Belirtilmedi').slice(0,300)}
Sorun: ${problem.trim().slice(0,4000)}
Süre: ${String(duration || 'Belirtilmedi').slice(0,100)}

Yanıt başlıkları:
1. İlk değerlendirme
2. Fotoğrafta görülen belirtiler
3. Olası nedenler (öncelik sırasıyla)
4. Güvenle kontrol edilebilecek adımlar
5. Servis ve güvenlik uyarıları
6. Gerekirse takip soruları`;

    const content = [
      {
        type: 'input_text',
        text: prompt
      },
      ...imageContent
    ];

    const upstream = await fetch(
      'https://api.openai.com/v1/responses',
      {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${process.env.OPENAI_API_KEY}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: 'gpt-4.1-mini',
          input: [
            {
              role: 'user',
              content
            }
          ],
          max_output_tokens: 1000
        })
      }
    );

    const data = await upstream.json();

    if (!upstream.ok) {
      console.error('OpenAI API error:', data);

      return res.status(502).json({
        error: 'Analiz servisine ulaşılamadı.'
      });
    }

    const answer = (data.output || [])
      .flatMap(item => item.content || [])
      .filter(part => part.type === 'output_text')
      .map(part => part.text)
      .join('\n')
      .trim();

    if (!answer) {
      return res.status(502).json({
        error: 'Analiz yanıtı alınamadı.'
      });
    }

    return res.status(200).json({ answer });

  } catch (error) {
    console.error('Analyze handler error:', error);

    return res.status(500).json({
      error: 'Beklenmeyen bir sunucu hatası oluştu.'
    });
  }
}
