import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import { randomUUID, createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const execFileAsync = promisify(execFile);
const PUBLIC_DIR = path.join(ROOT, 'public');
const DATA_DIR = process.env.DEVFORGE_DATA_DIR
  ? path.resolve(process.env.DEVFORGE_DATA_DIR)
  : path.join(ROOT, 'data');
const STORAGE_DIR = process.env.DEVFORGE_STORAGE_DIR
  ? path.resolve(process.env.DEVFORGE_STORAGE_DIR)
  : path.join(ROOT, 'storage', 'uploads');
const DB_FILE = path.join(DATA_DIR, 'db.json');

loadEnv(path.join(ROOT, '.env'));

const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT || 4173);
const MAX_UPLOAD_BYTES = Math.max(1, Number(process.env.MAX_UPLOAD_MB || 500)) * 1024 * 1024;
const MAX_PROJECT_EXPORT_BYTES = 2 * 1024 * 1024 * 1024;
const MAX_BACKUP_ARCHIVE_BYTES = MAX_PROJECT_EXPORT_BYTES + 32 * 1024 * 1024;
const APP_VERSION = '0.5.74';
let activeApiRequests = 0;
let backupRestoreLock = false;
let backupRestoreDrain = null;
const AI_PROVIDER = (process.env.AI_PROVIDER || 'atlas').toLowerCase();
const ATLAS_BASE_URL = (process.env.ATLAS_BASE_URL || 'http://127.0.0.1:3210').replace(/\/+$/, '');
const OLLAMA_BASE_URL = (process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434').replace(/\/+$/, '');
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'qwen3:1.7b';
const OLLAMA_TIMEOUT_MS = Number(process.env.OLLAMA_TIMEOUT_MS || 120000);
const COMFYUI_BASE_URL = (() => {
  const fallback = 'http://127.0.0.1:8188';
  try {
    const parsed = new URL(process.env.COMFYUI_BASE_URL || fallback);
    if (parsed.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname)) return fallback;
    return parsed.origin;
  } catch { return fallback; }
})();
let COMFYUI_CHECKPOINT_NAME = cleanText(process.env.COMFYUI_CHECKPOINT_NAME || '', 180);
const COMFYUI_GENERATION_TIMEOUT_MS = Math.max(60000, Number(process.env.COMFYUI_GENERATION_TIMEOUT_MS || 420000));
const TRIPOSR_GENERATION_TIMEOUT_MS = Math.max(180000, Number(process.env.TRIPOSR_GENERATION_TIMEOUT_MS || 1200000));
const MODELADO_GENERATION_TIMEOUT_MS = Math.max(180000, Number(process.env.MODELADO_GENERATION_TIMEOUT_MS || 1200000));
const activeImageGenerations = new Set();
const activeModelGenerations = new Set();

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.fbx': 'application/octet-stream',
  '.obj': 'text/plain; charset=utf-8',
  '.mtl': 'text/plain; charset=utf-8',
  '.stl': 'model/stl',
  '.dae': 'model/vnd.collada+xml',
  '.blend': 'application/octet-stream',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.zip': 'application/zip',
  '.tga': 'image/x-tga',
  '.psd': 'image/vnd.adobe.photoshop'
};

function loadEnv(filePath) {
  if (!fs.existsSync(filePath)) return;
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim().replace(/^\uFEFF/, '');
    if (!trimmed || trimmed.startsWith('#')) continue;
    const index = trimmed.indexOf('=');
    if (index < 1) continue;
    const key = trimmed.slice(0, index).trim();
    const value = trimmed.slice(index + 1).trim().replace(/^['"]|['"]$/g, '');
    if (!(key in process.env)) process.env[key] = value;
  }
}

async function ensureStorage() {
  await fsp.mkdir(DATA_DIR, { recursive: true });
  await fsp.mkdir(STORAGE_DIR, { recursive: true });
  try {
    await fsp.access(DB_FILE);
  } catch {
    await fsp.writeFile(DB_FILE, JSON.stringify({ projects: [], assets: [], gameContent: [], projectInventories: {}, projectWallets: {}, projectProfiles: {}, craftingHistory: [], atlasConversationId: null }, null, 2));
  }
}

async function readStore() {
  try {
    const raw = await fsp.readFile(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      projects: Array.isArray(parsed.projects) ? parsed.projects : [],
      assets: Array.isArray(parsed.assets) ? parsed.assets : [],
      gameContent: Array.isArray(parsed.gameContent) ? parsed.gameContent : [],
      projectInventories: parsed.projectInventories && typeof parsed.projectInventories === 'object' && !Array.isArray(parsed.projectInventories) ? parsed.projectInventories : {},
      projectWallets: parsed.projectWallets && typeof parsed.projectWallets === 'object' && !Array.isArray(parsed.projectWallets)
        ? Object.fromEntries(Object.entries(parsed.projectWallets).map(([projectId, wallet]) => [projectId, {
            balance: Number.isSafeInteger(wallet?.balance) && wallet.balance >= 0 && wallet.balance <= 999999999 ? wallet.balance : 0,
            history: Array.isArray(wallet?.history) ? wallet.history.slice(-100) : []
          }]))
        : {},
      projectProfiles: parsed.projectProfiles && typeof parsed.projectProfiles === 'object' && !Array.isArray(parsed.projectProfiles) ? parsed.projectProfiles : {},
      craftingHistory: Array.isArray(parsed.craftingHistory) ? parsed.craftingHistory.slice(-500) : [],
      atlasConversationId: typeof parsed.atlasConversationId === 'string' ? parsed.atlasConversationId : null,
      atlasTaskConversations: parsed.atlasTaskConversations && typeof parsed.atlasTaskConversations === 'object' && !Array.isArray(parsed.atlasTaskConversations)
        ? Object.fromEntries(Object.entries(parsed.atlasTaskConversations)
            .filter(([key, value]) => /^[a-z0-9:_-]{1,120}$/i.test(key) && typeof value === 'string')
            .slice(-40))
        : {}
    };
  } catch (error) {
    console.error('Não foi possível ler data/db.json:', error.message);
    throw new Error('O arquivo de dados está inválido. Faça uma cópia de segurança e verifique data/db.json.');
  }
}

async function writeStore(store) {
  const tempFile = `${DB_FILE}.tmp`;
  await fsp.writeFile(tempFile, JSON.stringify(store, null, 2), 'utf8');
  await fsp.rename(tempFile, DB_FILE);
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(body);
}

function sendError(res, statusCode, message) {
  sendJson(res, statusCode, { error: message });
}

async function readJson(req, maxBytes = 1024 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) throw Object.assign(new Error('A solicitação é muito grande.'), { statusCode: 413 });
    chunks.push(chunk);
  }
  if (size === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw Object.assign(new Error('JSON inválido.'), { statusCode: 400 });
  }
}

function cleanText(value, maxLength = 500) {
  return String(value ?? '').trim().slice(0, maxLength);
}

function cleanFolderPath(value, maxLength = 300) {
  const segments = String(value ?? '').replaceAll(String.fromCharCode(92), '/').split('/');
  return segments.map(part => {
    let safe = cleanText(part, 80);
    for (const invalid of ['<', '>', ':', '"', '|', '?', '*']) safe = safe.replaceAll(invalid, '-');
    return safe.replace(/^[. ]+|[. ]+$/g, '');
  }).filter(Boolean).slice(0, 8).join('/').slice(0, maxLength);
}

function safeFolderSegment(value) {
  let safe = cleanText(value, 80);
  for (const invalid of ['<', '>', ':', '"', '|', '?', '*', '/']) safe = safe.replaceAll(invalid, '-');
  safe = safe.replaceAll(String.fromCharCode(92), '-').replace(/^[. ]+|[. ]+$/g, '');
  return safe.slice(0, 80) || 'Sem nome';
}

const GAME_CONTENT_FOLDER_GROUPS = { weapon: 'Armas', armor: 'Armaduras', character: 'Personagens', enemy: 'Inimigos', skill: 'Habilidades e Efeitos', quest: 'Missões', item: 'Itens', recipe: 'Receitas', dialogue: 'Diálogos', lore: 'Lore' };
const GAME_CONTENT_FOLDER_SUBTYPES = {
  sword: 'Espadas', greatsword: 'Espadões', daggers: 'Adagas', bow: 'Arcos', staff: 'Cajados',
  spear: 'Lanças', axe: 'Machados', mace: 'Maças', helmet: 'Capacetes', chest: 'Peitorais',
  gloves: 'Luvas', legs: 'Calças', boots: 'Botas', shield: 'Escudos',
  playable: 'Jogáveis', npc: 'NPCs', companion: 'Companheiros', merchant: 'Comerciantes', villager: 'Habitantes',
  beast: 'Feras', undead: 'Mortos-vivos', humanoid: 'Humanoides', demon: 'Demônios', boss: 'Chefes', construct: 'Construtos',
  active: 'Ativas', passive: 'Passivas', ultimate: 'Definitivas', buff: 'Bônus', debuff: 'Penalidades', heal: 'Cura', damage_over_time: 'Dano Contínuo', crowd_control: 'Controle', shield: 'Escudos', mobility: 'Mobilidade',
  main: 'Principais', side: 'Secundárias', daily: 'Diárias', weekly: 'Semanais', bounty: 'Contratos', event: 'Eventos', tutorial: 'Tutoriais',
  ore: 'Minérios', wood: 'Madeiras', stone: 'Pedras', leather: 'Couros', herb: 'Ervas', gem: 'Gemas', essence: 'Essências', crafted_material: 'Materiais Processados',
  potion: 'Poções', food: 'Alimentos', scroll: 'Pergaminhos', quest_item: 'Itens de Missão', currency: 'Moedas', misc: 'Diversos',
  other: 'Outros',
  smithing: 'Ferraria', alchemy: 'Alquimia', cooking: 'Culinária', refining: 'Refinamento', enchanting: 'Encantamento',
  greeting: 'Saudações', dialogue_quest: 'Missões', shop: 'Comércio', combat: 'Combate', farewell: 'Despedidas', ambient: 'Ambientais', choice: 'Escolhas',
  world: 'Mundo', history: 'História', location: 'Locais', faction: 'Facções', culture: 'Culturas', artifact: 'Artefatos', legend: 'Lendas', document: 'Documentos'
};


const GAME_CONTENT_REFERENCE_SHAPES = {
  sword: {
    identity: 'ONE complete medieval LONGSWORD with a long broad exposed STEEL BLADE as its dominant feature. The blade is a single straight pointed piece of metal and occupies about 72 to 75 percent of the complete sword length. At the base of that blade is one simple crossguard; directly behind it is a short, narrow, clearly separate leather-wrapped handgrip; the grip ends in one small distinct pommel. The handgrip and pommel together are only the short hilt, about 25 to 28 percent of the total length. Show the entire sword, blade AND hilt, as one connected traditional weapon.',
    exclusions: 'pistol, handgun, revolver, gun, firearm, rifle, shotgun, submachine gun, bow, staff, spear, axe, mace, dagger, knife, scabbard, sheath, sword case, shield, banner, decorative panel, ornamental column, futuristic hybrid weapon, mechanical weapon, second sword, paired swords, dual swords, crossed swords, crossed blades, crisscrossed swords, X-shaped weapon, X-shaped blade arrangement, handle only, isolated sword hilt, hilt-only object, sword grip close-up, missing blade, absent blade'
  },
  greatsword: {
    identity: 'ONE oversized TWO-HANDED GREATSWORD. It must have a very long broad metal blade, a large crossguard, a long two-handed grip and a pommel. Its unmistakable silhouette is a huge sword blade, not a gun.',
    exclusions: 'pistol, handgun, revolver, gun, firearm, rifle, shotgun, submachine gun, silencer, suppressor, barrel, muzzle, trigger, magazine, pistol grip, stock, bow, spear, axe'
  },
  daggers: {
    identity: 'A PAIR OF TWO SHORT DAGGERS, both fully visible. Each dagger must have a short pointed metal blade, a small guard and a compact handle. They are handheld bladed weapons, not guns.',
    exclusions: 'pistol, handgun, revolver, gun, firearm, rifle, shotgun, silencer, suppressor, barrel, muzzle, trigger, magazine, pistol grip, stock, sword, greatsword, bow'
  },
  bow: {
    identity: 'ONE fantasy ARCHERY BOW. It must have a clearly curved flexible bow stave and a visible taut bowstring connecting both ends. A bow has no barrel, trigger or firearm mechanism.',
    exclusions: 'pistol, handgun, revolver, gun, firearm, rifle, shotgun, silencer, suppressor, barrel, muzzle, trigger, magazine, pistol grip, stock, crossbow, sword'
  },
  staff: {
    identity: 'ONE long upright MAGIC STAFF, a slender full-length shaft with a distinct magical headpiece or ornament at its top and a terminal end at the bottom. It is a fantasy staff, not a firearm.',
    exclusions: 'pistol, handgun, revolver, gun, firearm, rifle, shotgun, silencer, suppressor, barrel, muzzle, trigger, magazine, pistol grip, stock, sword, bow'
  },
  spear: {
    identity: 'ONE long POLEARM SPEAR. It must have a long straight shaft and a clearly visible pointed metal spearhead at one end. The shaft and spearhead define its silhouette.',
    exclusions: 'pistol, handgun, revolver, gun, firearm, rifle, shotgun, silencer, suppressor, barrel, muzzle, trigger, magazine, pistol grip, stock, sword, bow'
  },
  axe: {
    identity: 'ONE fantasy MELEE AXE. It must have a clear axe head with one or two broad cutting blades mounted perpendicular to a long handle. The axe head and handle must both be visible.',
    exclusions: 'pistol, handgun, revolver, gun, firearm, rifle, shotgun, silencer, suppressor, barrel, muzzle, trigger, magazine, pistol grip, stock, sword, bow'
  },
  mace: {
    identity: 'ONE fantasy MELEE MACE. It must have a solid impact head with distinct flanges, spikes or a reinforced striking surface mounted on a handle. It is not a gun.',
    exclusions: 'pistol, handgun, revolver, gun, firearm, rifle, shotgun, silencer, suppressor, barrel, muzzle, trigger, magazine, pistol grip, stock, sword, bow'
  },
  helmet: {
    identity: 'ONE piece of fantasy HEAD ARMOR: a single helmet. Show a wearable protective shell with a visible opening, visor or face guard. Do not show a weapon.',
    exclusions: 'pistol, gun, firearm, rifle, shotgun, sword, blade, bow, spear, axe, shield, full character, mannequin, human head'
  },
  chest: {
    identity: 'ONE piece of fantasy TORSO ARMOR: a single breastplate or cuirass, front-facing, with a clear neck opening, shoulder/side contours and torso-shaped protective plates. Do not show a weapon or a full character.',
    exclusions: 'pistol, gun, firearm, rifle, shotgun, sword, blade, bow, spear, axe, shield, full character, mannequin, human body'
  },
  gloves: {
    identity: 'EXACTLY TWO matching fantasy ARMORED GAUNTLETS: one left glove and one right glove. Both are complete wearable gloves, the same size, with each full shape connected from wrist cuff to fingertips. On EACH glove show a palm/backhand shape, one thumb, four separate armored fingers, articulated metal finger plates, knuckle protection, a broad hand plate and a layered wrist cuff. The five digits must remain attached to the palm. Keep the glove silhouette clear and recognizable; no person or weapon.',
    exclusions: 'pistol, gun, firearm, rifle, shotgun, sword, blade, bow, spear, axe, shield, full character, mannequin, bare human skin, exposed flesh, human arms, human forearms, clenched fists, extra hands, extra arms, floating hands, disconnected armor pieces'
  },
  legs: {
    identity: 'ONE matching pair of fantasy LEG ARMOR, with two separate leg guards or greaves, knee protection and shin plates. Do not show a weapon or a full character.',
    exclusions: 'pistol, gun, firearm, rifle, shotgun, sword, blade, bow, spear, axe, shield, full character, mannequin, human body'
  },
  boots: {
    identity: 'ONE PAIR OF fantasy ARMORED BOOTS, left and right together, each with a distinct foot shape, ankle protection and sole. Do not show a weapon or a full character.',
    exclusions: 'pistol, gun, firearm, rifle, shotgun, sword, blade, bow, spear, axe, shield, full character, mannequin, human legs'
  },
  shield: {
    identity: 'ONE fantasy DEFENSIVE SHIELD, a broad solid protective plate with a clear outer silhouette, front-facing emblem or surface detail, rim and visible central boss or handle structure. It is not a weapon that fires projectiles.',
    exclusions: 'pistol, handgun, revolver, gun, firearm, rifle, shotgun, silencer, suppressor, barrel, muzzle, trigger, magazine, sword, bow, spear, axe'
  },
  other: {
    identity: 'ONE single fantasy game equipment object matching the registered item type and description. Its physical design must clearly match the registered category.',
    exclusions: 'unrelated equipment categories, duplicate items, firearm parts, random props'
  }
};



const GAME_CONTENT_REFERENCE_VIEWS = {
  sword: 'WIDE LANDSCAPE SIDE VIEW: one complete traditional longsword fills most of the horizontal frame. The long pointed steel blade runs straight from the far LEFT for roughly three quarters of the sword length. At the RIGHT end, show the small normal crossguard, a SHORT separate leather handgrip, and a small pommel. The blade must be much longer than the entire hilt. Keep every part visible from blade tip to pommel, with no cropping. One sword on one straight horizontal axis; no second sword, no crossed blades, no X shape, no diagonal perspective.',
  greatsword: 'LOCKED VIEW: strict flat side profile of the entire greatsword, horizontal left-to-right, blade tip LEFT and long handle/pommel RIGHT, camera perpendicular to the broad blade face, straight level axis, almost orthographic. No diagonal tilt, no dramatic rotation, no foreshortening.',
  daggers: 'LOCKED VIEW: show exactly two separate daggers side by side, parallel and horizontal, both tips pointing LEFT and both handles on the RIGHT, equal scale and fully visible, flat side profiles, camera perpendicular to the blades. No crossed blades, no diagonal placement, no perspective distortion.',
  bow: 'LOCKED VIEW: one bow standing perfectly upright, top limb up and lower limb down, bowstring clearly visible connecting both tips, front view with a nearly orthographic camera. No diagonal tilt, no extreme perspective.',
  staff: 'LOCKED VIEW: one complete magic staff standing perfectly vertical, ornament/head at the TOP and the bottom end at the BOTTOM, straight front view, nearly orthographic, entire shaft visible. No diagonal tilt or extreme perspective.',
  spear: 'LOCKED VIEW: one complete spear standing perfectly vertical, spearhead at the TOP and the straight shaft extending to the BOTTOM, front/side profile with almost orthographic perspective. No diagonal tilt or foreshortening.',
  axe: 'LOCKED VIEW: one complete axe upright, handle vertical, axe head across the TOP portion, full handle extending straight down, clear side/front profile, nearly orthographic. No diagonal tilt or dramatic perspective.',
  mace: 'LOCKED VIEW: one complete mace upright, striking head at the TOP and handle extending straight down, front/side profile, nearly orthographic, full length visible. No diagonal tilt.',
  helmet: 'LOCKED VIEW: one helmet facing directly toward the camera, front view, level and symmetrical, eye/visor opening facing forward, nearly orthographic. No tilted camera and no dramatic rotation.',
  chest: 'LOCKED VIEW: one breastplate facing directly toward the camera, straight-on frontal view, upright and symmetrical, neck opening at the TOP and waist edge at the BOTTOM, nearly orthographic. No three-quarter twist or dramatic angle.',
  gloves: 'PAIR VIEW: exactly two matching armored gloves, one left and one right, laid side by side in the same plane. Both gloves must be the SAME size and at the SAME camera distance; neither may be enlarged in the foreground or reduced in the background. Keep a small gap between them and allow only a slight opposing tilt. Show each complete glove from wrist cuff to every fingertip, with all five digits attached to its palm. Both must be fully inside the frame and equally detailed; no overlap, no third glove, no extra object.',
  legs: 'LOCKED VIEW: one matching pair of leg armor pieces standing upright side by side, knee sections at the TOP and shin guards down, front view, parallel alignment and equal scale. No crossed legs, no diagonal tilt.',
  boots: 'LOCKED VIEW: exactly one matching pair of armored boots side by side, both toes pointing toward the camera, upright on the same level baseline, mild front view, equal scale and spacing. No walking pose, no tilted camera.',
  shield: 'LOCKED VIEW: one shield upright and facing directly toward the camera, centered symmetrical frontal view, top edge level, almost orthographic, full outline visible. No dramatic rotation or perspective.',
  other: 'LOCKED VIEW: simple catalog product view, camera level with the object, nearly orthographic, minimal perspective, straight horizontal or vertical alignment according to the object natural shape. No dramatic rotation, diagonal tilt or foreshortening.'
};


function gameContentFolderPath(type, subtype, name) {
  return cleanFolderPath([
    'Itens do Jogo',
    GAME_CONTENT_FOLDER_GROUPS[type] || 'Outros',
    GAME_CONTENT_FOLDER_SUBTYPES[subtype] || 'Outros',
    safeFolderSegment(name)
  ].join('/'));
}

const GAME_CONTENT_SUBTYPES = {
  weapon: ['sword', 'greatsword', 'daggers', 'bow', 'staff', 'spear', 'axe', 'mace', 'other'],
  armor: ['helmet', 'chest', 'gloves', 'legs', 'boots', 'shield', 'other'],
  character: ['playable', 'npc', 'companion', 'merchant', 'villager', 'other'],
  enemy: ['beast', 'undead', 'humanoid', 'demon', 'boss', 'construct', 'other'],
  skill: ['active', 'passive', 'ultimate', 'buff', 'debuff', 'heal', 'damage_over_time', 'crowd_control', 'shield', 'mobility', 'other'],
  quest: ['main', 'side', 'daily', 'weekly', 'bounty', 'event', 'tutorial', 'other'],
  item: ['ore', 'wood', 'stone', 'leather', 'herb', 'gem', 'essence', 'crafted_material', 'potion', 'food', 'scroll', 'quest_item', 'currency', 'misc'],
  recipe: ['smithing', 'alchemy', 'cooking', 'refining', 'enchanting', 'other'],
  dialogue: ['greeting', 'dialogue_quest', 'shop', 'combat', 'farewell', 'ambient', 'choice', 'other'],
  lore: ['world', 'history', 'location', 'faction', 'culture', 'artifact', 'legend', 'document', 'other']
};
const GAME_CONTENT_STAT_LIMITS = {
  weapon: { damage: 100000, attackSpeed: 100, range: 100000, weight: 100000, criticalChance: 100 },
  armor: { defense: 100000, weight: 100000, physicalResistance: 100, magicResistance: 100 },
  character: { health: 100000, stamina: 100000, strength: 9999, dexterity: 9999, intelligence: 9999, defense: 100000, movementSpeed: 100 },
  enemy: { enemyHealth: 100000, enemyDamage: 100000, enemyAttackSpeed: 100, enemyDefense: 100000, enemyMovementSpeed: 100, detectionRange: 100000, attackRange: 100000, xpReward: 10000000 },
  skill: { power: 100000, resourceCost: 100000, cooldown: 86400, duration: 86400, range: 100000, areaRadius: 100000, castTime: 3600, tickInterval: 3600, maxStacks: 1000 },
  quest: {},
  item: {},
  recipe: {}, dialogue: {}, lore: {}
};
const GAME_CONTENT_RARITIES = ['common', 'uncommon', 'rare', 'epic', 'legendary'];
const GAME_CONTENT_MODEL_EXTENSIONS = new Set(['glb', 'gltf', 'fbx', 'obj', 'stl', 'dae', 'blend', 'usd', 'usdz']);
const GAME_CONTENT_IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg']);

