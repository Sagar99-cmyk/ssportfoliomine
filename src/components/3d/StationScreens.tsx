import React, { useState } from 'react';
import {
  X,
  ExternalLink,
  Github,
  Linkedin,
  Mail,
  MapPin,
  Download,
  ChevronLeft,
  ChevronRight,
  Send,
  GraduationCap,
  Award,
  BookOpen,
  Code2,
  Database,
  BarChart3,
  FileSpreadsheet,
  Wifi,
  BatteryCharging,
  CheckCircle2,
  User,
} from 'lucide-react';
import { Profile, Skill, Project, Education, Achievement } from '../../types';
import { resolveImageUrl, api } from '../../services/api';
import { OfficeInteractableId } from './interactionSystem';

interface StationScreensProps {
  activeObject: Exclude<OfficeInteractableId, 'lamp'> | null;
  profile: Profile;
  skills: Skill[];
  projects: Project[];
  education: Education[];
  achievements: Achievement[];
  bookSpread: number;
  onFlipBook: (dir: 'next' | 'prev') => void;
  onClose: () => void;
}

export const StationScreens: React.FC<StationScreensProps> = ({
  activeObject,
  profile,
  skills,
  projects,
  education,
  achievements,
  bookSpread,
  onFlipBook,
  onClose,
}) => {
  const [selectedProjectIdx, setSelectedProjectIdx] = useState(0);
  const [phoneTab, setPhoneTab] = useState<'contacts' | 'message'>('contacts');
  const [monitorTab, setMonitorTab] = useState<'powerbi' | 'sql' | 'python' | 'excel'>('powerbi');
  const [shelfTab, setShelfTab] = useState<'books' | 'certs'>('books');
  const [selectedEduIdx, setSelectedEduIdx] = useState(0);
  const [selectedAchIdx, setSelectedAchIdx] = useState(0);
  const [bookReaderZoom, setBookReaderZoom] = useState(true);

  const [msgForm, setMsgForm] = useState({ name: '', email: '', subject: '', message: '' });
  const [msgStatus, setMsgStatus] = useState<string>('');
  const [sendingMsg, setSendingMsg] = useState(false);

  if (!activeObject) return null;

  const activeProject = projects[selectedProjectIdx] || projects[0];

  const handleSendPhoneMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!msgForm.name || !msgForm.email || !msgForm.message) return;
    setSendingMsg(true);
    setMsgStatus('');
    try {
      await api.sendMessage({
        name: msgForm.name,
        email: msgForm.email,
        subject: msgForm.subject || '3D Office Inquiry',
        message: msgForm.message,
      });
      setMsgStatus('Message sent successfully!');
      setMsgForm({ name: '', email: '', subject: '', message: '' });
    } catch {
      setMsgStatus('Could not reach server right now — try Email link directly.');
    } finally {
      setSendingMsg(false);
    }
  };

  const handleDownloadResumePdf = () => {
    api.trackResumeDownload().catch(() => {});
    const link = document.createElement('a');
    link.href = '/api/resume/download-file';
    link.download = 'Sagar_Singh_Resume.pdf';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // ===========================================================================
  // 1. LAPTOP PROJECT SHOWCASE SCREEN
  // ===========================================================================
  if (activeObject === 'laptop') {
    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-6 bg-black/50 backdrop-blur-[3px]">
        <div className="w-full max-w-5xl max-h-[88vh] flex flex-col rounded-2xl bg-[#11141c] border-[6px] border-[#262a34] shadow-[0_25px_70px_rgba(0,0,0,0.85)] overflow-hidden text-stone-100">
          {/* Laptop Top OS Bar */}
          <div className="flex items-center justify-between px-4 py-2.5 bg-[#191d28] border-b border-white/10">
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-full bg-rose-500 cursor-pointer" onClick={onClose} title="Close Laptop" />
              <span className="w-3 h-3 rounded-full bg-amber-400" />
              <span className="w-3 h-3 rounded-full bg-emerald-500" />
              <span className="ml-3 text-xs font-mono text-stone-400">
                sagar-workstation — Projects Showcase ({projects.length})
              </span>
            </div>
            <button
              onClick={onClose}
              className="px-3 py-1 rounded-lg bg-white/5 hover:bg-white/15 text-xs font-mono text-stone-300 flex items-center gap-1.5 cursor-pointer"
            >
              <span>Close Laptop [ESC]</span>
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12">
            {/* Project Explorer Sidebar */}
            <aside className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-white/10 p-3 sm:p-4 space-y-2 bg-[#0d1017]">
              <p className="text-[11px] font-mono uppercase tracking-wider text-stone-500 px-2 pb-1">
                Portfolio Projects
              </p>
              {projects.map((p, idx) => (
                <button
                  key={p.id}
                  onClick={() => setSelectedProjectIdx(idx)}
                  className={`w-full text-left p-3 rounded-xl border transition-all cursor-pointer ${
                    idx === selectedProjectIdx
                      ? 'bg-rose-500/15 border-rose-500/60 text-white'
                      : 'bg-white/[0.02] border-transparent hover:bg-white/[0.05] text-stone-400 hover:text-stone-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold line-clamp-1">{p.title}</span>
                  </div>
                  <span className="text-[10px] font-mono text-stone-500">{p.category}</span>
                </button>
              ))}
            </aside>

            {/* Main Project Details View */}
            {activeProject && (
              <main className="lg:col-span-8 p-5 sm:p-6 space-y-5 overflow-y-auto">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-md text-[10px] font-mono uppercase bg-rose-500/20 text-rose-300 border border-rose-500/30">
                      {activeProject.category}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-md text-[10px] font-mono bg-white/5 text-stone-400">
                      {activeProject.difficulty}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => setSelectedProjectIdx((i) => (i - 1 + projects.length) % projects.length)}
                      className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 cursor-pointer"
                      title="Previous Project"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => setSelectedProjectIdx((i) => (i + 1) % projects.length)}
                      className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 cursor-pointer"
                      title="Next Project"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <h3 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                  {activeProject.title}
                </h3>

                {/* Real Screenshot */}
                <div className="rounded-xl overflow-hidden border border-white/10 bg-black/50 aspect-video max-h-64 w-full">
                  <img
                    src={resolveImageUrl(activeProject.thumbnailUrl)}
                    alt={activeProject.title}
                    className="w-full h-full object-cover"
                    onError={(e) => {
                      (e.target as HTMLImageElement).src = '/projects/sales-dashboard.png';
                    }}
                  />
                </div>

                <p className="text-xs sm:text-sm text-stone-300 leading-relaxed">
                  {activeProject.shortDescription}
                </p>

                {/* Key Findings from Case Study if available */}
                {activeProject.caseStudy?.keyFindings && activeProject.caseStudy.keyFindings.length > 0 && (
                  <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-1.5">
                    <p className="text-[11px] font-mono uppercase text-amber-400 font-semibold">
                      Key Analytical Findings
                    </p>
                    <ul className="space-y-1">
                      {activeProject.caseStudy.keyFindings.slice(0, 3).map((kf, i) => (
                        <li key={i} className="text-xs text-stone-300 flex items-start gap-2">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                          <span>{kf}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Technologies */}
                <div className="flex flex-wrap gap-1.5">
                  {(activeProject.technologies || []).map((t) => (
                    <span
                      key={t}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-mono bg-stone-800 text-stone-200 border border-white/5"
                    >
                      {t}
                    </span>
                  ))}
                </div>

                {/* Action Links */}
                <div className="flex flex-wrap gap-3 pt-2 border-t border-white/10">
                  {activeProject.githubUrl && (
                    <a
                      href={activeProject.githubUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-4 py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 border border-white/10 text-white text-xs font-semibold flex items-center gap-2 transition-all"
                    >
                      <Github className="w-4 h-4" />
                      <span>GitHub Repository</span>
                    </a>
                  )}
                  {activeProject.liveDemoUrl && (
                    <a
                      href={activeProject.liveDemoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold flex items-center gap-2 transition-all"
                    >
                      <ExternalLink className="w-4 h-4" />
                      <span>Live Demo</span>
                    </a>
                  )}
                </div>
              </main>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ===========================================================================
  // 2. SMARTPHONE CONTACT INTERFACE
  // ===========================================================================
  if (activeObject === 'phone') {
    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px]">
        <div className="w-full max-w-[360px] rounded-[2.6rem] bg-[#161922] p-3 border-[4px] border-stone-700 shadow-[0_25px_75px_rgba(0,0,0,0.9)] text-stone-100">
          <div className="rounded-[2.1rem] bg-[#0b0e15] overflow-hidden border border-white/10 flex flex-col max-h-[82vh]">
            {/* Phone Notch & Status Bar */}
            <div className="px-5 pt-3 pb-2 flex items-center justify-between text-[10px] font-mono text-stone-400">
              <span>9:41</span>
              <div className="w-20 h-4 rounded-full bg-black border border-white/10" />
              <div className="flex items-center gap-1.5">
                <Wifi className="w-3 h-3" />
                <BatteryCharging className="w-3.5 h-3.5 text-emerald-400" />
              </div>
            </div>

            {/* Header */}
            <div className="px-5 py-3 flex items-center justify-between border-b border-white/10">
              <div className="flex items-center gap-2.5">
                <img
                  src="/profile-transparent-open.png"
                  alt={profile.name}
                  className="w-10 h-10 rounded-full object-cover bg-stone-800 border border-rose-500/40"
                />
                <div>
                  <h3 className="text-sm font-bold text-white leading-tight">{profile.name}</h3>
                  <p className="text-[10px] text-emerald-400 font-mono">Available for Opportunities</p>
                </div>
              </div>
              <button
                onClick={onClose}
                className="p-1.5 rounded-full bg-white/5 hover:bg-white/15 text-stone-300 cursor-pointer"
                title="Put Phone Down"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Mode Switcher */}
            <div className="grid grid-cols-2 gap-1 p-2 bg-black/30 border-b border-white/5">
              <button
                onClick={() => setPhoneTab('contacts')}
                className={`py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
                  phoneTab === 'contacts' ? 'bg-rose-600 text-white' : 'text-stone-400 hover:text-white'
                }`}
              >
                Professional Links
              </button>
              <button
                onClick={() => setPhoneTab('message')}
                className={`py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
                  phoneTab === 'message' ? 'bg-rose-600 text-white' : 'text-stone-400 hover:text-white'
                }`}
              >
                Send Message
              </button>
            </div>

            <div className="p-4 space-y-2.5 overflow-y-auto">
              {phoneTab === 'contacts' ? (
                <>
                  {profile.email && (
                    <a
                      href={`mailto:${profile.email}`}
                      className="flex items-center justify-between p-3 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 transition-all"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="p-2 rounded-xl bg-rose-500/15 text-rose-400">
                          <Mail className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-[10px] font-mono text-stone-400 uppercase">Email</p>
                          <p className="text-xs font-semibold text-white truncate">{profile.email}</p>
                        </div>
                      </div>
                      <ExternalLink className="w-3.5 h-3.5 text-stone-500 shrink-0" />
                    </a>
                  )}

                  {profile.linkedinUrl && (
                    <a
                      href={profile.linkedinUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between p-3 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 transition-all"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="p-2 rounded-xl bg-sky-500/15 text-sky-400">
                          <Linkedin className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-[10px] font-mono text-stone-400 uppercase">LinkedIn</p>
                          <p className="text-xs font-semibold text-white truncate">linkedin.com/in/sagarsingh2005</p>
                        </div>
                      </div>
                      <ExternalLink className="w-3.5 h-3.5 text-stone-500 shrink-0" />
                    </a>
                  )}

                  {profile.githubUrl && (
                    <a
                      href={profile.githubUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between p-3 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 transition-all"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="p-2 rounded-xl bg-amber-500/15 text-amber-400">
                          <Github className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-[10px] font-mono text-stone-400 uppercase">GitHub</p>
                          <p className="text-xs font-semibold text-white truncate">github.com/Sagar99-cmyk</p>
                        </div>
                      </div>
                      <ExternalLink className="w-3.5 h-3.5 text-stone-500 shrink-0" />
                    </a>
                  )}

                  {profile.kaggleUrl && (
                    <a
                      href={profile.kaggleUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between p-3 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 transition-all"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="p-2 rounded-xl bg-cyan-500/15 text-cyan-400">
                          <BarChart3 className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-[10px] font-mono text-stone-400 uppercase">Kaggle</p>
                          <p className="text-xs font-semibold text-white truncate">Data Analytics Profile</p>
                        </div>
                      </div>
                      <ExternalLink className="w-3.5 h-3.5 text-stone-500 shrink-0" />
                    </a>
                  )}

                  <div className="flex items-center gap-3 p-3 rounded-2xl bg-white/[0.02] border border-white/5">
                    <div className="p-2 rounded-xl bg-emerald-500/15 text-emerald-400">
                      <MapPin className="w-4 h-4" />
                    </div>
                    <div>
                      <p className="text-[10px] font-mono text-stone-400 uppercase">Base Location</p>
                      <p className="text-xs font-semibold text-white">{profile.location}</p>
                    </div>
                  </div>
                </>
              ) : (
                <form onSubmit={handleSendPhoneMessage} className="space-y-2.5">
                  <input
                    type="text"
                    required
                    placeholder="Your Name"
                    value={msgForm.name}
                    onChange={(e) => setMsgForm({ ...msgForm, name: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-stone-900 border border-white/10 text-xs text-white focus:border-rose-500 focus:outline-none"
                  />
                  <input
                    type="email"
                    required
                    placeholder="Your Email"
                    value={msgForm.email}
                    onChange={(e) => setMsgForm({ ...msgForm, email: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-stone-900 border border-white/10 text-xs text-white focus:border-rose-500 focus:outline-none"
                  />
                  <textarea
                    required
                    rows={3}
                    placeholder="Quick note for Sagar..."
                    value={msgForm.message}
                    onChange={(e) => setMsgForm({ ...msgForm, message: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-stone-900 border border-white/10 text-xs text-white focus:border-rose-500 focus:outline-none resize-none"
                  />
                  <button
                    type="submit"
                    disabled={sendingMsg}
                    className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{sendingMsg ? 'Sending...' : 'Send Message'}</span>
                  </button>
                  {msgStatus && <p className="text-[11px] font-mono text-center text-emerald-400">{msgStatus}</p>}
                </form>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ===========================================================================
  // 3. PHYSICAL RESUME BOOK VIEW & CONTROLS
  // ===========================================================================
  if (activeObject === 'resume') {
    return (
      <div className="fixed inset-0 z-40 flex flex-col justify-between p-4 sm:p-6 pointer-events-none">
        {/* Top Action Bar */}
        <div className="flex items-center justify-between max-w-5xl w-full mx-auto pointer-events-auto">
          <button
            onClick={() => setBookReaderZoom((z) => !z)}
            className="px-4 py-2 rounded-xl bg-stone-900/90 hover:bg-stone-800 border border-white/15 text-xs font-mono text-stone-200 cursor-pointer shadow-lg"
          >
            {bookReaderZoom ? 'Inspect 3D Book Only' : 'Show Full Reader View'}
          </button>

          <div className="flex items-center gap-2">
            <button
              onClick={handleDownloadResumePdf}
              className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold flex items-center gap-2 cursor-pointer shadow-lg"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Resume PDF</span>
            </button>
            <button
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl bg-stone-900/90 hover:bg-stone-800 border border-white/15 text-xs font-mono text-stone-200 flex items-center gap-1.5 cursor-pointer shadow-lg"
            >
              <span>Close Book</span>
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Clean High-Resolution Synchronized Resume Paper Spread (Toggleable so visitor sees both 3D page flip AND sharp readable CV) */}
        {bookReaderZoom && (
          <div className="pointer-events-auto max-w-4xl w-full mx-auto my-auto rounded-2xl bg-[#faf6ee] text-stone-900 shadow-[0_25px_80px_rgba(0,0,0,0.85)] border border-[#d6cebf] overflow-hidden grid grid-cols-1 md:grid-cols-2 max-h-[68vh]">
            {bookSpread === 0 ? (
              <>
                {/* Left Page: Summary & Contact */}
                <div className="p-6 sm:p-8 border-b md:border-b-0 md:border-r border-[#e4dccb] overflow-y-auto space-y-4">
                  <div className="border-b-2 border-rose-700 pb-3">
                    <h3 className="text-2xl font-serif font-bold text-stone-900">{profile.name}</h3>
                    <p className="text-xs font-mono font-semibold text-rose-700 mt-0.5">{profile.designation}</p>
                    <p className="text-[11px] font-mono text-stone-600 mt-1">
                      {profile.email} · {profile.location}
                    </p>
                  </div>
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-stone-800 mb-1.5">
                      Professional Summary
                    </h4>
                    <p className="text-xs leading-relaxed text-stone-700">
                      {profile.aboutBio || profile.intro}
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-2">
                    <div className="p-2.5 rounded-lg bg-stone-100 border border-stone-200">
                      <span className="block text-sm font-bold text-rose-700">{profile.stats?.rowsProcessed || '150K+'}</span>
                      <span className="text-[10px] font-mono text-stone-600">Rows Analyzed</span>
                    </div>
                    <div className="p-2.5 rounded-lg bg-stone-100 border border-stone-200">
                      <span className="block text-sm font-bold text-rose-700">{profile.stats?.forecastAccuracy || '98.5%'}</span>
                      <span className="text-[10px] font-mono text-stone-600">Accuracy</span>
                    </div>
                  </div>
                  <p className="text-[10px] font-mono text-stone-400 pt-2">Page 1 of 4</p>
                </div>

                {/* Right Page: Technical Skills & Education */}
                <div className="p-6 sm:p-8 overflow-y-auto space-y-4">
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-stone-800 border-b border-stone-300 pb-1 mb-2">
                      Technical Skills
                    </h4>
                    <div className="space-y-1.5">
                      {skills.slice(0, 6).map((s) => (
                        <div key={s.id} className="text-xs">
                          <span className="font-bold text-stone-900">{s.name}</span>{' '}
                          <span className="text-rose-700 font-mono text-[10px]">({s.proficiencyLevel})</span>
                          <p className="text-[11px] text-stone-600">{(s.toolsUsed || []).join(', ')}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-stone-800 border-b border-stone-300 pb-1 mb-2">
                      Education
                    </h4>
                    <div className="space-y-2">
                      {education.map((edu) => (
                        <div key={edu.id} className="text-xs">
                          <div className="flex justify-between font-bold text-stone-900">
                            <span>{edu.degree}</span>
                            <span className="font-mono text-[10px] text-stone-500">{edu.period}</span>
                          </div>
                          <p className="text-[11px] text-stone-600">{edu.institution} · {edu.gradeGpa}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                  <p className="text-[10px] font-mono text-stone-400">Page 2 of 4</p>
                </div>
              </>
            ) : (
              <>
                {/* Left Page 3: Projects */}
                <div className="p-6 sm:p-8 border-b md:border-b-0 md:border-r border-[#e4dccb] overflow-y-auto space-y-3">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-rose-700 border-b border-stone-300 pb-1">
                    Key Projects & Case Studies
                  </h4>
                  {projects.slice(0, 4).map((p) => (
                    <div key={p.id} className="space-y-0.5 pb-2 border-b border-stone-200/70 last:border-b-0">
                      <h5 className="text-xs font-bold text-stone-900">{p.title}</h5>
                      <p className="text-[11px] text-stone-700 leading-snug">{p.shortDescription}</p>
                      <p className="text-[10px] font-mono text-stone-500">
                        Tools: {(p.technologies || []).join(' · ')}
                      </p>
                    </div>
                  ))}
                  <p className="text-[10px] font-mono text-stone-400">Page 3 of 4</p>
                </div>

                {/* Right Page 4: Certifications & Achievements */}
                <div className="p-6 sm:p-8 overflow-y-auto space-y-3">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-rose-700 border-b border-stone-300 pb-1">
                    Certifications & Achievements
                  </h4>
                  {achievements.map((a) => (
                    <div key={a.id} className="space-y-0.5 pb-2 border-b border-stone-200/70 last:border-b-0">
                      <div className="flex justify-between items-start gap-2">
                        <h5 className="text-xs font-bold text-stone-900">{a.title}</h5>
                        <span className="text-[10px] font-mono text-stone-500">{a.issueDate}</span>
                      </div>
                      <p className="text-[10px] font-mono text-rose-700">{a.issuer}</p>
                      {a.description && <p className="text-[11px] text-stone-700 leading-snug">{a.description}</p>}
                    </div>
                  ))}
                  <p className="text-[10px] font-mono text-stone-400">Page 4 of 4</p>
                </div>
              </>
            )}
          </div>
        )}

        {/* Bottom Page Turn Bar */}
        <div className="flex items-center justify-center gap-3 pointer-events-auto">
          <button
            onClick={() => onFlipBook('prev')}
            disabled={bookSpread === 0}
            className="px-4 py-2 rounded-xl bg-stone-900/90 hover:bg-stone-800 border border-white/15 text-xs font-semibold text-white flex items-center gap-1.5 disabled:opacity-40 cursor-pointer shadow-lg"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Previous Page</span>
          </button>
          <span className="px-3 py-1.5 rounded-xl bg-stone-900/80 border border-white/10 text-xs font-mono text-amber-300">
            Spread {bookSpread + 1} / 2
          </span>
          <button
            onClick={() => onFlipBook('next')}
            disabled={bookSpread === 1}
            className="px-4 py-2 rounded-xl bg-stone-900/90 hover:bg-stone-800 border border-white/15 text-xs font-semibold text-white flex items-center gap-1.5 disabled:opacity-40 cursor-pointer shadow-lg"
          >
            <span>Next Page</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  // ===========================================================================
  // 4. DUAL-MONITOR ANALYTICS WORKSTATION
  // ===========================================================================
  if (activeObject === 'monitors') {
    const biProjects = projects.filter((p) =>
      p.category.toLowerCase().includes('bi') ||
      p.technologies.some((t) => /power\s*bi|excel|tableau/i.test(t))
    );
    const biProj = biProjects[0] || projects[0];

    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-6 bg-black/55 backdrop-blur-[3px]">
        <div className="w-full max-w-5xl max-h-[88vh] flex flex-col rounded-2xl bg-[#0e121b] border-2 border-stone-700 shadow-2xl overflow-hidden text-stone-100">
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10 bg-[#141926]">
            <div className="flex items-center gap-2.5">
              <BarChart3 className="w-5 h-5 text-sky-400" />
              <h3 className="text-sm sm:text-base font-bold text-white">
                Analytics Workstation · BI, SQL, Python & Excel
              </h3>
            </div>
            <button
              onClick={onClose}
              className="px-3 py-1 rounded-lg bg-white/5 hover:bg-white/15 text-xs font-mono text-stone-300 flex items-center gap-1 cursor-pointer"
            >
              <span>Power Down</span>
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex flex-wrap gap-2 px-5 py-3 bg-[#0a0d14] border-b border-white/10">
            {[
              { id: 'powerbi', label: 'Power BI Dashboards', icon: BarChart3 },
              { id: 'sql', label: 'MySQL Star Schema Queries', icon: Database },
              { id: 'python', label: 'Python Pandas Analytics', icon: Code2 },
              { id: 'excel', label: 'Excel Financial Models', icon: FileSpreadsheet },
            ].map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  onClick={() => setMonitorTab(t.id as typeof monitorTab)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-mono flex items-center gap-2 cursor-pointer transition-all ${
                    monitorTab === t.id
                      ? 'bg-sky-600 text-white'
                      : 'bg-white/5 text-stone-400 hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          <div className="p-5 sm:p-6 overflow-y-auto space-y-5">
            {monitorTab === 'powerbi' && biProj && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-center">
                <img
                  src={resolveImageUrl(biProj.thumbnailUrl)}
                  alt={biProj.title}
                  className="rounded-xl border border-white/10 w-full object-cover max-h-64"
                />
                <div className="space-y-3">
                  <h4 className="text-lg font-bold text-white">{biProj.title}</h4>
                  <p className="text-xs text-stone-300 leading-relaxed">{biProj.shortDescription}</p>
                  <div className="space-y-1">
                    {skills
                      .filter((s) => s.category.toLowerCase().includes('bi') || s.name.toLowerCase().includes('power'))
                      .map((s) => (
                        <p key={s.id} className="text-[11px] font-mono text-sky-300">
                          • {s.name}: {(s.toolsUsed || []).join(', ')}
                        </p>
                      ))}
                  </div>
                </div>
              </div>
            )}

            {monitorTab === 'sql' && (
              <div className="space-y-4">
                <p className="text-xs text-stone-300">
                  Dimensional Star Schema SQL analytics across transactional datasets (`Fact_Sales`, `Dim_Customer`, `Dim_Product`, `Dim_Region`):
                </p>
                <pre className="p-4 rounded-xl bg-black/70 border border-sky-500/20 text-xs font-mono text-sky-200 overflow-x-auto leading-relaxed">
{`-- YoY Regional Sales & Margin Cohort Analysis (MySQL)
SELECT
  r.region_name,
  YEAR(f.order_date) AS fiscal_year,
  COUNT(DISTINCT f.order_id) AS total_orders,
  ROUND(SUM(f.net_revenue), 2) AS gross_revenue,
  ROUND(AVG(f.profit_margin_pct), 2) AS avg_margin_pct
FROM fact_sales f
JOIN dim_region r ON f.region_id = r.region_id
GROUP BY r.region_name, YEAR(f.order_date)
ORDER BY gross_revenue DESC;`}
                </pre>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {skills.filter((s) => s.category.toLowerCase().includes('database')).map((s) => (
                    <div key={s.id} className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10">
                      <h5 className="text-xs font-bold text-white">{s.name} ({s.proficiencyLevel})</h5>
                      <p className="text-[11px] text-stone-400 mt-1">{s.description}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {monitorTab === 'python' && (
              <div className="space-y-4">
                <p className="text-xs text-stone-300">
                  Automated EDA & duplicate deduplication workflows using Python (`Pandas`, `NumPy`, `Matplotlib`):
                </p>
                <pre className="p-4 rounded-xl bg-black/70 border border-emerald-500/20 text-xs font-mono text-emerald-200 overflow-x-auto leading-relaxed">
{`import pandas as pd

df = pd.read_csv("transactional_sales_50k.csv", parse_dates=["order_date"])
df = df.drop_duplicates(subset=["order_id"]).fillna({"postal_code": "000000"})

cohort = df.groupby("customer_segment").agg(
    orders=("order_id", "count"),
    total_revenue=("net_sales", "sum")
).sort_values("total_revenue", ascending=False)`}
                </pre>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {skills.filter((s) => s.category.toLowerCase().includes('program')).map((s) => (
                    <div key={s.id} className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10">
                      <h5 className="text-xs font-bold text-white">{s.name} ({s.proficiencyLevel})</h5>
                      <p className="text-[11px] text-stone-400 mt-1">{s.description}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {monitorTab === 'excel' && (
              <div className="space-y-3">
                {skills
                  .filter((s) => s.name.toLowerCase().includes('excel') || s.category.toLowerCase().includes('spread'))
                  .map((s) => (
                    <div key={s.id} className="p-4 rounded-xl bg-white/[0.03] border border-white/10 space-y-2">
                      <h5 className="text-sm font-bold text-emerald-300">{s.name} — {s.proficiencyLevel}</h5>
                      <p className="text-xs text-stone-300">{s.description}</p>
                      <div className="flex flex-wrap gap-1.5">
                        {(s.toolsUsed || []).map((tool) => (
                          <span key={tool} className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-300 text-[10px] font-mono">
                            {tool}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ===========================================================================
  // 5. BOOKSHELF & CERTIFICATES (EDUCATION + NCC & HONORS)
  // ===========================================================================
  if (activeObject === 'bookshelf') {
    const activeEdu = education[selectedEduIdx] || education[0];
    const activeAch = achievements[selectedAchIdx] || achievements[0];

    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-6 bg-black/50 backdrop-blur-[3px]">
        <div className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-2xl bg-[#181512] border border-amber-500/30 shadow-2xl overflow-hidden text-stone-100">
          <div className="flex items-center justify-between px-5 py-4 border-b border-white/10 bg-black/30">
            <div className="flex items-center gap-2.5">
              <BookOpen className="w-5 h-5 text-amber-400" />
              <h3 className="text-base font-bold text-white">Bookshelf & Framed Credentials</h3>
            </div>
            <button onClick={onClose} className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex gap-2 px-5 pt-4">
            <button
              onClick={() => setShelfTab('books')}
              className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 cursor-pointer ${
                shelfTab === 'books' ? 'bg-amber-600 text-white' : 'bg-white/5 text-stone-400'
              }`}
            >
              <GraduationCap className="w-4 h-4" />
              <span>Academic Volumes ({education.length})</span>
            </button>
            <button
              onClick={() => setShelfTab('certs')}
              className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 cursor-pointer ${
                shelfTab === 'certs' ? 'bg-rose-600 text-white' : 'bg-white/5 text-stone-400'
              }`}
            >
              <Award className="w-4 h-4" />
              <span>Certificates & NCC ({achievements.length})</span>
            </button>
          </div>

          <div className="p-5 overflow-y-auto grid grid-cols-1 md:grid-cols-12 gap-5">
            {shelfTab === 'books' ? (
              <>
                <div className="md:col-span-4 space-y-2">
                  {education.map((ed, idx) => (
                    <button
                      key={ed.id}
                      onClick={() => setSelectedEduIdx(idx)}
                      className={`w-full text-left p-3 rounded-xl border transition-all cursor-pointer ${
                        idx === selectedEduIdx
                          ? 'bg-amber-500/15 border-amber-500/60 text-white'
                          : 'bg-white/[0.03] border-white/5 text-stone-400'
                      }`}
                    >
                      <p className="text-xs font-bold">{ed.degree}</p>
                      <p className="text-[10px] font-mono text-amber-400/80">{ed.period}</p>
                    </button>
                  ))}
                </div>
                {activeEdu && (
                  <div className="md:col-span-8 p-5 rounded-2xl bg-black/30 border border-white/10 space-y-3">
                    <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-amber-500/20 text-amber-300">
                      {activeEdu.period} · {activeEdu.gradeGpa}
                    </span>
                    <h4 className="text-lg font-bold text-white">{activeEdu.degree}</h4>
                    <p className="text-xs text-stone-400">{activeEdu.institution} ({activeEdu.location})</p>
                    <p className="text-xs text-stone-200 leading-relaxed">{activeEdu.description}</p>
                    {activeEdu.highlights && (
                      <ul className="space-y-1 pt-2 border-t border-white/10">
                        {activeEdu.highlights.map((h, i) => (
                          <li key={i} className="text-xs text-stone-300 flex items-start gap-2">
                            <CheckCircle2 className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                            <span>{h}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="md:col-span-4 space-y-2">
                  {achievements.map((ach, idx) => (
                    <button
                      key={ach.id}
                      onClick={() => setSelectedAchIdx(idx)}
                      className={`w-full text-left p-3 rounded-xl border transition-all cursor-pointer ${
                        idx === selectedAchIdx
                          ? 'bg-rose-500/15 border-rose-500/60 text-white'
                          : 'bg-white/[0.03] border-white/5 text-stone-400'
                      }`}
                    >
                      <p className="text-xs font-bold line-clamp-2">{ach.title}</p>
                      <p className="text-[10px] font-mono text-stone-500">{ach.issueDate}</p>
                    </button>
                  ))}
                </div>
                {activeAch && (
                  <div className="md:col-span-8 p-5 rounded-2xl bg-black/30 border border-white/10 space-y-3">
                    <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-rose-500/20 text-rose-300">
                      {activeAch.category || 'Credential'} · {activeAch.issueDate}
                    </span>
                    <h4 className="text-lg font-bold text-white">{activeAch.title}</h4>
                    <p className="text-xs font-mono text-amber-300">{activeAch.issuer}</p>
                    <p className="text-xs text-stone-200 leading-relaxed">{activeAch.description}</p>
                    {activeAch.skills && activeAch.skills.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-2">
                        {activeAch.skills.map((sk) => (
                          <span key={sk} className="px-2 py-0.5 rounded bg-white/5 text-[10px] font-mono text-stone-300">
                            {sk}
                          </span>
                        ))}
                      </div>
                    )}
                    {activeAch.credentialUrl && (
                      <a
                        href={activeAch.credentialUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs text-rose-400 hover:text-rose-300 pt-2"
                      >
                        <span>Verify Credential</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ===========================================================================
  // 6. PHOTO FRAME — ABOUT ME
  // ===========================================================================
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px]">
      <div className="w-full max-w-2xl rounded-2xl bg-[#161513] border-2 border-[#7c5e3c]/50 shadow-2xl overflow-hidden text-stone-100">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
          <div className="flex items-center gap-2">
            <User className="w-4 h-4 text-amber-400" />
            <h3 className="text-sm font-bold text-white">About {profile.name}</h3>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 flex flex-col sm:flex-row gap-6 items-center sm:items-start">
          <div className="w-36 h-44 rounded-xl bg-[#f6f3ea] p-2 border-4 border-[#5a4228] shrink-0 shadow-lg flex items-center justify-center overflow-hidden">
            <img
              src="/profile-transparent-open.png"
              alt={profile.name}
              className="w-full h-full object-contain object-bottom"
              onError={(e) => {
                (e.target as HTMLImageElement).src = profile.avatarUrl || '/profile2.png';
              }}
            />
          </div>

          <div className="space-y-3 text-center sm:text-left">
            <div>
              <h4 className="text-xl font-bold text-white">{profile.name}</h4>
              <p className="text-xs font-mono text-rose-400">{profile.designation}</p>
            </div>
            <p className="text-xs text-stone-300 leading-relaxed">
              {profile.aboutBio || profile.intro}
            </p>
            {profile.aboutDetails?.highlights && (
              <div className="space-y-1 pt-1">
                {profile.aboutDetails.highlights.map((hl, idx) => (
                  <p key={idx} className="text-[11px] text-stone-300 flex items-center justify-center sm:justify-start gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>{hl}</span>
                  </p>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
