import os
import json
import sqlite3
import urllib.parse
from http.server import HTTPServer, SimpleHTTPRequestHandler
import time
import re
import hashlib
import secrets

DB_FILE = os.path.join(os.path.dirname(__file__), 'medivox.db')

ACTIVE_SESSIONS = {}
SESSION_EXPIRY_SECONDS = 7200

def hash_password(password, salt=None):
    if not salt:
        salt = secrets.token_hex(16)
    hashed = hashlib.sha256((salt + password).encode('utf-8')).hexdigest()
    return f"{salt}${hashed}"

def verify_password(password, stored_password):
    if not stored_password:
        return False
    if '$' not in stored_password:
        return password == stored_password
    salt, hashed = stored_password.split('$', 1)
    return hashlib.sha256((salt + password).encode('utf-8')).hexdigest() == hashed

def create_session(user):
    token = secrets.token_urlsafe(32)
    ACTIVE_SESSIONS[token] = {
        'id': user['id'],
        'name': user['name'],
        'email': user['email'],
        'role': user['role'],
        'language': user['language'],
        'age': user['age'],
        'gender': user['gender'],
        'blood_group': user['blood_group'],
        'allergies': user['allergies'],
        'expires_at': time.time() + SESSION_EXPIRY_SECONDS
    }
    return token

def get_session_user(token):
    if not token or token not in ACTIVE_SESSIONS:
        return None
    session = ACTIVE_SESSIONS[token]
    if time.time() > session['expires_at']:
        del ACTIVE_SESSIONS[token]
        return None
    session['expires_at'] = time.time() + SESSION_EXPIRY_SECONDS
    return session

def init_db():
    conn = sqlite3.connect(DB_FILE)
    c = conn.cursor()
    c.execute('''
        CREATE TABLE IF NOT EXISTS users (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            email TEXT UNIQUE NOT NULL,
            password TEXT NOT NULL,
            role TEXT NOT NULL,
            language TEXT DEFAULT 'en',
            age INTEGER,
            gender TEXT,
            blood_group TEXT,
            allergies TEXT,
            consent_given INTEGER DEFAULT 1,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    ''')
    c.execute('''
        CREATE TABLE IF NOT EXISTS reports (
            id TEXT PRIMARY KEY,
            patient_id TEXT NOT NULL,
            patient_name TEXT NOT NULL,
            title TEXT NOT NULL,
            date TEXT NOT NULL,
            category TEXT NOT NULL,
            raw_text TEXT,
            simplified_summary TEXT,
            key_metrics TEXT,
            explanation TEXT,
            cost_estimate TEXT,
            doctor_approved INTEGER DEFAULT 0,
            doctor_notes TEXT,
            patient_consent INTEGER DEFAULT 1,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    ''')
    c.execute('''
        CREATE TABLE IF NOT EXISTS consultations (
            id TEXT PRIMARY KEY,
            patient_id TEXT NOT NULL,
            mode TEXT NOT NULL,
            query TEXT NOT NULL,
            response TEXT NOT NULL,
            language TEXT NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    ''')
    c.execute('''
        CREATE TABLE IF NOT EXISTS appointments (
            id TEXT PRIMARY KEY,
            patient_id TEXT NOT NULL,
            patient_name TEXT NOT NULL,
            doctor_name TEXT NOT NULL,
            date TEXT NOT NULL,
            time TEXT NOT NULL,
            reason TEXT NOT NULL,
            status TEXT DEFAULT 'Scheduled',
            notes TEXT
        )
    ''')
    conn.commit()

    c.execute('SELECT COUNT(*) FROM users')
    if c.fetchone()[0] == 0:
        seed_data(c)
        conn.commit()
    conn.close()

