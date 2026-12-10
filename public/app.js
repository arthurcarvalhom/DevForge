import { analyzeDialogueFlow } from './dialogue-analysis.js';
import { createDialoguePreview, chooseDialoguePreview, stepBackDialoguePreview } from './dialogue-preview.js';
const state = {
  projects: [],
  assets: [],
  gameContent: [],
  editingContentId: null,
  contentSuggestion: null,
  contentGenerationBusy: false,
  contentGenerationRequestId: 0,
  referenceImageProviderConfigured: false,
  referenceImageLocalConnected: false,
  referenceImageLocalCheckpointAvailable: null,
  referenceImageGenerationBusy: false,
  modelGenerationConfigured: false,
  modelGenerationAvailable: false,
  modelGenerationMessage: '',
  modeladoGenerationAvailable: false,
  modeladoGenerationMessage: '',
  modelGenerationEngineInitialized: false,
  modelGenerationBusy: false,
  referenceImageGenerationRequestId: 0,
  contentAiSessionKey: '',
  assetLayout: 'grid',
  assetFolderFilter: '',
  selectedView: 'overview',
  aiConnected: false,
  aiModelAvailable: false,
  chatHistory: [],
  busy: false,
  exportBusy: false
};

const CLIENT_APP_VERSION = document.querySelector('meta[name="devforge-version"]')?.content || '';
const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const projectModal = $('#project-modal');
const uploadModal = $('#upload-modal');
const assetDetailModal = $('#asset-detail-modal');
let validatedBackupFile = null;
let validatedBackupReport = null;
let dialoguePreviewState = null;

try {
  state.assetLayout = localStorage.getItem('devforge-asset-layout') === 'list' ? 'list' : 'grid';
} catch {
  state.assetLayout = 'grid';
}

function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

function formatBytes(bytes = 0) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatDate(date) {
  try { return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(date)); }
  catch { return ''; }
}

function sourceMarkup(value = '') {
  const source = String(value || '').trim();
  if (!source) return '<span class="detail-muted">Não informada</span>';
  try {
    const url = new URL(source);
    if (!['http:', 'https:'].includes(url.protocol)) return escapeHtml(source);
    return `<a class="detail-source-link" href="${escapeHtml(url.href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(source)}</a>`;
  } catch {
    return escapeHtml(source);
  }
}

function fileExtension(name = '') {
  const match = String(name).toLowerCase().match(/\.([a-z0-9]{1,12})$/);
  return match ? match[1] : 'sem extensão';
}

function mimeForName(name = '', fallback = 'application/octet-stream') {
  const types = {
    glb: 'model/gltf-binary', gltf: 'model/gltf+json', obj: 'text/plain',
    stl: 'model/stl', dae: 'model/vnd.collada+xml', wav: 'audio/wav',
    mp3: 'audio/mpeg', ogg: 'audio/ogg', png: 'image/png', jpg: 'image/jpeg',
    jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', mp4: 'video/mp4',
    webm: 'video/webm', pdf: 'application/pdf', zip: 'application/zip'
  };
  return types[fileExtension(name)] || fallback;
}

function assetFileUrl(assetId, version) {
  return `/api/assets/${encodeURIComponent(assetId)}/file?version=${encodeURIComponent(version)}`;
}

function selectedAssetVersion(asset) {
  const versions = Array.isArray(asset.versions) && asset.versions.length
    ? asset.versions
    : [{ version: 1, name: asset.name, originalName: asset.originalName || asset.name, storageName: asset.storageName, mimeType: asset.mimeType, size: asset.size, uploadedAt: asset.createdAt, note: 'Versão inicial' }];
  const selected = Number($('#detail-version-select')?.value || asset.currentVersion || versions.at(-1).version);
  return versions.find(item => Number(item.version) === selected) || versions.at(-1);
}

function assetPreviewMarkup(asset, version) {
  const url = assetFileUrl(asset.id, version.version);
  const extension = fileExtension(version.name || asset.name);
  const mime = version.mimeType || asset.mimeType || '';
  if (mime.startsWith('image/')) return `<img class="detail-image-preview" src="${url}" alt="${escapeHtml(version.name || asset.name)}" />`;
  if (mime.startsWith('video/')) return `<video class="detail-video-preview" src="${url}" controls preload="metadata"></video>`;
  if (['glb', 'gltf'].includes(extension)) {
    return `<model-viewer class="detail-model-viewer" src="${url}" alt="${escapeHtml(version.name || asset.name)}" camera-controls auto-rotate shadow-intensity="1" exposure="1" loading="eager"><div slot="poster" class="model-viewer-poster">Carregando visualizador 3D...<small>O componente é carregado pela internet.</small></div></model-viewer>`;
  }
  const modelFormats = ['fbx', 'obj', 'stl', 'dae', 'blend', 'usd', 'usdz'];
  if (modelFormats.includes(extension)) {
    return `<div class="asset-preview-placeholder"><span>3D</span><strong>Pré-visualização ainda não disponível</strong><small>O formato .${escapeHtml(extension)} precisa ser convertido para GLB para abrir no visualizador web.</small></div>`;
  }
  return `<div class="asset-preview-placeholder"><span>${assetIcon(asset.category)}</span><strong>Pré-visualização não disponível</strong><small>Use o botão de download para abrir este arquivo no aplicativo compatível.</small></div>`;
}

function apiErrorMessage(response, data, fallback = '') {
  if (data?.code === 'STORE_WRITE_CONFLICT') {
    return 'Os dados foram alterados por outra operação. Atualize a página (F5) e tente novamente.';
  }
  return data?.error || fallback || `Erro ${response.status}`;
}

async function api(url, options = {}) {
  const response = await fetch(url, options);
  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await response.json() : null;
  if (!response.ok) throw new Error(apiErrorMessage(response, data));
  return data;
}

function toast(message, type = 'success') {
  const item = document.createElement('div');
  item.className = `toast ${type}`;
  item.textContent = message;
  $('#toast-region').append(item);
  setTimeout(() => item.remove(), type === 'error' ? 6500 : 3600);
}

function setView(view) {
  state.selectedView = view;
  $$('.view').forEach(section => section.classList.toggle('active', section.id === `view-${view}`));
  $$('.nav-item').forEach(button => button.classList.toggle('active', button.dataset.view === view));
  const labels = { overview: 'Visão geral', projects: 'Projetos', assets: 'Biblioteca de assets', content: 'Game Content Studio', export: 'Export Center', assistant: 'Assistente IA' };
  $('#breadcrumb-current').textContent = labels[view] || 'Workspace';
  $('#sidebar').classList.remove('open');
  if (view === 'assets') renderAssets();
  if (view === 'projects') renderProjects();
  if (view === 'content') { renderGameContent(); refreshReferenceImageProviderStatus(); }
  if (view === 'export') renderExportCenter();
  if (view === 'assistant') refreshAiStatus();
}

function openProjectModal() {
  $('#project-name').value = '';
  $('#project-description').value = '';
  projectModal.showModal();
  setTimeout(() => $('#project-name').focus(), 50);
}

async function loadProjects() {
  const result = await api('/api/projects');
  state.projects = result.projects;
  renderProjects();
  renderOverview();
  populateProjectSelects();
}

async function loadAssets() {
  const result = await api('/api/assets');
  state.assets = result.assets;
  renderOverview();
  renderAssets();
}

function populateProjectSelects() {
  const filter = $('#asset-project-filter');
  const currentFilter = filter.value;
  filter.innerHTML = '<option value="">Todos os projetos</option>' + state.projects.map(project => `<option value="${project.id}">${escapeHtml(project.name)}</option>`).join('');
  filter.value = state.projects.some(project => project.id === currentFilter) ? currentFilter : '';

  const upload = $('#upload-project');
  const previous = upload.value;
  upload.innerHTML = state.projects.map(project => `<option value="${project.id}">${escapeHtml(project.name)}</option>`).join('');
  if (state.projects.some(project => project.id === previous)) upload.value = previous;

  const contentProjectFilter = $('#game-content-project-filter');
  const filterPrevious = contentProjectFilter.value;
  contentProjectFilter.innerHTML = '<option value="">Todos os projetos</option>' + state.projects.map(project => `<option value="${project.id}">${escapeHtml(project.name)}</option>`).join('');
  contentProjectFilter.value = state.projects.some(project => project.id === filterPrevious) ? filterPrevious : '';

  const contentProject = $('#game-content-project');
  const contentPrevious = contentProject.value;
  contentProject.innerHTML = state.projects.map(project => `<option value="${project.id}">${escapeHtml(project.name)}</option>`).join('');
  if (state.projects.some(project => project.id === contentPrevious)) contentProject.value = contentPrevious;

  const assistantProject = $('#assistant-project-context');
  const assistantPrevious = assistantProject.value;
  assistantProject.innerHTML = '<option value="">Conversa geral</option>' + state.projects.map(project =>
    `<option value="${escapeHtml(project.id)}">${escapeHtml(project.name)}</option>`
  ).join('');
  assistantProject.value = state.projects.some(project => project.id === assistantPrevious) ? assistantPrevious : '';
  updateAssistantContextStatus();
}

function projectCard(project) {
  const date = formatDate(project.updatedAt || project.createdAt);
  const projectId = escapeHtml(project.id);
  return `<article class="project-card">
    <button class="project-card-open" type="button" data-project-open="${projectId}" aria-label="Abrir projeto ${escapeHtml(project.name)}">
      <div class="project-card-top"><span class="project-symbol">▦</span><span class="project-more">↗</span></div>
      <h3>${escapeHtml(project.name)}</h3><p>${escapeHtml(project.description || 'Sem descrição adicionada.')}</p>
      <div class="project-meta"><span>${project.assetCount || 0} assets · Atualizado ${date}</span><span>Abrir →</span></div>
    </button>
    <div class="project-card-actions"><button class="project-delete-button" type="button" data-delete-project="${projectId}" aria-label="Excluir projeto ${escapeHtml(project.name)}">Excluir projeto</button></div>
  </article>`;
}

function renderProjects() {
  const html = state.projects.map(projectCard).join('');
  $('#all-projects').innerHTML = html;
  $('#all-projects').classList.toggle('hidden', state.projects.length === 0);
  $('#projects-empty').classList.toggle('hidden', state.projects.length > 0);
}

function renderOverview() {
  $('#stat-projects').textContent = state.projects.length;
  $('#stat-assets').textContent = state.assets.length;
  $('#stat-ai').textContent = state.aiConnected && state.aiModelAvailable ? 'Conectada' : 'Opcional';
  const recent = [...state.projects].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 3);
  $('#overview-projects').innerHTML = recent.map(projectCard).join('');
  $('#overview-projects').classList.toggle('hidden', recent.length === 0);
  $('#overview-empty').classList.toggle('hidden', recent.length > 0);
}

function setAssetLayout(layout) {
  state.assetLayout = layout === 'list' ? 'list' : 'grid';
  try {
    localStorage.setItem('devforge-asset-layout', state.assetLayout);
  } catch {
    // A visualização continua funcionando mesmo quando o navegador bloqueia armazenamento local.
  }
  renderAssets();
}

const GAME_CONTENT_FOLDER_GROUPS = { weapon: 'Armas', armor: 'Armaduras', character: 'Personagens', enemy: 'Inimigos', skill: 'Habilidades e Efeitos', quest: 'Missões', lore: 'Lore e História', dialogue: 'Diálogos' };
const GAME_CONTENT_FOLDER_SUBTYPES = { sword: 'Espadas', greatsword: 'Espadões', daggers: 'Adagas', bow: 'Arcos', staff: 'Cajados', spear: 'Lanças', axe: 'Machados', mace: 'Maças', helmet: 'Capacetes', chest: 'Peitorais', gloves: 'Luvas', legs: 'Calças', boots: 'Botas', shield: 'Escudos', playable: 'Jogáveis', npc: 'NPCs', companion: 'Companheiros', merchant: 'Comerciantes', villager: 'Habitantes', beast: 'Feras', undead: 'Mortos-vivos', humanoid: 'Humanoides', demon: 'Demônios', boss: 'Chefes', construct: 'Construtos', active: 'Ativas', passive: 'Passivas', ultimate: 'Definitivas', buff: 'Bônus', debuff: 'Penalidades', heal: 'Cura', damage_over_time: 'Dano Contínuo', crowd_control: 'Controle', shield: 'Escudos', mobility: 'Mobilidade', main: 'Principais', side: 'Secundárias', daily: 'Diárias', weekly: 'Semanais', bounty: 'Contratos', event: 'Eventos', tutorial: 'Tutoriais', world: 'Mundos', lore_location: 'Locais', faction: 'Facções', lore_character: 'Personagens', historical_event: 'Eventos Históricos', artifact: 'Artefatos', lore_creature: 'Criaturas e Povos', legend: 'Lendas', conversation: 'Conversas', cinematic: 'Cenas e Cinemáticas', quest_dialogue: 'Diálogos de Missão', ambient: 'Conversas Ambientais', merchant_dialogue: 'Comerciantes', tutorial_dialogue: 'Tutoriais de Diálogo', other: 'Outros' };

const CONTENT_LABELS = {
  weapon: 'Arma', armor: 'Armadura', character: 'Personagem', enemy: 'Inimigo', quest: 'Missão', lore: 'Lore / História', dialogue: 'Diálogo',
  beast: 'Fera', undead: 'Morto-vivo', humanoid: 'Humanoide', demon: 'Demônio', boss: 'Chefe', construct: 'Construto',
  active: 'Ativa', passive: 'Passiva', ultimate: 'Definitiva', buff: 'Bônus', debuff: 'Penalidade', heal: 'Cura', damage_over_time: 'Dano contínuo', crowd_control: 'Controle', shield: 'Escudo', mobility: 'Mobilidade', skill: 'Habilidade / efeito',
  main: 'Principal', side: 'Secundária', daily: 'Diária', weekly: 'Semanal', bounty: 'Contrato', event: 'Evento', tutorial: 'Tutorial',
  world: 'Mundo', lore_location: 'Local', faction: 'Facção', lore_character: 'Personagem', historical_event: 'Evento histórico', artifact: 'Artefato', lore_creature: 'Criatura ou povo', legend: 'Lenda',
  conversation: 'Conversa', cinematic: 'Cena / Cinemática', quest_dialogue: 'Diálogo de missão', ambient: 'Conversa ambiental', merchant_dialogue: 'Comerciante', tutorial_dialogue: 'Tutorial de diálogo',
  playable: 'Personagem jogável', npc: 'NPC', companion: 'Companheiro', merchant: 'Comerciante', villager: 'Habitante',
  sword: 'Espada', greatsword: 'Espadão', daggers: 'Adagas', bow: 'Arco', staff: 'Cajado',
  spear: 'Lança', axe: 'Machado', mace: 'Maça',
  helmet: 'Capacete', chest: 'Peitoral', gloves: 'Luvas', legs: 'Calças', boots: 'Botas', shield: 'Escudo', other: 'Outro',
  common: 'Comum', uncommon: 'Incomum', rare: 'Raro', epic: 'Épico', legendary: 'Lendário'
};

function gameContentFolderPath(type, subtype, name) {
  let safeName = String(name || 'Novo item').trim();
  for (const invalid of ['<', '>', ':', '"', '|', '?', '*', '/']) safeName = safeName.replaceAll(invalid, '-');
  safeName = safeName.replaceAll(String.fromCharCode(92), '-').replace(/^[. ]+|[. ]+$/g, '').slice(0, 80) || 'Sem nome';
  return `Itens do Jogo/${GAME_CONTENT_FOLDER_GROUPS[type] || 'Outros'}/${GAME_CONTENT_FOLDER_SUBTYPES[subtype] || 'Outros'}/${safeName}`;
}

function updateGameContentFolderPreview() {
  const preview = $('#game-content-folder-preview');
  if (!preview) return;
  preview.textContent = gameContentFolderPath(
    $('#game-content-type').value,
    $('#game-content-subtype').value,
    $('#game-content-name').value
  );
}

function populateGameContentFolderFilter() {
  const select = $('#game-content-folder-filter');
  const selected = select.value;
  const projectId = $('#game-content-project-filter').value;
  const type = $('#game-content-type-filter').value;
  const folders = [...new Set(state.gameContent
    .filter(item => (!projectId || item.projectId === projectId) && (!type || item.type === type))
    .map(item => item.folderPath || gameContentFolderPath(item.type, item.subtype, item.name)))]
    .sort((a, b) => a.localeCompare(b, 'pt-BR'));
  select.innerHTML = '<option value="">Todas as pastas</option>' + folders.map(folder =>
    `<option value="${escapeHtml(folder)}">${escapeHtml(folder)}</option>`
  ).join('');
  select.value = folders.includes(selected) ? selected : '';
}

async function saveGameContentGenerationBaseImage() {
  const itemId = $('#game-content-detail-modal').dataset.itemId;
  const itemIndex = state.gameContent.findIndex(entry => entry.id === itemId);
  const item = state.gameContent[itemIndex];
  if (!item) return toast('Abra os detalhes de uma espada primeiro.', 'error');

  const assetId = $('#game-content-generation-base-image').value;
  const status = $('#game-content-generation-base-status');
  const feedback = $('#game-content-generation-base-feedback');
  const button = $('#game-content-generation-base-save');
  if (!assetId) {
    status.textContent = 'Nenhuma imagem selecionada. A base atual não foi removida.';
    feedback.textContent = 'Escolha uma imagem no menu antes de confirmar.';
    feedback.className = 'generation-base-feedback is-warning';
    button.textContent = 'Escolha uma imagem primeiro';
    button.disabled = true;
    return toast('Escolha uma imagem no menu antes de confirmar.', 'error');
  }
  const selectedAsset = state.assets.find(asset =>
    asset.id === assetId && asset.projectId === item.projectId && isLinkableImageAsset(asset)
  );
  if (!selectedAsset) {
    status.textContent = 'A imagem selecionada não está disponível neste projeto. Atualize a lista e escolha novamente.';
    feedback.textContent = 'A imagem selecionada não está disponível como base.';
    feedback.className = 'generation-base-feedback is-warning';
    button.textContent = 'Escolha outra imagem';
    button.disabled = false;
    return toast('A imagem selecionada não está disponível como base.', 'error');
  }

  if (item.generationBaseImageAssetId === assetId) {
    populateGenerationBaseImageSelect(item);
    status.textContent = '✓ Esta imagem já está salva e confirmada como base.';
    feedback.textContent = 'IMAGEM-BASE CONFIRMADA ✓  Esta é a imagem que será usada na próxima geração.';
    feedback.className = 'generation-base-feedback is-confirmed';
    button.textContent = 'IMAGEM-BASE CONFIRMADA ✓';
    button.disabled = true;
    return toast('Esta imagem já está confirmada como base.');
  }

  button.disabled = true;
  button.textContent = 'Confirmando imagem-base...';
  status.textContent = 'Salvando o vínculo da imagem no item...';
  feedback.textContent = 'CONFIRMANDO IMAGEM-BASE...';
  feedback.className = 'generation-base-feedback is-pending';
  let confirmed = false;
  try {
    const result = await api('/api/game-content/' + encodeURIComponent(itemId), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ generationBaseImageAssetId: assetId })
    });
    if (result.item?.generationBaseImageAssetId !== assetId) {
      const health = await api('/api/health').catch(() => null);
      if (health?.version && CLIENT_APP_VERSION && health.version !== CLIENT_APP_VERSION) {
        throw new Error(
          'Servidor desatualizado: está na versão ' + health.version +
          ', mas a interface está na ' + CLIENT_APP_VERSION +
          '. Feche o DevForge em ENCERRAR_DEVFORGE.bat e abra novamente em INICIAR_DEVFORGE.bat.'
        );
      }
      throw new Error('O servidor recebeu a confirmação, mas devolveu outro ID para a imagem-base. Confira o vínculo no cadastro e no servidor local.');
    }

    state.gameContent[itemIndex] = result.item;
    renderGameContent();
    populateGenerationBaseImageSelect(result.item);
    status.textContent = '✓ Imagem-base salva e confirmada. A miniatura acima será usada na próxima geração.';
    feedback.textContent = 'IMAGEM-BASE CONFIRMADA ✓  ' + (selectedAsset.displayName || selectedAsset.name) + ' está salva e ativa.';
    feedback.className = 'generation-base-feedback is-confirmed';
    button.textContent = 'IMAGEM-BASE CONFIRMADA ✓';
    button.disabled = true;
    confirmed = true;
    toast('Imagem-base confirmada e salva no item.');
  } catch (error) {
    status.textContent = 'Não foi possível confirmar a imagem-base: ' + error.message;
    feedback.textContent = 'NÃO CONFIRMADA: ' + error.message;
    feedback.className = 'generation-base-feedback is-error';
    button.textContent = 'Tentar confirmar novamente';
    toast(error.message, 'error');
  } finally {
    if (!confirmed) button.disabled = false;
  }
}

async function uploadGameContentGenerationBaseImage() {
  const itemId = $('#game-content-detail-modal').dataset.itemId;
  const item = state.gameContent.find(entry => entry.id === itemId);
  const file = $('#game-content-generation-base-file').files[0];
  if (!item || item.subtype !== 'sword') return toast('Abra os detalhes da espada antes de enviar a imagem-base.', 'error');
  if (!file) return toast('Escolha a imagem original da espada primeiro.', 'error');
  if (!['png', 'jpg', 'jpeg', 'webp'].includes(fileExtension(file.name))) {
    return toast('A imagem-base deve estar em PNG, JPG ou WEBP.', 'error');
  }
  if (file.size > 10 * 1024 * 1024) return toast('A imagem-base deve ter no máximo 10 MB.', 'error');

  const button = $('#game-content-generation-base-upload');
  const status = $('#game-content-generation-base-status');
  const folderPath = gameContentFolderPath(item.type, item.subtype, item.name);
  button.disabled = true;
  button.textContent = 'Enviando imagem-base...';
  status.textContent = 'Salvando a imagem original separadamente da imagem gerada...';
  try {
    const response = await fetch('/api/projects/' + encodeURIComponent(item.projectId) + '/assets', {
      method: 'POST',
      headers: {
        'Content-Type': file.type || mimeForName(file.name, 'application/octet-stream'),
        'X-File-Name': encodeURIComponent(file.name),
        'X-Asset-Category': encodeURIComponent('Imagens'),
        'X-Asset-Description': encodeURIComponent('Imagem-base original para geração img2img de ' + item.name),
        'X-Asset-Tags': encodeURIComponent('game-content, generation-base, imagem-base'),
        'X-Asset-Folder': encodeURIComponent(folderPath + '/Referências/Base')
      },
      body: file
    });
    const result = await response.json();
    if (!response.ok) throw new Error(apiErrorMessage(response, result, 'Não foi possível enviar a imagem-base.'));

    const saved = await api('/api/game-content/' + encodeURIComponent(itemId), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ generationBaseImageAssetId: result.asset.id })
    });
    if (saved.item?.generationBaseImageAssetId !== result.asset.id) {
      throw new Error('O servidor não confirmou o vínculo da imagem enviada.');
    }
    await loadAssets();
    const currentIndex = state.gameContent.findIndex(entry => entry.id === itemId);
    if (currentIndex < 0) throw new Error('O item deixou de aparecer no catálogo.');
    state.gameContent[currentIndex] = saved.item;
    $('#game-content-generation-base-file').value = '';
    renderGameContent();
    populateGenerationBaseImageSelect(saved.item);
    status.textContent = 'Imagem enviada, salva e confirmada como base. A miniatura permanece visível após o envio.';
    toast('Imagem original salva e confirmada como base.');
  } catch (error) {
    status.textContent = error.message;
    toast(error.message, 'error');
  } finally {
    button.disabled = false;
    button.textContent = 'Enviar e usar como imagem-base';
  }
}