function buildGameContentRecord(body, store, existing = null) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw Object.assign(new Error('Dados do item inválidos.'), { statusCode: 400 });
  }
  const type = cleanText(body.type ?? existing?.type, 20);
  if (!Object.hasOwn(GAME_CONTENT_SUBTYPES, type)) {
    throw Object.assign(new Error('Escolha um tipo válido: arma, armadura, personagem, inimigo, habilidade/efeito, missão, item, receita, diálogo ou lore.'), { statusCode: 400 });
  }

  const projectId = cleanText(body.projectId ?? existing?.projectId, 64);
  if (!store.projects.some(project => project.id === projectId)) {
    throw Object.assign(new Error('Selecione um projeto válido.'), { statusCode: 400 });
  }

  const name = cleanText(body.name ?? existing?.name, 120);
  if (!name) throw Object.assign(new Error('Dê um nome ao item.'), { statusCode: 400 });

  const subtype = cleanText(body.subtype ?? existing?.subtype, 30);
  if (!GAME_CONTENT_SUBTYPES[type].includes(subtype)) {
    throw Object.assign(new Error('Escolha uma categoria válida para o tipo de conteúdo selecionado.'), { statusCode: 400 });
  }

  const rarity = cleanText(body.rarity ?? existing?.rarity ?? 'common', 20);
  if (!GAME_CONTENT_RARITIES.includes(rarity)) {
    throw Object.assign(new Error('Escolha uma raridade válida.'), { statusCode: 400 });
  }

  const rawLinkedAssetId = Object.hasOwn(body, 'linkedAssetId') ? body.linkedAssetId : existing?.linkedAssetId;
  const linkedAssetId = ['skill', 'quest', 'recipe', 'dialogue', 'lore'].includes(type) ? null : (cleanText(rawLinkedAssetId, 64) || null);
  if (linkedAssetId) {
    const linkedAsset = store.assets.find(asset => asset.id === linkedAssetId);
    const latestVersionName = linkedAsset ? (getAssetVersions(linkedAsset).at(-1)?.name || linkedAsset.name || '') : '';
    const extension = path.extname(latestVersionName).slice(1).toLowerCase();
    if (!linkedAsset || linkedAsset.projectId !== projectId || !GAME_CONTENT_MODEL_EXTENSIONS.has(extension)) {
      throw Object.assign(new Error('Escolha um modelo 3D existente no mesmo projeto.'), { statusCode: 400 });
    }
  }

  const rawLinkedImageAssetId = Object.hasOwn(body, 'linkedImageAssetId') ? body.linkedImageAssetId : existing?.linkedImageAssetId;
  const linkedImageAssetId = cleanText(rawLinkedImageAssetId, 64) || null;
  if (linkedImageAssetId) {
    const linkedImageAsset = store.assets.find(asset => asset.id === linkedImageAssetId);
    const latestImageName = linkedImageAsset ? (getAssetVersions(linkedImageAsset).at(-1)?.name || linkedImageAsset.name || '') : '';
    const imageExtension = path.extname(latestImageName).slice(1).toLowerCase();
    if (!linkedImageAsset || linkedImageAsset.projectId !== projectId || !GAME_CONTENT_IMAGE_EXTENSIONS.has(imageExtension)) {
      throw Object.assign(new Error('Escolha uma imagem válida do mesmo projeto.'), { statusCode: 400 });
    }
  }

  const rawGenerationBaseImageAssetId = Object.hasOwn(body, 'generationBaseImageAssetId')
    ? body.generationBaseImageAssetId
    : existing?.generationBaseImageAssetId;
  const generationBaseImageAssetId = ['skill', 'quest', 'recipe', 'dialogue', 'lore'].includes(type) ? null : (cleanText(rawGenerationBaseImageAssetId, 64) || null);
  if (generationBaseImageAssetId) {
    const baseImageAsset = store.assets.find(asset => asset.id === generationBaseImageAssetId);
    const baseVersion = baseImageAsset
      ? (getAssetVersions(baseImageAsset).find(version => Number(version.version) === Number(baseImageAsset.currentVersion)) || getAssetVersions(baseImageAsset).at(-1))
      : null;
    const baseFilename = baseVersion?.name || baseImageAsset?.name || '';
    const baseExtension = path.extname(baseFilename).slice(1).toLowerCase();
    if (!baseImageAsset || baseImageAsset.projectId !== projectId || !['png', 'jpg', 'jpeg', 'webp'].includes(baseExtension)) {
      throw Object.assign(new Error('Escolha uma imagem-base PNG, JPG ou WEBP do mesmo projeto.'), { statusCode: 400 });
    }
  }

  const statLimits = GAME_CONTENT_STAT_LIMITS[type];
  const sourceStats = body.stats && typeof body.stats === 'object' && !Array.isArray(body.stats) ? body.stats : {};
  const stats = {};
  for (const [key, max] of Object.entries(statLimits)) {
    const raw = sourceStats[key] ?? existing?.stats?.[key] ?? (type === 'skill' && key === 'maxStacks' ? 1 : 0);
    const value = raw === '' || raw === null ? 0 : Number(raw);
    if (!Number.isFinite(value) || value < 0 || value > max) {
      throw Object.assign(new Error(`O atributo "${key}" precisa estar entre 0 e ${max}.`), { statusCode: 400 });
    }
    stats[key] = value;
  }
  if (type === 'skill' && !Number.isInteger(stats.maxStacks)) {
    throw Object.assign(new Error('O atributo "maxStacks" precisa ser um número inteiro.'), { statusCode: 400 });
  }

  const sourceVisual = body.visual && typeof body.visual === 'object' && !Array.isArray(body.visual) ? body.visual : {};
  const existingVisual = existing?.visual || {};
  const visual = {
    materials: cleanText(Object.hasOwn(sourceVisual, 'materials') ? sourceVisual.materials : existingVisual.materials, 180),
    colors: cleanText(Object.hasOwn(sourceVisual, 'colors') ? sourceVisual.colors : existingVisual.colors, 180),
    details: cleanText(Object.hasOwn(sourceVisual, 'details') ? sourceVisual.details : existingVisual.details, 700)
  };

  const sourceRequirements = body.requirements && typeof body.requirements === 'object' && !Array.isArray(body.requirements) ? body.requirements : {};
  const existingRequirements = existing?.requirements || {};
  const requirementLimits = { level: 9999, strength: 9999, dexterity: 9999, intelligence: 9999 };
  const requirements = {};
  for (const [key, max] of Object.entries(requirementLimits)) {
    const raw = Object.hasOwn(sourceRequirements, key) ? sourceRequirements[key] : (existingRequirements[key] ?? '');
    const value = raw === '' || raw === null || raw === undefined ? null : Number(raw);
    if (value !== null && (!Number.isInteger(value) || value < 0 || value > max)) {
      throw Object.assign(new Error(`O requisito "${key}" precisa ser um número inteiro entre 0 e ${max}.`), { statusCode: 400 });
    }
    requirements[key] = value;
  }

  const incomingQuestData = body.questData && typeof body.questData === 'object' && !Array.isArray(body.questData) ? body.questData : null;
  const existingQuestData = existing?.questData || {};
  const questField = key => incomingQuestData && Object.hasOwn(incomingQuestData, key) ? incomingQuestData[key] : existingQuestData[key];
  const parseQuestLines = (value, field) => {
    if (value === undefined || value === null || value === '') return [];
    const entries = Array.isArray(value) ? value : (typeof value === 'string' ? value.split(/\r?\n/) : null);
    if (!entries) throw Object.assign(new Error(`O campo "${field}" precisa ser uma lista de textos.`), { statusCode: 400 });
    if (entries.length > 20) throw Object.assign(new Error(`O campo "${field}" aceita no máximo 20 linhas.`), { statusCode: 400 });
    return entries.map(entry => cleanText(entry, 180)).filter(Boolean);
  };
  const parseQuestNumber = (key, max) => {
    const raw = questField(key);
    const value = raw === undefined || raw === null || raw === '' ? 0 : Number(raw);
    if (!Number.isInteger(value) || value < 0 || value > max) throw Object.assign(new Error(`O campo "${key}" precisa ser um número inteiro entre 0 e ${max}.`), { statusCode: 400 });
    return value;
  };
  const parseQuestRewardItems = () => {
    const rawRewards = questField('rewardItems');
    if (rawRewards === undefined || rawRewards === null) return [];
    if (!Array.isArray(rawRewards)) throw Object.assign(new Error('Os itens de recompensa da missão precisam ser uma lista.'), { statusCode: 400 });
    if (rawRewards.length > 20) throw Object.assign(new Error('Uma missão aceita no máximo 20 itens de recompensa.'), { statusCode: 400 });
    return rawRewards.map((entry, index) => {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
        throw Object.assign(new Error('Cada recompensa de item precisa ser um registro válido.'), { statusCode: 400 });
      }
      const itemId = cleanText(entry.itemId, 64);
      const linkedItem = itemId ? store.gameContent.find(candidate =>
        candidate.id === itemId && candidate.projectId === projectId && candidate.type === 'item'
      ) : null;
      if (!linkedItem) throw Object.assign(new Error(`A recompensa ${index + 1} precisa referenciar um Item do mesmo projeto.`), { statusCode: 400 });
      const quantity = entry.quantity === undefined || entry.quantity === null || entry.quantity === '' ? 1 : Number(entry.quantity);
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > 9999) {
        throw Object.assign(new Error(`A quantidade da recompensa ${index + 1} precisa ser um inteiro entre 1 e 9.999.`), { statusCode: 400 });
      }
      return { itemId: linkedItem.id, name: linkedItem.name, quantity };
    });
  };
  let questData = null;
  if (type === 'quest') {
    const repeatableRaw = questField('repeatable');
    if (repeatableRaw !== undefined && repeatableRaw !== null && typeof repeatableRaw !== 'boolean' && !['true', 'false'].includes(String(repeatableRaw))) {
      throw Object.assign(new Error('O campo "repeatable" precisa ser verdadeiro ou falso.'), { statusCode: 400 });
    }
    questData = {
      objectives: parseQuestLines(questField('objectives'), 'objectives'),
      prerequisites: parseQuestLines(questField('prerequisites'), 'prerequisites'),
      rewards: parseQuestLines(questField('rewards'), 'rewards'),
      recommendedLevel: parseQuestNumber('recommendedLevel', 9999),
      experienceReward: parseQuestNumber('experienceReward', 10000000),
      currencyReward: parseQuestNumber('currencyReward', 10000000),
      rewardItems: parseQuestRewardItems(),
      repeatable: repeatableRaw === true || repeatableRaw === 'true'
    };
  }

  const incomingEnemyData = body.enemyData && typeof body.enemyData === 'object' && !Array.isArray(body.enemyData)
    ? body.enemyData
    : null;
  const existingEnemyData = existing?.enemyData || {};
  const enemyDataField = key => incomingEnemyData && Object.hasOwn(incomingEnemyData, key)
    ? incomingEnemyData[key]
    : existingEnemyData[key];
  let enemyData = null;
  if (type === 'enemy') {
    const rawLootDrops = enemyDataField('lootDrops');
    if (rawLootDrops !== undefined && rawLootDrops !== null && !Array.isArray(rawLootDrops)) {
      throw Object.assign(new Error('A tabela de loot precisa ser uma lista de itens.'), { statusCode: 400 });
    }
    const lootEntries = Array.isArray(rawLootDrops) ? rawLootDrops : [];
    if (lootEntries.length > 20) {
      throw Object.assign(new Error('A tabela de loot aceita no máximo 20 itens.'), { statusCode: 400 });
    }
    const lootDrops = lootEntries.map(entry => {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
        throw Object.assign(new Error('Cada drop da tabela de loot precisa ser um objeto válido.'), { statusCode: 400 });
      }
      const itemId = cleanText(entry.itemId, 64) || null;
      const linkedItem = itemId ? store.gameContent.find(candidate =>
        candidate.id === itemId && candidate.type === 'item' && candidate.projectId === projectId
      ) : null;
      if (itemId && !linkedItem) {
        throw Object.assign(new Error('Cada drop vinculado precisa apontar para um item cadastrado no mesmo projeto.'), { statusCode: 400 });
      }
      const name = linkedItem?.name || cleanText(entry.name, 120);
      if (!itemId && !name) return null;
      const chance = entry.chance === undefined || entry.chance === null || entry.chance === '' ? 100 : Number(entry.chance);
      const minQuantity = entry.minQuantity === undefined || entry.minQuantity === null || entry.minQuantity === '' ? 1 : Number(entry.minQuantity);
      const maxQuantity = entry.maxQuantity === undefined || entry.maxQuantity === null || entry.maxQuantity === '' ? minQuantity : Number(entry.maxQuantity);
      if (!Number.isFinite(chance) || chance < 0 || chance > 100) {
        throw Object.assign(new Error('A chance de cada drop precisa estar entre 0 e 100%.'), { statusCode: 400 });
      }
      if (!Number.isInteger(minQuantity) || minQuantity < 1 || minQuantity > 9999) {
        throw Object.assign(new Error('A quantidade mínima de cada drop precisa ser um inteiro entre 1 e 9.999.'), { statusCode: 400 });
      }
      if (!Number.isInteger(maxQuantity) || maxQuantity < minQuantity || maxQuantity > 9999) {
        throw Object.assign(new Error('A quantidade máxima precisa ser um inteiro maior ou igual à quantidade mínima e não pode passar de 9.999.'), { statusCode: 400 });
      }
      return { itemId, name, chance, minQuantity, maxQuantity };
    }).filter(Boolean);
    enemyData = { lootDrops };
  }

  const incomingItemData = body.itemData && typeof body.itemData === 'object' && !Array.isArray(body.itemData)
    ? body.itemData
    : null;
  const existingItemData = existing?.itemData || {};
  const itemDataField = key => incomingItemData && Object.hasOwn(incomingItemData, key)
    ? incomingItemData[key]
    : existingItemData[key];
  let itemData = null;
  if (type === 'item') {
    const rawStackable = itemDataField('stackable');
    if (rawStackable !== undefined && rawStackable !== null && typeof rawStackable !== 'boolean' && !['true', 'false'].includes(String(rawStackable))) {
      throw Object.assign(new Error('O campo "stackable" precisa ser verdadeiro ou falso.'), { statusCode: 400 });
    }
    const stackable = rawStackable === undefined || rawStackable === null ? true : rawStackable === true || rawStackable === 'true';
    const parseItemNumber = (key, fallback, max) => {
      const raw = itemDataField(key);
      const value = raw === undefined || raw === null || raw === '' ? fallback : Number(raw);
      if (!Number.isFinite(value) || value < 0 || value > max) {
        throw Object.assign(new Error('O campo "' + key + '" precisa estar entre 0 e ' + max + '.'), { statusCode: 400 });
      }
      return value;
    };
    const rawMaxStack = stackable ? itemDataField('maxStack') : 1;
    const maxStack = rawMaxStack === undefined || rawMaxStack === null || rawMaxStack === '' ? 99 : Number(rawMaxStack);
    if (!Number.isInteger(maxStack) || maxStack < 1 || maxStack > 9999) {
      throw Object.assign(new Error('O limite por pilha precisa ser um número inteiro entre 1 e 9.999.'), { statusCode: 400 });
    }
    itemData = {
      stackable,
      maxStack: stackable ? maxStack : 1,
      weight: parseItemNumber('weight', 0, 100000),
      buyPrice: parseItemNumber('buyPrice', 0, 100000000),
      sellPrice: parseItemNumber('sellPrice', 0, 100000000)
    };
  }

  const incomingRecipeData = body.recipeData && typeof body.recipeData === 'object' && !Array.isArray(body.recipeData) ? body.recipeData : null;
  const existingRecipeData = existing?.recipeData || {};
  const recipeDataField = key => incomingRecipeData && Object.hasOwn(incomingRecipeData, key) ? incomingRecipeData[key] : existingRecipeData[key];
  let recipeData = null;
  if (type === 'recipe') {
    const parseRecipeItems = (key, maxEntries, label, singular) => {
      const rawEntries = recipeDataField(key);
      if (rawEntries !== undefined && rawEntries !== null && !Array.isArray(rawEntries)) {
        throw Object.assign(new Error('A lista de ' + label + ' precisa ser uma lista de itens.'), { statusCode: 400 });
      }
      const entries = Array.isArray(rawEntries) ? rawEntries : [];
      if (entries.length > maxEntries) throw Object.assign(new Error('A receita aceita no máximo ' + maxEntries + ' ' + label + '.'), { statusCode: 400 });
      const seen = new Set();
      return entries.map(entry => {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw Object.assign(new Error('Cada ' + singular + ' precisa ser um objeto válido.'), { statusCode: 400 });
        const itemId = cleanText(entry.itemId, 64);
        const linked = itemId ? store.gameContent.find(candidate => candidate.id === itemId && candidate.type === 'item' && candidate.projectId === projectId) : null;
        if (!linked) throw Object.assign(new Error('Todos os materiais e resultados precisam apontar para itens cadastrados no mesmo projeto.'), { statusCode: 400 });
        if (seen.has(itemId)) throw Object.assign(new Error('Não repita o mesmo item na lista de ' + label + '; some as quantidades em uma única linha.'), { statusCode: 400 });
        seen.add(itemId);
        const quantity = entry.quantity === undefined || entry.quantity === null || entry.quantity === '' ? 1 : Number(entry.quantity);
        if (!Number.isInteger(quantity) || quantity < 1 || quantity > 9999) throw Object.assign(new Error('A quantidade de cada ' + singular + ' precisa ser um inteiro entre 1 e 9.999.'), { statusCode: 400 });
        return { itemId, name: linked.name, quantity };
      });
    };
    const ingredients = parseRecipeItems('ingredients', 20, 'ingredientes', 'ingrediente');
    const outputs = parseRecipeItems('outputs', 10, 'resultados', 'resultado');
    if (!ingredients.length || !outputs.length) throw Object.assign(new Error('Toda receita precisa de ao menos um ingrediente e um resultado cadastrado.'), { statusCode: 400 });
    const station = cleanText(recipeDataField('station'), 100);
    const skillId = cleanText(recipeDataField('requiredSkillId'), 64);
    const skill = skillId ? store.gameContent.find(candidate => candidate.id === skillId && candidate.type === 'skill' && candidate.projectId === projectId) : null;
    if (skillId && !skill) throw Object.assign(new Error('A habilidade exigida precisa estar cadastrada como Habilidade no mesmo projeto.'), { statusCode: 400 });
    const rawLevel = recipeDataField('minLevel');
    const minLevel = rawLevel === undefined || rawLevel === null || rawLevel === '' ? 0 : Number(rawLevel);
    if (!Number.isInteger(minLevel) || minLevel < 0 || minLevel > 9999) throw Object.assign(new Error('O nível mínimo precisa ser um inteiro entre 0 e 9.999.'), { statusCode: 400 });
    const rawTime = recipeDataField('craftingTimeSeconds');
    const craftingTimeSeconds = rawTime === undefined || rawTime === null || rawTime === '' ? 0 : Number(rawTime);
    if (!Number.isFinite(craftingTimeSeconds) || craftingTimeSeconds < 0 || craftingTimeSeconds > 86400) throw Object.assign(new Error('O tempo de fabricação precisa estar entre 0 e 86.400 segundos.'), { statusCode: 400 });
    recipeData = { ingredients, outputs, station, requiredSkillId: skill?.id || null, requiredSkillName: skill?.name || '', minLevel, craftingTimeSeconds };
  }

  const incomingDialogueData = body.dialogueData && typeof body.dialogueData === 'object' && !Array.isArray(body.dialogueData) ? body.dialogueData : null;
  const existingDialogueData = existing?.dialogueData || {};
  const dialogueField = key => incomingDialogueData && Object.hasOwn(incomingDialogueData, key) ? incomingDialogueData[key] : existingDialogueData[key];
  const incomingLoreData = body.loreData && typeof body.loreData === 'object' && !Array.isArray(body.loreData) ? body.loreData : null;
  const existingLoreData = existing?.loreData || {};
  const loreField = key => incomingLoreData && Object.hasOwn(incomingLoreData, key) ? incomingLoreData[key] : existingLoreData[key];
  const parseNarrativeLines = (value, field, maxLength = 180) => {
    if (value === undefined || value === null || value === '') return [];
    const entries = Array.isArray(value) ? value : (typeof value === 'string' ? value.split(/\r?\n/) : null);
    if (!entries || entries.some(entry => typeof entry !== 'string')) {
      throw Object.assign(new Error(`O campo "${field}" precisa ser uma lista de textos.`), { statusCode: 400 });
    }
    if (entries.length > 20) throw Object.assign(new Error(`O campo "${field}" aceita no máximo 20 linhas.`), { statusCode: 400 });
    return entries.map(entry => cleanText(entry, maxLength)).filter(Boolean);
  };
  const parseNarrativeText = (value, field, maxLength) => {
    if (value === undefined || value === null) return '';
    if (typeof value !== 'string') throw Object.assign(new Error(`O campo "${field}" precisa ser um texto.`), { statusCode: 400 });
    return cleanText(value, maxLength);
  };
  const dialogueData = type === 'dialogue' ? {
    speaker: parseNarrativeText(dialogueField('speaker'), 'speaker', 120),
    text: parseNarrativeText(dialogueField('text'), 'text', 6000),
    tone: parseNarrativeText(dialogueField('tone'), 'tone', 120),
    trigger: parseNarrativeText(dialogueField('trigger'), 'trigger', 180),
    conditions: parseNarrativeLines(dialogueField('conditions'), 'conditions'),
    choices: parseNarrativeLines(dialogueField('choices'), 'choices', 220)
  } : null;
  const loreData = type === 'lore' ? {
    author: parseNarrativeText(loreField('author'), 'author', 120),
    era: parseNarrativeText(loreField('era'), 'era', 120),
    location: parseNarrativeText(loreField('location'), 'location', 120),
    content: parseNarrativeText(loreField('content'), 'content', 12000),
    relatedTerms: parseNarrativeLines(loreField('relatedTerms'), 'relatedTerms', 120)
  } : null;

  const now = new Date().toISOString();
  return {
    id: existing?.id || randomUUID(),
    projectId,
    type,
    subtype,
    name,
    description: cleanText(body.description ?? existing?.description, 500),
    rarity,
    stats,
    visual,
    requirements,
    questData,
    enemyData,
    itemData,
    recipeData,
    dialogueData,
    loreData,
    linkedAssetId,
    linkedImageAssetId,
    generationBaseImageAssetId,
    folderPath: gameContentFolderPath(type, subtype, name),
    createdAt: existing?.createdAt || now,
    updatedAt: now
  };
}

function syncGameContentAssetFolders(store, item, previous = null) {
  const nextLinks = {
    linkedAssetId: item?.linkedAssetId || null,
    linkedImageAssetId: item?.linkedImageAssetId || null,
    generationBaseImageAssetId: item?.generationBaseImageAssetId || null
  };

  if (previous) {
    const previousFolder = previous.folderPath || gameContentFolderPath(previous.type, previous.subtype, previous.name);
    for (const field of ['linkedAssetId', 'linkedImageAssetId', 'generationBaseImageAssetId']) {
      const oldId = previous[field];
      const nextId = nextLinks[field];
      const folderChanged = previousFolder !== item?.folderPath;
      if (!oldId || (oldId === nextId && !folderChanged)) continue;
      const usedElsewhere = store.gameContent.some(entry =>
        entry.id !== previous.id && (entry.linkedAssetId === oldId || entry.linkedImageAssetId === oldId || entry.generationBaseImageAssetId === oldId)
      );
      if (!usedElsewhere) {
        const oldAsset = store.assets.find(asset => asset.id === oldId);
        if (oldAsset?.folderPath?.startsWith(`${previousFolder}/`)) oldAsset.folderPath = '';
      }
    }
  }

  const model = store.assets.find(asset => asset.id === nextLinks.linkedAssetId);
  if (model && item?.folderPath) model.folderPath = `${item.folderPath}/Modelo 3D`;

  const image = store.assets.find(asset => asset.id === nextLinks.linkedImageAssetId);
  if (image && item?.folderPath) image.folderPath = `${item.folderPath}/Referências`;

  const baseImage = store.assets.find(asset => asset.id === nextLinks.generationBaseImageAssetId);
  if (baseImage && item?.folderPath) baseImage.folderPath = `${item.folderPath}/Referências/Base`;
}

function safeFileName(name) {
  const cleaned = path.basename(String(name || 'arquivo').replace(/\\/g, '/'))
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.slice(0, 160) || 'arquivo';
}

function decodeHeader(value, fallback = '') {
  if (!value) return fallback;
  try { return decodeURIComponent(value); } catch { return value; }
}

function projectWithCounts(project, assets) {
  return { ...project, assetCount: assets.filter(asset => asset.projectId === project.id).length };
}


