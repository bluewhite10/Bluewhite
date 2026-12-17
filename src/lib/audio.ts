let activeAudioElement: HTMLAudioElement | null = null;

export function stopSpeaking(): void {
  if (activeAudioElement) {
    activeAudioElement.pause();
    activeAudioElement.currentTime = 0;
    activeAudioElement = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

function speakWithBrowserFallback(text: string, slowForSeniors: boolean, onEnd?: () => void): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    onEnd?.();
    return;
  }
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'pt-PT';
  utterance.rate = slowForSeniors ? 0.84 : 0.96;
  utterance.pitch = 1.0;
  utterance.onend = () => onEnd?.();
  utterance.onerror = () => onEnd?.();
  window.speechSynthesis.speak(utterance);
}

export async function speakWithNeuralVoice(
  text: string,
  options: { slowForSeniors?: boolean; onStart?: () => void; onEnd?: () => void } = {},
): Promise<void> {
  const { slowForSeniors = false, onStart, onEnd } = options;
  stopSpeaking();
  onStart?.();

  try {
    const res = await fetch('/api/ai/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, slowForSeniors }),
    });

    if (!res.ok) {
      speakWithBrowserFallback(text, slowForSeniors, onEnd);
      return;
    }

    const data = (await res.json()) as { audioBase64?: string; mimeType?: string };
    if (!data.audioBase64) {
      speakWithBrowserFallback(text, slowForSeniors, onEnd);
      return;
    }

    const audio = new Audio(`data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`);
    activeAudioElement = audio;
    audio.playbackRate = slowForSeniors ? 0.92 : 1.0;
    audio.onended = () => {
      activeAudioElement = null;
      onEnd?.();
    };
    audio.onerror = () => {
      activeAudioElement = null;
      speakWithBrowserFallback(text, slowForSeniors, onEnd);
    };
    await audio.play();
  } catch {
    speakWithBrowserFallback(text, slowForSeniors, onEnd);
  }
}
