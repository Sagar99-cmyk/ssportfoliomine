"""
Generate a detailed PDF document explaining how the Sagar Singh Data Analytics
Portfolio works - architecture, features, chatbot/backend integration, and the
recent Vercel chatbot connectivity fixes.
"""
from fpdf import FPDF
from datetime import datetime


class PortfolioPDF(FPDF):
    def header(self):
        self.set_font("Helvetica", "B", 10)
        self.set_text_color(200, 30, 60)
        self.cell(0, 8, "Sagar Singh - Data Analytics & AI Portfolio", new_x="LMARGIN", new_y="NEXT", align="C")
        self.set_font("Helvetica", "", 8)
        self.set_text_color(120, 120, 120)
        self.cell(0, 6, "Full-Stack Portfolio - MySQL Backend - AI Chatbot - Admin Portal", new_x="LMARGIN", new_y="NEXT", align="C")
        self.ln(2)

    def footer(self):
        self.set_y(-15)
        self.set_font("Helvetica", "I", 7)
        self.set_text_color(140, 140, 140)
        self.cell(0, 6, "Page %d | Generated %s | ssportfoliomines.vercel.app" % (self.page_no(), datetime.now().strftime('%d %b %Y')), align="C")

    def chapter_title(self, num, title):
        self.set_font("Helvetica", "B", 14)
        self.set_text_color(200, 30, 60)
        self.ln(4)
        title = title.encode("latin-1", "replace").decode("latin-1")
        self.cell(0, 10, "%d. %s" % (num, title), new_x="LMARGIN", new_y="NEXT", align="L")
        self.set_draw_color(200, 30, 60)
        self.set_line_width(0.5)
        self.line(self.get_x(), self.get_y(), self.get_x() + 190, self.get_y())
        self.ln(4)

    def section_title(self, title):
        self.set_font("Helvetica", "B", 11)
        self.set_text_color(40, 60, 90)
        self.ln(3)
        title = title.encode("latin-1", "replace").decode("latin-1")
        self.cell(0, 7, title, new_x="LMARGIN", new_y="NEXT", align="L")
        self.ln(1)

    def body_text(self, text, size=9.5, bold=False, color=(50, 50, 50)):
        self.set_font("Helvetica", "B" if bold else "", size)
        self.set_text_color(*color)
        text = text.encode("latin-1", "replace").decode("latin-1")
        self.write(4.5 * size / 9.5, text)
        self.ln(3)

    def bullet(self, text, size=9.5):
        self.set_font("Helvetica", "", size)
        self.set_text_color(50, 50, 50)
        self.set_x(15)
        self.cell(5, 4.5, "-")
        self.set_x(20)
        text = text.encode("latin-1", "replace").decode("latin-1")
        self.write(4.5 * size / 9.5, text)
        self.ln(2)

    def numbered_step(self, num, title, text):
        self.set_font("Helvetica", "B", 9.5)
        self.set_text_color(200, 30, 60)
        self.write(5, "Step %d: %s" % (num, title))
        self.ln(3)
        self.set_font("Helvetica", "", 9.5)
        self.set_text_color(50, 50, 50)
        self.set_x(15)
        text = text.encode("latin-1", "replace").decode("latin-1")
        self.write(4.5, text)
        self.ln(4)

    def stat_box(self, label, value):
        self.set_font("Helvetica", "B", 11)
        self.set_text_color(200, 30, 60)
        self.cell(0, 7, value, new_x="LMARGIN", new_y="NEXT", align="L")
        self.set_font("Helvetica", "", 8)
        self.set_text_color(120, 120, 120)
        self.cell(0, 5, label, new_x="LMARGIN", new_y="NEXT", align="L")
        self.ln(2)


pdf = PortfolioPDF()
pdf.set_auto_page_break(auto=True, margin=15)
pdf.set_margins(15, 15, 15)
pdf.add_page()