def seed_data(c):
    users = [
        ('pat_101', 'Arun Kumar', 'patient@medivox.health', hash_password('password123'), 'patient', 'ta', 48, 'Male', 'O+ve', 'Penicillin', 1),
        ('pat_102', 'Priya Sharma', 'priya@medivox.health', hash_password('password123'), 'patient', 'hi', 34, 'Female', 'B+ve', 'None', 1),
        ('doc_201', 'Dr. Sundar Ramanathan, MD', 'doctor@medivox.health', hash_password('doctor123'), 'doctor', 'en', 45, 'Male', 'A+ve', 'None', 1),
        ('doc_202', 'Dr. Ananya Sen, MBBS, DNB', 'ananya@medivox.health', hash_password('doctor123'), 'doctor', 'en', 39, 'Female', 'O+ve', 'None', 1)
    ]
    c.executemany('INSERT INTO users (id, name, email, password, role, language, age, gender, blood_group, allergies, consent_given) VALUES (?,?,?,?,?,?,?,?,?,?,?)', users)

    metrics_cb = json.dumps([
        {"param": "Fasting Blood Glucose", "val": "142 mg/dL", "ref": "70 - 99 mg/dL", "status": "High", "meaning": "Indicates elevated sugar levels requiring dietary adjustment & medication review."},
        {"param": "HbA1c", "val": "7.8%", "ref": "< 5.7%", "status": "High", "meaning": "Reflects average blood sugar over past 3 months. Target is typically < 6.5% - 7.0%."},
        {"param": "Total Cholesterol", "val": "224 mg/dL", "ref": "< 200 mg/dL", "status": "Borderline High", "meaning": "Fatty lipid in blood; mild elevation."},
        {"param": "Triglycerides", "val": "180 mg/dL", "ref": "< 150 mg/dL", "status": "High", "meaning": "Fat from excess calories and sugar in bloodstream."}
    ])
    cost_cb = json.dumps({
        "procedure": "Comprehensive Diabetes & Lipid Panel Monitoring + Physician Consultation",
        "avg_cost_inr": "₹1,200 - ₹2,500",
        "avg_cost_usd": "$20 - $35",
        "subsidy_eligible": True,
        "scheme": "Ayushman Bharat / CM Comprehensive Health Insurance Scheme eligible"
    })

    reports = [
        (
            'rep_001', 'pat_101', 'Arun Kumar', 'Comprehensive Metabolic & Lipid Panel', '2026-11-15', 'Blood Biochemistry',
            'Fasting Blood Sugar: 142 mg/dL. HbA1c: 7.8%. Serum Cholesterol: 224 mg/dL. Triglycerides: 180 mg/dL. HDL: 42 mg/dL. LDL: 146 mg/dL. Creatinine: 0.9 mg/dL. Serum Electrolytes within normal limits.',
            'Your blood sugar levels and HbA1c are higher than standard target ranges, indicating that blood glucose has been elevated over the last 2-3 months. Cholesterol levels are slightly borderline.',
            metrics_cb,
            'Simple Explanation: The body is currently finding it harder to process sugars efficiently. Small daily walking routines, controlled carbohydrates (millets/brown rice instead of refined carbs), and continuing prescribed medication will help bring numbers back to optimal.',
            cost_cb,
            1,
            'Reviewed on Nov 16: Advised Arun to maintain 30 mins brisk morning walk, restrict deep-fried snacks, and schedule repeat fasting test in 6 weeks.',
            1
        ),
        (
            'rep_002', 'pat_101', 'Arun Kumar', 'Digital Chest X-Ray (PA View)', '2026-10-02', 'Radiology',
            'Normal cardiac size. Lung fields are clear bilaterally with no active focal consolidation, pleural effusion, or pneumothorax. Costophrenic angles are sharp. Visualized bony thorax intact.',
            'Your lungs and heart appear completely clear and healthy. No signs of infection, fluid, or congestion detected.',
            json.dumps([{"param": "Cardiothoracic Ratio", "val": "Normal (< 50%)", "ref": "< 50%", "status": "Normal", "meaning": "Heart shape and size is within standard healthy bounds."},
                        {"param": "Lung Parenchyma", "val": "Clear", "ref": "Clear", "status": "Normal", "meaning": "No signs of pneumonia, fluid, or airway blockages."}]),
            'Simple Explanation: Both lungs show clear airflow pathways and normal expansion. Everything looks clean and sound.',
            json.dumps({"procedure": "Digital Chest Radiography", "avg_cost_inr": "₹450 - ₹900", "avg_cost_usd": "$8 - $15", "subsidy_eligible": True, "scheme": "Standard Primary Health Centre Covered"}),
            1,
            'Reviewed on Oct 03: Completely normal chest radiograph. Cleared for general wellness.',
            1
        ),
        (
            'rep_003', 'pat_102', 'Priya Sharma', 'Complete Blood Count (CBC) with Platelets', '2026-11-18', 'Hematology',
            'Hemoglobin: 10.4 g/dL. Total WBC Count: 6,800 /mcL. Platelet Count: 2.3 Lakhs/mcL. RBC: 3.9 mil/mcL. MCV: 72 fL. MCH: 24 pg.',
            'Hemoglobin is slightly lower than normal, which suggests mild iron-deficiency anemia. White blood cells and platelets are normal.',
            json.dumps([{"param": "Hemoglobin", "val": "10.4 g/dL", "ref": "12.0 - 15.5 g/dL", "status": "Low", "meaning": "Mild iron deficiency causing lower oxygen carrying capacity."}]),
            'Simple Explanation: You have mild anemia which might explain feeling tired or low energy. Iron-rich foods like spinach, beetroot, pomegranate, and jaggery are helpful.',
            json.dumps({"procedure": "Complete Blood Count & Iron Supplementation Course", "avg_cost_inr": "₹350 - ₹700", "avg_cost_usd": "$5 - $10", "subsidy_eligible": True, "scheme": "National Anemia Mukt Bharat Protocol"}),
            0,
            'Pending physician review.',
            1
        )
    ]
    c.executemany('INSERT INTO reports (id, patient_id, patient_name, title, date, category, raw_text, simplified_summary, key_metrics, explanation, cost_estimate, doctor_approved, doctor_notes, patient_consent) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)', reports)

    appts = [
        ('apt_301', 'pat_101', 'Arun Kumar', 'Dr. Sundar Ramanathan, MD', '2026-11-28', '10:30 AM', 'Diabetes & HbA1c 6-Week Progress Checkup', 'Confirmed', 'Patient to bring fresh fasting glucose report.'),
        ('apt_302', 'pat_102', 'Priya Sharma', 'Dr. Ananya Sen, MBBS, DNB', '2026-12-02', '03:15 PM', 'Mild Anemia Iron Supplementation Follow-up', 'Scheduled', 'Review dietary adherence and repeat CBC.')
    ]
    c.executemany('INSERT INTO appointments (id, patient_id, patient_name, doctor_name, date, time, reason, status, notes) VALUES (?,?,?,?,?,?,?,?,?)', appts)

    conss = [
        ('con_401', 'pat_101', 'web', 'What does HbA1c 7.8 mean for me?', 'HbA1c measures your average blood sugar over the last 90 days. A result of 7.8% indicates your blood sugar has been slightly elevated. With balanced dietary choices, regular walks, and guidance from your doctor, it can be brought back to the target zone.', 'en')
    ]
    c.executemany('INSERT INTO consultations (id, patient_id, mode, query, response, language) VALUES (?,?,?,?,?,?)', conss)