function safeExportFileName(value) {
  let safe = path.basename(String(value || 'arquivo'));
  safe = safe.replace(/[<>:"/\\|?*\x00-\x1f]/g, '-').replace(/[. ]+$/g, '').trim();
  return safe.slice(0, 140) || 'arquivo';
}

function csvExportCell(value) {
  let text = value === null || value === undefined ? '' : String(value);
  if (/^\s*[=+\-@]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

function buildGameContentExportCsv(items) {
  const headers = [
    'id', 'nome', 'tipo', 'categoria', 'raridade', 'descricao',
    'dano', 'velocidade_ataque', 'alcance', 'defesa', 'peso',
    'resistencia_fisica', 'resistencia_magica', 'chance_critica',
    'vida_maxima', 'stamina_maxima', 'forca', 'destreza', 'inteligencia', 'velocidade_movimento',
    'vida_inimigo', 'dano_inimigo', 'velocidade_ataque_inimigo', 'defesa_inimigo', 'velocidade_movimento_inimigo', 'alcance_deteccao', 'alcance_ataque', 'recompensa_xp', 'tabela_loot_inimigo',
    'item_empilhavel', 'item_limite_pilha', 'item_peso', 'item_valor_compra', 'item_valor_venda',
    'receita_ingredientes', 'receita_resultados', 'receita_estacao', 'receita_habilidade_id', 'receita_nivel_minimo', 'receita_tempo_segundos',
    'potencia_habilidade', 'custo_recurso', 'recarga_segundos', 'duracao_segundos', 'alcance_habilidade', 'raio_area', 'conjuracao_segundos', 'intervalo_pulsos', 'maximo_acumulos',
    'objetivos_missao', 'pre_requisitos_missao', 'recompensas_missao', 'itens_recompensa_missao', 'nivel_recomendado', 'recompensa_xp_missao', 'recompensa_moeda_missao', 'missao_repetivel',
    'falante_dialogo', 'texto_dialogo', 'tom_dialogo', 'gatilho_dialogo', 'condicoes_dialogo', 'escolhas_dialogo',
    'autor_lore', 'era_lore', 'local_lore', 'conteudo_lore', 'termos_relacionados_lore',
    'nivel_requerido', 'forca_requerida', 'destreza_requerida', 'inteligencia_requerida',
    'materiais', 'cores', 'detalhes_visuais',
    'asset_modelo_id', 'asset_imagem_id', 'imagem_base_id',
    'pasta', 'criado_em', 'atualizado_em'
  ];
  const rows = items.map(item => {
    const stats = item.stats || {};
    const requirements = item.requirements || {};
    const visual = item.visual || {};
    return [
      item.id, item.name, item.type, item.subtype, item.rarity, item.description,
      stats.damage, stats.attackSpeed, stats.range, stats.defense, stats.weight,
      stats.physicalResistance, stats.magicResistance, stats.criticalChance,
      stats.health, stats.stamina, stats.strength, stats.dexterity, stats.intelligence, stats.movementSpeed,
      stats.enemyHealth, stats.enemyDamage, stats.enemyAttackSpeed, stats.enemyDefense, stats.enemyMovementSpeed, stats.detectionRange, stats.attackRange, stats.xpReward, JSON.stringify(item.enemyData?.lootDrops || []),
      item.itemData?.stackable, item.itemData?.maxStack, item.itemData?.weight, item.itemData?.buyPrice, item.itemData?.sellPrice,
      JSON.stringify(item.recipeData?.ingredients || []), JSON.stringify(item.recipeData?.outputs || []), item.recipeData?.station,
      item.recipeData?.requiredSkillId, item.recipeData?.minLevel, item.recipeData?.craftingTimeSeconds,
      stats.power, stats.resourceCost, stats.cooldown, stats.duration, stats.range, stats.areaRadius, stats.castTime, stats.tickInterval, stats.maxStacks,
      (item.questData?.objectives || []).join(' | '), (item.questData?.prerequisites || []).join(' | '), (item.questData?.rewards || []).join(' | '),
      JSON.stringify(item.questData?.rewardItems || []), item.questData?.recommendedLevel, item.questData?.experienceReward, item.questData?.currencyReward, item.questData?.repeatable,
      item.dialogueData?.speaker, item.dialogueData?.text, item.dialogueData?.tone, item.dialogueData?.trigger,
      (item.dialogueData?.conditions || []).join(' | '), (item.dialogueData?.choices || []).join(' | '),
      item.loreData?.author, item.loreData?.era, item.loreData?.location, item.loreData?.content,
      (item.loreData?.relatedTerms || []).join(' | '),
      requirements.level, requirements.strength, requirements.dexterity, requirements.intelligence,
      visual.materials, visual.colors, visual.details,
      item.linkedAssetId, item.linkedImageAssetId, item.generationBaseImageAssetId,
      item.folderPath, item.createdAt, item.updatedAt
    ];
  });
  return '\uFEFF' + [headers, ...rows]
    .map(row => row.map(csvExportCell).join(';'))
    .join('\r\n');
}


function unrealCsvCell(value) {
  const text = value === null || value === undefined ? '' : String(value);
  return '"' + text.replaceAll('"', '""') + '"';
}

function unrealRowName(item) {
  const slug = safeExportFileName(item.name || 'Item')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 52) || 'Item';
  const stableId = String(item.id || '').replace(/[^A-Za-z0-9]/g, '').slice(-12) || 'semid';
  return slug + '_' + stableId;
}

function buildUnrealGameContentCsv(items) {
  const headers = [
    'Name', 'DevForgeId', 'ProjectId', 'ContentType', 'Subtype', 'Rarity', 'Description',
    'Damage', 'AttackSpeed', 'Range', 'Weight', 'Defense',
    'PhysicalResistance', 'MagicResistance', 'CriticalChance',
    'RequiredLevel', 'RequiredStrength', 'RequiredDexterity', 'RequiredIntelligence',
    'Materials', 'Colors', 'VisualDetails',
    'ModelAssetId', 'ImageAssetId', 'GenerationBaseImageAssetId', 'AssetFolder',
    'ModelAsset', 'ImageAsset', 'GenerationBaseImageAsset'
  ];
  const rows = items.map(item => {
    const stats = item.stats || {};
    const requirements = item.requirements || {};
    const visual = item.visual || {};
    return [
      unrealRowName(item), item.id, item.projectId, item.type, item.subtype,
      item.rarity, item.description || '',
      Number(stats.damage) || 0, Number(stats.attackSpeed) || 0,
      Number(stats.range) || 0, Number(stats.weight) || 0,
      Number(stats.defense) || 0, Number(stats.physicalResistance) || 0,
      Number(stats.magicResistance) || 0, Number(stats.criticalChance) || 0,
      Number(requirements.level) || 0, Number(requirements.strength) || 0,
      Number(requirements.dexterity) || 0, Number(requirements.intelligence) || 0,
      visual.materials || '', visual.colors || '', visual.details || '',
      item.linkedAssetId || '', item.linkedImageAssetId || '',
      item.generationBaseImageAssetId || '',
      item.folderPath || gameContentFolderPath(item.type, item.subtype, item.name),
      '', '', ''
    ];
  });
  return '\uFEFF' + [headers, ...rows].map(row => row.map(unrealCsvCell).join(',')).join('\r\n');
}

function buildUnrealAssetMappingCsv(assets) {
  const headers = [
    'AssetId', 'DisplayName', 'Category', 'Version', 'IsCurrent',
    'File', 'OriginalName', 'MimeType', 'SizeBytes', 'Creator',
    'Source', 'License', 'VirtualFolder'
  ];
  const rows = [];
  for (const asset of assets) {
    for (const version of asset.versions || []) {
      rows.push([
        asset.id, asset.displayName || asset.name, asset.category,
        version.version, version.current ? 'true' : 'false',
        version.file, version.originalName || version.name,
        version.mimeType, version.size, asset.creator || '',
        asset.source || '', asset.license || '', asset.folderPath || ''
      ]);
    }
  }
  return '\uFEFF' + [headers, ...rows].map(row => row.map(unrealCsvCell).join(',')).join('\r\n');
}

function buildUnrealGameContentRowHeader() {
  return [
    '#pragma once',
    '',
    '#include "CoreMinimal.h"',
    '#include "Engine/DataTable.h"',
    '#include "FDevForgeGameContentRow.generated.h"',
    '',
    'class UTexture2D;',
    '',
    'USTRUCT(BlueprintType)',
    'struct DEVFORGEIMPORTER_API FDevForgeGameContentRow : public FTableRowBase',
    '{',
    '    GENERATED_BODY()',
    '',
    '    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge") FString DevForgeId;',
    '    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge") FString ProjectId;',
    '    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge") FString ContentType;',
    '    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge") FString Subtype;',
    '    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge") FString Rarity;',
    '    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge") FString Description;',
    '',
    '    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge") float Damage = 0.0f;',
    '    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge") float AttackSpeed = 0.0f;',
    '    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge") float Range = 0.0f;',
    '    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge") float Weight = 0.0f;',
    '    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge") float Defense = 0.0f;',
    '    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge") float PhysicalResistance = 0.0f;',
    '    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge") float MagicResistance = 0.0f;',
    '    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge") float CriticalChance = 0.0f;',
    '',
    '    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge") int32 RequiredLevel = 0;',
    '    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge") int32 RequiredStrength = 0;',
    '    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge") int32 RequiredDexterity = 0;',
    '    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge") int32 RequiredIntelligence = 0;',
    '',
    '    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge") FString Materials;',
    '    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge") FString Colors;',
    '    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge") FString VisualDetails;',
    '    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge") FString ModelAssetId;',
    '    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge") FString ImageAssetId;',
    '    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge") FString GenerationBaseImageAssetId;',
    '    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge") FString AssetFolder;',
    '',
    '    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge|Assets") TSoftObjectPtr<UObject> ModelAsset;',
    '    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge|Assets") TSoftObjectPtr<UTexture2D> ImageAsset;',
    '    UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "DevForge|Assets") TSoftObjectPtr<UTexture2D> GenerationBaseImageAsset;',
    '};',
    ''
  ].join('\r\n');
}

function buildUnrealImportReadme() {
  return [
    'DEVFORGE — IMPORTADOR PARA UNREAL ENGINE 5.6',
    '',
    'CONTEUDO',
    '- GameContent.csv: dados dos itens para a DataTable.',
    '- FDevForgeGameContentRow.h: estrutura C++ com estatisticas, IDs e referencias soft.',
    '- AssetMapping.csv: IDs, versoes e caminhos relativos dos arquivos exportados.',
    '- ImportDevForgePackage.py: script que instala o plugin e executa a importacao.',
    '- plugin/DevForgeImporter/: plugin C++ com o tipo de linha da DataTable.',
    '',
    'PREPARACAO',
    '1. Extraia o ZIP inteiro em uma pasta. Nao separe unreal/ da pasta assets/.',
    '2. Abra o projeto C++ no Unreal Engine 5.6.',
    '3. Se Execute Python Script nao aparecer no menu File, habilite Python Editor Script Plugin em Edit > Plugins > Scripting e reinicie o Editor.',
    '4. No menu File, escolha Execute Python Script e selecione unreal/ImportDevForgePackage.py.',
    '5. Na primeira execucao, o script copia o plugin e habilita as dependencias necessarias no .uproject.',
    '6. Feche e abra novamente o projeto. Aceite a compilacao do plugin DevForgeImporter.',
    '7. Execute o mesmo script novamente pelo menu File > Execute Python Script.',
    '',
    'RESULTADO',
    '- Modelos (GLB, FBX e OBJ) e imagens (PNG, JPG, JPEG, TGA e BMP) sao importados para /Game/DevForge/Assets/.',
    '- O script cria ou atualiza /Game/DevForge/Data/DT_DevForgeGameContent.',
    '- ModelAsset, ImageAsset e GenerationBaseImageAsset recebem referencias soft quando o asset correspondente e importado.',
    '- IDs originais do DevForge permanecem nas colunas ModelAssetId, ImageAssetId e GenerationBaseImageAssetId.',
    '- O CSV resolvido fica em Saved/DevForgeImport/GameContent_Resolved.csv.',
    '',
    'CUIDADOS',
    '- O script nao apaga nem substitui assets existentes. Ao repetir a importacao, reutiliza meshes e texturas encontrados nas pastas por ID.',
    '- Arquivos nao suportados pelo importador desta versao sao ignorados; consulte os avisos no Output Log.',
    '- GLB usa o Interchange. Os plugins InterchangeEditor e InterchangeFramework sao habilitados pelo script.',
    '- A importacao cria os dados e as referencias; nao cria Blueprint de item, inventario, equipagem ou logica de gameplay.',
    '- O script atualiza uma copia de backup do .uproject antes de habilitar plugins.',
    '',
    'VERSAO DO FORMATO: 2',
    ''
  ].join('\r\n');
}
function contentTypeFor(fileName, fallback = 'application/octet-stream') {
  return MIME_TYPES[path.extname(fileName).toLowerCase()] || fallback;
}

function getAssetVersions(asset) {
  if (Array.isArray(asset.versions) && asset.versions.length) {
    return [...asset.versions].sort((a, b) => Number(a.version) - Number(b.version));
  }
  // Compatibilidade com assets criados antes do histórico de versões.
  return [{
    version: 1,
    name: asset.name || asset.originalName || 'arquivo',
    originalName: asset.originalName || asset.name || 'arquivo',
    storageName: asset.storageName,
    mimeType: asset.mimeType || contentTypeFor(asset.name),
    size: Number(asset.size) || 0,
    uploadedAt: asset.createdAt || new Date(0).toISOString(),
    note: 'Versão inicial'
  }];
}

function normalizeAssetRecord(asset) {
  const versions = getAssetVersions(asset);
  return {
    ...asset,
    favorite: asset.favorite === true,
    versions,
    currentVersion: Number(asset.currentVersion) || versions.at(-1)?.version || 1,
    versionCount: versions.length
  };
}


function gcdNumber(a, b) {
  let left = Math.abs(Math.trunc(a));
  let right = Math.abs(Math.trunc(b));
  while (right) [left, right] = [right, left % right];
  return left || 1;
}

function imageMetadata(format, width, height) {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1 || width > 100000 || height > 100000) {
    return { type: 'image', format, available: false, message: 'Dimensões não puderam ser identificadas no cabeçalho.' };
  }
  const divisor = gcdNumber(width, height);
  return {
    type: 'image',
    format,
    available: true,
    width,
    height,
    aspectRatio: (width / divisor) + ':' + (height / divisor),
    pixelCount: width * height
  };
}

function parseJpegDimensions(buffer) {
  if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) return null;
  const frameMarkers = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
  let offset = 2;
  while (offset + 4 <= buffer.length) {
    if (buffer[offset] !== 0xff) { offset += 1; continue; }
    while (offset < buffer.length && buffer[offset] === 0xff) offset += 1;
    if (offset >= buffer.length) return null;
    const marker = buffer[offset++];
    if (marker === 0x00) continue;
    if ([0xd8, 0xd9, 0x01, 0xd0, 0xd1, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7].includes(marker)) continue;
    if (offset + 2 > buffer.length) return null;
    const segmentLength = buffer.readUInt16BE(offset);
    if (segmentLength < 2 || offset + segmentLength > buffer.length) return null;
    if (frameMarkers.has(marker) && segmentLength >= 7) {
      return { width: buffer.readUInt16BE(offset + 5), height: buffer.readUInt16BE(offset + 3) };
    }
    offset += segmentLength;
  }
  return null;
}

function parseWebpDimensions(buffer) {
  if (buffer.length < 16 || buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WEBP') return null;
  let offset = 12;
  while (offset + 8 <= buffer.length) {
    const chunkType = buffer.toString('ascii', offset, offset + 4);
    const chunkLength = buffer.readUInt32LE(offset + 4);
    const payload = offset + 8;
    if (chunkType === 'VP8X' && chunkLength >= 10 && payload + 10 <= buffer.length) {
      return {
        width: 1 + buffer.readUIntLE(payload + 4, 3),
        height: 1 + buffer.readUIntLE(payload + 7, 3)
      };
    }
    if (chunkType === 'VP8L' && chunkLength >= 5 && payload + 5 <= buffer.length && buffer[payload] === 0x2f) {
      const b1 = buffer[payload + 1];
      const b2 = buffer[payload + 2];
      const b3 = buffer[payload + 3];
      const b4 = buffer[payload + 4];
      return {
        width: 1 + b1 + ((b2 & 0x3f) << 8),
        height: 1 + ((b2 & 0xc0) >> 6) + (b3 << 2) + ((b4 & 0x0f) << 10)
      };
    }
    if (chunkType === 'VP8 ' && chunkLength >= 10 && payload + 10 <= buffer.length
      && buffer[payload + 3] === 0x9d && buffer[payload + 4] === 0x01 && buffer[payload + 5] === 0x2a) {
      return {
        width: buffer.readUInt16LE(payload + 6) & 0x3fff,
        height: buffer.readUInt16LE(payload + 8) & 0x3fff
      };
    }
    offset = payload + chunkLength + (chunkLength & 1);
  }
  return null;
}

function gltfMetadata(format, document) {
  const meshes = Array.isArray(document.meshes) ? document.meshes : [];
  const nodes = Array.isArray(document.nodes) ? document.nodes : [];
  const materials = Array.isArray(document.materials) ? document.materials : [];
  const animations = Array.isArray(document.animations) ? document.animations : [];
  const accessors = Array.isArray(document.accessors) ? document.accessors : [];
  const positionAccessors = new Set();
  let primitiveCount = 0;
  for (const mesh of meshes) {
    for (const primitive of Array.isArray(mesh?.primitives) ? mesh.primitives : []) {
      primitiveCount += 1;
      const positionIndex = primitive?.attributes?.POSITION;
      if (Number.isInteger(positionIndex) && positionIndex >= 0) positionAccessors.add(positionIndex);
    }
  }
  const vertexCount = [...positionAccessors].reduce((total, index) => total + (Number(accessors[index]?.count) || 0), 0);
  return {
    type: 'model3d',
    format,
    available: true,
    gltfVersion: String(document.asset?.version || 'Não informada'),
    meshCount: meshes.length,
    nodeCount: nodes.length,
    materialCount: materials.length,
    animationCount: animations.length,
    primitiveCount,
    vertexCount
  };
}

async function inspectTechnicalMetadata(filePath, fileName) {
  const extension = path.extname(fileName || '').toLowerCase();
  const imageFormats = {
    '.png': 'PNG', '.jpg': 'JPEG', '.jpeg': 'JPEG',
    '.gif': 'GIF', '.bmp': 'BMP', '.webp': 'WebP'
  };
  const format = imageFormats[extension] || (extension === '.glb' ? 'GLB' : extension === '.gltf' ? 'glTF' : '');
  if (!format) return null;

  try {
    const stat = await fsp.stat(filePath);
    if (!stat.isFile()) return null;

    if (extension === '.glb' || extension === '.gltf') {
      const maxJsonBytes = 8 * 1024 * 1024;
      let document;
      if (extension === '.gltf') {
        if (stat.size > maxJsonBytes) {
          return { type: 'model3d', format, available: false, message: 'O arquivo glTF excede o limite de 8 MB para leitura de metadados.' };
        }
        document = JSON.parse(await fsp.readFile(filePath, 'utf8'));
      } else {
        const handle = await fsp.open(filePath, 'r');
        try {
          const header = Buffer.alloc(20);
          const headerRead = await handle.read(header, 0, header.length, 0);
          if (headerRead.bytesRead !== 20 || header.toString('ascii', 0, 4) !== 'glTF' || header.readUInt32LE(4) !== 2) {
            return { type: 'model3d', format, available: false, message: 'Cabeçalho GLB 2.0 inválido ou incompleto.' };
          }
          const declaredLength = header.readUInt32LE(8);
          const jsonLength = header.readUInt32LE(12);
          const jsonChunkType = header.readUInt32LE(16);
          if (declaredLength > stat.size || declaredLength < 20 || jsonChunkType !== 0x4e4f534a || jsonLength < 2 || jsonLength > maxJsonBytes || 20 + jsonLength > stat.size) {
            return { type: 'model3d', format, available: false, message: 'Bloco JSON do GLB inválido ou acima do limite de leitura.' };
          }
          const jsonBuffer = Buffer.alloc(jsonLength);
          const jsonRead = await handle.read(jsonBuffer, 0, jsonLength, 20);
          if (jsonRead.bytesRead !== jsonLength) {
            return { type: 'model3d', format, available: false, message: 'Bloco JSON do GLB incompleto.' };
          }
          document = JSON.parse(jsonBuffer.toString('utf8').replace(/\0+$/g, '').trim());
        } finally {
          await handle.close();
        }
      }
      if (!document || typeof document !== 'object' || !document.asset) {
        return { type: 'model3d', format, available: false, message: 'Documento glTF sem informações básicas válidas.' };
      }
      return gltfMetadata(format, document);
    }

    const handle = await fsp.open(filePath, 'r');
    let header;
    try {
      const headerLength = Math.min(stat.size, 512 * 1024);
      header = Buffer.alloc(headerLength);
      const result = await handle.read(header, 0, headerLength, 0);
      header = header.subarray(0, result.bytesRead);
    } finally {
      await handle.close();
    }

    let dimensions = null;
    if (extension === '.png' && header.length >= 24
      && header.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
      && header.toString('ascii', 12, 16) === 'IHDR') {
      dimensions = { width: header.readUInt32BE(16), height: header.readUInt32BE(20) };
    } else if (extension === '.gif' && header.length >= 10
      && ['GIF87a', 'GIF89a'].includes(header.toString('ascii', 0, 6))) {
      dimensions = { width: header.readUInt16LE(6), height: header.readUInt16LE(8) };
    } else if (extension === '.bmp' && header.length >= 26 && header.toString('ascii', 0, 2) === 'BM') {
      dimensions = { width: Math.abs(header.readInt32LE(18)), height: Math.abs(header.readInt32LE(22)) };
    } else if (extension === '.jpg' || extension === '.jpeg') {
      dimensions = parseJpegDimensions(header);
    } else if (extension === '.webp') {
      dimensions = parseWebpDimensions(header);
    }

    if (!dimensions) {
      return { type: 'image', format, available: false, message: 'Cabeçalho de imagem inválido ou não reconhecido.' };
    }
    return imageMetadata(format, dimensions.width, dimensions.height);
  } catch {
    return { type: extension === '.glb' || extension === '.gltf' ? 'model3d' : 'image', format, available: false, message: 'Não foi possível ler os metadados deste arquivo.' };
  }
}

async function populateTechnicalMetadata(store) {
  let changed = false;
  for (const asset of store.assets) {
    const versions = getAssetVersions(asset);
    let assetChanged = false;
    for (const version of versions) {
      if (version.technicalMetadata) continue;
      const storedName = version.storageName || asset.storageName;
      if (!storedName) continue;
      const metadata = await inspectTechnicalMetadata(
        path.join(STORAGE_DIR, path.basename(storedName)),
        version.name || version.originalName || asset.name
      );
      if (metadata) {
        version.technicalMetadata = metadata;
        assetChanged = true;
      }
    }
    if (assetChanged) {
      asset.versions = versions;
      changed = true;
    }
  }
  return changed;
}


async function getComfyUIStatus() {
  const status = {
    connected: false,
    checkpointName: COMFYUI_CHECKPOINT_NAME || null,
    checkpointAvailable: null,
    checkpointNames: [],
    checkpointAutoSelected: false,
    baseUrl: COMFYUI_BASE_URL
  };
  try {
    const response = await fetch(new URL('/system_stats', COMFYUI_BASE_URL), { signal: AbortSignal.timeout(2500) });
    if (!response.ok) return status;
    status.connected = true;
    try {
      const nodeResponse = await fetch(new URL('/object_info/CheckpointLoaderSimple', COMFYUI_BASE_URL), { signal: AbortSignal.timeout(3500) });
      if (nodeResponse.ok) {
        const nodeInfo = await nodeResponse.json();
        const choices = nodeInfo?.CheckpointLoaderSimple?.input?.required?.ckpt_name?.[0];
        if (Array.isArray(choices)) {
          // The TripoSR weights are stored in a nested checkpoints folder for the local
          // 3D node. They must never be auto-selected as the Stable Diffusion image checkpoint.
          status.checkpointNames = choices.filter(value =>
            typeof value === 'string' && !/(?:^|[\\/])TripoSR[\\/]|tripo.?sr.*\.ckpt$/i.test(value)
          );
          if (status.checkpointNames.length && (!COMFYUI_CHECKPOINT_NAME || !status.checkpointNames.includes(COMFYUI_CHECKPOINT_NAME))) {
            COMFYUI_CHECKPOINT_NAME = status.checkpointNames[0];
            status.checkpointAutoSelected = true;
          }
          status.checkpointName = COMFYUI_CHECKPOINT_NAME || null;
          status.checkpointAvailable = Boolean(COMFYUI_CHECKPOINT_NAME && status.checkpointNames.includes(COMFYUI_CHECKPOINT_NAME));
        }
      }
    } catch {
      // The server can be reachable even when the node-info query temporarily fails.
    }
  } catch {
    // Report a closed local server separately from missing API credentials.
  }
  return status;
}

async function releaseComfyUIResourcesForModelado() {
  const comfyStatus = await getComfyUIStatus();
  if (!comfyStatus.connected) return;

  if (activeImageGenerations.size > 0) {
    throw Object.assign(
      new Error('Há uma geração de imagem do ComfyUI em andamento. Aguarde terminar antes de iniciar o Modelado.'),
      { statusCode: 409 }
    );
  }

  let queueInfo;
  try {
    const queueResponse = await fetch(new URL('/queue', COMFYUI_BASE_URL), { signal: AbortSignal.timeout(5000) });
    if (!queueResponse.ok) throw new Error('HTTP ' + queueResponse.status);
    queueInfo = await queueResponse.json();
  } catch {
    throw Object.assign(
      new Error('Não consegui confirmar se o ComfyUI está livre. Verifique a fila antes de iniciar a reconstrução 3D.'),
      { statusCode: 503 }
    );
  }

  const running = Array.isArray(queueInfo.queue_running) ? queueInfo.queue_running.length : null;
  const pending = Array.isArray(queueInfo.queue_pending) ? queueInfo.queue_pending.length : null;
  if (running === null || pending === null) {
    throw Object.assign(new Error('O ComfyUI não retornou o estado da fila. Não iniciei o Modelado para evitar disputa de memória.'), { statusCode: 503 });
  }
  if (running > 0 || pending > 0) {
    throw Object.assign(
      new Error('O ComfyUI ainda tem uma tarefa ativa ou na fila. Aguarde a geração terminar e tente o Modelado novamente.'),
      { statusCode: 409 }
    );
  }

  // ComfyUI 0.3.26 consumes /free flags only after a queue item has been processed.
  // Queue a tiny PreviewImage so the idle worker wakes up, unloads models and runs GC.
  for (const nodeName of ['EmptyImage', 'PreviewImage']) {
    const response = await fetch(new URL('/object_info/' + nodeName, COMFYUI_BASE_URL), { signal: AbortSignal.timeout(4000) });
    if (!response.ok) {
      throw Object.assign(
        new Error('O ComfyUI não disponibilizou os nós básicos para liberar a memória. A reconstrução 3D foi cancelada por segurança.'),
        { statusCode: 503 }
      );
    }
  }

  try {
    const freeResponse = await fetch(new URL('/free', COMFYUI_BASE_URL), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ unload_models: true, free_memory: true }),
      signal: AbortSignal.timeout(5000)
    });
    if (!freeResponse.ok) throw new Error('HTTP ' + freeResponse.status);
  } catch {
    throw Object.assign(
      new Error('Não consegui solicitar a liberação dos modelos do ComfyUI. Reinicie o ComfyUI e tente novamente.'),
      { statusCode: 503 }
    );
  }

  let releasePromptId = null;
  try {
    const promptResponse = await fetch(new URL('/prompt', COMFYUI_BASE_URL), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_id: 'devforge-memory-release',
        prompt: {
          '1': { class_type: 'EmptyImage', inputs: { width: 8, height: 8, batch_size: 1, color: 0 } },
          '2': { class_type: 'PreviewImage', inputs: { images: ['1', 0] } }
        }
      }),
      signal: AbortSignal.timeout(10000)
    });
    if (!promptResponse.ok) throw new Error('HTTP ' + promptResponse.status);
    const result = await promptResponse.json();
    releasePromptId = result.prompt_id;
    if (!releasePromptId) throw new Error('O ComfyUI não retornou um identificador para a tarefa de liberação.');
  } catch {
    throw Object.assign(
      new Error('Não consegui executar a tarefa mínima para liberar a memória do ComfyUI. A geração 3D foi cancelada.'),
      { statusCode: 503 }
    );
  }

  const deadline = Date.now() + 30000;
  let released = false;
  while (Date.now() < deadline) {
    try {
      const historyResponse = await fetch(
        new URL('/history/' + encodeURIComponent(releasePromptId), COMFYUI_BASE_URL),
        { signal: AbortSignal.timeout(5000) }
      );
      if (historyResponse.ok) {
        const history = await historyResponse.json();
        const job = history?.[releasePromptId];
        const executionError = (job?.status?.messages || []).find(entry =>
          Array.isArray(entry) && entry[0] === 'execution_error'
        );
        if (executionError) {
          throw Object.assign(
            new Error('O ComfyUI não conseguiu concluir a liberação de memória: ' +
              String(executionError[1]?.exception_message || executionError[1]?.exception_type || 'erro desconhecido').slice(0, 300)),
            { statusCode: 503 }
          );
        }
        if (job?.status?.completed === true) {
          released = true;
          break;
        }
      }
    } catch (error) {
      if (error.statusCode) throw error;
    }
    await new Promise(resolve => setTimeout(resolve, 300));
  }

  if (!released) {
    throw Object.assign(
      new Error('O ComfyUI não confirmou a liberação de memória dentro do limite. Reinicie-o e tente novamente.'),
      { statusCode: 503 }
    );
  }

  // The worker records history just before it unloads models and collects memory.
  await new Promise(resolve => setTimeout(resolve, 1500));
}

function getModeladoCliPath() {
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const configuredPath = String(process.env.MODELADO_CLI_PATH || '').trim();
  const candidates = [
    configuredPath ? path.resolve(configuredPath) : null,
    path.join(localAppData, 'Programs', 'Modelado', 'modelado-cli.exe'),
    path.join(localAppData, 'Microsoft', 'WindowsApps', 'modelado-cli.exe')
  ].filter(Boolean);
  return candidates.find(candidate => {
    try { return fs.existsSync(candidate) && fs.statSync(candidate).isFile(); }
    catch { return false; }
  }) || null;
}

async function getModeladoStatus() {
  const available = Boolean(getModeladoCliPath());
  return {
    installed: available,
    available,
    provider: 'Modelado local — TripoSR ONNX/DirectML',
    message: available
      ? 'Modelado local pronto. Na primeira geração, baixa cerca de 1,0 GB de modelos no modo GPU ou 1,85 GB no modo CPU; depois, a reconstrução funciona localmente.'
      : 'Modelado não encontrado. Execute INSTALAR_MODELADO_3D.bat para adicionar um gerador 3D separado do ComfyUI.'
  };
}

async function getTripoSRStatus() {
  const status = {
    installed: false,
    modelAvailable: false,
    available: false,
    provider: 'ComfyUI local — TripoSR',
    modelName: null,
    message: 'Execute INSTALAR_3D_LOCAL.bat e reinicie o ComfyUI para instalar o gerador 3D local.'
  };

  try {
    const nodeNames = ['TripoSRModelLoader', 'TripoSRSampler', 'DevForgeSaveMeshGLB', 'DevForgeIsolateObject'];
    const responses = await Promise.all(nodeNames.map(name =>
      fetch(new URL('/object_info/' + name, COMFYUI_BASE_URL), { signal: AbortSignal.timeout(4000) })
    ));
    if (responses.some(response => !response.ok)) {
      status.message = 'Os nós locais TripoSR/DevForge não foram encontrados. Execute INSTALAR_3D_LOCAL.bat e reinicie o ComfyUI.';
      return status;
    }

    const infos = await Promise.all(responses.map(response => response.json()));
    const loader = infos[0]?.TripoSRModelLoader;
    const sampler = infos[1]?.TripoSRSampler;
    const exporter = infos[2]?.DevForgeSaveMeshGLB;
    const isolator = infos[3]?.DevForgeIsolateObject;
    status.installed = Boolean(loader && sampler && exporter && isolator);
    if (!status.installed) {
      status.message = 'A instalação do gerador 3D local está incompleta. Feche o ComfyUI e execute INSTALAR_3D_LOCAL.bat novamente.';
      return status;
    }

    const choices = loader?.input?.required?.model?.[0];
    const modelName = Array.isArray(choices)
      ? choices.find(value => typeof value === 'string' && /(?:^|[\\/])TripoSR[\\/]model\.ckpt$/i.test(value))
      : null;
    status.modelName = modelName || null;
    status.modelAvailable = Boolean(modelName);
    status.available = status.installed && status.modelAvailable;
    status.message = status.available
      ? 'TripoSR local pronto. A imagem de referência será processada pelo ComfyUI, sem API ou créditos.'
      : 'Os nós 3D foram carregados, mas os pesos TripoSR não foram encontrados em models/checkpoints/TripoSR/model.ckpt. Execute INSTALAR_3D_LOCAL.bat.';
    return status;
  } catch {
    status.message = 'Não foi possível verificar os nós 3D do ComfyUI. Reinicie o ComfyUI e tente atualizar o status.';
    return status;
  }
}

function buildTripoSRWorkflow(imageName, itemName, modelName) {
  const filePrefix = 'DevForge/' + safeFileName(itemName).replace(/\s+/g, '_') + '-3D';
  return {
    '1': { class_type: 'LoadImage', inputs: { image: imageName } },
    '2': { class_type: 'DevForgeIsolateObject', inputs: { image: ['1', 0], mask: ['1', 1] } },
    '3': { class_type: 'TripoSRModelLoader', inputs: { model: modelName, chunk_size: 512 } },
    '4': {
      class_type: 'TripoSRSampler',
      inputs: {
        model: ['3', 0],
        reference_image: ['2', 0],
        reference_mask: ['2', 2],
        geometry_resolution: 128,
        threshold: 25.0
      }
    },
    '5': { class_type: 'DevForgeSaveMeshGLB', inputs: { mesh: ['4', 0], filename_prefix: filePrefix } }
  };
}

function buildComfyUIWorkflow(prompt, negativePrompt, itemName, itemSubtype = '') {
  const seed = Math.floor(Math.random() * 4294967295);
  const filePrefix = 'DevForge/' + safeFileName(itemName).replace(/\s+/g, '_');
  // A wide, slightly lower-pixel-count canvas helps the sword read horizontally
  // without increasing memory pressure on the user's local DirectML setup.
  const width = itemSubtype === 'sword' ? 640 : 512;
  const height = itemSubtype === 'sword' ? 384 : 512;
  return {
    '1': { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: COMFYUI_CHECKPOINT_NAME } },
    '2': { class_type: 'CLIPTextEncode', inputs: { text: prompt, clip: ['1', 1] } },
    '3': { class_type: 'CLIPTextEncode', inputs: { text: negativePrompt, clip: ['1', 1] } },
    '4': { class_type: 'EmptyLatentImage', inputs: { width, height, batch_size: 1 } },
    '5': {
      class_type: 'KSampler',
      inputs: {
        seed, steps: 24, cfg: 6.5, sampler_name: 'dpmpp_2m', scheduler: 'karras', denoise: 1,
        model: ['1', 0], positive: ['2', 0], negative: ['3', 0], latent_image: ['4', 0]
      }
    },
    '6': { class_type: 'VAEDecode', inputs: { samples: ['5', 0], vae: ['1', 2] } },
    '7': { class_type: 'DevForgeIsolateObject', inputs: { image: ['6', 0] } },
    '8': { class_type: 'SaveImage', inputs: { filename_prefix: filePrefix, images: ['7', 1] } }
  };
}

async function uploadImageToComfyUI(imageBuffer, fileName, mimeType) {
  const form = new FormData();
  form.append('image', new Blob([imageBuffer], { type: mimeType || 'image/png' }), safeFileName(fileName));
  form.append('type', 'input');
  form.append('overwrite', 'true');

  let response;
  try {
    response = await fetch(new URL('/upload/image', COMFYUI_BASE_URL), {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(30000)
    });
  } catch {
    throw Object.assign(new Error('Não foi possível enviar a imagem-base ao ComfyUI local.'), { statusCode: 503 });
  }

  const responseText = await response.text().catch(() => '');
  let payload = {};
  try { payload = JSON.parse(responseText); } catch {}
  if (!response.ok || !payload.name) {
    const detail = cleanText(payload.error || payload.message || responseText, 320);
    throw Object.assign(new Error('O ComfyUI não aceitou a imagem-base. ' + (detail || 'Confira o formato do arquivo.')), { statusCode: 502 });
  }
  return {
    name: String(payload.name),
    subfolder: String(payload.subfolder || ''),
    type: String(payload.type || 'input')
  };
}

function buildComfyUIImageToImageWorkflow(prompt, negativePrompt, itemName, sourceImage) {
  const seed = Math.floor(Math.random() * 4294967295);
  const filePrefix = 'DevForge/' + safeFileName(itemName).replace(/\s+/g, '_');
  const sourceName = [sourceImage.subfolder, sourceImage.name].filter(Boolean).join('/');
  return {
    '1': { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: COMFYUI_CHECKPOINT_NAME } },
    '2': { class_type: 'CLIPTextEncode', inputs: { text: prompt, clip: ['1', 1] } },
    '3': { class_type: 'CLIPTextEncode', inputs: { text: negativePrompt, clip: ['1', 1] } },
    '4': { class_type: 'LoadImage', inputs: { image: sourceName } },
    // Remove the original photo/background before img2img. This reuses the
    // existing DevForge GrabCut node and does not require another model.
    '5': { class_type: 'DevForgeIsolateSword', inputs: { image: ['4', 0] } },
    // Put only the isolated sword on a flat neutral canvas so the model cannot
    // copy unrelated scenery, paper, shadows or objects from the source photo.
    '6': { class_type: 'EmptyImage', inputs: { width: 640, height: 384, batch_size: 1, color: 8421504 } },
    '7': {
      class_type: 'ImageCompositeMasked',
      inputs: { destination: ['6', 0], source: ['5', 0], x: 0, y: 0, resize_source: true, mask: ['5', 2] }
    },
    '8': { class_type: 'VAEEncode', inputs: { pixels: ['7', 0], vae: ['1', 2] } },
    '9': {
      class_type: 'KSampler',
      inputs: {
        seed, steps: 22, cfg: 5.2, sampler_name: 'dpmpp_2m', scheduler: 'karras', denoise: 0.42,
        model: ['1', 0], positive: ['2', 0], negative: ['3', 0], latent_image: ['8', 0]
      }
    },
    '10': { class_type: 'VAEDecode', inputs: { samples: ['9', 0], vae: ['1', 2] } },
    '11': { class_type: 'DevForgeIsolateSword', inputs: { image: ['10', 0] } },
    '12': { class_type: 'SaveImage', inputs: { filename_prefix: filePrefix, images: ['11', 1] } }
  };
}

async function generateImageWithComfyUI(prompt, negativePrompt, itemName, itemSubtype = '', sourceImage = null) {
  const workflow = sourceImage && itemSubtype === 'sword'
    ? buildComfyUIImageToImageWorkflow(prompt, negativePrompt, itemName, sourceImage)
    : buildComfyUIWorkflow(prompt, negativePrompt, itemName, itemSubtype);
  let queuedResponse;
  try {
    queuedResponse = await fetch(new URL('/prompt', COMFYUI_BASE_URL), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: workflow, client_id: 'devforge-local' }),
      signal: AbortSignal.timeout(20000)
    });
  } catch {
    throw Object.assign(new Error('Não foi possível enviar o trabalho ao ComfyUI. Confira se ele continua aberto.'), { statusCode: 503 });
  }
  const queuedText = await queuedResponse.text().catch(() => '');
  let queuedPayload = {};
  try { queuedPayload = JSON.parse(queuedText); } catch {}
  if (!queuedResponse.ok || !queuedPayload.prompt_id) {
    const detail = cleanText(queuedPayload?.error?.message || queuedPayload?.message ||
      (queuedPayload?.node_errors ? JSON.stringify(queuedPayload.node_errors) : queuedText), 420);
    throw Object.assign(new Error('O ComfyUI recusou o workflow. ' + (detail || 'Confira o modelo e os nós disponíveis.')),
      { statusCode: queuedResponse.status >= 500 ? 502 : 400 });
  }

  const promptId = queuedPayload.prompt_id;
  const deadline = Date.now() + COMFYUI_GENERATION_TIMEOUT_MS;
  while (Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 1200));
    let historyResponse;
    try {
      historyResponse = await fetch(new URL('/history/' + encodeURIComponent(promptId), COMFYUI_BASE_URL),
        { signal: AbortSignal.timeout(8000) });
    } catch {
      throw Object.assign(new Error('A conexão com o ComfyUI foi interrompida durante a geração.'), { statusCode: 502 });
    }
    if (!historyResponse.ok) throw Object.assign(new Error('O ComfyUI não conseguiu informar o resultado da geração.'), { statusCode: 502 });
    const history = await historyResponse.json();
    const job = history?.[promptId];
    if (!job) continue;

    const messages = Array.isArray(job.status?.messages) ? job.status.messages : [];
    const executionError = messages.find(message => Array.isArray(message) && message[0] === 'execution_error');
    if (executionError) {
      const detail = cleanText(executionError[1]?.exception_message || executionError[1]?.exception_type ||
        'Falha ao executar os nós do workflow.', 360);
      throw Object.assign(new Error('O ComfyUI falhou durante a geração: ' + detail), { statusCode: 422 });
    }
    if (job.status?.status_str === 'error') {
      throw Object.assign(new Error('O ComfyUI não conseguiu concluir a geração. Confira o log do ComfyUI.'), { statusCode: 422 });
    }

    const images = Object.values(job.outputs || {}).flatMap(output => Array.isArray(output.images) ? output.images : []);
    if (images.length) {
      const image = images[0];
      const viewUrl = new URL('/view', COMFYUI_BASE_URL);
      viewUrl.searchParams.set('filename', String(image.filename || ''));
      viewUrl.searchParams.set('subfolder', String(image.subfolder || ''));
      viewUrl.searchParams.set('type', String(image.type || 'output'));
      let imageResponse;
      try { imageResponse = await fetch(viewUrl, { signal: AbortSignal.timeout(20000) }); }
      catch { throw Object.assign(new Error('O ComfyUI gerou a imagem, mas o DevForge não conseguiu baixá-la.'), { statusCode: 502 }); }
      if (!imageResponse.ok) throw Object.assign(new Error('O ComfyUI gerou a imagem, mas não foi possível recuperá-la.'), { statusCode: 502 });
      const contentType = (imageResponse.headers.get('content-type') || '').split(';')[0].toLowerCase();
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(contentType)) {
        throw Object.assign(new Error('O ComfyUI devolveu um formato de imagem não suportado.'), { statusCode: 502 });
      }
      const imageBuffer = Buffer.from(await imageResponse.arrayBuffer());
      if (!imageBuffer.length || imageBuffer.length > 25 * 1024 * 1024) {
        throw Object.assign(new Error('A imagem gerada está vazia ou ultrapassa 25 MB.'), { statusCode: 502 });
      }
      return { imageBuffer, contentType, seed: null };
    }
    if (job.status?.completed === true) {
      throw Object.assign(new Error('O ComfyUI terminou o workflow, mas não retornou uma imagem.'), { statusCode: 502 });
    }
  }
  throw Object.assign(new Error('A geração local ultrapassou o limite de tempo. Aumente COMFYUI_GENERATION_TIMEOUT_MS ou tente novamente.'), { statusCode: 504 });
}

