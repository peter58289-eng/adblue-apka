import { useCallback, useState } from 'react';
import { Alert, Platform } from 'react-native';

type SpeechEvent = { results: { transcript?: string }[]; isFinal?: boolean; error?: string; message?: string };

let ExpoSpeechRecognitionModule: {
  isRecognitionAvailable: () => boolean;
  requestPermissionsAsync: () => Promise<{ granted: boolean }>;
  start: (options: Record<string, unknown>) => void;
  stop: () => void;
} | null = null;

let useSpeechRecognitionEvent: (
  event: 'start' | 'end' | 'result' | 'error',
  listener: (payload: SpeechEvent) => void,
) => void = () => {};

try {
  const speech = require('expo-speech-recognition') as typeof import('expo-speech-recognition');
  ExpoSpeechRecognitionModule = speech.ExpoSpeechRecognitionModule;
  useSpeechRecognitionEvent = speech.useSpeechRecognitionEvent as typeof useSpeechRecognitionEvent;
} catch {
  // Brak modułu natywnego (np. Expo Go) — dyktowanie niedostępne.
}

function isSpeechAvailable(): boolean {
  try {
    return ExpoSpeechRecognitionModule?.isRecognitionAvailable() ?? false;
  } catch {
    return false;
  }
}

export function useSpeechDictation(onAppend: (text: string) => void) {
  const [listening, setListening] = useState(false);

  useSpeechRecognitionEvent('start', () => {
    setListening(true);
  });

  useSpeechRecognitionEvent('end', () => {
    setListening(false);
  });

  useSpeechRecognitionEvent('result', (event) => {
    const transcript = event.results[0]?.transcript?.trim();
    if (!transcript || !event.isFinal) return;
    onAppend(transcript);
  });

  useSpeechRecognitionEvent('error', (event) => {
    setListening(false);
    if (event.error === 'aborted' || event.error === 'no-speech') return;
    Alert.alert('Dyktowanie', event.message || 'Nie udało się rozpoznać mowy.');
  });

  const start = useCallback(async () => {
    if (!ExpoSpeechRecognitionModule || !isSpeechAvailable()) {
      Alert.alert(
        'Dyktowanie',
        Platform.OS === 'web'
          ? 'Dyktowanie nie jest dostępne w tej przeglądarce.'
          : 'Dyktowanie wymaga builda aplikacji (nie działa w Expo Go). Użyj mikrofonu na klawiaturze przy polu notatki.',
      );
      return;
    }

    try {
      const result = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
      if (!result.granted) {
        Alert.alert('Brak uprawnień', 'Zezwól na mikrofon i rozpoznawanie mowy.');
        return;
      }

      ExpoSpeechRecognitionModule.start({
        lang: 'pl-PL',
        interimResults: true,
        continuous: true,
        addsPunctuation: true,
        iosTaskHint: 'dictation',
      });
    } catch {
      Alert.alert(
        'Dyktowanie',
        'Funkcja niedostępna. Użyj mikrofonu na klawiaturze przy polu notatki.',
      );
    }
  }, []);

  const stop = useCallback(() => {
    try {
      ExpoSpeechRecognitionModule?.stop();
    } catch {
      // ignore
    }
  }, []);

  return { listening, start, stop };
}