async function uploadGameContentReferenceImage() {
  const file = $('#game-content-image-file').files[0];
  const projectId = $('#game-content-project').value;
  if (!file) return toast('Escolha uma imagem primeiro.', 'error');
  if (!projectId) return toast('Selecione um projeto.', 'error');

  const allowed = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'];
  if (!allowed.includes(fileExtension(file.name))) return toast('Use PNG, JPG, WEBP, GIF ou SVG.', 'error');
  if (file.size > 10 * 1024 * 1024) return toast('A imagem deve ter no máximo 10 MB.', 'error');

  const folderPath = gameContentFolderPath(
    $('#game-content-type').value,
    $('#game-content-subtype').value,
    $('#game-content-name').value
  );
  const button = $('#game-content-upload-image');
  const status = $('#game-content-image-upload-status');
  button.disabled = true;
  button.textContent = 'Enviando imagem...';
  status.textContent = 'Enviando para a pasta do item...';

  try {
    const response = await fetch(`/api/projects/${encodeURIComponent(projectId)}/assets`, {
      method: 'POST',
      headers: {
        'Content-Type': file.type || mimeForName(file.name, 'application/octet-stream'),
        'X-File-Name': encodeURIComponent(file.name),
        'X-Asset-Category': encodeURIComponent('Imagens'),
        'X-Asset-Description': encodeURIComponent(`Imagem de referência de ${$('#game-content-name').value.trim() || 'item do jogo'}`),
        'X-Asset-Tags': encodeURIComponent('game-content, referencia-visual'),
        'X-Asset-Folder': encodeURIComponent(`${folderPath}/Referências`)
      },
      body: file
    });
    const result = await response.json();
    if (!response.ok) throw new Error(apiErrorMessage(response, result, 'Não foi possível enviar a imagem.'));

    await Promise.all([loadProjects(), loadAssets()]);
    populateContentImageSelect(projectId, result.asset.id);
    status.textContent = `Imagem enviada e associada: ${result.asset.name}`;
    $('#game-content-image-file').value = '';
    toast('Imagem enviada para a pasta do item.');
  } catch (error) {
    status.textContent = error.message;
    toast(error.message, 'error');
  } finally {
    button.disabled = false;
    button.textContent = 'Enviar imagem e associar';
  }
}

function formatGameNumber(value) {
  return new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(Number(value) || 0);
}

function isLinkableModelAsset(asset) {
  const currentVersion = (asset.versions || []).find(version => Number(version.version) === Number(asset.currentVersion));
  const filename = currentVersion?.name || asset.name || '';
  return ['glb', 'gltf', 'fbx', 'obj', 'stl', 'dae', 'blend', 'usd', 'usdz'].includes(fileExtension(filename));
}

function populateContentModelSelect(projectId, selectedAssetId = '') {
  const select = $('#game-content-model');
  const available = state.assets
    .filter(asset => asset.projectId === projectId && isLinkableModelAsset(asset))
    .sort((a, b) => (a.displayName || a.name).localeCompare(b.displayName || b.name, 'pt-BR'));
  const emptyLabel = available.length ? 'Sem modelo 3D associado' : 'Nenhum modelo 3D encontrado neste projeto';
  select.innerHTML = `<option value="">${emptyLabel}</option>` + available.map(asset =>
    `<option value="${escapeHtml(asset.id)}">${escapeHtml(asset.displayName || asset.name)} · ${fileExtension(asset.name).toUpperCase()}</option>`
  ).join('');
  select.value = available.some(asset => asset.id === selectedAssetId) ? selectedAssetId : '';
}

function isLinkableImageAsset(asset) {
  const currentVersion = (asset.versions || []).find(version => Number(version.version) === Number(asset.currentVersion));
  const filename = currentVersion?.name || asset.name || '';
  return ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'].includes(fileExtension(filename));
}

function populateContentImageSelect(projectId, selectedAssetId = '') {
  const select = $('#game-content-image');
  const available = state.assets
    .filter(asset => asset.projectId === projectId && isLinkableImageAsset(asset))
    .sort((a, b) => (a.displayName || a.name).localeCompare(b.displayName || b.name, 'pt-BR'));
  const emptyLabel = available.length ? 'Sem imagem de referência' : 'Nenhuma imagem encontrada neste projeto';
  select.innerHTML = `<option value="">${emptyLabel}</option>` + available.map(asset =>
    `<option value="${escapeHtml(asset.id)}">${escapeHtml(asset.displayName || asset.name)}</option>`
  ).join('');
  select.value = available.some(asset => asset.id === selectedAssetId) ? selectedAssetId : '';
}

function renderGenerationBaseImagePreview(asset, label) {
  const preview = $('#game-content-generation-base-preview');
  if (!asset) {
    preview.innerHTML = '<div class="generation-base-preview-empty">Nenhuma imagem-base ativa. Envie ou selecione uma imagem para visualizar aqui.</div>';
    return;
  }
  const version = Number(asset.currentVersion) ||
    Number(asset.versions?.at(-1)?.version) || 1;
  const title = asset.displayName || asset.name || 'Imagem-base';
  preview.innerHTML =
    '<div class="generation-base-preview-card">' +
      '<img src="' + escapeHtml(assetFileUrl(asset.id, version)) + '" alt="Prévia de ' + escapeHtml(title) + '" loading="eager" />' +
      '<div><strong>' + escapeHtml(label) + '</strong><span>' + escapeHtml(title) + '</span></div>' +
    '</div>';
}

function populateGenerationBaseImageSelect(item) {
  const select = $('#game-content-generation-base-image');
  const available = state.assets
    .filter(asset => {
      if (asset.projectId !== item.projectId) return false;
      const current = (asset.versions || []).find(version => Number(version.version) === Number(asset.currentVersion));
      return ['png', 'jpg', 'jpeg', 'webp'].includes(fileExtension(current?.name || asset.name || ''));
    })
    .sort((a, b) => (a.displayName || a.name).localeCompare(b.displayName || b.name, 'pt-BR'));
  select.innerHTML = '<option value="">Nenhuma imagem-base selecionada</option>' + available.map(asset =>
    `<option value="${escapeHtml(asset.id)}">${escapeHtml(asset.displayName || asset.name)}</option>`
  ).join('');
  select.value = available.some(asset => asset.id === item.generationBaseImageAssetId)
    ? item.generationBaseImageAssetId
    : '';
  const base = available.find(asset => asset.id === item.generationBaseImageAssetId);
  const confirmButton = $('#game-content-generation-base-save');
  const feedback = $('#game-content-generation-base-feedback');
  if (base) {
    renderGenerationBaseImagePreview(base, 'IMAGEM-BASE ATIVA');
    $('#game-content-generation-base-status').textContent =
      'Base salva e ativa. A imagem original está guardada separadamente e não será substituída pela geração.';
    confirmButton.textContent = 'IMAGEM-BASE CONFIRMADA ✓';
    confirmButton.disabled = true;
    feedback.textContent = 'IMAGEM-BASE CONFIRMADA ✓  ' + (base.displayName || base.name) + ' está salva e ativa.';
    feedback.className = 'generation-base-feedback is-confirmed';
  } else {
    renderGenerationBaseImagePreview(null, '');
    $('#game-content-generation-base-status').textContent =
      'Nenhuma imagem-base ativa. Selecione uma imagem e confirme, ou envie uma imagem original.';
    confirmButton.textContent = 'Confirmar imagem-base';
    confirmButton.disabled = true;
    feedback.textContent = 'Nenhuma imagem-base confirmada.';
    feedback.className = 'generation-base-feedback';
  }
}


function isReferenceImageProviderReady() {
  return state.referenceImageLocalConnected && state.referenceImageLocalCheckpointAvailable !== false;
}

function syncReferenceImageProviderControls() {
  const ready = isReferenceImageProviderReady();
  state.referenceImageProviderConfigured = ready;
  const detailButton = $('#game-content-reference-generate');
  const workspaceButton = $('#game-content-image-generate');
  const busy = state.referenceImageGenerationBusy || state.modelGenerationBusy;
  if (detailButton) detailButton.disabled = busy;
  if (workspaceButton) workspaceButton.disabled = busy || !$('#game-content-image-item').value;

  const label = state.referenceImageLocalConnected
    ? (state.referenceImageLocalCheckpointAvailable === false ? 'COMFYUI · CHECKPOINT AUSENTE' : 'COMFYUI LOCAL · CONECTADO')
    : 'COMFYUI LOCAL · FECHADO';
  ['#game-content-reference-provider', '#game-content-image-provider'].forEach(selector => {
    const element = $(selector);
    if (!element) return;
    element.textContent = label;
    element.classList.toggle('is-ready', ready);
  });
  syncModelGenerationControls();
}

function syncModelGenerationControls() {
  const button = $('#game-content-model-generate');
  const status = $('#game-content-model-status');
  const engine = $('#game-content-model-engine');
  if (!button || !status || !engine) return;
  const itemId = $('#game-content-detail-edit')?.dataset.contentEdit;
  const item = state.gameContent.find(entry => entry.id === itemId);
  const hasReference = Boolean(item?.linkedImageAssetId);
  const selectedEngine = engine.value === 'comfyui' ? 'comfyui' : 'modelado';
  const selectedAvailable = selectedEngine === 'modelado'
    ? state.modeladoGenerationAvailable
    : state.modelGenerationAvailable;
  const selectedMessage = selectedEngine === 'modelado'
    ? state.modeladoGenerationMessage
    : state.modelGenerationMessage;
  state.modelGenerationConfigured = selectedAvailable === true;
  button.disabled = !state.modelGenerationConfigured || !hasReference || state.modelGenerationBusy || state.referenceImageGenerationBusy;
  const provider = $('#game-content-model-provider');
  if (provider) {
    provider.textContent = selectedEngine === 'modelado'
      ? (selectedAvailable ? 'MODELADO LOCAL · PRONTO' : 'MODELADO LOCAL · NÃO INSTALADO')
      : (selectedAvailable ? 'COMFYUI LOCAL · TRIPOSR PRONTO' : 'COMFYUI LOCAL · 3D NÃO INSTALADO');
    provider.classList.toggle('is-ready', selectedAvailable === true);
  }
  if (state.modelGenerationBusy) return;
  if (!hasReference) {
    status.textContent = 'Gere e aprove primeiro uma imagem no ComfyUI. O motor 3D selecionado receberá essa imagem sem alterá-la.';
  } else if (!selectedAvailable) {
    status.textContent = selectedMessage || (selectedEngine === 'modelado'
      ? 'Instale o Modelado com INSTALAR_MODELADO_3D.bat para habilitar a reconstrução 3D independente.'
      : 'O TripoSR do ComfyUI não está pronto. Confira a instalação local do gerador 3D.');
  } else {
    status.textContent = selectedEngine === 'modelado'
      ? 'Pronto. O Modelado receberá a referência aprovada e criará um GLB local via ONNX/DirectML. Antes disso, o DevForge solicita ao ComfyUI que descarregue os modelos; aguarde qualquer geração 2D terminar. Na primeira execução, baixa cerca de 1,0 GB no modo GPU ou 1,85 GB no modo CPU.'
      : 'Pronto. O TripoSR do ComfyUI receberá a referência aprovada e criará um GLB local.';
  }
}

async function refreshReferenceImageProviderStatus() {
  const detailStatus = $('#game-content-reference-status');
  const workspaceStatus = $('#game-content-image-status');
  try {
    const result = await api('/api/image-generation/status');
    state.referenceImageLocalConnected = result.local?.connected === true;
    state.referenceImageLocalCheckpointAvailable = result.local?.checkpointAvailable ?? null;
    state.modelGenerationAvailable = result.modelGeneration?.available === true;
    state.modelGenerationMessage = result.modelGeneration?.message || 'O TripoSR local ainda não está disponível.';
    state.modeladoGenerationAvailable = result.modeladoGeneration?.available === true;
    state.modeladoGenerationMessage = result.modeladoGeneration?.message || 'O Modelado local ainda não está disponível.';
    const engine = $('#game-content-model-engine');
    if (engine && !state.modelGenerationEngineInitialized) {
      engine.value = state.modeladoGenerationAvailable ? 'modelado' : 'comfyui';
      state.modelGenerationEngineInitialized = true;
    }
    syncReferenceImageProviderControls();

    let message;
    if (!state.referenceImageLocalConnected) {
      message = 'ComfyUI local está fechado ou indisponível. Abra o servidor local na porta 8188. Nenhuma chave de API é necessária.';
    } else if (state.referenceImageLocalCheckpointAvailable === false) {
      message = 'ComfyUI conectado, mas não encontrou um checkpoint utilizável em models/checkpoints.';
    } else {
      message = 'ComfyUI local conectado. A imagem será gerada no computador pela RX 580, sem API ou créditos.';
    }
    if (detailStatus) detailStatus.textContent = message;
    if (workspaceStatus) {
      workspaceStatus.textContent = message + (state.gameContent.length
        ? ' Escolha um item salvo para gerar a referência.'
        : ' Primeiro cadastre e salve uma arma ou armadura.');
    }
    syncModelGenerationControls();
  } catch {
    state.referenceImageLocalConnected = false;
    state.referenceImageLocalCheckpointAvailable = null;
    state.modelGenerationAvailable = false;
    state.modelGenerationMessage = 'Não foi possível verificar o TripoSR do ComfyUI.';
    state.modeladoGenerationAvailable = false;
    state.modeladoGenerationMessage = 'Não foi possível verificar o Modelado local.';
    syncReferenceImageProviderControls();
    const message = 'Não foi possível consultar o ComfyUI local. Confira se o DevForge está aberto e tente novamente.';
    if (detailStatus) detailStatus.textContent = message;
    if (workspaceStatus) workspaceStatus.textContent = message;
  }
}

async function generateGameContentReferenceImage(itemId, source = 'detail') {
  if (state.referenceImageGenerationBusy || state.modelGenerationBusy) return;
  const item = state.gameContent.find(entry => entry.id === itemId);
  if (!item) {
    toast('Salve o item antes de gerar uma imagem de referência.', 'error');
    return;
  }
  if (item.subtype === 'sword' && !item.generationBaseImageAssetId) {
    const detailStatus = $('#game-content-reference-status');
    const workspaceStatus = $('#game-content-image-status');
    if (detailStatus) detailStatus.textContent = 'Configure e confira a imagem-base nos detalhes da espada antes de gerar.';
    if (workspaceStatus) workspaceStatus.textContent = 'A espada precisa de uma imagem-base salva e visível nos detalhes antes da geração.';
    toast('A espada ainda não tem uma imagem-base salva. Abra os detalhes, escolha a imagem e confirme como base.', 'error');
    return;
  }
  if (!isReferenceImageProviderReady()) {
    await refreshReferenceImageProviderStatus();
    if (!isReferenceImageProviderReady()) {
      const providerMessage = !state.referenceImageLocalConnected
        ? 'ComfyUI local não está conectado. Abra o ComfyUI na porta 8188 e tente novamente.'
        : state.referenceImageLocalCheckpointAvailable === false
          ? 'ComfyUI está conectado, mas não encontrou um checkpoint em models/checkpoints.'
          : 'O ComfyUI ainda não está pronto para gerar imagens. Confira o status do serviço local.';
      const providerStatus = source === 'workspace'
        ? $('#game-content-image-status')
        : $('#game-content-reference-status');
      if (providerStatus) providerStatus.textContent = providerMessage;
      toast(providerMessage, 'error');
      return;
    }
  }

  const isWorkspace = source === 'workspace';
  const button = $(isWorkspace ? '#game-content-image-generate' : '#game-content-reference-generate');
  const status = $(isWorkspace ? '#game-content-image-status' : '#game-content-reference-status');
  const promptField = $(isWorkspace ? '#game-content-image-prompt' : '#game-content-reference-prompt');
  const promptValue = promptField.value.trim();

  const requestId = ++state.referenceImageGenerationRequestId;
  state.referenceImageGenerationBusy = true;
  button.disabled = true;
  button.textContent = 'Gerando imagem...';
  status.textContent = 'Enviando o workflow ao ComfyUI local. A RX 580 está processando a imagem.';
  $('#game-content-reference-generate').disabled = true;
  $('#game-content-image-generate').disabled = true;

  try {
    await api('/api/game-content/' + encodeURIComponent(itemId) + '/generate-reference', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ extraPrompt: promptValue })
    });
    await Promise.all([loadAssets(), loadGameContent()]);
    if (requestId === state.referenceImageGenerationRequestId) {
      promptField.value = '';
      $('#game-content-detail-modal').close();
      openGameContentDetails(itemId);
      toast('Imagem de referência gerada localmente e associada ao item.');
    }
  } catch (error) {
    if (requestId === state.referenceImageGenerationRequestId) {
      status.textContent = error.message;
      toast(error.message, 'error');
    }
  } finally {
    if (requestId === state.referenceImageGenerationRequestId) {
      state.referenceImageGenerationBusy = false;
      syncReferenceImageProviderControls();
      $('#game-content-reference-generate').textContent = 'Gerar imagem de referência';
      $('#game-content-image-generate').textContent = 'Gerar imagem';
    }
  }
}

async function generateGameContentModel(itemId) {
  const item = state.gameContent.find(entry => entry.id === itemId);
  if (!item || !item.linkedImageAssetId) {
    toast('Associe uma imagem de referência antes de gerar o modelo 3D.', 'error');
    return;
  }
  if (state.modelGenerationBusy || state.referenceImageGenerationBusy) return;
  const engine = $('#game-content-model-engine')?.value === 'comfyui' ? 'comfyui' : 'modelado';
  const available = engine === 'modelado' ? state.modeladoGenerationAvailable : state.modelGenerationAvailable;
  const message = engine === 'modelado' ? state.modeladoGenerationMessage : state.modelGenerationMessage;
  if (!available) {
    await refreshReferenceImageProviderStatus();
    const refreshedAvailable = engine === 'modelado' ? state.modeladoGenerationAvailable : state.modelGenerationAvailable;
    if (!refreshedAvailable) {
      toast(message || (engine === 'modelado' ? 'O Modelado local ainda não está pronto.' : 'O TripoSR local ainda não está pronto.'), 'error');
      return;
    }
  }

  const button = $('#game-content-model-generate');
  const status = $('#game-content-model-status');
  state.modelGenerationBusy = true;
  syncReferenceImageProviderControls();
  button.disabled = true;
  button.textContent = 'Gerando modelo 3D...';
  status.textContent = engine === 'modelado'
    ? 'Preparando o Modelado local: o DevForge solicita ao ComfyUI que descarregue os modelos e depois executa a reconstrução. O primeiro uso baixa cerca de 1,0 GB no modo GPU ou 1,85 GB no modo CPU. Feche ATLAS e outros programas pesados.'
    : 'Enviando a referência aprovada ao TripoSR no ComfyUI local. Em 8 GB de RAM, feche outros programas durante a geração.';
  try {
    await api('/api/game-content/' + encodeURIComponent(itemId) + '/generate-model?provider=' + engine, {
      method: 'POST'
    });
    await Promise.all([loadAssets(), loadGameContent()]);
    $('#game-content-detail-modal').close();
    openGameContentDetails(itemId);
    toast((engine === 'modelado' ? 'Modelo 3D gerado pelo Modelado' : 'Modelo 3D gerado pelo ComfyUI/TripoSR') + ' e salvo no Asset Manager. A imagem de referência original foi preservada.');
  } catch (error) {
    status.textContent = error.message;
    toast(error.message, 'error');
  } finally {
    state.modelGenerationBusy = false;
    syncReferenceImageProviderControls();
    button.textContent = 'Gerar modelo 3D a partir da referência';
  }
}