async function hashFileSha256(filePath) {
  const hash = createHash('sha256');
  for await (const chunk of fs.createReadStream(filePath)) hash.update(chunk);
  return hash.digest('hex');
}

async function saveStreamToStorage(req, storageName) {
  const target = path.join(STORAGE_DIR, storageName);
  let size = 0;
  const limiter = new Transform({
    transform(chunk, _encoding, callback) {
      size += chunk.length;
      if (size > MAX_UPLOAD_BYTES) callback(Object.assign(new Error('O arquivo ultrapassa o limite configurado.'), { code: 'UPLOAD_LIMIT' }));
      else callback(null, chunk);
    }
  });
  try {
    await pipeline(req, limiter, fs.createWriteStream(target, { flags: 'wx' }));
    if (size === 0) {
      await fsp.rm(target, { force: true });
      throw Object.assign(new Error('O arquivo está vazio.'), { code: 'EMPTY_UPLOAD' });
    }
    return size;
  } catch (error) {
    await fsp.rm(target, { force: true }).catch(() => {});
    throw error;
  }
}


async function saveRequestBodyToFile(req, destinationPath, maxBytes) {
  const declaredLength = Number(req.headers['content-length'] || 0);
  if (declaredLength > maxBytes) throw Object.assign(new Error('O arquivo ZIP ultrapassa o limite de tamanho permitido.'), { statusCode: 413 });
  let size = 0;
  const limiter = new Transform({
    transform(chunk, _encoding, callback) {
      size += chunk.length;
      if (size > maxBytes) callback(Object.assign(new Error('O arquivo ZIP ultrapassa o limite de tamanho permitido.'), { statusCode: 413 }));
      else callback(null, chunk);
    }
  });
  try {
    await pipeline(req, limiter, fs.createWriteStream(destinationPath, { flags: 'wx' }));
    if (size === 0) throw Object.assign(new Error('Selecione um arquivo ZIP válido.'), { statusCode: 400 });
    return size;
  } catch (error) {
    await fsp.rm(destinationPath, { force: true }).catch(() => {});
    throw error;
  }
}

async function extractBackupArchive(archivePath, destinationPath, temporaryDirectory) {
  const scriptPath = path.join(temporaryDirectory, 'extract-backup.ps1');
  const script = [
    'param(',
    '  [Parameter(Mandatory=$true)][string]$ArchivePath,',
    '  [Parameter(Mandatory=$true)][string]$DestinationPath',
    ')',
    '$ErrorActionPreference = "Stop"',
    'Add-Type -AssemblyName System.IO.Compression',
    'Add-Type -AssemblyName System.IO.Compression.FileSystem',
    '$archive = [System.IO.Compression.ZipFile]::OpenRead($ArchivePath)',
    'try {',
    '  $seen = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)',
    '  $totalBytes = [int64]0',
    '  if ($archive.Entries.Count -gt 100000) { throw "O backup contém entradas demais." }',
    '  New-Item -ItemType Directory -Force -Path $DestinationPath | Out-Null',
    '  New-Item -ItemType Directory -Force -Path (Join-Path $DestinationPath "data") | Out-Null',
    '  New-Item -ItemType Directory -Force -Path (Join-Path $DestinationPath "storage/uploads") | Out-Null',
    '  foreach ($entry in $archive.Entries) {',
    '    $relative = $entry.FullName.Replace([char]92, "/")',
    '    if ([string]::IsNullOrWhiteSpace($relative) -or $relative.StartsWith("/") -or $relative -match "^[A-Za-z]:") { throw "O ZIP contém um caminho absoluto ou vazio." }',
    '    $isDirectory = $relative.EndsWith("/")',
    '    $clean = $relative.TrimEnd("/")',
    '    $segments = $clean.Split("/")',
    '    foreach ($segment in $segments) { if ([string]::IsNullOrWhiteSpace($segment) -or $segment -eq "." -or $segment -eq ".." -or $segment.Contains(":")) { throw "O ZIP contém um caminho inseguro." } }',
    '    if (-not $seen.Add($clean)) { throw "O ZIP contém entradas duplicadas." }',
    '    $fileType = (($entry.ExternalAttributes -shr 16) -band 0xF000)',
    '    if ($fileType -eq 0xA000) { throw "O backup contém um link simbólico, que não é permitido." }',
    '    if ($isDirectory) {',
    '      if (@("data", "storage", "storage/uploads") -notcontains $clean) { throw "O ZIP contém uma pasta não permitida." }',
    '      New-Item -ItemType Directory -Force -Path (Join-Path $DestinationPath ($clean.Replace("/", [string][IO.Path]::DirectorySeparatorChar))) | Out-Null',
    '      continue',
    '    }',
    '    $allowed = ($clean -eq "backup-manifest.json") -or ($clean -eq "README.txt") -or ($clean -eq "data/db.json") -or ($clean -match "^storage/uploads/[A-Za-z0-9][A-Za-z0-9._-]{0,254}$")',
    '    if (-not $allowed) { throw "O ZIP contém um arquivo fora da estrutura de backup do DevForge: $clean" }',
    '    $totalBytes += [int64]$entry.Length',
    '    if ($totalBytes -gt 2147483648) { throw "O conteúdo descompactado ultrapassa 2 GB." }',
    '    $targetPath = Join-Path -Path $DestinationPath -ChildPath ($clean.Replace("/", [string][IO.Path]::DirectorySeparatorChar))',
    '    $fullTarget = [IO.Path]::GetFullPath($targetPath)',
    '    $rootPrefix = [IO.Path]::GetFullPath($DestinationPath) + [IO.Path]::DirectorySeparatorChar',
    '    if (-not $fullTarget.StartsWith($rootPrefix, [StringComparison]::OrdinalIgnoreCase)) { throw "O ZIP tenta escrever fora da pasta temporária." }',
    '    $parent = Split-Path -Parent $fullTarget',
    '    New-Item -ItemType Directory -Force -Path $parent | Out-Null',
    '    $inputStream = $entry.Open()',
    '    $outputStream = [IO.File]::Open($fullTarget, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None)',
    '    try { $inputStream.CopyTo($outputStream) } finally { $outputStream.Dispose(); $inputStream.Dispose() }',
    '  }',
    '  if (-not $seen.Contains("backup-manifest.json") -or -not $seen.Contains("README.txt") -or -not $seen.Contains("data/db.json")) { throw "O ZIP não contém os arquivos obrigatórios de backup." }',
    '} finally { $archive.Dispose() }'
  ].join('\r\n');
  await fsp.writeFile(scriptPath, script, 'utf8');
  try {
    await execFileAsync('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
      '-File', scriptPath, '-ArchivePath', archivePath, '-DestinationPath', destinationPath
    ], { cwd: temporaryDirectory, windowsHide: true, timeout: 600000, maxBuffer: 2 * 1024 * 1024 });
  } catch {
    throw Object.assign(new Error('O ZIP não pôde ser extraído com segurança. Verifique se é um backup completo do DevForge e se não está corrompido.'), { statusCode: 400 });
  }
}

async function validateBackupDirectory(backupDirectory) {
  let manifest;
  try { manifest = JSON.parse(await fsp.readFile(path.join(backupDirectory, 'backup-manifest.json'), 'utf8')); }
  catch { throw Object.assign(new Error('O manifesto do backup está ausente ou inválido.'), { statusCode: 400 }); }
  if (manifest?.format !== 'devforge-full-workspace-backup' || Number(manifest.schemaVersion) !== 1) {
    throw Object.assign(new Error('Este ZIP não é um backup completo compatível do DevForge.'), { statusCode: 400 });
  }
  if (!Array.isArray(manifest.files) || manifest.files.length < 1 || manifest.files.length > 100000) {
    throw Object.assign(new Error('A lista de arquivos do manifesto está inválida.'), { statusCode: 400 });
  }

  const listed = new Map();
  let totalBytes = 0;
  for (const entry of manifest.files) {
    if (!entry || typeof entry.path !== 'string' || !Number.isSafeInteger(Number(entry.size)) || Number(entry.size) < 0
      || !/^[a-f0-9]{64}$/i.test(String(entry.sha256 || ''))) {
      throw Object.assign(new Error('O manifesto contém uma entrada de arquivo inválida.'), { statusCode: 400 });
    }
    const relative = entry.path.replaceAll(String.fromCharCode(92), '/');
    const isDatabase = relative === 'data/db.json';
    const storageMatch = relative.match(/^storage\/uploads\/([A-Za-z0-9][A-Za-z0-9._-]{0,254})$/);
    if (!isDatabase && !storageMatch) throw Object.assign(new Error('O manifesto aponta para um caminho não permitido.'), { statusCode: 400 });
    const key = relative.toLowerCase();
    if (listed.has(key)) throw Object.assign(new Error('O manifesto contém caminhos duplicados.'), { statusCode: 400 });
    listed.set(key, entry);
    totalBytes += Number(entry.size);
    if (totalBytes > MAX_PROJECT_EXPORT_BYTES) throw Object.assign(new Error('O conteúdo do backup ultrapassa o limite de 2 GB.'), { statusCode: 413 });
    const sourcePath = isDatabase
      ? path.join(backupDirectory, 'data', 'db.json')
      : path.join(backupDirectory, 'storage', 'uploads', storageMatch[1]);
    let stat;
    try { stat = await fsp.stat(sourcePath); }
    catch { throw Object.assign(new Error('O backup está incompleto: ' + relative), { statusCode: 400 }); }
    if (!stat.isFile() || stat.size !== Number(entry.size)) {
      throw Object.assign(new Error('O tamanho de um arquivo não corresponde ao manifesto: ' + relative), { statusCode: 400 });
    }
    if ((await hashFileSha256(sourcePath)).toLowerCase() !== String(entry.sha256).toLowerCase()) {
      throw Object.assign(new Error('A verificação SHA-256 falhou para: ' + relative), { statusCode: 400 });
    }
  }
  if (!listed.has('data/db.json')) throw Object.assign(new Error('O manifesto não inclui data/db.json.'), { statusCode: 400 });

  const storageDirectory = path.join(backupDirectory, 'storage', 'uploads');
  const entries = await fsp.readdir(storageDirectory, { withFileTypes: true });
  if (entries.some(entry => !entry.isFile())) {
    throw Object.assign(new Error('A pasta de arquivos do backup possui uma estrutura inválida.'), { statusCode: 400 });
  }
  const actualStorageFiles = entries.map(entry => 'storage/uploads/' + entry.name);
  const expectedStorageCount = [...listed.keys()].filter(key => key.startsWith('storage/uploads/')).length;
  if (actualStorageFiles.length !== expectedStorageCount) {
    throw Object.assign(new Error('O backup contém arquivos não descritos no manifesto, ou faltam arquivos.'), { statusCode: 400 });
  }
  for (const file of actualStorageFiles) {
    if (!listed.has(file.toLowerCase())) throw Object.assign(new Error('O backup contém um arquivo não listado no manifesto: ' + path.basename(file)), { statusCode: 400 });
  }

  const dbStat = await fsp.stat(path.join(backupDirectory, 'data', 'db.json'));
  if (dbStat.size > 128 * 1024 * 1024) throw Object.assign(new Error('O banco local do backup excede o limite seguro de leitura.'), { statusCode: 413 });
  let store;
  try { store = JSON.parse(await fsp.readFile(path.join(backupDirectory, 'data', 'db.json'), 'utf8')); }
  catch { throw Object.assign(new Error('O banco de dados dentro do backup não é um JSON válido.'), { statusCode: 400 }); }
  if (!store || typeof store !== 'object' || !Array.isArray(store.projects) || !Array.isArray(store.assets) || !Array.isArray(store.gameContent)) {
    throw Object.assign(new Error('O banco do backup não contém a estrutura de dados esperada pelo DevForge.'), { statusCode: 400 });
  }
  return {
    store,
    storageDirectory,
    databasePath: path.join(backupDirectory, 'data', 'db.json'),
    summary: {
      createdAt: manifest.createdAt || null,
      appVersion: manifest.appVersion || 'Não informada',
      projectCount: store.projects.length,
      assetCount: store.assets.length,
      gameContentCount: store.gameContent.length,
      storageFileCount: expectedStorageCount,
      totalBytes,
      verifiedFiles: manifest.files.length
    }
  };
}

async function receiveAndValidateBackup(req) {
  const temporaryDirectory = await fsp.mkdtemp(path.join(os.tmpdir(), 'DevForge-Restore-'));
  try {
    const archivePath = path.join(temporaryDirectory, 'upload.zip');
    await saveRequestBodyToFile(req, archivePath, MAX_BACKUP_ARCHIVE_BYTES);
    const backupDirectory = path.join(temporaryDirectory, 'extracted');
    await extractBackupArchive(archivePath, backupDirectory, temporaryDirectory);
    return { ...(await validateBackupDirectory(backupDirectory)), temporaryDirectory };
  } catch (error) {
    await fsp.rm(temporaryDirectory, { recursive: true, force: true }).catch(() => {});
    throw error;
  }
}

async function restoreValidatedBackup(validated) {
  const transactionId = randomUUID();
  const stagedDatabase = DB_FILE + '.restore-' + transactionId;
  const previousDatabase = DB_FILE + '.before-restore-' + transactionId;
  const stagedStorage = STORAGE_DIR + '.restore-' + transactionId;
  const previousStorage = STORAGE_DIR + '.before-restore-' + transactionId;
  let databaseMoved = false;
  let storageMoved = false;
  let databaseInstalled = false;
  let storageInstalled = false;
  try {
    await fsp.mkdir(DATA_DIR, { recursive: true });
    await fsp.mkdir(path.dirname(STORAGE_DIR), { recursive: true });
    await fsp.copyFile(validated.databasePath, stagedDatabase, fs.constants.COPYFILE_EXCL);
    await fsp.cp(validated.storageDirectory, stagedStorage, { recursive: true, errorOnExist: true, force: false });
    await fsp.rename(DB_FILE, previousDatabase);
    databaseMoved = true;
    await fsp.rename(STORAGE_DIR, previousStorage);
    storageMoved = true;
    await fsp.rename(stagedDatabase, DB_FILE);
    databaseInstalled = true;
    await fsp.rename(stagedStorage, STORAGE_DIR);
    storageInstalled = true;
  } catch (error) {
    if (storageInstalled) await fsp.rm(STORAGE_DIR, { recursive: true, force: true }).catch(() => {});
    if (databaseInstalled) await fsp.rm(DB_FILE, { force: true }).catch(() => {});
    if (storageMoved) await fsp.rename(previousStorage, STORAGE_DIR).catch(() => {});
    if (databaseMoved) await fsp.rename(previousDatabase, DB_FILE).catch(() => {});
    await fsp.rm(stagedDatabase, { force: true }).catch(() => {});
    await fsp.rm(stagedStorage, { recursive: true, force: true }).catch(() => {});
    throw Object.assign(new Error('Não foi possível concluir a restauração. O estado anterior foi recuperado sempre que possível. Detalhe: ' + error.message), { statusCode: 500 });
  }
  await fsp.rm(previousDatabase, { force: true }).catch(error => console.warn('Banco anterior mantido após restauração:', error.message));
  await fsp.rm(previousStorage, { recursive: true, force: true }).catch(error => console.warn('Armazenamento anterior mantido após restauração:', error.message));
  return validated.summary;
}

async function serveStatic(req, res, pathname) {
  const requestedPath = pathname === '/' || pathname === '/home' || pathname === '/home/' ? '/home.html' : (pathname === '/app' || pathname === '/app/' ? '/index.html' : pathname);
  let decoded;
  try { decoded = decodeURIComponent(requestedPath); } catch { sendError(res, 400, 'Caminho inválido.'); return; }
  const normalized = path.normalize(decoded).replace(/^([.][.][/\\])+/, '');
  const filePath = path.resolve(PUBLIC_DIR, `.${normalized}`);
  if (!filePath.startsWith(PUBLIC_DIR + path.sep) && filePath !== path.join(PUBLIC_DIR, 'index.html')) {
    sendError(res, 403, 'Acesso negado.');
    return;
  }
  try {
    const stat = await fsp.stat(filePath);
    if (!stat.isFile()) throw new Error('Not a file');
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
      'Content-Length': stat.size,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    });
    fs.createReadStream(filePath).pipe(res);
  } catch {
    sendError(res, 404, 'Página não encontrada.');
  }
}

const PROFILE_ATTRIBUTE_KEYS = ['strength', 'dexterity', 'intelligence'];

function buildProfileEffectiveStats(character, profile = {}) {
  const stats = { ...(character?.stats || {}) };
  const allocated = profile?.allocatedAttributes || {};
  for (const key of PROFILE_ATTRIBUTE_KEYS) {
    stats[key] = (Number(stats[key]) || 0) + (Number(allocated[key]) || 0);
  }
  return stats;
}

function buildProfileDerivedStats(character, profile = {}) {
  const base = character?.stats || {};
  const allocated = profile?.allocatedAttributes || {};
  const strength = Math.max(0, Math.floor(Number(allocated.strength) || 0));
  const dexterity = Math.max(0, Math.floor(Number(allocated.dexterity) || 0));
  const intelligence = Math.max(0, Math.floor(Number(allocated.intelligence) || 0));
  return {
    maxHealth: Math.min(100000, Math.max(0, Number(base.health) || 0) + strength * 5),
    maxStamina: Math.min(100000, Math.max(0, Number(base.stamina) || 0) + dexterity * 3),
    defense: Math.min(100000, Math.max(0, Number(base.defense) || 0) + strength),
    mana: Math.min(100000, intelligence * 5),
    physicalAttack: strength * 2,
    magicPower: intelligence * 2,
    criticalChance: Math.min(100, dexterity * 0.5)
  };
}