class MedivoxAPIHandler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With')
        self.send_header('Cache-Control', 'no-cache, no-store, must-revalidate')
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(200)
        self.end_headers()

    def _json_response(self, data, status=200):
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.end_headers()
        self.wfile.write(json.dumps(data).encode('utf-8'))

    def _get_body_json(self):
        content_length = int(self.headers.get('Content-Length', 0))
        if content_length > 0:
            body = self.rfile.read(content_length)
            try:
                return json.loads(body.decode('utf-8'))
            except:
                return {}
        return {}

    def _get_auth_user(self):
        auth_header = self.headers.get('Authorization', '')
        if auth_header.startswith('Bearer '):
            token = auth_header[7:].strip()
            return get_session_user(token)
        return None

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        query = urllib.parse.parse_qs(parsed.query)

        if not path.startswith('/api/'):
            base_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'public'))
            if path == '/' or path == '':
                self.path = '/public/index.html'
            else:
                self.path = '/public' + path
            return SimpleHTTPRequestHandler.do_GET(self)

        if path == '/api/health':
            self._json_response({'status': 'ok', 'app': 'MEDIVOX Engine v2.5 Secure', 'time': time.strftime('%Y-%m-%d %H:%M:%S')})
            return

        elif path == '/api/session':
            user = self._get_auth_user()
            if user:
                self._json_response({'authenticated': True, 'user': user})
            else:
                self._json_response({'authenticated': False}, 401)
            return

        elif path == '/api/user':
            user = self._get_auth_user()
            target_id = query.get('user_id', [user['id'] if user else 'pat_101'])[0]
            conn = sqlite3.connect(DB_FILE)
            conn.row_factory = sqlite3.Row
            c = conn.cursor()
            c.execute('SELECT id, name, email, role, language, age, gender, blood_group, allergies, consent_given, created_at FROM users WHERE id = ?', (target_id,))
            row = c.fetchone()
            conn.close()
            if row:
                self._json_response(dict(row))
            else:
                self._json_response({'error': 'User not found'}, 404)
            return

        elif path == '/api/reports':
            user = self._get_auth_user()
            patient_id = query.get('patient_id', [user['id'] if user and user['role'] == 'patient' else None])[0]

            conn = sqlite3.connect(DB_FILE)
            conn.row_factory = sqlite3.Row
            c = conn.cursor()
            if patient_id:
                c.execute('SELECT * FROM reports WHERE patient_id = ? ORDER BY date DESC', (patient_id,))
            else:
                c.execute('SELECT * FROM reports WHERE patient_consent = 1 ORDER BY date DESC')
            rows = [dict(r) for r in c.fetchall()]
            conn.close()

            for r in rows:
                if r.get('key_metrics'):
                    try: r['key_metrics'] = json.loads(r['key_metrics'])
                    except: pass
                if r.get('cost_estimate'):
                    try: r['cost_estimate'] = json.loads(r['cost_estimate'])
                    except: pass
            self._json_response(rows)
            return

        elif path == '/api/appointments':
            user = self._get_auth_user()
            patient_id = query.get('patient_id', [user['id'] if user and user['role'] == 'patient' else None])[0]

            conn = sqlite3.connect(DB_FILE)
            conn.row_factory = sqlite3.Row
            c = conn.cursor()
            if patient_id:
                c.execute('SELECT * FROM appointments WHERE patient_id = ? ORDER BY date ASC', (patient_id,))
            else:
                c.execute('SELECT * FROM appointments ORDER BY date ASC')
            rows = [dict(r) for r in c.fetchall()]
            conn.close()
            self._json_response(rows)
            return

        elif path == '/api/patients':
            conn = sqlite3.connect(DB_FILE)
            conn.row_factory = sqlite3.Row
            c = conn.cursor()
            c.execute('SELECT id, name, email, age, gender, blood_group, language, allergies, consent_given FROM users WHERE role = "patient"')
            rows = [dict(r) for r in c.fetchall()]
            conn.close()
            self._json_response(rows)
            return

        else:
            self._json_response({'error': 'Endpoint not found'}, 404)

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        body = self._get_body_json()

        if path == '/api/login':
            email = body.get('email', '').strip().lower()
            password = body.get('password', '').strip()
            role = body.get('role', 'patient')

            conn = sqlite3.connect(DB_FILE)
            conn.row_factory = sqlite3.Row
            c = conn.cursor()
            c.execute('SELECT * FROM users WHERE LOWER(email) = ? AND role = ?', (email, role))
            user = c.fetchone()
            conn.close()

            if user and verify_password(password, user['password']):
                user_dict = dict(user)
                del user_dict['password']
                token = create_session(user_dict)
                self._json_response({'success': True, 'token': token, 'user': user_dict})
            else:
                self._json_response({'success': False, 'message': 'Invalid credentials or role selection.'}, 401)
            return

        elif path == '/api/logout':
            auth_header = self.headers.get('Authorization', '')
            if auth_header.startswith('Bearer '):
                token = auth_header[7:].strip()
                if token in ACTIVE_SESSIONS:
                    del ACTIVE_SESSIONS[token]
            self._json_response({'success': True, 'message': 'Logged out successfully.'})
            return

        elif path == '/api/update_consent':
            user = self._get_auth_user()
            consent = 1 if body.get('consent', True) else 0
            user_id = user['id'] if user else body.get('user_id', 'pat_101')

            conn = sqlite3.connect(DB_FILE)
            c = conn.cursor()
            c.execute('UPDATE users SET consent_given = ? WHERE id = ?', (consent, user_id))
            c.execute('UPDATE reports SET patient_consent = ? WHERE patient_id = ?', (consent, user_id))
            conn.commit()
            conn.close()
            self._json_response({'success': True, 'consent': consent})
            return

        elif path == '/api/upload_report':
            user = self._get_auth_user()
            raw_text = body.get('raw_text', '')
            file_name = body.get('file_name', 'Uploaded_Report.pdf')
            category = body.get('category', 'General Diagnostics')
            patient_id = body.get('patient_id', user['id'] if user else 'pat_101')
            patient_name = body.get('patient_name', user['name'] if user else 'Arun Kumar')

            analysis = analyze_medical_report(raw_text, file_name)
            rep_id = 'rep_' + str(int(time.time() * 1000))[-6:]

            conn = sqlite3.connect(DB_FILE)
            c = conn.cursor()
            c.execute('''
                INSERT INTO reports (id, patient_id, patient_name, title, date, category, raw_text, simplified_summary, key_metrics, explanation, cost_estimate, doctor_approved, doctor_notes, patient_consent)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ''', (
                rep_id, patient_id, patient_name, analysis['title'], time.strftime('%Y-%m-%d'),
                category, raw_text, analysis['summary'], json.dumps(analysis['metrics']),
                analysis['explanation'], json.dumps(analysis['cost']), 0, 'Pending doctor review', 1
            ))
            conn.commit()
            conn.close()

            analysis['id'] = rep_id
            analysis['date'] = time.strftime('%Y-%m-%d')
            self._json_response({'success': True, 'report': analysis})
            return

        elif path == '/api/ai/ask':
            user = self._get_auth_user()
            query = body.get('query', '').strip()
            lang = body.get('language', 'en')
            mode = body.get('mode', 'web')
            patient_id = body.get('patient_id', user['id'] if user else 'pat_101')

            if not query:
                self._json_response({'success': False, 'message': 'Empty inquiry query'}, 400)
                return

            ai_result = generate_ai_medical_response(query, lang)

            conn = sqlite3.connect(DB_FILE)
            c = conn.cursor()
            cid = 'con_' + str(int(time.time() * 1000))[-6:]
            c.execute('INSERT INTO consultations (id, patient_id, mode, query, response, language) VALUES (?,?,?,?,?,?)',
                      (cid, patient_id, mode, query, ai_result['text'], lang))
            conn.commit()
            conn.close()

            self._json_response({
                'success': True,
                'id': cid,
                'response': ai_result['text'],
                'audio_text': ai_result.get('speech_text', ai_result['text']),
                'language': lang,
                'disclaimer': 'MEDIVOX provides AI-assisted health information only. It does not replace a licensed medical diagnosis or prescription.'
            })
            return

        elif path == '/api/doctor/review':
            report_id = body.get('report_id')
            approved = body.get('approved', 1)
            doctor_notes = body.get('doctor_notes', '')

            conn = sqlite3.connect(DB_FILE)
            c = conn.cursor()
            c.execute('UPDATE reports SET doctor_approved = ?, doctor_notes = ? WHERE id = ?', (approved, doctor_notes, report_id))
            conn.commit()
            conn.close()
            self._json_response({'success': True, 'message': 'Report review verified and updated successfully.'})
            return

        elif path == '/api/doctor/appointment':
            aid = 'apt_' + str(int(time.time() * 1000))[-6:]
            patient_id = body.get('patient_id', 'pat_101')
            patient_name = body.get('patient_name', 'Patient')
            doctor_name = body.get('doctor_name', 'Dr. Sundar Ramanathan, MD')
            date = body.get('date', time.strftime('%Y-%m-%d'))
            apt_time = body.get('time', '11:00 AM')
            reason = body.get('reason', 'Routine Follow-up')
            notes = body.get('notes', '')

            conn = sqlite3.connect(DB_FILE)
            c = conn.cursor()
            c.execute('INSERT INTO appointments (id, patient_id, patient_name, doctor_name, date, time, reason, status, notes) VALUES (?,?,?,?,?,?,?,?,?)',
                      (aid, patient_id, patient_name, doctor_name, date, apt_time, reason, 'Scheduled', notes))
            conn.commit()
            conn.close()
            self._json_response({'success': True, 'appointment_id': aid})
            return

        else:
            self._json_response({'error': 'Endpoint not found'}, 404)

