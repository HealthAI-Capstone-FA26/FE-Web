/**
 * Lấy giọng đọc Tiếng Việt có sẵn trên trình duyệt/hệ điều hành (nếu có).
 */
export const getVietnameseVoice = (selectedVoiceURI?: string): SpeechSynthesisVoice | null => {
  if (!('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (voices.length === 0) return null;

  if (selectedVoiceURI && selectedVoiceURI !== 'google_tts_vi') {
    const found = voices.find((v) => v.voiceURI === selectedVoiceURI);
    if (found) return found;
  }

  // Ưu tiên giọng Tiếng Việt chuẩn (vi-VN) như Google Tiếng Việt hoặc Microsoft HoaiMy / NamMinh / Microsoft An
  const viVoice = voices.find((v) => {
    const lang = v.lang.toLowerCase();
    const name = v.name.toLowerCase();
    return (
      lang.startsWith('vi') ||
      name.includes('tiếng việt') ||
      name.includes('vietnamese') ||
      name.includes('hoaimy') ||
      name.includes('namminh') ||
      /\bmicrosoft an\b/.test(name)
    );
  });

  return viVoice || null;
};

/**
 * Phát âm thông báo Tiếng Việt bằng giọng trình duyệt (nếu có voice vi-VN và được chọn)
 * hoặc Google TTS (/tts-proxy -> /api/tts), tránh fallback sang giọng tiếng Anh mặc định.
 */
export const speakVietnameseText = (
  textToSpeak: string,
  selectedVoiceURI: string = 'google_tts_vi'
): void => {
  const nativeViVoice = getVietnameseVoice(selectedVoiceURI);

  if (nativeViVoice && selectedVoiceURI !== 'google_tts_vi') {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(textToSpeak);
      utterance.lang = 'vi-VN';
      utterance.rate = 0.88;
      utterance.pitch = 1.0;
      utterance.voice = nativeViVoice;
      window.speechSynthesis.speak(utterance);
    }
    return;
  }

  if ('speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }

  const encodedText = encodeURIComponent(textToSpeak);
  // Ưu tiên 1: Proxy /tts-proxy (Vite dev proxy hoặc Vercel rewrite -> /api/tts)
  const proxyUrl = `/tts-proxy/translate_tts?ie=UTF-8&q=${encodedText}&tl=vi&client=tw-ob`;
  // Fallback 1: Vercel Serverless Function /api/tts
  const vercelApiUrl = `/api/tts?q=${encodedText}&tl=vi`;

  const audio = new Audio(proxyUrl);
  audio.play().catch(() => {
    const apiAudio = new Audio(vercelApiUrl);
    apiAudio.play().catch((err) => {
      console.warn('Lỗi phát âm thanh Google TTS:', err);
      // Fallback 2: Chỉ dùng Web Speech API nếu tìm thấy giọng Tiếng Việt (tránh giọng tiếng Anh đọc tiếng Việt)
      if ('speechSynthesis' in window) {
        const viVoice = getVietnameseVoice();
        if (viVoice) {
          const utterance = new SpeechSynthesisUtterance(textToSpeak);
          utterance.lang = 'vi-VN';
          utterance.voice = viVoice;
          window.speechSynthesis.speak(utterance);
        }
      }
    });
  });
};