function openGameContentDetails(itemId) {
  const item = state.gameContent.find(entry => entry.id === itemId);
  if (!item) return;
  const project = state.projects.find(entry => entry.id === item.projectId);
  const reference = state.assets.find(asset => asset.id === item.linkedImageAssetId);
  const model = state.assets.find(asset => asset.id === item.linkedAssetId);
  const visual = item.visual || {};
  const stats = item.stats || {};
  const requirements = item.requirements || {};
  const questData = item.questData || {};
  const loreData = item.loreData || {};
  const statRows = ['quest', 'lore', 'dialogue'].includes(item.type) ? [] : item.type === 'weapon'
    ? [['Dano', stats.damage], ['Velocidade de ataque', stats.attackSpeed], ['Alcance', stats.range], ['Peso', stats.weight], ['Chance crítica', stats.criticalChance]]
    : item.type === 'character'
      ? [['Vida máxima', stats.health], ['Stamina máxima', stats.stamina], ['Força', stats.strength], ['Destreza', stats.dexterity], ['Inteligência', stats.intelligence], ['Defesa', stats.defense], ['Velocidade de movimento', stats.movementSpeed]]
      : item.type === 'enemy'
        ? [['Vida', stats.enemyHealth], ['Dano', stats.enemyDamage], ['Velocidade de ataque', stats.enemyAttackSpeed], ['Defesa', stats.enemyDefense], ['Velocidade de movimento', stats.enemyMovementSpeed], ['Alcance de detecção', stats.detectionRange], ['Alcance de ataque', stats.attackRange], ['Recompensa de XP', stats.xpReward]]
        : item.type === 'skill'
          ? [['Potência', stats.power], ['Custo de recurso', stats.resourceCost], ['Recarga (s)', stats.cooldown], ['Duração (s)', stats.duration], ['Alcance', stats.range], ['Raio da área', stats.areaRadius], ['Conjuração (s)', stats.castTime], ['Intervalo de pulsos (s)', stats.tickInterval], ['Acúmulos máximos', stats.maxStacks]]
          : [['Defesa', stats.defense], ['Peso', stats.weight], ['Resistência física', stats.physicalResistance], ['Resistência mágica', stats.magicResistance]];
  const requirementRows = [['Nível', requirements.level], ['Força', requirements.strength], ['Destreza', requirements.dexterity], ['Inteligência', requirements.intelligence]]
    .filter(([, value]) => value !== null && value !== undefined && Number(value) > 0);
  const visualRows = [['Materiais', visual.materials], ['Cores', visual.colors], ['Aparência', visual.details]]
    .filter(([, value]) => String(value || '').trim());
  const esc = value => escapeHtml(value ?? '');
  const referenceVersion = reference ? (reference.currentVersion || reference.versions?.at(-1)?.version || 1) : 0;
  const referencePreview = reference
    ? '<img src="' + assetFileUrl(reference.id, referenceVersion) + '" alt="Imagem de referência de ' + esc(item.name) + '" />'
    : '<div class="content-detail-placeholder"><span>◇</span><strong>Sem imagem de referência</strong><small>A imagem que representa como o equipamento deve ficar será exibida aqui.</small></div>';
  let modelPreview = '<div class="content-detail-placeholder"><span>3D</span><strong>Nenhum modelo associado</strong><small>Quando um modelo 3D for associado, a prévia real aparecerá aqui.</small></div>';
  let modelName = '';
  if (model) {
    const version = (model.versions || []).find(entry => Number(entry.version) === Number(model.currentVersion)) || model.versions?.at(-1);
    const fileName = version?.name || model.name || '';
    const extension = fileExtension(fileName);
    modelName = model.displayName || model.name;
    if (['glb', 'gltf'].includes(extension)) {
      modelPreview = '<model-viewer class="content-detail-model-viewer" src="' + assetFileUrl(model.id, model.currentVersion || 1) + '" alt="' + esc(modelName) + '" camera-controls auto-rotate rotation-per-second="18deg" interaction-prompt="none" shadow-intensity="0.9" loading="eager"></model-viewer>';
    } else {
      modelPreview = '<div class="content-detail-placeholder"><span>3D</span><strong>' + esc(modelName) + '</strong><small>O arquivo está associado, mas a prévia web ainda não oferece suporte ao formato .' + esc(extension) + '.</small></div>';
    }
  }

  $('#game-content-detail-modal').dataset.itemId = item.id;
  $('#game-content-generation-base-controls').classList.toggle('hidden', item.subtype !== 'sword');
  if (item.subtype === 'sword') populateGenerationBaseImageSelect(item);
  $('#game-content-detail-title').textContent = item.name;
  const isVisualOnlyContent = ['skill', 'quest', 'lore', 'dialogue'].includes(item.type);
  $('#game-content-detail-model').closest('.content-detail-preview-panel')?.classList.toggle('hidden', isVisualOnlyContent);
  $('#game-content-model-generator').classList.toggle('hidden', isVisualOnlyContent);
  $('#game-content-reference-heading').textContent = item.type === 'skill' ? 'Criar ícone visual da habilidade' : (item.type === 'quest' ? 'Criar ícone visual da missão' : (item.type === 'lore' ? 'Criar símbolo visual da história' : 'Criar imagem de referência isolada'));
  $('#game-content-reference-help').textContent = item.type === 'skill'
    ? 'Gera um ícone de habilidade ou efeito, remove o fundo e salva a imagem PNG no Asset Manager.'
    : (item.type === 'quest'
      ? 'Gera um símbolo visual da missão, remove o fundo e salva a imagem PNG no Asset Manager. Missões não usam modelos 3D.'
      : (item.type === 'lore' ? 'Gera um emblema para a entrada de lore, remove o fundo e salva uma imagem PNG no Asset Manager. Lore não usa modelos 3D.' : 'Gera uma referência visual do conteúdo, remove automaticamente o fundo e salva PNG transparente para a reconstrução 3D.'));
  $('#game-content-detail-subtitle').textContent = (CONTENT_LABELS[item.subtype] || item.subtype) + ' · ' + (CONTENT_LABELS[item.type] || item.type) + ' · ' + (CONTENT_LABELS[item.rarity] || item.rarity);
  $('#game-content-detail-reference').innerHTML = referencePreview;
  $('#game-content-detail-model').innerHTML = modelPreview;
  $('#game-content-detail-reference-caption').textContent = reference
    ? 'Referência visual · ' + (reference.displayName || reference.name)
    : 'Referência visual ainda não adicionada';
  $('#game-content-detail-model-caption').textContent = model
    ? 'Modelo 3D real · ' + modelName
    : 'Modelo 3D ainda não associado';
  $('#game-content-detail-model-action').innerHTML = model
    ? '<button type="button" class="button button-secondary button-wide" data-content-asset="' + esc(model.id) + '">Abrir no Asset Manager</button>'
    : '<button type="button" class="button button-secondary button-wide" data-content-edit="' + esc(item.id) + '">Associar um modelo 3D</button>';

  const description = item.description
    ? '<section class="content-detail-section"><h3>Descrição</h3><p>' + esc(item.description) + '</p></section>'
    : '';
  const visualMarkup = visualRows.length
    ? '<section class="content-detail-section"><h3>Detalhes visuais</h3>' + visualRows.map(([label, value]) => '<p><strong>' + label + ':</strong> ' + esc(value) + '</p>').join('') + '</section>'
    : '';
  const statsMarkup = statRows.length ? '<section class="content-detail-section"><h3>Atributos de gameplay</h3><div class="content-detail-stat-grid">' +
    statRows.map(([label, value]) => '<div><span>' + label + '</span><strong>' + esc(formatGameNumber(value)) + (label.includes('Chance') || label.includes('Resistência') ? '%' : '') + '</strong></div>').join('') +
    '</div></section>' : '';
  const questListMarkup = (label, values) => values?.length ? '<section class="content-detail-section"><h3>' + label + '</h3><ul>' + values.map(value => '<li>' + esc(value) + '</li>').join('') + '</ul></section>' : '';
  const questMarkup = item.type === 'quest'
    ? '<section class="content-detail-section"><h3>Configuração da missão</h3><div class="content-detail-requirements"><span><strong>Nível recomendado</strong> ' + esc(formatGameNumber(questData.recommendedLevel)) + '</span><span><strong>XP</strong> ' + esc(formatGameNumber(questData.experienceReward)) + '</span><span><strong>Moedas</strong> ' + esc(formatGameNumber(questData.currencyReward)) + '</span><span><strong>Repetível</strong> ' + (questData.repeatable ? 'Sim' : 'Não') + '</span></div></section>' + questListMarkup('Objetivos', questData.objectives) + questListMarkup('Pré-requisitos', questData.prerequisites) + questListMarkup('Recompensas', questData.rewards)
    : '';
  const dialogueData = item.dialogueData || {};
  const dialogueNodes = Array.isArray(dialogueData.nodes) ? dialogueData.nodes : [];
  const dialogueMarkup = item.type === 'dialogue'
    ? '<section class="content-detail-section"><h3>Fluxo de diálogo</h3><p><strong>Nó inicial:</strong> ' + esc(dialogueData.startNodeId) + ' · <strong>Participantes:</strong> ' + (dialogueData.participants || []).map(esc).join(', ') + '</p>' + dialogueNodes.map(node => '<div class="content-detail-section"><h4>' + esc(node.id) + ' · ' + esc(node.speaker) + '</h4><p style="white-space:pre-wrap;overflow-wrap:anywhere">' + esc(node.text) + '</p>' + (node.choices?.length ? '<ul>' + node.choices.map(choice => '<li>' + esc(choice.text) + ' → ' + esc(choice.nextNodeId || 'Final') + '</li>').join('') + '</ul>' : '<small>Fim de conversa</small>') + '</div>').join('') + '</section>'
    : '';
  const loreMarkup = item.type === 'lore'
    ? (loreData.summary ? '<section class="content-detail-section"><h3>Resumo</h3><p>' + esc(loreData.summary) + '</p></section>' : '')
      + (loreData.content ? '<section class="content-detail-section"><h3>Texto completo</h3><div style="white-space:pre-wrap;overflow-wrap:anywhere">' + esc(loreData.content) + '</div></section>' : '')
      + questListMarkup('Referências relacionadas', loreData.relatedEntries)
      + (loreData.tags?.length ? '<section class="content-detail-section"><h3>Etiquetas</h3><p>' + loreData.tags.map(esc).join(' · ') + '</p></section>' : '')
    : '';
  const requirementsMarkup = requirementRows.length
    ? '<section class="content-detail-section"><h3>Requisitos de uso</h3><div class="content-detail-requirements">' + requirementRows.map(([label, value]) => '<span><strong>' + label + '</strong> ' + esc(formatGameNumber(value)) + '</span>').join('') + '</div></section>'
    : '';
  const folder = item.folderPath || gameContentFolderPath(item.type, item.subtype, item.name);
  $('#game-content-detail-information').innerHTML =
    description + visualMarkup + questMarkup + loreMarkup + dialogueMarkup + statsMarkup + requirementsMarkup +
    '<div class="content-detail-footnote"><span>Projeto</span><strong>' + esc(project?.name || 'Projeto não encontrado') + '</strong><span>Pasta virtual</span><strong>' + esc(folder) + '</strong></div>';
  $('#game-content-detail-edit').dataset.contentEdit = item.id;
  $('#game-content-detail-delete').dataset.contentDelete = item.id;
  $('#game-content-detail-modal').showModal();
  refreshReferenceImageProviderStatus();
}

function renderGameContent() {
  const query = $('#game-content-search').value.trim().toLowerCase();
  const projectId = $('#game-content-project-filter').value;
  const type = $('#game-content-type-filter').value;
  const folderPath = $('#game-content-folder-filter').value;
  const filtered = state.gameContent.filter(item => {
    const projectOk = !projectId || item.projectId === projectId;
    const typeOk = !type || item.type === type;
    const itemFolder = item.folderPath || gameContentFolderPath(item.type, item.subtype, item.name);
    const folderOk = !folderPath || itemFolder === folderPath;
    const project = state.projects.find(entry => entry.id === item.projectId);
    const visual = item.visual || {};
    const text = [
      item.name, item.description || '', visual.materials || '', visual.colors || '', visual.details || '',
      (item.questData?.objectives || []).join(' '), (item.questData?.prerequisites || []).join(' '), (item.questData?.rewards || []).join(' '),
      item.loreData?.summary || '', item.loreData?.content || '', (item.loreData?.relatedEntries || []).join(' '), (item.loreData?.tags || []).join(' '),
      item.dialogueData?.participants?.join(' ') || '', ...(item.dialogueData?.nodes || []).flatMap(node => [node.speaker, node.text, ...(node.choices || []).map(choice => choice.text)]),
      project?.name || '', CONTENT_LABELS[item.subtype] || item.subtype, CONTENT_LABELS[item.rarity] || item.rarity
    ].join(' ').toLowerCase();
    return projectOk && typeOk && folderOk && (!query || text.includes(query));
  });

  $('#game-content-count').textContent = filtered.length + ' de ' + state.gameContent.length + ' itens';
  $('#game-content-grid').innerHTML = filtered.map(item => {
    const project = state.projects.find(entry => entry.id === item.projectId);
    const linkedImage = state.assets.find(asset => asset.id === item.linkedImageAssetId);
    const imageVersion = linkedImage ? (linkedImage.currentVersion || linkedImage.versions?.at(-1)?.version || 1) : 0;
    const thumbnail = linkedImage
      ? '<img src="' + assetFileUrl(linkedImage.id, imageVersion) + '" alt="" loading="lazy" />'
      : '<span>' + (item.type === 'weapon' ? '⚔' : (item.type === 'character' ? '♙' : (item.type === 'enemy' ? '☠' : (item.type === 'skill' ? '✦' : (item.type === 'quest' ? '⚑' : (item.type === 'lore' ? '▤' : '◇')))))) + '</span>';
    return '<article class="content-card content-card-compact">' +
      '<button type="button" class="content-card-open" data-content-details="' + escapeHtml(item.id) + '" aria-label="Abrir detalhes de ' + escapeHtml(item.name) + '">' +
        '<div class="content-card-top">' +
          '<div class="content-symbol ' + (linkedImage ? 'content-symbol-image' : '') + '">' + thumbnail + '</div>' +
          '<div class="content-card-heading"><strong title="' + escapeHtml(item.name) + '">' + escapeHtml(item.name) + '</strong>' +
            '<span>' + escapeHtml(CONTENT_LABELS[item.subtype] || item.subtype) + ' · ' + escapeHtml(CONTENT_LABELS[item.type] || item.type) + '</span></div>' +
          '<span class="content-rarity rarity-' + escapeHtml(item.rarity) + '">' + escapeHtml(CONTENT_LABELS[item.rarity] || item.rarity) + '</span>' +
        '</div>' +
        '<div class="content-card-open-footer"><span>' + escapeHtml(project?.name || 'Projeto não encontrado') + '</span><span>Ver detalhes <b>→</b></span></div>' +
      '</button>' +
    '</article>';
  }).join('');

  $('#game-content-empty').classList.toggle('hidden', filtered.length > 0);
  $('#game-content-empty-title').textContent = state.gameContent.length ? 'Nenhum item encontrado' : 'Seu catálogo ainda está vazio';
  $('#game-content-empty-text').textContent = state.gameContent.length
    ? 'Tente ajustar a busca ou os filtros.'
    : 'Cadastre armas, armaduras, personagens, inimigos ou habilidades para começar a estruturar o conteúdo do jogo.';
}

function populateContentSubtypes(type, selected = '') {
  const subtypesByType = {
    weapon: [['sword','Espada'],['greatsword','Espadão'],['daggers','Adagas'],['bow','Arco'],['staff','Cajado'],['spear','Lança'],['axe','Machado'],['mace','Maça'],['other','Outro']],
    armor: [['helmet','Capacete'],['chest','Peitoral'],['gloves','Luvas'],['legs','Calças'],['boots','Botas'],['shield','Escudo'],['other','Outro']],
    character: [['playable','Personagem jogável'],['npc','NPC'],['companion','Companheiro'],['merchant','Comerciante'],['villager','Habitante'],['other','Outro']],
    enemy: [['beast','Fera'],['undead','Morto-vivo'],['humanoid','Humanoide'],['demon','Demônio'],['boss','Chefe'],['construct','Construto'],['other','Outro']],
    skill: [['active','Ativa'],['passive','Passiva'],['ultimate','Definitiva'],['buff','Bônus'],['debuff','Penalidade'],['heal','Cura'],['damage_over_time','Dano contínuo'],['crowd_control','Controle'],['shield','Escudo'],['mobility','Mobilidade'],['other','Outro']],
    quest: [['main','Principal'],['side','Secundária'],['daily','Diária'],['weekly','Semanal'],['bounty','Contrato'],['event','Evento'],['tutorial','Tutorial'],['other','Outra']],
    lore: [['world','Mundo'],['lore_location','Local'],['faction','Facção'],['lore_character','Personagem'],['historical_event','Evento histórico'],['artifact','Artefato'],['lore_creature','Criatura ou povo'],['legend','Lenda'],['other','Outro']]
  };
  const subtypes = subtypesByType[type] || subtypesByType.weapon;
  $('#game-content-subtype').innerHTML = subtypes.map(([value,label]) => `<option value="${value}">${label}</option>`).join('');
  if (subtypes.some(([value]) => value === selected)) $('#game-content-subtype').value = selected;
}

function updateContentTypeFields() {
  const type = $('#game-content-type').value;
  if (type !== 'dialogue') resetDialoguePreview();
  $('#weapon-stat-fields').classList.toggle('hidden', type !== 'weapon');
  $('#armor-stat-fields').classList.toggle('hidden', type !== 'armor');
  $('#character-stat-fields').classList.toggle('hidden', type !== 'character');
  $('#enemy-stat-fields').classList.toggle('hidden', type !== 'enemy');
  $('#skill-stat-fields').classList.toggle('hidden', type !== 'skill');
  $('#quest-data-fields').classList.toggle('hidden', type !== 'quest');
  $('#lore-data-fields').classList.toggle('hidden', type !== 'lore');
  $('#dialogue-data-fields').classList.toggle('hidden', type !== 'dialogue');
  $('#game-content-rarity-field').classList.toggle('hidden', ['lore', 'dialogue'].includes(type));
  $('#game-content-requirements-fields').classList.toggle('hidden', ['lore', 'dialogue'].includes(type));
  $('#game-content-model-link-field').classList.toggle('hidden', ['skill', 'quest', 'lore', 'dialogue'].includes(type));
  if (['skill', 'quest', 'lore', 'dialogue'].includes(type)) $('#game-content-model').value = '';
  $('#game-content-visual-heading').textContent = type === 'skill' ? 'Visual e identidade do efeito' : (type === 'quest' ? 'Identidade visual da missão' : (type === 'lore' ? 'Identidade visual da entrada' : (type === 'dialogue' ? 'Identidade visual da conversa' : 'Detalhes visuais')));
  populateContentSubtypes(type);
}

function normalizeDialogueEditorData(raw) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const participants = [...new Set((Array.isArray(source.participants) ? source.participants : [])
    .map(value => String(value ?? '').trim().slice(0, 80))
    .filter(Boolean))].slice(0, 12);
  const sourceNodes = Array.isArray(source.nodes) ? source.nodes.slice(0, 40) : [];
  const nodes = sourceNodes.map((node, index) => ({
    id: String(node?.id || ('fala_' + (index + 1))).trim().slice(0, 40),
    speaker: String(node?.speaker || participants[0] || 'NPC').trim().slice(0, 80),
    text: String(node?.text || '').slice(0, 4000),
    choices: (Array.isArray(node?.choices) ? node.choices : []).slice(0, 8).map(choice => ({
      text: String(choice?.text || '').trim().slice(0, 240),
      nextNodeId: choice?.nextNodeId ? String(choice.nextNodeId).trim().slice(0, 40) : null
    }))
  }));
  if (!nodes.length) {
    nodes.push({ id: 'fala_1', speaker: participants[0] || 'NPC', text: '', choices: [] });
  }
  const ids = new Set();
  nodes.forEach((node, index) => {
    if (!/^[a-z0-9_-]{1,40}$/i.test(node.id) || ids.has(node.id)) {
      node.id = 'fala_' + (index + 1);
      while (ids.has(node.id)) node.id += '_novo';
    }
    ids.add(node.id);
  });
  nodes.forEach(node => {
    node.choices = node.choices.map(choice => ({
      ...choice,
      nextNodeId: choice.nextNodeId && ids.has(choice.nextNodeId) ? choice.nextNodeId : null
    }));
  });
  nodes.forEach(node => {
    const speaker = node.speaker.trim();
    if (speaker && participants.length < 12 && !participants.some(name => name.toLocaleLowerCase('pt-BR') === speaker.toLocaleLowerCase('pt-BR'))) {
      participants.push(speaker);
    }
  });
  const requestedStart = String(source.startNodeId || '');
  return {
    startNodeId: ids.has(requestedStart) ? requestedStart : nodes[0].id,
    participants,
    nodes
  };
}

function readDialogueEditorData() {
  const participants = $('#content-dialogue-participants').value
    .split(/\r?\n/)
    .map(value => value.trim())
    .filter(Boolean);
  const nodes = $$('#content-dialogue-nodes .dialogue-node-card').map(card => ({
    id: card.dataset.nodeId,
    speaker: card.querySelector('[data-dialogue-field="speaker"]').value.trim(),
    text: card.querySelector('[data-dialogue-field="text"]').value,
    choices: [...card.querySelectorAll('.dialogue-choice-row')].map(row => ({
      text: row.querySelector('[data-dialogue-choice-field="text"]').value.trim(),
      nextNodeId: row.querySelector('[data-dialogue-choice-field="target"]').value || null
    }))
  }));
  return normalizeDialogueEditorData({
    startNodeId: $('#content-dialogue-start').value,
    participants,
    nodes
  });
}


function readDialoguePreviewData() {
  return {
    startNodeId: $('#content-dialogue-start').value,
    participants: $('#content-dialogue-participants').value
      .split(/\r?\n/)
      .map(value => value.trim())
      .filter(Boolean),
    nodes: $$('#content-dialogue-nodes .dialogue-node-card').map(card => ({
      id: card.dataset.nodeId,
      speaker: card.querySelector('[data-dialogue-field="speaker"]').value.trim(),
      text: card.querySelector('[data-dialogue-field="text"]').value,
      choices: [...card.querySelectorAll('.dialogue-choice-row')].map(row => ({
        text: row.querySelector('[data-dialogue-choice-field="text"]').value.trim(),
        nextNodeId: row.querySelector('[data-dialogue-choice-field="target"]').value || null
      }))
    }))
  };
}

function renderDialogueEditor(raw = null) {
  let source = raw;
  if (!source) {
    try { source = JSON.parse($('#content-dialogue-json').value || '{}'); }
    catch { source = {}; }
  }
  const data = normalizeDialogueEditorData(source);
  $('#content-dialogue-participants').value = data.participants.join('\n');
  $('#content-dialogue-start').innerHTML = data.nodes.map(node =>
    '<option value="' + escapeHtml(node.id) + '">' + escapeHtml(node.id) + ' · ' + escapeHtml(node.speaker || 'Sem personagem') + '</option>'
  ).join('');
  $('#content-dialogue-start').value = data.startNodeId;
  $('#content-dialogue-nodes').innerHTML = data.nodes.map((node, nodeIndex) => {
    const choices = node.choices.map((choice, choiceIndex) => {
      const options = '<option value="">Encerrar conversa</option>' + data.nodes.map(target =>
        '<option value="' + escapeHtml(target.id) + '">' + escapeHtml(target.id) + ' · ' + escapeHtml(target.speaker || 'Sem personagem') + '</option>'
      ).join('');
      return '<div class="dialogue-choice-row" data-choice-index="' + choiceIndex + '">' +
        '<label class="field-label">Texto da escolha<input data-dialogue-choice-field="text" maxlength="240" value="' + escapeHtml(choice.text) + '" placeholder="Ex.: Perguntar sobre a cidade" /></label>' +
        '<label class="field-label">Próxima fala<select data-dialogue-choice-field="target">' + options + '</select></label>' +
        '<button class="icon-button dialogue-remove-choice" type="button" data-dialogue-action="remove-choice" data-node-index="' + nodeIndex + '" data-choice-index="' + choiceIndex + '" aria-label="Remover escolha">×</button>' +
        '</div>';
    }).join('');
    const isStart = node.id === data.startNodeId;
    return '<article class="dialogue-node-card" data-node-index="' + nodeIndex + '" data-node-id="' + escapeHtml(node.id) + '">' +
      '<header class="dialogue-node-heading"><div><span class="dialogue-node-number">FALA ' + String(nodeIndex + 1).padStart(2, '0') + '</span><code>' + escapeHtml(node.id) + '</code>' +
      (isStart ? '<span class="dialogue-start-label">INÍCIO</span>' : '') + '</div>' +
      '<button class="button button-quiet dialogue-remove-node" type="button" data-dialogue-action="remove-node" data-node-index="' + nodeIndex + '"' + (data.nodes.length <= 1 ? ' disabled' : '') + '>Remover fala</button></header>' +
      '<div class="dialogue-node-fields"><label class="field-label">Personagem que fala<input data-dialogue-field="speaker" maxlength="80" value="' + escapeHtml(node.speaker) + '" placeholder="Ex.: Guarda" /></label>' +
      '<label class="field-label dialogue-node-text-field">Fala<textarea data-dialogue-field="text" rows="3" maxlength="4000" placeholder="Escreva o que este personagem diz...">' + escapeHtml(node.text) + '</textarea></label></div>' +
      '<div class="dialogue-choices-heading"><strong>Escolhas do jogador / respostas</strong><span>' + node.choices.length + ' de 8</span></div>' +
      (choices || '<p class="dialogue-empty-choices">Esta fala não oferece escolhas e termina a conversa.</p>') +
      '<button class="button button-secondary dialogue-add-choice" type="button" data-dialogue-action="add-choice" data-node-index="' + nodeIndex + '"' + (node.choices.length >= 8 ? ' disabled' : '') + '>＋ Adicionar escolha</button>' +
      '</article>';
  }).join('');
  data.nodes.forEach((node, nodeIndex) => {
    node.choices.forEach((choice, choiceIndex) => {
      const select = $('#content-dialogue-nodes').querySelector('[data-node-index="' + nodeIndex + '"] [data-choice-index="' + choiceIndex + '"] [data-dialogue-choice-field="target"]');
      if (select) select.value = choice.nextNodeId || '';
    });
  });
  updateDialogueEditorSummary(data);
  $('#content-dialogue-json').value = JSON.stringify(data, null, 2);
  renderDialogueFlowGraph(data);
  renderDialogueFlowAnalysis(source);
}


function updateDialogueEditorSummary(data) {
  const choiceCount = data.nodes.reduce((total, node) => total + node.choices.length, 0);
  const endingCount = data.nodes.reduce((total, node) => total + node.choices.filter(choice => !choice.nextNodeId).length + (node.choices.length ? 0 : 1), 0);
  $('#content-dialogue-summary').textContent = data.nodes.length + ' falas · ' + choiceCount + ' escolhas · ' + endingCount + ' finais possíveis';
}

