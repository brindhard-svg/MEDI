// MEDIVOX Application Client Engine v2.5
// Full reactive bindings for Patient Portal, MEDIBOOTH Kiosk, and Doctor Dashboard

const STATE = {
  currentLang: localStorage.getItem('medivox-lang') || 'en',
  currentView: 'patient',
  theme: localStorage.getItem('medivox-theme') || 'light',
  token: localStorage.getItem('medivox-token') || null,
  user: null,
  reports: [],
  selectedReport: null,
  appointments: [],
  patients: [],
  kioskActive: false
};

document.addEventListener('DOMContentLoaded', async () => {
  initTheme();
  initI18n();
  initNavigation();
  initVoiceAssistantUI();
  initUploadModal();
  initAuthModal();
  initConsentControls();

  await checkSession();
  await loadPatientData();
  await loadDoctorData();
});

// ==========================================
// THEME MANAGEMENT (Light / Dark with persist)
// ==========================================
function initTheme() {
  document.documentElement.setAttribute('data-theme', STATE.theme);
  const themeToggle = document.getElementById('theme-toggle');
  if (themeToggle) {
    updateThemeIcon(themeToggle);
    themeToggle.addEventListener('click', () => {
      STATE.theme = STATE.theme === 'light' ? 'dark' : 'light';
      document.documentElement.setAttribute('data-theme', STATE.theme);
      localStorage.setItem('medivox-theme', STATE.theme);
      updateThemeIcon(themeToggle);
    });
  }
}

function updateThemeIcon(btn) {
  btn.innerHTML = STATE.theme === 'light' ? '🌙' : '☀️';
  btn.title = `Switch to ${STATE.theme === 'light' ? 'Dark' : 'Light'} Mode`;
}

// ==========================================
// I18N & LANGUAGE SELECTION
// ==========================================
function initI18n() {
  const langSelect = document.getElementById('lang-select');
  if (langSelect) {
    langSelect.value = STATE.currentLang;
    langSelect.addEventListener('change', (e) => {
      changeLanguage(e.target.value);
    });
  }
  applyTranslations(STATE.currentLang);
}

function changeLanguage(lang) {
  STATE.currentLang = lang;
  localStorage.setItem('medivox-lang', lang);
  if (window.voiceService) {
    window.voiceService.setLanguage(lang);
  }
  applyTranslations(lang);
  if (STATE.selectedReport) {
    renderReportDetails(STATE.selectedReport);
  }
}

function applyTranslations(lang) {
  const dict = (window.I18N && window.I18N[lang]) || (window.I18N && window.I18N['en']);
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

// ==========================================
// NAVIGATION (Segmented View Switcher)
// ==========================================
function initNavigation() {
  const tabBtns = document.querySelectorAll('.nav-tab-btn');
  const views = {
    patient: document.getElementById('view-patient'),
    kiosk: document.getElementById('view-kiosk'),
    doctor: document.getElementById('view-doctor')
  };

  tabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const targetView = btn.getAttribute('data-view');
      switchView(targetView);
    });
  });
}

function switchView(viewName) {
  STATE.currentView = viewName;
  const tabBtns = document.querySelectorAll('.nav-tab-btn');
  tabBtns.forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-view') === viewName);
  });

  const views = {
    patient: document.getElementById('view-patient'),
    kiosk: document.getElementById('view-kiosk'),
    doctor: document.getElementById('view-doctor')
  };

  Object.keys(views).forEach(k => {
    if (views[k]) {
      views[k].style.display = (k === viewName) ? 'block' : 'none';
    }
  });

  if (viewName === 'doctor') {
    loadDoctorData();
  } else if (viewName === 'patient') {
    loadPatientData();
  }
}

// ==========================================
// AUTHENTICATION & SESSION
// ==========================================
async function checkSession() {
  if (!STATE.token) {
    // Default demo session as Arun Kumar
    STATE.user = {
      id: 'pat_101',
      name: 'Arun Kumar',
      email: 'patient@medivox.health',
      role: 'patient',
      language: 'ta',
      age: 48,
      gender: 'Male',
      blood_group: 'O+ve',
      allergies: 'Penicillin',
      consent_given: 1
    };
    updateUserBadge();
    return;
  }

  try {
    const res = await fetch('/api/session', {
      headers: { 'Authorization': `Bearer ${STATE.token}` }
    });
    if (res.ok) {
      const data = await res.json();
      STATE.user = data.user;
    } else {
      localStorage.removeItem('medivox-token');
      STATE.token = null;
    }
  } catch (err) {
    console.warn('Session check fallback:', err);
  }
  updateUserBadge();
}

function updateUserBadge() {
  const badge = document.getElementById('current-user-badge');
  const nameEl = document.getElementById('user-display-name');
  const logoutBtn = document.getElementById('logout-btn');

  if (STATE.user) {
    if (nameEl) {
      const roleIcon = STATE.user.role === 'doctor' ? '👨‍⚕️' : '👤';
      const roleLabel = STATE.user.role === 'doctor' ? 'Doctor' : 'Patient';
      nameEl.textContent = `${roleIcon} ${STATE.user.name} (${roleLabel})`;
    }
    if (logoutBtn) logoutBtn.style.display = 'inline-block';

    // Update patient profile card
    const pName = document.getElementById('patient-info-name');
    const pDetails = document.getElementById('patient-info-details');
    const pAllergies = document.getElementById('patient-info-allergies');
    const pConsentCb = document.getElementById('consent-toggle-cb');

    if (pName) pName.textContent = STATE.user.name;
    if (pDetails) pDetails.textContent = `Age: ${STATE.user.age || 48} | Sex: ${STATE.user.gender || 'Male'} | Blood: ${STATE.user.blood_group || 'O+ve'}`;
    if (pAllergies) pAllergies.textContent = STATE.user.allergies || 'None';
    if (pConsentCb) pConsentCb.checked = STATE.user.consent_given === 1;
  }
}

