import * as THREE from 'three';
import gsap from 'gsap';
import { Profile, Skill, Project, Education, Achievement } from '../../types';
import { api, resolveImageUrl } from '../../services/api';
import { DESK_SURFACE_BOUNDS, INTERACTION_ZONES, MovablePropId, OfficeInteractableId } from './interactionSystem';
import { officeAudio } from './officeAudio';

export interface MovableItemEntry {
  id: MovablePropId;
  group: THREE.Group;
  defaultPos: THREE.Vector3;
  radius: number;
  label: string;
}

interface UVHotspot {
  id: string;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  onClick: () => void;
}

interface InteractiveSurfaceEntry {
  mesh: THREE.Mesh;
  width: number;
  height: number;
  hotspots: UVHotspot[];
  hoveredId: string | null;
  redraw: () => void;
}

export interface OfficePropCallbacks {
  onCloseObject?: () => void;
  onOpenMessageComposer?: () => void;
  onNotifyToast?: (msg: string) => void;
}

export interface InteractivePropsRig {
  group: THREE.Group;
  hitMeshes: Map<THREE.Object3D, OfficeInteractableId>;
  interactiveSurfaces: Map<THREE.Object3D, InteractiveSurfaceEntry>;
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
  setBookOpen: (open: boolean, pageSpreadIdx?: number) => void;
  animateBookPageFlip: (direction: 'next' | 'prev', onMidFlip: () => void) => void;
  setMonitorsAwake: (awake: boolean) => void;
  setLampOn: (on: boolean) => void;
  setNightLighting: (isNight: boolean) => void;
  handleSurfaceHover: (obj: THREE.Object3D | null, uv?: THREE.Vector2) => string | null;
  handleSurfaceClick: (obj: THREE.Object3D | null, uv?: THREE.Vector2) => boolean;
  refreshPhoneSentBanner: (banner: string) => void;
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

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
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

function triggerResumeDownload(profile: Profile) {
  try {
    api.trackResumeDownload().catch(() => {});
  } catch {
    // Non-blocking metric update
  }
  const url = profile.resumeUrl || '/api/resume/download-file';
  const a = document.createElement('a');
  a.href = url;
  a.download = 'Sagar_Singh_Resume.pdf';
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

function openExternalSafe(url?: string) {
  if (!url) return;
  window.open(url, '_blank', 'noopener,noreferrer');
}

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
  achievements: Achievement[],
  callbacks: OfficePropCallbacks = {}
): InteractivePropsRig {
  const group = new THREE.Group();
  group.name = 'InteractivePropsRig';

  const hitMeshes = new Map<THREE.Object3D, OfficeInteractableId>();
  const interactiveSurfaces = new Map<THREE.Object3D, InteractiveSurfaceEntry>();
  const movableHitMeshes = new Map<THREE.Object3D, MovableItemEntry>();
  const movableItems = new Map<MovablePropId, MovableItemEntry>();
  const disposables: { dispose: () => void }[] = [];

  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // Shared Async Image Cache for Project Thumbnails & Sagar Portrait
  const imageCache = new Map<string, HTMLImageElement>();
  const loadCachedImage = (rawUrl: string | undefined, onReady: () => void): HTMLImageElement | null => {
    if (!rawUrl) return null;
    const resolved = resolveImageUrl(rawUrl);
    if (!resolved) return null;
    const existing = imageCache.get(resolved);
    if (existing) return existing.complete && existing.naturalWidth > 0 ? existing : null;

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => onReady();
    img.src = resolved;
    imageCache.set(resolved, img);
    return null;
  };

  const registerMovable = (
    id: MovablePropId,
    propGroup: THREE.Group,
    radius: number,
    label: string,
    hitTargets: THREE.Object3D[]
  ) => {
    const entry: MovableItemEntry = {
      id,
      group: propGroup,
      defaultPos: propGroup.position.clone(),
      radius,
      label,
    };
    movableItems.set(id, entry);
    hitTargets.forEach((m) => movableHitMeshes.set(m, entry));
  };

  // ===========================================================================
  // 1. DIEGETIC INTERACTIVE MACBOOK PRO (-0.35, 0.753, -1.70) — PROJECTS OS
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
  laptopLidPivot.rotation.x = -0.35;
  laptopGroup.add(laptopLidPivot);

  const lidChassis = new THREE.Mesh(track(new THREE.BoxGeometry(0.36, 0.23, 0.008)), aluMat);
  lidChassis.position.set(0, 0.115, 0);
  lidChassis.castShadow = true;
  laptopLidPivot.add(lidChassis);
  hitMeshes.set(lidChassis, 'laptop');

  const screenBezel = new THREE.Mesh(track(new THREE.BoxGeometry(0.352, 0.222, 0.002)), bezelMat);
  screenBezel.position.set(0, 0.115, 0.0035);
  laptopLidPivot.add(screenBezel);

  // High-res 1024x640 Interactive MacBook Pro Screen Texture
  const laptopCanvas = document.createElement('canvas');
  laptopCanvas.width = 1024;
  laptopCanvas.height = 640;
  const laptopTex = track(new THREE.CanvasTexture(laptopCanvas));
  laptopTex.colorSpace = THREE.SRGBColorSpace;
  laptopTex.anisotropy = 4;

  const laptopScreenMat = track(
    new THREE.MeshStandardMaterial({
      map: laptopTex,
      emissiveMap: laptopTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.32,
      roughness: 0.12,
    })
  );
  const laptopScreen = new THREE.Mesh(track(new THREE.PlaneGeometry(0.335, 0.205)), laptopScreenMat);
  laptopScreen.position.set(0, 0.116, 0.0052);
  laptopLidPivot.add(laptopScreen);
  hitMeshes.set(laptopScreen, 'laptop');

  let activeProjIdx = 0;
  const laptopSurface: InteractiveSurfaceEntry = {
    mesh: laptopScreen,
    width: 1024,
    height: 640,
    hotspots: [],
    hoveredId: null,
    redraw: () => {
      const ctx = laptopCanvas.getContext('2d')!;
      const spots: UVHotspot[] = [];
      const hov = laptopSurface.hoveredId;
      const projList = projects.length > 0 ? projects : [];
      const p = projList[activeProjIdx] || projList[0];

      // Background
      const bg = ctx.createLinearGradient(0, 0, 1024, 640);
      bg.addColorStop(0, '#090c14');
      bg.addColorStop(1, '#111827');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 1024, 640);

      // macOS Window Top Toolbar
      ctx.fillStyle = '#151b29';
      ctx.fillRect(0, 0, 1024, 64);
      ctx.fillStyle = '#f43f5e';
      ctx.beginPath();
      ctx.arc(34, 32, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.arc(58, 32, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#10b981';
      ctx.beginPath();
      ctx.arc(82, 32, 7, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 21px sans-serif';
      ctx.fillText('PORTFOLIO PROJECTS EXPLORER', 112, 39);

      // Prev / Next Project & Close Buttons on Top Bar
      const addBtn = (id: string, label: string, x: number, y: number, w: number, h: number, fill: string, textCol: string, onClick: () => void) => {
        const activeHov = hov === id;
        drawRoundedRect(ctx, x, y, w, h, 10);
        ctx.fillStyle = activeHov ? '#e11d48' : fill;
        ctx.fill();
        ctx.strokeStyle = activeHov ? '#fda4af' : 'rgba(255,255,255,0.16)';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = textCol;
        ctx.font = 'bold 16px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(label, x + w / 2, y + h / 2 + 6);
        ctx.textAlign = 'left';
        spots.push({ id, label, x, y, w, h, onClick });
      };

      if (projList.length > 1) {
        addBtn('prev_proj', '◀ Prev', 630, 14, 96, 36, '#1e293b', '#f8fafc', () => {
          activeProjIdx = (activeProjIdx - 1 + projList.length) % projList.length;
          officeAudio.playSwitchClick();
          laptopSurface.redraw();
        });
        ctx.fillStyle = '#94a3b8';
        ctx.font = 'bold 15px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`${activeProjIdx + 1}/${projList.length}`, 756, 38);
        ctx.textAlign = 'left';
        addBtn('next_proj', 'Next ▶', 786, 14, 96, 36, '#1e293b', '#f8fafc', () => {
          activeProjIdx = (activeProjIdx + 1) % projList.length;
          officeAudio.playSwitchClick();
          laptopSurface.redraw();
        });
      }

      addBtn('close_laptop', '✕ Exit', 906, 14, 98, 36, '#33121b', '#fda4af', () => {
        callbacks.onCloseObject?.();
      });

      if (p) {
        // Left Frame: Actual Project Screenshot
        drawRoundedRect(ctx, 32, 90, 444, 290, 14);
        ctx.fillStyle = '#0f172a';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.12)';
        ctx.lineWidth = 2;
        ctx.stroke();

        const loadedImg = loadCachedImage(p.thumbnailUrl, () => laptopSurface.redraw());
        if (loadedImg) {
          ctx.save();
          drawRoundedRect(ctx, 36, 94, 436, 282, 12);
          ctx.clip();
          const scale = Math.max(436 / loadedImg.width, 282 / loadedImg.height);
          const dw = loadedImg.width * scale;
          const dh = loadedImg.height * scale;
          ctx.drawImage(loadedImg, 36 + (436 - dw) / 2, 94 + (282 - dh) / 2, dw, dh);
          ctx.restore();
        } else {
          ctx.fillStyle = '#1e293b';
          ctx.fillRect(46, 106, 416, 258);
          ctx.fillStyle = '#94a3b8';
          ctx.font = 'bold 18px monospace';
          ctx.fillText(p.category || 'Data Analytics Project', 68, 224);
          ctx.fillStyle = '#f43f5e';
          ctx.fillRect(68, 246, 210, 6);
        }

        // Tech Pills under screenshot
        let px = 32;
        let py = 406;
        (p.technologies || []).slice(0, 6).forEach((tech) => {
          ctx.font = 'bold 14px monospace';
          const tw = ctx.measureText(tech).width + 24;
          if (px + tw > 480) {
            px = 32;
            py += 40;
          }
          drawRoundedRect(ctx, px, py, tw, 30, 8);
          ctx.fillStyle = '#1e293b';
          ctx.fill();
          ctx.fillStyle = '#38bdf8';
          ctx.fillText(tech, px + 12, py + 20);
          px += tw + 10;
        });

        // Right Column: Title, Description, Case Study & Action Buttons
        ctx.fillStyle = '#f43f5e';
        ctx.font = 'bold 14px monospace';
        ctx.fillText((p.category || 'ANALYTICS CASE STUDY').toUpperCase(), 508, 112);

        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 28px sans-serif';
        let ty = drawWrappedText(ctx, p.title, 508, 148, 480, 34, 2);

        ctx.fillStyle = '#cbd5e1';
        ctx.font = '18px sans-serif';
        ty = drawWrappedText(ctx, p.shortDescription, 508, ty + 10, 480, 26, 6);

        if (p.caseStudy?.keyFindings?.[0] || p.caseStudy?.businessProblem) {
          ty += 8;
          ctx.fillStyle = '#34d399';
          ctx.font = 'bold 15px monospace';
          ctx.fillText('KEY IMPACT:', 508, ty);
          ctx.fillStyle = '#e2e8f0';
          ctx.font = '16px sans-serif';
          drawWrappedText(ctx, p.caseStudy.keyFindings?.[0] || p.caseStudy.businessProblem, 508, ty + 24, 480, 22, 3);
        }

        // Clickable Action Buttons inside 3D Laptop Screen
        if (p.githubUrl) {
          addBtn('open_github', 'Open GitHub Repo ↗', 508, 456, 232, 46, '#1e293b', '#ffffff', () => {
            officeAudio.playSwitchClick();
            openExternalSafe(p.githubUrl);
          });
        }
        if (p.liveDemoUrl) {
          addBtn('open_demo', 'Launch Live Demo ↗', 756, 456, 232, 46, '#be123c', '#ffffff', () => {
            officeAudio.playSwitchClick();
            openExternalSafe(p.liveDemoUrl);
          });
        }
      }

      // Bottom Project Dock Selector
      ctx.fillStyle = '#0f1624';
      ctx.fillRect(0, 534, 1024, 106);
      const count = Math.min(projList.length, 5);
      const cardW = count > 0 ? Math.floor((960 - (count - 1) * 14) / count) : 200;
      for (let i = 0; i < count; i++) {
        const item = projList[i];
        const bx = 32 + i * (cardW + 14);
        const selected = i === activeProjIdx;
        const dockHov = hov === `dock_${i}`;
        drawRoundedRect(ctx, bx, 550, cardW, 72, 10);
        ctx.fillStyle = selected ? '#2a121d' : dockHov ? '#1e293b' : '#141c2c';
        ctx.fill();
        ctx.strokeStyle = selected ? '#f43f5e' : 'rgba(255,255,255,0.12)';
        ctx.lineWidth = selected ? 2.5 : 1.5;
        ctx.stroke();
        ctx.fillStyle = selected ? '#fda4af' : '#94a3b8';
        ctx.font = 'bold 11px monospace';
        ctx.fillText(`0${i + 1}`, bx + 12, 572);
        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 14px sans-serif';
        ctx.fillText(item.title.slice(0, 18), bx + 12, 598);
        spots.push({
          id: `dock_${i}`,
          label: `Open ${item.title}`,
          x: bx,
          y: 550,
          w: cardW,
          h: 72,
          onClick: () => {
            activeProjIdx = i;
            officeAudio.playSwitchClick();
            laptopSurface.redraw();
          },
        });
      }

      laptopSurface.hotspots = spots;
      laptopTex.needsUpdate = true;
    },
  };
  interactiveSurfaces.set(laptopScreen, laptopSurface);
  laptopSurface.redraw();

  registerMovable('laptop', laptopGroup, 0.24, 'Laptop', [laptopBase, kb, lidChassis, laptopScreen]);

  // ===========================================================================
  // 2. DIEGETIC INTERACTIVE SMARTPHONE (-0.82, 0.753, -1.38) — CONTACT & MSG
  // ===========================================================================
  const phoneGroup = new THREE.Group();
  const phoneBasePos = new THREE.Vector3(-0.82, DESK_SURFACE_BOUNDS.surfaceY + 0.004, -1.38);
  const phoneBaseRot = new THREE.Euler(0, 0.22, 0);
  phoneGroup.position.copy(phoneBasePos);
  phoneGroup.rotation.copy(phoneBaseRot);
  group.add(phoneGroup);

  const phoneBody = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.11, 0.009, 0.215)),
    track(new THREE.MeshStandardMaterial({ color: 0x161920, roughness: 0.22, metalness: 0.88 }))
  );
  phoneBody.castShadow = true;
  phoneGroup.add(phoneBody);
  hitMeshes.set(phoneBody, 'phone');

  const phoneCanvas = document.createElement('canvas');
  phoneCanvas.width = 512;
  phoneCanvas.height = 896;
  const phoneTex = track(new THREE.CanvasTexture(phoneCanvas));
  phoneTex.colorSpace = THREE.SRGBColorSpace;
  phoneTex.anisotropy = 4;

  const phoneScreenMat = track(
    new THREE.MeshStandardMaterial({
      map: phoneTex,
      emissiveMap: phoneTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.28,
      roughness: 0.08,
    })
  );
  const phoneScreen = new THREE.Mesh(track(new THREE.PlaneGeometry(0.10, 0.20)), phoneScreenMat);
  phoneScreen.rotation.x = -Math.PI / 2;
  phoneScreen.position.y = 0.0052;
  phoneGroup.add(phoneScreen);
  hitMeshes.set(phoneScreen, 'phone');

  let phoneToastText = '';
  const phoneSurface: InteractiveSurfaceEntry = {
    mesh: phoneScreen,
    width: 512,
    height: 896,
    hotspots: [],
    hoveredId: null,
    redraw: () => {
      const ctx = phoneCanvas.getContext('2d')!;
      const spots: UVHotspot[] = [];
      const hov = phoneSurface.hoveredId;

      const bg = ctx.createLinearGradient(0, 0, 0, 896);
      bg.addColorStop(0, '#0a0f1c');
      bg.addColorStop(1, '#12192b');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 512, 896);

      // Status notch pill
      drawRoundedRect(ctx, 186, 16, 140, 24, 12);
      ctx.fillStyle = '#03050a';
      ctx.fill();

      // Contact Header Card
      drawRoundedRect(ctx, 28, 60, 456, 178, 22);
      ctx.fillStyle = '#182236';
      ctx.fill();
      ctx.strokeStyle = 'rgba(244,63,94,0.35)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#e11d48';
      ctx.beginPath();
      ctx.arc(256, 114, 34, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 26px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('SS', 256, 123);

      ctx.font = 'bold 26px sans-serif';
      ctx.fillText(profile.name || 'Sagar Singh', 256, 178);
      ctx.fillStyle = '#fda4af';
      ctx.font = 'bold 14px monospace';
      ctx.fillText(profile.designation || 'Data Analyst & BI Developer', 256, 206);
      ctx.textAlign = 'left';

      const contactCards: Array<{
        id: string;
        k: string;
        v: string;
        accent: string;
        actionLabel: string;
        onClick: () => void;
      }> = [
        {
          id: 'ph_email',
          k: 'DIRECT EMAIL (CLICK TO MAIL / COPY)',
          v: profile.email || 'sagarsingh@example.com',
          accent: '#38bdf8',
          actionLabel: 'Open Mail / Copy Email',
          onClick: () => {
            if (profile.email) {
              navigator.clipboard?.writeText(profile.email).catch(() => {});
              window.location.href = `mailto:${profile.email}`;
              phoneToastText = 'Opening email client & copied address!';
              callbacks.onNotifyToast?.('Email address copied');
              phoneSurface.redraw();
            }
          },
        },
        {
          id: 'ph_linkedin',
          k: 'LINKEDIN PROFILE',
          v: 'Open LinkedIn Network ↗',
          accent: '#0ea5e9',
          actionLabel: 'Open LinkedIn Profile',
          onClick: () => openExternalSafe(profile.linkedinUrl),
        },
        {
          id: 'ph_github',
          k: 'GITHUB REPOSITORIES',
          v: 'Browse Source Code & SQL ↗',
          accent: '#f59e0b',
          actionLabel: 'Open GitHub Profile',
          onClick: () => openExternalSafe(profile.githubUrl),
        },
        {
          id: 'ph_kaggle',
          k: 'KAGGLE & ANALYTICS',
          v: profile.kaggleUrl ? 'Inspect Notebooks & EDA ↗' : `Location: ${profile.location || 'Bengaluru, IN'}`,
          accent: '#10b981',
          actionLabel: profile.kaggleUrl ? 'Open Kaggle Profile' : 'Location Info',
          onClick: () => {
            if (profile.kaggleUrl) openExternalSafe(profile.kaggleUrl);
          },
        },
      ];

      contactCards.forEach((c, idx) => {
        const cy = 260 + idx * 102;
        const isHov = hov === c.id;
        drawRoundedRect(ctx, 28, cy, 456, 86, 16);
        ctx.fillStyle = isHov ? '#23314d' : '#162033';
        ctx.fill();
        ctx.strokeStyle = isHov ? c.accent : 'rgba(255,255,255,0.10)';
        ctx.lineWidth = isHov ? 2.5 : 1.5;
        ctx.stroke();

        ctx.fillStyle = c.accent;
        ctx.fillRect(28, cy + 16, 6, 54);
        ctx.fillStyle = '#94a3b8';
        ctx.font = 'bold 12px monospace';
        ctx.fillText(c.k, 50, cy + 32);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 20px sans-serif';
        ctx.fillText(c.v.slice(0, 34), 50, cy + 64);

        spots.push({
          id: c.id,
          label: c.actionLabel,
          x: 28,
          y: cy,
          w: 456,
          h: 86,
          onClick: () => {
            officeAudio.playSwitchClick();
            c.onClick();
          },
        });
      });

      // Compose Direct Message Button inside Smartphone
      const msgHov = hov === 'ph_msg';
      drawRoundedRect(ctx, 28, 682, 456, 74, 18);
      ctx.fillStyle = msgHov ? '#e11d48' : '#be123c';
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 21px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('✉ Write Direct Message to Sagar', 256, 726);
      spots.push({
        id: 'ph_msg',
        label: 'Compose Direct Message',
        x: 28,
        y: 682,
        w: 456,
        h: 74,
        onClick: () => {
          officeAudio.playPhoneWake();
          callbacks.onOpenMessageComposer?.();
        },
      });

      if (phoneToastText) {
        ctx.fillStyle = '#34d399';
        ctx.font = 'bold 14px sans-serif';
        ctx.fillText(phoneToastText, 256, 786);
      }

      // Bottom Put Down Phone Pill
      const clsHov = hov === 'ph_close';
      drawRoundedRect(ctx, 136, 812, 240, 52, 26);
      ctx.fillStyle = clsHov ? '#334155' : '#1e293b';
      ctx.fill();
      ctx.fillStyle = '#cbd5e1';
      ctx.font = 'bold 17px sans-serif';
      ctx.fillText('Put Down Phone (ESC)', 256, 844);
      ctx.textAlign = 'left';
      spots.push({
        id: 'ph_close',
        label: 'Put Phone Back Down',
        x: 136,
        y: 812,
        w: 240,
        h: 52,
        onClick: () => callbacks.onCloseObject?.(),
      });

      phoneSurface.hotspots = spots;
      phoneTex.needsUpdate = true;
    },
  };
  interactiveSurfaces.set(phoneScreen, phoneSurface);
  phoneSurface.redraw();

  registerMovable('phone', phoneGroup, 0.14, 'Smartphone', [phoneBody, phoneScreen]);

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
  // 3. DIEGETIC HARDCOVER RESUME BOOK (0.18, 0.755, -1.42) — IN-PAGE TURN & PDF
  // ===========================================================================
  const bookGroup = new THREE.Group();
  bookGroup.position.set(0.18, DESK_SURFACE_BOUNDS.surfaceY + 0.002, -1.42);
  bookGroup.rotation.y = -0.06;
  group.add(bookGroup);

  const leatherCoverMat = track(new THREE.MeshStandardMaterial({ color: 0x1a2636, roughness: 0.65, metalness: 0.08 }));
  const pageStackMat = track(new THREE.MeshStandardMaterial({ color: 0xf4eee0, roughness: 0.85 }));

  const backCover = new THREE.Mesh(track(new THREE.BoxGeometry(0.47, 0.008, 0.33)), leatherCoverMat);
  backCover.position.set(0, 0.004, 0);
  backCover.castShadow = true;
  bookGroup.add(backCover);
  hitMeshes.set(backCover, 'resume');

  const pageBlockGeo = track(new THREE.BoxGeometry(0.215, 0.014, 0.31));
  const leftBlock = new THREE.Mesh(pageBlockGeo, pageStackMat);
  leftBlock.position.set(-0.114, 0.013, 0);
  const rightBlock = new THREE.Mesh(pageBlockGeo, pageStackMat);
  rightBlock.position.set(0.114, 0.013, 0);
  bookGroup.add(leftBlock, rightBlock);
  hitMeshes.set(leftBlock, 'resume');
  hitMeshes.set(rightBlock, 'resume');

  const leftCanvas = document.createElement('canvas');
  leftCanvas.width = 768;
  leftCanvas.height = 1024;
  const rightCanvas = document.createElement('canvas');
  rightCanvas.width = 768;
  rightCanvas.height = 1024;

  const leftTex = track(new THREE.CanvasTexture(leftCanvas));
  leftTex.colorSpace = THREE.SRGBColorSpace;
  leftTex.anisotropy = 4;
  const rightTex = track(new THREE.CanvasTexture(rightCanvas));
  rightTex.colorSpace = THREE.SRGBColorSpace;
  rightTex.anisotropy = 4;

  const bookLeftPageMat = track(new THREE.MeshStandardMaterial({ map: leftTex, roughness: 0.78 }));
  const bookRightPageMat = track(new THREE.MeshStandardMaterial({ map: rightTex, roughness: 0.78 }));

  const pagePlaneGeo = track(new THREE.PlaneGeometry(0.212, 0.302));
  const leftPageMesh = new THREE.Mesh(pagePlaneGeo, bookLeftPageMat);
  leftPageMesh.rotation.x = -Math.PI / 2;
  leftPageMesh.position.set(-0.114, 0.0215, 0);
  const rightPageMesh = new THREE.Mesh(pagePlaneGeo, bookRightPageMat);
  rightPageMesh.rotation.x = -Math.PI / 2;
  rightPageMesh.position.set(0.114, 0.0215, 0);
  bookGroup.add(leftPageMesh, rightPageMesh);
  hitMeshes.set(leftPageMesh, 'resume');
  hitMeshes.set(rightPageMesh, 'resume');

  const bookTurnPivot = new THREE.Group();
  bookTurnPivot.position.set(0, 0.0225, 0);
  bookTurnPivot.visible = false;
  bookGroup.add(bookTurnPivot);
  const turnGeo = track(new THREE.PlaneGeometry(0.212, 0.302, 8, 2));
  turnGeo.translate(0.106, 0, 0);
  const turnMat = track(new THREE.MeshStandardMaterial({ color: 0xfaf6ee, roughness: 0.8, side: THREE.DoubleSide }));
  const turnMesh = new THREE.Mesh(turnGeo, turnMat);
  turnMesh.rotation.x = -Math.PI / 2;
  bookTurnPivot.add(turnMesh);

  const bookCoverPivot = new THREE.Group();
  bookCoverPivot.position.set(-0.005, 0.0225, 0);
  bookCoverPivot.rotation.z = -Math.PI + 0.08;
  bookGroup.add(bookCoverPivot);
  const frontCoverGeo = track(new THREE.BoxGeometry(0.23, 0.006, 0.325));
  frontCoverGeo.translate(-0.115, 0, 0);
  const frontCover = new THREE.Mesh(frontCoverGeo, leatherCoverMat);
  frontCover.castShadow = true;
  bookCoverPivot.add(frontCover);
  hitMeshes.set(frontCover, 'resume');

  let currentBookSpread = 0;
  let bookStateData = { profile, skills, projects, education, achievements };
  let isFlipping = false;

  const triggerBookFlip = (dir: 'next' | 'prev') => {
    const nextSpread = dir === 'next' ? Math.min(1, currentBookSpread + 1) : Math.max(0, currentBookSpread - 1);
    if (nextSpread === currentBookSpread || isFlipping) return;
    officeAudio.playPageTurn();
    isFlipping = true;
    bookTurnPivot.visible = true;
    bookTurnPivot.rotation.z = dir === 'next' ? 0.05 : Math.PI - 0.05;
    let midDone = false;
    gsap.to(bookTurnPivot.rotation, {
      z: dir === 'next' ? Math.PI - 0.05 : 0.05,
      duration: 0.45,
      ease: 'power2.inOut',
      onUpdate: () => {
        if (!midDone && Math.abs(bookTurnPivot.rotation.z - Math.PI / 2) < 0.25) {
          midDone = true;
          currentBookSpread = nextSpread;
          leftBookSurface.redraw();
          rightBookSurface.redraw();
        }
      },
      onComplete: () => {
        if (!midDone) {
          currentBookSpread = nextSpread;
          leftBookSurface.redraw();
          rightBookSurface.redraw();
        }
        bookTurnPivot.visible = false;
        isFlipping = false;
      },
    });
  };

  const drawBookSide = (
    canvas: HTMLCanvasElement,
    tex: THREE.CanvasTexture,
    side: 'left' | 'right',
    hoveredId: string | null
  ): UVHotspot[] => {
    const ctx = canvas.getContext('2d')!;
    const spots: UVHotspot[] = [];
    const { profile: p, skills: sk, projects: pr, education: ed, achievements: ac } = bookStateData;

    ctx.fillStyle = '#faf5eb';
    ctx.fillRect(0, 0, 768, 1024);

    // Paper Spine Shadow
    const sg = ctx.createLinearGradient(side === 'left' ? 700 : 0, 0, side === 'left' ? 768 : 68, 0);
    sg.addColorStop(0, side === 'left' ? 'rgba(0,0,0,0)' : 'rgba(20,16,12,0.16)');
    sg.addColorStop(1, side === 'left' ? 'rgba(20,16,12,0.16)' : 'rgba(0,0,0,0)');
    ctx.fillStyle = sg;
    ctx.fillRect(side === 'left' ? 700 : 0, 0, 68, 1024);

    ctx.strokeStyle = '#d6c9b4';
    ctx.lineWidth = 3;
    ctx.strokeRect(32, 32, 704, 960);

    ctx.fillStyle = '#be123c';
    ctx.fillRect(54, 60, 660, 5);

    const addBookBtn = (id: string, label: string, x: number, y: number, w: number, h: number, fill: string, textCol: string, onClick: () => void) => {
      const hOn = hoveredId === id;
      drawRoundedRect(ctx, x, y, w, h, 10);
      ctx.fillStyle = hOn ? '#be123c' : fill;
      ctx.fill();
      ctx.strokeStyle = hOn ? '#be123c' : '#cbd5e1';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = hOn ? '#ffffff' : textCol;
      ctx.font = 'bold 18px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, x + w / 2, y + h / 2 + 6);
      ctx.textAlign = 'left';
      spots.push({ id, label, x, y, w, h, onClick });
    };

    let cy = 110;
    const xPad = 56;
    const wContent = 640;

    if (currentBookSpread === 0 && side === 'left') {
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 34px Georgia, serif';
      ctx.fillText((p.name || 'SAGAR SINGH').toUpperCase(), xPad, cy);
      cy += 34;
      ctx.fillStyle = '#be123c';
      ctx.font = 'bold 17px monospace';
      ctx.fillText(p.designation || 'Data Analyst & BI Developer', xPad, cy);
      cy += 32;
      ctx.fillStyle = '#475569';
      ctx.font = '16px monospace';
      ctx.fillText(`${p.email || ''}  ·  ${p.location || ''}`, xPad, cy);
      cy += 48;

      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 20px sans-serif';
      ctx.fillText('PROFESSIONAL SUMMARY', xPad, cy);
      cy += 30;
      ctx.fillStyle = '#334155';
      ctx.font = '20px Georgia, serif';
      cy = drawWrappedText(ctx, p.aboutBio || p.intro, xPad, cy, wContent, 30, 10);

      cy += 34;
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 20px sans-serif';
      ctx.fillText('VERIFIED IMPACT METRICS', xPad, cy);
      cy += 34;
      ctx.fillStyle = '#1e293b';
      ctx.font = 'bold 18px monospace';
      const stLines = [
        `• Rows & Records Analyzed: ${p.stats?.rowsProcessed || '150K+'}`,
        `• Executive BI Dashboards: ${p.stats?.dashboardsDelivered || 6}+`,
        `• Pipeline Forecast Accuracy: ${p.stats?.forecastAccuracy || '98.5%'}`,
      ];
      stLines.forEach((ln) => {
        ctx.fillText(ln, xPad, cy);
        cy += 34;
      });
    } else if (currentBookSpread === 0 && side === 'right') {
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 22px sans-serif';
      ctx.fillText('CORE ANALYTICS & TECH SKILLS', xPad, cy);
      cy += 34;
      sk.slice(0, 6).forEach((s) => {
        ctx.fillStyle = '#be123c';
        ctx.font = 'bold 18px sans-serif';
        ctx.fillText(`${s.name}  —  ${s.proficiencyLevel}`, xPad, cy);
        cy += 24;
        ctx.fillStyle = '#475569';
        ctx.font = '16px monospace';
        ctx.fillText((s.toolsUsed || []).slice(0, 5).join(' · '), xPad + 12, cy);
        cy += 34;
      });

      cy += 22;
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 22px sans-serif';
      ctx.fillText('EDUCATION HISTORY', xPad, cy);
      cy += 32;
      ed.slice(0, 3).forEach((edu) => {
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 18px sans-serif';
        ctx.fillText(edu.degree, xPad, cy);
        cy += 24;
        ctx.fillStyle = '#475569';
        ctx.font = '17px Georgia, serif';
        ctx.fillText(`${edu.institution} (${edu.period})`, xPad, cy);
        cy += 22;
        if (edu.gradeGpa) {
          ctx.fillStyle = '#64748b';
          ctx.font = 'bold 15px monospace';
          ctx.fillText(edu.gradeGpa, xPad, cy);
          cy += 28;
        }
      });
    } else if (currentBookSpread === 1 && side === 'left') {
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 22px sans-serif';
      ctx.fillText('SELECTED PORTFOLIO PROJECTS', xPad, cy);
      cy += 40;
      pr.slice(0, 4).forEach((proj) => {
        ctx.fillStyle = '#be123c';
        ctx.font = 'bold 20px sans-serif';
        ctx.fillText(proj.title.slice(0, 40), xPad, cy);
        cy += 26;
        ctx.fillStyle = '#334155';
        ctx.font = '17px Georgia, serif';
        cy = drawWrappedText(ctx, proj.shortDescription, xPad, cy, wContent, 24, 3);
        ctx.fillStyle = '#475569';
        ctx.font = 'bold 14px monospace';
        ctx.fillText(`Stack: ${(proj.technologies || []).slice(0, 5).join(', ')}`, xPad, cy);
        cy += 40;
      });
    } else {
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 22px sans-serif';
      ctx.fillText('CERTIFICATIONS & HONORS', xPad, cy);
      cy += 38;
      ac.slice(0, 5).forEach((ach) => {
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 19px sans-serif';
        ctx.fillText(ach.title.slice(0, 42), xPad, cy);
        cy += 24;
        ctx.fillStyle = '#be123c';
        ctx.font = 'bold 15px monospace';
        ctx.fillText(`${ach.issuer} · ${ach.issueDate}`, xPad, cy);
        cy += 24;
        ctx.fillStyle = '#334155';
        ctx.font = '16px Georgia, serif';
        cy = drawWrappedText(ctx, ach.description || '', xPad, cy, wContent, 22, 2);
        cy += 26;
      });
    }

    // Bottom Navigation & Close / Download PDF controls INSIDE paper pages!
    if (side === 'left') {
      if (currentBookSpread > 0) {
        addBookBtn('book_prev', '◀ Prev Page', 54, 902, 180, 56, '#efe7d8', '#0f172a', () => triggerBookFlip('prev'));
      }
      addBookBtn('book_close', '✕ Close Book', 488, 902, 210, 56, '#e2e8f0', '#334155', () => callbacks.onCloseObject?.());
    } else {
      addBookBtn('book_pdf', '⬇ Official PDF', 56, 902, 224, 56, '#0f172a', '#ffffff', () => {
        officeAudio.playSwitchClick();
        triggerResumeDownload(p);
      });
      if (currentBookSpread < 1) {
        addBookBtn('book_next', 'Next Page ▶', 518, 902, 196, 56, '#efe7d8', '#0f172a', () => triggerBookFlip('next'));
      }
    }

    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 14px monospace';
    ctx.textAlign = 'center';
    const pg = currentBookSpread * 2 + (side === 'left' ? 1 : 2);
    ctx.fillText(`Page ${pg} of 4`, 384, 984);
    ctx.textAlign = 'left';

    tex.needsUpdate = true;
    return spots;
  };

  const leftBookSurface: InteractiveSurfaceEntry = {
    mesh: leftPageMesh,
    width: 768,
    height: 1024,
    hotspots: [],
    hoveredId: null,
    redraw: () => {
      leftBookSurface.hotspots = drawBookSide(leftCanvas, leftTex, 'left', leftBookSurface.hoveredId);
    },
  };
  const rightBookSurface: InteractiveSurfaceEntry = {
    mesh: rightPageMesh,
    width: 768,
    height: 1024,
    hotspots: [],
    hoveredId: null,
    redraw: () => {
      rightBookSurface.hotspots = drawBookSide(rightCanvas, rightTex, 'right', rightBookSurface.hoveredId);
    },
  };
  interactiveSurfaces.set(leftPageMesh, leftBookSurface);
  interactiveSurfaces.set(rightPageMesh, rightBookSurface);
  leftBookSurface.redraw();
  rightBookSurface.redraw();

  registerMovable('resume', bookGroup, 0.25, 'Resume Book', [backCover, leftBlock, rightBlock, leftPageMesh, rightPageMesh, frontCover]);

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

  const handle = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.024, 0.006, 8, 16, Math.PI)),
    track(new THREE.MeshStandardMaterial({ color: 0xf3f0e8, roughness: 0.22 }))
  );
  handle.rotation.z = -Math.PI / 2;
  handle.position.set(0.041, 0.058, 0);

  mugGroup.add(coasterMesh, mugBody, coffeeDisc, handle);
  registerMovable('mug', mugGroup, 0.09, 'Coffee Mug', [coasterMesh, mugBody, coffeeDisc, handle]);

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
  // 5. MOVABLE PEN CUP & BIOLOGICAL DESK PLANT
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
  registerMovable('pencup', pencupGroup, 0.08, 'Pen Holder', [cupMesh]);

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
  registerMovable('deskplant', deskPlantGroup, 0.10, 'Desk Plant', [potMesh, ...deskLeafMeshes]);

  // ===========================================================================
  // 6. DIEGETIC DUAL WORKSTATION ANALYTICS MONITORS (4.01, 1.08, 1.55 +/- 0.42)
  // ===========================================================================
  const monLCanvas = document.createElement('canvas');
  monLCanvas.width = 1024;
  monLCanvas.height = 640;
  const monRCanvas = document.createElement('canvas');
  monRCanvas.width = 1024;
  monRCanvas.height = 640;

  const monLTex = track(new THREE.CanvasTexture(monLCanvas));
  monLTex.colorSpace = THREE.SRGBColorSpace;
  monLTex.anisotropy = 4;
  const monRTex = track(new THREE.CanvasTexture(monRCanvas));
  monRTex.colorSpace = THREE.SRGBColorSpace;
  monRTex.anisotropy = 4;

  const monitorLeftMat = track(
    new THREE.MeshStandardMaterial({
      map: monLTex,
      emissiveMap: monLTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.30,
      roughness: 0.15,
    })
  );
  const monitorRightMat = track(
    new THREE.MeshStandardMaterial({
      map: monRTex,
      emissiveMap: monRTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.30,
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

  let monSkillFilter: 'all' | 'bi' | 'sql' | 'code' = 'all';
  const monLSurface: InteractiveSurfaceEntry = {
    mesh: monL,
    width: 1024,
    height: 640,
    hotspots: [],
    hoveredId: null,
    redraw: () => {
      const ctx = monLCanvas.getContext('2d')!;
      const spots: UVHotspot[] = [];
      const hov = monLSurface.hoveredId;

      ctx.fillStyle = '#0a0f1a';
      ctx.fillRect(0, 0, 1024, 640);
      ctx.fillStyle = '#131b2c';
      ctx.fillRect(0, 0, 1024, 66);
      ctx.fillStyle = '#f43f5e';
      ctx.fillRect(24, 20, 10, 26);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 22px sans-serif';
      ctx.fillText('TECHNICAL STACK & ANALYTICS PROFICIENCY', 48, 41);

      const cats: Array<{ id: 'all' | 'bi' | 'sql' | 'code'; label: string }> = [
        { id: 'all', label: 'All Stack' },
        { id: 'bi', label: 'Power BI' },
        { id: 'sql', label: 'SQL/DB' },
        { id: 'code', label: 'Python/Code' },
      ];
      cats.forEach((c, ci) => {
        const bx = 540 + ci * 116;
        const active = monSkillFilter === c.id;
        const h = hov === `cat_${c.id}`;
        drawRoundedRect(ctx, bx, 15, 106, 36, 8);
        ctx.fillStyle = active ? '#be123c' : h ? '#26334d' : '#1b2436';
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 14px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(c.label, bx + 53, 39);
        ctx.textAlign = 'left';
        spots.push({
          id: `cat_${c.id}`,
          label: `Filter: ${c.label}`,
          x: bx,
          y: 15,
          w: 106,
          h: 36,
          onClick: () => {
            monSkillFilter = c.id;
            officeAudio.playSwitchClick();
            monLSurface.redraw();
          },
        });
      });

      const filtered = skills.filter((s) => {
        if (monSkillFilter === 'all') return true;
        const n = (s.name + ' ' + (s.toolsUsed || []).join(' ')).toLowerCase();
        if (monSkillFilter === 'bi') return /bi|excel|visual|tableau|dashboard/.test(n);
        if (monSkillFilter === 'sql') return /sql|mysql|db|etl|warehous/.test(n);
        return /python|pandas|numpy|js|react|git/.test(n);
      });

      filtered.slice(0, 6).forEach((s, i) => {
        const col = i % 2;
        const row = Math.floor(i / 2);
        const cx = 36 + col * 484;
        const cy = 94 + row * 168;
        drawRoundedRect(ctx, cx, cy, 464, 148, 14);
        ctx.fillStyle = '#121a29';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.10)';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 21px sans-serif';
        ctx.fillText(s.name, cx + 22, cy + 40);
        ctx.fillStyle = '#38bdf8';
        ctx.font = 'bold 15px monospace';
        ctx.fillText(s.proficiencyLevel || 'Advanced', cx + 330, cy + 40);

        const levelPctMap: Record<string, number> = { Expert: 0.94, Advanced: 0.86, Intermediate: 0.74, Beginner: 0.58 };
        const pct = levelPctMap[s.proficiencyLevel] || 0.84;
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(cx + 22, cy + 58, 420, 12);
        ctx.fillStyle = i % 2 === 0 ? '#f43f5e' : '#38bdf8';
        ctx.fillRect(cx + 22, cy + 58, 420 * pct, 12);

        ctx.fillStyle = '#94a3b8';
        ctx.font = '15px monospace';
        ctx.fillText((s.toolsUsed || []).slice(0, 4).join('  ·  '), cx + 22, cy + 106);
      });

      monLSurface.hotspots = spots;
      monLTex.needsUpdate = true;
    },
  };

  let monRMode: 'kpi' | 'sql' = 'kpi';
  const monRSurface: InteractiveSurfaceEntry = {
    mesh: monR,
    width: 1024,
    height: 640,
    hotspots: [],
    hoveredId: null,
    redraw: () => {
      const ctx = monRCanvas.getContext('2d')!;
      const spots: UVHotspot[] = [];
      const hov = monRSurface.hoveredId;

      ctx.fillStyle = '#090e18';
      ctx.fillRect(0, 0, 1024, 640);
      ctx.fillStyle = '#131b2c';
      ctx.fillRect(0, 0, 1024, 66);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(24, 20, 10, 26);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 22px sans-serif';
      ctx.fillText('LIVE SQL & TELEMETRY WORKBENCH', 48, 41);

      const addRBtn = (id: string, label: string, x: number, w: number, active: boolean, onClick: () => void) => {
        drawRoundedRect(ctx, x, 15, w, 36, 8);
        ctx.fillStyle = active ? '#0284c7' : hov === id ? '#26334d' : '#1b2436';
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 14px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(label, x + w / 2, 39);
        ctx.textAlign = 'left';
        spots.push({ id, label, x, y: 15, w, h: 36, onClick });
      };

      addRBtn('tab_kpi', 'KPI Telemetry', 600, 142, monRMode === 'kpi', () => {
        monRMode = 'kpi';
        officeAudio.playSwitchClick();
        monRSurface.redraw();
      });
      addRBtn('tab_sql', 'SQL & Python', 754, 142, monRMode === 'sql', () => {
        monRMode = 'sql';
        officeAudio.playSwitchClick();
        monRSurface.redraw();
      });
      addRBtn('close_mon', '✕ Close', 908, 92, false, () => callbacks.onCloseObject?.());

      if (monRMode === 'sql') {
        drawRoundedRect(ctx, 36, 94, 952, 510, 16);
        ctx.fillStyle = '#0f1624';
        ctx.fill();
        ctx.strokeStyle = 'rgba(56,189,248,0.28)';
        ctx.lineWidth = 2;
        ctx.stroke();

        const lines = [
          '-- Enterprise Revenue & Cohort Performance Star Schema',
          'SELECT d.region_name, COUNT(DISTINCT f.order_id) AS orders,',
          '       ROUND(SUM(f.net_sales), 2) AS revenue_usd,',
          '       ROUND(AVG(f.margin_pct), 2) AS avg_margin',
          'FROM analytics.fact_sales f',
          'JOIN analytics.dim_geography d ON f.geo_id = d.geo_id',
          'WHERE f.order_year >= 2024',
          'GROUP BY d.region_name ORDER BY revenue_usd DESC;',
          '',
          '# Verified Python Exploratory Cohort Script',
          'df_kpi = df.groupby("segment")["net"].agg(["sum", "mean", "count"])',
          `# Accuracy validated at ${profile.stats?.forecastAccuracy || '98.5%'} across ${profile.stats?.rowsProcessed || '150K+'} rows.`,
        ];
        ctx.font = '20px monospace';
        lines.forEach((ln, idx) => {
          ctx.fillStyle = ln.startsWith('--') || ln.startsWith('#')
            ? '#34d399'
            : /\b(SELECT|FROM|JOIN|WHERE|GROUP|BY|ORDER|DESC|COUNT|SUM|AVG)\b/.test(ln)
              ? '#38bdf8'
              : '#e2e8f0';
          ctx.fillText(ln, 64, 146 + idx * 36);
        });
      } else {
        const cards = [
          { k: 'RECORDS PROCESSED', v: profile.stats?.rowsProcessed || '150K+', col: '#f43f5e' },
          { k: 'BI DASHBOARDS', v: `${profile.stats?.dashboardsDelivered || 6}+`, col: '#38bdf8' },
          { k: 'FORECAST ACCURACY', v: profile.stats?.forecastAccuracy || '98.5%', col: '#10b981' },
        ];
        cards.forEach((c, idx) => {
          const cx = 36 + idx * 324;
          drawRoundedRect(ctx, cx, 94, 304, 118, 14);
          ctx.fillStyle = '#121a29';
          ctx.fill();
          ctx.fillStyle = c.col;
          ctx.fillRect(cx, 94, 8, 118);
          ctx.fillStyle = '#94a3b8';
          ctx.font = 'bold 14px monospace';
          ctx.fillText(c.k, cx + 26, 134);
          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 34px sans-serif';
          ctx.fillText(c.v, cx + 26, 184);
        });

        drawRoundedRect(ctx, 36, 236, 952, 368, 16);
        ctx.fillStyle = '#121a29';
        ctx.fill();
        ctx.fillStyle = '#94a3b8';
        ctx.font = 'bold 16px monospace';
        ctx.fillText('SKILL MASTERY & PIPELINE OUTPUT INDEX', 64, 276);

        skills.slice(0, 7).forEach((s, i) => {
          const barW = 92;
          const bx = 74 + i * 126;
          const levelPctMap: Record<string, number> = { Expert: 0.94, Advanced: 0.86, Intermediate: 0.74, Beginner: 0.58 };
          const pct = levelPctMap[s.proficiencyLevel] || 0.84;
          const bh = pct * 210;
          ctx.fillStyle = i % 2 === 0 ? '#f43f5e' : '#38bdf8';
          ctx.fillRect(bx, 520 - bh, barW, bh);
          ctx.fillStyle = '#e2e8f0';
          ctx.font = 'bold 13px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(s.name.slice(0, 11), bx + barW / 2, 552);
          ctx.fillStyle = '#94a3b8';
          ctx.fillText(`${Math.round(pct * 100)}%`, bx + barW / 2, 506 - bh);
          ctx.textAlign = 'left';
        });
      }

      monRSurface.hotspots = spots;
      monRTex.needsUpdate = true;
    },
  };
  interactiveSurfaces.set(monL, monLSurface);
  interactiveSurfaces.set(monR, monRSurface);
  monLSurface.redraw();
  monRSurface.redraw();

  // ===========================================================================
  // 7. WEST WALL CREDENTIALS & EDUCATION GALLERY BOARD + EAST WALL PORTRAIT
  // ===========================================================================
  const certCanvas = document.createElement('canvas');
  certCanvas.width = 1024;
  certCanvas.height = 720;
  const certTex = track(new THREE.CanvasTexture(certCanvas));
  certTex.colorSpace = THREE.SRGBColorSpace;
  certTex.anisotropy = 4;

  const certBoardMat = track(
    new THREE.MeshStandardMaterial({
      map: certTex,
      emissiveMap: certTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.14,
      roughness: 0.45,
    })
  );
  const certBoardMesh = new THREE.Mesh(track(new THREE.PlaneGeometry(1.16, 0.82)), certBoardMat);
  certBoardMesh.position.set(-4.395, 1.54, -2.68);
  certBoardMesh.rotation.y = Math.PI / 2;
  group.add(certBoardMesh);
  hitMeshes.set(certBoardMesh, 'bookshelf');

  let galleryTab: 'education' | 'certs' = 'education';
  const certGallerySurface: InteractiveSurfaceEntry = {
    mesh: certBoardMesh,
    width: 1024,
    height: 720,
    hotspots: [],
    hoveredId: null,
    redraw: () => {
      const ctx = certCanvas.getContext('2d')!;
      const spots: UVHotspot[] = [];
      const hov = certGallerySurface.hoveredId;

      ctx.fillStyle = '#f8f5ec';
      ctx.fillRect(0, 0, 1024, 720);
      ctx.strokeStyle = '#92723c';
      ctx.lineWidth = 10;
      ctx.strokeRect(16, 16, 992, 688);
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 3;
      ctx.strokeRect(30, 30, 964, 660);

      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 26px Georgia, serif';
      ctx.fillText('CREDENTIALS, EDUCATION & NCC HONORS', 56, 86);

      const addTab = (id: string, label: string, x: number, w: number, active: boolean, onClick: () => void) => {
        drawRoundedRect(ctx, x, 50, w, 46, 10);
        ctx.fillStyle = active ? '#be123c' : hov === id ? '#334155' : '#e2e8f0';
        ctx.fill();
        ctx.fillStyle = active || hov === id ? '#ffffff' : '#0f172a';
        ctx.font = 'bold 16px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(label, x + w / 2, 79);
        ctx.textAlign = 'left';
        spots.push({ id, label, x, y: 50, w, h: 46, onClick });
      };

      addTab('tab_edu', 'Education Degrees', 526, 196, galleryTab === 'education', () => {
        galleryTab = 'education';
        officeAudio.playPageTurn();
        certGallerySurface.redraw();
      });
      addTab('tab_cert', 'Certifications & NCC', 734, 200, galleryTab === 'certs', () => {
        galleryTab = 'certs';
        officeAudio.playPageTurn();
        certGallerySurface.redraw();
      });
      addTab('tab_cls', '✕', 944, 42, false, () => callbacks.onCloseObject?.());

      ctx.fillStyle = '#be123c';
      ctx.fillRect(56, 114, 912, 4);

      if (galleryTab === 'education') {
        education.slice(0, 3).forEach((edu, i) => {
          const cy = 148 + i * 176;
          drawRoundedRect(ctx, 56, cy, 912, 152, 14);
          ctx.fillStyle = '#ffffff';
          ctx.fill();
          ctx.strokeStyle = '#d6c9b4';
          ctx.lineWidth = 2;
          ctx.stroke();

          ctx.fillStyle = '#be123c';
          ctx.font = 'bold 16px monospace';
          ctx.fillText(`${edu.period}  ·  ${edu.location}`, 84, cy + 36);
          ctx.fillStyle = '#0f172a';
          ctx.font = 'bold 24px sans-serif';
          ctx.fillText(edu.degree, 84, cy + 72);
          ctx.fillStyle = '#334155';
          ctx.font = '19px Georgia, serif';
          ctx.fillText(`${edu.institution}   ${edu.gradeGpa ? `| ${edu.gradeGpa}` : ''}`, 84, cy + 106);
          ctx.fillStyle = '#64748b';
          ctx.font = '16px sans-serif';
          ctx.fillText((edu.description || '').slice(0, 88), 84, cy + 136);
        });
      } else {
        achievements.slice(0, 4).forEach((ach, i) => {
          const col = i % 2;
          const row = Math.floor(i / 2);
          const cx = 56 + col * 466;
          const cy = 148 + row * 260;
          drawRoundedRect(ctx, cx, cy, 446, 236, 14);
          ctx.fillStyle = '#ffffff';
          ctx.fill();
          ctx.strokeStyle = '#d6c9b4';
          ctx.lineWidth = 2;
          ctx.stroke();

          ctx.fillStyle = '#be123c';
          ctx.font = 'bold 14px monospace';
          ctx.fillText(`${ach.category || 'Verified'} · ${ach.issueDate}`, cx + 24, cy + 36);
          ctx.fillStyle = '#0f172a';
          ctx.font = 'bold 20px sans-serif';
          drawWrappedText(ctx, ach.title, cx + 24, cy + 68, 398, 26, 2);
          ctx.fillStyle = '#475569';
          ctx.font = 'bold 15px serif';
          ctx.fillText(ach.issuer || '', cx + 24, cy + 132);
          ctx.fillStyle = '#334155';
          ctx.font = '15px sans-serif';
          drawWrappedText(ctx, ach.description || '', cx + 24, cy + 162, 398, 20, 2);

          if (ach.credentialUrl) {
            const cHov = hov === `cred_${i}`;
            drawRoundedRect(ctx, cx + 24, cy + 190, 180, 34, 8);
            ctx.fillStyle = cHov ? '#be123c' : '#0f172a';
            ctx.fill();
            ctx.fillStyle = '#ffffff';
            ctx.font = 'bold 13px sans-serif';
            ctx.fillText('Verify Credential ↗', cx + 42, cy + 212);
            spots.push({
              id: `cred_${i}`,
              label: `Verify ${ach.title}`,
              x: cx + 24,
              y: cy + 190,
              w: 180,
              h: 34,
              onClick: () => openExternalSafe(ach.credentialUrl),
            });
          }
        });
      }

      certGallerySurface.hotspots = spots;
      certTex.needsUpdate = true;
    },
  };
  interactiveSurfaces.set(certBoardMesh, certGallerySurface);
  certGallerySurface.redraw();

  const invisMat = track(new THREE.MeshBasicMaterial({ visible: false }));
  const shelfHitbox = new THREE.Mesh(track(new THREE.BoxGeometry(0.55, 2.8, 2.8)), invisMat);
  shelfHitbox.position.set(-4.20, 1.4, 0.0);
  group.add(shelfHitbox);
  hitMeshes.set(shelfHitbox, 'bookshelf');

  // Executive Leather Chair Hit Volume
  const chairHitbox = new THREE.Mesh(track(new THREE.BoxGeometry(0.72, 1.25, 0.72)), invisMat);
  chairHitbox.position.set(-0.35, 0.62, -2.48);
  group.add(chairHitbox);
  hitMeshes.set(chairHitbox, 'chair');

  // East Wall Interactive Framed Portrait & About Me Gallery (facing -X)
  const photoCanvas = document.createElement('canvas');
  photoCanvas.width = 1024;
  photoCanvas.height = 720;
  const photoTex = track(new THREE.CanvasTexture(photoCanvas));
  photoTex.colorSpace = THREE.SRGBColorSpace;
  photoTex.anisotropy = 4;

  const photoFrameMesh = new THREE.Mesh(
    track(new THREE.PlaneGeometry(0.92, 0.66)),
    track(
      new THREE.MeshStandardMaterial({
        map: photoTex,
        emissiveMap: photoTex,
        emissive: new THREE.Color(0xffffff),
        emissiveIntensity: 0.14,
        roughness: 0.40,
      })
    )
  );
  photoFrameMesh.position.set(4.405, 1.75, -1.35);
  photoFrameMesh.rotation.y = -Math.PI / 2;
  group.add(photoFrameMesh);
  hitMeshes.set(photoFrameMesh, 'photo');

  let photoViewTab: 'bio' | 'highlights' = 'bio';
  const photoSurface: InteractiveSurfaceEntry = {
    mesh: photoFrameMesh,
    width: 1024,
    height: 720,
    hotspots: [],
    hoveredId: null,
    redraw: () => {
      const ctx = photoCanvas.getContext('2d')!;
      const spots: UVHotspot[] = [];
      const hov = photoSurface.hoveredId;

      ctx.fillStyle = '#f5f1e6';
      ctx.fillRect(0, 0, 1024, 720);
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 14;
      ctx.strokeRect(10, 10, 1004, 700);

      // Left Matte Portrait
      drawRoundedRect(ctx, 42, 46, 360, 628, 12);
      ctx.fillStyle = '#0f172a';
      ctx.fill();
      const portrait = loadCachedImage(profile.avatarUrl || '/profile-transparent-open.png', () => photoSurface.redraw())
        || loadCachedImage('/profile-transparent-open.png', () => photoSurface.redraw());
      if (portrait) {
        ctx.save();
        drawRoundedRect(ctx, 50, 54, 344, 612, 10);
        ctx.clip();
        const sc = Math.max(344 / portrait.width, 612 / portrait.height);
        const dw = portrait.width * sc;
        const dh = portrait.height * sc;
        ctx.drawImage(portrait, 50 + (344 - dw) / 2, 54 + (612 - dh) / 2, dw, dh);
        ctx.restore();
      }

      // Right Side Bio & Tabs
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 34px Georgia, serif';
      ctx.fillText(profile.name || 'Sagar Singh', 436, 94);
      ctx.fillStyle = '#be123c';
      ctx.font = 'bold 17px monospace';
      ctx.fillText(`${profile.designation || 'Data Analyst & BI'} · ${profile.location || 'Bengaluru'}`, 436, 126);

      const addPTab = (id: string, label: string, x: number, w: number, active: boolean, onClick: () => void) => {
        drawRoundedRect(ctx, x, 146, w, 40, 8);
        ctx.fillStyle = active ? '#be123c' : hov === id ? '#cbd5e1' : '#e2e8f0';
        ctx.fill();
        ctx.fillStyle = active ? '#ffffff' : '#0f172a';
        ctx.font = 'bold 15px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(label, x + w / 2, 172);
        ctx.textAlign = 'left';
        spots.push({ id, label, x, y: 146, w, h: 40, onClick });
      };

      addPTab('pbio', 'About Me', 436, 150, photoViewTab === 'bio', () => {
        photoViewTab = 'bio';
        officeAudio.playSwitchClick();
        photoSurface.redraw();
      });
      addPTab('phigh', 'Highlights', 600, 160, photoViewTab === 'highlights', () => {
        photoViewTab = 'highlights';
        officeAudio.playSwitchClick();
        photoSurface.redraw();
      });
      addPTab('pcls', '✕ Close', 862, 114, false, () => callbacks.onCloseObject?.());

      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(436, 202, 540, 2);

      if (photoViewTab === 'bio') {
        ctx.fillStyle = '#1e293b';
        ctx.font = '21px Georgia, serif';
        drawWrappedText(ctx, profile.aboutBio || profile.intro, 436, 242, 540, 32, 12);
      } else {
        const items = profile.aboutDetails?.highlights?.length
          ? profile.aboutDetails.highlights
          : [
              `Education: ${education[0]?.degree || 'BCA Data Analytics'} (${education[0]?.institution || 'Presidency College'})`,
              `Analytics Output: ${profile.stats?.rowsProcessed || '150K+'} rows across ${profile.stats?.dashboardsDelivered || 6}+ dashboards`,
              `Forecast Accuracy: ${profile.stats?.forecastAccuracy || '98.5%'} validated BI & SQL models`,
            ];
        let hy = 248;
        items.slice(0, 5).forEach((b) => {
          ctx.fillStyle = '#be123c';
          ctx.font = 'bold 20px sans-serif';
          ctx.fillText('▸', 436, hy);
          ctx.fillStyle = '#1e293b';
          ctx.font = '19px sans-serif';
          hy = drawWrappedText(ctx, b, 464, hy, 512, 26, 3) + 18;
        });
      }

      photoSurface.hotspots = spots;
      photoTex.needsUpdate = true;
    },
  };
  interactiveSurfaces.set(photoFrameMesh, photoSurface);
  photoSurface.redraw();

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

  let lampActiveState = true;

  const findHotspotAtUV = (entry: InteractiveSurfaceEntry, uv: THREE.Vector2): UVHotspot | null => {
    const cx = uv.x * entry.width;
    const cy = (1 - uv.y) * entry.height;
    return (
      entry.hotspots.find((h) => cx >= h.x && cx <= h.x + h.w && cy >= h.y && cy <= h.y + h.h) || null
    );
  };

  return {
    group,
    hitMeshes,
    interactiveSurfaces,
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
      gsap.to(laptopLidPivot.rotation, { x: open ? -1.88 : -0.35, duration: 0.65, ease: 'power2.out' });
      gsap.to(laptopScreenMat, { emissiveIntensity: open ? 0.85 : 0.32, duration: 0.5 });
      if (open) laptopSurface.redraw();
    },
    setPhonePickedUp: (picked: boolean) => {
      gsap.to(phoneGroup.position, {
        x: phoneBasePos.x,
        y: picked ? DESK_SURFACE_BOUNDS.surfaceY + 0.44 : phoneBasePos.y,
        z: picked ? phoneBasePos.z + 0.14 : phoneBasePos.z,
        duration: 0.55,
        ease: 'power2.out',
      });
      gsap.to(phoneGroup.rotation, {
        x: picked ? Math.PI * 0.47 : phoneBaseRot.x,
        y: picked ? 0 : phoneBaseRot.y,
        z: 0,
        duration: 0.55,
        ease: 'power2.out',
      });
      gsap.to(phoneScreenMat, { emissiveIntensity: picked ? 0.90 : 0.28, duration: 0.4 });
      if (picked) {
        phoneToastText = '';
        phoneSurface.redraw();
      }
    },
    setBookOpen: (open: boolean, pageSpreadIdx = 0) => {
      currentBookSpread = pageSpreadIdx;
      gsap.to(bookCoverPivot.rotation, { z: open ? 0 : -Math.PI + 0.08, duration: 0.72, ease: 'power2.inOut' });
      if (open) {
        leftBookSurface.redraw();
        rightBookSurface.redraw();
      }
    },
    animateBookPageFlip: (dir, onMidFlip) => {
      triggerBookFlip(dir);
      onMidFlip();
    },
    setMonitorsAwake: (awake: boolean) => {
      gsap.to([monitorLeftMat, monitorRightMat], { emissiveIntensity: awake ? 0.88 : 0.30, duration: 0.45 });
      if (awake) {
        monLSurface.redraw();
        monRSurface.redraw();
      }
    },
    setLampOn: (on: boolean) => {
      lampActiveState = on;
      gsap.to(lampLight, { intensity: on ? 1.85 : 0.0, duration: 0.25 });
    },
    setNightLighting: (isNight: boolean) => {
      gsap.to(lampLight, { intensity: lampActiveState ? (isNight ? 2.1 : 1.05) : 0.0, duration: 0.4 });
      gsap.to(floorLampLight, { intensity: isNight ? 1.55 : 0.42, duration: 0.4 });
      gsap.to([monitorLeftMat, monitorRightMat], { emissiveIntensity: isNight ? 0.45 : 0.30, duration: 0.4 });
    },
    handleSurfaceHover: (obj, uv) => {
      // Clear previous hover state cleanly when cursor moves off an interactive surface
      interactiveSurfaces.forEach((surf) => {
        if (surf.mesh !== obj && surf.hoveredId !== null) {
          surf.hoveredId = null;
          surf.redraw();
        }
      });
      if (!obj || !uv) return null;
      const entry = interactiveSurfaces.get(obj);
      if (!entry) return null;
      const hitSpot = findHotspotAtUV(entry, uv);
      const nextHovId = hitSpot ? hitSpot.id : null;
      if (entry.hoveredId !== nextHovId) {
        entry.hoveredId = nextHovId;
        entry.redraw();
      }
      return hitSpot ? hitSpot.label : null;
    },
    handleSurfaceClick: (obj, uv) => {
      if (!obj || !uv) return false;
      const entry = interactiveSurfaces.get(obj);
      if (!entry) return false;
      const hitSpot = findHotspotAtUV(entry, uv);
      if (hitSpot) {
        hitSpot.onClick();
        return true;
      }
      return false;
    },
    refreshPhoneSentBanner: (banner: string) => {
      phoneToastText = banner;
      phoneSurface.redraw();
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
      let cx = Math.max(DESK_SURFACE_BOUNDS.minX + entry.radius * 0.5, Math.min(DESK_SURFACE_BOUNDS.maxX - entry.radius * 0.5, x));
      let cz = Math.max(DESK_SURFACE_BOUNDS.minZ + entry.radius * 0.5, Math.min(DESK_SURFACE_BOUNDS.maxZ - entry.radius * 0.5, z));

      // Non-overlapping separation between desk props so items never clip into each other!
      movableItems.forEach((other, oid) => {
        if (oid === id) return;
        const dx = cx - other.group.position.x;
        const dz = cz - other.group.position.z;
        const dist = Math.hypot(dx, dz);
        const minSep = entry.radius + other.radius;
        if (dist < minSep && dist > 1e-4) {
          cx = other.group.position.x + (dx / dist) * minSep;
          cz = other.group.position.z + (dz / dist) * minSep;
        }
      });

      entry.group.position.x = Math.max(DESK_SURFACE_BOUNDS.minX, Math.min(DESK_SURFACE_BOUNDS.maxX, cx));
      entry.group.position.z = Math.max(DESK_SURFACE_BOUNDS.minZ, Math.min(DESK_SURFACE_BOUNDS.maxZ, cz));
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

      gsap.to(entry.group.position, {
        y: restY,
        duration: 0.28,
        ease: 'bounce.out',
        onComplete: () => officeAudio.playWoodDrop(),
      });

      if (id === 'phone') {
        phoneBasePos.x = entry.group.position.x;
        phoneBasePos.z = entry.group.position.z;
      }
      if (id === 'laptop' || id === 'phone' || id === 'resume') {
        const zSpec = INTERACTION_ZONES.find((z) => z.id === id);
        if (zSpec) {
          zSpec.zoneCenter.x = entry.group.position.x;
          zSpec.zoneCenter.z = entry.group.position.z + 0.18;
          zSpec.cameraLookAt.x = entry.group.position.x;
          zSpec.cameraLookAt.z = entry.group.position.z + (id === 'phone' ? 0.14 : 0);
          zSpec.cameraPos.x = entry.group.position.x;
          zSpec.cameraPos.z = entry.group.position.z + (id === 'resume' ? 0.26 : id === 'phone' ? 0.60 : 0.62);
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
        if (id === 'phone') phoneBasePos.copy(entry.defaultPos);
        const zSpec = INTERACTION_ZONES.find((z) => z.id === id);
        if (zSpec) {
          zSpec.zoneCenter.x = entry.defaultPos.x;
          zSpec.zoneCenter.z = entry.defaultPos.z + 0.18;
          zSpec.cameraLookAt.x = entry.defaultPos.x;
          zSpec.cameraLookAt.z = entry.defaultPos.z + (id === 'phone' ? 0.14 : 0);
          zSpec.cameraPos.x = entry.defaultPos.x;
          zSpec.cameraPos.z = entry.defaultPos.z + (id === 'resume' ? 0.26 : id === 'phone' ? 0.60 : 0.62);
        }
      });
      officeAudio.playWoodDrop();
    },
    updateScienceEffects: (elapsed: number, plantMeshes: THREE.Object3D[]) => {
      steamSprites.forEach((item, idx) => {
        const phase = (elapsed * 0.28 + item.offset) % 1.0;
        item.sprite.position.y = 0.11 + phase * 0.26;
        item.sprite.position.x = Math.sin(elapsed * 1.4 + idx) * 0.012 * phase + item.drift * 0.008;
        item.sprite.position.z = Math.cos(elapsed * 1.1 + idx) * 0.010 * phase;
        item.sprite.scale.setScalar(0.042 + phase * 0.065);
        (item.sprite.material as THREE.SpriteMaterial).opacity = Math.sin(phase * Math.PI) * 0.28;
      });
      deskLeafMeshes.forEach((leaf, idx) => {
        leaf.rotation.z = Math.sin(elapsed * 1.35 + idx * 0.9) * 0.045;
      });
      plantMeshes.forEach((pm, idx) => {
        pm.rotation.z = Math.sin(elapsed * 0.95 + idx * 0.7) * 0.025;
      });
    },
    renderBookSpreadTextures: (spreadIdx, p, s, pr, ed, ac) => {
      currentBookSpread = spreadIdx;
      bookStateData = { profile: p, skills: s, projects: pr, education: ed, achievements: ac };
      leftBookSurface.redraw();
      rightBookSurface.redraw();
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