function renderDialogueFlowAnalysis(raw) {
  const container = $('#content-dialogue-analysis');
  if (!container) return;
  const { issues, stats } = analyzeDialogueFlow(raw);
  const statusClass = stats.errorCount ? 'is-error' : (stats.warningCount ? 'is-warning' : 'is-ok');
  const statusText = stats.errorCount
    ? stats.errorCount + ' erro(s) que precisam de correção'
    : (stats.warningCount ? stats.warningCount + ' aviso(s) para revisar' : 'Nenhum problema detectado');
  const summary = stats.reachableCount + '/' + stats.nodeCount + ' falas alcançáveis · ' +
    stats.choiceCount + ' escolhas · ' + stats.endingCount + ' finais possíveis';
  const issuesMarkup = issues.slice(0, 16).map(issue => {
    const content = '<span class="dialogue-analysis-severity">' + (issue.severity === 'error' ? 'ERRO' : 'AVISO') + '</span>' +
      '<span>' + escapeHtml(issue.message) + '</span>';
    if (!issue.nodeId) return '<li class="dialogue-analysis-issue ' + issue.severity + '">' + content + '</li>';
    return '<li class="dialogue-analysis-issue ' + issue.severity + '"><button type="button" data-dialogue-analysis-node="' + escapeHtml(issue.nodeId) + '" data-dialogue-analysis-field="' + escapeHtml(issue.focusField) + '"' +
      (Number.isInteger(issue.choiceIndex) ? ' data-dialogue-analysis-choice="' + issue.choiceIndex + '"' : '') + '>' + content + '</button></li>';
  }).join('');
  const extra = issues.length > 16 ? '<p class="dialogue-analysis-more">+' + (issues.length - 16) + ' apontamento(s) adicionais.</p>' : '';
  const cycleNote = stats.cycleEdges
    ? '<span class="dialogue-analysis-cycle">' + stats.cycleEdges + ' ciclo(s) detectado(s); podem ser intencionais.</span>'
    : '';
  container.innerHTML =
    '<div class="dialogue-analysis-header ' + statusClass + '"><strong>' + escapeHtml(statusText) + '</strong><span>' + escapeHtml(summary) + '</span></div>' +
    cycleNote +
    (issuesMarkup ? '<ul class="dialogue-analysis-issues">' + issuesMarkup + '</ul>' : '<p class="dialogue-analysis-clean">O fluxo está consistente com as regras analisadas.</p>') + extra;
}

function handleDialogueAnalysisNavigation(event) {
  const button = event.target.closest('[data-dialogue-analysis-node]');
  if (!button) return;
  const nodeId = button.dataset.dialogueAnalysisNode;
  const card = $$('#content-dialogue-nodes .dialogue-node-card').find(item => item.dataset.nodeId === nodeId);
  if (!card) return;
  event.preventDefault();
  card.scrollIntoView({ behavior: 'smooth', block: 'center' });
  let target = null;
  if (button.dataset.dialogueAnalysisField === 'text') {
    target = card.querySelector('[data-dialogue-field="text"]');
  } else if (button.dataset.dialogueAnalysisField === 'speaker') {
    target = card.querySelector('[data-dialogue-field="speaker"]');
  } else if (button.dataset.dialogueAnalysisField === 'choice') {
    const choiceIndex = Number(button.dataset.dialogueAnalysisChoice);
    target = card.querySelectorAll('.dialogue-choice-row')[choiceIndex]?.querySelector('[data-dialogue-choice-field="text"]') || null;
  } else {
    target = card.querySelector('[data-dialogue-field="speaker"]');
  }
  if (target) target.focus({ preventScroll: true });
  card.classList.add('dialogue-node-card-highlight');
  window.setTimeout(() => card.classList.remove('dialogue-node-card-highlight'), 1500);
}


function resetDialoguePreview() {
  dialoguePreviewState = null;
  const panel = $('#content-dialogue-preview');
  if (panel) {
    panel.classList.add('hidden');
    panel.innerHTML = '';
  }
}

function renderDialoguePreview() {
  const panel = $('#content-dialogue-preview');
  if (!panel || !dialoguePreviewState) return;
  const preview = dialoguePreviewState;
  const nodes = preview.dialogue.nodes || [];
  const node = nodes.find(item => item.id === preview.currentNodeId);
  if (!node) {
    panel.innerHTML = '<div class="dialogue-preview-error">A fala atual não existe mais. Reinicie a prévia para carregar o fluxo atual.</div>';
    return;
  }
  const nodeIndex = nodes.findIndex(item => item.id === node.id);
  const routeLabel = preview.route.slice(-6).map(id => escapeHtml(id)).join(' → ');
  const choices = Array.isArray(node.choices) ? node.choices : [];
  const choicesMarkup = !preview.ended
    ? '<div class="dialogue-preview-choices"><strong>Escolha uma resposta</strong>' +
      choices.map((choice, index) =>
        '<button type="button" class="dialogue-preview-choice" data-dialogue-preview-choice="' + index + '">' +
        '<span>' + String(index + 1).padStart(2, '0') + '</span><strong>' + escapeHtml(choice.text) + '</strong><span class="dialogue-preview-choice-arrow">→</span></button>'
      ).join('') + '</div>'
    : '<div class="dialogue-preview-ending"><strong>Fim da conversa</strong><p>' + escapeHtml(preview.endReason || 'Esta conversa chegou ao fim.') + '</p></div>';

  panel.innerHTML =
    '<header class="dialogue-preview-header"><div><span class="dialogue-preview-eyebrow">SIMULAÇÃO LOCAL · NÃO SALVA</span><strong>Prévia da conversa</strong></div>' +
    '<button type="button" class="button button-quiet" data-dialogue-preview-action="close">Fechar teste</button></header>' +
    '<div class="dialogue-preview-progress"><span>Passo ' + preview.steps + '</span><span>Fala ' + (nodeIndex + 1) + ' de ' + nodes.length + '</span></div>' +
    '<div class="dialogue-preview-scene" aria-live="polite"><div class="dialogue-preview-avatar" aria-hidden="true">' + escapeHtml((node.speaker || '?').slice(0, 1).toLocaleUpperCase('pt-BR')) + '</div>' +
    '<div class="dialogue-preview-line"><strong>' + escapeHtml(node.speaker) + '</strong><p>' + escapeHtml(node.text) + '</p></div></div>' +
    choicesMarkup +
    '<footer class="dialogue-preview-footer"><div><button type="button" class="button button-secondary" data-dialogue-preview-action="back"' +
    (preview.history.length ? '' : ' disabled') + '>← Voltar</button><button type="button" class="button button-secondary" data-dialogue-preview-action="restart">↻ Reiniciar</button></div>' +
    '<span>O teste usa uma cópia dos dados atuais. Reinicie para carregar edições recentes.</span></footer>' +
    '<div class="dialogue-preview-route"><span>CAMINHO PERCORRIDO</span><code>' + routeLabel + '</code></div>';
}

function startDialoguePreview() {
  const data = readDialoguePreviewData();
  const analysis = analyzeDialogueFlow(data);
  const panel = $('#content-dialogue-preview');
  dialoguePreviewState = null;
  panel.classList.remove('hidden');

  if (!analysis.ok) {
    const errors = analysis.issues.filter(issue => issue.severity === 'error');
    panel.innerHTML =
      '<div class="dialogue-preview-error"><strong>Não foi possível iniciar a prévia.</strong>' +
      '<p>Corrija os ' + errors.length + ' erro(s) indicados pela análise do fluxo e tente novamente.</p>' +
      '<ul>' + errors.slice(0, 8).map(issue => '<li>' + escapeHtml(issue.message) + '</li>').join('') + '</ul></div>';
  } else {
    dialoguePreviewState = createDialoguePreview(data);
    if (!dialoguePreviewState) {
      panel.innerHTML = '<div class="dialogue-preview-error">Não encontrei uma fala inicial válida para começar a conversa.</div>';
    } else {
      renderDialoguePreview();
    }
  }
  panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  if (dialoguePreviewState?.ended) panel.querySelector('[data-dialogue-preview-action="restart"]')?.focus();
  else panel.querySelector('.dialogue-preview-choice')?.focus();
}

function handleDialoguePreviewAction(event) {
  const choiceButton = event.target.closest('[data-dialogue-preview-choice]');
  if (choiceButton) {
    if (!dialoguePreviewState) return;
    const choiceIndex = Number(choiceButton.dataset.dialoguePreviewChoice);
    dialoguePreviewState = chooseDialoguePreview(dialoguePreviewState, choiceIndex);
    renderDialoguePreview();
    $('#content-dialogue-preview .dialogue-preview-choice')?.focus();
    if (dialoguePreviewState?.ended) $('#content-dialogue-preview [data-dialogue-preview-action="back"]')?.focus();
    return;
  }

  const button = event.target.closest('[data-dialogue-preview-action]');
  if (!button) return;
  const action = button.dataset.dialoguePreviewAction;
  if (action === 'close') {
    resetDialoguePreview();
    $('#content-dialogue-preview-start').focus();
    return;
  }
  if (action === 'restart') {
    startDialoguePreview();
    return;
  }
  if (action === 'back' && dialoguePreviewState) {
    dialoguePreviewState = stepBackDialoguePreview(dialoguePreviewState);
    renderDialoguePreview();
    $('#content-dialogue-preview .dialogue-preview-choice')?.focus();
  }
}

function truncateDialogueFlowText(value, limit = 48) {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  if (!text) return 'Sem texto informado';
  return text.length > limit ? text.slice(0, limit - 1) + '…' : text;
}

function renderDialogueFlowGraph(raw) {
  const container = $('#content-dialogue-flow');
  if (!container) return;
  const data = normalizeDialogueEditorData(raw);
  const nodes = data.nodes;
  const nodeWidth = 312;
  const nodeHeight = 130;
  const left = 28;
  const top = 38;
  const rowStep = 172;
  const railStart = left + nodeWidth + 54;
  const railGap = 42;
  const maxChoices = Math.max(1, ...nodes.map(node => node.choices.length));
  const width = Math.max(570, railStart + (maxChoices * railGap) + 118);
  const height = top * 2 + ((nodes.length - 1) * rowStep) + nodeHeight;
  const edges = [];

  nodes.forEach((node, nodeIndex) => {
    const y = top + (nodeIndex * rowStep);
    node.choices.forEach((choice, choiceIndex) => {
      const startX = left + nodeWidth;
      const startY = y + 31 + (choiceIndex * 11);
      const railX = railStart + (choiceIndex * railGap);
      const targetIndex = choice.nextNodeId ? nodes.findIndex(item => item.id === choice.nextNodeId) : -1;
      const label = escapeHtml(truncateDialogueFlowText(choice.text, 20));
      if (targetIndex >= 0) {
        const targetY = top + (targetIndex * rowStep) + (nodeHeight / 2);
        let path;
        if (targetIndex === nodeIndex) {
          path = 'M ' + startX + ' ' + startY +
            ' C ' + (startX + 28) + ' ' + startY + ', ' + railX + ' ' + startY + ', ' + railX + ' ' + startY +
            ' L ' + railX + ' ' + (y - 20) +
            ' C ' + railX + ' ' + (y - 34) + ', ' + (left + nodeWidth + 18) + ' ' + (y - 34) + ', ' + (left + nodeWidth + 8) + ' ' + (y - 20) +
            ' L ' + (left - 12) + ' ' + (y - 20) +
            ' Q ' + (left - 22) + ' ' + (y - 20) + ', ' + (left - 22) + ' ' + (y - 8) +
            ' L ' + (left - 22) + ' ' + targetY +
            ' L ' + left + ' ' + targetY;
        } else {
          path = 'M ' + startX + ' ' + startY +
            ' C ' + (startX + 28) + ' ' + startY + ', ' + (railX - 16) + ' ' + startY + ', ' + railX + ' ' + startY +
            ' L ' + railX + ' ' + targetY +
            ' C ' + railX + ' ' + targetY + ', ' + (left + nodeWidth + 28) + ' ' + targetY + ', ' + left + ' ' + targetY;
        }
        edges.push(
          '<path class="dialogue-flow-edge" d="' + path + '" marker-end="url(#dialogue-flow-arrow)"></path>' +
          '<text class="dialogue-flow-edge-label" x="' + (startX + 10) + '" y="' + (startY - 6) + '">' + label + '</text>'
        );
      } else {
        const endX = railX + 28;
        const path = 'M ' + startX + ' ' + startY +
          ' C ' + (startX + 28) + ' ' + startY + ', ' + (railX - 16) + ' ' + startY + ', ' + railX + ' ' + startY +
          ' L ' + endX + ' ' + startY;
        edges.push(
          '<path class="dialogue-flow-edge dialogue-flow-edge-end" d="' + path + '"></path>' +
          '<text class="dialogue-flow-edge-label" x="' + (startX + 10) + '" y="' + (startY - 6) + '">' + label + '</text>' +
          '<circle class="dialogue-flow-end-dot" cx="' + endX + '" cy="' + startY + '" r="4"></circle>' +
          '<text class="dialogue-flow-end-label" x="' + (endX + 9) + '" y="' + (startY + 4) + '">FIM</text>'
        );
      }
    });
  });

  const nodeMarkup = nodes.map((node, index) => {
    const y = top + (index * rowStep);
    const startLabel = node.id === data.startNodeId ? ' · INÍCIO' : '';
    const excerpt = truncateDialogueFlowText(node.text, 44);
    const speaker = truncateDialogueFlowText(node.speaker, 32);
    const choiceLabel = node.choices.length
      ? node.choices.length + (node.choices.length === 1 ? ' escolha' : ' escolhas')
      : 'Sem escolhas · encerra';
    return '<g class="dialogue-flow-node' + (node.id === data.startNodeId ? ' is-start' : '') +
      '" data-dialogue-flow-node="' + escapeHtml(node.id) + '" tabindex="0" role="button" aria-label="Ir para a fala ' + escapeHtml(node.id) + ', personagem ' + escapeHtml(node.speaker) + '">' +
      '<rect x="' + left + '" y="' + y + '" width="' + nodeWidth + '" height="' + nodeHeight + '" rx="11"></rect>' +
      '<text class="dialogue-flow-kicker" x="' + (left + 15) + '" y="' + (y + 22) + '">FALA ' + String(index + 1).padStart(2, '0') + escapeHtml(startLabel) + '</text>' +
      '<text class="dialogue-flow-id" x="' + (left + nodeWidth - 14) + '" y="' + (y + 22) + '" text-anchor="end">' + escapeHtml(node.id) + '</text>' +
      '<text class="dialogue-flow-speaker" x="' + (left + 15) + '" y="' + (y + 52) + '">' + escapeHtml(speaker) + '</text>' +
      '<text class="dialogue-flow-copy" x="' + (left + 15) + '" y="' + (y + 78) + '">' + escapeHtml(excerpt) + '</text>' +
      '<text class="dialogue-flow-meta" x="' + (left + 15) + '" y="' + (y + 109) + '">' + escapeHtml(choiceLabel) + '</text>' +
      '</g>';
  }).join('');

  container.innerHTML =
    '<svg class="dialogue-flow-svg" xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height +
    '" viewBox="0 0 ' + width + ' ' + height + '" role="group" aria-label="Mapa das falas e ramificações do diálogo">' +
    '<defs><marker id="dialogue-flow-arrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto" markerUnits="strokeWidth"><path d="M0,0 L0,6 L6,3 z"></path></marker></defs>' +
    '<g class="dialogue-flow-edges">' + edges.join('') + '</g>' +
    '<g class="dialogue-flow-nodes">' + nodeMarkup + '</g></svg>';
}

function updateDialogueFlowFromEditor(event) {
  if (!event.target.matches(
    '#content-dialogue-participants, #content-dialogue-start, [data-dialogue-field], [data-dialogue-choice-field]'
  )) return;
  const data = readDialogueEditorData();
  updateDialogueEditorSummary(data);
  $('#content-dialogue-json').value = JSON.stringify(data, null, 2);
  renderDialogueFlowGraph(data);
  renderDialogueFlowAnalysis(data);
}

function handleDialogueFlowNavigation(event) {
  if (event.type === 'keydown' && !['Enter', ' '].includes(event.key)) return;
  const node = event.target.closest('[data-dialogue-flow-node]');
  if (!node) return;
  event.preventDefault();
  const nodeId = node.dataset.dialogueFlowNode;
  const card = $$('#content-dialogue-nodes .dialogue-node-card').find(item => item.dataset.nodeId === nodeId);
  if (!card) return;
  card.scrollIntoView({ behavior: 'smooth', block: 'center' });
  const focusTarget = card.querySelector('[data-dialogue-field="speaker"]');
  if (focusTarget) focusTarget.focus({ preventScroll: true });
  card.classList.add('dialogue-node-card-highlight');
  window.setTimeout(() => card.classList.remove('dialogue-node-card-highlight'), 1500);
}

function handleDialogueEditorAction(event) {
  const button = event.target.closest('[data-dialogue-action]');
  if (!button || button.disabled) return;
  event.preventDefault();
  const data = readDialogueEditorData();
  const action = button.dataset.dialogueAction;
  const nodeIndex = Number(button.dataset.nodeIndex);
  if (action === 'add-node') {
    if (data.nodes.length >= 40) return toast('O diálogo já atingiu o limite de 40 falas.', 'error');
    let idNumber = 1;
    while (data.nodes.some(node => node.id === 'fala_' + idNumber)) idNumber += 1;
    data.nodes.push({ id: 'fala_' + idNumber, speaker: data.participants[0] || 'NPC', text: '', choices: [] });
  } else if (action === 'remove-node') {
    if (data.nodes.length <= 1 || !data.nodes[nodeIndex]) return;
    const removedId = data.nodes[nodeIndex].id;
    data.nodes.splice(nodeIndex, 1);
    data.nodes.forEach(node => {
      node.choices.forEach(choice => {
        if (choice.nextNodeId === removedId) choice.nextNodeId = null;
      });
    });
    if (data.startNodeId === removedId) data.startNodeId = data.nodes[0].id;
  } else if (action === 'add-choice') {
    const node = data.nodes[nodeIndex];
    if (!node || node.choices.length >= 8) return toast('Cada fala pode ter no máximo 8 escolhas.', 'error');
    node.choices.push({ text: '', nextNodeId: null });
  } else if (action === 'remove-choice') {
    const node = data.nodes[nodeIndex];
    const choiceIndex = Number(button.dataset.choiceIndex);
    if (!node || !node.choices[choiceIndex]) return;
    node.choices.splice(choiceIndex, 1);
  } else {
    return;
  }
  renderDialogueEditor(data);
}

function populateReferenceGenerationItemSelect() {
  const select = $('#game-content-image-item');
  const previous = select.value;
  select.innerHTML = '<option value="">Escolha um item salvo</option>' + state.gameContent.map(item => {
    const project = state.projects.find(entry => entry.id === item.projectId);
    const label = (project?.name ? project.name + ' · ' : '') + item.name;
    return '<option value="' + escapeHtml(item.id) + '">' + escapeHtml(label) + '</option>';
  }).join('');
  select.value = state.gameContent.some(item => item.id === previous)
    ? previous
    : (state.gameContent[0]?.id || '');
}

async function loadGameContent() {
  const result = await api('/api/game-content');
  state.gameContent = result.items;
  populateGameContentFolderFilter();
  populateReferenceGenerationItemSelect();
  updateAssistantContextStatus();
  renderGameContent();
  renderAssets();
}

function startContentAiSession() {
  let token = '';
  try {
    token = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);
  } catch {
    token = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);
  }
  state.contentAiSessionKey = 'content-suggestion:' + token;
  return state.contentAiSessionKey;
}

function openGameContentModal(itemId = null) {
  if (!state.projects.length) {
    toast('Crie um projeto antes de cadastrar conteúdo do jogo.', 'error');
    openProjectModal();
    return;
  }
  populateProjectSelects();
  const item = state.gameContent.find(entry => entry.id === itemId);
  resetDialoguePreview();
  state.editingContentId = item?.id || null;
  $('#game-content-modal-title').textContent = item ? 'Editar item' : 'Novo item';
  startContentAiSession();
  $('#game-content-ai-panel').open = false;
  $('#game-content-ai-prompt').value = '';
  clearContentSuggestion('Descreva o item para receber uma sugestão revisável.');
  $('#game-content-project').value = item?.projectId || state.projects[0].id;
  populateContentModelSelect($('#game-content-project').value, item?.linkedAssetId || '');
  populateContentImageSelect($('#game-content-project').value, item?.linkedImageAssetId || '');
  $('#game-content-type').value = item?.type || 'weapon';
  populateContentSubtypes(item?.type || 'weapon', item?.subtype || '');
  $('#game-content-name').value = item?.name || '';
  $('#game-content-rarity').value = item?.rarity || 'common';
  $('#game-content-description').value = item?.description || '';
  const visual = item?.visual || {};
  $('#game-content-visual-materials').value = visual.materials || '';
  $('#game-content-visual-colors').value = visual.colors || '';
  $('#game-content-visual-details').value = visual.details || '';
  const requirements = item?.requirements || {};
  $('#game-content-requirement-level').value = requirements.level ?? '';
  $('#game-content-requirement-strength').value = requirements.strength ?? '';
  $('#game-content-requirement-dexterity').value = requirements.dexterity ?? '';
  $('#game-content-requirement-intelligence').value = requirements.intelligence ?? '';
  $('#game-content-image-upload-status').textContent = item?.linkedImageAssetId
    ? 'Imagem de referência já associada. Você pode substituí-la enviando outra.'
    : 'Nenhuma imagem associada. Escolha um arquivo abaixo para enviar.';
  updateGameContentFolderPreview();
  const stats = item?.stats || {};
  $('#content-damage').value = stats.damage ?? 0;
  $('#content-attack-speed').value = stats.attackSpeed ?? 1;
  $('#content-range').value = stats.range ?? 1;
  $('#content-weapon-weight').value = stats.weight ?? 0;
  $('#content-critical').value = stats.criticalChance ?? 0;
  $('#content-defense').value = stats.defense ?? 0;
  $('#content-armor-weight').value = stats.weight ?? 0;
  $('#content-physical-resistance').value = stats.physicalResistance ?? 0;
  $('#content-magic-resistance').value = stats.magicResistance ?? 0;
  $('#content-character-health').value = stats.health ?? 100;
  $('#content-character-stamina').value = stats.stamina ?? 100;
  $('#content-character-strength').value = stats.strength ?? 10;
  $('#content-character-dexterity').value = stats.dexterity ?? 10;
  $('#content-character-intelligence').value = stats.intelligence ?? 10;
  $('#content-character-defense').value = stats.defense ?? 0;
  $('#content-character-speed').value = stats.movementSpeed ?? 1;
  $('#content-enemy-health').value = stats.enemyHealth ?? 100;
  $('#content-enemy-damage').value = stats.enemyDamage ?? 10;
  $('#content-enemy-attack-speed').value = stats.enemyAttackSpeed ?? 1;
  $('#content-enemy-defense').value = stats.enemyDefense ?? 0;
  $('#content-enemy-speed').value = stats.enemyMovementSpeed ?? 1;
  $('#content-enemy-detection-range').value = stats.detectionRange ?? 1000;
  $('#content-enemy-attack-range').value = stats.attackRange ?? 150;
  $('#content-enemy-xp').value = stats.xpReward ?? 0;
  $('#content-skill-power').value = stats.power ?? 0;
  $('#content-skill-resource-cost').value = stats.resourceCost ?? 0;
  $('#content-skill-cooldown').value = stats.cooldown ?? 0;
  $('#content-skill-duration').value = stats.duration ?? 0;
  $('#content-skill-range').value = stats.range ?? 0;
  $('#content-skill-area-radius').value = stats.areaRadius ?? 0;
  $('#content-skill-cast-time').value = stats.castTime ?? 0;
  $('#content-skill-tick-interval').value = stats.tickInterval ?? 0;
  $('#content-skill-max-stacks').value = stats.maxStacks ?? 1;
  const questData = item?.questData || {};
  $('#content-quest-objectives').value = (questData.objectives || []).join('\n');
  $('#content-quest-prerequisites').value = (questData.prerequisites || []).join('\n');
  $('#content-quest-rewards').value = (questData.rewards || []).join('\n');
  $('#content-quest-recommended-level').value = questData.recommendedLevel ?? 1;
  $('#content-quest-experience-reward').value = questData.experienceReward ?? 0;
  $('#content-quest-currency-reward').value = questData.currencyReward ?? 0;
  $('#content-quest-repeatable').checked = questData.repeatable === true;
  const loreData = item?.loreData || {};
  $('#content-lore-summary').value = loreData.summary || '';
  $('#content-lore-content').value = loreData.content || '';
  $('#content-lore-related').value = (loreData.relatedEntries || []).join('\\n');
  $('#content-lore-tags').value = (loreData.tags || []).join('\\n');
  const dialogueData = item?.dialogueData || { startNodeId: 'fala_1', participants: ['NPC'], nodes: [{ id: 'fala_1', speaker: 'NPC', text: '', choices: [] }] };
  $('#content-dialogue-json').value = JSON.stringify(dialogueData, null, 2);
  updateContentTypeFields();
  renderDialogueEditor(dialogueData);
  populateContentSubtypes(item?.type || 'weapon', item?.subtype || '');
  $('#game-content-modal').showModal();
}