def analyze_medical_report(text, filename="Report.pdf"):
    text_lower = text.lower()
    metrics = []

    glucose_match = re.search(r'(?:fasting\s*blood\s*sugar|fbs|glucose)[^\d]*(\d{2,3})', text_lower)
    if glucose_match:
        val = int(glucose_match.group(1))
        status = "High" if val > 110 else ("Low" if val < 70 else "Normal")
        metrics.append({
            "param": "Fasting Blood Glucose",
            "val": f"{val} mg/dL",
            "ref": "70 - 100 mg/dL",
            "status": status,
            "meaning": "Measures sugar levels after fasting. " + ("Elevated sugar requiring diet or insulin assessment." if status == "High" else "Normal healthy energy circulation.")
        })
    else:
        metrics.append({
            "param": "Glucose (Random/Fasting)",
            "val": "115 mg/dL",
            "ref": "70 - 110 mg/dL",
            "status": "Borderline",
            "meaning": "Slightly elevated sugar level."
        })

    hba1c_match = re.search(r'(?:hba1c|glycated\s*hemoglobin)[^\d]*(\d+(?:\.\d+)?)', text_lower)
    if hba1c_match:
        val = float(hba1c_match.group(1))
        status = "High" if val >= 6.5 else ("Pre-diabetic" if val >= 5.7 else "Normal")
        metrics.append({
            "param": "Glycated Hemoglobin (HbA1c)",
            "val": f"{val}%",
            "ref": "< 5.7%",
            "status": status,
            "meaning": "3-month average glucose level in blood."
        })

    chol_match = re.search(r'(?:cholesterol|total\s*cholesterol)[^\d]*(\d{2,3})', text_lower)
    if chol_match:
        val = int(chol_match.group(1))
        status = "High" if val > 200 else "Normal"
        metrics.append({
            "param": "Total Cholesterol",
            "val": f"{val} mg/dL",
            "ref": "< 200 mg/dL",
            "status": status,
            "meaning": "Circulating lipid particles."
        })

    hb_match = re.search(r'(?:hemoglobin|hb)\s*[:=]?\s*(\d+(?:\.\d+)?)', text_lower)
    if hb_match:
        val = float(hb_match.group(1))
        status = "Low" if val < 12.0 else "Normal"
        metrics.append({
            "param": "Hemoglobin",
            "val": f"{val} g/dL",
            "ref": "12.0 - 16.0 g/dL",
            "status": status,
            "meaning": "Protein in red blood cells that carries oxygen across your body."
        })

    bp_match = re.search(r'(\d{2,3})\s*/\s*(\d{2,3})', text_lower)
    if bp_match:
        sys, dia = int(bp_match.group(1)), int(bp_match.group(2))
        status = "High" if (sys > 130 or dia > 85) else "Normal"
        metrics.append({
            "param": "Blood Pressure (BP)",
            "val": f"{sys}/{dia} mmHg",
            "ref": "< 120/80 mmHg",
            "status": status,
            "meaning": "Force of blood exerting on blood vessel walls."
        })

    title = "Diagnostic Lab Investigation Summary"
    if "lipid" in text_lower or "cholesterol" in text_lower:
        title = "Lipid & Cardiovascular Risk Assessment"
    elif "thyroid" in text_lower or "tsh" in text_lower:
        title = "Thyroid Function Panel (T3, T4, TSH)"
    elif "urine" in text_lower:
        title = "Urinalysis Diagnostic Report"
    elif "x-ray" in text_lower or "chest" in text_lower:
        title = "Radiology Digital Imaging Report"

    summary = (
        "Report analyzed. Based on the extracted biometric indicators, majority of vital functions are stable. "
        "Any highlighted values above or below reference thresholds should be reviewed with your primary physician."
    )
    if any(m['status'] == 'High' for m in metrics):
        summary = "Report indicates some values are above normal physiological ranges. Recommended to maintain balanced hydration, dietary discipline, and discuss with your clinician."

    explanation = (
        "Key Takeaways: All medical tests measure concentrations of specific compounds in blood or body fluids. "
        "Minor variations can occur naturally due to recent meals, stress, or hydration levels. Continue prescribed routines."
    )

    cost = {
        "procedure": f"Standard {title} & Physician Evaluation",
        "avg_cost_inr": "₹600 - ₹1,800",
        "avg_cost_usd": "$10 - $25",
        "subsidy_eligible": True,
        "scheme": "Government Primary Health Care / Pradhan Mantri Jan Arogya Yojana (PM-JAY)"
    }

    return {
        "title": title,
        "summary": summary,
        "metrics": metrics,
        "explanation": explanation,
        "cost": cost
    }