# =====================================================================
# COVER
# =====================================================================
pdf.set_font("Helvetica", "B", 26)
pdf.set_text_color(200, 30, 60)
pdf.ln(30)
pdf.cell(0, 20, "Sagar Singh", new_x="LMARGIN", new_y="NEXT", align="C")
pdf.set_font("Helvetica", "B", 16)
pdf.set_text_color(50, 50, 50)
pdf.cell(0, 12, "Data Analytics & AI Portfolio", new_x="LMARGIN", new_y="NEXT", align="C")
pdf.set_font("Helvetica", "", 11)
pdf.set_text_color(120, 120, 120)
pdf.cell(0, 8, "Full-Stack Portfolio - MySQL Backend - AI Chatbot - Admin Portal", new_x="LMARGIN", new_y="NEXT", align="C")
pdf.ln(10)
pdf.set_draw_color(200, 30, 60)
pdf.set_line_width(1)
pdf.line(60, pdf.get_y(), 140, pdf.get_y())
pdf.ln(12)

pdf.set_font("Helvetica", "", 10)
pdf.set_text_color(80, 80, 80)
pdf.cell(0, 6, "How Things Work - Detailed System Overview", new_x="LMARGIN", new_y="NEXT", align="C")
pdf.cell(0, 6, "Architecture, Features, Chatbot Integration & Deployment", new_x="LMARGIN", new_y="NEXT", align="C")
pdf.ln(16)

pdf.set_font("Helvetica", "B", 9)
pdf.set_text_color(200, 30, 60)
pdf.cell(0, 6, "Generated: %s" % datetime.now().strftime('%d %B %Y'), new_x="LMARGIN", new_y="NEXT", align="C")
pdf.cell(0, 6, "Live Portfolio: https://ssportfoliomines.vercel.app/", new_x="LMARGIN", new_y="NEXT", align="C")
pdf.cell(0, 6, "Backend API: https://ssportfoliomine.onrender.com", new_x="LMARGIN", new_y="NEXT", align="C")
pdf.cell(0, 6, "Admin Console: Netlify (JWT-protected)", new_x="LMARGIN", new_y="NEXT", align="C")

pdf.add_page()

# =====================================================================
# 1. EXECUTIVE OVERVIEW
# =====================================================================
pdf.chapter_title(1, "Executive Overview")
pdf.body_text(
    "This portfolio is a full-stack, production-grade showcase for Sagar Singh, a Data Analytics & "
    "Business Intelligence specialist based in Bengaluru, India. It combines an interactive 3D web frontend "
    "with a decoupled Node.js/Express backend powered by MySQL, real-time notifications, multilingual AI "
    "chatbot capabilities, and a secure admin dashboard."
)
pdf.body_text("The system is designed with zero-trust security principles: no credentials are stored in "
              "version control, admin routes are JWT-protected, and all client-server communication is "
              "CORS-enabled and rate-limited.")

pdf.section_title("Key Metrics")
pdf.stat_box("$2.4M+ Analyzed Revenue", "Flagship Sales Dashboard")
pdf.stat_box("50,000+ Transactions", "Enterprise Sales Dataset")
pdf.stat_box("11+ Languages", "Multilingual AI Chatbot (TTS/STT)")
pdf.stat_box("100% Free Stack", "Vercel + Render + MySQL + Groq/Gemini")

pdf.add_page()

# =====================================================================
# 2. SYSTEM ARCHITECTURE
# =====================================================================
pdf.chapter_title(2, "System Architecture & How It Works")
pdf.body_text(
    "The portfolio follows a three-tier architecture. The client (React/Vite) runs on Vercel's Edge CDN, "
    "the API backend (Node.js/Express) runs on Render, and the admin console runs separately on Netlify."
)

pdf.section_title("Tier 1 - Client / Presentation Layer (Vercel)")
pdf.bullet("Framework: React 18 + TypeScript + Vite + Tailwind CSS")
pdf.bullet("3D visuals: Three.js WebGL particle canvas")
pdf.bullet("Animations: Framer Motion, Lenis smooth scrolling")
pdf.bullet("Chatbot: JarvisAssistant (floating widget) + AiAssistantModal (multilingual)")
pdf.bullet("API client: src/services/api.ts - resolves backend URL dynamically")
pdf.bullet("Hosting: Vercel (https://ssportfoliomines.vercel.app/)")