function clearContentSuggestion(message = '') {
  state.contentGenerationRequestId += 1;
  state.contentGenerationBusy = false;
  const generateButton = $('#game-content-ai-generate');
  const randomButton = $('#game-content-ai-random');
  if (generateButton) {
    generateButton.disabled = false;
    generateButton.textContent = 'Gerar sugestão';
  }
  if (randomButton) {
    randomButton.disabled = false;
    randomButton.textContent = 'Gerar ideia aleatória';
  }
  state.contentSuggestion = null;
  $('#game-content-ai-preview').classList.add('hidden');
  $('#game-content-ai-preview').innerHTML = '';
  $('#game-content-ai-apply').classList.add('hidden');
  if (message) $('#game-content-ai-status').textContent = message;
}

function extractSuggestionJson(answer) {
  const fence = String.fromCharCode(96).repeat(3);
  const source = String(answer || '').replace(/<think>[\s\S]*?<\/think>/gi, '').replaceAll(fence + 'json', '').replaceAll(fence, '').trim();
  const first = source.indexOf('{');
  const last = source.lastIndexOf('}');
  if (first < 0 || last <= first) throw new Error('A IA não retornou uma ficha em JSON. Tente uma descrição mais simples.');
  try {
    const parsed = JSON.parse(source.slice(first, last + 1));
    return parsed.item && typeof parsed.item === 'object' ? parsed.item : parsed;
  } catch {
    throw new Error('A resposta da IA não pôde ser interpretada. Gere outra sugestão ou simplifique a descrição.');
  }
}

function normalizeContentSuggestion(raw, type, subtype) {
  const txt = (value, max) => String(value ?? '').trim().slice(0, max);
  const num = (value, fallback, max) => {
    if (value === null || value === undefined || value === '') return fallback;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? Math.min(max, Math.max(0, parsed)) : fallback;
  };
  const req = (value) => {
    if (value === null || value === undefined || value === '') return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? Math.min(9999, Math.max(0, Math.round(parsed))) : null;
  };
  const rarityValues = ['common', 'uncommon', 'rare', 'epic', 'legendary'];
  const rarity = txt(raw.rarity, 20).toLowerCase();
  const stats = raw.stats && typeof raw.stats === 'object' ? raw.stats : {};
  const rawQuestData = raw.questData && typeof raw.questData === 'object' ? raw.questData : {};
  const rawLoreData = raw.loreData && typeof raw.loreData === 'object' ? raw.loreData : {};
  const rawDialogueData = raw.dialogueData && typeof raw.dialogueData === 'object' ? raw.dialogueData : {};
  const questLines = value => (Array.isArray(value) ? value : String(value ?? '').split(/\r?\n/)).slice(0, 20).map(line => txt(line, 180)).filter(Boolean);
  const loreLines = (value, maxLength) => (Array.isArray(value) ? value : String(value ?? '').split(/\r?\n/)).slice(0, 20).map(line => txt(line, maxLength)).filter(Boolean);
  const visual = raw.visual && typeof raw.visual === 'object' ? raw.visual : {};
  const requirements = raw.requirements && typeof raw.requirements === 'object' ? raw.requirements : {};
  const name = txt(raw.name, 120);
  if (!name) throw new Error('A sugestão não trouxe um nome válido.');
  return {
    type, subtype, name,
    rarity: rarityValues.includes(rarity) ? rarity : 'common',
    description: txt(raw.description, 500),
    visual: { materials: txt(visual.materials, 180), colors: txt(visual.colors, 180), details: txt(visual.details, 700) },
    requirements: { level: req(requirements.level), strength: req(requirements.strength), dexterity: req(requirements.dexterity), intelligence: req(requirements.intelligence) },
    questData: type === 'quest' ? {
      objectives: questLines(rawQuestData.objectives), prerequisites: questLines(rawQuestData.prerequisites), rewards: questLines(rawQuestData.rewards),
      recommendedLevel: Math.round(num(rawQuestData.recommendedLevel, 1, 9999)), experienceReward: Math.round(num(rawQuestData.experienceReward, 0, 10000000)),
      currencyReward: Math.round(num(rawQuestData.currencyReward, 0, 10000000)), repeatable: rawQuestData.repeatable === true
    } : null,
    loreData: type === 'lore' ? {
      summary: txt(rawLoreData.summary, 500), content: txt(rawLoreData.content, 6000),
      relatedEntries: loreLines(rawLoreData.relatedEntries, 140), tags: loreLines(rawLoreData.tags, 40)
    } : null,
    dialogueData: type === 'dialogue' ? {
      startNodeId: txt(rawDialogueData.startNodeId, 40),
      participants: (Array.isArray(rawDialogueData.participants) ? rawDialogueData.participants : []).slice(0, 12).map(value => txt(value, 80)).filter(Boolean),
      nodes: (Array.isArray(rawDialogueData.nodes) ? rawDialogueData.nodes : []).slice(0, 40).map(node => ({ id: txt(node?.id, 40), speaker: txt(node?.speaker, 80), text: txt(node?.text, 4000), choices: (Array.isArray(node?.choices) ? node.choices : []).slice(0, 8).map(choice => ({ text: txt(choice?.text, 240), nextNodeId: choice?.nextNodeId ? txt(choice.nextNodeId, 40) : null })) }))
    } : null,
    stats: ['quest', 'lore', 'dialogue'].includes(type) ? {} : type === 'weapon'
      ? { damage: num(stats.damage, 0, 100000), attackSpeed: num(stats.attackSpeed, 1, 100), range: num(stats.range, 1, 100000), weight: num(stats.weight, 0, 100000), criticalChance: num(stats.criticalChance, 0, 100) }
      : type === 'character'
        ? { health: num(stats.health, 100, 100000), stamina: num(stats.stamina, 100, 100000), strength: num(stats.strength, 10, 9999), dexterity: num(stats.dexterity, 0, 9999), intelligence: num(stats.intelligence, 10, 9999), defense: num(stats.defense, 0, 100000), movementSpeed: num(stats.movementSpeed, 1, 100) }
        : type === 'skill'
          ? { power: num(stats.power, 0, 100000), resourceCost: num(stats.resourceCost, 0, 100000), cooldown: num(stats.cooldown, 0, 86400), duration: num(stats.duration, 0, 86400), range: num(stats.range, 0, 100000), areaRadius: num(stats.areaRadius, 0, 100000), castTime: num(stats.castTime, 0, 3600), tickInterval: num(stats.tickInterval, 0, 3600), maxStacks: num(stats.maxStacks, 1, 1000) }
        : type === 'enemy'
          ? { enemyHealth: num(stats.enemyHealth, 100, 100000), enemyDamage: num(stats.enemyDamage, 10, 100000), enemyAttackSpeed: num(stats.enemyAttackSpeed, 1, 100), enemyDefense: num(stats.enemyDefense, 0, 100000), enemyMovementSpeed: num(stats.enemyMovementSpeed, 1, 100), detectionRange: num(stats.detectionRange, 1000, 100000), attackRange: num(stats.attackRange, 150, 100000), xpReward: num(stats.xpReward, 0, 10000000) }
          : { defense: num(stats.defense, 0, 100000), weight: num(stats.weight, 0, 100000), physicalResistance: num(stats.physicalResistance, 0, 100), magicResistance: num(stats.magicResistance, 0, 100) }
  };
}

function renderContentSuggestion(item) {
  const rarities = { common: 'Comum', uncommon: 'Incomum', rare: 'Raro', epic: 'Épico', legendary: 'Lendário' };
  const stats = ['quest', 'lore', 'dialogue'].includes(item.type) ? [] : item.type === 'weapon'
    ? [['Dano', item.stats.damage], ['Velocidade', item.stats.attackSpeed], ['Alcance', item.stats.range], ['Peso', item.stats.weight], ['Chance crítica', item.stats.criticalChance + '%']]
    : item.type === 'character'
      ? [['Vida máxima', item.stats.health], ['Stamina máxima', item.stats.stamina], ['Força', item.stats.strength], ['Destreza', item.stats.dexterity], ['Inteligência', item.stats.intelligence], ['Defesa', item.stats.defense], ['Velocidade', item.stats.movementSpeed]]
      : item.type === 'enemy'
        ? [['Vida', item.stats.enemyHealth], ['Dano', item.stats.enemyDamage], ['Velocidade de ataque', item.stats.enemyAttackSpeed], ['Defesa', item.stats.enemyDefense], ['Velocidade', item.stats.enemyMovementSpeed], ['Detecção', item.stats.detectionRange], ['Alcance de ataque', item.stats.attackRange], ['XP', item.stats.xpReward]]
        : item.type === 'skill'
          ? [['Potência', item.stats.power], ['Custo', item.stats.resourceCost], ['Recarga (s)', item.stats.cooldown], ['Duração (s)', item.stats.duration], ['Alcance', item.stats.range], ['Raio da área', item.stats.areaRadius], ['Conjuração (s)', item.stats.castTime], ['Intervalo (s)', item.stats.tickInterval], ['Acúmulos', item.stats.maxStacks]]
          : [['Defesa', item.stats.defense], ['Peso', item.stats.weight], ['Resist. física', item.stats.physicalResistance + '%'], ['Resist. mágica', item.stats.magicResistance + '%']];
  const visual = [['Materiais', item.visual.materials], ['Cores', item.visual.colors], ['Aparência', item.visual.details]].filter(row => row[1]);
  const reqs = [['Nível', item.requirements.level], ['Força', item.requirements.strength], ['Destreza', item.requirements.dexterity], ['Inteligência', item.requirements.intelligence]].filter(row => row[1] !== null);
  const esc = value => escapeHtml(value || '—');
  const visualHtml = visual.length ? visual.map(row => '<p><b>' + row[0] + ':</b> ' + esc(row[1]) + '</p>').join('') : '<p>Sem detalhes visuais sugeridos.</p>';
  const statHtml = stats.map(row => '<span><small>' + row[0] + '</small><b>' + escapeHtml(formatGameNumber(row[1])) + '</b></span>').join('');
  const reqHtml = reqs.length ? reqs.map(row => row[0] + ': ' + row[1]).join(' · ') : 'Sem requisitos sugeridos.';
  const subtype = CONTENT_LABELS[item.subtype] || item.subtype;
  const questData = item.questData || {};
  const loreData = item.loreData || {};
  const questList = (label, values) => values?.length ? '<p><b>' + label + ':</b> ' + values.map(esc).join(' · ') + '</p>' : '';
  const questMarkup = item.type === 'quest' ? '<div class="content-ai-preview-section"><strong>Estrutura da missão</strong><p>Nível recomendado: ' + esc(questData.recommendedLevel) + ' · XP: ' + esc(questData.experienceReward) + ' · Moedas: ' + esc(questData.currencyReward) + ' · ' + (questData.repeatable ? 'Repetível' : 'Não repetível') + '</p>' + questList('Objetivos', questData.objectives) + questList('Pré-requisitos', questData.prerequisites) + questList('Recompensas', questData.rewards) + '</div>' : '';
  const loreMarkup = item.type === 'lore' ? '<div class="content-ai-preview-section"><strong>Registro de lore</strong><p>' + esc(loreData.summary) + '</p>' + (loreData.content ? '<p style="white-space:pre-wrap;overflow-wrap:anywhere">' + esc(loreData.content) + '</p>' : '') + questList('Referências relacionadas', loreData.relatedEntries) + questList('Etiquetas', loreData.tags) + '</div>' : '';
  const dialogueData = item.dialogueData || {};
  const dialogueMarkup = item.type === 'dialogue' ? '<div class="content-ai-preview-section"><strong>Fluxo de diálogo</strong><p>Nó inicial: ' + esc(dialogueData.startNodeId) + ' · Participantes: ' + (dialogueData.participants || []).map(esc).join(', ') + '</p>' + (dialogueData.nodes || []).map(node => '<p><b>' + esc(node.id) + ' · ' + esc(node.speaker) + ':</b> ' + esc(node.text) + (node.choices?.length ? '<br>Escolhas: ' + node.choices.map(choice => esc(choice.text) + ' → ' + esc(choice.nextNodeId || 'Final')).join(' · ') : ' · Final') + '</p>').join('') + '</div>' : '';
  $('#game-content-ai-preview').innerHTML =
    '<div class="content-ai-preview-heading"><strong>Prévia da sugestão</strong><span>Não foi salva</span></div>' +
    '<h3>' + esc(item.name) + '</h3><div class="content-ai-preview-meta">' + esc(subtype) + ' · ' + esc(rarities[item.rarity]) + '</div>' +
    '<p class="content-ai-preview-description">' + esc(item.description || 'Sem descrição sugerida.') + '</p>' +
    '<div class="content-ai-preview-section"><strong>Detalhes visuais</strong>' + visualHtml + '</div>' +
    (stats.length ? '<div class="content-ai-preview-section"><strong>Atributos sugeridos</strong><div class="content-ai-value-grid">' + statHtml + '</div></div>' : '') +
    questMarkup + loreMarkup + dialogueMarkup +
    (['lore', 'dialogue'].includes(item.type) ? '' : '<div class="content-ai-preview-section"><strong>Requisitos</strong><p>' + escapeHtml(reqHtml) + '</p></div>') +
    '<p class="content-ai-disclaimer">Números iniciais: revise o equilíbrio conforme as regras do seu jogo.</p>';
  $('#game-content-ai-preview').classList.remove('hidden');
  $('#game-content-ai-apply').classList.remove('hidden');
}

async function generateGameContentSuggestion(mode = 'description') {
  if (state.contentGenerationBusy) return;
  const description = $('#game-content-ai-prompt').value.trim();
  const randomMode = mode === 'random';
  if (!randomMode && !description) {
    toast('Descreva o item que deseja criar primeiro.', 'error');
    $('#game-content-ai-prompt').focus();
    return;
  }
  if (!state.aiConnected || !state.aiModelAvailable || !state.aiReady) {
    await refreshAiStatus();
    if (!state.aiConnected || !state.aiModelAvailable || !state.aiReady) {
      $('#game-content-ai-status').textContent = 'O ATLAS ou o modelo local ainda não está pronto.';
      toast('Verifique se o ATLAS e o modelo local estão disponíveis.', 'error');
      return;
    }
  }

  const type = $('#game-content-type').value;
  const subtype = $('#game-content-subtype').value;
  const project = state.projects.find(entry => entry.id === $('#game-content-project').value);
  const names = state.gameContent.filter(entry => entry.projectId === $('#game-content-project').value).slice(0, 12).map(entry => entry.name);
  const schema = type === 'dialogue'
    ? '{"name":"...","rarity":"common","description":"...","visual":{"materials":"","colors":"","details":""},"requirements":{"level":null,"strength":null,"dexterity":null,"intelligence":null},"stats":{},"dialogueData":{"startNodeId":"inicio","participants":["NPC","Jogador"],"nodes":[{"id":"inicio","speaker":"NPC","text":"...","choices":[{"text":"...","nextNodeId":"fim"}]},{"id":"fim","speaker":"NPC","text":"...","choices":[]}]}}'
    : type === 'lore'
    ? '{"name":"...","rarity":"common","description":"...","visual":{"materials":"","colors":"...","details":"..."},"requirements":{"level":null,"strength":null,"dexterity":null,"intelligence":null},"stats":{},"loreData":{"summary":"...","content":"...","relatedEntries":["..."],"tags":["..."]}}'
    : type === 'weapon'
    ? '{"name":"...","rarity":"common|uncommon|rare|epic|legendary","description":"...","visual":{"materials":"...","colors":"...","details":"..."},"requirements":{"level":null,"strength":null,"dexterity":null,"intelligence":null},"stats":{"damage":0,"attackSpeed":1,"range":1,"weight":0,"criticalChance":0}}'
    : type === 'enemy'
       ? '{"name":"...","rarity":"common|uncommon|rare|epic|legendary","description":"...","visual":{"materials":"...","colors":"...","details":"..."},"requirements":{"level":null,"strength":null,"dexterity":null,"intelligence":null},"stats":{"enemyHealth":100,"enemyDamage":10,"enemyAttackSpeed":1,"enemyDefense":0,"enemyMovementSpeed":1,"detectionRange":1000,"attackRange":150,"xpReward":0}}'
     : type === 'skill'
       ? '{"name":"...","rarity":"common|uncommon|rare|epic|legendary","description":"...","visual":{"materials":"...","colors":"...","details":"..."},"requirements":{"level":null,"strength":null,"dexterity":null,"intelligence":null},"stats":{"power":0,"resourceCost":0,"cooldown":0,"duration":0,"range":0,"areaRadius":0,"castTime":0,"tickInterval":0,"maxStacks":1}}'
     : type === 'quest'
       ? '{"name":"...","rarity":"common|uncommon|rare|epic|legendary","description":"...","visual":{"materials":"","colors":"...","details":"..."},"requirements":{"level":null,"strength":null,"dexterity":null,"intelligence":null},"stats":{},"questData":{"objectives":["..."],"prerequisites":[],"rewards":["..."],"recommendedLevel":1,"experienceReward":0,"currencyReward":0,"repeatable":false}}'
     : type === 'character'
      ? '{"name":"...","rarity":"common|uncommon|rare|epic|legendary","description":"...","visual":{"materials":"...","colors":"...","details":"..."},"requirements":{"level":null,"strength":null,"dexterity":null,"intelligence":null},"stats":{"health":100,"stamina":100,"strength":10,"dexterity":10,"intelligence":10,"defense":0,"movementSpeed":1}}'
      : '{"name":"...","rarity":"common|uncommon|rare|epic|legendary","description":"...","visual":{"materials":"...","colors":"...","details":"..."},"requirements":{"level":null,"strength":null,"dexterity":null,"intelligence":null},"stats":{"defense":0,"weight":0,"physicalResistance":0,"magicResistance":0}}';
  const request = [
    'Você gera fichas do Game Content Studio do DevForge.',
    randomMode
      ? 'Crie UMA ideia original e surpreendente para este conteúdo de jogo. Não espere uma descrição do usuário: invente conceito, nome, aparência e função coerentes com o tipo selecionado.'
      : 'Crie uma sugestão de ficha com base na descrição abaixo.',
    'Responda SOMENTE com JSON válido, sem Markdown ou explicações.',
    'Use exatamente os campos e tipos do esquema. Atributos são sugestões iniciais, não universalmente balanceados; evite números exagerados.',
    'Não crie arquivos, imagens ou modelos 3D. Não diga que salvou o item.',
    type === 'dialogue' ? 'Para diálogos, crie IDs únicos simples, participantes consistentes e destinos existentes. Use nextNodeId null para finais. Crie escolhas e ramificações coerentes.' : '',
    'Tipo fixo: ' + type + '. Categoria fixa: ' + subtype + '. Não altere esses valores.',
    'Projeto: ' + (project ? project.name : 'Projeto atual') + '. Contexto: ' + (project && project.description ? project.description : 'Não informado.'),
    'Itens existentes para evitar nomes repetidos: ' + (names.length ? names.join(', ') : 'nenhum') + '. Crie uma ideia diferente deles.',
    randomMode ? 'O usuário pediu uma ideia aleatória. Escolha um conceito próprio, coerente e distinto para o tipo/categoria selecionados.' : 'Descrição do usuário: ' + description,
    'Esquema obrigatório: ' + schema
  ].join('\n');
  const button = randomMode ? $('#game-content-ai-random') : $('#game-content-ai-generate');
  const otherButton = randomMode ? $('#game-content-ai-generate') : $('#game-content-ai-random');
  const status = $('#game-content-ai-status');
  clearContentSuggestion();
  const requestId = state.contentGenerationRequestId;
  if (!state.contentAiSessionKey) startContentAiSession();
  state.contentGenerationBusy = true;
  button.disabled = true;
  otherButton.disabled = true;
  button.textContent = randomMode ? 'Criando ideia...' : 'Gerando sugestão...';
  status.textContent = 'Consultando o modelo local. Isso pode levar um pouco.';
  try {
    const result = await api('/api/ai/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messages: [{ role: 'user', content: request }],
        sessionKey: state.contentAiSessionKey,
        sessionTitle: randomMode ? 'DevForge — Ideias aleatórias de Game Content' : 'DevForge — Sugestões de Game Content'
      })
    });
    if (requestId !== state.contentGenerationRequestId) return;
    if (result.toolProposal) throw new Error('O ATLAS retornou uma proposta de ação em vez de uma ficha. Tente uma descrição mais direta.');
    const suggestion = normalizeContentSuggestion(extractSuggestionJson(result.answer), type, subtype);
    state.contentSuggestion = suggestion;
    renderContentSuggestion(suggestion);
    status.textContent = randomMode
      ? 'Ideia recebida. Confira a prévia antes de aplicar.'
      : 'Sugestão recebida. Revise os campos antes de aplicar.';
  } catch (error) {
    if (requestId !== state.contentGenerationRequestId) return;
    status.textContent = error.message;
    toast(error.message, 'error');
  } finally {
    if (requestId === state.contentGenerationRequestId) {
      state.contentGenerationBusy = false;
      button.disabled = false;
      button.textContent = randomMode ? 'Gerar ideia aleatória' : 'Gerar sugestão';
      otherButton.disabled = false;
      otherButton.textContent = randomMode ? 'Gerar sugestão' : 'Gerar ideia aleatória';
    }
  }
}

