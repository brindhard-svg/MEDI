// MEDIVOX Voice Service - Robust 7-state engine with Web Speech API & SpeechSynthesis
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
    this.speechRate = 0.95; // Calm, professional healthcare pace
    this.speechPitch = 1.0;
    this.selectedLanguage = 'en';
    this.transcript = '';
    this.interimTranscript = '';
    this.voices = [];
    this.isListeningRequested = false;
    this.isTtsPaused = false;
    this.micStream = null;
    this.restartAttempts = 0;
    this.maxRestartAttempts = 3;

    this.initSpeechRecognition();
    this.initSpeechSynthesis();
  }

  on(event, callback) {
    if (!this.listeners[event]) this.listeners[event] = [];
    this.listeners[event].push(callback);
  }

  emit(event, data) {
    if (this.listeners[event]) {
      this.listeners[event].forEach(cb => {
        try { cb(data); } catch (e) { console.error('Listener error:', e); }
      });
    }
  }

  setState(newState, meta = {}) {
    this.state = newState;
    this.emit('stateChange', { state: newState, ...meta });
  }

  getRecognitionLang(lang) {
    if (lang === 'ta' || lang.startsWith('ta-')) return 'ta-IN';
    if (lang === 'hi' || lang.startsWith('hi-')) return 'hi-IN';
    return 'en-IN';
  }

  setLanguage(lang) {
    this.selectedLanguage = lang;
    if (this.recognition) {
      this.recognition.lang = this.getRecognitionLang(lang);
    }
  }

  setRate(rate) {
    this.speechRate = parseFloat(rate) || 0.95;
    if (this.synthesis && this.synthesis.speaking && this.currentUtterance) {
      // Modern speech synthesis requires re-utterance for mid-speech rate change in some browsers
    }
  }

  initSpeechRecognition() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      console.warn('SpeechRecognition API not supported on this browser.');
      return;
    }

    try {
      this.recognition = new SpeechRecognition();
      this.recognition.continuous = true;
      this.recognition.interimResults = true;
      this.recognition.maxAlternatives = 1;
      this.recognition.lang = this.getRecognitionLang(this.selectedLanguage);

      this.recognition.onstart = () => {
        this.restartAttempts = 0;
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
          this.transcript += (this.transcript ? ' ' : '') + final.trim();
          this.emit('transcription', { text: this.transcript, isFinal: true });
        } else if (interim) {
          const livePreview = (this.transcript ? this.transcript + ' ' : '') + interim.trim();
          this.emit('transcription', { text: livePreview, isFinal: false });
        }
      };

      this.recognition.onerror = (event) => {
        console.warn('Speech recognition error event:', event.error);
        if (event.error === 'not-allowed') {
          this.isListeningRequested = false;
          this.setState(VoiceState.ERROR, { message: 'Microphone permission denied. Please allow microphone access in browser settings.' });
        } else if (event.error === 'no-speech') {
          // Soft silence timeout - don't crash or display harsh error
          if (!this.transcript && this.isListeningRequested) {
            // Keep listening or gently advise
          }
        } else if (event.error === 'aborted') {
          // Expected when stopped manually
        } else {
          this.setState(VoiceState.ERROR, { message: `Speech recognition: ${event.error}` });
        }
      };

      this.recognition.onend = () => {
        // Safe lifecycle restart without infinite loops
        if (this.isListeningRequested && this.restartAttempts < this.maxRestartAttempts) {
          this.restartAttempts++;
          try {
            this.recognition.lang = this.getRecognitionLang(this.selectedLanguage);
            this.recognition.start();
            return;
          } catch (e) {
            console.warn('Recognition restart skipped:', e);
          }
        }
        this.isListeningRequested = false;
        if (this.state === VoiceState.LISTENING) {
          this.setState(VoiceState.IDLE);
        }
      };
    } catch (err) {
      console.error('Failed to initialize speech recognition:', err);
    }
  }

  initSpeechSynthesis() {
    if (!this.synthesis) return;
    this.loadVoices();
    if (typeof speechSynthesis !== 'undefined' && speechSynthesis.onvoiceschanged !== undefined) {
      speechSynthesis.onvoiceschanged = () => this.loadVoices();
    }
  }

  loadVoices() {
    if (!this.synthesis) return;
    this.voices = this.synthesis.getVoices() || [];
    this.emit('voicesLoaded', this.voices);
  }

  async startListening() {
    if (!this.recognition) {
      this.setState(VoiceState.ERROR, { message: 'Speech recognition is not supported on this browser. You can type queries directly.' });
      return;
    }

    // Stop speaking if currently reading
    if (this.synthesis && this.synthesis.speaking) {
      this.synthesis.cancel();
    }

    this.transcript = '';
    this.isListeningRequested = true;
    this.restartAttempts = 0;
    this.setState(VoiceState.REQUESTING_PERMISSION);

    try {
      if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        this.micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }
      this.recognition.lang = this.getRecognitionLang(this.selectedLanguage);
      this.recognition.start();
    } catch (err) {
      console.warn('Microphone permission or start error:', err);
      this.isListeningRequested = false;
      this.setState(VoiceState.ERROR, { message: 'Microphone permission required. Please enable microphone permissions in your browser bar.' });
    }
  }

  stopListening() {
    this.isListeningRequested = false;
    if (this.micStream) {
      try {
        this.micStream.getTracks().forEach(track => track.stop());
      } catch (e) {}
      this.micStream = null;
    }
    if (this.recognition) {
      try {
        this.recognition.stop();
      } catch (e) {}
    }
    if (this.state === VoiceState.LISTENING || this.state === VoiceState.REQUESTING_PERMISSION) {
      this.setState(VoiceState.IDLE);
    }
  }

  speak(text, onComplete) {
    if (!text || !text.trim()) {
      if (onComplete) onComplete();
      return;
    }

    if (!this.synthesis) {
      console.warn('Speech synthesis not supported in this environment');
      if (onComplete) onComplete();
      return;
    }

    this.stopSpeaking();

    // Clean markdown/HTML tags from speech text
    const cleanText = text.replace(/<[^>]*>/g, '').replace(/[*_#`~]/g, '').trim();

    const utterance = new SpeechSynthesisUtterance(cleanText);
    this.currentUtterance = utterance;
    utterance.rate = this.speechRate;
    utterance.pitch = this.speechPitch;

    // Pick optimal natural voice for language
    if (!this.voices || !this.voices.length) {
      this.loadVoices();
    }

    const lang = this.selectedLanguage;
    let chosenVoice = null;

    if (lang === 'ta') {
      chosenVoice = this.voices.find(v => v.lang.startsWith('ta') || v.name.toLowerCase().includes('tamil')) ||
                    this.voices.find(v => v.lang.includes('IN') && (v.name.includes('Natural') || v.name.includes('Google') || v.name.includes('Premium')));
      utterance.lang = 'ta-IN';
    } else if (lang === 'hi') {
      chosenVoice = this.voices.find(v => v.lang.startsWith('hi') || v.name.toLowerCase().includes('hindi')) ||
                    this.voices.find(v => v.lang.includes('IN'));
      utterance.lang = 'hi-IN';
    } else {
      chosenVoice = this.voices.find(v => (v.lang === 'en-IN' || v.lang === 'en-US' || v.lang.startsWith('en')) && (v.name.includes('Natural') || v.name.includes('Google') || v.name.includes('Siri') || v.name.includes('Samantha') || v.name.includes('Neural'))) ||
                    this.voices.find(v => v.lang.startsWith('en'));
      utterance.lang = 'en-IN';
    }

    if (chosenVoice) {
      utterance.voice = chosenVoice;
    }

    utterance.onstart = () => {
      this.isTtsPaused = false;
      this.setState(VoiceState.SPEAKING);
    };

    utterance.onend = () => {
      this.isTtsPaused = false;
      this.currentUtterance = null;
      this.setState(VoiceState.IDLE);
      if (onComplete) onComplete();
    };

    utterance.onerror = (e) => {
      console.warn('Speech synthesis event notice:', e);
      this.isTtsPaused = false;
      this.currentUtterance = null;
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

    try {
      this.synthesis.speak(utterance);
    } catch (e) {
      console.warn('Speech synthesis speak exception:', e);
      this.setState(VoiceState.IDLE);
      if (onComplete) onComplete();
    }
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
      try {
        this.synthesis.cancel();
      } catch (e) {}
      this.currentUtterance = null;
      this.isTtsPaused = false;
      if (this.state === VoiceState.SPEAKING || this.state === VoiceState.PAUSED) {
        this.setState(VoiceState.IDLE);
      }
    }
  }
}

window.voiceService = new VoiceService();