pdf.section_title("Tier 2 - API / Microservice Layer (Render)")
pdf.bullet("Runtime: Node.js v24 + Express.js + TypeScript")
pdf.bullet("Database: MySQL 8 (connection pooling via mysql2)")
pdf.bullet("AI: Groq (Llama 3.3), Gemini Flash, Sarvam AI (multilingual chat/TTS/STT)")
pdf.bullet("Email: Nodemailer SMTP (Gmail TLS) for contact form alerts")
pdf.bullet("Real-time: Server-Sent Events (SSE) for admin notifications")
pdf.bullet("Hosting: Render (https://ssportfoliomine.onrender.com/)")

pdf.section_title("Tier 3 - Admin Console (Netlify)")
pdf.bullet("Purpose: Manage portfolio data, view contact inbox, AI copilot")
pdf.bullet("Auth: bcrypt password hashing + JWT session tokens")
pdf.bullet("Rate limiting: 5 failed login attempts per 15 minutes")
pdf.bullet("Hosting: Netlify (dedicated admin portal)")

pdf.section_title("Data Flow (Visitor Contact)")
pdf.numbered_step(1, "Visitor submits contact form", "POST /api/contact sends name, email, subject, message to backend.")
pdf.numbered_step(2, "Backend stores message", "Message saved to MySQL via messageService.createMessage().")
pdf.numbered_step(3, "SSE alert broadcast", "Real-time Server-Sent Event pushed to all connected admin sessions.")
pdf.numbered_step(4, "Email dispatch", "Nodemailer sends HTML notification to admin Gmail inbox.")
pdf.numbered_step(5, "Admin replies", "Admin dashboard views message, replies via /api/messages/:id/reply.")

pdf.add_page()

# =====================================================================
# 3. CHATBOT (AI ASSISTANT)
# =====================================================================
pdf.chapter_title(3, "AI Chatbot - User Side & Admin Side")

pdf.section_title("3.1 User-Side Chatbot (JarvisAssistant)")
pdf.body_text(
    "A floating JARVIS robot button appears bottom-left on the public portfolio. Clicking it opens a "
    "voice-first chat modal with two modes:"
)
pdf.bullet("Voice mode: Device microphone / Web Speech API, optional Whisper transcription")
pdf.bullet("Text mode: Typed queries with quick-prompt suggestions")
pdf.bullet("Languages: English, Hindi, Bengali, Tamil, Telugu, Kannada, Marathi, Gujarati")
pdf.bullet("TTS: ElevenLabs/Gemini/Sarvam voices with browser fallback")
pdf.bullet("SSE bridge: Live admin-to-visitor messaging when Sagar is online")
pdf.body_text(
    "The chatbot calls /assistant/* endpoints (session, chat, voices, tts, transcribe, stream) on the "
    "Render backend. Responses are grounded in Sagar's profile (skills, projects, education, contact info) "
    "and use free AI inference (Groq/Gemini) with a knowledge-engine fallback for 100% uptime."
)

pdf.section_title("3.2 Admin-Side Chatbot (AI Copilot)")
pdf.body_text(
    "Inside the Admin Dashboard (Netlify), the AI Copilot tab lets administrators query portfolio data using "
    "natural language. It can perform actions like creating/updating projects, skills, education, marking "
    "messages read, and navigating tabs via structured ACTION commands."
)
pdf.bullet("Backend: /api/admin/ai/chat (SSE streaming), /api/admin/ai/voices, /api/admin/ai/tts")
pdf.bullet("Auth: JWT Bearer token required")
pdf.bullet("Context: Receives live portfolio context (project counts, unread messages, db status)")

pdf.section_title("3.3 The Connectivity Problem (Fixed)")
pdf.body_text(
    "BEFORE THE FIX: The chatbots called endpoint routes (/assistant/*, /api/admin/ai/*) that did not exist "
    "on the Render backend. Every chatbot request returned 404, so the user-side and admin-side chatbots "
    "could not connect to the server on Vercel production."
)
pdf.body_text(
    "AFTER THE FIX: The missing routes were added to backend/server.ts:"
)
pdf.bullet("/api/assistant/session, /api/assistant/chat, /api/assistant/voices")
pdf.bullet("/api/assistant/tts, /api/assistant/transcribe (GET+POST), /api/assistant/stream (SSE)")
pdf.bullet("/api/admin/ai/chat (SSE), /api/admin/ai/voices, /api/admin/ai/tts")
pdf.body_text(
    "Vercel proxy rewrites (/vercel.json and frontend/vercel.json) were also added for /assistant/* and "
    "/admin/ai/* to route through Render. The missing frontend AdminChatbot component was created so the "
    "admin build compiles. Both source trees typecheck cleanly (tsc --noEmit)."
)