function applyContentSuggestion() {
  const item = state.contentSuggestion;
  if (!item) return;
  $('#game-content-name').value = item.name;
  $('#game-content-rarity').value = item.rarity;
  $('#game-content-description').value = item.description;
  $('#game-content-visual-materials').value = item.visual.materials;
  $('#game-content-visual-colors').value = item.visual.colors;
  $('#game-content-visual-details').value = item.visual.details;
  $('#game-content-requirement-level').value = item.requirements.level ?? '';
  $('#game-content-requirement-strength').value = item.requirements.strength ?? '';
  $('#game-content-requirement-dexterity').value = item.requirements.dexterity ?? '';
  $('#game-content-requirement-intelligence').value = item.requirements.intelligence ?? '';
  if (item.type === 'weapon') {
    $('#content-damage').value = item.stats.damage;
    $('#content-attack-speed').value = item.stats.attackSpeed;
    $('#content-range').value = item.stats.range;
    $('#content-weapon-weight').value = item.stats.weight;
    $('#content-critical').value = item.stats.criticalChance;
  } else if (item.type === 'skill') {
    $('#content-skill-power').value = item.stats.power;
    $('#content-skill-resource-cost').value = item.stats.resourceCost;
    $('#content-skill-cooldown').value = item.stats.cooldown;
    $('#content-skill-duration').value = item.stats.duration;
    $('#content-skill-range').value = item.stats.range;
    $('#content-skill-area-radius').value = item.stats.areaRadius;
    $('#content-skill-cast-time').value = item.stats.castTime;
    $('#content-skill-tick-interval').value = item.stats.tickInterval;
    $('#content-skill-max-stacks').value = item.stats.maxStacks;
  } else if (item.type === 'enemy') {
    $('#content-enemy-health').value = item.stats.enemyHealth;
    $('#content-enemy-damage').value = item.stats.enemyDamage;
    $('#content-enemy-attack-speed').value = item.stats.enemyAttackSpeed;
    $('#content-enemy-defense').value = item.stats.enemyDefense;
    $('#content-enemy-speed').value = item.stats.enemyMovementSpeed;
    $('#content-enemy-detection-range').value = item.stats.detectionRange;
    $('#content-enemy-attack-range').value = item.stats.attackRange;
    $('#content-enemy-xp').value = item.stats.xpReward;
  } else if (item.type === 'character') {
    $('#content-character-health').value = item.stats.health;
    $('#content-character-stamina').value = item.stats.stamina;
    $('#content-character-strength').value = item.stats.strength;
    $('#content-character-dexterity').value = item.stats.dexterity;
    $('#content-character-intelligence').value = item.stats.intelligence;
    $('#content-character-defense').value = item.stats.defense;
    $('#content-character-speed').value = item.stats.movementSpeed;
  } else if (item.type === 'quest') {
    const questData = item.questData || {};
    $('#content-quest-objectives').value = (questData.objectives || []).join('\n');
    $('#content-quest-prerequisites').value = (questData.prerequisites || []).join('\n');
    $('#content-quest-rewards').value = (questData.rewards || []).join('\n');
    $('#content-quest-recommended-level').value = questData.recommendedLevel;
    $('#content-quest-experience-reward').value = questData.experienceReward;
    $('#content-quest-currency-reward').value = questData.currencyReward;
    $('#content-quest-repeatable').checked = questData.repeatable === true;
  } else if (item.type === 'lore') {
    const loreData = item.loreData || {};
    $('#content-lore-summary').value = loreData.summary || '';
    $('#content-lore-content').value = loreData.content || '';
    $('#content-lore-related').value = (loreData.relatedEntries || []).join('\n');
    $('#content-lore-tags').value = (loreData.tags || []).join('\n');
    $('#game-content-rarity').value = 'common';
  } else if (item.type === 'dialogue') {
    $('#content-dialogue-json').value = JSON.stringify(item.dialogueData, null, 2);
    renderDialogueEditor(item.dialogueData);
    $('#game-content-rarity').value = 'common';
  } else {
    $('#content-defense').value = item.stats.defense;
    $('#content-armor-weight').value = item.stats.weight;
    $('#content-physical-resistance').value = item.stats.physicalResistance;
    $('#content-magic-resistance').value = item.stats.magicResistance;
  }
  updateGameContentFolderPreview();
  clearContentSuggestion('Sugestão aplicada ao formulário. Confira e ajuste antes de salvar.');
  toast('Sugestão aplicada. O item ainda não foi salvo.');
}

async function saveGameContent(event) {
  event.preventDefault();
  const type = $('#game-content-type').value;
  const itemId = state.editingContentId;
  const button = $('#game-content-save');
  const stats = type === 'weapon'
    ? {
        damage: $('#content-damage').value,
        attackSpeed: $('#content-attack-speed').value,
        range: $('#content-range').value,
        weight: $('#content-weapon-weight').value,
        criticalChance: $('#content-critical').value
      }
    : type === 'skill'
      ? {
          power: $('#content-skill-power').value,
          resourceCost: $('#content-skill-resource-cost').value,
          cooldown: $('#content-skill-cooldown').value,
          duration: $('#content-skill-duration').value,
          range: $('#content-skill-range').value,
          areaRadius: $('#content-skill-area-radius').value,
          castTime: $('#content-skill-cast-time').value,
          tickInterval: $('#content-skill-tick-interval').value,
          maxStacks: $('#content-skill-max-stacks').value
        }
      : ['quest', 'lore', 'dialogue'].includes(type)
        ? {}
      : type === 'enemy'
      ? {
          enemyHealth: $('#content-enemy-health').value,
          enemyDamage: $('#content-enemy-damage').value,
          enemyAttackSpeed: $('#content-enemy-attack-speed').value,
          enemyDefense: $('#content-enemy-defense').value,
          enemyMovementSpeed: $('#content-enemy-speed').value,
          detectionRange: $('#content-enemy-detection-range').value,
          attackRange: $('#content-enemy-attack-range').value,
          xpReward: $('#content-enemy-xp').value
        }
      : type === 'character'
        ? {
          health: $('#content-character-health').value,
          stamina: $('#content-character-stamina').value,
          strength: $('#content-character-strength').value,
          dexterity: $('#content-character-dexterity').value,
          intelligence: $('#content-character-intelligence').value,
          defense: $('#content-character-defense').value,
          movementSpeed: $('#content-character-speed').value
        }
          : {
              defense: $('#content-defense').value,
              weight: $('#content-armor-weight').value,
              physicalResistance: $('#content-physical-resistance').value,
              magicResistance: $('#content-magic-resistance').value
            };
  let dialogueData = null;
  if (type === 'dialogue') {
    try {
      dialogueData = readDialogueEditorData();
      $('#content-dialogue-json').value = JSON.stringify(dialogueData, null, 2);
    } catch (error) {
      toast('Não foi possível preparar o diálogo: ' + error.message, 'error');
      return;
    }
  }
  const body = {
    projectId: $('#game-content-project').value,
    type,
    subtype: $('#game-content-subtype').value,
    name: $('#game-content-name').value,
    rarity: type === 'lore' ? 'common' : $('#game-content-rarity').value,
    description: $('#game-content-description').value,
    stats,
    visual: {
      materials: $('#game-content-visual-materials').value,
      colors: $('#game-content-visual-colors').value,
      details: $('#game-content-visual-details').value
    },
    requirements: {
      level: $('#game-content-requirement-level').value,
      strength: $('#game-content-requirement-strength').value,
      dexterity: $('#game-content-requirement-dexterity').value,
      intelligence: $('#game-content-requirement-intelligence').value
    },
    questData: type === 'quest' ? {
      objectives: $('#content-quest-objectives').value.split(/\r?\n/).map(line => line.trim()).filter(Boolean),
      prerequisites: $('#content-quest-prerequisites').value.split(/\r?\n/).map(line => line.trim()).filter(Boolean),
      rewards: $('#content-quest-rewards').value.split(/\r?\n/).map(line => line.trim()).filter(Boolean),
      recommendedLevel: $('#content-quest-recommended-level').value,
      experienceReward: $('#content-quest-experience-reward').value,
      currencyReward: $('#content-quest-currency-reward').value,
      repeatable: $('#content-quest-repeatable').checked
    } : null,
    loreData: type === 'lore' ? {
      summary: $('#content-lore-summary').value,
      content: $('#content-lore-content').value,
      relatedEntries: $('#content-lore-related').value.split(/\r?\n/).map(line => line.trim()).filter(Boolean),
      tags: $('#content-lore-tags').value.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
    } : null,
    dialogueData,
    linkedAssetId: $('#game-content-model').value || null,
    linkedImageAssetId: $('#game-content-image').value || null
  };

  button.disabled = true;
  button.textContent = 'Salvando...';
  try {
    await api(itemId ? `/api/game-content/${encodeURIComponent(itemId)}` : '/api/game-content', {
      method: itemId ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    $('#game-content-modal').close();
    await Promise.all([loadGameContent(), loadAssets()]);
    toast(itemId ? 'Item atualizado e organizado na pasta do projeto.' : 'Item cadastrado e organizado na pasta do projeto.');
  } catch (error) {
    toast(error.message, 'error');
  } finally {
    button.disabled = false;
    button.textContent = 'Salvar item';
  }
}


async function duplicateGameContent(itemId) {
  const item = state.gameContent.find(entry => entry.id === itemId);
  if (!item) return;
  const button = $('#game-content-detail-duplicate');
  button.disabled = true;
  button.textContent = 'Duplicando...';
  try {
    const result = await api('/api/game-content/' + encodeURIComponent(itemId) + '/duplicate', {
      method: 'POST'
    });
    $('#game-content-detail-modal').close();
    await loadGameContent();
    openGameContentDetails(result.item.id);
    toast('Cópia criada: ' + result.item.name + '. Você pode editar os atributos sem alterar o item original.');
  } catch (error) {
    toast(error.message, 'error');
  } finally {
    button.disabled = false;
    button.textContent = 'Duplicar item';
  }
}

async function deleteGameContent(itemId) {
  const item = state.gameContent.find(entry => entry.id === itemId);
  if (!item || !confirm(`Excluir "${item.name}" do catálogo de conteúdo do jogo?`)) return;
  try {
    await api(`/api/game-content/${encodeURIComponent(itemId)}`, { method: 'DELETE' });
    $('#game-content-detail-modal').close();
    await loadGameContent();
    toast('Item removido do catálogo.');
  } catch (error) {
    toast(error.message, 'error');
  }
}

function getAssetPreviewAssociations() {
  const imageByModelId = new Map();
  const hiddenImageAssetIds = new Set();
  for (const item of state.gameContent) {
    if (!item.linkedAssetId || !item.linkedImageAssetId) continue;
    const model = state.assets.find(asset => asset.id === item.linkedAssetId);
    const image = state.assets.find(asset => asset.id === item.linkedImageAssetId);
    if (!model || !image || model.projectId !== item.projectId || image.projectId !== item.projectId) continue;
    if (!isLinkableModelAsset(model) || !isLinkableImageAsset(image)) continue;
    if (!imageByModelId.has(model.id)) imageByModelId.set(model.id, image.id);
    hiddenImageAssetIds.add(image.id);
  }
  return { imageByModelId, hiddenImageAssetIds };
}

function populateAssetFolderFilter(hiddenAssetIds = new Set()) {
  const select = $('#asset-folder-filter');
  if (!select) return;

  const projectId = $('#asset-project-filter').value;
  const scopedAssets = state.assets.filter(asset => (!projectId || asset.projectId === projectId) && !hiddenAssetIds.has(asset.id));
  const folderPaths = new Set();

  for (const asset of scopedAssets) {
    const segments = String(asset.folderPath || '').split('/').map(part => part.trim()).filter(Boolean);
    for (let index = 1; index <= segments.length; index += 1) {
      folderPaths.add(segments.slice(0, index).join('/'));
    }
  }

  if (state.assetFolderFilter !== '' && state.assetFolderFilter !== '__none__' && !folderPaths.has(state.assetFolderFilter)) {
    state.assetFolderFilter = '';
  }

  const previous = state.assetFolderFilter;
  const countInside = folderPath => scopedAssets.filter(asset => {
    const currentPath = String(asset.folderPath || '').trim();
    return currentPath === folderPath || currentPath.startsWith(`${folderPath}/`);
  }).length;

  select.innerHTML = '<option value="">Todas as pastas</option>' + [...folderPaths]
    .sort((a, b) => {
      const depth = a.split('/').length - b.split('/').length;
      return depth || a.localeCompare(b, 'pt-BR', { numeric: true, sensitivity: 'base' });
    })
    .map(folderPath => {
      const segments = folderPath.split('/');
      const depth = segments.length - 1;
      const label = `${'　'.repeat(depth)}${depth ? '↳ ' : ''}${segments.at(-1)}  ·  ${countInside(folderPath)}`;
      return `<option value="${escapeHtml(folderPath)}">${escapeHtml(label)}</option>`;
    }).join('');

  const withoutFolder = scopedAssets.filter(asset => !String(asset.folderPath || '').trim()).length;
  if (withoutFolder) select.insertAdjacentHTML('beforeend', `<option value="__none__">Sem pasta  ·  ${withoutFolder}</option>`);
  select.value = previous;
}

async function runAssetOrphanCheck() {
  const button = $('#asset-orphan-check');
  const result = $('#asset-orphan-result');
  button.disabled = true;
  button.textContent = 'Varrendo armazenamento...';
  result.className = 'asset-integrity-result';
  result.textContent = 'Conferindo os arquivos físicos do armazenamento completo. Nenhum arquivo será alterado ou removido.';
  try {
    const report = await api('/api/assets/orphans');
    const { filesScanned, orphanCount, orphanBytes } = report.summary;
    if (!orphanCount) {
      result.classList.add('is-healthy');
      result.textContent = `Verificação concluída: ${filesScanned} arquivos conferidos no armazenamento. Nenhum arquivo sem vínculo.`;
    } else {
      result.classList.add('has-issues');
      const details = report.orphans.slice(0, 5).map(file =>
        `${file.fileName} — ${formatBytes(file.size)}`
      ).join(' • ');
      const remainder = orphanCount > 5 ? ` • e mais ${orphanCount - 5} arquivo(s)` : '';
      result.textContent = `Encontrados ${orphanCount} arquivo(s) sem vínculo, ocupando ${formatBytes(orphanBytes)}. ${details}${remainder} Nenhum arquivo foi removido.`;
    }
  } catch (error) {
    result.classList.add('has-issues');
    result.textContent = 'Não foi possível verificar o armazenamento: ' + error.message;
  } finally {
    button.disabled = false;
    button.textContent = 'Localizar arquivos sem vínculo';
  }
}

async function runAssetDuplicateCheck() {
  const button = $('#asset-duplicate-check');
  const result = $('#asset-duplicate-result');
  const projectId = $('#asset-project-filter').value;
  button.disabled = true;
  button.textContent = 'Comparando arquivos...';
  result.className = 'asset-integrity-result';
  result.textContent = 'Calculando SHA-256 de cada versão armazenada. Em bibliotecas grandes, a análise pode levar algum tempo.';
  try {
    const query = projectId ? '?projectId=' + encodeURIComponent(projectId) : '';
    const report = await api('/api/assets/duplicates' + query);
    const { filesScanned, duplicateGroups, duplicateCopies, reclaimableBytes } = report.summary;
    if (!duplicateGroups) {
      result.classList.add('is-healthy');
      result.textContent = `Análise concluída: ${filesScanned} arquivos comparados. Nenhuma cópia idêntica encontrada.`;
    } else {
      result.classList.add('has-issues');
      const details = report.duplicates.slice(0, 4).map(group => {
        const names = group.copies.map(copy => `${copy.assetName} (v${copy.version})`).join(' = ');
        return `${names} — ${formatBytes(group.size)} por cópia`;
      }).join(' • ');
      const remainder = duplicateGroups > 4 ? ` • e mais ${duplicateGroups - 4} grupo(s)` : '';
      result.textContent = `Encontrados ${duplicateGroups} grupo(s), com ${duplicateCopies} cópia(s) redundante(s). Espaço potencial: ${formatBytes(reclaimableBytes)}. ${details}${remainder} Nenhum arquivo foi removido.`;
    }
  } catch (error) {
    result.classList.add('has-issues');
    result.textContent = 'Não foi possível comparar os arquivos: ' + error.message;
  } finally {
    button.disabled = false;
    button.textContent = 'Localizar arquivos duplicados';
  }
}

async function runAssetIntegrityCheck() {
  const button = $('#asset-integrity-check');
  const result = $('#asset-integrity-result');
  const projectId = $('#asset-project-filter').value;
  button.disabled = true;
  button.textContent = 'Verificando arquivos...';
  result.className = 'asset-integrity-result';
  result.textContent = 'Conferindo os arquivos e versões cadastrados. Isso não altera nenhum arquivo.';
  try {
    const query = projectId ? '?projectId=' + encodeURIComponent(projectId) : '';
    const report = await api('/api/assets/integrity' + query);
    const { assetsChecked, filesChecked, issueCount, healthy } = report.summary;
    if (healthy) {
      result.classList.add('is-healthy');
      result.textContent = `Verificação concluída: ${assetsChecked} assets e ${filesChecked} arquivos conferidos. Nenhum problema encontrado.`;
    } else {
      result.classList.add('has-issues');
      const details = report.issues.slice(0, 5).map(issue =>
        `${issue.assetName} (v${issue.version}): ${issue.message}`
      ).join(' • ');
      const remainder = issueCount > 5 ? ` • e mais ${issueCount - 5} problema(s)` : '';
      result.textContent = `Encontrados ${issueCount} problema(s) em ${filesChecked} arquivos. ${details}${remainder}`;
    }
  } catch (error) {
    result.classList.add('has-issues');
    result.textContent = 'Não foi possível verificar a biblioteca: ' + error.message;
  } finally {
    button.disabled = false;
    button.textContent = 'Verificar integridade dos arquivos';
  }
}

function renderAssets() {
  const query = $('#asset-search').value.trim().toLowerCase();
  const projectId = $('#asset-project-filter').value;
  const category = $('#asset-category-filter').value;
  const favoritesOnly = $('#asset-favorites-only').checked;
  const { imageByModelId, hiddenImageAssetIds } = getAssetPreviewAssociations();
  populateAssetFolderFilter(hiddenImageAssetIds);
  const visibleAssets = state.assets.filter(asset => !hiddenImageAssetIds.has(asset.id));
  const filtered = visibleAssets.filter(asset => {
    const projectOk = !projectId || asset.projectId === projectId;
    const categoryOk = category === 'Todas' || asset.category === category;
    const favoriteOk = !favoritesOnly || asset.favorite === true;
    const currentFolder = String(asset.folderPath || '').trim();
    const folderOk = state.assetFolderFilter === ''
      || (state.assetFolderFilter === '__none__' ? !currentFolder : currentFolder === state.assetFolderFilter || currentFolder.startsWith(`${state.assetFolderFilter}/`));
    const linkedPreview = state.assets.find(entry => entry.id === imageByModelId.get(asset.id));
    const previewText = linkedPreview ? `${linkedPreview.displayName || linkedPreview.name} ${linkedPreview.description || ''} ${(linkedPreview.tags || []).join(' ')}` : '';
    const text = `${asset.displayName || ''} ${asset.name} ${asset.description || ''} ${asset.creator || ''} ${asset.source || ''} ${asset.license || ''} ${asset.folderPath || ''} ${previewText} ${(asset.tags || []).join(' ')}`.toLowerCase();
    return projectOk && categoryOk && favoriteOk && folderOk && (!query || text.includes(query));
  });
  const collator = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' });
  const sortBy = $('#asset-sort').value;
  const sorters = {
    recent: (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime(),
    oldest: (a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime(),
    nameAsc: (a, b) => collator.compare(a.displayName || a.name, b.displayName || b.name),
    nameDesc: (a, b) => collator.compare(b.displayName || b.name, a.displayName || a.name),
    largest: (a, b) => (Number(b.size) || 0) - (Number(a.size) || 0),
    smallest: (a, b) => (Number(a.size) || 0) - (Number(b.size) || 0),
    versions: (a, b) => (Number(b.versionCount) || b.versions?.length || 1) - (Number(a.versionCount) || a.versions?.length || 1)
  };
  filtered.sort(sorters[sortBy] || sorters.recent);
  $('#asset-results-count').textContent = `Mostrando ${filtered.length} de ${visibleAssets.length} assets`;
  const listView = state.assetLayout === 'list';
  $('#asset-grid').classList.toggle('asset-list-view', listView);
  $('#asset-view-grid').setAttribute('aria-pressed', String(!listView));
  $('#asset-view-list').setAttribute('aria-pressed', String(listView));
  $('#asset-grid').innerHTML = filtered.length ? filtered.map(asset => {
    const extension = fileExtension(asset.name);
    const isImage = (asset.mimeType || '').startsWith('image/');
    const isVideo = (asset.mimeType || '').startsWith('video/');
    const linkedImage = state.assets.find(entry => entry.id === imageByModelId.get(asset.id));
    const preview = linkedImage
      ? `<img class="asset-linked-cover" src="${assetFileUrl(linkedImage.id, linkedImage.currentVersion || 1)}" alt="Imagem de referência de ${escapeHtml(asset.displayName || asset.name)}" loading="lazy" />`
      : isImage
        ? `<img src="${assetFileUrl(asset.id, asset.currentVersion || 1)}" alt="${escapeHtml(asset.name)}" loading="lazy" />`
        : isVideo
          ? `<video src="${assetFileUrl(asset.id, asset.currentVersion || 1)}" muted preload="metadata"></video>`
          : extension === 'glb'
            ? `<model-viewer class="asset-model-preview" src="${assetFileUrl(asset.id, asset.currentVersion || 1)}" alt="${escapeHtml(asset.displayName || asset.name)}" camera-orbit="0deg 75deg auto" auto-rotate rotation-per-second="18deg" interaction-prompt="none" loading="lazy" reveal="auto" shadow-intensity="0.8"></model-viewer>`
            : ['gltf', 'fbx', 'obj', 'stl', 'dae', 'blend', 'usd', 'usdz'].includes(extension)
              ? `<span class="asset-file-icon asset-3d-icon">3D</span>`
              : `<span class="asset-file-icon">${assetIcon(asset.category)}</span>`;
    const project = state.projects.find(item => item.id === asset.projectId);
    const versions = asset.versionCount || asset.versions?.length || 1;
    const linkedPreviewLabel = linkedImage ? '<span class="asset-preview-kind">IMAGEM DE REFERÊNCIA</span>' : '';
    return `<article class="asset-card"><button class="asset-card-open" type="button" data-asset-details="${asset.id}" aria-label="Ver detalhes de ${escapeHtml(asset.displayName || asset.name)}"><div class="asset-preview">${preview}${linkedPreviewLabel}<span class="asset-category">${escapeHtml(asset.category)}</span></div>
      <div class="asset-info"><h3 title="${escapeHtml(asset.displayName || asset.name)}">${escapeHtml(asset.displayName || asset.name)}</h3><p title="${escapeHtml(asset.description || '')}">${escapeHtml(asset.description || project?.name || 'Sem descrição')}</p>
      <div class="asset-info-bottom"><span>${formatBytes(asset.size)} · v${asset.currentVersion || 1} · ${versions} versão(ões)</span><span>Detalhes →</span></div></div></button><div class="asset-card-actions"><button type="button" data-open-file="${asset.id}" title="Baixar arquivo">↓ Baixar</button><button type="button" class="favorite-toggle ${asset.favorite === true ? 'is-favorite' : ''}" data-toggle-favorite="${asset.id}" aria-pressed="${asset.favorite === true}" aria-label="${asset.favorite === true ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}" title="${asset.favorite === true ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}">${asset.favorite === true ? '★' : '☆'}</button><button type="button" data-delete-asset="${asset.id}" title="Excluir arquivo">×</button></div></article>`;
  }).join('') : `<div class="no-results">${visibleAssets.length ? 'Nenhum asset corresponde aos filtros.' : 'Ainda não há arquivos na biblioteca.'}</div>`;
  $('#assets-empty').classList.toggle('hidden', visibleAssets.length > 0);
}

function openAssetDetails(assetId) {
  state.selectedAssetId = assetId;
  const asset = state.assets.find(item => item.id === assetId);
  if (!asset) return;
  $('#detail-version-select').value = String(asset.currentVersion || 1);
  renderAssetDetails();
  assetDetailModal.showModal();
}

function populateAssetFolderSuggestions(projectId) {
  const datalist = $('#asset-folder-suggestions');
  if (!datalist) return;
  const paths = new Set();
  for (const asset of state.assets.filter(entry => entry.projectId === projectId)) {
    const segments = String(asset.folderPath || '').split('/').map(part => part.trim()).filter(Boolean);
    for (let index = 1; index <= segments.length; index += 1) {
      paths.add(segments.slice(0, index).join('/'));
    }
  }
  datalist.innerHTML = [...paths]
    .sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true, sensitivity: 'base' }))
    .map(folder => `<option value="${escapeHtml(folder)}"></option>`).join('');
}


function detectedTechnicalMetadataMarkup(metadata) {
  if (!metadata) return '';
  if (!metadata.available) {
    return `<div class="asset-detected-meta"><div class="detail-section-heading"><strong>Metadados detectados</strong><span>${escapeHtml(metadata.format || 'Arquivo')}</span></div><p class="detail-muted">${escapeHtml(metadata.message || 'Não foi possível identificar os dados técnicos deste arquivo.')}</p></div>`;
  }
  let rows = [];
  if (metadata.type === 'image') {
    rows = [
      ['Dimensões', `${metadata.width} × ${metadata.height} px`],
      ['Proporção', metadata.aspectRatio],
      ['Pixels', new Intl.NumberFormat('pt-BR').format(metadata.pixelCount)]
    ];
  } else if (metadata.type === 'model3d') {
    rows = [
      ['Versão glTF', metadata.gltfVersion],
      ['Meshes', metadata.meshCount],
      ['Primitives', metadata.primitiveCount],
      ['Nós', metadata.nodeCount],
      ['Materiais', metadata.materialCount],
      ['Animações', metadata.animationCount],
      ['Vértices', new Intl.NumberFormat('pt-BR').format(metadata.vertexCount)]
    ];
  }
  if (!rows.length) return '';
  return `<div class="asset-detected-meta"><div class="detail-section-heading"><strong>Metadados detectados</strong><span>Leitura automática</span></div><div class="technical-info-grid">${rows.map(([label, value]) => `<div class="technical-info-item"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`).join('')}</div></div>`;
}

function renderAssetDetails() {
  const asset = state.assets.find(item => item.id === state.selectedAssetId);
  if (!asset) return;
  const versions = Array.isArray(asset.versions) && asset.versions.length
    ? [...asset.versions].sort((a, b) => Number(a.version) - Number(b.version))
    : [{ version: 1, name: asset.name, originalName: asset.originalName || asset.name, mimeType: asset.mimeType, size: asset.size, uploadedAt: asset.createdAt, note: 'Versão inicial' }];
  const selected = selectedAssetVersion(asset);
  const project = state.projects.find(item => item.id === asset.projectId);
  const extension = fileExtension(selected.name || asset.name);
  $('#asset-detail-title').textContent = asset.displayName || asset.name;
  $('#asset-detail-subtitle').textContent = `${project?.name || 'Projeto'} · ${asset.category}`;
  const favoriteButton = $('#asset-detail-favorite');
  favoriteButton.dataset.toggleFavorite = asset.id;
  favoriteButton.classList.toggle('is-favorite', asset.favorite === true);
  favoriteButton.setAttribute('aria-pressed', String(asset.favorite === true));
  favoriteButton.setAttribute('aria-label', asset.favorite === true ? 'Remover asset dos favoritos' : 'Adicionar asset aos favoritos');
  favoriteButton.textContent = asset.favorite === true ? '★ Favorito' : '☆ Favoritar';
  $('#asset-detail-preview').innerHTML = assetPreviewMarkup(asset, selected);
  $('#asset-preview-caption').textContent = ['glb', 'gltf'].includes(extension)
    ? (extension === 'gltf'
      ? 'Pré-visualizador 3D · GLTF com arquivos externos (.bin/texturas) ainda precisa ser reunido em um GLB.'
      : 'Arraste para girar · Scroll para aproximar · Visualizador 3D')
    : `Pré-visualização da versão ${selected.version}`;

  const tags = (asset.tags || []).length
    ? asset.tags.map(tag => `<span class="detail-tag">${escapeHtml(tag)}</span>`).join('')
    : '<span class="detail-muted">Sem tags</span>';
  const rows = [
    ['Formato', extension.toUpperCase()],
    ['Tipo MIME', selected.mimeType || asset.mimeType || 'Não identificado'],
    ['Tamanho', formatBytes(selected.size ?? asset.size)],
    ['Enviado em', formatDate(selected.uploadedAt || asset.createdAt)],
    ['Pasta', asset.folderPath || 'Sem pasta'],
    ['Versão atual', `v${asset.currentVersion || versions.at(-1).version}`]
  ];
  $('#asset-detail-meta').innerHTML = `<div class="detail-section-heading"><strong>Informações técnicas</strong><span>${asset.versionCount || versions.length} versão(ões)</span></div>
    <div class="technical-info-grid">${rows.map(([label,value]) => `<div class="technical-info-item"><span>${label}</span><strong>${escapeHtml(value)}</strong></div>`).join('')}</div>
    ${detectedTechnicalMetadataMarkup(selected.technicalMetadata)}
    <div class="asset-rights">
      <div class="detail-section-heading"><strong>Origem e licença</strong><span>Informações de uso</span></div>
      <div class="technical-info-grid asset-rights-grid">
        <div class="technical-info-item"><span>Autor / criador</span><strong>${escapeHtml(asset.creator || 'Não informado')}</strong></div>
        <div class="technical-info-item"><span>Licença</span><strong>${escapeHtml(asset.license || 'Não informada')}</strong></div>
        <div class="technical-info-item asset-rights-source"><span>Origem</span><strong>${sourceMarkup(asset.source)}</strong></div>
      </div>
      <p class="rights-notice ${(!asset.license || /desconhecid|não informad|nao informad|não verificad|nao verificad/i.test(asset.license)) ? 'rights-warning' : ''}">${(!asset.license || /desconhecid|não informad|nao informad|não verificad|nao verificad/i.test(asset.license)) ? 'Licença não informada ou não verificada. Não publique este asset na biblioteca compartilhada antes de confirmar os direitos de redistribuição.' : 'Confira os termos da licença original, incluindo atribuição, uso comercial e redistribuição.'}</p>
    </div>
    <div class="detail-tags"><span class="detail-label">TAGS</span><div class="detail-tag-list">${tags}</div></div>
    <div class="detail-description"><span class="detail-label">DESCRIÇÃO</span><p>${escapeHtml(asset.description || 'Nenhuma descrição cadastrada.')}</p></div>`;

  const select = $('#detail-version-select');
  const selectedValue = String(selected.version);
  select.innerHTML = versions.slice().reverse().map(version =>
    `<option value="${version.version}">v${version.version} · ${escapeHtml(formatDate(version.uploadedAt || asset.createdAt))}${Number(version.version) === Number(asset.currentVersion || versions.at(-1).version) ? ' (atual)' : ''}</option>`
  ).join('');
  select.value = selectedValue;
  $('#restore-version').hidden = Number(selected.version) === Number(asset.currentVersion || versions.at(-1).version);
  $('#detail-download').href = assetFileUrl(asset.id, selected.version);
  $('#detail-download').setAttribute('download', selected.name || asset.name);
  $('#version-count').textContent = `${versions.length} versão(ões)`;
  $('#edit-asset-display-name').value = asset.displayName || asset.name;
  $('#edit-asset-category').value = asset.category || 'Outros';
  $('#edit-asset-description').value = asset.description || '';
  $('#edit-asset-tags').value = (asset.tags || []).join(', ');
  $('#edit-asset-creator').value = asset.creator || '';
  $('#edit-asset-source').value = asset.source || '';
  $('#edit-asset-license').value = asset.license || '';
  populateAssetFolderSuggestions(asset.projectId);
  $('#edit-asset-folder').value = asset.folderPath || '';
  $('#asset-version-history').innerHTML = versions.slice().reverse().map(version =>
    `<div class="version-history-item ${Number(version.version) === Number(asset.currentVersion || versions.at(-1).version) ? 'is-current' : ''}"><span class="version-marker">v${version.version}</span><div><strong>${escapeHtml(version.note || `Versão ${version.version}`)}</strong><small>${escapeHtml(version.name || asset.name)} · ${formatBytes(version.size || 0)}</small><small>${escapeHtml(formatDate(version.uploadedAt || asset.createdAt))}</small></div></div>`
  ).join('');
}

async function saveAssetMetadata(event) {
  event.preventDefault();
  const asset = state.assets.find(item => item.id === state.selectedAssetId);
  if (!asset) return;

  const button = $('#save-asset-metadata');
  button.disabled = true;
  button.textContent = 'Salvando...';
  const selectedVersion = Number($('#detail-version-select').value || asset.currentVersion || 1);

  try {
    await api('/api/assets/' + encodeURIComponent(asset.id), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        displayName: $('#edit-asset-display-name').value,
        category: $('#edit-asset-category').value,
        description: $('#edit-asset-description').value,
        tags: $('#edit-asset-tags').value.split(',').map(tag => tag.trim()).filter(Boolean),
        creator: $('#edit-asset-creator').value,
        source: $('#edit-asset-source').value,
        license: $('#edit-asset-license').value,
        folderPath: $('#edit-asset-folder').value
      })
    });

    await loadAssets();
    $('#detail-version-select').value = String(selectedVersion);
    renderAssetDetails();
    toast('Informações do asset atualizadas. O arquivo e as versões foram preservados.');
  } catch (error) {
    toast(error.message, 'error');
  } finally {
    button.disabled = false;
    button.textContent = 'Salvar informações';
  }
}

