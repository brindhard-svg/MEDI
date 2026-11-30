// MEDIVOX Application Logic
document.addEventListener('DOMContentLoaded', () => {
  const state = {
    currentLang: 'en',
    currentPortal: 'patient',
    user: null,
    doctor: null,
    reports: [],
    consultations: [],
    theme: localStorage.getItem('medivox-theme') || 'light'
  };

  // Init Theme
  document.documentElement.setAttribute('data-theme', state.theme);
  const themeToggle = document.getElementById('theme-toggle');
  if (themeToggle) {
    themeToggle.addEventListener('click', () => {
      state.theme = state.theme === 'light' ? 'dark' : 'light';
      document.documentElement.setAttribute('data-theme', state.theme);
      localStorage.setItem('medivox-theme', state.theme);
    });
  }

  // Language Change Handling
  const langSelect = document.getElementById('language-select');
  if (langSelect) {
    langSelect.value = state.currentLang;
    langSelect.addEventListener('change', (e) => {
      state.currentLang = e.target.value;
      if (window.voiceService) {
        window.voiceService.setLanguage(state.currentLang);
      }
      applyTranslations(state.currentLang);
    });
  }

  function applyTranslations(lang) {
    const dict = (window.MEDIVOX_I18N && window.MEDIVOX_I18N[lang]) || (window.MEDIVOX_I18N && window.MEDIVOX_I18N['en']);
    if (!dict) return;

    document.querySelectorAll('[data-i18n]').forEach(el => {
      const key = el.getAttribute('data-i18n');
      if (dict[key]) {
        el.textContent = dict[key];
      }
    });

    document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
      const key = el.getAttribute('data-i18n-placeholder');
      if (dict[key]) {
        el.setAttribute('placeholder', dict[key]);
      }
    });
  }

  // Navigation Tabs
  const navTabs = document.querySelectorAll('.nav-tab');
  const sections = {
    patient: document.getElementById('patient-portal'),
    kiosk: document.getElementById('kiosk-portal'),
    doctor: document.getElementById('doctor-portal')
  };

  navTabs.forEach(tab => {
    tab.addEventListener('click', () => {
      const target = tab.getAttribute('data-portal');
      navTabs.forEach(t => t.classList.remove('active'));
      tab.classList.add('active');

      Object.keys(sections).forEach(key => {
        if (sections[key]) {
          sections[key].classList.toggle('active', key === target);
        }
      });
      state.currentPortal = target;
      if (target === 'doctor') {
        loadDoctorDashboard();
      } else if (target === 'patient') {
        loadPatientDashboard();
      }
    });
  });

  // Voice Assistant UI Bindings
  const voiceModal = document.getElementById('voice-modal');
  const openVoiceBtn = document.getElementById('open-voice-modal');
  const closeVoiceBtn = document.getElementById('close-voice-modal');
  const micButton = document.getElementById('mic-main-button');
  const voiceStatus = document.getElementById('voice-status-text');
  const voiceWave = document.getElementById('voice-wave-container');
  const transcriptBox = document.getElementById('voice-transcript-box');
  const textInput = document.getElementById('voice-text-input');
  const sendVoiceTextBtn = document.getElementById('send-voice-text');
  const playBtn = document.getElementById('audio-play-btn');
  const pauseBtn = document.getElementById('audio-pause-btn');
  const stopBtn = document.getElementById('audio-stop-btn');
  const speedSelect = document.getElementById('voice-speed-select');

  if (openVoiceBtn && voiceModal) {
    openVoiceBtn.addEventListener('click', () => {
      voiceModal.classList.add('active');
    });
  }

  if (closeVoiceBtn && voiceModal) {
    closeVoiceBtn.addEventListener('click', () => {
      voiceModal.classList.remove('active');
      if (window.voiceService) {
        window.voiceService.stopListening();
        window.voiceService.stopSpeaking();
      }
    });
  }

  if (micButton && window.voiceService) {
    micButton.addEventListener('click', () => {
      if (window.voiceService.state === 'listening') {
        window.voiceService.stopListening();
      } else {
        window.voiceService.startListening();
      }
    });
  }

  if (speedSelect && window.voiceService) {
    speedSelect.addEventListener('change', (e) => {
      window.voiceService.setRate(e.target.value);
    });
  }

  if (playBtn && window.voiceService) {
    playBtn.addEventListener('click', () => {
      if (window.voiceService.isTtsPaused) {
        window.voiceService.resumeSpeaking();
      } else if (transcriptBox && transcriptBox.textContent.trim()) {
        window.voiceService.speak(transcriptBox.textContent.trim());
      }
    });
  }

  if (pauseBtn && window.voiceService) {
    pauseBtn.addEventListener('click', () => {
      window.voiceService.pauseSpeaking();
    });
  }

  if (stopBtn && window.voiceService) {
    stopBtn.addEventListener('click', () => {
      window.voiceService.stopSpeaking();
    });
  }

  if (window.voiceService) {
    window.voiceService.on('stateChange', ({ state, message }) => {
      if (!voiceStatus) return;
      switch (state) {
        case 'listening':
          voiceStatus.textContent = 'Listening to your voice...';
          voiceStatus.className = 'status-badge status-listening';
          if (voiceWave) voiceWave.classList.add('active');
          if (micButton) micButton.classList.add('pulse-active');
          break;
        case 'transcribing':
          voiceStatus.textContent = 'Transcribing your query...';
          voiceStatus.className = 'status-badge status-processing';
          break;
        case 'thinking':
          voiceStatus.textContent = 'AI is analyzing your query...';
          voiceStatus.className = 'status-badge status-processing';
          if (voiceWave) voiceWave.classList.remove('active');
          break;
        case 'speaking':
          voiceStatus.textContent = 'Speaking response...';
          voiceStatus.className = 'status-badge status-speaking';
          if (voiceWave) voiceWave.classList.add('active');
          break;
        case 'paused':
          voiceStatus.textContent = 'Playback paused';
          voiceStatus.className = 'status-badge status-paused';
          if (voiceWave) voiceWave.classList.remove('active');
          break;
        case 'error':
          voiceStatus.textContent = message || 'Error occurred';
          voiceStatus.className = 'status-badge status-error';
          if (voiceWave) voiceWave.classList.remove('active');
          if (micButton) micButton.classList.remove('pulse-active');
          break;
        default:
          voiceStatus.textContent = 'Tap microphone or type below';
          voiceStatus.className = 'status-badge status-idle';
          if (voiceWave) voiceWave.classList.remove('active');
          if (micButton) micButton.classList.remove('pulse-active');
          break;
      }
    });

    window.voiceService.on('transcription', ({ text, isFinal }) => {
      if (textInput) textInput.value = text;
      if (isFinal) {
        submitVoiceQuery(text);
      }
    });
  }

  if (sendVoiceTextBtn && textInput) {
    sendVoiceTextBtn.addEventListener('click', () => {
      const query = textInput.value.trim();
      if (query) {
        submitVoiceQuery(query);
      }
    });
  }

  async function submitVoiceQuery(query) {
    if (!query) return;
    if (window.voiceService) {
      window.voiceService.stopListening();
      window.voiceService.setState('thinking');
    }

    try {
      const res = await fetch('/api/ai/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: query, language: state.currentLang })
      });
      const data = await res.json();
      if (data.answer) {
        if (transcriptBox) {
          transcriptBox.innerHTML = `<strong>You:</strong> ${escapeHtml(query)}<br><br><strong>MEDIVOX AI:</strong> ${escapeHtml(data.answer)}`;
        }
        if (window.voiceService) {
          window.voiceService.speak(data.answer);
        }
      }
    } catch (err) {
      console.error('AI ask error:', err);
      if (window.voiceService) {
        window.voiceService.setState('error', { message: 'Failed to get answer from AI' });
      }
    }
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  // Load patient dashboard data
  async function loadPatientDashboard() {
    try {
      const res = await fetch('/api/reports');
      if (res.ok) {
        const reports = await res.json();
        renderPatientReports(reports);
      }
    } catch (e) {
      console.warn('Could not load reports', e);
    }
  }

  function renderPatientReports(reports) {
    const list = document.getElementById('patient-reports-list');
    if (!list) return;
    if (!reports.length) {
      list.innerHTML = `<div class="empty-state">No reports uploaded yet. Upload a lab report or prescription to get AI summaries.</div>`;
      return;
    }
    list.innerHTML = reports.map(r => `
      <div class="report-card">
        <div class="report-header">
          <h4>${escapeHtml(r.filename || 'Medical Report')}</h4>
          <span class="report-date">${r.created_at || 'Recent'}</span>
        </div>
        <p class="report-summary">${escapeHtml(r.ai_summary || r.extracted_text || 'Summary processing...')}</p>
        <div class="report-actions">
          <button class="btn btn-outline btn-sm speak-report-btn" data-text="${escapeHtml(r.ai_summary || '')}">Listen to AI Summary</button>
        </div>
      </div>
    `).join('');

    list.querySelectorAll('.speak-report-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const text = btn.getAttribute('data-text');
        if (text && window.voiceService) {
          window.voiceService.speak(text);
        }
      });
    });
  }

  // Load doctor dashboard data
  async function loadDoctorDashboard() {
    try {
      const [patientsRes, apptsRes] = await Promise.all([
        fetch('/api/doctor/patients'),
        fetch('/api/doctor/appointments')
      ]);
      if (patientsRes.ok) {
        const patients = await patientsRes.json();
        const pList = document.getElementById('doctor-patients-list');
        if (pList) {
          pList.innerHTML = patients.map(p => `
            <div class="patient-row">
              <span class="p-name"><strong>${escapeHtml(p.name)}</strong> (Age: ${p.age})</span>
              <span class="p-history">${escapeHtml(p.history || 'No chronic history')}</span>
              <button class="btn btn-sm btn-outline view-patient-btn" data-id="${p.id}">View Chart</button>
            </div>
          `).join('');
        }
      }
      if (apptsRes.ok) {
        const appts = await apptsRes.json();
        const aList = document.getElementById('doctor-appts-list');
        if (aList) {
          aList.innerHTML = appts.map(a => `
            <div class="appt-card">
              <div><strong>${escapeHtml(a.patient_name || 'Patient')}</strong> - ${escapeHtml(a.time || '')}</div>
              <div class="appt-reason">${escapeHtml(a.reason || 'General checkup')}</div>
            </div>
          `).join('');
        }
      }
    } catch (e) {
      console.warn('Could not load doctor data', e);
    }
  }

  // Kiosk Touch interaction
  const kioskLangBtns = document.querySelectorAll('.kiosk-lang-btn');
  kioskLangBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      kioskLangBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const lang = btn.getAttribute('data-lang');
      state.currentLang = lang;
      if (window.voiceService) window.voiceService.setLanguage(lang);
      applyTranslations(lang);
    });
  });

  // Report Upload Form
  const reportForm = document.getElementById('report-upload-form');
  if (reportForm) {
    reportForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fileInput = document.getElementById('report-file-input');
      if (!fileInput || !fileInput.files[0]) return;

      const formData = new FormData();
      formData.append('file', fileInput.files[0]);
      formData.append('language', state.currentLang);

      const statusEl = document.getElementById('upload-status');
      if (statusEl) statusEl.textContent = 'Uploading and processing report with AI OCR...';

      try {
        const res = await fetch('/api/reports/upload', {
          method: 'POST',
          body: formData
        });
        const data = await res.json();
        if (statusEl) statusEl.textContent = 'Report processed successfully!';
        loadPatientDashboard();
        if (data.ai_summary && window.voiceService) {
          window.voiceService.speak(data.ai_summary);
        }
      } catch (err) {
        if (statusEl) statusEl.textContent = 'Upload failed. Please try again.';
      }
    });
  }

  // Initial runs
  applyTranslations(state.currentLang);
  loadPatientDashboard();
});
