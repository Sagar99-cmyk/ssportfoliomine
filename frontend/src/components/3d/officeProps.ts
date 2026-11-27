import * as THREE from 'three';
import gsap from 'gsap';
import { Profile, Skill, Project, Education, Achievement } from '../../types';
import { DESK_SURFACE_BOUNDS, INTERACTION_ZONES, MovablePropId, OfficeInteractableId } from './interactionSystem';
import { officeAudio } from './officeAudio';

export interface MovableItemEntry {
  id: MovablePropId;
  group: THREE.Group;
  defaultPos: THREE.Vector3;
  label: string;
}

export interface InteractivePropsRig {
  group: THREE.Group;
  hitMeshes: Map<THREE.Object3D, OfficeInteractableId>;
  movableHitMeshes: Map<THREE.Object3D, MovableItemEntry>;
  movableItems: Map<MovablePropId, MovableItemEntry>;
  laptopLidPivot: THREE.Group;
  laptopScreenMat: THREE.MeshStandardMaterial;
  phoneGroup: THREE.Group;
  phoneBasePos: THREE.Vector3;
  phoneBaseRot: THREE.Euler;
  phoneScreenMat: THREE.MeshStandardMaterial;
  bookGroup: THREE.Group;
  bookCoverPivot: THREE.Group;
  bookTurnPivot: THREE.Group;
  bookLeftPageMat: THREE.MeshStandardMaterial;
  bookRightPageMat: THREE.MeshStandardMaterial;
  monitorLeftMat: THREE.MeshStandardMaterial;
  monitorRightMat: THREE.MeshStandardMaterial;
  lampLight: THREE.PointLight;
  floorLampLight: THREE.PointLight;
  setLaptopOpen: (open: boolean) => void;
  setPhonePickedUp: (picked: boolean) => void;
  setBookOpen: (open: boolean, pageSpreadIdx: number) => void;
  animateBookPageFlip: (direction: 'next' | 'prev', onMidFlip: () => void) => void;
  setMonitorsAwake: (awake: boolean) => void;
  setLampOn: (on: boolean) => void;
  setNightLighting: (isNight: boolean) => void;
  pickUpProp: (id: MovablePropId) => void;
  movePropTo: (id: MovablePropId, x: number, z: number) => void;
  dropProp: (id: MovablePropId) => void;
  resetAllProps: () => void;
  updateScienceEffects: (elapsed: number, plantMeshes: THREE.Object3D[]) => void;
  renderBookSpreadTextures: (
    spreadIdx: number,
    profile: Profile,
    skills: Skill[],
    projects: Project[],
    education: Education[],
    achievements: Achievement[]
  ) => void;
  dispose: () => void;
}