async function restoreAssetVersion() {
  const asset = state.assets.find(item => item.id === state.selectedAssetId);
  if (!asset) return;
  const selectedVersion = Number($('#detail-version-select').value || asset.currentVersion || 1);
  if (selectedVersion === Number(asset.currentVersion)) return toast('Essa versão já está ativa.', 'error');
  const version = (asset.versions || []).find(item => Number(item.version) === selectedVersion);
  if (!version) return toast('A versão selecionada não foi encontrada.', 'error');
  if (!confirm('Restaurar a v' + selectedVersion + ' como nova versão atual? O histórico será mantido.')) return;
  const button = $('#restore-version');
  button.disabled = true;
  button.textContent = 'Restaurando...';
  try {
    const result = await api('/api/assets/' + encodeURIComponent(asset.id) + '/restore-version', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ version: selectedVersion })
    });
    await loadAssets();
    $('#detail-version-select').value = String(result.version.version);
    renderAssetDetails();
    toast('v' + selectedVersion + ' restaurada como nova versão v' + result.version.version + '.');
  } catch (error) {
    toast(error.message, 'error');
  } finally {
    button.disabled = false;
    button.textContent = 'Restaurar versão selecionada';
  }
}

async function uploadAssetVersion() {
  const asset = state.assets.find(item => item.id === state.selectedAssetId);
  const file = $('#version-file').files[0];
  if (!asset) return;
  if (!file) return toast('Selecione o arquivo da nova versão.', 'error');
  const button = $('#upload-version');
  button.disabled = true;
  button.textContent = 'Enviando versão...';
  try {
    const result = await api(`/api/assets/${encodeURIComponent(asset.id)}/versions`, {
      method: 'POST',
      headers: {
        'Content-Type': mimeForName(file.name, file.type || 'application/octet-stream'),
        'X-File-Name': encodeURIComponent(file.name),
        'X-Version-Note': encodeURIComponent($('#version-note').value.trim())
      },
      body: file
    });
    $('#version-file').value = '';
    $('#version-note').value = '';
    await loadAssets();
    $('#detail-version-select').value = String(result.version.version);
    renderAssetDetails();
    toast(`Versão v${result.version.version} enviada com sucesso.`);
  } catch (error) {
    toast(error.message, 'error');
  } finally {
    button.disabled = false;
    button.textContent = 'Enviar nova versão';
  }
}

function assetIcon(category) {
  const icons = { 'Modelos 3D': '◇', Imagens: '▧', Texturas: '▦', Animações: '◌', Áudio: '♫', Documentos: '▤', Outros: '▱' };
  return icons[category] || '▱';
}

async function createProject(event) {
  event.preventDefault();
  const button = $('#save-project');
  button.disabled = true;
  try {
    const result = await api('/api/projects', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: $('#project-name').value, description: $('#project-description').value })
    });
    projectModal.close();
    await loadProjects();
    toast(`Projeto “${result.project.name}” criado.`);
    setView('projects');
  } catch (error) { toast(error.message, 'error'); }
  finally { button.disabled = false; }
}

function openUploadModal() {
  if (!state.projects.length) {
    toast('Crie um projeto antes de adicionar assets.', 'error');
    openProjectModal();
    return;
  }
  $('#asset-file').value = '';
  $('#asset-description').value = '';
  $('#asset-tags').value = '';
  $('#asset-creator').value = '';
  $('#asset-source').value = '';
  $('#asset-license').value = '';
  populateProjectSelects();
  uploadModal.showModal();
}

async function uploadAsset(event) {
  event.preventDefault();
  const file = $('#asset-file').files[0];
  const projectId = $('#upload-project').value;
  if (!file || !projectId) return toast('Escolha um arquivo e um projeto.', 'error');
  const button = $('#save-asset');
  button.disabled = true;
  button.textContent = 'Enviando...';
  try {
    const params = new URLSearchParams();
    params.set('name', file.name);
    const response = await fetch(`/api/projects/${projectId}/assets?${params}`, {
      method: 'POST',
      headers: {
        'Content-Type': file.type || 'application/octet-stream',
        'X-File-Name': encodeURIComponent(file.name),
        'X-Asset-Category': encodeURIComponent($('#asset-category').value),
        'X-Asset-Description': encodeURIComponent($('#asset-description').value),
        'X-Asset-Tags': encodeURIComponent($('#asset-tags').value),
        'X-Asset-Creator': encodeURIComponent($('#asset-creator').value),
        'X-Asset-Source': encodeURIComponent($('#asset-source').value),
        'X-Asset-License': encodeURIComponent($('#asset-license').value)
      },
      body: file
    });
    const result = await response.json();
    if (!response.ok) throw new Error(apiErrorMessage(response, result, 'Falha ao enviar o arquivo.'));
    uploadModal.close();
    await Promise.all([loadProjects(), loadAssets()]);
    toast(`Asset “${result.asset.name}” adicionado.`);
    setView('assets');
  } catch (error) { toast(error.message, 'error'); }
  finally { button.disabled = false; button.textContent = 'Enviar arquivo'; }
}

async function toggleAssetFavorite(id, button) {
  const asset = state.assets.find(item => item.id === id);
  if (!asset) return;

  const nextFavorite = asset.favorite !== true;
  const selectedVersion = state.selectedAssetId === id
    ? Number($('#detail-version-select').value || asset.currentVersion || 1)
    : null;
  if (button) button.disabled = true;

  try {
    await api('/api/assets/' + encodeURIComponent(id), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ favorite: nextFavorite })
    });
    await loadAssets();
    if (state.selectedAssetId === id && assetDetailModal.open) {
      $('#detail-version-select').value = String(selectedVersion || asset.currentVersion || 1);
      renderAssetDetails();
    }
    toast(nextFavorite ? 'Asset adicionado aos favoritos.' : 'Asset removido dos favoritos.');
  } catch (error) {
    toast(error.message, 'error');
  } finally {
    if (button?.isConnected) button.disabled = false;
  }
}

async function deleteAsset(id) {
  const asset = state.assets.find(item => item.id === id);
  if (!asset || !confirm(`Excluir “${asset.name}” da biblioteca? O arquivo local também será apagado.`)) return;
  try {
    await api(`/api/assets/${id}`, { method: 'DELETE' });
    await Promise.all([loadProjects(), loadAssets(), loadGameContent()]);
    toast('Asset excluído. As ligações com itens de jogo foram atualizadas.');
  } catch (error) { toast(error.message, 'error'); }
}

async function checkProjectOpen(id) {
  const project = state.projects.find(item => item.id === id);
  if (!project) return;
  $('#asset-project-filter').value = id;
  setView('assets');
  renderAssets();
  toast(`Biblioteca filtrada para “${project.name}”.`);
}

async function deleteProject(id, trigger = null) {
  const project = state.projects.find(item => item.id === id);
  if (!project) return;

  const assetCount = state.assets.filter(asset => asset.projectId === id).length;
  const itemCount = state.gameContent.filter(item => item.projectId === id).length;
  const confirmed = confirm(
    `Excluir o projeto “${project.name}”?\n\nTambém serão excluídos permanentemente ${assetCount} arquivo(s) e todas as suas versões, além de ${itemCount} item(ns) do Game Content Studio associados a ele.\n\nEssa ação não pode ser desfeita. Deseja continuar?`
  );
  if (!confirmed) return;

  if (trigger) trigger.disabled = true;
  try {
    const result = await api(`/api/projects/${encodeURIComponent(id)}`, { method: 'DELETE' });
    await Promise.all([loadProjects(), loadAssets(), loadGameContent()]);
    toast(
      `Projeto “${result.project.name}” excluído. ${result.deletedAssets} arquivo(s) e ${result.deletedItems} item(ns) removidos.`
    );
  } catch (error) {
    toast(error.message, 'error');
  } finally {
    if (trigger?.isConnected) trigger.disabled = false;
  }
}

function setAiPill(connected, modelAvailable, ready = modelAvailable) {
  state.aiConnected = connected;
  state.aiModelAvailable = modelAvailable && ready;
  state.aiReady = ready;
  const pill = $('#ai-connection');
  pill.classList.toggle('offline', !(connected && modelAvailable));
  pill.innerHTML = `<span class="status-dot"></span><span>${connected && modelAvailable && ready ? 'ATLAS conectado' : connected && modelAvailable ? 'ATLAS preparando modelo' : 'ATLAS indisponível'}</span>`;
  $('#stat-ai').textContent = connected && modelAvailable && ready ? 'Conectada' : 'Opcional';
  $('#chat-status').textContent = connected && modelAvailable ? (state.aiReady ? `Conectado · ${$('#model-name').textContent}` : 'ATLAS conectado · preparando modelo') : 'ATLAS ou modelo indisponível';
  $('#assistant-model-label').textContent = connected && modelAvailable ? (state.aiReady ? 'ATLAS ativo' : 'Preparando modelo') : 'Aguardando ATLAS';
  $('.local-model-badge').classList.toggle('offline', !(connected && modelAvailable && ready));
}

async function refreshAiStatus() {
  try {
    const status = await api('/api/ai/status');
    $('#model-name').textContent = status.model || 'não configurado';
    setAiPill(status.connected, status.modelAvailable, status.ready ?? status.modelAvailable);
    if (status.connected && status.modelAvailable && status.warming) {
      $('#chat-status').textContent = 'ATLAS conectado, preparando o modelo local...';
    } else if (status.connected && !status.modelAvailable) {
      $('#chat-status').textContent = 'ATLAS conectado, mas o modelo configurado não está instalado.';
    }
  } catch {
    setAiPill(false, false);
  }
}

function addChatMessage(role, content) {
  const node = document.createElement('div');
  node.className = `message ${role === 'user' ? 'user-message' : 'assistant-message'}`;
  const avatar = document.createElement('div');
  avatar.className = 'message-avatar';
  avatar.textContent = role === 'user' ? 'EU' : '✧';
  const body = document.createElement('div');
  body.className = 'message-content';
  const paragraph = document.createElement('p');
  paragraph.textContent = content;
  body.append(paragraph);
  node.append(avatar, body);
  $('#chat-messages').append(node);
  $('#chat-messages').scrollTop = $('#chat-messages').scrollHeight;
}

function buildAssistantProjectContext(projectId) {
  if (!projectId) return '';
  const project = state.projects.find(entry => entry.id === projectId);
  if (!project) return '';
  const items = state.gameContent.filter(item => item.projectId === projectId);
  const projectAssets = state.assets.filter(asset => asset.projectId === projectId);
  const subtypeLabels = GAME_CONTENT_FOLDER_SUBTYPES;
  const typeLabels = { weapon: 'Arma', armor: 'Armadura', character: 'Personagem', enemy: 'Inimigo', skill: 'Habilidade / efeito' };
  const rarityLabels = { common: 'Comum', uncommon: 'Incomum', rare: 'Raro', epic: 'Épico', legendary: 'Lendário' };

  const lines = [
    'CONTEXTO DO PROJETO SELECIONADO NO DEVFORGE',
    `Projeto: ${project.name}`,
    `Descrição: ${project.description || 'Não informada'}`,
    'Use os dados abaixo como referência do jogo atual. Não invente atributos que não estejam cadastrados.'
  ];

  if (items.length) {
    lines.push(`ITENS CADASTRADOS (${items.length}):`);
    for (const item of items.slice(0, 12)) {
      const model = state.assets.find(asset => asset.id === item.linkedAssetId);
      const image = state.assets.find(asset => asset.id === item.linkedImageAssetId);
      const stats = Object.entries(item.stats || {}).map(([key, value]) => `${key}: ${value}`).join(', ');
      const visual = item.visual || {};
      const visualSummary = [
        visual.materials ? `materiais: ${visual.materials}` : '',
        visual.colors ? `cores: ${visual.colors}` : '',
        visual.details ? `aparência: ${visual.details}` : ''
      ].filter(Boolean).join('; ');
      const requirementLabels = { level: 'nível', strength: 'força', dexterity: 'destreza', intelligence: 'inteligência' };
      const requirementSummary = Object.entries(item.requirements || {})
        .filter(([, value]) => value !== null && value !== undefined && Number(value) > 0)
        .map(([key, value]) => `${requirementLabels[key] || key}: ${value}`).join(', ');
      lines.push([
        `- ${item.name} — ${typeLabels[item.type] || item.type} / ${subtypeLabels[item.subtype] || item.subtype}`,
        `raridade: ${rarityLabels[item.rarity] || item.rarity}`,
        `pasta: ${item.folderPath || gameContentFolderPath(item.type, item.subtype, item.name)}`,
        `atributos: ${stats || 'não cadastrados'}`,
        `descrição: ${item.description || 'não informada'}`,
        `detalhes visuais: ${visualSummary || 'não informados'}`,
        `requisitos: ${requirementSummary || 'não definidos'}`,
        `modelo 3D: ${model ? (model.displayName || model.name) : 'não associado'}`,
        `imagem de referência: ${image ? (image.displayName || image.name) : 'não associada'}`
      ].join(' | '));
    }
    if (items.length > 12) lines.push(`Mais ${items.length - 12} itens não incluídos neste resumo.`);
  } else {
    lines.push('Ainda não há armas ou armaduras cadastradas neste projeto.');
  }

  if (projectAssets.length) {
    lines.push('OUTROS ASSETS DO PROJETO:');
    for (const asset of projectAssets.filter(asset => !items.some(item => item.linkedAssetId === asset.id || item.linkedImageAssetId === asset.id)).slice(0, 8)) {
      lines.push(`- ${asset.displayName || asset.name} | categoria: ${asset.category} | pasta: ${asset.folderPath || 'sem pasta'} | descrição: ${asset.description || 'não informada'}`);
    }
  }

  lines.push('Observação: o assistente recebe metadados e nomes dos arquivos, não o conteúdo visual dos modelos 3D ou das imagens.');
  return lines.join('\n').slice(0, 3500);
}

function updateAssistantContextStatus() {
  const status = $('#assistant-context-status');
  if (!status) return;
  const projectId = $('#assistant-project-context').value;
  const project = state.projects.find(entry => entry.id === projectId);
  if (!project) {
    status.textContent = 'Sem projeto selecionado: conversa geral.';
    return;
  }
  const itemCount = state.gameContent.filter(item => item.projectId === projectId).length;
  status.textContent = `Contexto ativo: ${project.name} · ${itemCount} item(ns) do jogo`;
}