pdf.add_page()

# =====================================================================
# 4. TECH STACK
# =====================================================================
pdf.chapter_title(4, "Technology Stack")

pdf.section_title("Frontend")
pdf.bullet("React 18, TypeScript, Vite 6")
pdf.bullet("Tailwind CSS 4 (glassmorphic UI)")
pdf.bullet("Three.js (WebGL 3D backgrounds)")
pdf.bullet("Framer Motion / Lenis (animations & scrolling)")
pdf.bullet("Lucide React (icons)")

pdf.section_title("Backend")
pdf.bullet("Node.js v24, Express.js, TypeScript")
pdf.bullet("MySQL 8 (mysql2 connection pool)")
pdf.bullet("Nodemailer (SMTP email alerts)")
pdf.bullet("Server-Sent Events (real-time notifications)")

pdf.section_title("AI & Voice")
pdf.bullet("Groq - Llama 3.3 70B (free inference)")
pdf.bullet("Google Gemini Flash")
pdf.bullet("Sarvam AI - multilingual chat, TTS (Bulbul), STT (Saaras)")
pdf.bullet("Browser Web Speech API (offline fallback)")

pdf.section_title("DevOps & Hosting")
pdf.bullet("Vercel - frontend Edge CDN")
pdf.bullet("Render - backend API + MySQL")
pdf.bullet("Netlify - admin console")
pdf.bullet("GitHub - source control & CI/CD")

pdf.add_page()

# =====================================================================
# 5. DATABASE
# =====================================================================
pdf.chapter_title(5, "Database Schema (MySQL)")
pdf.body_text("Normalized relational schema with foreign keys and automated migrations.")

tables = [
    ("profiles", "id, name, designation, email, phone, location, social links, stats JSON"),
    ("skills", "id, name, category, proficiency_level, tools_used, projects_count, featured"),
    ("projects", "id, title, type, category, description, thumbnail, github/demo links, case study JSON"),
    ("education", "id, degree, institution, location, period, grade, highlights JSON"),
    ("achievements", "id, title, issuer, issue_date, credential URL, badge URL"),
    ("contact_messages", "id, name, email, subject, message, company, IP, status, created_at"),
    ("contact_replies", "id, message_id, reply_content, recipient_email, status, created_at"),
    ("admin_users", "id, username, password_hash (bcrypt), email, last_login"),
    ("newsletter_subscribers", "id, email, date"),
]
pdf.set_font("Helvetica", "B", 9)
pdf.set_text_color(50, 50, 50)
pdf.cell(40, 6, "Table", border=1)
pdf.cell(150, 6, "Columns", border=1, new_x="LMARGIN", new_y="NEXT")
pdf.set_font("Helvetica", "", 8.5)
for t, cols in tables:
    pdf.cell(40, 5, t.encode("latin-1", "replace").decode("latin-1"), border=1)
    pdf.cell(150, 5, cols.encode("latin-1", "replace").decode("latin-1"), border=1, new_x="LMARGIN", new_y="NEXT")

pdf.ln(6)
pdf.body_text("Connection pooling with offline fallback data ensures the site never breaks even if MySQL is "
              "temporarily unavailable.")

pdf.add_page()

# =====================================================================
# 6. API ENDPOINTS
# =====================================================================
pdf.chapter_title(6, "Key API Endpoints")