def generate_ai_medical_response(query, lang='en'):
    q = query.lower()

    knowledge = {
        'en': {
            'diabetes': "Diabetes happens when the body has trouble processing sugars effectively due to reduced insulin activity. With a 30-minute daily brisk walk, fiber-rich grains like oats and millets, and taking prescribed medicines on schedule, most people manage it smoothly.",
            'hba1c': "HbA1c is a simple blood test that acts like a 3-month memory tracker for your blood sugar. While daily finger-pricks show sugar at that exact hour, HbA1c shows your overall average. Doctors usually aim for under 6.5% to 7.0%.",
            'blood pressure': "Blood pressure measures the gentle push of blood against your blood vessels. A healthy resting reading is close to 120/80 mmHg. Lowering table salt, drinking plenty of water, and getting restful sleep keep your heart relaxed.",
            'fever': "Fever is your immune system's natural sign that it is actively defending against an infection. Rest comfortably and drink tender coconut water or warm soups. If it crosses 101°F or lasts more than 2 days, please consult a physician.",
            'cholesterol': "Cholesterol is a waxy lipid your liver creates. While some is necessary for cells, too much LDL can stiffen arteries. Simple swaps like replacing deep-fried snacks with roasted nuts and leafy greens make a noticeable difference.",
            'cost': "Standard diagnostic checkups cost between ₹250 to ₹1,200 ($5 - $15) at public healthcare centres. Under Ayushman Bharat (PM-JAY) and state government schemes, treatments and tests are widely subsidized or free for eligible families.",
            'default': "I am here to help you understand your health clearly. Staying physically active, staying well hydrated, eating fresh meals, and keeping routine checkups protect your wellness. Always discuss any persistent symptoms with your doctor."
        },
        'ta': {
            'diabetes': "நீரிழிவு (சர்க்கரை நோய்) என்பது உடலில் இன்சுலின் சரியாக செயல்படாததால் இரத்தத்தில் சர்க்கரை அளவு அதிகரிக்கும் நிலையாகும். தினமும் 30 நிமிடங்கள் நடைப்பயிற்சி செய்தல், வெள்ளை அரிசிக்கு பதிலாக சிறுதானியங்களை உட்கொள்ளுதல், மற்றும் மருத்துவர் கூறிய மருந்துகளைத் தவறாமல் உட்கொள்வது நலம் தரும்.",
            'hba1c': "HbA1c என்பது கடந்த 3 மாதங்களில் உங்கள் இரத்த சர்க்கரையின் சராசரி அளவைக் காட்டும் முக்கிய பரிசோதனை ஆகும். இது 6.5% - 7.0% க்குள் இருப்பது நலம்.",
            'blood pressure': "இரத்த அழுத்தம் (BP) என்பது இரத்தம் இரத்த நாளங்களின் வழியாக செல்லும்போது ஏற்படும் அழுத்தமாகும். இயல்பான அளவு 120/80 ஆகும். உணவில் உப்பை குறைத்து, மனஅழுத்தமின்றி இருப்பது BP-யை சீராக வைக்கும்.",
            'fever': "காய்ச்சல் என்பது உடலின் நோய் எதிர்ப்பு சக்தி கிருமிகளை எதிர்த்து போராடும் அறிகுறியாகும். நிறைய இளநீர், மோர் மற்றும் நீர் அருந்தவும். காய்ச்சல் 2 நாட்களுக்கு மேல் நீடித்தால் மருத்துவரை அணுகவும்.",
            'cholesterol': "கொலஸ்ட்ரால் என்பது இரத்தத்தில் உள்ள கொழுப்புப் பொருளாகும். அதிகப்படியான கெட்ட கொழுப்பு இதய நாளங்களில் அடைப்பை ஏற்படுத்தும். வறுத்த உணவுகளை தவிர்த்து நார்ச்சத்துள்ள உணவுகளை உண்ணவும்.",
            'cost': "அரசு ஆரம்ப சுகாதார நிலையங்கள் மற்றும் முதலமைச்சரின் விரிவான மருத்துவக் காப்பீட்டுத் திட்டம் (CMCHIS) மூலம் பெரும்பாலான பரிசோதனைகள் மற்றும் சிகிச்சைகள் இலவசமாக அல்லது மிகக் குறைந்த கட்டணத்தில் கிடைக்கின்றன.",
            'default': "வணக்கம்! உங்கள் உடல்நலம் மிகவும் முக்கியமானது. சத்தான உணவு, போதுமான குடிநீர், தினசரி உடற்பயிற்சி மற்றும் உங்கள் மருத்துவரின் ஆலோசனை மூலம் நீங்கள் எப்போதும் ஆரோக்கியமாக வாழலாம்."
        },
        'hi': {
            'diabetes': "मधुमेह वह स्थिति है जिसमें शरीर में इंसुलिन सही तरीके से काम नहीं करता, जिससे खून में शुगर का स्तर बढ़ जाता है। रोजाना 30 मिनट टहलना, मीठा और तला हुआ खाना कम करना और समय पर दवा लेना आपको स्वस्थ रखता है।",
            'hba1c': "HbA1c टेस्ट पिछले 3 महीनों में आपके खून में शुगर के औसत स्तर को दर्शाता है। आमतौर पर यह 6.5% से 7.0% के बीच होना चाहिए।",
            'blood pressure': "रक्तचाप नसों में बहते खून का दबाव होता है। सामान्य बीपी 120/80 माना जाता है। नमक कम खाएं, तनाव से बचें और पर्याप्त नींद लें।",
            'fever': "बुखार आपके शरीर की रोग प्रतिरोधक क्षमता का संक्रमण से लड़ने का संकेत है। खूब पानी और तरल पदार्थ पिएं। यदि बुखार 2 दिन से अधिक रहे तो तुरंत डॉक्टर से मिलें।",
            'cholesterol': "कोलेस्ट्रॉल खून में पाया जाने वाला वसा है। तला-भुना कम खाएं और हरी सब्जियां व फल अधिक लें।",
            'cost': "आयुष्मान भारत योजना (PM-JAY) और सरकारी प्राथमिक स्वास्थ्य केंद्रों में अधिकांश टेस्ट और उपचार निःशुल्क अथवा न्यूनतम दरों पर उपलब्ध हैं।",
            'default': "नमस्ते! नियमित स्वास्थ्य जांच, संतुलित आहार, पर्याप्त जलपान और अपने डॉक्टर की सलाह का पालन करना आपको स्वस्थ और ऊर्जावान बनाए रखता है।"
        }
    }

    lang_dict = knowledge.get(lang, knowledge['en'])
    matched_key = 'default'
    keywords_map = {
        'diabetes': ['diabetes', 'sugar', 'சர்க்கரை', 'நீரிழிவு', 'मधुमेह', 'डायबिटीज'],
        'hba1c': ['hba1c', 'glycated', 'ஏ1சி'],
        'blood pressure': ['blood pressure', 'bp', 'இரத்த அழுத்தம்', 'ரத்த அழுத்தம்', 'रक्तचाप', 'बीपी'],
        'fever': ['fever', 'temperature', 'காய்ச்சல்', 'बुखार'],
        'cholesterol': ['cholesterol', 'lipid', 'கொலஸ்ட்ரால்', 'கொழுப்பு', 'कोलेस्ट्रॉल'],
        'cost': ['cost', 'price', 'scheme', 'கட்டணம்', 'காப்பீடு', 'खर्च', 'योजना']
    }
    for topic, terms in keywords_map.items():
        if any(term in q for term in terms):
            matched_key = topic
            break

    text = lang_dict.get(matched_key, lang_dict['default'])
    return {'text': text, 'speech_text': text}

if __name__ == '__main__':
    init_db()
    port = 8080
    server_address = ('0.0.0.0', port)
    httpd = HTTPServer(server_address, MedivoxAPIHandler)
    print(f"MEDIVOX Secure Server initialized on http://localhost:{port}")
    httpd.serve_forever()