function createScreenCanvasTexture(
  title: string,
  accentColor: string,
  subtitle: string,
  bars: number[],
  mode: 'laptop' | 'bi' | 'sql'
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0c0f16';
  ctx.fillRect(0, 0, 512, 320);

  ctx.fillStyle = '#151a26';
  ctx.fillRect(0, 0, 512, 42);
  ctx.fillStyle = accentColor;
  ctx.fillRect(14, 14, 8, 14);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 15px sans-serif';
  ctx.fillText(title, 32, 26);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '11px monospace';
  ctx.fillText(subtitle, 32, 62);

  if (mode === 'sql') {
    const lines = [
      'SELECT region, SUM(revenue) AS total_rev,',
      '  ROUND(AVG(margin_pct), 2) AS avg_margin',
      'FROM fact_sales_transactions',
      'JOIN dim_customers USING (customer_id)',
      'WHERE order_year >= 2024',
      'GROUP BY region ORDER BY total_rev DESC;',
      '',
      '# Python Pandas EDA Verification',
      'df_kpi = df.groupby("segment")["net"].agg(["sum","mean"])',
      'accuracy_score = 98.5  # Verified pipeline',
    ];
    ctx.fillStyle = '#111622';
    ctx.fillRect(24, 78, 464, 218);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
    ctx.strokeRect(24, 78, 464, 218);
    ctx.font = '12px monospace';
    lines.forEach((ln, idx) => {
      ctx.fillStyle = ln.startsWith('#')
        ? '#34d399'
        : ln.includes('SELECT') || ln.includes('FROM') || ln.includes('JOIN') || ln.includes('GROUP')
          ? '#38bdf8'
          : '#e2e8f0';
      ctx.fillText(ln, 38, 104 + idx * 19);
    });
  } else {
    const kpis = mode === 'laptop' ? ['50K+ Rows', '$2.4M Sales', '6+ Systems'] : ['+34% YoY', '23.4% Margin', '98.5% Acc'];
    kpis.forEach((k, i) => {
      const kx = 24 + i * 158;
      ctx.fillStyle = '#151c28';
      ctx.fillRect(kx, 78, 144, 46);
      ctx.fillStyle = accentColor;
      ctx.fillRect(kx, 78, 4, 46);
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 14px sans-serif';
      ctx.fillText(k, kx + 14, 106);
    });

    ctx.fillStyle = '#131924';
    ctx.fillRect(24, 140, 260, 154);
    bars.forEach((v, i) => {
      const bh = v * 110;
      ctx.fillStyle = i % 2 === 0 ? accentColor : '#38bdf8';
      ctx.fillRect(42 + i * 34, 274 - bh, 22, bh);
    });

    ctx.fillStyle = '#131924';
    ctx.fillRect(300, 140, 188, 154);
    ctx.strokeStyle = '#10b981';
    ctx.lineWidth = 3;
    ctx.beginPath();
    bars.forEach((v, i) => {
      const lx = 318 + i * 26;
      const ly = 266 - v * 95;
      if (i === 0) ctx.moveTo(lx, ly);
      else ctx.lineTo(lx, ly);
    });
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createPhoneScreenTexture(profile: Profile): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 256, 512);

  ctx.fillStyle = '#1e293b';
  ctx.fillRect(16, 44, 224, 112);
  ctx.fillStyle = '#f43f5e';
  ctx.beginPath();
  ctx.arc(128, 76, 20, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 14px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(profile.name || 'Sagar Singh', 128, 120);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '10px monospace';
  ctx.fillText('Data Analyst · BI', 128, 138);

  ctx.textAlign = 'left';
  const rows = [
    { label: 'EMAIL', val: profile.email || 'Contact via email', col: '#38bdf8' },
    { label: 'LINKEDIN', val: 'in/sagarsingh2005', col: '#0ea5e9' },
    { label: 'GITHUB', val: 'github.com/Sagar99-cmyk', col: '#f59e0b' },
    { label: 'LOCATION', val: profile.location || 'Bengaluru, IN', col: '#10b981' },
  ];
  rows.forEach((r, idx) => {
    const ry = 180 + idx * 68;
    ctx.fillStyle = '#182234';
    ctx.fillRect(16, ry, 224, 54);
    ctx.fillStyle = r.col;
    ctx.fillRect(16, ry, 4, 54);
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 9px monospace';
    ctx.fillText(r.label, 30, ry + 18);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '11px sans-serif';
    ctx.fillText(r.val.slice(0, 28), 30, ry + 38);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines = 8
): number {
  const words = (text || '').split(/\s+/);
  let line = '';
  let linesDrawn = 0;
  for (let i = 0; i < words.length; i++) {
    const test = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, y);
      y += lineHeight;
      linesDrawn++;
      line = words[i];
      if (linesDrawn >= maxLines) break;
    } else {
      line = test;
    }
  }
  if (line && linesDrawn < maxLines) {
    ctx.fillText(line, x, y);
    y += lineHeight;
  }
  return y;
}

function renderResumePageCanvas(
  side: 'left' | 'right',
  spreadIdx: number,
  profile: Profile,
  skills: Skill[],
  projects: Project[],
  education: Education[],
  achievements: Achievement[]
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 680;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#faf6ee';
  ctx.fillRect(0, 0, 512, 680);

  const spineGrad = ctx.createLinearGradient(
    side === 'left' ? 460 : 0,
    0,
    side === 'left' ? 512 : 52,
    0
  );
  spineGrad.addColorStop(0, side === 'left' ? 'rgba(0,0,0,0)' : 'rgba(0,0,0,0.14)');
  spineGrad.addColorStop(1, side === 'left' ? 'rgba(0,0,0,0.14)' : 'rgba(0,0,0,0)');
  ctx.fillStyle = spineGrad;
  ctx.fillRect(side === 'left' ? 460 : 0, 0, 52, 680);

  ctx.strokeStyle = '#d6cebf';
  ctx.lineWidth = 2;
  ctx.strokeRect(22, 22, 468, 636);

  ctx.fillStyle = '#be123c';
  ctx.fillRect(36, 40, 440, 4);

  let cy = 70;
  const xPad = 38;
  const contentWidth = 436;

  if (spreadIdx === 0 && side === 'left') {
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 24px serif';
    ctx.fillText((profile.name || 'SAGAR SINGH').toUpperCase(), xPad, cy);
    cy += 24;
    ctx.fillStyle = '#be123c';
    ctx.font = 'bold 12px monospace';
    ctx.fillText(profile.designation || 'Data Analyst & BI Specialist', xPad, cy);
    cy += 26;

    ctx.fillStyle = '#334155';
    ctx.font = '12px monospace';
    ctx.fillText(`${profile.email}  ·  ${profile.location}`, xPad, cy);
    cy += 34;

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText('PROFESSIONAL SUMMARY', xPad, cy);
    cy += 20;
    ctx.fillStyle = '#334155';
    ctx.font = '14px serif';
    cy = drawWrappedText(ctx, profile.aboutBio || profile.intro, xPad, cy, contentWidth, 21, 10);

    cy += 24;
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText('CORE VERIFIED METRICS', xPad, cy);
    cy += 24;
    const stats = [
      `• Rows Analyzed: ${profile.stats?.rowsProcessed || '150K+'}`,
      `• Executive Dashboards: ${profile.stats?.dashboardsDelivered || 6}+`,
      `• Pipeline Accuracy: ${profile.stats?.forecastAccuracy || '98.5%'}`,
    ];
    ctx.font = '13px monospace';
    ctx.fillStyle = '#1e293b';
    stats.forEach((st) => {
      ctx.fillText(st, xPad, cy);
      cy += 22;
    });
  } else if (spreadIdx === 0 && side === 'right') {
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText('TECHNICAL COMPETENCIES', xPad, cy);
    cy += 22;

    skills.slice(0, 6).forEach((s) => {
      ctx.fillStyle = '#be123c';
      ctx.font = 'bold 12px sans-serif';
      ctx.fillText(`${s.name} (${s.proficiencyLevel})`, xPad, cy);
      cy += 16;
      ctx.fillStyle = '#475569';
      ctx.font = '11px monospace';
      ctx.fillText((s.toolsUsed || []).slice(0, 4).join(' · '), xPad + 8, cy);
      cy += 20;
    });

    cy += 14;
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText('EDUCATION HISTORY', xPad, cy);
    cy += 22;
    education.slice(0, 3).forEach((edu) => {
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 12px sans-serif';
      ctx.fillText(edu.degree, xPad, cy);
      cy += 16;
      ctx.fillStyle = '#475569';
      ctx.font = '11px serif';
      ctx.fillText(`${edu.institution} (${edu.period})`, xPad, cy);
      cy += 15;
      ctx.fillStyle = '#64748b';
      ctx.fillText(edu.gradeGpa || '', xPad, cy);
      cy += 24;
    });
  } else if (spreadIdx === 1 && side === 'left') {
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText('FEATURED ANALYTICS & DEV PROJECTS', xPad, cy);
    cy += 26;

    projects.slice(0, 4).forEach((p) => {
      ctx.fillStyle = '#be123c';
      ctx.font = 'bold 13px sans-serif';
      ctx.fillText(p.title.slice(0, 44), xPad, cy);
      cy += 18;
      ctx.fillStyle = '#334155';
      ctx.font = '12px serif';
      cy = drawWrappedText(ctx, p.shortDescription, xPad, cy, contentWidth, 17, 3);
      ctx.fillStyle = '#475569';
      ctx.font = '10px monospace';
      ctx.fillText(`Stack: ${(p.technologies || []).join(', ')}`, xPad, cy);
      cy += 24;
    });
  } else {
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText('CERTIFICATIONS & LEADERSHIP HONORS', xPad, cy);
    cy += 26;

    achievements.slice(0, 5).forEach((ach) => {
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 13px sans-serif';
      ctx.fillText(ach.title.slice(0, 44), xPad, cy);
      cy += 16;
      ctx.fillStyle = '#be123c';
      ctx.font = '11px monospace';
      ctx.fillText(`${ach.issuer} · ${ach.issueDate}`, xPad, cy);
      cy += 17;
      ctx.fillStyle = '#334155';
      ctx.font = '12px serif';
      cy = drawWrappedText(ctx, ach.description || '', xPad, cy, contentWidth, 16, 3);
      cy += 16;
    });
  }

  ctx.fillStyle = '#94a3b8';
  ctx.font = '11px monospace';
  ctx.textAlign = 'center';
  const pageNum = spreadIdx * 2 + (side === 'left' ? 1 : 2);
  ctx.fillText(`— Page ${pageNum} of 4 —`, 256, 646);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createCertificateCanvas(title: string, issuer: string, date: string, accent: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 320;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fbf7ef';
  ctx.fillRect(0, 0, 256, 320);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 6;
  ctx.strokeRect(14, 14, 228, 292);
  ctx.strokeStyle = '#d4af37';
  ctx.lineWidth = 2;
  ctx.strokeRect(22, 22, 212, 276);

  ctx.fillStyle = '#0f172a';
  ctx.textAlign = 'center';
  ctx.font = 'bold 13px serif';
  ctx.fillText('CERTIFICATE', 128, 64);
  ctx.fillStyle = accent;
  ctx.fillRect(78, 76, 100, 3);

  ctx.fillStyle = '#1e293b';
  ctx.font = 'bold 14px sans-serif';
  drawWrappedText(ctx, title, 128, 120, 180, 20, 4);

  ctx.fillStyle = '#475569';
  ctx.font = '11px serif';
  drawWrappedText(ctx, issuer, 128, 215, 180, 16, 2);

  ctx.fillStyle = '#d97706';
  ctx.beginPath();
  ctx.arc(128, 265, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 9px monospace';
  ctx.fillText(date || '2025', 128, 268);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates soft translucent aerosol steam sprite texture for the hot coffee mug.
 */
function createSteamSpriteTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.42)');
  grad.addColorStop(0.5, 'rgba(240, 240, 245, 0.16)');
  grad.addColorStop(1.0, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

export function createOfficeInteractiveProps(
  profile: Profile,
  skills: Skill[],
  projects: Project[],
  education: Education[],
  achievements: Achievement[]
): InteractivePropsRig {
  const group = new THREE.Group();
  group.name = 'InteractivePropsRig';
  const hitMeshes = new Map<THREE.Object3D, OfficeInteractableId>();
  const movableHitMeshes = new Map<THREE.Object3D, MovableItemEntry>();
  const movableItems = new Map<MovablePropId, MovableItemEntry>();
  const disposables: { dispose: () => void }[] = [];

  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const registerMovable = (
    id: MovablePropId,
    propGroup: THREE.Group,
    label: string,
    hitTargets: THREE.Object3D[]
  ) => {
    const entry: MovableItemEntry = {
      id,
      group: propGroup,
      defaultPos: propGroup.position.clone(),
      label,
    };
    movableItems.set(id, entry);
    hitTargets.forEach((m) => movableHitMeshes.set(m, entry));
  };

  // ===========================================================================
  // 1. MOVABLE SILVER HINGED LAPTOP (-0.35, 0.753, -1.70)
  // ===========================================================================
  const laptopGroup = new THREE.Group();
  laptopGroup.position.set(-0.35, DESK_SURFACE_BOUNDS.surfaceY, -1.70);
  group.add(laptopGroup);

  const aluMat = track(new THREE.MeshStandardMaterial({ color: 0xc8ccd4, roughness: 0.25, metalness: 0.85 }));
  const keyMat = track(new THREE.MeshStandardMaterial({ color: 0x1e2026, roughness: 0.65, metalness: 0.1 }));
  const bezelMat = track(new THREE.MeshStandardMaterial({ color: 0x0b0c10, roughness: 0.2, metalness: 0.2 }));

  const laptopBase = new THREE.Mesh(track(new THREE.BoxGeometry(0.36, 0.012, 0.24)), aluMat);
  laptopBase.castShadow = true;
  laptopBase.receiveShadow = true;
  laptopGroup.add(laptopBase);
  hitMeshes.set(laptopBase, 'laptop');

  const kb = new THREE.Mesh(track(new THREE.BoxGeometry(0.30, 0.002, 0.11)), keyMat);
  kb.position.set(0, 0.007, -0.03);
  laptopGroup.add(kb);
  hitMeshes.set(kb, 'laptop');

  const pad = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.11, 0.002, 0.075)),
    track(new THREE.MeshStandardMaterial({ color: 0xb0b5be, roughness: 0.35, metalness: 0.6 }))
  );
  pad.position.set(0, 0.007, 0.072);
  laptopGroup.add(pad);

  const laptopLidPivot = new THREE.Group();
  laptopLidPivot.position.set(0, 0.006, -0.115);
  laptopLidPivot.rotation.x = -0.45;
  laptopGroup.add(laptopLidPivot);

  const lidChassis = new THREE.Mesh(track(new THREE.BoxGeometry(0.36, 0.23, 0.008)), aluMat);
  lidChassis.position.set(0, 0.115, 0);
  lidChassis.castShadow = true;
  laptopLidPivot.add(lidChassis);
  hitMeshes.set(lidChassis, 'laptop');

  const laptopTex = track(
    createScreenCanvasTexture(
      projects[0]?.title || 'Sales Analytics BI',
      '#f43f5e',
      'Power BI · SQL · Python Showcase',
      [0.65, 0.48, 0.85, 0.42, 0.72, 0.92],
      'laptop'
    )
  );
  const laptopScreenMat = track(
    new THREE.MeshStandardMaterial({
      map: laptopTex,
      emissiveMap: laptopTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.22,
      roughness: 0.12,
    })
  );
  const laptopScreen = new THREE.Mesh(track(new THREE.PlaneGeometry(0.335, 0.205)), laptopScreenMat);
  laptopScreen.position.set(0, 0.116, 0.005);
  laptopLidPivot.add(laptopScreen);
  hitMeshes.set(laptopScreen, 'laptop');

  const screenBezel = new THREE.Mesh(track(new THREE.BoxGeometry(0.352, 0.222, 0.002)), bezelMat);
  screenBezel.position.set(0, 0.115, 0.0035);
  laptopLidPivot.add(screenBezel);

  registerMovable('laptop', laptopGroup, 'Laptop', [laptopBase, kb, lidChassis, laptopScreen]);

  // ===========================================================================
  // 2. MOVABLE SMARTPHONE (-0.82, 0.753, -1.38) + EYEGLASSES PROP
  // ===========================================================================
  const phoneGroup = new THREE.Group();
  const phoneBasePos = new THREE.Vector3(-0.82, DESK_SURFACE_BOUNDS.surfaceY + 0.004, -1.38);
  const phoneBaseRot = new THREE.Euler(0, 0.22, 0);
  phoneGroup.position.copy(phoneBasePos);
  phoneGroup.rotation.copy(phoneBaseRot);
  group.add(phoneGroup);

  const phoneBody = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.076, 0.008, 0.154)),
    track(new THREE.MeshStandardMaterial({ color: 0x1c1e24, roughness: 0.25, metalness: 0.85 }))
  );
  phoneBody.castShadow = true;
  phoneGroup.add(phoneBody);
  hitMeshes.set(phoneBody, 'phone');

  const phoneTex = track(createPhoneScreenTexture(profile));
  const phoneScreenMat = track(
    new THREE.MeshStandardMaterial({
      map: phoneTex,
      emissiveMap: phoneTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.18,
      roughness: 0.08,
    })
  );
  const phoneScreen = new THREE.Mesh(track(new THREE.PlaneGeometry(0.068, 0.144)), phoneScreenMat);
  phoneScreen.rotation.x = -Math.PI / 2;
  phoneScreen.position.y = 0.0046;
  phoneGroup.add(phoneScreen);
  hitMeshes.set(phoneScreen, 'phone');

  registerMovable('phone', phoneGroup, 'Smartphone', [phoneBody, phoneScreen]);

  // Eyeglasses prop beside book/phone
  const glassesGroup = new THREE.Group();
  glassesGroup.position.set(-0.62, 0.760, -1.32);
  glassesGroup.rotation.y = -0.35;
  group.add(glassesGroup);
  const frameMat = track(new THREE.MeshStandardMaterial({ color: 0x2a180c, roughness: 0.3, metalness: 0.2 }));
  const rimGeo = track(new THREE.TorusGeometry(0.022, 0.003, 8, 18));
  const rimL = new THREE.Mesh(rimGeo, frameMat);
  rimL.rotation.x = Math.PI / 2;
  rimL.position.x = -0.026;
  const rimR = new THREE.Mesh(rimGeo, frameMat);
  rimR.rotation.x = Math.PI / 2;
  rimR.position.x = 0.026;
  glassesGroup.add(rimL, rimR);

  // ===========================================================================
  // 3. MOVABLE PHYSICAL HARDCOVER RESUME BOOK (0.18, 0.755, -1.42) + PEN
  // ===========================================================================
  const bookGroup = new THREE.Group();
  bookGroup.position.set(0.18, DESK_SURFACE_BOUNDS.surfaceY + 0.002, -1.42);
  bookGroup.rotation.y = -0.08;
  group.add(bookGroup);

  const leatherCoverMat = track(new THREE.MeshStandardMaterial({ color: 0x1a2636, roughness: 0.65, metalness: 0.08 }));
  const pageStackMat = track(new THREE.MeshStandardMaterial({ color: 0xf4eee0, roughness: 0.85 }));

  const backCover = new THREE.Mesh(track(new THREE.BoxGeometry(0.45, 0.008, 0.31)), leatherCoverMat);
  backCover.position.set(0, 0.004, 0);
  backCover.castShadow = true;
  bookGroup.add(backCover);
  hitMeshes.set(backCover, 'resume');

  const pageBlockGeo = track(new THREE.BoxGeometry(0.205, 0.014, 0.29));
  const leftBlock = new THREE.Mesh(pageBlockGeo, pageStackMat);
  leftBlock.position.set(-0.11, 0.013, 0);
  const rightBlock = new THREE.Mesh(pageBlockGeo, pageStackMat);
  rightBlock.position.set(0.11, 0.013, 0);
  bookGroup.add(leftBlock, rightBlock);
  hitMeshes.set(leftBlock, 'resume');
  hitMeshes.set(rightBlock, 'resume');

  const initLeftTex = track(renderResumePageCanvas('left', 0, profile, skills, projects, education, achievements));
  const initRightTex = track(renderResumePageCanvas('right', 0, profile, skills, projects, education, achievements));
  const bookLeftPageMat = track(new THREE.MeshStandardMaterial({ map: initLeftTex, roughness: 0.82 }));
  const bookRightPageMat = track(new THREE.MeshStandardMaterial({ map: initRightTex, roughness: 0.82 }));

  const pagePlaneGeo = track(new THREE.PlaneGeometry(0.202, 0.285));
  const leftPageMesh = new THREE.Mesh(pagePlaneGeo, bookLeftPageMat);
  leftPageMesh.rotation.x = -Math.PI / 2;
  leftPageMesh.position.set(-0.11, 0.021, 0);
  const rightPageMesh = new THREE.Mesh(pagePlaneGeo, bookRightPageMat);
  rightPageMesh.rotation.x = -Math.PI / 2;
  rightPageMesh.position.set(0.11, 0.021, 0);
  bookGroup.add(leftPageMesh, rightPageMesh);
  hitMeshes.set(leftPageMesh, 'resume');
  hitMeshes.set(rightPageMesh, 'resume');

  const bookTurnPivot = new THREE.Group();
  bookTurnPivot.position.set(0, 0.022, 0);
  bookTurnPivot.visible = false;
  bookGroup.add(bookTurnPivot);
  const turnGeo = track(new THREE.PlaneGeometry(0.202, 0.285, 8, 2));
  turnGeo.translate(0.101, 0, 0);
  const turnMat = track(new THREE.MeshStandardMaterial({ color: 0xfaf6ee, roughness: 0.8, side: THREE.DoubleSide }));
  const turnMesh = new THREE.Mesh(turnGeo, turnMat);
  turnMesh.rotation.x = -Math.PI / 2;
  bookTurnPivot.add(turnMesh);

  const bookCoverPivot = new THREE.Group();
  bookCoverPivot.position.set(-0.005, 0.022, 0);
  bookCoverPivot.rotation.z = -Math.PI + 0.08;
  bookGroup.add(bookCoverPivot);
  const frontCoverGeo = track(new THREE.BoxGeometry(0.22, 0.006, 0.305));
  frontCoverGeo.translate(-0.11, 0, 0);
  const frontCover = new THREE.Mesh(frontCoverGeo, leatherCoverMat);
  frontCover.castShadow = true;
  bookCoverPivot.add(frontCover);
  hitMeshes.set(frontCover, 'resume');

  registerMovable('resume', bookGroup, 'Resume Book', [backCover, leftBlock, rightBlock, leftPageMesh, rightPageMesh, frontCover]);

  const pen = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.0055, 0.004, 0.14, 10)),
    track(new THREE.MeshStandardMaterial({ color: 0x111216, roughness: 0.25, metalness: 0.85 }))
  );
  pen.position.set(0.46, 0.761, -1.35);
  pen.rotation.set(Math.PI / 2, 0, 0.25);
  group.add(pen);

  // ===========================================================================
  // 4. MOVABLE COFFEE MUG + COASTER + THERMAL STEAM VAPOR (CHEMISTRY!)
  // ===========================================================================
  const mugGroup = new THREE.Group();
  mugGroup.position.set(0.44, DESK_SURFACE_BOUNDS.surfaceY, -1.75);
  group.add(mugGroup);

  const coasterMesh = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.056, 0.056, 0.008, 20)),
    track(new THREE.MeshStandardMaterial({ color: 0x946b42, roughness: 0.7 }))
  );
  coasterMesh.position.y = 0.004;
  coasterMesh.receiveShadow = true;

  const mugBody = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.043, 0.041, 0.10, 20)),
    track(new THREE.MeshStandardMaterial({ color: 0xf3f0e8, roughness: 0.22, metalness: 0.02 }))
  );
  mugBody.position.y = 0.056;
  mugBody.castShadow = true;

  const coffeeDisc = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.038, 0.038, 0.004, 16)),
    track(new THREE.MeshStandardMaterial({ color: 0x1c0d06, roughness: 0.12 }))
  );
  coffeeDisc.position.y = 0.098;

  // Mug handle torus
  const handle = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.024, 0.006, 8, 16, Math.PI)),
    track(new THREE.MeshStandardMaterial({ color: 0xf3f0e8, roughness: 0.22 }))
  );
  handle.rotation.z = -Math.PI / 2;
  handle.position.set(0.041, 0.058, 0);

  mugGroup.add(coasterMesh, mugBody, coffeeDisc, handle);
  registerMovable('mug', mugGroup, 'Coffee Mug', [coasterMesh, mugBody, coffeeDisc, handle]);

  // Thermal Aerosol Steam Particles rising naturally from hot coffee mug
  const steamTex = track(createSteamSpriteTexture());
  const steamSprites: { sprite: THREE.Sprite; offset: number; drift: number }[] = [];
  for (let si = 0; si < 7; si++) {
    const sMat = track(
      new THREE.SpriteMaterial({
        map: steamTex,
        transparent: true,
        opacity: 0.25,
        depthWrite: false,
      })
    );
    const sp = new THREE.Sprite(sMat);
    sp.position.set(0, 0.12 + si * 0.035, 0);
    sp.scale.setScalar(0.055);
    mugGroup.add(sp);
    steamSprites.push({ sprite: sp, offset: si / 7, drift: (si - 3) * 0.4 });
  }

  // ===========================================================================
  // 5. MOVABLE PEN CUP + PENS & SMALL BIOLOGICAL SUCCULENT PLANT
  // ===========================================================================
  const pencupGroup = new THREE.Group();
  pencupGroup.position.set(0.16, DESK_SURFACE_BOUNDS.surfaceY, -1.92);
  group.add(pencupGroup);

  const cupMesh = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.040, 0.038, 0.11, 16)),
    track(new THREE.MeshStandardMaterial({ color: 0x7b5635, roughness: 0.5 }))
  );
  cupMesh.position.y = 0.055;
  cupMesh.castShadow = true;
  pencupGroup.add(cupMesh);

  for (let pi = 0; pi < 3; pi++) {
    const stick = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.0045, 0.004, 0.14, 8)),
      track(new THREE.MeshStandardMaterial({ color: pi === 0 ? 0xc59a38 : 0x1e2028, roughness: 0.35, metalness: 0.6 }))
    );
    stick.position.set((pi - 1) * 0.014, 0.11, 0);
    stick.rotation.z = (pi - 1) * 0.14;
    pencupGroup.add(stick);
  }
  registerMovable('pencup', pencupGroup, 'Pen Holder', [cupMesh]);

  const deskPlantGroup = new THREE.Group();
  deskPlantGroup.position.set(-1.16, DESK_SURFACE_BOUNDS.surfaceY, -1.44);
  group.add(deskPlantGroup);

  const potMesh = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.064, 0.052, 0.11, 14)),
    track(new THREE.MeshStandardMaterial({ color: 0x181a20, roughness: 0.55 }))
  );
  potMesh.position.y = 0.055;
  potMesh.castShadow = true;
  deskPlantGroup.add(potMesh);

  const deskLeafMeshes: THREE.Mesh[] = [];
  const leafMat = track(new THREE.MeshStandardMaterial({ color: 0x2a6625, roughness: 0.52 }));
  const leafGeo = track(new THREE.IcosahedronGeometry(0.042, 1));
  leafGeo.scale(1.1, 0.55, 0.85);
  for (let li = 0; li < 6; li++) {
    const ang = (li / 6) * Math.PI * 2;
    const lf = new THREE.Mesh(leafGeo, leafMat);
    lf.position.set(Math.cos(ang) * 0.036, 0.125 + (li % 2) * 0.025, Math.sin(ang) * 0.036);
    lf.rotation.y = ang;
    lf.castShadow = true;
    deskPlantGroup.add(lf);
    deskLeafMeshes.push(lf);
  }
  registerMovable('deskplant', deskPlantGroup, 'Desk Plant', [potMesh, ...deskLeafMeshes]);

  // ===========================================================================
  // 6. DUAL MONITOR ANALYTICS SCREENS (4.01, 1.08, 1.55 +/- 0.42)
  // ===========================================================================
  const monTexL = track(
    createScreenCanvasTexture(
      'Power BI Sales Performance',
      '#f43f5e',
      '50,000+ Records · $2.42M Revenue',
      [0.45, 0.78, 0.62, 0.95, 0.58, 0.88],
      'bi'
    )
  );
  const monTexR = track(
    createScreenCanvasTexture(
      'SQL & Python Analytics Engine',
      '#38bdf8',
      'MySQL Star Schema · Pandas EDA',
      [0.7, 0.8, 0.6, 0.9, 0.7, 0.95],
      'sql'
    )
  );

  const monitorLeftMat = track(
    new THREE.MeshStandardMaterial({
      map: monTexL,
      emissiveMap: monTexL,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.25,
      roughness: 0.15,
    })
  );
  const monitorRightMat = track(
    new THREE.MeshStandardMaterial({
      map: monTexR,
      emissiveMap: monTexR,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.25,
      roughness: 0.15,
    })
  );

  const monGeo = track(new THREE.PlaneGeometry(0.70, 0.40));
  const monL = new THREE.Mesh(monGeo, monitorLeftMat);
  monL.position.set(4.01, 1.08, 1.97);
  monL.rotation.y = -Math.PI / 2 - (10 * Math.PI) / 180;
  group.add(monL);
  hitMeshes.set(monL, 'monitors');

  const monR = new THREE.Mesh(monGeo, monitorRightMat);
  monR.position.set(4.01, 1.08, 1.13);
  monR.rotation.y = -Math.PI / 2 + (10 * Math.PI) / 180;
  group.add(monR);
  hitMeshes.set(monR, 'monitors');

  // ===========================================================================
  // 7. WEST CERTIFICATES, CHAIR HITBOX, LAMP, FLOOR LAMP & PHOTO FRAME
  // ===========================================================================
  const certPositions = [
    { z: -2.35, y: 1.85, w: 0.42, h: 0.54, idx: 0 },
    { z: -3.05, y: 1.92, w: 0.54, h: 0.42, idx: 1 },
    { z: -2.40, y: 1.15, w: 0.50, h: 0.38, idx: 2 },
    { z: -3.05, y: 1.25, w: 0.42, h: 0.52, idx: 3 },
  ];
  certPositions.forEach((cp) => {
    const ach = achievements[cp.idx] || achievements[0];
    const tex = track(
      createCertificateCanvas(
        ach?.title || 'Verified Honor',
        ach?.issuer || 'Presidency College / NCC',
        ach?.issueDate || '2025',
        cp.idx % 2 === 0 ? '#be123c' : '#1e293b'
      )
    );
    const mat = track(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45 }));
    const mesh = new THREE.Mesh(track(new THREE.PlaneGeometry(cp.w, cp.h)), mat);
    mesh.position.set(-4.415, cp.y, cp.z);
    mesh.rotation.y = Math.PI / 2;
    group.add(mesh);
    hitMeshes.set(mesh, 'bookshelf');
  });

  const invisMat = track(new THREE.MeshBasicMaterial({ visible: false }));

  // Bookshelf hit volume
  const shelfHitbox = new THREE.Mesh(track(new THREE.BoxGeometry(0.55, 2.8, 2.8)), invisMat);
  shelfHitbox.position.set(-4.20, 1.4, 0.0);
  group.add(shelfHitbox);
  hitMeshes.set(shelfHitbox, 'bookshelf');

  // Black Leather Executive Chair Hit Volume at (-0.35, 0.65, -2.48)
  const chairHitbox = new THREE.Mesh(track(new THREE.BoxGeometry(0.72, 1.25, 0.72)), invisMat);
  chairHitbox.position.set(-0.35, 0.62, -2.48);
  group.add(chairHitbox);
  hitMeshes.set(chairHitbox, 'chair');

  // East Wall Portrait Photo Frame
  const matBoard = new THREE.Mesh(
    track(new THREE.PlaneGeometry(0.60, 0.78)),
    track(new THREE.MeshStandardMaterial({ color: 0xf6f3ea, roughness: 0.85 }))
  );
  matBoard.position.set(4.416, 1.78, -1.35);
  matBoard.rotation.y = -Math.PI / 2;
  group.add(matBoard);
  hitMeshes.set(matBoard, 'photo');

  const texLoader = new THREE.TextureLoader();
  const sagarPhotoTex = track(texLoader.load('/profile-transparent-open.png'));
  sagarPhotoTex.colorSpace = THREE.SRGBColorSpace;
  const photoPlane = new THREE.Mesh(
    track(new THREE.PlaneGeometry(0.46, 0.56)),
    track(new THREE.MeshStandardMaterial({ map: sagarPhotoTex, transparent: true, roughness: 0.45, metalness: 0.02 }))
  );
  photoPlane.position.set(4.412, 1.78, -1.35);
  photoPlane.rotation.y = -Math.PI / 2;
  group.add(photoPlane);
  hitMeshes.set(photoPlane, 'photo');

  // Desk Lamp + Tripod Floor Lamp Lights
  const lampLight = new THREE.PointLight(0xffcf87, 1.15, 4.2, 1.6);
  lampLight.position.set(-0.92, 1.08, -1.74);
  group.add(lampLight);

  const floorLampLight = new THREE.PointLight(0xffd7a3, 0.45, 5.5, 1.6);
  floorLampLight.position.set(4.05, 1.55, -2.45);
  group.add(floorLampLight);

  const lampHit = new THREE.Mesh(track(new THREE.BoxGeometry(0.35, 0.52, 0.35)), invisMat);
  lampHit.position.set(-1.00, 0.98, -1.82);
  group.add(lampHit);
  hitMeshes.set(lampHit, 'lamp');

  let isFlipping = false;
  let lampActiveState = true;

  return {
    group,
    hitMeshes,
    movableHitMeshes,
    movableItems,
    laptopLidPivot,
    laptopScreenMat,
    phoneGroup,
    phoneBasePos,
    phoneBaseRot,
    phoneScreenMat,
    bookGroup,
    bookCoverPivot,
    bookTurnPivot,
    bookLeftPageMat,
    bookRightPageMat,
    monitorLeftMat,
    monitorRightMat,
    lampLight,
    floorLampLight,
    setLaptopOpen: (open: boolean) => {
      gsap.to(laptopLidPivot.rotation, { x: open ? -1.88 : -0.45, duration: 0.65, ease: 'power2.out' });
      gsap.to(laptopScreenMat, { emissiveIntensity: open ? 0.78 : 0.22, duration: 0.5 });
    },
    setPhonePickedUp: (picked: boolean) => {
      gsap.to(phoneGroup.position, {
        x: phoneBasePos.x,
        y: picked ? DESK_SURFACE_BOUNDS.surfaceY + 0.19 : phoneBasePos.y,
        z: picked ? phoneBasePos.z + 0.12 : phoneBasePos.z,
        duration: 0.55,
        ease: 'power2.out',
      });
      gsap.to(phoneGroup.rotation, {
        x: picked ? Math.PI * 0.36 : phoneBaseRot.x,
        y: picked ? 0 : phoneBaseRot.y,
        z: 0,
        duration: 0.55,
        ease: 'power2.out',
      });
      gsap.to(phoneScreenMat, { emissiveIntensity: picked ? 0.84 : 0.18, duration: 0.4 });
    },
    setBookOpen: (open: boolean) => {
      gsap.to(bookCoverPivot.rotation, { z: open ? 0 : -Math.PI + 0.08, duration: 0.72, ease: 'power2.inOut' });
    },
    animateBookPageFlip: (direction, onMidFlip) => {
      if (isFlipping) {
        onMidFlip();
        return;
      }
      isFlipping = true;
      bookTurnPivot.visible = true;
      bookTurnPivot.rotation.z = direction === 'next' ? 0.05 : Math.PI - 0.05;
      const midCalled = { done: false };
      gsap.to(bookTurnPivot.rotation, {
        z: direction === 'next' ? Math.PI - 0.05 : 0.05,
        duration: 0.45,
        ease: 'power2.inOut',
        onUpdate: () => {
          if (!midCalled.done && Math.abs(bookTurnPivot.rotation.z - Math.PI / 2) < 0.25) {
            midCalled.done = true;
            onMidFlip();
          }
        },
        onComplete: () => {
          if (!midCalled.done) onMidFlip();
          bookTurnPivot.visible = false;
          isFlipping = false;
        },
      });
    },
    setMonitorsAwake: (awake: boolean) => {
      gsap.to([monitorLeftMat, monitorRightMat], { emissiveIntensity: awake ? 0.82 : 0.25, duration: 0.45 });
    },
    setLampOn: (on: boolean) => {
      lampActiveState = on;
      gsap.to(lampLight, { intensity: on ? 1.85 : 0.0, duration: 0.25 });
    },
    setNightLighting: (isNight: boolean) => {
      gsap.to(lampLight, { intensity: lampActiveState ? (isNight ? 2.1 : 1.05) : 0.0, duration: 0.4 });
      gsap.to(floorLampLight, { intensity: isNight ? 1.55 : 0.42, duration: 0.4 });
      gsap.to([monitorLeftMat, monitorRightMat], { emissiveIntensity: isNight ? 0.45 : 0.25, duration: 0.4 });
    },
    pickUpProp: (id: MovablePropId) => {
      const entry = movableItems.get(id);
      if (!entry) return;
      gsap.to(entry.group.position, {
        y: DESK_SURFACE_BOUNDS.surfaceY + 0.06,
        duration: 0.16,
        ease: 'power2.out',
      });
      officeAudio.playSwitchClick();
    },
    movePropTo: (id: MovablePropId, x: number, z: number) => {
      const entry = movableItems.get(id);
      if (!entry) return;
      const cx = Math.max(DESK_SURFACE_BOUNDS.minX, Math.min(DESK_SURFACE_BOUNDS.maxX, x));
      const cz = Math.max(DESK_SURFACE_BOUNDS.minZ, Math.min(DESK_SURFACE_BOUNDS.maxZ, z));
      entry.group.position.x = cx;
      entry.group.position.z = cz;
    },
    dropProp: (id: MovablePropId) => {
      const entry = movableItems.get(id);
      if (!entry) return;
      const restY =
        id === 'phone'
          ? DESK_SURFACE_BOUNDS.surfaceY + 0.004
          : id === 'resume'
            ? DESK_SURFACE_BOUNDS.surfaceY + 0.002
            : DESK_SURFACE_BOUNDS.surfaceY;

      // Gravity Settle + Natural Damped Bounce Physics
      gsap.to(entry.group.position, {
        y: restY,
        duration: 0.28,
        ease: 'bounce.out',
        onComplete: () => {
          officeAudio.playWoodDrop();
        },
      });

      // Keep interaction zones & phone anchor synced seamlessly to moved position!
      if (id === 'phone') {
        phoneBasePos.x = entry.group.position.x;
        phoneBasePos.z = entry.group.position.z;
      }
      if (id === 'laptop' || id === 'phone' || id === 'resume') {
        const zSpec = INTERACTION_ZONES.find((z) => z.id === id);
        if (zSpec) {
          zSpec.zoneCenter.x = entry.group.position.x;
          zSpec.zoneCenter.z = entry.group.position.z + 0.25;
          zSpec.cameraLookAt.x = entry.group.position.x;
          zSpec.cameraLookAt.z = entry.group.position.z;
          zSpec.cameraPos.x = entry.group.position.x;
          zSpec.cameraPos.z = entry.group.position.z + (id === 'resume' ? 0.38 : id === 'phone' ? 0.54 : 0.74);
        }
      }
    },
    resetAllProps: () => {
      movableItems.forEach((entry, id) => {
        gsap.to(entry.group.position, {
          x: entry.defaultPos.x,
          y: entry.defaultPos.y,
          z: entry.defaultPos.z,
          duration: 0.45,
          ease: 'power2.out',
        });
        if (id === 'phone') {
          phoneBasePos.copy(entry.defaultPos);
        }
        const zSpec = INTERACTION_ZONES.find((z) => z.id === id);
        if (zSpec) {
          zSpec.zoneCenter.x = entry.defaultPos.x;
          zSpec.zoneCenter.z = entry.defaultPos.z + 0.25;
          zSpec.cameraLookAt.x = entry.defaultPos.x;
          zSpec.cameraLookAt.z = entry.defaultPos.z;
          zSpec.cameraPos.x = entry.defaultPos.x;
          zSpec.cameraPos.z = entry.defaultPos.z + (id === 'resume' ? 0.38 : id === 'phone' ? 0.54 : 0.74);
        }
      });
      officeAudio.playWoodDrop();
    },
    updateScienceEffects: (elapsed: number, plantMeshes: THREE.Object3D[]) => {
      // Chemistry: Rising warm vapor wisps evaporating gently from hot espresso coffee mug
      steamSprites.forEach((item, idx) => {
        const phase = (elapsed * 0.28 + item.offset) % 1.0;
        item.sprite.position.y = 0.11 + phase * 0.26;
        item.sprite.position.x = Math.sin(elapsed * 1.4 + idx) * 0.012 * phase + item.drift * 0.008;
        item.sprite.position.z = Math.cos(elapsed * 1.1 + idx) * 0.010 * phase;
        const size = 0.042 + phase * 0.065;
        item.sprite.scale.setScalar(size);
        (item.sprite.material as THREE.SpriteMaterial).opacity = Math.sin(phase * Math.PI) * 0.28;
      });

      // Botanical Biology: Gentle living airflow breeze motion across indoor plant foliage
      deskLeafMeshes.forEach((leaf, idx) => {
        leaf.rotation.z = Math.sin(elapsed * 1.35 + idx * 0.9) * 0.045;
      });
      plantMeshes.forEach((pm, idx) => {
        pm.rotation.z = Math.sin(elapsed * 0.95 + idx * 0.7) * 0.025;
      });
    },
    renderBookSpreadTextures: (spreadIdx, p, s, pr, ed, ac) => {
      const oldL = bookLeftPageMat.map;
      const oldR = bookRightPageMat.map;
      const newL = renderResumePageCanvas('left', spreadIdx, p, s, pr, ed, ac);
      const newR = renderResumePageCanvas('right', spreadIdx, p, s, pr, ed, ac);
      bookLeftPageMat.map = newL;
      bookRightPageMat.map = newR;
      bookLeftPageMat.needsUpdate = true;
      bookRightPageMat.needsUpdate = true;
      oldL?.dispose();
      oldR?.dispose();
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
