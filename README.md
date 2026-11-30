# MEDIVOX – Voice-First AI Healthcare Assistant
> **Tagline: Healthcare That Speaks Your Language.**

MEDIVOX is a full-stack, responsive, multilingual AI-powered healthcare web application designed to make medical information understandable and accessible to everyone, regardless of language, age, literacy level, or technical background.

---

## 🌟 Key Features

1. **Multilingual Voice Assistant**:
   - Web Speech API integration supporting Tamil (`ta-IN`), English (`en-IN` / `en-US`), and Hindi (`hi-IN`).
   - 7-state canonical voice management (Idle, Requesting Permission, Listening, Transcribing, Thinking, Speaking, Paused).
   - Real-time animated audio waveforms and pulsing indicators.
   - Comprehensive playback controls: Play, Pause, Resume, Stop, and dynamic speech rate adjustment.

2. **Patient Web Portal**:
   - Medical report uploads (PDF, JPG, PNG).
   - AI report summaries with audio reading in the selected regional language.
   - Simplified medical explanations and question answering.

3. **MEDIBOOTH Smart Healthcare Kiosk**:
   - High-contrast, large-touchscreen interface for hospital lobbies and pharmacies.
   - Voice-guided language selection and simplified navigation for seniors and low-literacy users.

4. **Doctor Support Dashboard**:
   - Secure patient records and medical history overview.
   - Appointment schedules and AI consultation summaries.

5. **Design System**:
   - Medical-tech aesthetic with Navy Blue, Lavender, Clean White, and subtle Teal accents.
   - Full Light / Dark mode toggle.
   - Responsive layouts across mobile, tablet, and desktop.

---

## 🚀 Getting Started

### Prerequisites
- Python 3.9+
- Modern Web Browser (Chrome, Edge, or Safari with microphone access enabled)

### Running the Application

```bash
# Clone the repository
git clone https://github.com/brindhard-svg/medivox.git
cd medivox

# Start the server
python3 server/app.py
```

The application will be live at:
`http://localhost:8080`

---

## 📂 Project Structure

```
MEDIVOX/
├── public/                 # Frontend assets
│   ├── index.html          # Unified Patient, Kiosk & Doctor interface
│   ├── css/
│   │   └── style.css       # Medical-tech design system & themes
│   └── js/
│       ├── i18n.js         # Multilingual translations (English, Tamil, Hindi)
│       ├── voice.js        # Voice recognition & speech synthesis engine
│       └── app.js          # Client UI bindings & API integration
├── server/
│   ├── app.py              # Python HTTP server & SQLite REST endpoints
│   └── medivox.db          # Embedded database
├── README.md
└── .gitignore
```

---

## 📄 License
MIT License