async function handleApi(req, res, url) {
  const pathname = url.pathname;
  if (pathname === '/api/health' && req.method === 'GET') {
    return sendJson(res, 200, { name: 'DevForge', version: APP_VERSION, mode: 'local', timestamp: new Date().toISOString() });
  }
  if (pathname === '/api/backup/validate' && req.method === 'POST') {
    if (process.platform !== 'win32') return sendError(res, 501, 'A validação de backup está preparada para o Windows nesta versão.');
    let validated;
    try {
      validated = await receiveAndValidateBackup(req);
      return sendJson(res, 200, { valid: true, summary: validated.summary });
    } finally {
      if (validated?.temporaryDirectory) await fsp.rm(validated.temporaryDirectory, { recursive: true, force: true }).catch(() => {});
    }
  }

  if (pathname === '/api/backup/restore' && req.method === 'POST') {
    if (process.platform !== 'win32') return sendError(res, 501, 'A restauração de backup está preparada para o Windows nesta versão.');
    let validated;
    let summary;
    try {
      validated = await receiveAndValidateBackup(req);
      summary = await restoreValidatedBackup(validated);
    } finally {
      if (validated?.temporaryDirectory) await fsp.rm(validated.temporaryDirectory, { recursive: true, force: true }).catch(() => {});
    }
    return sendJson(res, 200, { restored: true, summary });
  }

  if (pathname === '/api/backup/summary' && req.method === 'GET') {
    const store = await readStore();
    let databaseBytes = 0;
    try { databaseBytes = (await fsp.stat(DB_FILE)).size; }
    catch { return sendError(res, 500, 'O banco local não está disponível para backup.'); }
    let storageFileCount = 0;
    let storageBytes = 0;
    try {
      const entries = await fsp.readdir(STORAGE_DIR, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isFile()) continue;
        const stat = await fsp.stat(path.join(STORAGE_DIR, entry.name));
        if (!stat.isFile()) continue;
        storageFileCount += 1;
        storageBytes += stat.size;
      }
    } catch (error) {
      console.error('Não foi possível calcular o tamanho do backup:', error.message);
      return sendError(res, 500, 'Não foi possível consultar o armazenamento local.');
    }
    const totalBytes = databaseBytes + storageBytes;
    return sendJson(res, 200, {
      summary: {
        projectCount: store.projects.length,
        assetCount: store.assets.length,
        gameContentCount: store.gameContent.length,
        storageFileCount,
        databaseBytes,
        storageBytes,
        totalBytes,
        maxBytes: MAX_PROJECT_EXPORT_BYTES,
        withinLimit: totalBytes <= MAX_PROJECT_EXPORT_BYTES,
        supported: process.platform === 'win32'
      }
    });
  }


  if (pathname === '/api/projects' && req.method === 'GET') {
    const store = await readStore();
    const projects = [...store.projects]
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map(project => projectWithCounts(project, store.assets));
    return sendJson(res, 200, { projects });
  }

  if (pathname === '/api/projects' && req.method === 'POST') {
    const body = await readJson(req);
    const name = cleanText(body.name, 80);
    const description = cleanText(body.description, 500);
    if (!name) return sendError(res, 400, 'Dê um nome ao projeto.');
    const store = await readStore();
    const now = new Date().toISOString();
    const project = { id: randomUUID(), name, description, createdAt: now, updatedAt: now };
    store.projects.push(project);
    await writeStore(store);
    return sendJson(res, 201, { project: projectWithCounts(project, store.assets) });
  }




  const projectProfileMatch = pathname.match(/^\/api\/projects\/([a-f0-9-]+)\/profile$/i);
  if (projectProfileMatch && ['GET', 'PUT'].includes(req.method)) {
    const projectId = projectProfileMatch[1];
    const store = await readStore();
    if (!store.projects.some(entry => entry.id === projectId)) return sendError(res, 404, 'Projeto não encontrado.');

    if (req.method === 'GET') {
      const profile = store.projectProfiles[projectId] || null;
      const character = profile
        ? store.gameContent.find(item => item.id === profile.characterId && item.projectId === projectId && item.type === 'character' && item.subtype === 'playable')
        : null;
      const normalizedProfile = profile ? {
        ...profile,
        attributePoints: Math.max(0, Math.floor(Number(profile.attributePoints) || 0)),
        allocatedAttributes: Object.fromEntries(PROFILE_ATTRIBUTE_KEYS.map(key => [key, Math.max(0, Math.floor(Number(profile.allocatedAttributes?.[key]) || 0))]))
      } : null;
      return sendJson(res, 200, {
        projectId,
        profile: normalizedProfile,
        character: character ? { id: character.id, name: character.name, stats: character.stats || {} } : null,
        effectiveStats: character ? buildProfileEffectiveStats(character, normalizedProfile || {}) : null,
        derivedStats: character ? buildProfileDerivedStats(character, normalizedProfile || {}) : null
      });
    }

    let body;
    try { body = await readJson(req, 16 * 1024); }
    catch (error) { return sendError(res, error.statusCode || 400, error.message); }
    const characterId = cleanText(body.characterId, 64);
    const character = store.gameContent.find(item =>
      item.id === characterId && item.projectId === projectId && item.type === 'character' && item.subtype === 'playable'
    );
    if (!character) return sendError(res, 400, 'Selecione um personagem jogável cadastrado no mesmo projeto.');

    const level = Number(body.level);
    if (!Number.isInteger(level) || level < 1 || level > 9999) {
      return sendError(res, 400, 'O nível do personagem precisa ser um inteiro entre 1 e 9.999.');
    }
    if (body.skillIds !== undefined && !Array.isArray(body.skillIds)) {
      return sendError(res, 400, 'As habilidades aprendidas precisam ser enviadas como uma lista.');
    }
    const skillIds = Array.isArray(body.skillIds) ? body.skillIds.map(value => cleanText(value, 64)).filter(Boolean) : [];
    if (skillIds.length > 100) return sendError(res, 400, 'O perfil aceita até 100 habilidades aprendidas.');
    if (new Set(skillIds).size !== skillIds.length) return sendError(res, 400, 'Não repita uma habilidade na lista do perfil.');

    const previous = store.projectProfiles[projectId] || {};
    const sameCharacter = characterId === previous.characterId;
    const allocatedAttributes = Object.fromEntries(PROFILE_ATTRIBUTE_KEYS.map(key => [
      key,
      sameCharacter ? Math.max(0, Math.floor(Number(previous.allocatedAttributes?.[key]) || 0)) : 0
    ]));
    const attributePoints = sameCharacter ? Math.max(0, Math.floor(Number(previous.attributePoints) || 0)) : 0;
    const effectiveStats = buildProfileEffectiveStats(character, { allocatedAttributes });
    const labels = { level: 'nível', strength: 'força', dexterity: 'destreza', intelligence: 'inteligência' };
    for (const skillId of skillIds) {
      const skill = store.gameContent.find(item =>
        item.id === skillId && item.projectId === projectId && item.type === 'skill'
      );
      if (!skill) return sendError(res, 400, 'Uma habilidade selecionada não existe no catálogo deste projeto.');
      const requirements = skill.requirements || {};
      const checks = [
        ['level', level],
        ['strength', Number(effectiveStats.strength) || 0],
        ['dexterity', Number(effectiveStats.dexterity) || 0],
        ['intelligence', Number(effectiveStats.intelligence) || 0]
      ];
      const unmet = checks.filter(([key, actual]) => requirements[key] !== null && requirements[key] !== undefined && Number(requirements[key]) > actual);
      if (unmet.length) {
        return sendError(res, 409, 'Não é possível aprender ' + skill.name + ': requisito de ' +
          unmet.map(([key]) => labels[key] + ' ' + requirements[key]).join(', ') + ' não atendido.');
      }
    }

    const previousLevel = Number(previous.level) || 1;
    const preservePartialExperience = level === previousLevel && sameCharacter;
    const profile = {
      characterId,
      level,
      skillIds,
      attributePoints,
      allocatedAttributes,
      experience: preservePartialExperience ? Math.max(0, Math.floor(Number(previous.experience) || 0)) : 0,
      totalExperience: sameCharacter ? Math.max(0, Math.floor(Number(previous.totalExperience) || 0)) : 0,
      experienceHistory: sameCharacter && Array.isArray(previous.experienceHistory) ? previous.experienceHistory.slice(-30) : [],
      completedQuestIds: sameCharacter && Array.isArray(previous.completedQuestIds) ? [...new Set(previous.completedQuestIds.filter(value => typeof value === 'string'))] : [],
      createdAt: sameCharacter && previous.createdAt ? previous.createdAt : new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    store.projectProfiles[projectId] = profile;
    await writeStore(store);
    return sendJson(res, 200, {
      projectId, profile,
      character: { id: character.id, name: character.name, stats: character.stats || {} },
      effectiveStats,
      derivedStats: buildProfileDerivedStats(character, profile)
    });
  }



  const projectProfileAttributesMatch = pathname.match(/^\/api\/projects\/([a-f0-9-]+)\/profile\/attributes$/i);
  if (projectProfileAttributesMatch && req.method === 'POST') {
    let body;
    try { body = await readJson(req, 8 * 1024); }
    catch (error) { return sendError(res, error.statusCode || 400, error.message); }
    const projectId = projectProfileAttributesMatch[1];
    const attribute = cleanText(body.attribute, 30);
    const points = Number(body.points === undefined ? 1 : body.points);
    if (!PROFILE_ATTRIBUTE_KEYS.includes(attribute)) return sendError(res, 400, 'Escolha força, destreza ou inteligência para distribuir os pontos.');
    if (!Number.isInteger(points) || points < 1 || points > 99) return sendError(res, 400, 'Distribua uma quantidade inteira de 1 a 99 pontos por operação.');

    const store = await readStore();
    if (!store.projects.some(entry => entry.id === projectId)) return sendError(res, 404, 'Projeto não encontrado.');
    const profile = store.projectProfiles[projectId];
    if (!profile) return sendError(res, 409, 'Salve um perfil de personagem antes de distribuir atributos.');
    const character = store.gameContent.find(item =>
      item.id === profile.characterId && item.projectId === projectId && item.type === 'character' && item.subtype === 'playable'
    );
    if (!character) return sendError(res, 409, 'O personagem ativo do perfil não está disponível.');

    const available = Math.max(0, Math.floor(Number(profile.attributePoints) || 0));
    if (points > available) return sendError(res, 409, 'Pontos insuficientes: você possui ' + available + ' ponto(s) disponível(is).');
    const allocated = Object.fromEntries(PROFILE_ATTRIBUTE_KEYS.map(key => [
      key, Math.max(0, Math.floor(Number(profile.allocatedAttributes?.[key]) || 0))
    ]));
    const currentEffective = (Number(character.stats?.[attribute]) || 0) + allocated[attribute];
    if (currentEffective + points > 9999) return sendError(res, 409, 'O atributo ' + attribute + ' não pode ultrapassar 9.999 pontos.');

    allocated[attribute] += points;
    profile.allocatedAttributes = allocated;
    profile.attributePoints = available - points;
    profile.updatedAt = new Date().toISOString();
    await writeStore(store);
    return sendJson(res, 200, {
      ok: true, projectId, profile,
      character: { id: character.id, name: character.name, stats: character.stats || {} },
      effectiveStats: buildProfileEffectiveStats(character, profile),
      derivedStats: buildProfileDerivedStats(character, profile)
    });
  }

  const projectProfileExperienceMatch = pathname.match(/^\/api\/projects\/([a-f0-9-]+)\/profile\/experience$/i);
  if (projectProfileExperienceMatch && req.method === 'POST') {
    let body;
    try { body = await readJson(req, 8 * 1024); }
    catch (error) { return sendError(res, error.statusCode || 400, error.message); }
    const projectId = projectProfileExperienceMatch[1];
    const sourceType = cleanText(body.sourceType, 20);
    const sourceId = cleanText(body.sourceId, 64);
    if (!['enemy', 'quest'].includes(sourceType) || !sourceId) return sendError(res, 400, 'Selecione uma fonte válida de experiência: inimigo ou missão.');
    const store = await readStore();
    if (!store.projects.some(entry => entry.id === projectId)) return sendError(res, 404, 'Projeto não encontrado.');
    const profile = store.projectProfiles[projectId];
    if (!profile) return sendError(res, 409, 'Configure e salve um perfil de personagem antes de conceder experiência.');
    const character = store.gameContent.find(item => item.id === profile.characterId && item.projectId === projectId && item.type === 'character' && item.subtype === 'playable');
    if (!character) return sendError(res, 409, 'O personagem ativo do perfil não está mais disponível. Atualize o perfil antes de conceder XP.');
    const source = store.gameContent.find(item => item.id === sourceId && item.projectId === projectId && item.type === sourceType);
    if (!source) return sendError(res, 404, sourceType === 'enemy' ? 'Inimigo não encontrado neste projeto.' : 'Missão não encontrada neste projeto.');
    const amount = sourceType === 'enemy' ? Number(source.stats?.xpReward) || 0 : Number(source.questData?.experienceReward) || 0;
    if (!Number.isInteger(amount) || amount < 1 || amount > 10000000) {
      return sendError(res, 409, sourceType === 'enemy' ? 'Este inimigo não possui uma recompensa de XP válida.' : 'Esta missão não possui uma recompensa de XP válida.');
    }
    const repeatableQuest = sourceType === 'quest' && source.questData?.repeatable === true;
    const completedQuestIds = Array.isArray(profile.completedQuestIds) ? profile.completedQuestIds : [];
    if (sourceType === 'quest' && !repeatableQuest && completedQuestIds.includes(sourceId)) {
      return sendError(res, 409, 'A recompensa desta missão não repetível já foi recebida neste projeto.');
    }
    const currencyAmount = sourceType === 'quest' ? Number(source.questData?.currencyReward) || 0 : 0;
    if (!Number.isInteger(currencyAmount) || currencyAmount < 0 || currencyAmount > 10000000) {
      return sendError(res, 409, 'Esta missão possui uma recompensa de moedas inválida. Corrija a ficha antes de concluir.');
    }
    const wallet = store.projectWallets[projectId] && typeof store.projectWallets[projectId] === 'object'
      ? store.projectWallets[projectId] : { balance: 0, history: [] };
    const currencyBalanceBefore = Number.isSafeInteger(wallet.balance) && wallet.balance >= 0 ? wallet.balance : 0;
    const currencyBalanceAfter = currencyBalanceBefore + currencyAmount;
    if (!Number.isSafeInteger(currencyBalanceAfter) || currencyBalanceAfter > 999999999) {
      return sendError(res, 409, 'O saldo máximo de moedas do projeto seria ultrapassado por esta recompensa.');
    }
    const requestedRewards = new Map();
    const questRewardItems = sourceType === 'quest' && Array.isArray(source.questData?.rewardItems) ? source.questData.rewardItems : [];
    for (const reward of questRewardItems) {
      const rewardItem = store.gameContent.find(entry => entry.id === reward.itemId && entry.projectId === projectId && entry.type === 'item');
      const quantity = Number(reward.quantity);
      if (!rewardItem || !Number.isInteger(quantity) || quantity < 1 || quantity > 9999) {
        return sendError(res, 409, 'Uma recompensa desta missão não aponta mais para um Item válido do projeto. Corrija a ficha antes de concluir a missão.');
      }
      const previous = requestedRewards.get(rewardItem.id);
      requestedRewards.set(rewardItem.id, {
        itemId: rewardItem.id,
        name: rewardItem.name,
        quantity: (previous?.quantity || 0) + quantity
      });
    }
    const currentInventory = store.projectInventories[projectId] && typeof store.projectInventories[projectId] === 'object'
      ? store.projectInventories[projectId] : {};
    const inventoryRewards = [...requestedRewards.values()].map(reward => ({
      ...reward,
      nextQuantity: (Number(currentInventory[reward.itemId]) || 0) + reward.quantity
    }));
    if (inventoryRewards.some(reward => !Number.isSafeInteger(reward.nextQuantity) || reward.nextQuantity > 999999999)) {
      return sendError(res, 409, 'O estoque máximo seria ultrapassado pela recompensa desta missão.');
    }
    const totalExperience = Math.max(0, Math.floor(Number(profile.totalExperience) || 0));
    if (totalExperience + amount > 999999999) return sendError(res, 409, 'O limite total de experiência deste perfil foi alcançado.');
    const levelBefore = Math.max(1, Math.min(9999, Math.floor(Number(profile.level) || 1)));
    let level = levelBefore;
    let experience = Math.max(0, Math.floor(Number(profile.experience) || 0)) + amount;
    let levelsGained = 0;
    while (level < 9999 && experience >= level * 100) {
      experience -= level * 100;
      level += 1;
      levelsGained += 1;
    }
    if (level >= 9999) experience = 0;
    const now = new Date().toISOString();
    const record = { id: randomUUID(), sourceType, sourceId, sourceName: source.name, amount, levelBefore, levelAfter: level, levelsGained, rewardItems: inventoryRewards.map(({ itemId, name, quantity }) => ({ itemId, name, quantity })), currencyReward: currencyAmount, currencyBalanceAfter, createdAt: now };
    profile.level = level;
    profile.experience = experience;
    profile.totalExperience = totalExperience + amount;
    profile.attributePoints = Math.max(0, Math.floor(Number(profile.attributePoints) || 0)) + (levelsGained * 3);
    profile.allocatedAttributes = Object.fromEntries(PROFILE_ATTRIBUTE_KEYS.map(key => [
      key, Math.max(0, Math.floor(Number(profile.allocatedAttributes?.[key]) || 0))
    ]));
    profile.experienceHistory = [...(Array.isArray(profile.experienceHistory) ? profile.experienceHistory : []), record].slice(-30);
    profile.completedQuestIds = sourceType === 'quest' && !repeatableQuest ? [...new Set([...completedQuestIds, sourceId])] : completedQuestIds;
    profile.updatedAt = now;
    if (inventoryRewards.length) {
      const inventory = store.projectInventories[projectId] ||= {};
      for (const reward of inventoryRewards) inventory[reward.itemId] = reward.nextQuantity;
    }
    if (currencyAmount > 0) {
      wallet.balance = currencyBalanceAfter;
      wallet.history = [...(Array.isArray(wallet.history) ? wallet.history : []), {
        id: randomUUID(), type: 'quest_reward', sourceId, sourceName: source.name,
        amount: currencyAmount, balanceBefore: currencyBalanceBefore, balanceAfter: currencyBalanceAfter, createdAt: now
      }].slice(-100);
      store.projectWallets[projectId] = wallet;
    }
    await writeStore(store);
    return sendJson(res, 200, {
      ok: true, projectId, award: record, inventoryRewards: record.rewardItems,
      currencyReward: { amount: currencyAmount, balance: currencyBalanceAfter }, profile,
      character: { id: character.id, name: character.name, stats: character.stats || {} },
      nextLevelExperience: level >= 9999 ? 0 : level * 100,
      derivedStats: buildProfileDerivedStats(character, profile)
    });
  }

  const projectInventoryMatch = pathname.match(/^\/api\/projects\/([a-f0-9-]+)\/inventory$/i);
  const projectInventoryAdjustMatch = pathname.match(/^\/api\/projects\/([a-f0-9-]+)\/inventory\/adjust$/i);
  const projectCurrencyAdjustMatch = pathname.match(/^\/api\/projects\/([a-f0-9-]+)\/inventory\/currency\/adjust$/i);
  const projectCraftMatch = pathname.match(/^\/api\/projects\/([a-f0-9-]+)\/craft$/i);

  if (projectInventoryMatch && req.method === 'GET') {
    const projectId = projectInventoryMatch[1];
    const store = await readStore();
    const project = store.projects.find(entry => entry.id === projectId);
    if (!project) return sendError(res, 404, 'Projeto não encontrado.');
    const inventory = store.projectInventories[projectId] && typeof store.projectInventories[projectId] === 'object'
      ? store.projectInventories[projectId] : {};
    const items = Object.entries(inventory).map(([itemId, quantity]) => {
      const item = store.gameContent.find(entry => entry.id === itemId && entry.projectId === projectId && entry.type === 'item');
      return item && Number.isInteger(quantity) && quantity > 0
        ? { itemId, name: item.name, subtype: item.subtype, quantity, stackable: item.itemData?.stackable !== false, maxStack: item.itemData?.maxStack || 99, weight: item.itemData?.weight || 0 }
        : null;
    }).filter(Boolean).sort((a,b) => a.name.localeCompare(b.name, 'pt-BR'));
    const wallet = store.projectWallets[projectId] && typeof store.projectWallets[projectId] === 'object' ? store.projectWallets[projectId] : { balance: 0, history: [] };
    return sendJson(res, 200, {
      projectId, items, totalEntries: items.length,
      currencyBalance: Number.isSafeInteger(wallet.balance) && wallet.balance >= 0 ? wallet.balance : 0,
      currencyHistory: (Array.isArray(wallet.history) ? wallet.history : []).slice(-30).reverse(),
      history: store.craftingHistory.filter(entry => entry.projectId === projectId).slice(-30).reverse()
    });
  }

  if (projectCurrencyAdjustMatch && req.method === 'POST') {
    let body;
    try { body = await readJson(req, 8 * 1024); }
    catch (error) { return sendError(res, error.statusCode || 400, error.message); }
    const projectId = projectCurrencyAdjustMatch[1];
    const delta = Number(body.delta);
    if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 999999) {
      return sendError(res, 400, 'Informe uma alteração inteira de moedas entre -999.999 e 999.999, diferente de zero.');
    }
    const store = await readStore();
    if (!store.projects.some(entry => entry.id === projectId)) return sendError(res, 404, 'Projeto não encontrado.');
    const wallet = store.projectWallets[projectId] ||= { balance: 0, history: [] };
    const balanceBefore = Number.isSafeInteger(wallet.balance) && wallet.balance >= 0 ? wallet.balance : 0;
    const balanceAfter = balanceBefore + delta;
    if (balanceAfter < 0) return sendError(res, 409, 'Saldo insuficiente para retirar essa quantidade de moedas.');
    if (balanceAfter > 999999999) return sendError(res, 409, 'O saldo máximo de moedas é 999.999.999.');
    const transaction = {
      id: randomUUID(), type: 'manual_adjustment', sourceName: cleanText(body.note, 120) || 'Ajuste manual',
      amount: delta, balanceBefore, balanceAfter, createdAt: new Date().toISOString()
    };
    wallet.balance = balanceAfter;
    wallet.history = [...(Array.isArray(wallet.history) ? wallet.history : []), transaction].slice(-100);
    store.projectWallets[projectId] = wallet;
    await writeStore(store);
    return sendJson(res, 200, { projectId, balance: balanceAfter, transaction });
  }

  if (projectInventoryAdjustMatch && req.method === 'POST') {
    let body;
    try { body = await readJson(req, 8 * 1024); }
    catch (error) { return sendError(res, error.statusCode || 400, error.message); }
    const projectId = projectInventoryAdjustMatch[1];
    const itemId = cleanText(body.itemId, 64);
    const delta = Number(body.delta);
    if (!itemId || !Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 999999) return sendError(res, 400, 'Informe um item e uma quantidade inteira entre -999.999 e 999.999, diferente de zero.');
    const store = await readStore();
    if (!store.projects.some(entry => entry.id === projectId)) return sendError(res, 404, 'Projeto não encontrado.');
    const item = store.gameContent.find(entry => entry.id === itemId && entry.projectId === projectId && entry.type === 'item');
    if (!item) return sendError(res, 404, 'O item precisa existir no catálogo do mesmo projeto.');
    const inventory = store.projectInventories[projectId] ||= {};
    const nextQuantity = (Number(inventory[itemId]) || 0) + delta;
    if (nextQuantity < 0) return sendError(res, 409, 'Estoque insuficiente para retirar essa quantidade.');
    if (nextQuantity > 999999999) return sendError(res, 400, 'O estoque máximo por item é 999.999.999 unidades.');
    if (nextQuantity === 0) delete inventory[itemId];
    else inventory[itemId] = nextQuantity;
    await writeStore(store);
    return sendJson(res, 200, { projectId, itemId, itemName: item.name, quantity: nextQuantity });
  }

  if (projectCraftMatch && req.method === 'POST') {
    let body;
    try { body = await readJson(req, 8 * 1024); }
    catch (error) { return sendError(res, error.statusCode || 400, error.message); }
    const projectId = projectCraftMatch[1];
    const recipeId = cleanText(body.recipeId, 64);
    const craftCount = body.quantity === undefined ? 1 : Number(body.quantity);
    if (!recipeId || !Number.isInteger(craftCount) || craftCount < 1 || craftCount > 999) return sendError(res, 400, 'Informe uma receita e uma quantidade de fabricação entre 1 e 999.');
    const store = await readStore();
    if (!store.projects.some(entry => entry.id === projectId)) return sendError(res, 404, 'Projeto não encontrado.');
    const recipe = store.gameContent.find(entry => entry.id === recipeId && entry.projectId === projectId && entry.type === 'recipe');
    if (!recipe || !recipe.recipeData) return sendError(res, 404, 'Receita não encontrada neste projeto.');
    const recipeData = recipe.recipeData;
    const requiresProfile = Number(recipeData.minLevel) > 0 || Boolean(recipeData.requiredSkillId);
    const profile = store.projectProfiles[projectId] || null;
    const activeCharacter = profile
      ? store.gameContent.find(item => item.id === profile.characterId && item.projectId === projectId && item.type === 'character' && item.subtype === 'playable')
      : null;
    if (requiresProfile && !activeCharacter) return sendError(res, 409, 'Configure um personagem jogável no perfil do inventário antes de fabricar esta receita.');
    if (Number(recipeData.minLevel) > 0 && Number(profile?.level || 0) < Number(recipeData.minLevel)) {
      return sendError(res, 409, 'Nível insuficiente: esta receita exige nível ' + recipeData.minLevel + '. Seu personagem está no nível ' + Number(profile?.level || 0) + '.');
    }
    if (recipeData.requiredSkillId && !(profile?.skillIds || []).includes(recipeData.requiredSkillId)) {
      return sendError(res, 409, 'Habilidade exigida ainda não aprendida: ' + (recipeData.requiredSkillName || 'habilidade da receita') + '.');
    }
    const inventory = store.projectInventories[projectId] ||= {};
    const required = recipe.recipeData.ingredients.map(line => ({
      itemId: line.itemId, name: line.name, quantity: line.quantity * craftCount,
      available: Number(inventory[line.itemId]) || 0
    }));
    const missing = required.filter(line => line.available < line.quantity);
    if (missing.length) return sendError(res, 409, 'Materiais insuficientes: ' + missing.map(line => line.name + ' (precisa ' + line.quantity + ', possui ' + line.available + ')').join('; '));
    const produced = recipe.recipeData.outputs.map(line => ({
      itemId: line.itemId, name: line.name, quantity: line.quantity * craftCount,
      available: Number(inventory[line.itemId]) || 0
    }));
    for (const line of required) {
      const next = (Number(inventory[line.itemId]) || 0) - line.quantity;
      if (next === 0) delete inventory[line.itemId];
      else inventory[line.itemId] = next;
    }
    for (const line of produced) {
      const next = (Number(inventory[line.itemId]) || 0) + line.quantity;
      if (next > 999999999) return sendError(res, 409, 'A fabricação excederia o limite de estoque de ' + line.name + '.');
      inventory[line.itemId] = next;
    }
    const transaction = {
      id: randomUUID(), projectId, recipeId, recipeName: recipe.name, quantity: craftCount,
      characterId: activeCharacter?.id || null, characterName: activeCharacter?.name || '', characterLevel: profile?.level || null,
      consumed: required.map(({itemId,name,quantity}) => ({itemId,name,quantity})),
      produced: produced.map(({itemId,name,quantity}) => ({itemId,name,quantity})),
      createdAt: new Date().toISOString()
    };
    store.craftingHistory.push(transaction);
    store.craftingHistory = store.craftingHistory.slice(-500);
    await writeStore(store);
    return sendJson(res, 200, { ok: true, transaction, inventory: Object.entries(inventory).map(([itemId,quantity]) => ({ itemId, quantity })) });
  }

  const projectExportMatch = pathname.match(/^\/api\/projects\/([a-f0-9-]+)\/export$/i);
  if (projectExportMatch && req.method === 'GET') {
    if (process.platform !== 'win32') {
      return sendError(res, 501, 'A geração do pacote ZIP está preparada para o Windows nesta versão.');
    }

    const projectId = projectExportMatch[1];
    const includeHistory = url.searchParams.get('history') === 'true';
    const store = await readStore();
    const project = store.projects.find(entry => entry.id === projectId);
    if (!project) return sendError(res, 404, 'Projeto não encontrado.');

    const projectAssets = store.assets.filter(asset => asset.projectId === projectId);
    const projectItems = store.gameContent.filter(item => item.projectId === projectId);
    const temporaryDirectory = await fsp.mkdtemp(path.join(os.tmpdir(), 'DevForge-Export-'));

    try {
      const packageDirectory = path.join(temporaryDirectory, 'package');
      const assetsDirectory = path.join(packageDirectory, 'assets');
      await fsp.mkdir(assetsDirectory, { recursive: true });

      let totalSourceBytes = 0;
      let exportedVersionCount = 0;
      const exportedAssets = [];

      for (const asset of projectAssets) {
        const versions = getAssetVersions(asset);
        const currentVersion = Number(asset.currentVersion) || Number(versions.at(-1)?.version) || 1;
        const selectedVersions = includeHistory
          ? versions
          : [versions.find(version => Number(version.version) === currentVersion) || versions.at(-1)].filter(Boolean);
        const exportedVersions = [];

        for (const version of selectedVersions) {
          const storedName = path.basename(String(version.storageName || asset.storageName || ''));
          if (!storedName || storedName === '.' || storedName === path.sep) {
            throw Object.assign(new Error('Um asset do projeto não possui arquivo de armazenamento válido: ' + (asset.displayName || asset.name)), { statusCode: 409 });
          }

          const sourcePath = path.join(STORAGE_DIR, storedName);
          let sourceStat;
          try {
            sourceStat = await fsp.stat(sourcePath);
          } catch {
            throw Object.assign(new Error('O arquivo de um asset não foi encontrado: ' + (version.name || asset.name)), { statusCode: 409 });
          }
          if (!sourceStat.isFile()) {
            throw Object.assign(new Error('Um asset selecionado não é um arquivo válido: ' + (version.name || asset.name)), { statusCode: 409 });
          }

          totalSourceBytes += sourceStat.size;
          if (totalSourceBytes > MAX_PROJECT_EXPORT_BYTES) {
            throw Object.assign(new Error('O pacote ultrapassaria o limite de 2 GB. Desmarque o histórico de versões ou divida o projeto em partes.'), { statusCode: 413 });
          }

          const safeAssetId = safeExportFileName(asset.id);
          const versionFolder = 'v' + Math.max(1, Number(version.version) || 1);
          const exportedName = safeExportFileName(version.name || version.originalName || asset.name);
          const relativePath = path.posix.join('assets', safeAssetId, versionFolder, exportedName);
          const destinationPath = path.join(packageDirectory, ...relativePath.split('/'));
          await fsp.mkdir(path.dirname(destinationPath), { recursive: true });
          await fsp.copyFile(sourcePath, destinationPath);

          exportedVersions.push({
            version: Number(version.version) || 1,
            name: version.name || version.originalName || asset.name,
            originalName: version.originalName || version.name || asset.name,
            mimeType: version.mimeType || contentTypeFor(version.name || asset.name),
            size: sourceStat.size,
            uploadedAt: version.uploadedAt || asset.createdAt || null,
            note: version.note || '',
            current: Number(version.version) === currentVersion,
            file: relativePath
          });
          exportedVersionCount += 1;
        }

        exportedAssets.push({
          id: asset.id,
          projectId: asset.projectId,
          name: asset.name,
          displayName: asset.displayName || asset.name,
          category: asset.category || 'Outros',
          description: asset.description || '',
          tags: Array.isArray(asset.tags) ? asset.tags : [],
          creator: asset.creator || '',
          source: asset.source || '',
          license: asset.license || '',
          folderPath: asset.folderPath || '',
          currentVersion,
          versions: exportedVersions
        });
      }

      const exportManifest = {
        format: 'devforge-project-package',
        schemaVersion: 1,
        exportedAt: new Date().toISOString(),
        project: {
          id: project.id,
          name: project.name,
          description: project.description || '',
          createdAt: project.createdAt || null,
          updatedAt: project.updatedAt || null
        },
        gameContent: projectItems,
        assets: exportedAssets,
        summary: {
          gameContentCount: projectItems.length,
          assetCount: projectAssets.length,
          assetVersionCount: exportedVersionCount,
          includesVersionHistory: includeHistory,
          sourceBytes: totalSourceBytes,
          binaryFilesIncluded: true
        }
      };

      await fsp.writeFile(
        path.join(packageDirectory, 'manifest.json'),
        JSON.stringify(exportManifest, null, 2),
        'utf8'
      );
      await fsp.writeFile(
        path.join(packageDirectory, 'game-content.csv'),
        buildGameContentExportCsv(projectItems),
        'utf8'
      );

      const unrealDirectory = path.join(packageDirectory, 'unreal');
      await fsp.mkdir(unrealDirectory, { recursive: true });
      await Promise.all([
        // O preset atual suporta somente armas e armaduras; personagens aguardam a fase final de integração Unreal.
        fsp.writeFile(path.join(unrealDirectory, 'GameContent.csv'), buildUnrealGameContentCsv(projectItems.filter(item => item.type === 'weapon' || item.type === 'armor')), 'utf8'),
        fsp.writeFile(path.join(unrealDirectory, 'AssetMapping.csv'), buildUnrealAssetMappingCsv(exportedAssets), 'utf8'),
        fsp.writeFile(path.join(unrealDirectory, 'FDevForgeGameContentRow.h'), buildUnrealGameContentRowHeader(), 'utf8'),
        fsp.writeFile(path.join(unrealDirectory, 'README-IMPORT.txt'), buildUnrealImportReadme(), 'utf8')
      ]);

      const unrealToolsDirectory = path.join(ROOT, 'Tools', 'Unreal');
      await fsp.copyFile(
        path.join(unrealToolsDirectory, 'ImportDevForgePackage.py'),
        path.join(unrealDirectory, 'ImportDevForgePackage.py')
      );
      await fsp.cp(
        path.join(unrealToolsDirectory, 'DevForgeImporter'),
        path.join(unrealDirectory, 'plugin', 'DevForgeImporter'),
        { recursive: true }
      );

      await fsp.writeFile(
        path.join(packageDirectory, 'README.txt'),
        [
          'DEVFORGE — PACOTE DE PROJETO',
          '',
          'Este pacote contém os dados e os arquivos binários exportados do projeto.',
          '',
          'manifest.json: dados estruturados, assets, versões e caminhos relativos dos arquivos.',
          'game-content.csv: tabela dos itens cadastrados no Game Content Studio.',
          'assets/: arquivos exportados, organizados por identificador de asset e versão.',
          'unreal/: preset de DataTable para Unreal Engine 5, estrutura C++ e mapa de assets.',
          '',
          'Os campos linkedAssetId, linkedImageAssetId e generationBaseImageAssetId',
          'no manifest.json apontam para os assets correspondentes na lista "assets".',
          'Use os caminhos relativos informados nas versões para localizar os arquivos.',
          '',
          'O pacote não inclui configurações privadas, .env, histórico do ATLAS ou o banco local completo.'
        ].join('\r\n'),
        'utf8'
      );

      const safeProjectName = safeExportFileName(project.name)
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^A-Za-z0-9_-]+/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '') || 'projeto';
      const archiveName = 'DevForge-' + safeProjectName + '-' +
        new Date().toISOString().slice(0, 10) + '.zip';
      const archivePath = path.join(temporaryDirectory, archiveName);
      const scriptPath = path.join(temporaryDirectory, 'create-archive.ps1');
      const script = [
        'param(',
        '  [Parameter(Mandatory=$true)][string]$SourcePath,',
        '  [Parameter(Mandatory=$true)][string]$DestinationPath',
        ')',
        '$ErrorActionPreference = "Stop"',
        '$source = Join-Path -Path $SourcePath -ChildPath "*"',
        'Compress-Archive -Path $source -DestinationPath $DestinationPath -CompressionLevel NoCompression -Force',
        'if (-not (Test-Path -LiteralPath $DestinationPath)) { throw "Arquivo ZIP não foi criado." }'
      ].join('\r\n');
      await fsp.writeFile(scriptPath, script, 'utf8');

      try {
        await execFileAsync('powershell.exe', [
          '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
          '-File', scriptPath,
          '-SourcePath', packageDirectory,
          '-DestinationPath', archivePath
        ], {
          cwd: temporaryDirectory,
          windowsHide: true,
          timeout: 300000,
          maxBuffer: 2 * 1024 * 1024
        });
      } catch (error) {
        console.error('Falha ao compactar pacote DevForge:', error.message);
        throw Object.assign(new Error('Não foi possível criar o pacote ZIP. Verifique o espaço disponível em disco e tente novamente.'), { statusCode: 500 });
      }

      const archiveStat = await fsp.stat(archivePath);
      res.writeHead(200, {
        'Content-Type': 'application/zip',
        'Content-Length': archiveStat.size,
        'Content-Disposition': "attachment; filename=\"" + archiveName + "\"; filename*=UTF-8''" + encodeURIComponent(archiveName),
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff'
      });
      await pipeline(fs.createReadStream(archivePath), res);
      return;
    } finally {
      await fsp.rm(temporaryDirectory, { recursive: true, force: true }).catch(error => {
        console.warn('Não foi possível remover os arquivos temporários da exportação:', error.message);
      });
    }
  }


  if (pathname === '/api/backup' && req.method === 'GET') {
    if (process.platform !== 'win32') {
      return sendError(res, 501, 'A geração do backup ZIP está preparada para o Windows nesta versão.');
    }

    const store = await readStore();
    const temporaryDirectory = await fsp.mkdtemp(path.join(os.tmpdir(), 'DevForge-Backup-'));
    try {
      const backupDirectory = path.join(temporaryDirectory, 'backup');
      const dataDirectory = path.join(backupDirectory, 'data');
      const uploadDirectory = path.join(backupDirectory, 'storage', 'uploads');
      await fsp.mkdir(dataDirectory, { recursive: true });
      await fsp.mkdir(uploadDirectory, { recursive: true });

      const files = [];
      const databaseSourceStat = await fsp.stat(DB_FILE);
      if (databaseSourceStat.size > MAX_PROJECT_EXPORT_BYTES) {
        throw Object.assign(new Error('O banco local ultrapassa o limite de 2 GB para backup.'), { statusCode: 413 });
      }
      let totalSourceBytes = databaseSourceStat.size;
      const databaseCopy = path.join(dataDirectory, 'db.json');
      await fsp.copyFile(DB_FILE, databaseCopy);
      const databaseStat = await fsp.stat(databaseCopy);
      if (databaseStat.size !== databaseSourceStat.size) {
        throw Object.assign(new Error('O banco local mudou durante a criação do backup.'), { statusCode: 409 });
      }
      files.push({
        path: 'data/db.json',
        size: databaseStat.size,
        sha256: await hashFileSha256(databaseCopy)
      });

      const storageEntries = await fsp.readdir(STORAGE_DIR, { withFileTypes: true });
      for (const entry of storageEntries) {
        if (!entry.isFile()) continue;
        const sourcePath = path.join(STORAGE_DIR, entry.name);
        const sourceStat = await fsp.stat(sourcePath);
        if (!sourceStat.isFile()) continue;
        totalSourceBytes += sourceStat.size;
        if (totalSourceBytes > MAX_PROJECT_EXPORT_BYTES) {
          throw Object.assign(
            new Error('O backup ultrapassaria o limite de 2 GB. Faça cópias separadas dos arquivos maiores ou reduza o armazenamento antes de tentar novamente.'),
            { statusCode: 413 }
          );
        }
        const destinationPath = path.join(uploadDirectory, entry.name);
        await fsp.copyFile(sourcePath, destinationPath);
        const copiedStat = await fsp.stat(destinationPath);
        if (copiedStat.size !== sourceStat.size) {
          throw Object.assign(new Error('Um arquivo mudou durante a criação do backup: ' + entry.name), { statusCode: 409 });
        }
        files.push({
          path: 'storage/uploads/' + entry.name,
          size: copiedStat.size,
          sha256: await hashFileSha256(destinationPath)
        });
      }

      if (totalSourceBytes > MAX_PROJECT_EXPORT_BYTES) {
        throw Object.assign(new Error('O backup ultrapassaria o limite de 2 GB.'), { statusCode: 413 });
      }

      const createdAt = new Date().toISOString();
      const backupManifest = {
        format: 'devforge-full-workspace-backup',
        schemaVersion: 1,
        appVersion: APP_VERSION,
        createdAt,
        summary: {
          projectCount: store.projects.length,
          assetCount: store.assets.length,
          gameContentCount: store.gameContent.length,
          storageFileCount: files.length - 1,
          databaseBytes: databaseStat.size,
          storageBytes: totalSourceBytes - databaseStat.size,
          totalBytes: totalSourceBytes
        },
        files
      };
      await fsp.writeFile(
        path.join(backupDirectory, 'backup-manifest.json'),
        JSON.stringify(backupManifest, null, 2),
        'utf8'
      );
      await fsp.writeFile(
        path.join(backupDirectory, 'README.txt'),
        [
          'DEVFORGE — BACKUP COMPLETO DO WORKSPACE',
          '',
          'data/db.json contém os projetos, assets, versões, metadados e Game Content.',
          'storage/uploads/ contém todos os arquivos físicos do armazenamento, inclusive arquivos sem vínculo.',
          'backup-manifest.json lista tamanho e SHA-256 de cada arquivo copiado.',
          '',
          'Este backup não inclui .env, modelos locais de IA, instalações do ComfyUI/ATLAS ou arquivos fora da pasta de armazenamento do DevForge.',
          'Guarde este ZIP em outro disco ou local seguro. Não extraia os arquivos sobre uma instalação em execução.',
          ''
        ].join('\r\n'),
        'utf8'
      );

      const timestamp = createdAt.replace(/[:.]/g, '-').replace('T', '_').replace('Z', '');
      const archiveName = 'DevForge-Backup-' + timestamp + '.zip';
      const archivePath = path.join(temporaryDirectory, archiveName);
      const scriptPath = path.join(temporaryDirectory, 'create-backup.ps1');
      const script = [
        'param(',
        '  [Parameter(Mandatory=$true)][string]$SourcePath,',
        '  [Parameter(Mandatory=$true)][string]$DestinationPath',
        ')',
        '$ErrorActionPreference = "Stop"',
        '$source = Join-Path -Path $SourcePath -ChildPath "*"',
        'Compress-Archive -Path $source -DestinationPath $DestinationPath -CompressionLevel NoCompression -Force',
        'if (-not (Test-Path -LiteralPath $DestinationPath)) { throw "Arquivo ZIP não foi criado." }'
      ].join('\r\n');
      await fsp.writeFile(scriptPath, script, 'utf8');

      try {
        await execFileAsync('powershell.exe', [
          '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
          '-File', scriptPath,
          '-SourcePath', backupDirectory,
          '-DestinationPath', archivePath
        ], {
          cwd: temporaryDirectory,
          windowsHide: true,
          timeout: 300000,
          maxBuffer: 2 * 1024 * 1024
        });
      } catch (error) {
        console.error('Falha ao compactar backup DevForge:', error.message);
        throw Object.assign(new Error('Não foi possível criar o backup ZIP. Verifique o espaço disponível em disco e tente novamente.'), { statusCode: 500 });
      }

      const archiveStat = await fsp.stat(archivePath);
      res.writeHead(200, {
        'Content-Type': 'application/zip',
        'Content-Length': archiveStat.size,
        'Content-Disposition': 'attachment; filename="' + archiveName + '"; filename*=UTF-8\'\'' + encodeURIComponent(archiveName),
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff'
      });
      await pipeline(fs.createReadStream(archivePath), res);
      return;
    } finally {
      await fsp.rm(temporaryDirectory, { recursive: true, force: true }).catch(error => {
        console.warn('Não foi possível remover os arquivos temporários do backup:', error.message);
      });
    }
  }

  const projectDeleteMatch = pathname.match(/^\/api\/projects\/([a-f0-9-]+)$/i);
  if (projectDeleteMatch && req.method === 'DELETE') {
    const projectId = projectDeleteMatch[1];
    const store = await readStore();
    const projectIndex = store.projects.findIndex(project => project.id === projectId);
    if (projectIndex < 0) return sendError(res, 404, 'Projeto não encontrado.');

    const projectItems = store.gameContent.filter(item => item.projectId === projectId);
    if (projectItems.some(item => activeImageGenerations.has(item.id) || activeModelGenerations.has(item.id))) {
      return sendError(res, 409, 'Há uma geração de imagem em andamento para este projeto. Aguarde terminar antes de excluí-lo.');
    }

    const projectAssets = store.assets.filter(asset => asset.projectId === projectId);
    const storageNames = [...new Set(projectAssets.flatMap(asset =>
      getAssetVersions(asset).map(version => version.storageName || asset.storageName).filter(Boolean)
    ))];

    const [project] = store.projects.splice(projectIndex, 1);
    store.assets = store.assets.filter(asset => asset.projectId !== projectId);
    store.gameContent = store.gameContent.filter(item => item.projectId !== projectId);
    delete store.projectProfiles[projectId];
    delete store.projectInventories[projectId];
    delete store.projectWallets[projectId];
    store.craftingHistory = store.craftingHistory.filter(entry => entry.projectId !== projectId);
    await writeStore(store);

    await Promise.all(storageNames.map(storageName =>
      fsp.rm(path.join(STORAGE_DIR, path.basename(storageName)), { force: true }).catch(error => {
        console.warn('Não foi possível remover um arquivo do projeto excluído:', error.message);
      })
    ));

    return sendJson(res, 200, {
      ok: true,
      project: { id: project.id, name: project.name },
      deletedAssets: projectAssets.length,
      deletedItems: projectItems.length
    });
  }

  if (pathname === '/api/game-content' && req.method === 'GET') {
    const store = await readStore();
    const items = [...store.gameContent]
      .map(item => ({ ...item, folderPath: item.folderPath || gameContentFolderPath(item.type, item.subtype, item.name) }))
      .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
    return sendJson(res, 200, { items });
  }

  if (pathname === '/api/game-content' && req.method === 'POST') {
    let body;
    try { body = await readJson(req, 64 * 1024); }
    catch (error) { return sendError(res, error.statusCode || 400, error.message); }
    const store = await readStore();
    let item;
    try { item = buildGameContentRecord(body, store); }
    catch (error) { return sendError(res, error.statusCode || 400, error.message); }
    store.gameContent.push(item);
    syncGameContentAssetFolders(store, item);
    await writeStore(store);
    return sendJson(res, 201, { item });
  }


  const gameContentDuplicateMatch = pathname.match(/^\/api\/game-content\/([a-f0-9-]+)\/duplicate$/i);
  if (gameContentDuplicateMatch && req.method === 'POST') {
    const sourceId = gameContentDuplicateMatch[1];
    if (activeImageGenerations.has(sourceId) || activeModelGenerations.has(sourceId)) {
      return sendError(res, 409, 'Este item está sendo processado. Aguarde a geração terminar antes de duplicá-lo.');
    }
    const store = await readStore();
    const source = store.gameContent.find(item => item.id === sourceId);
    if (!source) return sendError(res, 404, 'Item de jogo não encontrado.');

    const existingNames = new Set(store.gameContent
      .filter(item => item.projectId === source.projectId)
      .map(item => String(item.name || '').toLocaleLowerCase('pt-BR')));
    const baseName = cleanText(source.name, 120);
    let copyName = '';
    for (let number = 1; number <= 9999; number += 1) {
      const suffix = number === 1 ? ' (Cópia)' : ' (Cópia ' + number + ')';
      copyName = baseName.slice(0, 120 - suffix.length).trimEnd() + suffix;
      if (!existingNames.has(copyName.toLocaleLowerCase('pt-BR'))) break;
      copyName = '';
    }
    if (!copyName) return sendError(res, 409, 'Não foi possível encontrar um nome disponível para a cópia.');

    let duplicate;
    try {
      duplicate = buildGameContentRecord({ ...source, name: copyName }, store);
    } catch (error) {
      return sendError(res, error.statusCode || 400, error.message);
    }
    store.gameContent.push(duplicate);
    // Os assets continuam compartilhados por referência. Não movemos suas pastas
    // para a cópia, evitando alterar a organização do item original.
    await writeStore(store);
    return sendJson(res, 201, { item: duplicate, sourceId });
  }

  const referenceGenerationMatch = pathname.match(/^\/api\/game-content\/([a-f0-9-]+)\/generate-reference$/i);
  if (referenceGenerationMatch && req.method === 'POST') {
    const itemId = referenceGenerationMatch[1];
    if (activeImageGenerations.size > 0 || activeModelGenerations.size > 0) return sendError(res, 409, 'Já existe uma geração de imagem ou modelo 3D em andamento. Aguarde terminar antes de iniciar outra para poupar memória.');

    let body;
    try { body = await readJson(req, 12 * 1024); }
    catch (error) { return sendError(res, error.statusCode || 400, error.message); }

    activeImageGenerations.add(itemId);
    let createdStorageName = null;
    try {
      const store = await readStore();
      const item = store.gameContent.find(entry => entry.id === itemId);
      if (!item) return sendError(res, 404, 'Item de jogo não encontrado.');
      if (['dialogue', 'lore'].includes(item.type)) {
        return sendError(res, 400, 'Diálogos e lore são conteúdo narrativo e não aceitam geração automática de imagem de referência.');
      }
      const localStatus = await getComfyUIStatus();
      if (!localStatus.connected) return sendError(res, 503, 'ComfyUI local está fechado ou indisponível. Abra o servidor local na porta 8188.');
      if (localStatus.checkpointAvailable === false) {
        return sendError(res, 409, 'O ComfyUI está aberto, mas não encontrou nenhum checkpoint utilizável em models/checkpoints.');
      }

      const project = store.projects.find(entry => entry.id === item.projectId);
      let imageToImageSource = null;
      if (item.subtype === 'sword') {
        const baseImageAsset = store.assets.find(asset =>
          asset.id === item.generationBaseImageAssetId && asset.projectId === item.projectId
        );
        if (!baseImageAsset) {
          return sendError(res, 400, 'Antes de gerar a espada, envie a imagem original em "Imagem-base da espada". O modo por texto foi desativado para evitar outra imagem sem formato correto.');
        }

        const baseVersions = getAssetVersions(baseImageAsset);
        const baseVersion = baseVersions.find(version => Number(version.version) === Number(baseImageAsset.currentVersion)) || baseVersions.at(-1);
        const baseFilename = baseVersion?.name || baseImageAsset.name || '';
        const baseExtension = path.extname(baseFilename).slice(1).toLowerCase();
        const baseStorageName = baseVersion?.storageName || baseImageAsset.storageName;
        if (!baseVersion || !baseStorageName || !['png', 'jpg', 'jpeg', 'webp'].includes(baseExtension)) {
          return sendError(res, 400, 'A imagem-base da espada precisa ser PNG, JPG ou WEBP. Selecione ou envie outra imagem.');
        }

        const baseBuffer = await fsp.readFile(path.join(STORAGE_DIR, path.basename(baseStorageName)));
        if (!baseBuffer.length || baseBuffer.length > 10 * 1024 * 1024) {
          return sendError(res, 400, 'A imagem-base precisa ter até 10 MB.');
        }
        imageToImageSource = await uploadImageToComfyUI(
          baseBuffer,
          'devforge-sword-base-' + randomUUID() + '.' + baseExtension,
          baseVersion.mimeType || contentTypeFor(baseFilename)
        );
      }

      const visual = item.visual || {};
      const isCharacter = item.type === 'character';
      const isEnemy = item.type === 'enemy';
      const isSkill = item.type === 'skill';
      const isQuest = item.type === 'quest';
      const isRecipe = item.type === 'recipe';
      const typeLabel = isRecipe ? 'crafting recipe icon' : (item.type === 'weapon' ? 'weapon' : (isCharacter ? 'character' : (isEnemy ? 'enemy' : (isSkill ? 'skill or status effect' : (isQuest ? 'quest' : 'armor piece')))));
      const subtypeLabel = GAME_CONTENT_FOLDER_SUBTYPES[item.subtype] || item.subtype;
      const shape = isRecipe ? { identity: 'ONE clean 2D crafting recipe icon representing the registered recipe, with a single symbol related to its output and no text.', exclusions: '3D object render, full environment, character, multiple products, text, lettering, watermark, interface, card frame, packaging' } : (GAME_CONTENT_REFERENCE_SHAPES[item.subtype] || GAME_CONTENT_REFERENCE_SHAPES.other);
      const referenceView = isRecipe ? 'SQUARE ICON COMPOSITION: centered symbolic crafting icon, balanced silhouette, clean neutral background, front-facing emblem, fully inside the frame.' : (GAME_CONTENT_REFERENCE_VIEWS[item.subtype] || GAME_CONTENT_REFERENCE_VIEWS.other);
      const extraPrompt = cleanText(body.extraPrompt, 600);
      const pairCountExclusions = {
        sword: 'second sword, second blade, dual swords, paired swords, crossed swords, crossed blades, crisscrossed blades, X-shaped weapon arrangement, two swords forming an X',
        daggers: 'third dagger, extra daggers beyond the required pair, additional pair, unrelated props',
        gloves: 'third glove, extra gloves beyond the left and right pair, additional pairs of gloves, unrelated props',
        legs: 'third leg guard, extra leg guards beyond the required pair, additional leg armor pieces, unrelated props',
        boots: 'third boot, extra boots beyond the required pair, additional pairs of boots, unrelated props'
      };
      const countExclusions = pairCountExclusions[item.subtype] ||
        'multiple objects, duplicate item, extra copies of the selected object, unrelated props';
      const isSpikedGauntlet = item.subtype === 'gloves' &&
        /espinh|spik|thorn/i.test([item.name, item.description, visual.details].filter(Boolean).join(' '));
      const equipmentComposition = {
        daggers: 'exactly two daggers displayed together as one matching pair',
        gloves: 'exactly two complete armored gloves, left and right, displayed together as one matching pair and one equipment set',
        legs: 'exactly two leg armor pieces displayed together as one matching pair',
        boots: 'exactly two boots displayed together as one matching pair'
      }[item.subtype] || 'one single complete equipment object';
      const detailedNegativePrompt = [
        'paper, sheet of paper, parchment, blueprint, sketch, drawing, illustration, poster, frame, border, card, packaging, product box, background scenery, environment, landscape, battlefield, desert, sand, dirt, grass, rocks, floor, ground plane, table, pedestal, horizon, sky, room, architecture, cast shadow, long shadow, reflection on background, textured backdrop, gradient background, cluttered background, cropped object, cut off, human, person, character holding weapon, mannequin, collage, grid, multiple panels, text, logo, watermark, blurry, low detail, plastic look, toy look, dynamic action pose, dutch angle, extreme perspective, foreshortening, diagonal tilt',
        countExclusions,
        item.subtype === 'sword' ? 'vertical sword, upright sword, sword scabbard, sword sheath, sword case, two blades, crossed blades, X-shaped swords' : '',
        item.subtype === 'gloves' ? 'gold, golden, gold-colored metal, gilded metal, gold plating, brass, bronze, copper, yellow metal, all-black armor, black rubber, black plastic, matte black nonmetal material, neon, glowing wrist, LED, luminous strip, light-up bracelet, smartwatch, digital watch, watch face, screen, display, electronic device, circuit board, futuristic wrist gadget, bracelet, bare skin, exposed human skin, human arms, human forearms, extra hands, extra arms, floating hands, smooth plain gauntlets, missing spikes, spike-free gloves' : 'separate human hands, fingers, arms',
        shape.exclusions
      ].filter(Boolean).join(', ');

      const detailedLocalPrompt = [
        'Registered equipment type: ' + typeLabel + '. Registered subtype: ' + subtypeLabel + '.',
        shape.identity,
        referenceView,
        item.subtype === 'gloves' ? 'PAIR SCALE LOCK: render both gloves at identical scale, equal detail and equal distance from the camera. Never make one glove a close-up and the other a miniature.' : '',
        item.subtype === 'gloves' ? 'IRON MATERIAL LOCK: make both gloves from clearly readable forged IRON and STEEL in medium silver-gray, cool steel-gray and restrained gunmetal shadows. The main armor plates must catch visible neutral metallic highlights so the material reads as iron, not black rubber or black plastic. Use brushed and forged metal texture. Keep the majority of the visible armor medium silver-gray; use dark gunmetal only in seams and recesses. No pure black finish, no yellow metal, no gold, brass, bronze or copper.' : '',
        item.subtype === 'gloves' ? 'HISTORICAL GAUNTLET CUFF: each glove ends in a plain, articulated medieval metal cuff made from overlapping iron plates. It is a protective armor cuff, not a bracelet or device. No ornament glowing at the wrist.' : '',
        isSpikedGauntlet ? 'SPIKED IRON GAUNTLET DETAIL: BOTH gloves have clearly visible physical iron spikes, not just decoration. Put three to five short pointed conical steel spikes on the knuckle ridge and back-of-hand plate of EACH glove. The spikes project outward from solid metal bases riveted to the armor. Add only one or two small matching spikes near the outer cuff edge. Keep all five armored fingers visible and unobstructed. Make the spikes easy to recognize in the front catalog view.' : '',
        item.subtype === 'sword' ? 'SWORD HILT VISIBILITY LOCK: show the separate leather-wrapped handle between crossguard and pommel. The handle is a visible cylindrical handgrip, not another blade; leave a clear visual boundary between blade, guard, grip and pommel.' : '',
        item.subtype === 'sword' ? 'SWORD SILHOUETTE LOCK: one single horizontal sword on one straight axis, with one blade, one perpendicular crossguard, one aligned grip and one pommel. The overall sword must never form an X or cross another blade.' : '',
        'Create a clean isolated game-asset reference, not an action scene or concept-art composition.',
        cleanText(visual.materials, 160),
        cleanText(visual.colors, 160),
        cleanText(visual.details, 360),
        cleanText(item.description, 220),
        extraPrompt,
        item.subtype === 'gloves' ? 'FINAL MATERIAL OVERRIDE: ignore any decorative wording that asks for gold, brass or bronze. Use iron and steel only, in neutral silver-gray and dark gunmetal tones.' : '',
        isSpikedGauntlet ? 'FINAL SPIKE CHECK: both gloves must visibly have three to five attached iron spikes across each knuckle ridge and backhand plate. No smooth plain gauntlets, no missing spikes, and no electronic wrist accessory.' : '',
        item.subtype === 'sword' ? 'FINAL GEOMETRY OVERRIDE: the long steel blade is the dominant visible part and must occupy at least 70 percent of the sword length. The complete short hilt must ALSO be present: crossguard, separate leather-wrapped handgrip and pommel. Never output only the handle or only the blade. One straight horizontal sword, one blade only; never cross blades or make an X.' : '',
        'FINAL CHECK: keep the selected equipment category and its view. Show every required part fully visible and attached. Design notes may add surface decoration but must not remove the basic construction of the equipment.',
        equipmentComposition + ', presented as a single clean catalog entry, every required piece fully visible, centered with wide clear margins, set occupies about 70 percent of the frame, no scene and no presentation board, isolated catalog cutout, uniform solid chroma green background (#00FF00), perfectly flat evenly colored background with no texture, gradient, paper, floor or horizon, no cast shadow or reflection outside the equipment, high-end AAA video game asset render, physically based realistic materials, fine surface microdetail, crisp crafted edges, clean readable silhouette, intricate but coherent design, sharp focus, balanced studio lighting on the equipment'
      ].filter(Boolean).join(', ');

      // These two equipment types use deliberately short prompts. The base diffusion
      // checkpoint may truncate long CLIP text; category geometry and required parts
      // must therefore appear first and fit inside a compact description.
      let localPrompt = detailedLocalPrompt;
      let negativePrompt = detailedNegativePrompt;

      if (isCharacter) {
        const characterDesignNotes = [
          cleanText(visual.materials, 90), cleanText(visual.colors, 70),
          cleanText(visual.details, 150), cleanText(item.description, 160), cleanText(extraPrompt, 120)
        ].filter(Boolean).join('; ');
        localPrompt = [
          'Create ONE original high-quality fantasy video game character as a complete full-body 3D asset reference.',
          'Show one single character standing upright in a neutral relaxed A-pose, facing the camera with only a slight three-quarter turn. Keep the head, torso, both arms, both hands, both legs and both feet fully visible; do not crop any body part.',
          'Use believable human or fantasy-humanoid anatomy, natural body proportions, a clear readable silhouette, correctly connected limbs, hands with five fingers each, and feet planted on the same baseline.',
          'Design clothing, armor, accessories and hairstyle to match the selected character category and written concept. Keep the character as the single main subject.',
          'Character category: ' + subtypeLabel + '.', characterDesignNotes,
          'Render as a realistic AAA game character with physically based materials, fine surface detail, restrained highlights, clear material separation and crafted details. Avoid a plastic or toy appearance.',
          'Isolated single character, centered, full body with generous empty margins, plain uniform neutral-gray studio background, no scene, no props and no presentation board.'
        ].filter(Boolean).join(' ');
        negativePrompt = 'multiple characters, crowd, group, duplicate person, extra head, extra face, extra arms, extra legs, extra hands, missing limbs, fused limbs, disconnected body parts, malformed anatomy, missing fingers, more than five fingers, cropped head, cropped hands, cropped feet, cut off legs, floating body parts, action scene, dramatic pose, extreme perspective, dutch angle, close-up portrait, chibi, cartoon, anime, toy, plastic, low detail, blurry, paper, parchment, blueprint, poster, frame, border, text, logo, watermark, scenery, landscape, room, battlefield, furniture, pedestal, table, floor texture, strong cast shadow';
      }

      if (isEnemy) {
        const enemyDesignNotes = [
          cleanText(visual.materials, 90), cleanText(visual.colors, 70),
          cleanText(visual.details, 180), cleanText(item.description, 180), cleanText(extraPrompt, 140)
        ].filter(Boolean).join('; ');
        localPrompt = [
          'Create ONE original high-quality fantasy video game ENEMY CREATURE as a complete full-body 3D asset reference.',
          'Show exactly one enemy in a neutral readable idle pose, facing the camera with a slight three-quarter turn. Keep its entire silhouette visible from head to feet, with every limb and major body part inside the frame.',
          'Build a distinctive creature anatomy and silhouette that clearly matches the selected enemy category. It must read as a hostile game enemy, not a friendly civilian, player hero, animal photograph or equipment prop.',
          'Enemy category: ' + subtypeLabel + '. Enemy concept: ' + cleanText(item.name, 100) + '.', enemyDesignNotes,
          'Use believable anatomy for the creature type, connected limbs, coherent joints, grounded feet and game-ready proportions. For humanoid enemies, retain a readable humanoid body plan; for beasts and monsters, use anatomy appropriate to the creature.',
          'Render as a realistic AAA fantasy game enemy with physically based materials, restrained highlights, detailed surface textures and carefully crafted forms. Avoid plastic, toy-like or overly glossy materials.',
          'Isolated single enemy reference, centered, full body with generous margins, plain uniform neutral-gray studio background, no scene, no props, no text and no presentation board.'
        ].filter(Boolean).join(' ');
        negativePrompt = 'multiple enemies, crowd, group, duplicate creature, extra heads, extra faces, extra arms, extra legs, extra hands, missing limbs, fused limbs, detached body parts, malformed anatomy, floating limbs, cropped head, cropped hands, cropped feet, cut off body, close-up portrait, extreme perspective, dutch angle, dynamic attack scene, battle scene, player character, friendly civilian, mannequin, weapon-only object, armor-only object, paper, parchment, blueprint, poster, frame, border, text, logo, watermark, scenery, landscape, room, furniture, pedestal, table, floor texture, strong cast shadow, cartoon, anime, chibi, toy, plastic, low detail, blurry';
      }

      if (isSkill) {
        const skillDesignNotes = [
          cleanText(visual.materials, 90), cleanText(visual.colors, 90),
          cleanText(visual.details, 180), cleanText(item.description, 200), cleanText(extraPrompt, 150)
        ].filter(Boolean).join('; ');
        localPrompt = [
          'Create ONE original fantasy video game SKILL OR STATUS EFFECT ICON as a clean isolated visual reference.',
          'Represent one single readable magical symbol, energy formation or ability emblem. Do not depict a physical item, a full character, a scene or a user-interface screenshot.',
          'Ability name: ' + cleanText(item.name, 90) + '. Ability category: ' + subtypeLabel + '.',
          'The central icon should communicate the category at a glance: active attack, passive ability, ultimate, buff, debuff, healing, damage over time, crowd control, shield or mobility.',
          skillDesignNotes,
          'Use a strong readable silhouette, coherent magical energy shapes, controlled glow and refined AAA fantasy game art direction. Keep details crisp and avoid plastic, toy-like or glossy 3D product rendering.',
          'One icon only, centered, occupying about 70 percent of the frame, isolated against a perfectly flat solid chroma green background (#00FF00) for clean background removal. No gradients, no cast shadow, no frame or border.'
        ].filter(Boolean).join(' ');
        negativePrompt = 'physical weapon, sword, armor, shield as a physical object, full character, human, creature, hands, multiple icons, icon sheet, sprite sheet, collage, grid, panel, UI screenshot, menu, button, card frame, border, letters, words, numbers, text, logo, watermark, scenery, landscape, room, battlefield, floor, table, pedestal, paper, parchment, blueprint, sketch, blurry, low detail, plastic, toy, cluttered background, gradients, shadows on background';
      }

      if (isQuest) {
        const questDesignNotes = [
          cleanText(visual.colors, 90), cleanText(visual.details, 180),
          cleanText(item.description, 220), cleanText(extraPrompt, 160)
        ].filter(Boolean).join('; ');
        localPrompt = [
          'Create ONE original fantasy video game QUEST ICON as a clean isolated visual reference.',
          'Represent the mission with one strong readable symbol: a map marker, compass, sealed scroll, heraldic emblem, trail sign or a visual motif clearly connected to the mission description. Choose one central symbol, not a collage.',
          'Quest name: ' + cleanText(item.name, 90) + '. Quest category: ' + subtypeLabel + '.',
          questDesignNotes,
          'Use polished high-quality fantasy game icon art, a clear silhouette and restrained magical accents. It must read well at small inventory or journal-icon size; do not show a full environment or a user-interface screenshot.',
          'One icon only, centered, occupying about 70 percent of the frame, isolated against a perfectly flat solid chroma green background (#00FF00) for clean background removal. No gradients, no cast shadow, no frame or border.'
        ].filter(Boolean).join(' ');
        negativePrompt = 'multiple icons, icon sheet, sprite sheet, collage, grid, UI screenshot, quest journal interface, menu, button, card frame, border, letters, words, numbers, text, logo, watermark, character portrait, full character, crowd, battlefield, landscape, room, scenery, physical weapon, armor set, paper sheet, parchment background, blueprint, table, pedestal, cast shadow on background, gradients, blurry, low detail, plastic toy appearance';
      }

      if (item.subtype === 'sword') {
        const swordDesignNotes = [
          cleanText(visual.materials, 90),
          cleanText(visual.colors, 70),
          cleanText(visual.details, 130),
          cleanText(item.description, 140),
          cleanText(extraPrompt, 120)
        ].filter(Boolean).join('; ');

        localPrompt = [
          'Create a NEW, independent, realistic medieval longsword asset in a wide horizontal side view.',
          'Use only the isolated sword from the input as a loose guide for its category, approximate overall proportions and design language. Reinterpret it; do not trace, copy or reproduce the source image.',
          'Show one complete sword from end to end: a clearly sharp tapered point at far left, one long straight silver-steel blade occupying about 72 to 75 percent of the total length, one simple crossguard perpendicular to the blade, a short separate clearly visible cylindrical handgrip occupying about 12 to 15 percent of total length and wrapped in dark brown leather, and one small distinct pommel at far right.',
          'The blade must be one continuous solid piece of steel from the point to the guard, with smooth unbroken cutting edges and no holes, missing chunks or gaps. The handle must be a real, continuous leather-wrapped cylinder between guard and pommel, visibly separate from the blade and not replaced by a bare metal rod.',
          'Keep the original complete sword construction from the isolated reference while improving the rendering: the blade, crossguard, leather grip and pommel must stay connected, correctly ordered on one straight axis, and fully visible with margin around both ends.',
          'Do not remove, shorten, split or obscure the grip. If any component is faint or incomplete, reconstruct it as a complete connected part. The hilt must remain clearly visible, not blend into the background.',
          'Render only the sword on a perfectly uniform plain neutral-gray background. No other objects, no scene, no paper, no tabletop, no display stand, no border, no labels, no background texture or shadows from the source photo.',
          'High-quality crafted game asset, realistic forged steel, restrained details, clear material separation between steel and leather.'
        ].join(' ');
        if (swordDesignNotes) localPrompt += ' Additional sword design details: ' + swordDesignNotes + '.';

        negativePrompt = 'source photo, copied photo, original background, background objects, scenery, landscape, room, battlefield, paper, parchment, blueprint, sheet, frame, border, card, display stand, pedestal, table, tabletop, floor, ground, rocks, grass, fabric, clutter, background texture, gradient backdrop, strong cast shadow, reflection outside sword, text, label, logo, watermark, green background, green blade, green slab, missing tip, blunt tip, flat blade end, broken blade, fractured blade, blade holes, gaps in blade, fragmented metal, jagged missing chunks, missing blade, missing crossguard, missing grip, missing handgrip, absent handle, hilt without grip, grip fused with blade, metal-only handle, missing pommel, extra blade, second sword, crossed swords, X-shaped weapon, detached pieces, other weapons, scabbard, sheath, cropped tip, cropped pommel, close-up, diagonal perspective';
      } else if (isSpikedGauntlet) {
        localPrompt = 'Exactly two matching complete medieval SPIKED STEEL GAUNTLETS, left and right, side by side, same size. Preserve a practical armored glove silhouette. Each glove is visibly made from overlapping forged METAL PLATES, not leather: silver-gray steel finger segments, a solid steel thumb, broad steel backhand plate, raised metal knuckle plates and layered metal wrist cuff. Three short pointed iron spikes are fixed to the knuckle and backhand plates of EACH glove. Cold silver metallic reflections across the plates, visible forged steel texture, dark gray only in the joints and gaps. Full gloves from cuff to fingertips, isolated centered catalog reference.';
        negativePrompt = 'leather glove, leather hand, leather armor, leather wrist wrap, fabric, cloth, textile, red cloth, orange cloth, brown leather, suede, stitched leather, soft padded glove, black rubber, black plastic, all-black nonmetal surface, smartwatch, wristwatch, watch face, screen, display, neon, LED, glowing strip, electronic device, gold, brass, bronze, copper, one glove, third glove, extra gloves, bare hands, human skin, human arms, detached pieces, floating parts, missing fingers, smooth gauntlets, missing spikes, cropped glove';
      }
      const generated = await generateImageWithComfyUI(localPrompt, negativePrompt, item.name, item.subtype, imageToImageSource);
      const imageBuffer = generated.imageBuffer;
      const contentType = generated.contentType;
      const providerName = 'ComfyUI local — DirectML';

      const extensionByMime = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp' };
      const extension = extensionByMime[contentType];
      if (!extension) return sendError(res, 502, 'O gerador respondeu, mas não devolveu um arquivo PNG, JPG ou WEBP válido.');
      if (!imageBuffer.length || imageBuffer.length > Math.min(MAX_UPLOAD_BYTES, 25 * 1024 * 1024)) {
        return sendError(res, 502, 'O arquivo gerado está vazio ou ultrapassa o limite de 25 MB.');
      }

      const now = new Date().toISOString();
      const folderPath = gameContentFolderPath(item.type, item.subtype, item.name);
      const referenceFolder = cleanFolderPath(folderPath + '/Referências', 300);
      const fileBase = safeFileName(item.name).replace(/\.[^.]+$/, '').slice(0, 90) || 'item';
      const versionNote = 'Imagem de referência gerada por IA · ' + providerName + ' · ' + now;
      const currentReference = store.assets.find(asset =>
        asset.id === item.linkedImageAssetId &&
        asset.projectId === item.projectId &&
        ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/svg+xml'].includes(asset.mimeType || contentTypeFor(asset.name))
      );

      let referenceAsset;
      if (currentReference) {
        const versions = getAssetVersions(currentReference);
        const versionNumber = versions.reduce((max, version) => Math.max(max, Number(version.version) || 0), 0) + 1;
        const originalName = fileBase + '-referencia' + extension;
        const storageName = randomUUID() + extension;
        createdStorageName = storageName;
        await fsp.writeFile(path.join(STORAGE_DIR, storageName), imageBuffer, { flag: 'wx' });
        const version = { version: versionNumber, name: originalName, originalName, storageName, mimeType: contentType, size: imageBuffer.length, uploadedAt: now, note: versionNote };
        currentReference.versions = [...versions, version];
        currentReference.currentVersion = versionNumber;
        currentReference.name = originalName;
        currentReference.originalName = originalName;
        currentReference.storageName = storageName;
        currentReference.mimeType = contentType;
        currentReference.size = imageBuffer.length;
        currentReference.category = 'Imagens';
        currentReference.description = 'Imagem de referência de ' + item.name + ' gerada por ' + providerName + '.';
        currentReference.creator = providerName;
        currentReference.source = COMFYUI_BASE_URL;
        currentReference.license = 'Verificar a licença do checkpoint local utilizado';
        currentReference.folderPath = referenceFolder;
        currentReference.tags = [...new Set([...(currentReference.tags || []), 'game-content', 'referencia-visual', 'gerada-por-ia'])].slice(0, 12);
        currentReference.updatedAt = now;
        referenceAsset = currentReference;
      } else {
        const id = randomUUID();
        const originalName = fileBase + '-referencia' + extension;
        const storageName = id + extension;
        createdStorageName = storageName;
        await fsp.writeFile(path.join(STORAGE_DIR, storageName), imageBuffer, { flag: 'wx' });
        const version = { version: 1, name: originalName, originalName, storageName, mimeType: contentType, size: imageBuffer.length, uploadedAt: now, note: versionNote };
        referenceAsset = {
          id, projectId: item.projectId, name: originalName,
          displayName: item.name + ' — Referência',
          category: 'Imagens',
          description: 'Imagem de referência de ' + item.name + ' gerada por ' + providerName + '.',
          tags: ['game-content', 'referencia-visual', 'gerada-por-ia'],
          creator: providerName,
          source: COMFYUI_BASE_URL,
          license: 'Verificar a licença do checkpoint local utilizado',
          folderPath: referenceFolder, favorite: false,
          originalName, storageName, mimeType: contentType, size: imageBuffer.length,
          createdAt: now, updatedAt: now, currentVersion: 1, versions: [version]
        };
        store.assets.push(referenceAsset);
      }

      const previousItem = { ...item };
      item.linkedImageAssetId = referenceAsset.id;
      item.folderPath = folderPath;
      item.updatedAt = now;
      syncGameContentAssetFolders(store, item, previousItem);
      if (project) project.updatedAt = now;
      await writeStore(store);
      createdStorageName = null;
      return sendJson(res, 201, { item, asset: normalizeAssetRecord(referenceAsset), provider: providerName });
    } catch (error) {
      if (createdStorageName) await fsp.rm(path.join(STORAGE_DIR, path.basename(createdStorageName)), { force: true }).catch(() => {});
      console.error('Erro ao gerar referência visual:', error.message);
      return sendError(res, error.statusCode || 500, error.message || 'Não foi possível salvar a imagem gerada. Os dados do item foram preservados.');
    } finally {
      activeImageGenerations.delete(itemId);
    }
  }

  const modelGenerationMatch = pathname.match(/^\/api\/game-content\/([a-f0-9-]+)\/generate-model$/i);
  if (modelGenerationMatch && req.method === 'POST') {
    const itemId = modelGenerationMatch[1];
    if (activeImageGenerations.size > 0 || activeModelGenerations.size > 0) {
      return sendError(res, 409, 'Já existe uma geração de imagem ou modelo 3D em andamento. Aguarde terminar antes de iniciar outra para poupar memória.');
    }

    const requestedProvider = new URL(req.url, 'http://127.0.0.1').searchParams.get('provider');
    const modelProvider = requestedProvider === 'modelado' ? 'modelado' : 'comfyui';
    let tripoStatus = null;
    if (modelProvider === 'modelado') {
      const modeladoStatus = await getModeladoStatus();
      if (!modeladoStatus.available) return sendError(res, 409, modeladoStatus.message);
    } else {
      const localStatus = await getComfyUIStatus();
      if (!localStatus.connected) return sendError(res, 503, 'ComfyUI local está fechado. Abra o servidor na porta 8188.');
      tripoStatus = await getTripoSRStatus();
      if (!tripoStatus.available) return sendError(res, 409, tripoStatus.message);
    }

    activeModelGenerations.add(itemId);
    let createdStorageName = null;
    try {
      const store = await readStore();
      const item = store.gameContent.find(entry => entry.id === itemId);
      if (!item) return sendError(res, 404, 'Item de jogo não encontrado.');
      if (['skill', 'quest', 'recipe'].includes(item.type)) return sendError(res, 409, 'Habilidades, efeitos, missões e receitas usam referências visuais 2D; a reconstrução de modelo 3D não se aplica a esses tipos.');
      if (!item.linkedImageAssetId) {
        return sendError(res, 409, 'Associe primeiro uma imagem de referência. Ela será a única imagem de entrada do gerador 3D.');
      }

      const referenceAsset = store.assets.find(asset =>
        asset.id === item.linkedImageAssetId && asset.projectId === item.projectId
      );
      if (!referenceAsset) return sendError(res, 404, 'A imagem de referência associada não foi encontrada no Asset Manager.');

      const referenceVersions = getAssetVersions(referenceAsset);
      const referenceVersion = referenceVersions.find(version =>
        Number(version.version) === Number(referenceAsset.currentVersion)
      ) || referenceVersions.at(-1);
      const referenceStorageName = referenceVersion?.storageName || referenceAsset.storageName;
      if (!referenceStorageName) return sendError(res, 404, 'O arquivo da imagem de referência não está disponível.');

      let referenceBuffer;
      try {
        referenceBuffer = await fsp.readFile(path.join(STORAGE_DIR, path.basename(referenceStorageName)));
      } catch {
        return sendError(res, 404, 'O arquivo da imagem de referência não está disponível no armazenamento.');
      }
      if (!referenceBuffer.length || referenceBuffer.length > 25 * 1024 * 1024) {
        return sendError(res, 413, 'A imagem de referência está vazia ou ultrapassa o limite de 25 MB.');
      }

      const referenceName = referenceVersion.name || referenceVersion.originalName || referenceAsset.name || 'referencia.png';
      const referenceMime = (referenceVersion.mimeType || referenceAsset.mimeType || contentTypeFor(referenceName)).toLowerCase();
      const extensionByMime = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp' };
      const extension = extensionByMime[referenceMime];
      if (!extension) return sendError(res, 415, 'A referência precisa estar em PNG, JPG ou WEBP para a reconstrução 3D.');

      let modelBuffer;
      let providerName;
      let providerSource;
      if (modelProvider === 'modelado') {
        await releaseComfyUIResourcesForModelado();
        const cliPath = getModeladoCliPath();
        if (!cliPath) {
          throw Object.assign(new Error('Modelado não está instalado. Execute INSTALAR_MODELADO_3D.bat e tente novamente.'), { statusCode: 409 });
        }
        const temporaryDirectory = await fsp.mkdtemp(path.join(os.tmpdir(), 'DevForge-Modelado-'));
        try {
          const inputPath = path.join(temporaryDirectory, 'referencia' + extension);
          const outputPath = path.join(temporaryDirectory, 'modelo.glb');
          await fsp.writeFile(inputPath, referenceBuffer);
          try {
            await execFileAsync(cliPath, [
              'object', inputPath, '-o', outputPath, '--provider', 'auto', '--json'
            ], {
              cwd: path.dirname(cliPath),
              windowsHide: true,
              timeout: MODELADO_GENERATION_TIMEOUT_MS,
              maxBuffer: 16 * 1024 * 1024
            });
          } catch (error) {
            const detail = String(error.stderr || error.message || 'Erro desconhecido').trim().slice(0, 650);
            const timedOut = Boolean(error.killed || error.signal);
            throw Object.assign(
              new Error(timedOut
                ? 'A geração 3D do Modelado ultrapassou o limite de tempo. Feche programas pesados e tente novamente.'
                : 'O Modelado local não conseguiu reconstruir a imagem: ' + detail),
              { statusCode: timedOut ? 504 : 502 }
            );
          }
          if (!fs.existsSync(outputPath)) {
            throw Object.assign(new Error('O Modelado terminou sem criar o arquivo GLB esperado.'), { statusCode: 502 });
          }
          modelBuffer = await fsp.readFile(outputPath);
        } finally {
          await fsp.rm(temporaryDirectory, { recursive: true, force: true }).catch(() => {});
        }
        providerName = 'Modelado local — TripoSR ONNX/DirectML';
        providerSource = 'Modelado local (ONNX Runtime / DirectML)';
      } else {
      // Upload the already-approved local reference to the local ComfyUI input folder.
      const comfyInputName = 'devforge-triposr-' + randomUUID() + extension;
      const uploadForm = new FormData();
      uploadForm.append('image', new Blob([referenceBuffer], { type: referenceMime }), comfyInputName);
      uploadForm.append('type', 'input');
      uploadForm.append('overwrite', 'true');

      let uploadResponse;
      try {
        uploadResponse = await fetch(new URL('/upload/image', COMFYUI_BASE_URL), {
          method: 'POST',
          body: uploadForm,
          signal: AbortSignal.timeout(30000)
        });
      } catch {
        return sendError(res, 502, 'Não foi possível enviar a referência ao ComfyUI local.');
      }
      if (!uploadResponse.ok) {
        return sendError(res, 502, 'O ComfyUI recusou o upload da imagem de referência.');
      }
      const uploadResult = await uploadResponse.json();
      const uploadedImageName = uploadResult.name || uploadResult.filename;
      if (!uploadedImageName) return sendError(res, 502, 'O ComfyUI não confirmou o nome do arquivo enviado.');

      const workflow = buildTripoSRWorkflow(uploadedImageName, item.name, tripoStatus.modelName);
      let queueResponse;
      try {
        queueResponse = await fetch(new URL('/prompt', COMFYUI_BASE_URL), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt: workflow, client_id: 'devforge-local-3d' }),
          signal: AbortSignal.timeout(30000)
        });
      } catch {
        return sendError(res, 502, 'Não foi possível iniciar o workflow TripoSR no ComfyUI local.');
      }
      if (!queueResponse.ok) {
        const detail = await queueResponse.json().catch(() => ({}));
        return sendError(res, 502, detail.error?.message || 'O ComfyUI não aceitou o workflow de reconstrução 3D.');
      }
      const queued = await queueResponse.json();
      const promptId = queued.prompt_id;
      if (!promptId) return sendError(res, 502, 'O ComfyUI não retornou um identificador para a geração 3D.');

      const deadline = Date.now() + TRIPOSR_GENERATION_TIMEOUT_MS;
      let outputFile = null;
      while (Date.now() < deadline) {
        let historyResponse;
        try {
          historyResponse = await fetch(new URL('/history/' + encodeURIComponent(promptId), COMFYUI_BASE_URL), {
            signal: AbortSignal.timeout(10000)
          });
        } catch {
          await new Promise(resolve => setTimeout(resolve, 1500));
          continue;
        }

        if (historyResponse.ok) {
          const history = await historyResponse.json();
          const job = history?.[promptId];
          const outputs = job?.outputs?.['5']?.mesh;
          if (Array.isArray(outputs) && outputs.length && outputs[0]?.filename) {
            outputFile = outputs[0];
            break;
          }

          const messages = job?.status?.messages || [];
          const executionError = messages.find(entry =>
            Array.isArray(entry) && entry[0] === 'execution_error'
          );
          if (executionError) {
            const detail = executionError[1]?.exception_message || executionError[1]?.exception_type || 'Erro desconhecido';
            throw Object.assign(new Error('O TripoSR/DirectML não conseguiu executar a reconstrução: ' + String(detail).slice(0, 500)), { statusCode: 502 });
          }
          if (job?.status?.completed === true) {
            throw Object.assign(new Error('O TripoSR terminou, mas não retornou um arquivo GLB.'), { statusCode: 502 });
          }
        }
        await new Promise(resolve => setTimeout(resolve, 1500));
      }

      if (!outputFile) {
        throw Object.assign(
          new Error('O TripoSR não terminou dentro do limite de tempo. Com 8 GB de RAM e DirectML, feche outros programas e tente novamente.'),
          { statusCode: 504 }
        );
      }

      const viewUrl = new URL('/view', COMFYUI_BASE_URL);
      viewUrl.searchParams.set('filename', outputFile.filename);
      viewUrl.searchParams.set('subfolder', outputFile.subfolder || '');
      viewUrl.searchParams.set('type', outputFile.type || 'output');

      let modelResponse;
      try {
        modelResponse = await fetch(viewUrl, { signal: AbortSignal.timeout(60000) });
      } catch {
        return sendError(res, 502, 'O ComfyUI criou o arquivo, mas o DevForge não conseguiu baixá-lo.');
      }
      if (!modelResponse.ok) return sendError(res, 502, 'O GLB não pôde ser recuperado da pasta de saída do ComfyUI.');

      modelBuffer = Buffer.from(await modelResponse.arrayBuffer());
        providerName = 'ComfyUI local — TripoSR';
        providerSource = COMFYUI_BASE_URL;
      }

      const isGlb = modelBuffer.length >= 12 && modelBuffer.subarray(0, 4).toString('ascii') === 'glTF';
      if (!isGlb) return sendError(res, 502, 'O arquivo gerado não passou na validação GLB.');
      if (modelBuffer.length > Math.min(MAX_UPLOAD_BYTES, 150 * 1024 * 1024)) {
        return sendError(res, 413, 'O GLB ultrapassa o limite de 150 MB.');
      }

      const now = new Date().toISOString();
      const folderPath = gameContentFolderPath(item.type, item.subtype, item.name);
      const modelFolder = cleanFolderPath(folderPath + '/Modelo 3D', 300);
      const fileBase = safeFileName(item.name).replace(/\.[^.]+$/, '').slice(0, 90) || 'item';
      const originalName = fileBase + '-modelo.glb';
      const versionNote = 'Modelo 3D local reconstruído a partir da referência aprovada · ' + providerName + ' · ' + now;
      const currentModel = store.assets.find(asset =>
        asset.id === item.linkedAssetId &&
        asset.projectId === item.projectId &&
        (asset.mimeType === 'model/gltf-binary' || /\.glb$/i.test(asset.name || ''))
      );

      let modelAsset;
      if (currentModel) {
        const versions = getAssetVersions(currentModel);
        const versionNumber = versions.reduce((max, version) => Math.max(max, Number(version.version) || 0), 0) + 1;
        const storageName = randomUUID() + '.glb';
        createdStorageName = storageName;
        await fsp.writeFile(path.join(STORAGE_DIR, storageName), modelBuffer, { flag: 'wx' });
        const version = {
          version: versionNumber, name: originalName, originalName, storageName,
          mimeType: 'model/gltf-binary', size: modelBuffer.length, uploadedAt: now, note: versionNote
        };
        currentModel.versions = [...versions, version];
        currentModel.currentVersion = versionNumber;
        currentModel.name = originalName;
        currentModel.originalName = originalName;
        currentModel.storageName = storageName;
        currentModel.mimeType = 'model/gltf-binary';
        currentModel.size = modelBuffer.length;
        currentModel.category = 'Modelos 3D';
        currentModel.description = 'Modelo GLB reconstruído localmente a partir da referência de ' + item.name + '.';
        currentModel.creator = providerName;
        currentModel.source = providerSource;
        currentModel.license = modelProvider === 'modelado' ? 'TripoSR (MIT) · dependências locais conforme licenças do Modelado' : 'Verificar a licença do modelo e das ferramentas locais utilizadas';
        currentModel.folderPath = modelFolder;
        currentModel.sourceReferenceAssetId = referenceAsset.id;
        currentModel.sourceReferenceVersion = Number(referenceAsset.currentVersion) || referenceVersion.version || 1;
        currentModel.updatedAt = now;
        modelAsset = currentModel;
      } else {
        const id = randomUUID();
        const storageName = id + '.glb';
        createdStorageName = storageName;
        await fsp.writeFile(path.join(STORAGE_DIR, storageName), modelBuffer, { flag: 'wx' });
        const version = {
          version: 1, name: originalName, originalName, storageName,
          mimeType: 'model/gltf-binary', size: modelBuffer.length, uploadedAt: now, note: versionNote
        };
        modelAsset = {
          id, projectId: item.projectId, name: originalName,
          displayName: item.name + ' — Modelo 3D',
          category: 'Modelos 3D',
          description: 'Modelo GLB reconstruído localmente a partir da referência de ' + item.name + '.',
          tags: ['game-content', 'modelo-3d', 'triposr-local', 'gerado-por-ia', ...(modelProvider === 'modelado' ? ['modelado-local', 'directml'] : ['comfyui-triposr'])],
          creator: providerName,
          source: providerSource,
          license: modelProvider === 'modelado' ? 'TripoSR (MIT) · dependências locais conforme licenças do Modelado' : 'Verificar a licença do modelo e das ferramentas locais utilizadas',
          folderPath: modelFolder,
          sourceReferenceAssetId: referenceAsset.id,
          sourceReferenceVersion: Number(referenceAsset.currentVersion) || referenceVersion.version || 1,
          favorite: false,
          originalName, storageName, mimeType: 'model/gltf-binary', size: modelBuffer.length,
          createdAt: now, updatedAt: now, currentVersion: 1, versions: [version]
        };
        store.assets.push(modelAsset);
      }

      const previousItem = { ...item };
      item.linkedAssetId = modelAsset.id;
      item.folderPath = folderPath;
      item.updatedAt = now;
      syncGameContentAssetFolders(store, item, previousItem);
      const project = store.projects.find(entry => entry.id === item.projectId);
      if (project) project.updatedAt = now;
      await writeStore(store);
      createdStorageName = null;
      return sendJson(res, 201, {
        item, asset: normalizeAssetRecord(modelAsset),
        provider: providerName,
        sourceImageAssetId: referenceAsset.id,
        sourceImageVersion: Number(referenceAsset.currentVersion) || referenceVersion.version || 1
      });
    } catch (error) {
      if (createdStorageName) await fsp.rm(path.join(STORAGE_DIR, path.basename(createdStorageName)), { force: true }).catch(() => {});
      console.error('Erro ao gerar modelo 3D local:', error.message);
      return sendError(res, error.statusCode || 500, error.message || 'Não foi possível salvar o GLB. A imagem de referência original foi preservada.');
    } finally {
      activeModelGenerations.delete(itemId);
    }
  }

  const gameContentMatch = pathname.match(/^\/api\/game-content\/([a-f0-9-]+)$/i);
  if (gameContentMatch && req.method === 'PATCH') {
    let body;
    try { body = await readJson(req, 64 * 1024); }
    catch (error) { return sendError(res, error.statusCode || 400, error.message); }
    const store = await readStore();
    const index = store.gameContent.findIndex(item => item.id === gameContentMatch[1]);
    if (index < 0) return sendError(res, 404, 'Item de jogo não encontrado.');
    const previousItem = store.gameContent[index];
    let updated;
    try { updated = buildGameContentRecord(body, store, previousItem); }
    catch (error) { return sendError(res, error.statusCode || 400, error.message); }
    const hasInventoryStock = Number(store.projectInventories?.[previousItem.projectId]?.[previousItem.id] || 0) > 0;
    const referencedItem = previousItem.type === 'item' && (hasInventoryStock || store.gameContent.some(entry =>
      (entry.type === 'enemy' && (entry.enemyData?.lootDrops || []).some(drop => drop.itemId === previousItem.id)) ||
      (entry.type === 'recipe' && [...(entry.recipeData?.ingredients || []), ...(entry.recipeData?.outputs || [])].some(line => line.itemId === previousItem.id)) ||
      (entry.type === 'quest' && (entry.questData?.rewardItems || []).some(reward => reward.itemId === previousItem.id))
    ));
    if (referencedItem && (updated.type !== 'item' || updated.projectId !== previousItem.projectId)) {
      return sendError(res, 409, 'Este item possui estoque ou está vinculado a loot, receita ou recompensa de missão. Zere o estoque e remova os vínculos antes de mudar seu tipo ou projeto.');
    }
    const referencedSkill = previousItem.type === 'skill' && (
      store.gameContent.some(entry => entry.type === 'recipe' && entry.recipeData?.requiredSkillId === previousItem.id) ||
      (store.projectProfiles[previousItem.projectId]?.skillIds || []).includes(previousItem.id)
    );
    if (referencedSkill && (updated.type !== 'skill' || updated.projectId !== previousItem.projectId)) {
      return sendError(res, 409, 'Esta habilidade é exigida por receita ou está aprendida em um perfil. Remova os vínculos antes de mudar seu tipo ou projeto.');
    }
    const activeProfile = previousItem.type === 'character' ? store.projectProfiles[previousItem.projectId] : null;
    if (activeProfile?.characterId === previousItem.id && (updated.type !== 'character' || updated.subtype !== 'playable' || updated.projectId !== previousItem.projectId)) {
      return sendError(res, 409, 'Este personagem está ativo no perfil do projeto. Troque o personagem ativo antes de mudar seu tipo ou projeto.');
    }
    if (activeProfile?.characterId === previousItem.id && updated.type === 'character') {
      const checks = [['strength', 'força'], ['dexterity', 'destreza'], ['intelligence', 'inteligência']];
      const updatedEffectiveStats = buildProfileEffectiveStats(updated, activeProfile);
      if (PROFILE_ATTRIBUTE_KEYS.some(key => Number(updatedEffectiveStats[key]) > 9999)) {
        return sendError(res, 409, 'Os atributos-base não podem ultrapassar o limite depois de considerar os pontos distribuídos.');
      }
      for (const skillId of activeProfile.skillIds || []) {
        const skill = store.gameContent.find(item => item.id === skillId && item.projectId === previousItem.projectId && item.type === 'skill');
        const unmet = checks.filter(([key]) => Number(skill?.requirements?.[key] || 0) > Number(updatedEffectiveStats[key] || 0));
        if (unmet.length) return sendError(res, 409, 'Os novos atributos não atendem mais aos requisitos da habilidade ' + (skill?.name || 'aprendida') + '. Atualize o perfil antes de reduzir esses atributos.');
      }
    }
    if (previousItem.type === 'skill' && updated.type === 'skill') {
      const profile = store.projectProfiles[previousItem.projectId];
      if ((profile?.skillIds || []).includes(previousItem.id)) {
        const character = store.gameContent.find(item => item.id === profile.characterId && item.projectId === previousItem.projectId && item.type === 'character');
        const stats = buildProfileEffectiveStats(character, profile);
        const requirements = updated.requirements || {};
        const checks = [['level', Number(profile.level) || 1], ['strength', Number(stats.strength) || 0], ['dexterity', Number(stats.dexterity) || 0], ['intelligence', Number(stats.intelligence) || 0]];
        if (checks.some(([key, actual]) => requirements[key] !== null && requirements[key] !== undefined && Number(requirements[key]) > actual)) {
          return sendError(res, 409, 'Os novos requisitos desta habilidade não são atendidos pelo perfil atual. Atualize o perfil antes de alterar a ficha.');
        }
      }
    }
    if (previousItem.type === 'item' && updated.type === 'item' && updated.name !== previousItem.name) {
      for (const enemy of store.gameContent.filter(entry => entry.type === 'enemy')) {
        for (const drop of enemy.enemyData?.lootDrops || []) if (drop.itemId === updated.id) drop.name = updated.name;
      }
      for (const recipe of store.gameContent.filter(entry => entry.type === 'recipe')) {
        for (const line of [...(recipe.recipeData?.ingredients || []), ...(recipe.recipeData?.outputs || [])]) if (line.itemId === updated.id) line.name = updated.name;
      }
    }
    if (previousItem.type === 'item' && updated.type === 'item' && updated.name !== previousItem.name) {
      for (const quest of store.gameContent.filter(entry => entry.type === 'quest')) {
        for (const reward of quest.questData?.rewardItems || []) if (reward.itemId === updated.id) reward.name = updated.name;
      }
    }
    if (previousItem.type === 'skill' && updated.type === 'skill' && updated.name !== previousItem.name) {
      for (const recipe of store.gameContent.filter(entry => entry.type === 'recipe')) {
        if (recipe.recipeData?.requiredSkillId === updated.id) recipe.recipeData.requiredSkillName = updated.name;
      }
    }
    syncGameContentAssetFolders(store, updated, previousItem);
    store.gameContent[index] = updated;
    await writeStore(store);
    return sendJson(res, 200, { item: updated });
  }

  if (gameContentMatch && req.method === 'DELETE') {
    if (activeImageGenerations.has(gameContentMatch[1]) || activeModelGenerations.has(gameContentMatch[1])) {
      return sendError(res, 409, 'Este item está sendo processado. Aguarde a geração terminar antes de excluí-lo.');
    }
    const store = await readStore();
    const index = store.gameContent.findIndex(item => item.id === gameContentMatch[1]);
    if (index < 0) return sendError(res, 404, 'Item de jogo não encontrado.');
    const item = store.gameContent[index];
    if (item.type === 'item' && (
      Number(store.projectInventories?.[item.projectId]?.[item.id] || 0) > 0 ||
      store.gameContent.some(entry =>
        (entry.type === 'enemy' && (entry.enemyData?.lootDrops || []).some(drop => drop.itemId === item.id)) ||
        (entry.type === 'recipe' && [...(entry.recipeData?.ingredients || []), ...(entry.recipeData?.outputs || [])].some(line => line.itemId === item.id)) ||
        (entry.type === 'quest' && (entry.questData?.rewardItems || []).some(reward => reward.itemId === item.id))
      )
    )) return sendError(res, 409, 'Este item possui estoque ou está vinculado a loot, receita ou recompensa de missão. Zere o estoque e remova os vínculos antes de excluí-lo.');
    if (item.type === 'skill' && (store.gameContent.some(entry => entry.type === 'recipe' && entry.recipeData?.requiredSkillId === item.id) || (store.projectProfiles[item.projectId]?.skillIds || []).includes(item.id))) {
      return sendError(res, 409, 'Esta habilidade é exigida por receita ou está aprendida em um perfil. Remova os vínculos antes de excluí-la.');
    }
    if (item.type === 'character' && store.projectProfiles[item.projectId]?.characterId === item.id) {
      return sendError(res, 409, 'Este personagem está ativo no perfil do projeto. Escolha outro personagem antes de excluí-lo.');
    }
    const [removedItem] = store.gameContent.splice(index, 1);
    syncGameContentAssetFolders(store, null, removedItem);
    await writeStore(store);
    return sendJson(res, 200, { ok: true, id: removedItem.id });
  }

  if (pathname === '/api/assets/orphans' && req.method === 'GET') {
    const store = await readStore();
    const referencedNames = new Set();
    for (const asset of store.assets) {
      if (asset.storageName) referencedNames.add(path.basename(asset.storageName));
      for (const version of getAssetVersions(asset)) {
        const storedName = version.storageName || asset.storageName;
        if (storedName) referencedNames.add(path.basename(storedName));
      }
    }
    let directoryEntries;
    try {
      directoryEntries = await fsp.readdir(STORAGE_DIR, { withFileTypes: true });
    } catch (error) {
      console.error('Não foi possível ler o armazenamento de assets:', error.message);
      return sendError(res, 500, 'Não foi possível verificar a pasta de armazenamento.');
    }
    const orphans = [];
    let filesScanned = 0;
    for (const entry of directoryEntries) {
      if (!entry.isFile()) continue;
      filesScanned += 1;
      if (referencedNames.has(entry.name)) continue;
      const filePath = path.join(STORAGE_DIR, entry.name);
      try {
        const stat = await fsp.stat(filePath);
        if (!stat.isFile()) continue;
        orphans.push({ fileName: entry.name, size: stat.size, modifiedAt: stat.mtime.toISOString() });
      } catch {
        // Entradas que não podem ser consultadas não são classificadas como órfãs.
      }
    }
    orphans.sort((a, b) => b.size - a.size || a.fileName.localeCompare(b.fileName));
    const orphanBytes = orphans.reduce((total, file) => total + file.size, 0);
    return sendJson(res, 200, {
      summary: { referencedFiles: referencedNames.size, filesScanned, orphanCount: orphans.length, orphanBytes },
      orphans
    });
  }

  if (pathname === '/api/assets/duplicates' && req.method === 'GET') {
    const store = await readStore();
    const projectId = url.searchParams.get('projectId');
    const assets = projectId ? store.assets.filter(asset => asset.projectId === projectId) : store.assets;
    const groupsByHash = new Map();
    const scannedStorageNames = new Set();
    let filesScanned = 0;
    for (const asset of assets) {
      for (const version of getAssetVersions(asset)) {
        const storedName = version.storageName || asset.storageName;
        if (!storedName) continue;
        const safeName = path.basename(storedName);
        if (!safeName || scannedStorageNames.has(safeName)) continue;
        scannedStorageNames.add(safeName);
        const filePath = path.join(STORAGE_DIR, safeName);
        try {
          const stat = await fsp.stat(filePath);
          if (!stat.isFile()) continue;
          const hash = createHash('sha256');
          for await (const chunk of fs.createReadStream(filePath)) hash.update(chunk);
          const digest = hash.digest('hex');
          filesScanned += 1;
          const key = stat.size + ':' + digest;
          const copies = groupsByHash.get(key) || [];
          copies.push({
            assetId: asset.id,
            assetName: asset.displayName || asset.name || version.name || 'Asset sem nome',
            fileName: version.name || version.originalName || asset.name || 'arquivo',
            version: Number(version.version) || 1,
            storageName: safeName
          });
          groupsByHash.set(key, copies);
        } catch {
          // Arquivos ausentes ou inacessíveis são tratados pela auditoria de integridade.
        }
      }
    }
    const duplicates = [];
    let duplicateCopies = 0;
    let reclaimableBytes = 0;
    for (const [key, copies] of groupsByHash) {
      if (copies.length < 2) continue;
      const size = Number(key.slice(0, key.indexOf(':'))) || 0;
      const extraCopies = copies.length - 1;
      duplicateCopies += extraCopies;
      reclaimableBytes += size * extraCopies;
      duplicates.push({ hash: key.slice(key.indexOf(':') + 1), size, copies });
    }
    duplicates.sort((a, b) => b.size * (b.copies.length - 1) - a.size * (a.copies.length - 1));
    return sendJson(res, 200, {
      summary: { assetsChecked: assets.length, filesScanned, duplicateGroups: duplicates.length, duplicateCopies, reclaimableBytes },
      duplicates
    });
  }

  if (pathname === '/api/assets/integrity' && req.method === 'GET') {
    const store = await readStore();
    const projectId = url.searchParams.get('projectId');
    const assets = projectId ? store.assets.filter(asset => asset.projectId === projectId) : store.assets;
    const issues = [];
    let checkedFiles = 0;
    for (const asset of assets) {
      for (const version of getAssetVersions(asset)) {
        checkedFiles += 1;
        const storedName = version.storageName || asset.storageName;
        const label = version.name || version.originalName || asset.name || 'Arquivo sem nome';
        if (!storedName) {
          issues.push({ type: 'missing-file', assetId: asset.id, assetName: label, version: version.version, message: 'A versão não possui um arquivo associado.' });
          continue;
        }
        const filePath = path.join(STORAGE_DIR, path.basename(storedName));
        try {
          const stat = await fsp.stat(filePath);
          if (!stat.isFile()) throw new Error('not a file');
          const expectedSize = Number(version.size) || 0;
          if (expectedSize > 0 && stat.size !== expectedSize) {
            issues.push({ type: 'size-mismatch', assetId: asset.id, assetName: label, version: version.version, message: `Tamanho divergente: cadastro ${expectedSize} bytes; arquivo ${stat.size} bytes.` });
          }
        } catch {
          issues.push({ type: 'missing-file', assetId: asset.id, assetName: label, version: version.version, message: 'Arquivo não encontrado no armazenamento.' });
        }
      }
    }
    return sendJson(res, 200, {
      summary: { assetsChecked: assets.length, filesChecked: checkedFiles, issueCount: issues.length, healthy: issues.length === 0 },
      issues
    });
  }

  if (pathname === '/api/assets' && req.method === 'GET') {
    const store = await readStore();
    if (await populateTechnicalMetadata(store)) await writeStore(store);
    const projectId = url.searchParams.get('projectId');
    const category = url.searchParams.get('category');
    const query = cleanText(url.searchParams.get('q'), 100).toLowerCase();
    let assets = store.assets;
    if (projectId) assets = assets.filter(asset => asset.projectId === projectId);
    if (category && category !== 'Todas') assets = assets.filter(asset => asset.category === category);
    if (query) assets = assets.filter(asset => `${asset.name} ${asset.description} ${asset.creator || ''} ${asset.source || ''} ${asset.license || ''} ${asset.folderPath || ''} ${(asset.tags || []).join(' ')}`.toLowerCase().includes(query));
    assets = [...assets].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(normalizeAssetRecord);
    return sendJson(res, 200, { assets });
  }

  const assetMetadataMatch = pathname.match(/^\/api\/assets\/([a-f0-9-]+)$/i);
  if (assetMetadataMatch && req.method === 'PATCH') {
    const id = assetMetadataMatch[1];
    let body;
    try { body = await readJson(req, 24 * 1024); }
    catch (error) { return sendError(res, error.statusCode || 400, error.message); }

    const store = await readStore();
    const asset = store.assets.find(item => item.id === id);
    if (!asset) return sendError(res, 404, 'Asset não encontrado.');
    if (Object.hasOwn(body, 'favorite') && typeof body.favorite !== 'boolean') {
      return sendError(res, 400, 'O campo favorito precisa ser verdadeiro ou falso.');
    }

    const allowedCategories = ['Modelos 3D', 'Imagens', 'Texturas', 'Animações', 'Áudio', 'Documentos', 'Outros'];
    if (Object.hasOwn(body, 'category') && !allowedCategories.includes(cleanText(body.category, 40))) {
      return sendError(res, 400, 'Escolha uma categoria válida.');
    }

    if (Object.hasOwn(body, 'favorite')) asset.favorite = body.favorite;
    if (Object.hasOwn(body, 'displayName')) asset.displayName = cleanText(body.displayName, 120);
    if (Object.hasOwn(body, 'category')) asset.category = cleanText(body.category, 40);
    if (Object.hasOwn(body, 'description')) asset.description = cleanText(body.description, 500);
    if (Object.hasOwn(body, 'creator')) asset.creator = cleanText(body.creator, 120);
    if (Object.hasOwn(body, 'source')) asset.source = cleanText(body.source, 500);
    if (Object.hasOwn(body, 'license')) asset.license = cleanText(body.license, 160);
    if (Object.hasOwn(body, 'folderPath')) asset.folderPath = cleanFolderPath(body.folderPath, 300);
    if (Object.hasOwn(body, 'tags')) {
      const rawTags = Array.isArray(body.tags) ? body.tags : String(body.tags ?? '').split(',');
      asset.tags = [...new Set(rawTags
        .filter(tag => typeof tag === 'string')
        .map(tag => cleanText(tag, 40))
        .filter(Boolean))].slice(0, 12);
    }

    const updatedAt = new Date().toISOString();
    asset.updatedAt = updatedAt;
    const project = store.projects.find(item => item.id === asset.projectId);
    if (project) project.updatedAt = updatedAt;
    await writeStore(store);
    return sendJson(res, 200, { asset: normalizeAssetRecord(asset) });
  }

  const uploadMatch = pathname.match(/^\/api\/projects\/([a-f0-9-]+)\/assets$/i);
  if (uploadMatch && req.method === 'POST') {
    const projectId = uploadMatch[1];
    const store = await readStore();
    const project = store.projects.find(item => item.id === projectId);
    if (!project) return sendError(res, 404, 'Projeto não encontrado.');
    const originalName = safeFileName(decodeHeader(req.headers['x-file-name'], 'arquivo'));
    const category = cleanText(decodeHeader(req.headers['x-asset-category'], 'Outros'), 40) || 'Outros';
    const description = cleanText(decodeHeader(req.headers['x-asset-description'], ''), 500);
    const tags = cleanText(decodeHeader(req.headers['x-asset-tags'], ''), 300)
      .split(',').map(tag => tag.trim()).filter(Boolean).slice(0, 12);
    const creator = cleanText(decodeHeader(req.headers['x-asset-creator'], ''), 120);
    const source = cleanText(decodeHeader(req.headers['x-asset-source'], ''), 500);
    const license = cleanText(decodeHeader(req.headers['x-asset-license'], ''), 160);
    const folderPath = cleanFolderPath(decodeHeader(req.headers['x-asset-folder'], ''), 300);
    const id = randomUUID();
    const extension = path.extname(originalName).slice(0, 16);
    const storageName = `${id}${extension}`;
    let size;
    try {
      size = await saveStreamToStorage(req, storageName);
    } catch (error) {
      if (error.code === 'UPLOAD_LIMIT') return sendError(res, 413, `Arquivo maior que o limite de ${Math.floor(MAX_UPLOAD_BYTES / 1024 / 1024)} MB.`);
      if (error.code === 'EMPTY_UPLOAD') return sendError(res, 400, 'O arquivo está vazio.');
      if (error.code === 'ECONNRESET' || error.code === 'EPIPE') return;
      console.error('Falha no upload:', error);
      return sendError(res, 500, 'Não foi possível salvar o arquivo.');
    }
    const uploadedAt = new Date().toISOString();
    const mimeType = contentTypeFor(originalName, req.headers['content-type'] || 'application/octet-stream');
    const technicalMetadata = await inspectTechnicalMetadata(path.join(STORAGE_DIR, storageName), originalName);
    const initialVersion = {
      version: 1, name: originalName, originalName, storageName, mimeType, size,
      uploadedAt, note: 'Versão inicial',
      ...(technicalMetadata ? { technicalMetadata } : {})
    };
    const asset = {
      id, projectId, name: originalName, category, description, tags, creator, source, license, folderPath, favorite: false, originalName,
      storageName, mimeType, size, createdAt: uploadedAt, currentVersion: 1,
      versions: [initialVersion]
    };
    store.assets.push(asset);
    project.updatedAt = asset.createdAt;
    await writeStore(store);
    return sendJson(res, 201, { asset });
  }

  const versionUploadMatch = pathname.match(/^\/api\/assets\/([a-f0-9-]+)\/versions$/i);
  if (versionUploadMatch && req.method === 'POST') {
    const id = versionUploadMatch[1];
    const store = await readStore();
    const asset = store.assets.find(item => item.id === id);
    if (!asset) return sendError(res, 404, 'Asset não encontrado.');

    const originalName = safeFileName(decodeHeader(req.headers['x-file-name'], asset.name || 'arquivo'));
    const extension = path.extname(originalName).slice(0, 16);
    const storageName = `${randomUUID()}${extension}`;
    let size;
    try {
      size = await saveStreamToStorage(req, storageName);
    } catch (error) {
      if (error.code === 'UPLOAD_LIMIT') return sendError(res, 413, `Arquivo maior que o limite de ${Math.floor(MAX_UPLOAD_BYTES / 1024 / 1024)} MB.`);
      if (error.code === 'EMPTY_UPLOAD') return sendError(res, 400, 'O arquivo está vazio.');
      if (error.code === 'ECONNRESET' || error.code === 'EPIPE') return;
      console.error('Falha ao enviar nova versão:', error);
      return sendError(res, 500, 'Não foi possível salvar a nova versão.');
    }

    const versions = getAssetVersions(asset);
    const versionNumber = versions.reduce((max, item) => Math.max(max, Number(item.version) || 0), 0) + 1;
    const uploadedAt = new Date().toISOString();
    const technicalMetadata = await inspectTechnicalMetadata(path.join(STORAGE_DIR, storageName), originalName);
    const version = {
      version: versionNumber, name: originalName, originalName, storageName,
      mimeType: contentTypeFor(originalName, req.headers['content-type'] || 'application/octet-stream'),
      size, uploadedAt,
      note: cleanText(decodeHeader(req.headers['x-version-note'], ''), 240) || `Versão ${versionNumber}`,
      ...(technicalMetadata ? { technicalMetadata } : {})
    };

    asset.versions = [...versions, version];
    asset.currentVersion = versionNumber;
    asset.name = originalName;
    asset.originalName = originalName;
    asset.storageName = storageName;
    asset.mimeType = version.mimeType;
    asset.size = size;
    asset.updatedAt = uploadedAt;
    const project = store.projects.find(item => item.id === asset.projectId);
    if (project) project.updatedAt = uploadedAt;
    await writeStore(store);
    return sendJson(res, 201, { asset: normalizeAssetRecord(asset), version });
  }

  const restoreVersionMatch = pathname.match(/^\/api\/assets\/([a-f0-9-]+)\/restore-version$/i);
  if (restoreVersionMatch && req.method === 'POST') {
    const id = restoreVersionMatch[1];
    let body;
    try { body = await readJson(req, 4 * 1024); }
    catch (error) { return sendError(res, error.statusCode || 400, error.message); }
    const requestedVersion = Number(body.version);
    if (!Number.isInteger(requestedVersion) || requestedVersion < 1) return sendError(res, 400, 'Informe uma versão válida para restaurar.');
    const store = await readStore();
    const asset = store.assets.find(item => item.id === id);
    if (!asset) return sendError(res, 404, 'Asset não encontrado.');
    const versions = getAssetVersions(asset);
    const sourceVersion = versions.find(version => Number(version.version) === requestedVersion);
    if (!sourceVersion) return sendError(res, 404, 'A versão selecionada não existe no histórico.');
    if (Number(asset.currentVersion) === requestedVersion) return sendError(res, 409, 'Essa versão já está ativa.');
    const sourceStorageName = sourceVersion.storageName || asset.storageName;
    if (!sourceStorageName) return sendError(res, 404, 'O arquivo desta versão não está disponível.');
    const sourcePath = path.join(STORAGE_DIR, path.basename(sourceStorageName));
    let sourceStat;
    try {
      sourceStat = await fsp.stat(sourcePath);
      if (!sourceStat.isFile()) throw new Error('not a file');
    } catch { return sendError(res, 404, 'O arquivo desta versão não foi encontrado no armazenamento.'); }
    const versionNumber = versions.reduce((max, version) => Math.max(max, Number(version.version) || 0), 0) + 1;
    const restoredAt = new Date().toISOString();
    const extension = path.extname(sourceVersion.name || asset.name).slice(0, 16);
    const storageName = randomUUID() + extension;
    const destinationPath = path.join(STORAGE_DIR, storageName);
    try {
      await fsp.copyFile(sourcePath, destinationPath, fs.constants.COPYFILE_EXCL);
      const restoredVersion = {
        version: versionNumber,
        name: sourceVersion.name || sourceVersion.originalName || asset.name,
        originalName: sourceVersion.originalName || sourceVersion.name || asset.name,
        storageName,
        mimeType: sourceVersion.mimeType || contentTypeFor(sourceVersion.name || asset.name),
        size: sourceStat.size,
        uploadedAt: restoredAt,
        note: 'Restaurada a partir da v' + requestedVersion,
        ...(sourceVersion.technicalMetadata ? { technicalMetadata: sourceVersion.technicalMetadata } : {})
      };
      asset.versions = [...versions, restoredVersion];
      asset.currentVersion = versionNumber;
      asset.name = restoredVersion.name;
      asset.originalName = restoredVersion.originalName;
      asset.storageName = storageName;
      asset.mimeType = restoredVersion.mimeType;
      asset.size = restoredVersion.size;
      asset.updatedAt = restoredAt;
      const project = store.projects.find(item => item.id === asset.projectId);
      if (project) project.updatedAt = restoredAt;
      await writeStore(store);
      return sendJson(res, 201, { asset: normalizeAssetRecord(asset), version: restoredVersion, restoredFromVersion: requestedVersion });
    } catch (error) {
      await fsp.rm(destinationPath, { force: true }).catch(() => {});
      console.error('Falha ao restaurar versão do asset:', error.message);
      return sendError(res, 500, 'Não foi possível restaurar a versão. O histórico original foi preservado.');
    }
  }

  const deleteMatch = pathname.match(/^\/api\/assets\/([a-f0-9-]+)$/i);
  if (deleteMatch && req.method === 'DELETE') {
    const id = deleteMatch[1];
    const store = await readStore();
    const index = store.assets.findIndex(asset => asset.id === id);
    if (index < 0) return sendError(res, 404, 'Asset não encontrado.');
    const [asset] = store.assets.splice(index, 1);
    const unlinkedContent = store.gameContent.filter(item =>
      item.linkedAssetId === id || item.linkedImageAssetId === id || item.generationBaseImageAssetId === id
    );
    if (unlinkedContent.length) {
      const now = new Date().toISOString();
      for (const item of unlinkedContent) {
        if (item.linkedAssetId === id) item.linkedAssetId = null;
        if (item.linkedImageAssetId === id) item.linkedImageAssetId = null;
        if (item.generationBaseImageAssetId === id) item.generationBaseImageAssetId = null;
        item.updatedAt = now;
      }
    }
    const versions = getAssetVersions(asset);
    await Promise.all(versions.map(version => {
      const storedName = version.storageName || asset.storageName;
      return storedName ? fsp.rm(path.join(STORAGE_DIR, path.basename(storedName)), { force: true }).catch(() => {}) : Promise.resolve();
    }));
    await writeStore(store);
    return sendJson(res, 200, { ok: true, unlinkedContent: unlinkedContent.length });
  }

  const fileMatch = pathname.match(/^\/api\/assets\/([a-f0-9-]+)\/file$/i);
  if (fileMatch && req.method === 'GET') {
    const store = await readStore();
    const asset = store.assets.find(item => item.id === fileMatch[1]);
    if (!asset) return sendError(res, 404, 'Arquivo não encontrado.');
    const versions = getAssetVersions(asset);
    const requestedVersion = Number(url.searchParams.get('version')) || Number(asset.currentVersion) || versions.at(-1)?.version || 1;
    const selectedVersion = versions.find(version => Number(version.version) === requestedVersion);
    if (!selectedVersion) return sendError(res, 404, 'Versão não encontrada.');
    const selectedName = selectedVersion.name || selectedVersion.originalName || asset.name;
    const storageName = selectedVersion.storageName || asset.storageName;
    const filePath = path.join(STORAGE_DIR, path.basename(storageName));
    try {
      const stat = await fsp.stat(filePath);
      res.writeHead(200, {
        'Content-Type': selectedVersion.mimeType || contentTypeFor(selectedName, asset.mimeType),
        'Content-Length': stat.size,
        'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(selectedName)}`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store'
      });
      fs.createReadStream(filePath).pipe(res);
    } catch {
      sendError(res, 404, 'O arquivo não está disponível no armazenamento.');
    }
    return;
  }

  if (pathname === '/api/image-generation/status' && req.method === 'GET') {
    const local = await getComfyUIStatus();
    const modelGeneration = local.connected
      ? await getTripoSRStatus()
      : {
          installed: false,
          modelAvailable: false,
          available: false,
          provider: 'ComfyUI local — TripoSR',
          message: 'ComfyUI local está fechado. Abra o servidor na porta 8188 para verificar o gerador 3D.'
        };
    const modeladoGeneration = await getModeladoStatus();
    return sendJson(res, 200, { local, modelGeneration, modeladoGeneration });
  }

  if (pathname === '/api/ai/status' && req.method === 'GET') {
    if (AI_PROVIDER === 'atlas') {
      try {
        const response = await fetch(`${ATLAS_BASE_URL}/api/status`, { signal: AbortSignal.timeout(5000) });
        if (!response.ok) throw new Error(`ATLAS respondeu com status ${response.status}.`);
        const status = await response.json();
        return sendJson(res, 200, {
          provider: 'atlas',
          connected: Boolean(status.ollamaOnline),
          modelAvailable: Boolean(status.modelInstalled),
          ready: Boolean(status.modelReady),
          warming: Boolean(status.modelWarming),
          model: status.selectedModel || status.configuredModel || 'modelo do ATLAS',
          assistant: status.assistant || 'ATLAS',
          hint: status.error || ''
        });
      } catch {
        return sendJson(res, 200, {
          provider: 'atlas', connected: false, modelAvailable: false, ready: false, warming: false,
          model: 'ATLAS não encontrado', assistant: 'ATLAS',
          hint: 'Inicie o ATLAS em http://127.0.0.1:3210 e tente novamente.'
        });
      }
    }

    try {
      const response = await fetch(`${OLLAMA_BASE_URL}/api/tags`, { signal: AbortSignal.timeout(4000) });
      if (!response.ok) throw new Error(`Ollama respondeu com status ${response.status}.`);
      const payload = await response.json();
      const models = (payload.models || []).map(model => model.name);
      const modelAvailable = models.some(name => name === OLLAMA_MODEL || name.startsWith(`${OLLAMA_MODEL}:`));
      return sendJson(res, 200, {
        connected: true, provider: 'ollama-local', model: OLLAMA_MODEL,
        modelAvailable, ready: modelAvailable, warming: false, installedModels: models
      });
    } catch {
      return sendJson(res, 200, {
        connected: false, provider: 'ollama-local', model: OLLAMA_MODEL,
        modelAvailable: false, ready: false, warming: false, installedModels: [],
        hint: 'Inicie o Ollama e confirme se o modelo configurado está instalado.'
      });
    }
  }

  if (pathname === '/api/ai/chat' && req.method === 'POST') {
    let body;
    try { body = await readJson(req, 128 * 1024); }
    catch (error) { return sendError(res, error.statusCode || 400, error.message); }
    const inputMessages = Array.isArray(body.messages) ? body.messages : [];
    const messages = inputMessages
      .filter(item => item && ['user', 'assistant'].includes(item.role))
      .slice(-20)
      .map(item => ({ role: item.role, content: cleanText(item.content, 8000) }))
      .filter(item => item.content);
    if (!messages.length || messages.at(-1).role !== 'user') return sendError(res, 400, 'Envie uma mensagem para a IA.');
    const sessionKey = cleanText(body.sessionKey, 120);
    if (sessionKey && !/^[a-z0-9:_-]{1,120}$/i.test(sessionKey)) {
      return sendError(res, 400, 'Identificador da sessão de IA inválido.');
    }
    const sessionTitle = cleanText(body.sessionTitle, 100);

    if (AI_PROVIDER === 'atlas') {
      try {
        const statusResponse = await fetch(`${ATLAS_BASE_URL}/api/status`, { signal: AbortSignal.timeout(5000) });
        if (!statusResponse.ok) throw new Error('Não consegui consultar o status do ATLAS.');
        const atlasStatus = await statusResponse.json();
        if (!atlasStatus.ollamaOnline || !atlasStatus.modelInstalled) {
          return sendError(res, 503, 'O ATLAS ou o modelo configurado não está disponível. Abra o ATLAS e confira o modelo local.');
        }
        if (!atlasStatus.modelReady) {
          return sendError(res, 503, atlasStatus.modelWarming ? 'O ATLAS ainda está preparando o modelo. Tente novamente em instantes.' : 'O modelo do ATLAS ainda não está pronto. Verifique o ATLAS e tente novamente.');
        }

        const store = await readStore();
        store.atlasTaskConversations = store.atlasTaskConversations || {};
        let conversationId = sessionKey
          ? store.atlasTaskConversations[sessionKey] || null
          : store.atlasConversationId;
        if (!conversationId) {
          const createResponse = await fetch(`${ATLAS_BASE_URL}/api/conversations`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ title: sessionKey ? (sessionTitle || 'DevForge — Tarefa de IA') : 'DevForge — Assistente de criação' }),
            signal: AbortSignal.timeout(10000)
          });
          const created = await createResponse.json().catch(() => ({}));
          if (!createResponse.ok || !created.conversation?.id) {
            throw new Error(created.error || 'O ATLAS não conseguiu criar uma conversa para o DevForge.');
          }
          conversationId = created.conversation.id;
          if (sessionKey) {
            delete store.atlasTaskConversations[sessionKey];
            store.atlasTaskConversations[sessionKey] = conversationId;
            const recentSessions = Object.entries(store.atlasTaskConversations).slice(-40);
            store.atlasTaskConversations = Object.fromEntries(recentSessions);
          } else {
            store.atlasConversationId = conversationId;
          }
          await writeStore(store);
        }

        const latestUserMessage = messages.at(-1).content;
        const saveResponse = await fetch(`${ATLAS_BASE_URL}/api/conversations/${encodeURIComponent(conversationId)}/messages`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ content: latestUserMessage }),
          signal: AbortSignal.timeout(10000)
        });
        const saved = await saveResponse.json().catch(() => ({}));
        if (!saveResponse.ok) {
          if (saveResponse.status === 404 || saveResponse.status === 400) {
            const resetStore = await readStore();
            if (sessionKey) {
              resetStore.atlasTaskConversations = resetStore.atlasTaskConversations || {};
              delete resetStore.atlasTaskConversations[sessionKey];
            } else {
              resetStore.atlasConversationId = null;
            }
            await writeStore(resetStore);
          }
          throw new Error(saved.error || 'Não consegui salvar a mensagem na conversa do ATLAS.');
        }
        if (saved.proposal) {
          return sendJson(res, 200, {
            answer: 'O ATLAS preparou uma proposta de ação local. Por segurança, o DevForge não aprova nem executa ações do ATLAS nesta versão. Abra o ATLAS para revisar a proposta antes de aprová-la.',
            model: atlasStatus.selectedModel || atlasStatus.configuredModel,
            toolProposal: true
          });
        }

        const atlasResponse = await fetch(`${ATLAS_BASE_URL}/api/chat`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            conversationId,
            model: atlasStatus.selectedModel || atlasStatus.configuredModel,
            messages
          }),
          signal: AbortSignal.timeout(OLLAMA_TIMEOUT_MS)
        });
        if (!atlasResponse.ok) {
          const detail = await atlasResponse.text().catch(() => '');
          throw new Error(detail.slice(0, 350) || `ATLAS respondeu com status ${atlasResponse.status}.`);
        }
        if (!atlasResponse.body) throw new Error('O ATLAS não iniciou o fluxo de resposta.');
        let buffer = '';
        let answer = '';
        let toolProposal = false;
        const processLine = (line) => {
          const trimmed = line.trim();
          if (!trimmed) return;
          let packet;
          try { packet = JSON.parse(trimmed); } catch { return; }
          if (packet.error) throw new Error(packet.error);
          if (packet.atlas_tool_proposal) toolProposal = true;
          const piece = packet.message && typeof packet.message.content === 'string' ? packet.message.content : '';
          if (piece) answer += piece;
        };
        for await (const chunk of atlasResponse.body) {
          buffer += Buffer.from(chunk).toString('utf8');
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';
          for (const line of lines) processLine(line);
          if (toolProposal) break;
        }
        if (buffer.trim()) processLine(buffer);
        if (toolProposal) {
          answer = 'O ATLAS preparou uma proposta de ação local. Por segurança, o DevForge não aprova nem executa ações do ATLAS nesta versão. Abra o ATLAS para revisar a proposta antes de aprová-la.';
        }
        if (!answer.trim()) throw new Error('O ATLAS não retornou uma resposta de texto.');
        return sendJson(res, 200, { answer: answer.trim(), model: atlasStatus.selectedModel || atlasStatus.configuredModel, toolProposal });
      } catch (error) {
        console.error('Erro na integração com ATLAS:', error.message);
        const timedOut = error.name === 'TimeoutError' || error.name === 'AbortError';
        return sendJson(res, 503, {
          error: timedOut ? 'O ATLAS demorou demais para responder. Tente novamente com uma solicitação menor.' : 'Não consegui conversar com o ATLAS. Confira se ele está aberto em http://127.0.0.1:3210.',
          detail: error.message.slice(0, 250)
        });
      }
    }

    const systemPrompt = `Você é o assistente de desenvolvimento de jogos do DevForge. Ajude a pessoa a planejar e organizar assets e conteúdo de jogos. Seja claro, prático e honesto. Ao sugerir armas, personagens, habilidades, inimigos ou missões, organize as informações em campos úteis para um jogo. Não afirme que criou arquivos, imagens ou modelos 3D: nesta versão você só conversa e ajuda a planejar. Responda em português, a menos que a pessoa peça outro idioma.`;
    try {
      const response = await fetch(`${OLLAMA_BASE_URL}/api/chat`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: OLLAMA_MODEL, messages: [{ role: 'system', content: systemPrompt }, ...messages], stream: false, options: { temperature: 0.5 } }),
        signal: AbortSignal.timeout(OLLAMA_TIMEOUT_MS)
      });
      if (!response.ok) {
        const detail = await response.text().catch(() => '');
        throw new Error(`Ollama respondeu com status ${response.status}. ${detail.slice(0, 180)}`);
      }
      const payload = await response.json();
      const answer = payload.message?.content?.trim();
      if (!answer) throw new Error('O modelo não retornou uma resposta.');
      return sendJson(res, 200, { answer, model: payload.model || OLLAMA_MODEL });
    } catch (error) {
      console.error('Erro na integração com Ollama:', error.message);
      const isTimeout = error.name === 'TimeoutError' || error.name === 'AbortError';
      return sendJson(res, 503, {
        error: isTimeout ? 'A IA demorou demais para responder. Tente uma solicitação menor ou um modelo mais leve.' : 'Não consegui conversar com o Ollama. Verifique se ele está aberto e se o modelo configurado está instalado.',
        detail: error.message.slice(0, 250)
      });
    }
  }

  return sendError(res, 404, 'Rota da API não encontrada.');
}

