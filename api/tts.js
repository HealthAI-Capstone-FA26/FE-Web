export default async function handler(req, res) {
  try {
    const urlObj = new URL(req.url || '', 'http://localhost');
    const q = (req.query && req.query.q) || urlObj.searchParams.get('q') || '';
    const tl = (req.query && req.query.tl) || urlObj.searchParams.get('tl') || 'vi';

    if (!q) {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'Missing text parameter (q)' }));
      return;
    }

    const encodedText = encodeURIComponent(String(q));
    const encodedLang = encodeURIComponent(String(tl));

    const commonHeaders = {
      Referer: 'https://translate.google.com/',
      Origin: 'https://translate.google.com',
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    };

    const candidateUrls = [
      `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodedText}&tl=${encodedLang}&client=tw-ob`,
      `https://translate.googleapis.com/translate_tts?client=gtx&ie=UTF-8&tl=${encodedLang}&q=${encodedText}`,
      `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodedText}&tl=${encodedLang}&client=gtx`,
    ];

    for (const targetUrl of candidateUrls) {
      try {
        const response = await fetch(targetUrl, {
          method: 'GET',
          headers: commonHeaders,
        });

        if (response.ok) {
          const arrayBuffer = await response.arrayBuffer();
          if (arrayBuffer && arrayBuffer.byteLength > 0) {
            res.statusCode = 200;
            res.setHeader('Content-Type', 'audio/mpeg');
            res.setHeader('Cache-Control', 'public, max-age=3600');
            res.end(Buffer.from(arrayBuffer));
            return;
          }
        }
      } catch {
        // Try next candidate URL
      }
    }

    // Fallback: Google Translate batchexecute RPC (jQ1olc)
    const rpcPayload = JSON.stringify([
      [['jQ1olc', JSON.stringify([String(q), String(tl), null, 'null']), null, 'generic']],
    ]);
    const rpcBody = `f.req=${encodeURIComponent(rpcPayload)}&`;

    const rpcResponse = await fetch(
      'https://translate.google.com/_/TranslateWebserverUi/data/batchexecute?rpcids=jQ1olc&hl=vi&soc-app=1&soc-platform=1&soc-device=1',
      {
        method: 'POST',
        headers: {
          ...commonHeaders,
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
        },
        body: rpcBody,
      }
    );

    if (rpcResponse.ok) {
      const text = await rpcResponse.text();
      const match = text.match(/\\?"([A-Za-z0-9+/=]{100,})\\?"/);
      if (match && match[1]) {
        const audioBuffer = Buffer.from(match[1], 'base64');
        res.statusCode = 200;
        res.setHeader('Content-Type', 'audio/mpeg');
        res.setHeader('Cache-Control', 'public, max-age=3600');
        res.end(audioBuffer);
        return;
      }
    }

    res.statusCode = 502;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: 'Upstream TTS service unavailable' }));
  } catch (err) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'TTS proxy error' }));
  }
}