endpoints = [
    ("GET", "/api/profile", "Public profile data"),
    ("GET", "/api/skills", "Skills list"),
    ("GET", "/api/projects", "Projects gallery"),
    ("GET", "/api/education", "Education records"),
    ("GET", "/api/achievements", "Achievements & certifications"),
    ("POST", "/api/contact", "Submit contact inquiry"),
    ("GET", "/api/messages", "Admin: list contact messages (auth)"),
    ("POST", "/api/messages/:id/reply", "Admin: reply to message (auth)"),
    ("POST", "/api/admin/login", "Admin authentication (JWT)"),
    ("GET", "/api/ai/status", "AI configuration status"),
    ("POST", "/api/assistant/chat", "User chatbot message"),
    ("GET", "/api/assistant/stream", "SSE visitor-admin bridge"),
    ("POST", "/api/admin/ai/chat", "Admin AI copilot (SSE, auth)"),
    ("GET", "/api/database/status", "MySQL health check"),
]
pdf.set_font("Helvetica", "B", 9)
pdf.set_text_color(50, 50, 50)
pdf.cell(18, 6, "Method", border=1)
pdf.cell(55, 6, "Endpoint", border=1)
pdf.cell(117, 6, "Description", border=1, new_x="LMARGIN", new_y="NEXT")
pdf.set_font("Helvetica", "", 8.5)
for m, e, d in endpoints:
    pdf.cell(18, 5, m, border=1)
    pdf.cell(55, 5, e.encode("latin-1", "replace").decode("latin-1"), border=1)
    pdf.cell(117, 5, d.encode("latin-1", "replace").decode("latin-1"), border=1, new_x="LMARGIN", new_y="NEXT")

pdf.add_page()

# =====================================================================
# 7. SECURITY
# =====================================================================
pdf.chapter_title(7, "Security & Zero-Trust Design")
pdf.bullet("No secrets in git: .env, JWT_SECRET, DB passwords excluded via .gitignore")
pdf.bullet("Only .env.example templates with placeholders are committed")
pdf.bullet("Admin auth: bcrypt password hashing + JWT Bearer tokens")
pdf.bullet("Rate limiting: 5 failed logins per 15 min IP block")
pdf.bullet("CORS: Open (*) on backend; Vercel proxy rewrites for production routing")
pdf.bullet("Isolated surfaces: Public visitors cannot access admin routes")

pdf.add_page()

# =====================================================================
# 8. DEPLOYMENT
# =====================================================================
pdf.chapter_title(8, "Deployment Architecture")

pdf.section_title("Frontend (Vercel)")
pdf.bullet("URL: https://ssportfoliomines.vercel.app/")
pdf.bullet("Build: npm run build -> dist/")
pdf.bullet("Proxy: vercel.json rewrites /api/*, /assistant/*, /admin/ai/* -> Render")

pdf.section_title("Backend (Render)")
pdf.bullet("URL: https://ssportfoliomine.onrender.com/")
pdf.bullet("Build: npm install -> npm start")
pdf.bullet("Health check: GET /api/health")
pdf.bullet("Env: NODE_ENV=production, MySQL credentials, AI keys, SMTP")

pdf.section_title("Admin Console (Netlify)")
pdf.bullet("Dedicated admin portal at /admin")
pdf.bullet("VITE_IS_ADMIN=true flag activates admin mode")
pdf.bullet("JWT-protected routes")

pdf.add_page()

# =====================================================================
# 9. RECENT FIXES SUMMARY
# =====================================================================
pdf.chapter_title(9, "Recent Fixes - Chatbot Backend Connectivity")
pdf.body_text(
    "Commit 78a1da8 (pushed to GitHub main, auto-deploys to Vercel) resolved the chatbot connection issues:"
)
pdf.bullet("Added /api/assistant/* routes so the user-side JARVIS chatbot connects")
pdf.bullet("Added /api/admin/ai/* routes so the admin AI copilot connects")
pdf.bullet("Added Vercel proxy rewrites for /assistant/* and /admin/ai/*")
pdf.bullet("Created missing frontend AdminChatbot component (build was broken)")
pdf.bullet("Removed dead localhost links from AiAssistantModal (production-safe)")
pdf.bullet("Verified: tsc --noEmit passes for backend, frontend, and root src trees")

pdf.ln(8)
pdf.set_font("Helvetica", "B", 10)
pdf.set_text_color(200, 30, 60)
pdf.cell(0, 8, "End of Document", new_x="LMARGIN", new_y="NEXT", align="C")
pdf.set_font("Helvetica", "", 8)
pdf.set_text_color(120, 120, 120)
pdf.cell(0, 6, "Sagar Singh - Data Analytics & AI Portfolio | ssportfoliomines.vercel.app", new_x="LMARGIN", new_y="NEXT", align="C")

output_path = "C:\\Users\\sirro\\Downloads\\sagar-singh---data-analytics-portfolio-&-admin\\Sagar_Singh_Portfolio_Overview.pdf"
pdf.output(output_path)
print("PDF generated: %s" % output_path)