await ensureStorage();

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || `${HOST}:${PORT}`}`);
    if (url.pathname.startsWith('/api/')) {
      const isBackupRestore = url.pathname === '/api/backup/restore' && req.method === 'POST';
      if (isBackupRestore) {
        if (backupRestoreLock) {
          sendError(res, 409, 'Já existe uma restauração em andamento.');
          return;
        }
        backupRestoreLock = true;
        if (activeApiRequests > 0) await new Promise(resolve => { backupRestoreDrain = resolve; });
        activeApiRequests += 1;
        try { await handleApi(req, res, url); }
        finally { activeApiRequests -= 1; backupRestoreLock = false; }
        return;
      }
      if (backupRestoreLock) {
        sendError(res, 503, 'O DevForge está restaurando um backup. Aguarde a conclusão antes de fazer outras operações.');
        return;
      }
      activeApiRequests += 1;
      try { await handleApi(req, res, url); }
      finally {
        activeApiRequests -= 1;
        if (activeApiRequests === 0 && backupRestoreDrain) {
          const resolve = backupRestoreDrain;
          backupRestoreDrain = null;
          resolve();
        }
      }
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      sendError(res, 405, 'Método não permitido.');
      return;
    }
    await serveStatic(req, res, url.pathname);
  } catch (error) {
    console.error('Erro no servidor:', error);
    if (!res.headersSent) sendError(res, error.statusCode || 500, error.message || 'Erro interno do servidor.');
    else res.destroy();
  }
});

server.listen(PORT, HOST, () => {
  console.log('');
  console.log('  DEVFORGE MVP ' + APP_VERSION);
  console.log(`  Aplicação: http://${HOST}:${PORT}`);
  console.log(AI_PROVIDER === 'atlas' ? `  Integração IA: ATLAS (${ATLAS_BASE_URL})` : `  Integração IA: Ollama (${OLLAMA_BASE_URL}, ${OLLAMA_MODEL})`);
  console.log('  Modo local: os dados e arquivos ficam nesta máquina.');
  console.log('  Segurança: o servidor escuta somente em 127.0.0.1.');
  console.log('  Pressione Ctrl+C para encerrar.');
  console.log('');
});

process.on('SIGINT', () => server.close(() => process.exit(0)));
process.on('SIGTERM', () => server.close(() => process.exit(0)));