async function sendChat(event) {
  event.preventDefault();
  if (state.busy) return;
  const input = $('#chat-input');
  const content = input.value.trim();
  if (!content) return;
  if (!state.aiConnected || !state.aiModelAvailable || !state.aiReady) {
    toast('O ATLAS ou o modelo local ainda não está pronto. Verifique a conexão antes de enviar.', 'error');
    await refreshAiStatus();
    return;
  }
  input.value = '';
  addChatMessage('user', content);
  state.chatHistory.push({ role: 'user', content });
  state.busy = true;
  $('#chat-send').disabled = true;
  const waiting = document.createElement('div');
  waiting.className = 'message assistant-message';
  waiting.innerHTML = '<div class="message-avatar">✧</div><div class="message-content"><p>Preparando uma resposta...</p></div>';
  $('#chat-messages').append(waiting);
  $('#chat-messages').scrollTop = $('#chat-messages').scrollHeight;
  try {
    const requestMessages = state.chatHistory.map(message => ({ ...message }));
    const selectedProjectId = $('#assistant-project-context').value;
    const projectContext = buildAssistantProjectContext(selectedProjectId);
    if (projectContext && requestMessages.length) {
      const lastMessage = requestMessages.at(-1);
      lastMessage.content = `${projectContext}\n\nMENSAGEM DO USUÁRIO:\n${lastMessage.content}`;
    }
    const result = await api('/api/ai/chat', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: requestMessages })
    });
    waiting.remove();
    addChatMessage('assistant', result.answer);
    state.chatHistory.push({ role: 'assistant', content: result.answer });
  } catch (error) {
    waiting.remove();
    addChatMessage('assistant', `Não consegui obter uma resposta: ${error.message}`);
    state.chatHistory.pop();
    toast(error.message, 'error');
  } finally {
    state.busy = false;
    $('#chat-send').disabled = false;
    input.focus();
  }
}


function renderExportCenter() {
  const select = $('#export-project-select');
  const previous = select.value;
  select.innerHTML = '<option value="">Selecione um projeto</option>' + state.projects.map(project =>
    '<option value="' + escapeHtml(project.id) + '">' + escapeHtml(project.name) + '</option>'
  ).join('');
  select.value = state.projects.some(project => project.id === previous)
    ? previous
    : (state.projects[0]?.id || '');
  updateExportCenterSummary();
  refreshWorkspaceBackupSummary();
}


function resetBackupRestoreValidation() {
  validatedBackupFile = null;
  validatedBackupReport = null;
  const file = $('#backup-restore-file').files[0];
  $('#backup-validate-button').disabled = !file;
  $('#backup-restore-button').disabled = true;
  $('#backup-restore-status').textContent = file
    ? 'Arquivo alterado. Faça uma nova verificação antes de restaurar.'
    : 'Escolha um backup completo do DevForge. A validação não altera os dados atuais.';
}

async function validateWorkspaceBackup() {
  const file = $('#backup-restore-file').files[0];
  if (!file) return toast('Escolha um arquivo ZIP de backup.', 'error');
  if (!file.name.toLowerCase().endsWith('.zip')) return toast('Escolha um arquivo com extensão .zip.', 'error');
  if (file.size > 2 * 1024 * 1024 * 1024 + 32 * 1024 * 1024) return toast('O ZIP ultrapassa o limite de tamanho permitido.', 'error');
  const button = $('#backup-validate-button');
  const status = $('#backup-restore-status');
  button.disabled = true;
  button.textContent = 'Verificando...';
  $('#backup-restore-button').disabled = true;
  status.textContent = 'Enviando e conferindo a estrutura, os arquivos e os hashes SHA-256 do backup...';
  try {
    const result = await api('/api/backup/validate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/zip' },
      body: file
    });
    validatedBackupFile = file;
    validatedBackupReport = result.summary;
    const summary = result.summary;
    status.textContent = 'Backup válido · ' + summary.projectCount + ' projeto(s), ' + summary.assetCount + ' asset(s), '
      + summary.gameContentCount + ' item(ns), ' + summary.storageFileCount + ' arquivo(s) físicos · '
      + formatBytes(summary.totalBytes) + ' verificados. Criado em '
      + (summary.createdAt ? formatDate(summary.createdAt) : 'data não informada') + '.';
    $('#backup-restore-button').disabled = false;
    toast('Backup validado. Nenhum dado atual foi alterado.');
  } catch (error) {
    validatedBackupFile = null;
    validatedBackupReport = null;
    status.textContent = 'Backup rejeitado: ' + error.message + ' Os dados atuais foram preservados.';
    toast(error.message, 'error');
  } finally {
    button.disabled = false;
    button.textContent = 'Verificar backup';
  }
}

async function restoreWorkspaceBackup() {
  const file = $('#backup-restore-file').files[0];
  if (!file || file !== validatedBackupFile || !validatedBackupReport) {
    resetBackupRestoreValidation();
    return toast('Verifique novamente o arquivo antes de restaurar.', 'error');
  }
  const summary = validatedBackupReport;
  const confirmed = window.confirm(
    'Restaurar o backup de ' + summary.projectCount + ' projeto(s), ' + summary.assetCount + ' asset(s) e '
    + summary.gameContentCount + ' item(ns)?\n\nOs dados e arquivos atuais do DevForge serão substituídos. A verificação SHA-256 será repetida antes da troca.'
  );
  if (!confirmed) return;
  const button = $('#backup-restore-button');
  const validateButton = $('#backup-validate-button');
  const status = $('#backup-restore-status');
  button.disabled = true;
  validateButton.disabled = true;
  button.textContent = 'Restaurando...';
  status.textContent = 'Validando novamente e preparando uma troca protegida dos dados...';
  try {
    const result = await api('/api/backup/restore', {
      method: 'POST',
      headers: { 'Content-Type': 'application/zip' },
      body: file
    });
    validatedBackupFile = null;
    validatedBackupReport = null;
    status.textContent = 'Restauração concluída: ' + result.summary.projectCount + ' projeto(s), '
      + result.summary.assetCount + ' asset(s) e ' + result.summary.storageFileCount + ' arquivo(s) recuperados.';
    toast('Backup restaurado com sucesso. Atualizando o workspace.');
    await Promise.all([loadProjects(), loadAssets()]);
    await loadGameContent();
    renderExportCenter();
    renderOverview();
    if (state.selectedView === 'assets') renderAssets();
    if (state.selectedView === 'content') renderGameContent();
    $('#backup-restore-file').value = '';
  } catch (error) {
    status.textContent = 'A restauração não foi concluída: ' + error.message + ' O DevForge tentou preservar o estado anterior.';
    toast(error.message, 'error');
  } finally {
    button.disabled = !validatedBackupFile;
    validateButton.disabled = !$('#backup-restore-file').files[0];
    button.textContent = 'Restaurar workspace';
  }
}

async function refreshWorkspaceBackupSummary() {
  const download = $('#backup-workspace-download');
  const summaryText = $('#backup-workspace-summary');
  try {
    const report = await api('/api/backup/summary');
    const summary = report.summary;
    $('#backup-stat-projects').textContent = String(summary.projectCount);
    $('#backup-stat-assets').textContent = String(summary.assetCount);
    $('#backup-stat-files').textContent = String(summary.storageFileCount);
    $('#backup-stat-size').textContent = formatBytes(summary.totalBytes);
    const disabled = !summary.supported || !summary.withinLimit;
    download.href = disabled ? '#' : '/api/backup';
    download.setAttribute('aria-disabled', disabled ? 'true' : 'false');
    download.classList.toggle('is-disabled', disabled);
    download.tabIndex = disabled ? -1 : 0;
    summaryText.textContent = !summary.supported
      ? 'A geração de ZIP completo está disponível no Windows nesta versão.'
      : !summary.withinLimit
        ? 'O backup ultrapassa o limite de 2 GB. Reduza o armazenamento antes de gerar o pacote.'
        : `O backup vai incluir ${summary.projectCount} projeto(s), ${summary.assetCount} asset(s), ${summary.gameContentCount} item(ns) do jogo e ${summary.storageFileCount} arquivo(s) físico(s). Nada será movido ou apagado.`;
  } catch (error) {
    download.href = '#';
    download.setAttribute('aria-disabled', 'true');
    download.classList.add('is-disabled');
    download.tabIndex = -1;
    summaryText.textContent = 'Não foi possível calcular o backup: ' + error.message;
  }
}

function updateExportCenterSummary() {
  const projectId = $('#export-project-select').value;
  const project = state.projects.find(entry => entry.id === projectId);
  const assets = state.assets.filter(asset => asset.projectId === projectId);
  const items = state.gameContent.filter(item => item.projectId === projectId);
  const currentBytes = assets.reduce((total, asset) => {
    const versions = Array.isArray(asset.versions) ? asset.versions : [];
    const current = versions.find(version => Number(version.version) === Number(asset.currentVersion)) || versions.at(-1);
    return total + Number(current?.size || asset.size || 0);
  }, 0);
  const history = $('#export-include-history').checked;
  const allVersions = assets.reduce((total, asset) => {
    const versions = Array.isArray(asset.versions) && asset.versions.length ? asset.versions : [asset];
    return total + versions.reduce((sum, version) => sum + Number(version.size || 0), 0);
  }, 0);
  const expectedBytes = history ? allVersions : currentBytes;
  const exceedsLimit = expectedBytes > 2 * 1024 * 1024 * 1024;

  $('#export-project-summary').textContent = !project
    ? 'Crie ou selecione um projeto para preparar o pacote.'
    : exceedsLimit
      ? 'A estimativa ultrapassa 2 GB. Desmarque o histórico de versões ou divida o projeto antes de exportar.'
      : project.description || 'Projeto selecionado para exportação.';
  $('#export-stat-items').textContent = project ? String(items.length) : '—';
  $('#export-stat-assets').textContent = project ? String(assets.length) : '—';
  $('#export-stat-size').textContent = project ? formatBytes(expectedBytes) : '—';
  $('#export-include-history-note').textContent = history
    ? 'O pacote vai incluir todas as versões registradas de cada asset.'
    : 'O pacote vai incluir somente a versão atual de cada asset.';
  const download = $('#export-project-download');
  download.href = project
    ? '/api/projects/' + encodeURIComponent(project.id) + '/export?history=' + (history ? 'true' : 'false')
    : '#';
  const disabled = !project || exceedsLimit;
  download.setAttribute('aria-disabled', disabled ? 'true' : 'false');
  download.classList.toggle('is-disabled', disabled);
  download.tabIndex = disabled ? -1 : 0;
}

function bindEvents() {
  $$('.nav-item').forEach(button => button.addEventListener('click', () => setView(button.dataset.view)));
  $$('[data-go]').forEach(button => button.addEventListener('click', () => setView(button.dataset.go)));
  ['#new-project-top', '#new-project-list', '#empty-create-project', '#projects-create-empty'].forEach(id => $(id).addEventListener('click', openProjectModal));
  // Botões de cancelar/fechar não devem submeter o formulário nem disparar required.
  $$('[data-close-dialog]').forEach(button => {
    button.addEventListener('click', () => button.closest('dialog')?.close('cancel'));
  });
  $('#project-form').addEventListener('submit', createProject);
  $('#upload-asset-top').addEventListener('click', openUploadModal);
  $('#upload-form').addEventListener('submit', uploadAsset);
  $('#asset-integrity-check').addEventListener('click', runAssetIntegrityCheck);
  $('#asset-duplicate-check').addEventListener('click', runAssetDuplicateCheck);
  $('#asset-orphan-check').addEventListener('click', runAssetOrphanCheck);
  $('#asset-search').addEventListener('input', renderAssets);
  $('#asset-project-filter').addEventListener('change', () => {
    state.assetFolderFilter = '';
    renderAssets();
  });
  $('#asset-folder-filter').addEventListener('change', () => {
    state.assetFolderFilter = $('#asset-folder-filter').value;
    renderAssets();
  });
  $('#asset-category-filter').addEventListener('change', renderAssets);
  $('#asset-favorites-only').addEventListener('change', renderAssets);
  $('#asset-sort').addEventListener('change', renderAssets);
  $('#asset-view-grid').addEventListener('click', () => setAssetLayout('grid'));
  $('#asset-view-list').addEventListener('click', () => setAssetLayout('list'));
  $('#export-project-select').addEventListener('change', updateExportCenterSummary);
  $('#export-include-history').addEventListener('change', updateExportCenterSummary);
  $('#backup-restore-file').addEventListener('change', resetBackupRestoreValidation);
  $('#backup-validate-button').addEventListener('click', validateWorkspaceBackup);
  $('#backup-restore-button').addEventListener('click', restoreWorkspaceBackup);
  $('#game-content-new').addEventListener('click', () => openGameContentModal());
  $('#game-content-empty-new').addEventListener('click', () => openGameContentModal());
  $('#game-content-form').addEventListener('submit', saveGameContent);
  $('#game-content-modal').addEventListener('close', resetDialoguePreview);
  $('#dialogue-data-fields').addEventListener('click', handleDialogueEditorAction);
  $('#dialogue-data-fields').addEventListener('input', updateDialogueFlowFromEditor);
  $('#dialogue-data-fields').addEventListener('change', updateDialogueFlowFromEditor);
  $('#dialogue-data-fields').addEventListener('click', handleDialogueFlowNavigation);
  $('#dialogue-data-fields').addEventListener('keydown', handleDialogueFlowNavigation);
  $('#dialogue-data-fields').addEventListener('click', handleDialogueAnalysisNavigation);
  $('#dialogue-data-fields').addEventListener('click', handleDialoguePreviewAction);
  $('#content-dialogue-preview-start').addEventListener('click', startDialoguePreview);
  $('#game-content-detail-edit').addEventListener('click', () => {
    const itemId = $('#game-content-detail-edit').dataset.contentEdit;
    $('#game-content-detail-modal').close();
    openGameContentModal(itemId);
  });
  $('#game-content-detail-duplicate').addEventListener('click', () => {
    const itemId = $('#game-content-detail-modal').dataset.itemId;
    duplicateGameContent(itemId);
  });
  $('#game-content-image-item').addEventListener('change', () => {
    syncReferenceImageProviderControls();
  });
  $('#game-content-model-engine').addEventListener('change', syncModelGenerationControls);
  $('#game-content-model-generate').addEventListener('click', () => {
    const itemId = $('#game-content-detail-edit').dataset.contentEdit;
    generateGameContentModel(itemId);
  });
  $('#game-content-image-generate').addEventListener('click', () => {
    generateGameContentReferenceImage($('#game-content-image-item').value, 'workspace');
  });
  $('#game-content-reference-generate').addEventListener('click', () => {
    const itemId = $('#game-content-detail-edit').dataset.contentEdit;
    generateGameContentReferenceImage(itemId);
  });
  $('#game-content-detail-delete').addEventListener('click', () => {
    const itemId = $('#game-content-detail-delete').dataset.contentDelete;
    deleteGameContent(itemId);
  });
  $('#game-content-detail-modal').addEventListener('click', event => {
    if (event.target === $('#game-content-detail-modal')) $('#game-content-detail-modal').close('backdrop');
  });
  $('#game-content-modal').addEventListener('close', () => {
    if (state.contentGenerationBusy) clearContentSuggestion('Geração interrompida porque o formulário foi fechado.');
  });
  $('#game-content-ai-generate').addEventListener('click', () => generateGameContentSuggestion('description'));
  $('#game-content-ai-random').addEventListener('click', () => generateGameContentSuggestion('random'));
  $('#game-content-ai-apply').addEventListener('click', applyContentSuggestion);
  $('#game-content-ai-prompt').addEventListener('input', () => {
    if (state.contentSuggestion || state.contentGenerationBusy) clearContentSuggestion('Descrição alterada. Gere uma nova sugestão para usar esse texto.');
  });
  $('#game-content-project').addEventListener('change', () => {
    startContentAiSession();
    clearContentSuggestion('Projeto alterado. Gere uma nova sugestão para este projeto.');
    populateContentModelSelect($('#game-content-project').value);
    populateContentImageSelect($('#game-content-project').value);
    updateGameContentFolderPreview();
  });
  $('#game-content-type').addEventListener('change', () => {
    startContentAiSession();
    clearContentSuggestion('Tipo alterado. Gere uma nova sugestão para o novo tipo de item.');
    updateContentTypeFields();
    updateGameContentFolderPreview();
  });
  $('#game-content-subtype').addEventListener('change', () => {
    startContentAiSession();
    clearContentSuggestion('Categoria alterada. Gere uma nova sugestão para essa categoria.');
    updateGameContentFolderPreview();
  });
  $('#game-content-name').addEventListener('input', updateGameContentFolderPreview);
  $('#game-content-image').addEventListener('change', () => {
    const selected = state.assets.find(asset => asset.id === $('#game-content-image').value);
    $('#game-content-image-upload-status').textContent = selected ? `Imagem selecionada: ${selected.displayName || selected.name}` : 'Nenhuma imagem associada. Escolha um arquivo abaixo para enviar.';
  });
  $('#game-content-image-file').addEventListener('change', () => {
    const file = $('#game-content-image-file').files[0];
    if (file) $('#game-content-image-upload-status').textContent = `Pronto para enviar: ${file.name}`;
  });
  $('#game-content-upload-image').addEventListener('click', uploadGameContentReferenceImage);
  $('#game-content-generation-base-image').addEventListener('change', () => {
    const selectedId = $('#game-content-generation-base-image').value;
    const selected = state.assets.find(asset => asset.id === selectedId);
    const currentItem = state.gameContent.find(entry => entry.id === $('#game-content-detail-modal').dataset.itemId);
    const saved = state.assets.find(asset => asset.id === currentItem?.generationBaseImageAssetId);
    const confirmButton = $('#game-content-generation-base-save');
    const feedback = $('#game-content-generation-base-feedback');
    if (selected) {
      const alreadyActive = selected.id === currentItem?.generationBaseImageAssetId;
      renderGenerationBaseImagePreview(selected, alreadyActive ? 'IMAGEM-BASE ATIVA' : 'SELECIONADA · AINDA NÃO ATIVA');
      $('#game-content-generation-base-status').textContent = alreadyActive
        ? 'Esta imagem já está salva e ativa como base.'
        : 'Esta é apenas uma prévia. Confirme para salvar como base ativa.';
      confirmButton.textContent = alreadyActive ? 'IMAGEM-BASE CONFIRMADA ✓' : 'Confirmar imagem-base';
      confirmButton.disabled = alreadyActive;
      feedback.textContent = alreadyActive
        ? 'IMAGEM-BASE CONFIRMADA ✓  Esta imagem já está salva e ativa.'
        : 'IMAGEM AINDA NÃO CONFIRMADA. Clique em "Confirmar imagem-base".';
      feedback.className = alreadyActive ? 'generation-base-feedback is-confirmed' : 'generation-base-feedback is-pending';
    } else {
      if (saved) renderGenerationBaseImagePreview(saved, 'IMAGEM-BASE ATIVA');
      else renderGenerationBaseImagePreview(null, '');
      $('#game-content-generation-base-status').textContent = saved
        ? 'A base atual continua ativa. Nenhuma alteração foi feita.'
        : 'Nenhuma imagem-base ativa. Escolha uma imagem no menu ou envie um arquivo.';
      confirmButton.textContent = saved ? 'IMAGEM-BASE CONFIRMADA ✓' : 'Confirmar imagem-base';
      confirmButton.disabled = true;
      feedback.textContent = saved
        ? 'IMAGEM-BASE CONFIRMADA ✓  A base anterior continua ativa.'
        : 'Nenhuma imagem-base confirmada.';
      feedback.className = saved ? 'generation-base-feedback is-confirmed' : 'generation-base-feedback';
    }
  });
  $('#game-content-generation-base-save').onclick = saveGameContentGenerationBaseImage;
  $('#game-content-generation-base-file').addEventListener('change', () => {
    const file = $('#game-content-generation-base-file').files[0];
    if (file) $('#game-content-generation-base-status').textContent =
      'Arquivo escolhido, ainda não salvo: ' + file.name + '. Clique em "Enviar e usar como imagem-base".';
  });
  $('#game-content-generation-base-upload').addEventListener('click', uploadGameContentGenerationBaseImage);
  $('#export-project-download').addEventListener('click', event => {
    if ($('#export-project-download').getAttribute('aria-disabled') === 'true') {
      event.preventDefault();
      toast('Selecione um projeto antes de exportar.', 'error');
      return;
    }
    toast('Preparando o pacote do projeto. O download começará quando a exportação terminar.');
  });
  $('#game-content-folder-filter').addEventListener('change', renderGameContent);
  $('#assistant-project-context').addEventListener('change', updateAssistantContextStatus);
  $('#game-content-search').addEventListener('input', renderGameContent);
  $('#game-content-project-filter').addEventListener('change', () => {
    populateGameContentFolderFilter();
    renderGameContent();
  });
  $('#game-content-type-filter').addEventListener('change', () => {
    populateGameContentFolderFilter();
    renderGameContent();
  });
  $('#detail-version-select').addEventListener('change', renderAssetDetails);
  $('#upload-version').addEventListener('click', uploadAssetVersion);
  $('#restore-version').addEventListener('click', restoreAssetVersion);
  $('#asset-edit-form').addEventListener('submit', saveAssetMetadata);
  assetDetailModal.addEventListener('click', event => {
    if (event.target === assetDetailModal) assetDetailModal.close('backdrop');
  });
  $('#chat-form').addEventListener('submit', sendChat);
  $('#check-ai').addEventListener('click', refreshAiStatus);
  $('#clear-chat').addEventListener('click', () => {
    state.chatHistory = [];
    $('#chat-messages').innerHTML = '<div class="message assistant-message"><div class="message-avatar">✧</div><div class="message-content"><strong>Conversa reiniciada.</strong><p>O que você gostaria de criar?</p></div></div>';
  });
  $('#mobile-menu').addEventListener('click', () => $('#sidebar').classList.toggle('open'));
  document.addEventListener('click', event => {
    const projectDelete = event.target.closest('[data-delete-project]');
    if (projectDelete) {
      event.preventDefault();
      event.stopPropagation();
      deleteProject(projectDelete.dataset.deleteProject, projectDelete);
      return;
    }
    const favorite = event.target.closest('[data-toggle-favorite]');
    if (favorite) {
      event.preventDefault();
      event.stopPropagation();
      toggleAssetFavorite(favorite.dataset.toggleFavorite, favorite);
      return;
    }
    const contentAsset = event.target.closest('[data-content-asset]');
    if (contentAsset) {
      $('#game-content-detail-modal').close();
      openAssetDetails(contentAsset.dataset.contentAsset);
      return;
    }
    const contentDetails = event.target.closest('[data-content-details]');
    if (contentDetails) {
      openGameContentDetails(contentDetails.dataset.contentDetails);
      return;
    }
    const contentEdit = event.target.closest('[data-content-edit]');
    if (contentEdit) {
      openGameContentModal(contentEdit.dataset.contentEdit);
      return;
    }
    const contentDelete = event.target.closest('[data-content-delete]');
    if (contentDelete) {
      deleteGameContent(contentDelete.dataset.contentDelete);
      return;
    }
    const open = event.target.closest('[data-project-open]');
    if (open) checkProjectOpen(open.dataset.projectOpen);
    const remove = event.target.closest('[data-delete-asset]');
    if (remove) {
      event.preventDefault();
      deleteAsset(remove.dataset.deleteAsset);
      return;
    }
    const file = event.target.closest('[data-open-file]');
    if (file) {
      event.preventDefault();
      const asset = state.assets.find(item => item.id === file.dataset.openFile);
      if (asset) window.open(assetFileUrl(asset.id, asset.currentVersion || 1), '_blank', 'noopener');
      return;
    }
    const detail = event.target.closest('[data-asset-details]');
    if (detail) {
      openAssetDetails(detail.dataset.assetDetails);
      return;
    }
    const suggestion = event.target.closest('.suggestion-chip');
    if (suggestion) {
      $('#chat-input').value = suggestion.textContent;
      $('#chat-input').focus();
    }
  });
  document.addEventListener('keydown', event => {
    const card = event.target.closest('.project-card-open[data-project-open]');
    if (card && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      checkProjectOpen(card.dataset.projectOpen);
    }
  });
}

async function init() {
  bindEvents();
  try {
    await Promise.all([loadProjects(), loadAssets()]);
    await loadGameContent();
    renderExportCenter();
  } catch (error) {
    toast(`Não foi possível carregar os dados: ${error.message}`, 'error');
  }
  await Promise.all([refreshAiStatus(), refreshReferenceImageProviderStatus()]);
}

init();
