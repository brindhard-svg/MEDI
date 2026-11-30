// MEDIVOX Voice Service - Canonical 7-state engine with Web Speech API & SpeechSynthesis
const VoiceState = {
  IDLE: 'idle',
  REQUESTING_PERMISSION: 'requesting_permission',
  LISTENING: 'listening',
  TRANSCRIBING: 'transcribing',
  THINKING: 'thinking',
  SPEAKING: 'speaking',
  PAUSED: 'paused',
  ERROR: 'error'
};

class VoiceService {
  constructor() {
    this.state = VoiceState.IDLE;
    this.recognition = null;
    this.synthesis = window.speechSynthesis || null;
    this.currentUtterance = null;
    this.listeners = {};
    this.speechRate = 1.0;
    this.speechPitch = 1.0;
    this.selectedLanguage = 'en-US';
    this.transcript = '';
    this.interimTranscript = '';
    this.voices = [];
    this.autoRestart = false;
    this.isPaused = false;
    this.isTtsPaused = false;

    this.initSpeechRecognition();
    this.initSpeechSynthesis();
  }

  on(event, callback) {
    if (!this.listeners[event]) this.listeners[event] = [];
    this.listeners[event].push(callback);
  }

  emit(event, data) {
    if (this.listeners[event]) {
      this.listeners[event].forEach(cb => cb(data));
    }
  }

  setState(newState, meta = {}) {
    this.state = newState;
    this.emit('stateChange', { state: newState, ...meta });
  }

  initSpeechRecognition() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      console.warn('SpeechRecognition API not supported in this browser.');
      return;
    }

    this.recognition = new SpeechRecognition();
    this.recognition.continuous = true;
    this.recognition.interimResults = true;
    this.recognition.maxAlternatives = 1;
    this.recognition.lang = this.getRecognitionLang(this.selectedLanguage);

    this.recognition.onstart = () => {
      this.setState(VoiceState.LISTENING);
    };

    this.recognition.onresult = (event) => {
      let interim = '';
      let final = '';

      for (let i = event.resultIndex; i < event.results.length; ++i) {
        if (event.results[i].isFinal) {
          final += event.results[i][0].transcript;
        } else {
          interim += event.results[i][0].transcript;
        }
      }

      if (final) {
        this.transcript += (this.transcript ? ' ' : '') + final;
        this.emit('transcription', { text: this.transcript, isFinal: true });
      }

      if (interim) {
        this.emit('transcription', { text: (this.transcript ? this.transcript + ' ' : '') + interim, isFinal: false });
      }
    };

    this.recognition.onerror = (event) => {
      console.error('Speech recognition error:', event.error);
      if (event.error === 'not-allowed') {
        this.setState(VoiceState.ERROR, { message: 'Microphone permission denied. Please allow microphone access.' });
      } else if (event.error === 'no-speech') {
        // Soft timeout, ignore or reset
      } else {
        this.setState(VoiceState.ERROR, { message: `Speech recognition error: ${event.error}` });
      }
    };

    this.recognition.onend = () => {
      if (this.state === VoiceState.LISTENING && this.autoRestart) {
        try {
          this.recognition.start();
        } catch (e) {
          this.setState(VoiceState.IDLE);
        }
      } else if (this.state === VoiceState.LISTENING) {
        this.setState(VoiceState.IDLE);
      }
    };
  }

  initSpeechSynthesis() {
    if (!this.synthesis) return;
    this.loadVoices();
    if (speechSynthesis.onvoiceschanged !== undefined) {
      speechSynthesis.onvoiceschanged = () => this.loadVoices();
    }
  }

  loadVoices() {
    if (!this.synthesis) return;
    this.voices = this.synthesis.getVoices();
    this.emit('voicesLoaded', this.voices);
  }

  getRecognitionLang(lang) {
    if (lang.startsWith('ta')) return 'ta-IN';
    if (lang.startsWith('hi')) return 'hi-IN';
    return 'en-US';
  }

  setLanguage(lang) {
    this.selectedLanguage = lang;
    if (this.recognition) {
      this.recognition.lang = this.getRecognitionLang(lang);
    }
  }

  setRate(rate) {
    this.speechRate = parseFloat(rate);
    if (this.currentUtterance && this.synthesis.speaking) {
      // SpeechSynthesis doesn't dynamic rate update easily mid-utterance in all browsers, applied next speak
    }
  }

  async startListening() {
    if (!this.recognition) {
      this.setState(VoiceState.ERROR, { message: 'Speech recognition is not supported on this browser. Please type your query.' });
      return;
    }

    if (this.synthesis && this.synthesis.speaking) {
      this.synthesis.cancel();
    }

    this.transcript = '';
    this.autoRestart = true;
    this.setState(VoiceState.REQUESTING_PERMISSION);

    try {
      if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        await navigator.mediaDevices.getUserMedia({ audio: true });
      }
      this.recognition.lang = this.getRecognitionLang(this.selectedLanguage);
      this.recognition.start();
    } catch (err) {
      console.error('Mic access error:', err);
      this.setState(VoiceState.ERROR, { message: 'Microphone permission denied or device not found.' });
    }
  }

  stopListening() {
    this.autoRestart = false;
    if (this.recognition) {
      try {
        this.recognition.stop();
      } catch (e) {}
    }
    this.setState(VoiceState.IDLE);
  }

  speak(text, onComplete) {
    if (!this.synthesis) {
      console.warn('Speech synthesis not supported');
      if (onComplete) onComplete();
      return;
    }

    this.stopSpeaking();

    const utterance = new SpeechSynthesisUtterance(text);
    this.currentUtterance = utterance;
    utterance.rate = this.speechRate;
    utterance.pitch = this.speechPitch;

    // Pick best voice matching selected language
    const langCode = this.selectedLanguage.split('-')[0];
    const voice = this.voices.find(v => v.lang.startsWith(langCode)) || 
                  this.voices.find(v => v.lang.includes('en')) || null;
    if (voice) utterance.voice = voice;

    utterance.onstart = () => {
      this.isTtsPaused = false;
      this.setState(VoiceState.SPEAKING);
    };

    utterance.onend = () => {
      this.isTtsPaused = false;
      this.setState(VoiceState.IDLE);
      if (onComplete) onComplete();
    };

    utterance.onerror = (e) => {
      console.error('Speech synthesis error:', e);
      this.setState(VoiceState.IDLE);
      if (onComplete) onComplete();
    };

    utterance.onpause = () => {
      this.isTtsPaused = true;
      this.setState(VoiceState.PAUSED);
    };

    utterance.onresume = () => {
      this.isTtsPaused = false;
      this.setState(VoiceState.SPEAKING);
    };

    this.synthesis.speak(utterance);
  }

  pauseSpeaking() {
    if (this.synthesis && this.synthesis.speaking && !this.synthesis.paused) {
      this.synthesis.pause();
      this.setState(VoiceState.PAUSED);
    }
  }

  resumeSpeaking() {
    if (this.synthesis && this.synthesis.paused) {
      this.synthesis.resume();
      this.setState(VoiceState.SPEAKING);
    }
  }

  stopSpeaking() {
    if (this.synthesis) {
      this.synthesis.cancel();
      this.currentUtterance = null;
      if (this.state === VoiceState.SPEAKING || this.state === VoiceState.PAUSED) {
        this.setState(VoiceState.IDLE);
      }
    }
  }
}

window.voiceService = new VoiceService();