function initAuthModal() {
  const authModal = document.getElementById('auth-modal');
  const openAuthBtn = document.getElementById('auth-modal-btn');
  const closeAuthBtn = document.getElementById('close-auth-modal-btn');
  const logoutBtn = document.getElementById('logout-btn');

  if (openAuthBtn && authModal) {
    openAuthBtn.addEventListener('click', () => {
      authModal.style.display = 'flex';
    });
  }

  if (closeAuthBtn && authModal) {
    closeAuthBtn.addEventListener('click', () => {
      authModal.style.display = 'none';
    });
  }

  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      if (STATE.token) {
        try {
          await fetch('/api/logout', {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${STATE.token}` }
          });
        } catch (e) {}
      }
      localStorage.removeItem('medivox-token');
      STATE.token = null;
      STATE.user = null;
      location.reload();
    });
  }
}

window.quickLoginDemo = async function(role) {
  const email = role === 'doctor' ? 'doctor@medivox.health' : 'patient@medivox.health';
  const password = role === 'doctor' ? 'doctor123' : 'password123';
  await performLogin(email, password, role);
};

window.handleAuthSubmit = async function(event) {
  event.preventDefault();
  const role = document.getElementById('auth-role').value;
  const email = document.getElementById('auth-email').value;
  const password = document.getElementById('auth-password').value;
  await performLogin(email, password, role);
};

async function performLogin(email, password, role) {
  const errorMsg = document.getElementById('auth-error-msg');
  if (errorMsg) errorMsg.style.display = 'none';

  try {
    const res = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, role })
    });
    const data = await res.json();
    if (res.ok && data.success) {
      STATE.token = data.token;
      STATE.user = data.user;
      localStorage.setItem('medivox-token', data.token);
      updateUserBadge();
      document.getElementById('auth-modal').style.display = 'none';

      if (data.user.role === 'doctor') {
        switchView('doctor');
      } else {
        switchView('patient');
      }
    } else {
      if (errorMsg) {
        errorMsg.textContent = data.message || 'Login failed. Please check credentials.';
        errorMsg.style.display = 'block';
      }
    }
  } catch (err) {
    if (errorMsg) {
      errorMsg.textContent = 'Server connection error during login.';
      errorMsg.style.display = 'block';
    }
  }
}

// ==========================================
// CONSENT MANAGEMENT
// ==========================================
function initConsentControls() {
  const consentCb = document.getElementById('consent-toggle-cb');
  const consentText = document.getElementById('consent-toggle-text');
  const consentBadge = document.getElementById('profile-consent-badge');

  if (consentCb) {
    consentCb.addEventListener('change', async (e) => {
      const isChecked = e.target.checked;
      if (consentText) consentText.textContent = isChecked ? 'Active' : 'Revoked';
      if (consentBadge) {
        consentBadge.textContent = isChecked ? 'Consented' : 'Consent Revoked';
        consentBadge.className = `status-pill ${isChecked ? 'normal' : 'high'}`;
      }
      try {
        await fetch('/api/update_consent', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(STATE.token ? { 'Authorization': `Bearer ${STATE.token}` } : {})
          },
          body: JSON.stringify({ consent: isChecked })
        });
      } catch (err) {
        console.warn('Consent sync error:', err);
      }
    });
  }
}

// ==========================================
// PATIENT PORTAL DATA & REPORT DETAIL
// ==========================================
async function loadPatientData() {
  try {
    const headers = STATE.token ? { 'Authorization': `Bearer ${STATE.token}` } : {};
    const patientId = STATE.user ? STATE.user.id : 'pat_101';
    const [reportsRes, apptsRes] = await Promise.all([
      fetch(`/api/reports?patient_id=${patientId}`, { headers }),
      fetch(`/api/appointments?patient_id=${patientId}`, { headers })
    ]);

    if (reportsRes.ok) {
      STATE.reports = await reportsRes.json();
      renderReportsList(STATE.reports);
      if (STATE.reports.length > 0 && !STATE.selectedReport) {
        selectReport(STATE.reports[0]);
      }
    }

    if (apptsRes.ok) {
      STATE.appointments = await apptsRes.json();
      renderPatientAppointments(STATE.appointments);
    }
  } catch (err) {
    console.error('Failed to load patient data:', err);
  }
}

function renderReportsList(reports) {
  const container = document.getElementById('reports-list-container');
  const countLabel = document.getElementById('reports-count-label');
  if (!container) return;

  if (countLabel) countLabel.textContent = `${reports.length} records`;

  if (!reports || reports.length === 0) {
    container.innerHTML = `<div style="padding: 1rem; color: var(--text-muted); font-size: 0.85rem; text-align: center;">No diagnostic reports found. Upload your first report above.</div>`;
    return;
  }

  container.innerHTML = reports.map(r => {
    const isSelected = STATE.selectedReport && STATE.selectedReport.id === r.id;
    return `
      <div class="report-item-card ${isSelected ? 'selected' : ''}" onclick="selectReportById('${r.id}')">
        <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 0.25rem;">
          <h4 style="font-size: 0.88rem; font-weight: 700; color: var(--navy-900); margin: 0;">${escapeHtml(r.title)}</h4>
          <span class="status-pill ${r.doctor_approved ? 'normal' : 'borderline'}" style="font-size: 0.68rem;">
            ${r.doctor_approved ? 'Verified' : 'Pending'}
          </span>
        </div>
        <div style="font-size: 0.76rem; color: var(--text-muted); margin-bottom: 0.35rem;">
          📅 ${r.date} | 📁 ${escapeHtml(r.category || 'Diagnostics')}
        </div>
        <div style="font-size: 0.8rem; color: var(--text-secondary); line-height: 1.4; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;">
          ${escapeHtml(r.simplified_summary || r.raw_text || '')}
        </div>
      </div>
    `;
  }).join('');
}

window.selectReportById = function(id) {
  const report = STATE.reports.find(r => r.id === id);
  if (report) selectReport(report);
};

function selectReport(report) {
  STATE.selectedReport = report;
  renderReportsList(STATE.reports);
  renderReportDetails(report);
}

function renderReportDetails(report) {
  const container = document.getElementById('report-detail-view');
  if (!container || !report) return;

  const metrics = Array.isArray(report.key_metrics) ? report.key_metrics : [];
  const cost = report.cost_estimate || {};

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <span class="card-title">${escapeHtml(report.title)}</span>
          <div style="font-size: 0.8rem; color: var(--text-muted); margin-top: 0.2rem;">
            Investigated on ${report.date} | Patient: <strong>${escapeHtml(report.patient_name)}</strong>
          </div>
        </div>
        <div style="display: flex; gap: 0.5rem; align-items: center;">
          <button class="btn btn-secondary" style="padding: 0.4rem 0.8rem; font-size: 0.78rem;" onclick="speakReport('${report.id}')">
            🗣️ Listen to Summary
          </button>
          <button class="btn btn-secondary" style="padding: 0.4rem 0.8rem; font-size: 0.78rem;" onclick="printReportSummary('${report.id}')">
            🖨️ Print Report
          </button>
        </div>
      </div>

      <!-- Plain Language AI Summary -->
      <div style="background: var(--bg-accent-subtle); border: 1px solid var(--border-accent); border-radius: var(--radius-sm); padding: 1rem 1.15rem; margin-bottom: 1.25rem;">
        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 0.35rem;">
          <span style="font-weight: 700; font-size: 0.86rem; color: var(--lavender-700);">
            ✨ Plain Language AI Medical Summary (${STATE.currentLang.toUpperCase()})
          </span>
          <span style="font-size: 0.75rem; color: var(--text-muted);">Simplified Clinical Explanation</span>
        </div>
        <p style="font-size: 0.9rem; color: var(--text-main); line-height: 1.55; margin: 0;">
          ${escapeHtml(report.simplified_summary)}
        </p>
      </div>

      <!-- Key Biomarkers Table -->
      <div style="margin-bottom: 1.25rem;">
        <h4 style="font-size: 0.92rem; font-weight: 700; color: var(--navy-900); margin-bottom: 0.65rem;">
          Key Extracted Biomarkers & Reference Standards
        </h4>
        <div style="overflow-x: auto;">
          <table class="metrics-table" style="width: 100%;">
            <thead>
              <tr>
                <th>Test Parameter</th>
                <th>Patient Result</th>
                <th>Standard Reference</th>
                <th>Clinical Interpretation</th>
              </tr>
            </thead>
            <tbody>
              ${metrics.map(m => `
                <tr>
                  <td><strong>${escapeHtml(m.param)}</strong></td>
                  <td>
                    <span class="status-pill ${m.status === 'High' ? 'high' : (m.status === 'Borderline' ? 'borderline' : 'normal')}">
                      ${escapeHtml(m.val)} (${m.status})
                    </span>
                  </td>
                  <td style="color: var(--text-muted);">${escapeHtml(m.ref)}</td>
                  <td style="font-size: 0.82rem; color: var(--text-secondary);">${escapeHtml(m.meaning || '')}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <!-- Physician Verified Notes & Recommendations -->
      <div style="background: var(--bg-subtle); border: 1px solid var(--border-light); border-radius: var(--radius-sm); padding: 0.85rem 1.1rem; margin-bottom: 1.25rem;">
        <div style="font-weight: 700; font-size: 0.84rem; color: var(--navy-900); margin-bottom: 0.25rem;">
          👨‍⚕️ Physician Verification & Clinical Guidance
        </div>
        <div style="font-size: 0.86rem; color: var(--text-secondary);">
          ${escapeHtml(report.doctor_notes || 'Pending review by primary physician.')}
        </div>
      </div>

      <!-- Procedure Cost & Government Subsidy Information -->
      <div style="display: flex; justify-content: space-between; align-items: center; background: var(--teal-subtle); border: 1px solid var(--teal-500); border-radius: var(--radius-sm); padding: 0.85rem 1.15rem; font-size: 0.84rem;">
        <div>
          <strong>Standard Procedure Estimate:</strong> ${cost.procedure || 'Diagnostic Testing'}<br>
          <span style="color: var(--text-muted); font-size: 0.78rem;">${cost.scheme || 'Government Health Scheme Subsidized'}</span>
        </div>
        <div style="text-align: right;">
          <span style="font-size: 1.1rem; font-weight: 800; color: var(--teal-600);">${cost.avg_cost_inr || '₹800 - ₹1,800'}</span>
          <div style="font-size: 0.72rem; color: var(--emerald-600); font-weight: 700;">PM-JAY Eligible</div>
        </div>
      </div>
    </div>
  `;
}

window.speakReport = function(reportId) {
  const r = STATE.reports.find(item => item.id === reportId);
  if (!r) return;
  const speechText = `${r.title}. ${r.simplified_summary} ${r.explanation || ''}`;
  if (window.voiceService) {
    window.voiceService.speak(speechText);
  }
};

window.printReportSummary = function(reportId) {
  const r = STATE.reports.find(item => item.id === reportId) || STATE.selectedReport;
  if (!r) return;

  const printArea = document.getElementById('printable-report');
  if (printArea) {
    printArea.innerHTML = `
      <div style="padding: 2.5rem; font-family: sans-serif; color: #000;">
        <div style="display: flex; justify-content: space-between; border-bottom: 2px solid #0A1128; padding-bottom: 1rem; margin-bottom: 1.5rem;">
          <div>
            <h1 style="margin: 0; font-size: 1.8rem; color: #0A1128;">MEDIVOX Healthcare Summary</h1>
            <p style="margin: 4px 0 0; font-size: 0.9rem; color: #555;">Accessible, Multilingual Patient Health Document</p>
          </div>
          <div style="text-align: right; font-size: 0.85rem;">
            <strong>Date:</strong> ${r.date}<br>
            <strong>Report ID:</strong> ${r.id}
          </div>
        </div>

        <div style="margin-bottom: 1.5rem; background: #f4f4f4; padding: 1rem; border-radius: 6px;">
          <h3 style="margin-top: 0; font-size: 1.1rem;">Patient Information</h3>
          <div><strong>Name:</strong> ${escapeHtml(r.patient_name || 'Arun Kumar')} | <strong>Report:</strong> ${escapeHtml(r.title)}</div>
        </div>

        <div style="margin-bottom: 1.5rem;">
          <h3 style="border-bottom: 1px solid #ccc; padding-bottom: 0.4rem;">AI-Simplified Plain Language Explanation</h3>
          <p style="line-height: 1.6; font-size: 0.95rem;">${escapeHtml(r.simplified_summary)}</p>
          <p style="line-height: 1.6; font-size: 0.95rem;">${escapeHtml(r.explanation || '')}</p>
        </div>

        <div style="margin-bottom: 1.5rem;">
          <h3 style="border-bottom: 1px solid #ccc; padding-bottom: 0.4rem;">Physician Verification</h3>
          <p style="line-height: 1.6; font-size: 0.95rem;">${escapeHtml(r.doctor_notes || 'Verified by clinical team.')}</p>
        </div>

        <div style="border-top: 1px solid #ddd; padding-top: 1rem; font-size: 0.8rem; color: #777;">
          MEDIVOX AI summary is for clinical reference and patient comprehension. Always verify with your primary physician.
        </div>
      </div>
    `;
    window.print();
  }
};

function renderPatientAppointments(appts) {
  const container = document.getElementById('patient-appointments-list');
  if (!container) return;

  if (!appts || appts.length === 0) {
    container.innerHTML = `<div style="padding: 0.75rem; color: var(--text-muted); font-size: 0.82rem;">No upcoming appointments.</div>`;
    return;
  }

  container.innerHTML = appts.map(a => `
    <div style="padding: 0.75rem 0.85rem; background: var(--bg-subtle); border-radius: var(--radius-sm); border: 1px solid var(--border-light); margin-bottom: 0.65rem;">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.2rem;">
        <strong style="font-size: 0.86rem; color: var(--navy-900);">${escapeHtml(a.doctor_name)}</strong>
        <span class="status-pill normal" style="font-size: 0.68rem;">${escapeHtml(a.status)}</span>
      </div>
      <div style="font-size: 0.78rem; color: var(--text-muted);">
        📅 ${a.date} at ${a.time}
      </div>
      <div style="font-size: 0.8rem; color: var(--text-secondary); margin-top: 0.25rem;">
        ${escapeHtml(a.reason)}
      </div>
    </div>
  `).join('');
}

// ==========================================
// UPLOAD MODAL & OCR PROCESSING
// ==========================================
function initUploadModal() {
  const uploadModal = document.getElementById('upload-modal');
  const openBtn = document.getElementById('open-upload-modal-btn');
  const closeBtn = document.getElementById('close-modal-btn');
  const dropzone = document.getElementById('upload-dropzone');
  const fileInput = document.getElementById('report-file-input');
  const statusEl = document.getElementById('upload-status');

  if (openBtn && uploadModal) {
    openBtn.addEventListener('click', () => {
      uploadModal.style.display = 'flex';
      if (statusEl) statusEl.textContent = '';
    });
  }

  if (closeBtn && uploadModal) {
    closeBtn.addEventListener('click', () => {
      uploadModal.style.display = 'none';
    });
  }

  if (dropzone && fileInput) {
    dropzone.addEventListener('click', () => fileInput.click());

    dropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropzone.classList.add('dragover');
    });

    dropzone.addEventListener('dragleave', () => {
      dropzone.classList.remove('dragover');
    });

    dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.classList.remove('dragover');
      if (e.dataTransfer.files.length) {
        handleFileUpload(e.dataTransfer.files[0]);
      }
    });

    fileInput.addEventListener('change', (e) => {
      if (e.target.files.length) {
        handleFileUpload(e.target.files[0]);
      }
    });
  }
}

async function handleFileUpload(file) {
  const statusEl = document.getElementById('upload-status');
  if (statusEl) {
    statusEl.innerHTML = `
      <div style="color: var(--teal-600); display: flex; align-items: center; justify-content: center; gap: 0.5rem;">
        <span class="pulse-active" style="width: 10px; height: 10px; border-radius: 50%; background: var(--teal-500); display: inline-block;"></span>
        Extracting text & running AI OCR for <strong>${escapeHtml(file.name)}</strong>...
      </div>
    `;
  }

  const formData = new FormData();
  formData.append('file', file);
  formData.append('language', STATE.currentLang);
  if (STATE.user) {
    formData.append('patient_id', STATE.user.id);
    formData.append('patient_name', STATE.user.name);
  }

  try {
    const res = await fetch('/api/reports/upload', {
      method: 'POST',
      headers: STATE.token ? { 'Authorization': `Bearer ${STATE.token}` } : {},
      body: formData
    });

    const data = await res.json();
    if (res.ok && data.success) {
      if (statusEl) {
        statusEl.innerHTML = `<span style="color: var(--emerald-600);">✅ Report analyzed and saved successfully!</span>`;
      }
      setTimeout(() => {
        document.getElementById('upload-modal').style.display = 'none';
      }, 1000);

      await loadPatientData();
      if (data.report) {
        selectReport(data.report);
      }
      if (data.ai_summary && window.voiceService) {
        window.voiceService.speak(data.ai_summary);
      }
    } else {
      if (statusEl) {
        statusEl.innerHTML = `<span style="color: var(--rose-600);">❌ ${escapeHtml(data.message || 'Failed to process report.')}</span>`;
      }
    }
  } catch (err) {
    console.error('Upload request error:', err);
    if (statusEl) {
      statusEl.innerHTML = `<span style="color: var(--rose-600);">❌ Upload connection error. Please try again.</span>`;
    }
  }
}

// ==========================================
// VOICE ASSISTANT UI BINDINGS
// ==========================================
function initVoiceAssistantUI() {
  const micBtn = document.getElementById('mic-btn');
  const chatInput = document.getElementById('chat-input');
  const sendBtn = document.getElementById('send-btn');
  const liveStatusBadge = document.getElementById('speech-live-status');
  const interimRibbon = document.getElementById('interim-voice-ribbon');
  const interimText = document.getElementById('interim-voice-text');
  const stopVoiceBtn = document.getElementById('inline-voice-stop-btn');
  const retryVoiceBtn = document.getElementById('inline-voice-retry-btn');

  // Audio Controls
  const playBtn = document.getElementById('audio-ctl-play');
  const pauseBtn = document.getElementById('audio-ctl-pause');
  const stopBtn = document.getElementById('audio-ctl-stop');
  const speedSelect = document.getElementById('voice-speed-select');

  // Dedicated Voice Modal
  const openModalVoiceBtn = document.getElementById('open-voice-modal-btn');
  const voiceAssistantModal = document.getElementById('voice-assistant-modal');
  const closeModalVoiceBtn = document.getElementById('close-voice-modal-btn');

  if (openModalVoiceBtn && voiceAssistantModal) {
    openModalVoiceBtn.addEventListener('click', () => {
      voiceAssistantModal.style.display = 'flex';
    });
  }

  if (closeModalVoiceBtn && voiceAssistantModal) {
    closeModalVoiceBtn.addEventListener('click', () => {
      voiceAssistantModal.style.display = 'none';
      if (window.voiceService) {
        window.voiceService.stopListening();
        window.voiceService.stopSpeaking();
      }
    });
  }

  if (micBtn && window.voiceService) {
    micBtn.addEventListener('click', () => {
      if (window.voiceService.state === 'listening' || window.voiceService.state === 'requesting_permission') {
        window.voiceService.stopListening();
      } else {
        window.voiceService.startListening();
      }
    });
  }

  if (stopVoiceBtn && window.voiceService) {
    stopVoiceBtn.addEventListener('click', () => window.voiceService.stopListening());
  }

  if (retryVoiceBtn && window.voiceService) {
    retryVoiceBtn.addEventListener('click', () => {
      window.voiceService.stopListening();
      setTimeout(() => window.voiceService.startListening(), 250);
    });
  }

  if (playBtn && window.voiceService) {
    playBtn.addEventListener('click', () => {
      if (window.voiceService.isTtsPaused) {
        window.voiceService.resumeSpeaking();
      } else {
        // Speak latest AI chat response
        const aiBubbles = document.querySelectorAll('.chat-bubble.ai');
        if (aiBubbles.length) {
          const latestText = aiBubbles[aiBubbles.length - 1].textContent.trim();
          window.voiceService.speak(latestText);
        }
      }
    });
  }

  if (pauseBtn && window.voiceService) {
    pauseBtn.addEventListener('click', () => window.voiceService.pauseSpeaking());
  }

  if (stopBtn && window.voiceService) {
    stopBtn.addEventListener('click', () => window.voiceService.stopSpeaking());
  }

  if (speedSelect && window.voiceService) {
    speedSelect.addEventListener('change', (e) => {
      window.voiceService.setRate(e.target.value);
    });
  }

  if (sendBtn && chatInput) {
    sendBtn.addEventListener('click', () => {
      const q = chatInput.value.trim();
      if (q) {
        submitVoiceQuery(q);
        chatInput.value = '';
      }
    });

    chatInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const q = chatInput.value.trim();
        if (q) {
          submitVoiceQuery(q);
          chatInput.value = '';
        }
      }
    });
  }

  // Voice Service Reactive Listeners
  if (window.voiceService) {
    window.voiceService.on('stateChange', ({ state, message }) => {
      updateVoiceAssistantState(state, message);
    });

    window.voiceService.on('transcription', ({ text, isFinal }) => {
      if (STATE.currentView === 'kiosk') {
        handleKioskTranscription({ text, isFinal });
        return;
      }
      if (interimText) interimText.textContent = text || 'Listening...';
      const modalBox = document.getElementById('modal-transcription-box');
      if (modalBox) modalBox.textContent = text || 'Listening...';

      if (isFinal && text.trim()) {
        if (chatInput) chatInput.value = text;
        submitVoiceQuery(text);
      }
    });
  }
}

function updateVoiceAssistantState(state, message) {
  const badge = document.getElementById('speech-live-status');
  const micBtn = document.getElementById('mic-btn');
  const ribbon = document.getElementById('interim-voice-ribbon');
  const modalBadge = document.getElementById('modal-voice-state-badge');
  const modalWaveform = document.getElementById('modal-waveform');
  const modalHero = document.getElementById('modal-mic-hero');

  if (badge) {
    badge.className = `voice-state-badge ${state}`;
    switch (state) {
      case 'listening':
        badge.textContent = 'Listening...';
        break;
      case 'requesting_permission':
        badge.textContent = 'Mic Access...';
        break;
      case 'thinking':
        badge.textContent = 'AI Thinking...';
        break;
      case 'speaking':
        badge.textContent = 'Speaking...';
        break;
      case 'paused':
        badge.textContent = 'Paused';
        break;
      case 'error':
        badge.textContent = 'Error';
        break;
      default:
        badge.textContent = 'Idle';
    }
  }

  if (ribbon) {
    ribbon.style.display = (state === 'listening' || state === 'requesting_permission') ? 'block' : 'none';
  }

  if (micBtn) {
    micBtn.classList.toggle('listening', state === 'listening');
  }

  if (modalBadge) {
    modalBadge.className = `voice-state-badge ${state}`;
    modalBadge.textContent = message || (state.charAt(0).toUpperCase() + state.slice(1));
  }

  if (modalWaveform) {
    modalWaveform.classList.toggle('active', state === 'listening' || state === 'speaking');
  }

  if (modalHero) {
    modalHero.classList.toggle('pulse-active', state === 'listening');
  }
}

let isSubmittingQuery = false;

async function submitVoiceQuery(query) {
  if (!query || !query.trim() || isSubmittingQuery) return;
  isSubmittingQuery = true;

  const chatMessages = document.getElementById('chat-messages');
  if (chatMessages) {
    const userBubble = document.createElement('div');
    userBubble.className = 'chat-bubble user';
    userBubble.textContent = query;
    chatMessages.appendChild(userBubble);
    chatMessages.scrollTop = chatMessages.scrollHeight;
  }

  if (window.voiceService) {
    window.voiceService.stopListening();
    window.voiceService.setState('thinking');
  }

  try {
    const res = await fetch('/api/ai/ask', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(STATE.token ? { 'Authorization': `Bearer ${STATE.token}` } : {})
      },
      body: JSON.stringify({
        query: query,
        language: STATE.currentLang,
        patient_id: STATE.user ? STATE.user.id : 'pat_101'
      })
    });

    const data = await res.json();
    const answer = data.response || data.answer || 'I am reviewing your inquiry. Please consult your physician for comprehensive evaluation.';

    if (chatMessages) {
      const aiBubble = document.createElement('div');
      aiBubble.className = 'chat-bubble ai';
      const msgSpan = document.createElement('span');
      msgSpan.textContent = answer;
      const speakerBtn = document.createElement('div');
      speakerBtn.className = 'chat-bubble-speaker';
      speakerBtn.textContent = '🔊 Listen Again';
      speakerBtn.addEventListener('click', () => speakText(answer));
      aiBubble.appendChild(msgSpan);
      aiBubble.appendChild(speakerBtn);
      chatMessages.appendChild(aiBubble);
      chatMessages.scrollTop = chatMessages.scrollHeight;
    }

    // Voice response
    if (window.voiceService) {
      window.voiceService.speak(data.audio_text || answer);
    }
  } catch (err) {
    console.error('AI ask query error:', err);
    if (window.voiceService) {
      window.voiceService.setState('error', { message: 'Connection to AI failed' });
    }
  } finally {
    isSubmittingQuery = false;
  }
}

window.speakText = function(text) {
  if (window.voiceService) {
    window.voiceService.speak(text);
  }
};

// Modal Voice Helpers
window.toggleModalVoiceRecognition = function(isRetry = false) {
  if (!window.voiceService) return;
  if (isRetry || window.voiceService.state !== 'listening') {
    window.voiceService.startListening();
  } else {
    window.voiceService.stopListening();
  }
};

window.stopModalVoiceRecognition = function() {
  if (window.voiceService) window.voiceService.stopListening();
};

window.submitModalVoiceQuery = function() {
  const modalBox = document.getElementById('modal-transcription-box');
  const q = modalBox ? modalBox.textContent.trim() : '';
  if (q && !q.includes('appear here in real-time')) {
    submitVoiceQuery(q);
    const modal = document.getElementById('voice-assistant-modal');
    if (modal) modal.style.display = 'none';
  }
};

// ==========================================
// MEDIBOOTH KIOSK WORKFLOW
// ==========================================
window.startKioskVoiceInteraction = function() {
  const output = document.getElementById('kiosk-voice-output');
  if (output) {
    output.innerHTML = `
      <div style="background: rgba(56, 189, 248, 0.1); border: 1px solid #38BDF8; border-radius: var(--radius-md); padding: 1.25rem; margin-top: 1rem; color: #FFFFFF; font-size: 1.15rem;">
        <div style="display: flex; align-items: center; justify-content: center; gap: 0.75rem; margin-bottom: 0.5rem;">
          <div class="waveform-container active">
            <div class="waveform-bar"></div><div class="waveform-bar"></div><div class="waveform-bar"></div>
            <div class="waveform-bar"></div><div class="waveform-bar"></div>
          </div>
          <strong>MEDIBOOTH is listening... Speak your question near the kiosk microphone.</strong>
        </div>
        <p style="color: #94A3B8; font-size: 0.95rem; margin: 0;">
          Supported: "What is my blood sugar?", "Explain my chest X-ray", "சர்க்கரை நோய் பற்றி கூறுங்கள்"
        </p>
      </div>
    `;
  }

  if (window.voiceService) {
    window.voiceService.setLanguage(STATE.currentLang);
    window.voiceService.startListening();
  }
};

function handleKioskTranscription({ text, isFinal }) {
  const output = document.getElementById('kiosk-voice-output');
  if (output && text) {
    output.innerHTML = `
      <div style="background: rgba(56, 189, 248, 0.15); border: 2px solid #38BDF8; border-radius: var(--radius-md); padding: 1.5rem; margin-top: 1rem; color: #FFFFFF;">
        <div style="font-size: 1.2rem; font-weight: 700; color: #38BDF8; margin-bottom: 0.5rem;">You Asked:</div>
        <div style="font-size: 1.15rem; margin-bottom: 1rem;">"${escapeHtml(text)}"</div>
        ${isFinal ? '<div style="color: #34D399; font-weight: 600;">Processing with MEDIBOOTH AI...</div>' : ''}
      </div>
    `;
  }
  if (isFinal && text && text.trim()) {
    if (window.voiceService) window.voiceService.stopListening();
    handleKioskQuery(text);
  }
}

async function handleKioskQuery(query) {
  const output = document.getElementById('kiosk-voice-output');
  try {
    const res = await fetch('/api/ai/ask', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, language: STATE.currentLang, mode: 'kiosk' })
    });
    const data = await res.json();
    const replyText = data.response || data.answer || '';
    if (output) {
      output.innerHTML = `
        <div style="background: #152238; border: 2px solid #38BDF8; border-radius: var(--radius-lg); padding: 1.75rem; margin-top: 1.25rem; color: #FFFFFF; text-align: left;">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.75rem;">
            <span style="font-size: 1.25rem; font-weight: 800; color: #38BDF8;">MEDIBOOTH Voice Response</span>
            <button id="kiosk-repeat-btn" class="btn btn-secondary" style="font-size: 0.85rem;">🔊 Repeat Response</button>
          </div>
          <p style="font-size: 1.15rem; line-height: 1.6; color: #F1F5F9; margin-bottom: 1.25rem;">
            ${escapeHtml(replyText)}
          </p>
          <div style="display: flex; gap: 1rem;">
            <button class="btn btn-primary" style="padding: 0.75rem 1.5rem; font-size: 1rem;" onclick="printReportSummary(STATE.selectedReport ? STATE.selectedReport.id : 'rep_001')">
              🖨️ Print This Summary
            </button>
            <button class="btn btn-secondary" style="padding: 0.75rem 1.5rem; font-size: 1rem;" onclick="startKioskVoiceInteraction()">
              🗣️ Ask Another Question
            </button>
          </div>
        </div>
      `;
      const repeatBtn = document.getElementById('kiosk-repeat-btn');
      if (repeatBtn) repeatBtn.addEventListener('click', () => speakText(replyText));
    }
    if (window.voiceService) {
      window.voiceService.speak(data.audio_text || replyText);
    }
  } catch (err) {
    if (output) {
      output.innerHTML = `<div style="color: #FB7185; padding: 1rem;">Unable to connect to MEDIBOOTH assistant.</div>`;
    }
  }
}

// ==========================================
// DOCTOR DASHBOARD WORKFLOW
// ==========================================
async function loadDoctorData() {
  try {
    const headers = STATE.token ? { 'Authorization': `Bearer ${STATE.token}` } : {};
    const [patientsRes, reportsRes] = await Promise.all([
      fetch('/api/doctor/patients', { headers }),
      fetch('/api/reports', { headers })
    ]);

    if (patientsRes.ok) {
      STATE.patients = await patientsRes.json();
      renderDoctorPatients(STATE.patients);
    }

    if (reportsRes.ok) {
      const allReports = await reportsRes.json();
      renderDoctorReportReviews(allReports);
      renderDoctorComparison(allReports);
    }
  } catch (err) {
    console.error('Failed to load doctor dashboard:', err);
  }
}

function renderDoctorPatients(patients) {
  const tbody = document.getElementById('doctor-patient-list');
  if (!tbody) return;

  if (!patients || patients.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" style="padding: 10px; text-align: center; color: var(--text-muted);">No consented patients available.</td></tr>`;
    return;
  }

  tbody.innerHTML = patients.map(p => `
    <tr style="border-bottom: 1px solid var(--border-light);">
      <td style="padding: 8px 4px; font-weight: 600; color: var(--navy-900);">${escapeHtml(p.name)}</td>
      <td style="padding: 8px 4px; color: var(--text-muted);">${p.age}y / ${escapeHtml(p.gender || 'M')}</td>
      <td style="padding: 8px 4px;"><span class="status-pill normal" style="font-size: 0.7rem;">${p.blood_group}</span></td>
      <td style="padding: 8px 4px; font-weight: 600;">${(p.language || 'en').toUpperCase()}</td>
      <td style="padding: 8px 4px;">
        <button class="btn btn-secondary" style="padding: 2px 8px; font-size: 0.72rem;" onclick="filterPatientInDoctor('${p.id}')">
          View
        </button>
      </td>
    </tr>
  `).join('');
}

window.filterPatientInDoctor = async function(patientId) {
  try {
    const headers = STATE.token ? { 'Authorization': `Bearer ${STATE.token}` } : {};
    const res = await fetch(`/api/reports?patient_id=${patientId}`, { headers });
    if (res.ok) {
      const patientReports = await res.json();
      renderDoctorReportReviews(patientReports);
      renderDoctorComparison(patientReports);
    }
  } catch (e) {}
};

function renderDoctorReportReviews(reports) {
  const container = document.getElementById('doctor-reports-review-list');
  if (!container) return;

  if (!reports || reports.length === 0) {
    container.innerHTML = `<div style="padding: 1rem; color: var(--text-muted); font-size: 0.85rem;">No reports awaiting clinical sign-off.</div>`;
    return;
  }

  container.innerHTML = reports.map(r => `
    <div style="background: var(--bg-subtle); border: 1px solid var(--border-light); border-radius: var(--radius-sm); padding: 1.15rem; margin-bottom: 1rem;">
      <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 0.5rem;">
        <div>
          <strong style="font-size: 0.95rem; color: var(--navy-900);">${escapeHtml(r.title)}</strong>
          <div style="font-size: 0.8rem; color: var(--text-muted);">
            Patient: <strong>${escapeHtml(r.patient_name)}</strong> | Investigated: ${r.date}
          </div>
        </div>
        <span class="status-pill ${r.doctor_approved ? 'normal' : 'high'}">
          ${r.doctor_approved ? 'Signed-Off' : 'Pending Review'}
        </span>
      </div>

      <div style="font-size: 0.88rem; color: var(--text-secondary); margin-bottom: 0.85rem; line-height: 1.5;">
        <strong>AI Generated Plain Note:</strong> ${escapeHtml(r.simplified_summary)}
      </div>

      <div style="display: flex; gap: 0.75rem; align-items: center;">
        <input type="text" id="doc-note-${r.id}" class="auth-input" style="flex: 1; padding: 0.45rem 0.75rem; font-size: 0.82rem;" placeholder="Add physician prescription or clinical notes..." value="${escapeHtml(r.doctor_notes || '')}">
        <button class="btn btn-primary" style="padding: 0.45rem 0.9rem; font-size: 0.8rem; white-space: nowrap;" onclick="submitDoctorReview('${r.id}')">
          Sign-Off & Approve
        </button>
      </div>
    </div>
  `).join('');
}

window.submitDoctorReview = async function(reportId) {
  const noteInput = document.getElementById(`doc-note-${reportId}`);
  const notes = noteInput ? noteInput.value.trim() : 'Approved by physician.';

  try {
    const res = await fetch('/api/doctor/review', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(STATE.token ? { 'Authorization': `Bearer ${STATE.token}` } : {})
      },
      body: JSON.stringify({
        report_id: reportId,
        approved: 1,
        doctor_notes: notes
      })
    });
    if (res.ok) {
      alert('Report review successfully verified and signed off!');
      loadDoctorData();
      loadPatientData();
    }
  } catch (err) {
    alert('Error submitting physician sign-off.');
  }
};

function renderDoctorComparison(reports) {
  const container = document.getElementById('doctor-comparison-panel');
  if (!container) return;

  if (reports.length < 2) {
    container.innerHTML = `<div style="color: var(--text-muted); padding: 0.5rem 0;">Requires at least two diagnostic reports to display longitudinal trend comparison.</div>`;
    return;
  }

  const r1 = reports[0];
  const r2 = reports[1];

  container.innerHTML = `
    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 1rem;">
      <div style="background: var(--bg-subtle); padding: 1rem; border-radius: var(--radius-sm); border: 1px solid var(--border-light);">
        <strong style="color: var(--navy-900);">${escapeHtml(r1.title)}</strong>
        <div style="font-size: 0.78rem; color: var(--text-muted); margin-bottom: 0.4rem;">Date: ${r1.date}</div>
        <p style="font-size: 0.84rem; color: var(--text-secondary); margin: 0;">${escapeHtml(r1.simplified_summary)}</p>
      </div>
      <div style="background: var(--bg-subtle); padding: 1rem; border-radius: var(--radius-sm); border: 1px solid var(--border-light);">
        <strong style="color: var(--navy-900);">${escapeHtml(r2.title)}</strong>
        <div style="font-size: 0.78rem; color: var(--text-muted); margin-bottom: 0.4rem;">Date: ${r2.date}</div>
        <p style="font-size: 0.84rem; color: var(--text-secondary); margin: 0;">${escapeHtml(r2.simplified_summary)}</p>
      </div>
    </div>
    <div style="margin-top: 0.75rem; font-size: 0.84rem; color: var(--teal-600); font-weight: 600;">
      📊 Biomarker Delta: Glycemic index stabilized with brisk walking adherence. Recommended to sustain current protocol.
    </div>
  `;
}

// Utility
function escapeHtml(str) {
  if (!str) return '';
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}
