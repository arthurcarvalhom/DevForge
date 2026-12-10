const state = {
  projects: [],
  assets: [],
  gameContent: [],
  inventory: null,
  inventoryProjectId: '',
  inventoryBusy: false,
  inventoryLoading: false,
  inventoryProfile: null,
  inventoryProfileLoading: false,
  inventoryProfileBusy: false,
  inventoryProfileEditorDirty: false,
  inventoryExperienceBusy: false,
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

async function api(url, options = {}) {
  const response = await fetch(url, options);
  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await response.json() : null;
  if (!response.ok) throw new Error(data?.error || `Erro ${response.status}`);
  return data;
}

function toast(message, type = 'success') {
  const item = document.createElement('div');
  item.className = `toast ${type}`;
  item.textContent = message;
  $('#toast-region').append(item);
  setTimeout(() => item.remove(), 3600);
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

const GAME_CONTENT_FOLDER_GROUPS = { weapon: 'Armas', armor: 'Armaduras', character: 'Personagens', enemy: 'Inimigos', skill: 'Habilidades e Efeitos', quest: 'Missões', item: 'Itens', recipe: 'Receitas', dialogue: 'Diálogos', lore: 'Lore' };
const GAME_CONTENT_FOLDER_SUBTYPES = { sword: 'Espadas', greatsword: 'Espadões', daggers: 'Adagas', bow: 'Arcos', staff: 'Cajados', spear: 'Lanças', axe: 'Machados', mace: 'Maças', helmet: 'Capacetes', chest: 'Peitorais', gloves: 'Luvas', legs: 'Calças', boots: 'Botas', shield: 'Escudos', playable: 'Jogáveis', npc: 'NPCs', companion: 'Companheiros', merchant: 'Comerciantes', villager: 'Habitantes', beast: 'Feras', undead: 'Mortos-vivos', humanoid: 'Humanoides', demon: 'Demônios', boss: 'Chefes', construct: 'Construtos', active: 'Ativas', passive: 'Passivas', ultimate: 'Definitivas', buff: 'Bônus', debuff: 'Penalidades', heal: 'Cura', damage_over_time: 'Dano Contínuo', crowd_control: 'Controle', shield: 'Escudos', mobility: 'Mobilidade', main: 'Principais', side: 'Secundárias', daily: 'Diárias', weekly: 'Semanais', bounty: 'Contratos', event: 'Eventos', tutorial: 'Tutoriais', other: 'Outros', ore: 'Minérios', wood: 'Madeiras', stone: 'Pedras', leather: 'Couros', herb: 'Ervas', gem: 'Gemas', essence: 'Essências', crafted_material: 'Materiais Processados', potion: 'Poções', food: 'Alimentos', scroll: 'Pergaminhos', quest_item: 'Itens de Missão', currency: 'Moedas', misc: 'Diversos', smithing: 'Ferraria', alchemy: 'Alquimia', cooking: 'Culinária', refining: 'Refinamento', enchanting: 'Encantamento', greeting: 'Saudações', dialogue_quest: 'Missões', shop: 'Comércio', combat: 'Combate', farewell: 'Despedidas', ambient: 'Ambientais', choice: 'Escolhas', world: 'Mundo', history: 'História', location: 'Locais', faction: 'Facções', culture: 'Culturas', artifact: 'Artefatos', legend: 'Lendas', document: 'Documentos' };

const CONTENT_LABELS = {
  weapon: 'Arma', armor: 'Armadura', character: 'Personagem', enemy: 'Inimigo', quest: 'Missão', item: 'Item', recipe: 'Receita',
  beast: 'Fera', undead: 'Morto-vivo', humanoid: 'Humanoide', demon: 'Demônio', boss: 'Chefe', construct: 'Construto',
  active: 'Ativa', passive: 'Passiva', ultimate: 'Definitiva', buff: 'Bônus', debuff: 'Penalidade', heal: 'Cura', damage_over_time: 'Dano contínuo', crowd_control: 'Controle', shield: 'Escudo', mobility: 'Mobilidade', skill: 'Habilidade / efeito',
  main: 'Principal', side: 'Secundária', daily: 'Diária', weekly: 'Semanal', bounty: 'Contrato', event: 'Evento', tutorial: 'Tutorial',
  playable: 'Personagem jogável', npc: 'NPC', companion: 'Companheiro', merchant: 'Comerciante', villager: 'Habitante',
  sword: 'Espada', greatsword: 'Espadão', daggers: 'Adagas', bow: 'Arco', staff: 'Cajado',
  spear: 'Lança', axe: 'Machado', mace: 'Maça',
  helmet: 'Capacete', chest: 'Peitoral', gloves: 'Luvas', legs: 'Calças', boots: 'Botas', shield: 'Escudo', other: 'Outro',
  ore: 'Minério', wood: 'Madeira', stone: 'Pedra', leather: 'Couro', herb: 'Erva', gem: 'Gema', essence: 'Essência', crafted_material: 'Material processado', potion: 'Poção', food: 'Alimento', scroll: 'Pergaminho', quest_item: 'Item de missão', currency: 'Moeda', misc: 'Diversos',
  smithing: 'Ferraria', alchemy: 'Alquimia', cooking: 'Culinária', refining: 'Refinamento', enchanting: 'Encantamento',
  common: 'Comum', uncommon: 'Incomum', rare: 'Raro', epic: 'Épico', legendary: 'Lendário',
  dialogue: 'Diálogo', lore: 'Lore',
  greeting: 'Saudação', dialogue_quest: 'Diálogo de missão', shop: 'Comércio', combat: 'Combate', farewell: 'Despedida', ambient: 'Ambiental', choice: 'Escolha',
  world: 'Mundo', history: 'História', location: 'Local', faction: 'Facção', culture: 'Cultura', artifact: 'Artefato', legend: 'Lenda', document: 'Documento'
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
    if (!response.ok) throw new Error(result.error || 'Não foi possível enviar a imagem-base.');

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
    if (!response.ok) throw new Error(result.error || 'Não foi possível enviar a imagem.');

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

function inventoryItemsForProject(projectId) {
  return state.gameContent.filter(item => item.projectId === projectId && item.type === 'item')
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

function inventoryRecipesForProject(projectId) {
  return state.gameContent.filter(item => item.projectId === projectId && item.type === 'recipe')
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

function openInventoryModal() {
  const select = $('#inventory-project');
  const previous = $('#game-content-project-filter').value;
  select.innerHTML = state.projects.map(project =>
    '<option value="' + escapeHtml(project.id) + '">' + escapeHtml(project.name) + '</option>'
  ).join('');
  const projectId = state.projects.some(project => project.id === previous)
    ? previous
    : (state.projects[0]?.id || '');
  select.value = projectId;
  state.inventoryProjectId = projectId;
  state.inventory = null;
  state.inventoryProfile = null;
  state.inventoryProfileEditorDirty = false;
  $('#game-content-inventory-modal').showModal();
  renderInventoryPanel();
  renderInventoryProfileEditor();
  if (projectId) {
    loadProjectInventory(projectId);
    loadProjectProfile(projectId);
  }
}

async function loadProjectInventory(projectId) {
  if (!projectId) {
    state.inventoryProjectId = '';
    state.inventory = null;
    state.inventoryProfile = null;
    state.inventoryProfileEditorDirty = false;
    renderInventoryPanel();
    renderInventoryProfileEditor();
    return;
  }
  state.inventoryProjectId = projectId;
  state.inventoryLoading = true;
  renderInventoryPanel();
  try {
    const result = await api('/api/projects/' + encodeURIComponent(projectId) + '/inventory');
    if ($('#inventory-project').value !== projectId) return;
    state.inventory = result;
  } catch (error) {
    if ($('#inventory-project').value === projectId) {
      state.inventory = null;
      $('#inventory-status').textContent = 'Não foi possível carregar o inventário: ' + error.message;
      toast('Falha ao carregar inventário: ' + error.message, 'error');
    }
  } finally {
    state.inventoryLoading = false;
    renderInventoryPanel();
  }
}

function renderInventoryPanel() {
  const projectId = $('#inventory-project').value;
  const project = state.projects.find(entry => entry.id === projectId);
  const items = inventoryItemsForProject(projectId);
  const recipes = inventoryRecipesForProject(projectId);
  const inventory = state.inventory?.projectId === projectId ? state.inventory : null;
  const stock = inventory?.items || [];
  const totalUnits = stock.reduce((sum, entry) => sum + entry.quantity, 0);
  const recipeSelect = $('#inventory-recipe-select');
  const selectedRecipe = recipeSelect.value;
  const itemSelect = $('#inventory-adjust-item');
  const selectedItem = itemSelect.value;

  $('#inventory-project-name').textContent = project?.name || 'Nenhum projeto selecionado';
  $('#inventory-stat-types').textContent = String(stock.length);
  $('#inventory-stat-units').textContent = totalUnits.toLocaleString('pt-BR');
  $('#inventory-stat-crafts').textContent = String(inventory?.history?.length || 0);
  $('#inventory-currency-balance').textContent = (Number(inventory?.currencyBalance) || 0).toLocaleString('pt-BR') + ' moedas';
  $('#inventory-currency-submit').disabled = state.inventoryBusy || !projectId;
  $('#inventory-status').textContent = state.inventoryLoading
    ? 'Atualizando o estoque do projeto...'
    : (project ? 'Estoque salvo localmente neste projeto.' : 'Crie um projeto antes de usar o inventário.');
  renderInventoryProfileEditor();

  itemSelect.innerHTML = items.length
    ? items.map(item => '<option value="' + escapeHtml(item.id) + '">' + escapeHtml(item.name) + ' · ' + escapeHtml(CONTENT_LABELS[item.subtype] || item.subtype) + '</option>').join('')
    : '<option value="">Cadastre um Item no Game Content Studio primeiro</option>';
  if (items.some(item => item.id === selectedItem)) itemSelect.value = selectedItem;

  recipeSelect.innerHTML = recipes.length
    ? recipes.map(recipe => '<option value="' + escapeHtml(recipe.id) + '">' + escapeHtml(recipe.name) + '</option>').join('')
    : '<option value="">Cadastre uma Receita no Game Content Studio primeiro</option>';
  if (recipes.some(recipe => recipe.id === selectedRecipe)) recipeSelect.value = selectedRecipe;

  $('#inventory-adjust-submit').disabled = state.inventoryBusy || !projectId || !items.length;
  $('#inventory-craft-submit').disabled = state.inventoryBusy || !projectId || !recipes.length || !inventory;
  $('#inventory-list').innerHTML = state.inventoryLoading && !inventory
    ? '<div class="inventory-empty">Carregando estoque...</div>'
    : (stock.length
      ? stock.map(entry => {
          const weight = Number(entry.weight) || 0;
          return '<article class="inventory-item-row">' +
            '<div class="inventory-item-main"><strong>' + escapeHtml(entry.name) + '</strong><small>' +
              escapeHtml(CONTENT_LABELS[entry.subtype] || entry.subtype) +
              (weight > 0 ? ' · peso unitário ' + escapeHtml(formatGameNumber(weight)) : '') +
            '</small></div>' +
            '<strong class="inventory-item-quantity">' + Number(entry.quantity).toLocaleString('pt-BR') + ' <small>un.</small></strong>' +
            '<div class="inventory-item-actions">' +
              '<button class="inventory-quantity-button" type="button" data-inventory-adjust="' + escapeHtml(entry.itemId) + '" data-delta="-1" aria-label="Retirar uma unidade de ' + escapeHtml(entry.name) + '" ' + (entry.quantity <= 1 || state.inventoryBusy ? 'disabled' : '') + '>−</button>' +
              '<button class="inventory-quantity-button" type="button" data-inventory-adjust="' + escapeHtml(entry.itemId) + '" data-delta="1" aria-label="Adicionar uma unidade de ' + escapeHtml(entry.name) + '" ' + (state.inventoryBusy ? 'disabled' : '') + '>＋</button>' +
            '</div></article>';
        }).join('')
      : '<div class="inventory-empty"><strong>Estoque vazio</strong><span>Adicione itens do catálogo usando o formulário abaixo.</span></div>');

  const currencyHistory = inventory?.currencyHistory || [];
  $('#inventory-currency-history').innerHTML = currencyHistory.length
    ? currencyHistory.slice(0, 8).map(entry => {
        const date = new Date(entry.createdAt);
        const dateLabel = Number.isNaN(date.getTime()) ? 'Data não disponível' :
          new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(date);
        const amount = Number(entry.amount) || 0;
        const label = entry.type === 'quest_reward' ? 'Missão: ' + (entry.sourceName || 'Recompensa') : (entry.sourceName || 'Ajuste manual');
        return '<div class="inventory-currency-history-row"><span><strong>' + escapeHtml(label) + '</strong><small>' + dateLabel + '</small></span><b class="' + (amount >= 0 ? 'is-credit' : 'is-debit') + '">' + (amount >= 0 ? '+' : '−') + Math.abs(amount).toLocaleString('pt-BR') + '</b></div>';
      }).join('')
    : '<div class="inventory-empty">As movimentações de moedas aparecerão aqui.</div>';

  const history = inventory?.history || [];
  $('#inventory-history').innerHTML = history.length
    ? history.map(entry => {
        const date = new Date(entry.createdAt);
        const dateLabel = Number.isNaN(date.getTime()) ? 'Data não disponível' :
          new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(date);
        const consumed = (entry.consumed || []).map(line => escapeHtml(line.name) + ' × ' + Number(line.quantity).toLocaleString('pt-BR')).join(' · ');
        const produced = (entry.produced || []).map(line => escapeHtml(line.name) + ' × ' + Number(line.quantity).toLocaleString('pt-BR')).join(' · ');
        return '<article class="inventory-history-row">' +
          '<div><strong>' + escapeHtml(entry.recipeName || 'Fabricação') + '</strong><small>' + dateLabel + ' · lote de ' + Number(entry.quantity || 1).toLocaleString('pt-BR') + '</small></div>' +
          '<div class="inventory-history-flow"><span><b>−</b> ' + (consumed || 'Sem ingredientes') + '</span><span><b>+</b> ' + (produced || 'Sem resultados') + '</span></div>' +
        '</article>';
      }).join('')
    : '<div class="inventory-empty">As fabricações deste projeto aparecerão aqui.</div>';

  renderInventoryRecipePreview();
}

function renderInventoryRecipePreview() {
  const projectId = $('#inventory-project').value;
  const recipe = inventoryRecipesForProject(projectId).find(item => item.id === $('#inventory-recipe-select').value);
  const inventory = state.inventory?.projectId === projectId ? state.inventory : null;
  const stock = new Map((inventory?.items || []).map(entry => [entry.itemId, Number(entry.quantity) || 0]));
  const count = Math.max(1, Math.min(999, Number($('#inventory-craft-quantity').value) || 1));
  const items = inventoryItemsForProject(projectId);
  if (!recipe) {
    $('#inventory-recipe-preview').innerHTML = '<div class="inventory-empty">Selecione uma receita cadastrada para conferir materiais e resultados.</div>';
    $('#inventory-craft-submit').disabled = true;
    return;
  }
  const ingredients = recipe.recipeData?.ingredients || [];
  const outputs = recipe.recipeData?.outputs || [];
  const missing = ingredients.filter(line => (stock.get(line.itemId) || 0) < line.quantity * count);
  const profile = state.inventoryProfile?.projectId === projectId ? state.inventoryProfile.profile : null;
  const profileCharacter = profile ? state.gameContent.find(item => item.id === profile.characterId && item.projectId === projectId && item.type === 'character' && item.subtype === 'playable') : null;
  const progressionErrors = [];
  if ((recipe.recipeData?.minLevel || 0) > 0) {
    if (!profileCharacter) progressionErrors.push('Configure um personagem jogável no perfil.');
    else if (Number(profile.level || 0) < Number(recipe.recipeData.minLevel)) progressionErrors.push('Nível ' + recipe.recipeData.minLevel + ' necessário; seu nível é ' + profile.level + '.');
  }
  if (recipe.recipeData?.requiredSkillId) {
    if (!profileCharacter) progressionErrors.push('Selecione e salve um personagem para verificar a habilidade exigida.');
    else if (!(profile.skillIds || []).includes(recipe.recipeData.requiredSkillId)) progressionErrors.push('Aprenda a habilidade ' + (recipe.recipeData.requiredSkillName || 'exigida') + ' no perfil.');
  }
  const ingredientMarkup = ingredients.map(line => {
    const available = stock.get(line.itemId) || 0;
    const required = line.quantity * count;
    const itemName = items.find(item => item.id === line.itemId)?.name || line.name;
    const enough = available >= required;
    return '<div class="inventory-recipe-line ' + (enough ? 'is-ready' : 'is-missing') + '"><span>' + escapeHtml(itemName) + '</span><strong>' + available.toLocaleString('pt-BR') + ' / ' + required.toLocaleString('pt-BR') + '</strong></div>';
  }).join('');
  const outputMarkup = outputs.map(line => {
    const itemName = items.find(item => item.id === line.itemId)?.name || line.name;
    return '<div class="inventory-recipe-line is-output"><span>' + escapeHtml(itemName) + '</span><strong>+' + (line.quantity * count).toLocaleString('pt-BR') + '</strong></div>';
  }).join('');
  const data = recipe.recipeData || {};
  const info = [
    data.station ? 'Estação: ' + escapeHtml(data.station) : '',
    data.requiredSkillName ? 'Habilidade: ' + escapeHtml(data.requiredSkillName) : '',
    Number(data.minLevel) > 0 ? 'Nível mínimo: ' + Number(data.minLevel) : '',
    Number(data.craftingTimeSeconds) > 0 ? 'Tempo cadastrado: ' + escapeHtml(formatGameNumber(data.craftingTimeSeconds)) + ' s' : ''
  ].filter(Boolean).join(' · ');
  $('#inventory-recipe-preview').innerHTML =
    '<div class="inventory-recipe-groups">' +
      '<div><strong class="inventory-recipe-heading">Materiais necessários</strong>' + (ingredientMarkup || '<p class="inventory-empty">Nenhum ingrediente definido.</p>') + '</div>' +
      '<div><strong class="inventory-recipe-heading">Você receberá</strong>' + (outputMarkup || '<p class="inventory-empty">Nenhum resultado definido.</p>') + '</div>' +
    '</div>' +
    (info ? '<small class="inventory-recipe-meta">' + info + '</small>' : '') +
    (data.craftingTimeSeconds > 0 ? '<small class="inventory-recipe-meta">Tempo de fabricação cadastrado: ' + escapeHtml(formatGameNumber(data.craftingTimeSeconds)) + ' s. O tempo ainda é apenas informativo.</small>' : '') +
    (data.station ? '<small class="inventory-recipe-meta">Estação exigida: ' + escapeHtml(data.station) + '. A validação da estação física será integrada posteriormente.</small>' : '') +
    (progressionErrors.length ? '<p class="inventory-craft-readiness is-missing">' + progressionErrors.map(escapeHtml).join(' ') + '</p>' : '<p class="inventory-craft-readiness is-ready">Nível e habilidade atendidos.</p>') +
    '<p class="inventory-craft-readiness ' + (missing.length ? 'is-missing' : 'is-ready') + '">' + (missing.length ? 'Faltam materiais para este lote.' : 'Materiais suficientes para fabricar este lote.') + '</p>';
  $('#inventory-craft-submit').disabled = state.inventoryBusy || !inventory || !ingredients.length || !outputs.length || missing.length > 0 || progressionErrors.length > 0;
}


async function loadProjectProfile(projectId) {
  if (!projectId) return;
  state.inventoryProfileLoading = true;
  renderInventoryProfileEditor();
  try {
    const result = await api('/api/projects/' + encodeURIComponent(projectId) + '/profile');
    if ($('#inventory-project').value !== projectId) return;
    state.inventoryProfile = result;
    state.inventoryProfileEditorDirty = false;
  } catch (error) {
    if ($('#inventory-project').value === projectId) {
      state.inventoryProfile = null;
      $('#inventory-profile-status').textContent = 'Não foi possível carregar o perfil: ' + error.message;
      toast('Falha ao carregar perfil: ' + error.message, 'error');
    }
  } finally {
    state.inventoryProfileLoading = false;
    renderInventoryProfileEditor();
    renderInventoryRecipePreview();
  }
}

function profileSkillRequirements(skill, character, level, allocatedAttributes = {}) {
  const requirements = skill.requirements || {};
  const stats = character?.stats || {};
  const checks = [
    ['level', 'nível', level],
    ['strength', 'força', (Number(stats.strength) || 0) + (Number(allocatedAttributes.strength) || 0)],
    ['dexterity', 'destreza', (Number(stats.dexterity) || 0) + (Number(allocatedAttributes.dexterity) || 0)],
    ['intelligence', 'inteligência', (Number(stats.intelligence) || 0) + (Number(allocatedAttributes.intelligence) || 0)]
  ];
  return checks
    .filter(([key, , actual]) => requirements[key] !== null && requirements[key] !== undefined && Number(requirements[key]) > actual)
    .map(([key, label]) => label + ' ' + requirements[key]);
}

function buildProfileDerivedStatsForDisplay(character, allocatedAttributes = {}) {
  const base = character?.stats || {};
  const strength = Math.max(0, Math.floor(Number(allocatedAttributes.strength) || 0));
  const dexterity = Math.max(0, Math.floor(Number(allocatedAttributes.dexterity) || 0));
  const intelligence = Math.max(0, Math.floor(Number(allocatedAttributes.intelligence) || 0));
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

function renderInventoryProfileEditor() {
  const projectId = $('#inventory-project').value;
  const characters = state.gameContent.filter(item => item.projectId === projectId && item.type === 'character' && item.subtype === 'playable')
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  const skills = state.gameContent.filter(item => item.projectId === projectId && item.type === 'skill')
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  const saved = state.inventoryProfile?.projectId === projectId ? state.inventoryProfile.profile : null;
  const keepDraft = state.inventoryProfileEditorDirty && Boolean($('#inventory-profile-character').options.length);
  const oldCharacterId = keepDraft ? $('#inventory-profile-character').value : '';
  const oldLevel = keepDraft ? $('#inventory-profile-level').value : '';
  const skillsContainer = $('#inventory-profile-skills');
  const oldChecked = keepDraft && skillsContainer
    ? [...skillsContainer.querySelectorAll('[data-profile-skill]:checked')].map(input => input.value)
    : [];
  const hasExistingSkillControls = keepDraft && Boolean(skillsContainer?.querySelector('[data-profile-skill]'));
  const characterId = keepDraft && characters.some(item => item.id === oldCharacterId)
    ? oldCharacterId
    : (saved?.characterId || characters[0]?.id || '');
  const level = keepDraft ? (Number(oldLevel) || 1) : (Number(saved?.level) || 1);
  const selectedSkills = hasExistingSkillControls ? oldChecked : (saved?.skillIds || []);
  const character = characters.find(item => item.id === characterId) || null;
  const hasSavedCharacter = saved?.characterId === characterId;
  const allocatedAttributes = hasSavedCharacter ? (saved?.allocatedAttributes || {}) : {};
  const attributePoints = hasSavedCharacter ? Math.max(0, Number(saved?.attributePoints) || 0) : 0;

  $('#inventory-profile-character').innerHTML = characters.length
    ? characters.map(item => '<option value="' + escapeHtml(item.id) + '">' + escapeHtml(item.name) + '</option>').join('')
    : '<option value="">Cadastre um personagem jogável primeiro</option>';
  $('#inventory-profile-character').value = characterId;
  $('#inventory-profile-level').value = level;
  const stats = character?.stats || {};
  $('#inventory-profile-stats').innerHTML = character
    ? [['Força', 'strength'], ['Destreza', 'dexterity'], ['Inteligência', 'intelligence']].map(([label, key]) => {
        const base = Number(stats[key]) || 0;
        const bonus = Number(allocatedAttributes[key]) || 0;
        return '<span><small>' + label + ' · base ' + formatGameNumber(base) + (bonus ? ' +' + formatGameNumber(bonus) : '') + '</small><strong>' + escapeHtml(formatGameNumber(base + bonus)) + '</strong></span>';
      }).join('') +
      [['Vida', stats.health], ['Stamina', stats.stamina]].map(row => '<span><small>' + row[0] + '</small><strong>' + escapeHtml(formatGameNumber(row[1] || 0)) + '</strong></span>').join('')
    : '<p class="inventory-empty">Selecione um personagem jogável para usar os atributos-base.</p>';

  $('#inventory-profile-attribute-points').textContent = attributePoints.toLocaleString('pt-BR');
  const attributeRows = [['strength', 'Força'], ['dexterity', 'Destreza'], ['intelligence', 'Inteligência']];
  $('#inventory-profile-attributes').innerHTML = character
    ? attributeRows.map(([key, label]) => {
        const base = Number(stats[key]) || 0;
        const bonus = Number(allocatedAttributes[key]) || 0;
        const effective = base + bonus;
        const disabled = !saved || attributePoints < 1 || state.inventoryProfileEditorDirty || state.inventoryProfileBusy || state.inventoryExperienceBusy || effective >= 9999;
        return '<div class="inventory-attribute-row"><span><strong>' + label + '</strong><small>Base ' + formatGameNumber(base) + ' · distribuído +' + formatGameNumber(bonus) + '</small></span>' +
          '<strong>' + escapeHtml(formatGameNumber(effective)) + '</strong>' +
          '<button class="button button-secondary" type="button" data-profile-allocate="' + key + '" ' + (disabled ? 'disabled' : '') + '>+1</button></div>';
      }).join('')
    : '<div class="inventory-empty">Selecione um personagem jogável para distribuir pontos.</div>';

  const derived = buildProfileDerivedStatsForDisplay(character, allocatedAttributes);
  const derivedRows = [
    ['Vida máxima', derived.maxHealth, ''],
    ['Stamina máxima', derived.maxStamina, ''],
    ['Defesa', derived.defense, ''],
    ['Mana', derived.mana, ''],
    ['Ataque físico', derived.physicalAttack, ''],
    ['Poder mágico', derived.magicPower, ''],
    ['Chance crítica', derived.criticalChance, '%']
  ];
  $('#inventory-profile-derived-stats').innerHTML = character
    ? derivedRows.map(([label, value, suffix]) =>
        '<span><small>' + label + '</small><strong>' + escapeHtml(formatGameNumber(value)) + suffix + '</strong></span>'
      ).join('')
    : '<div class="inventory-empty">Selecione um personagem para calcular os atributos secundários.</div>';

  skillsContainer.innerHTML = skills.length
    ? skills.map(skill => {
        const unmet = character ? profileSkillRequirements(skill, character, level, allocatedAttributes) : ['selecione um personagem'];
        const eligible = unmet.length === 0;
        const checked = eligible && selectedSkills.includes(skill.id);
        const requirementLabels = [
          skill.requirements?.level ? 'nível ' + skill.requirements.level : '',
          skill.requirements?.strength ? 'força ' + skill.requirements.strength : '',
          skill.requirements?.dexterity ? 'destreza ' + skill.requirements.dexterity : '',
          skill.requirements?.intelligence ? 'inteligência ' + skill.requirements.intelligence : ''
        ].filter(Boolean).join(' · ');
        return '<label class="inventory-profile-skill ' + (eligible ? '' : 'is-locked') + '">' +
          '<input type="checkbox" data-profile-skill value="' + escapeHtml(skill.id) + '" ' + (checked ? 'checked' : '') + ' ' + (eligible ? '' : 'disabled') + ' />' +
          '<span><strong>' + escapeHtml(skill.name) + '</strong><small>' +
            escapeHtml(requirementLabels || 'Sem requisitos adicionais') +
            (eligible ? '' : ' · Bloqueada: ' + escapeHtml(unmet.join(', '))) +
          '</small></span><em>' + (checked ? 'Aprendida' : (eligible ? 'Disponível' : 'Bloqueada')) + '</em></label>';
      }).join('')
    : '<div class="inventory-empty">Cadastre Habilidades / efeitos no Game Content Studio para liberá-las neste perfil.</div>';

  const completedQuestIds = saved?.completedQuestIds || [];
  const xpSources = state.gameContent.filter(item => item.projectId === projectId &&
    ((item.type === 'enemy' && Number(item.stats?.xpReward) > 0) ||
     (item.type === 'quest' && Number(item.questData?.experienceReward) > 0)))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  const selectedXpSource = $('#inventory-xp-source').value;
  $('#inventory-xp-source').innerHTML = xpSources.length
    ? xpSources.map(item => {
        const isQuest = item.type === 'quest';
        const amount = isQuest ? Number(item.questData.experienceReward) : Number(item.stats.xpReward);
        const completed = isQuest && item.questData?.repeatable !== true && completedQuestIds.includes(item.id);
        return '<option value="' + item.type + ':' + escapeHtml(item.id) + '" ' + (completed ? 'disabled' : '') + '>' +
          escapeHtml(item.name) + ' · +' + amount.toLocaleString('pt-BR') + ' XP' +
          (completed ? ' · recompensa recebida' : (isQuest && item.questData?.repeatable === true ? ' · repetível' : '')) +
        '</option>';
      }).join('')
    : '<option value="">Cadastre um inimigo ou missão com XP</option>';
  if ([...$('#inventory-xp-source').options].some(option => option.value === selectedXpSource && !option.disabled)) {
    $('#inventory-xp-source').value = selectedXpSource;
  }
  const experience = Math.max(0, Number(saved?.experience) || 0);
  const totalExperience = Math.max(0, Number(saved?.totalExperience) || 0);
  const xpNeeded = saved && Number(saved.level) < 9999 ? Number(saved.level) * 100 : 0;
  const percent = xpNeeded > 0 ? Math.max(0, Math.min(100, experience / xpNeeded * 100)) : (saved ? 100 : 0);
  $('#inventory-profile-xp-level').textContent = saved ? 'Nível ' + saved.level : 'Sem perfil';
  $('#inventory-profile-xp-value').textContent = saved
    ? (Number(saved.level) >= 9999 ? 'Nível máximo' : experience.toLocaleString('pt-BR') + ' / ' + xpNeeded.toLocaleString('pt-BR') + ' XP')
    : 'Salve o perfil para iniciar';
  $('#inventory-profile-xp-progress').style.width = percent + '%';
  $('#inventory-profile-xp-progress').parentElement.setAttribute('aria-valuenow', String(Math.round(percent)));
  $('#inventory-profile-xp-total').textContent = totalExperience.toLocaleString('pt-BR') + ' XP total';
  const xpHistory = Array.isArray(saved?.experienceHistory) ? saved.experienceHistory.slice(-5).reverse() : [];
  $('#inventory-profile-xp-history').innerHTML = xpHistory.length
    ? xpHistory.map(entry => {
        const date = new Date(entry.createdAt);
        const dateLabel = Number.isNaN(date.getTime()) ? 'Data não disponível' :
          new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(date);
        return '<div class="inventory-xp-history-row"><span><strong>' + escapeHtml(entry.sourceName || 'Recompensa') + '</strong><small>' +
          (entry.sourceType === 'quest' ? 'Missão' : 'Inimigo') + ' · ' + dateLabel +
          (Number(entry.currencyReward) > 0 ? ' · +' + Number(entry.currencyReward).toLocaleString('pt-BR') + ' moedas' : '') +
        '</small></span><span>+' + Number(entry.amount).toLocaleString('pt-BR') + ' XP' +
          (entry.levelsGained > 0 ? ' · +' + entry.levelsGained + ' nível(is)' : '') +
        '</span></div>';
      }).join('')
    : '<div class="inventory-empty">As recompensas de XP aparecerão aqui.</div>';
  $('#inventory-xp-award').disabled = !saved || state.inventoryProfileEditorDirty || state.inventoryExperienceBusy ||
    !xpSources.some(item => !(item.type === 'quest' && item.questData?.repeatable !== true && completedQuestIds.includes(item.id)));

  $('#inventory-profile-status').textContent = state.inventoryProfileLoading
    ? 'Carregando o perfil salvo...'
    : (saved
      ? 'Perfil salvo. Altere personagem, nível ou habilidades e salve para aplicar.'
      : 'Nenhum perfil salvo. Selecione um personagem e salve para ativar os requisitos de progressão.');
  $('#inventory-profile-save').disabled = state.inventoryProfileLoading || state.inventoryProfileBusy || !character;
}


async function allocateProfileAttribute(attribute) {
  const projectId = $('#inventory-project').value;
  if (!projectId || state.inventoryProfileEditorDirty) return toast('Salve as alterações do perfil antes de distribuir atributos.', 'error');
  if (!['strength', 'dexterity', 'intelligence'].includes(attribute)) return;
  state.inventoryProfileBusy = true;
  renderInventoryProfileEditor();
  try {
    const result = await api('/api/projects/' + encodeURIComponent(projectId) + '/profile/attributes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ attribute, points: 1 })
    });
    state.inventoryProfile = { projectId, profile: result.profile, character: result.character, effectiveStats: result.effectiveStats };
    toast('Ponto distribuído em ' + ({ strength: 'força', dexterity: 'destreza', intelligence: 'inteligência' }[attribute]) + '.');
  } catch (error) {
    toast(error.message, 'error');
  } finally {
    state.inventoryProfileBusy = false;
    renderInventoryProfileEditor();
    renderInventoryRecipePreview();
  }
}

async function saveInventoryProfile(event) {
  event.preventDefault();
  const projectId = $('#inventory-project').value;
  const characterId = $('#inventory-profile-character').value;
  const level = Number($('#inventory-profile-level').value);
  const skillIds = [...$('#inventory-profile-skills').querySelectorAll('[data-profile-skill]:checked')].map(input => input.value);
  if (!projectId || !characterId) return toast('Cadastre e selecione um personagem jogável primeiro.', 'error');
  if (!Number.isInteger(level) || level < 1 || level > 9999) return toast('O nível precisa ser um inteiro entre 1 e 9.999.', 'error');
  state.inventoryProfileBusy = true;
  renderInventoryProfileEditor();
  try {
    const result = await api('/api/projects/' + encodeURIComponent(projectId) + '/profile', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ characterId, level, skillIds })
    });
    state.inventoryProfile = result;
    state.inventoryProfileEditorDirty = false;
    toast('Perfil de personagem salvo.');
  } catch (error) {
    toast(error.message, 'error');
  } finally {
    state.inventoryProfileBusy = false;
    renderInventoryProfileEditor();
    renderInventoryRecipePreview();
  }
}


async function awardInventoryExperience() {
  const projectId = $('#inventory-project').value;
  if (state.inventoryProfileEditorDirty) return toast('Salve o perfil antes de conceder XP.', 'error');
  const selected = $('#inventory-xp-source').value;
  const separator = selected.indexOf(':');
  if (!projectId || separator <= 0) return toast('Selecione um inimigo ou missão com recompensa de XP.', 'error');
  state.inventoryExperienceBusy = true;
  renderInventoryProfileEditor();
  try {
    const result = await api('/api/projects/' + encodeURIComponent(projectId) + '/profile/experience', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sourceType: selected.slice(0, separator), sourceId: selected.slice(separator + 1) })
    });
    state.inventoryProfile = { projectId, profile: result.profile, character: result.character };
    state.inventoryProfileEditorDirty = false;
    const gainedLevels = Number(result.award?.levelsGained) || 0;
    const receivedItems = Array.isArray(result.inventoryRewards) ? result.inventoryRewards : [];
    const receivedCurrency = Number(result.currencyReward?.amount) || 0;
    if (receivedItems.length || receivedCurrency > 0) await loadProjectInventory(projectId);
    const itemSummary = receivedItems.length
      ? ' Itens recebidos: ' + receivedItems.map(reward => reward.name + ' × ' + reward.quantity).join(', ') + '.'
      : '';
    const currencySummary = receivedCurrency > 0 ? ' +' + receivedCurrency.toLocaleString('pt-BR') + ' moedas.' : '';
    toast('+' + Number(result.award?.amount || 0).toLocaleString('pt-BR') + ' XP concedido.' +
      (gainedLevels > 0 ? ' Você avançou ' + gainedLevels + ' nível(is)!' : '') + currencySummary + itemSummary);
  } catch (error) {
    toast(error.message, 'error');
  } finally {
    state.inventoryExperienceBusy = false;
    renderInventoryProfileEditor();
    renderInventoryRecipePreview();
  }
}

async function adjustProjectInventory(itemId, delta) {
  const projectId = $('#inventory-project').value;
  if (!projectId || !itemId || !Number.isInteger(delta) || delta === 0) return;
  state.inventoryBusy = true;
  renderInventoryPanel();
  try {
    await api('/api/projects/' + encodeURIComponent(projectId) + '/inventory/adjust', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ itemId, delta })
    });
    await loadProjectInventory(projectId);
    toast('Estoque atualizado.');
  } catch (error) {
    toast(error.message, 'error');
  } finally {
    state.inventoryBusy = false;
    renderInventoryPanel();
  }
}

async function submitInventoryAdjustment(event) {
  event.preventDefault();
  const itemId = $('#inventory-adjust-item').value;
  const delta = Number($('#inventory-adjust-delta').value);
  if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 999999) {
    return toast('Informe uma quantidade inteira entre -999.999 e 999.999, diferente de zero.', 'error');
  }
  await adjustProjectInventory(itemId, delta);
  $('#inventory-adjust-delta').value = '1';
}

async function submitInventoryCurrencyAdjustment(event) {
  event.preventDefault();
  const projectId = $('#inventory-project').value;
  const delta = Number($('#inventory-currency-delta').value);
  const note = $('#inventory-currency-note').value.trim();
  if (!projectId) return toast('Selecione um projeto primeiro.', 'error');
  if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 999999) {
    return toast('Informe uma alteração inteira entre -999.999 e 999.999, diferente de zero.', 'error');
  }
  state.inventoryBusy = true;
  renderInventoryPanel();
  try {
    await api('/api/projects/' + encodeURIComponent(projectId) + '/inventory/currency/adjust', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ delta, note })
    });
    await loadProjectInventory(projectId);
    $('#inventory-currency-delta').value = '1';
    $('#inventory-currency-note').value = '';
    toast(delta > 0 ? 'Moedas adicionadas à carteira.' : 'Moedas retiradas da carteira.');
  } catch (error) {
    toast(error.message, 'error');
  } finally {
    state.inventoryBusy = false;
    renderInventoryPanel();
  }
}

async function submitInventoryCraft(event) {
  event.preventDefault();
  const projectId = $('#inventory-project').value;
  const recipeId = $('#inventory-recipe-select').value;
  const quantity = Number($('#inventory-craft-quantity').value);
  if (!projectId || !recipeId || !Number.isInteger(quantity) || quantity < 1 || quantity > 999) {
    return toast('Selecione uma receita e informe um lote inteiro de 1 a 999.', 'error');
  }
  state.inventoryBusy = true;
  renderInventoryPanel();
  try {
    const result = await api('/api/projects/' + encodeURIComponent(projectId) + '/craft', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ recipeId, quantity })
    });
    await loadProjectInventory(projectId);
    toast('Fabricação concluída: ' + (result.transaction?.recipeName || 'receita') + ' × ' + quantity + '.');
  } catch (error) {
    toast(error.message, 'error');
  } finally {
    state.inventoryBusy = false;
    renderInventoryPanel();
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
  const enemyData = item.enemyData || {};
  const itemData = item.itemData || {};
  const recipeData = item.recipeData || {};
  const dialogueData = item.dialogueData || {};
  const loreData = item.loreData || {};
  const statRows = ['quest', 'item', 'recipe', 'dialogue', 'lore'].includes(item.type) ? [] : item.type === 'weapon'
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
  const isVisualOnlyContent = ['skill', 'quest', 'recipe', 'dialogue', 'lore'].includes(item.type);
  $('#game-content-detail-model').closest('.content-detail-preview-panel')?.classList.toggle('hidden', isVisualOnlyContent);
  $('#game-content-model-generator').classList.toggle('hidden', isVisualOnlyContent);
  $('#game-content-reference-heading').textContent = item.type === 'skill' ? 'Criar ícone visual da habilidade' : (item.type === 'quest' ? 'Criar ícone visual da missão' : (item.type === 'recipe' ? 'Criar ícone visual da receita' : 'Criar imagem de referência isolada'));
  $('#game-content-reference-generate').classList.toggle('hidden', ['dialogue', 'lore'].includes(item.type));
  $('#game-content-reference-help').textContent = item.type === 'skill'
    ? 'Gera um ícone de habilidade ou efeito, remove o fundo e salva a imagem PNG no Asset Manager.'
    : (item.type === 'quest' ? 'Gera um símbolo visual da missão, remove o fundo e salva a imagem PNG no Asset Manager. Missões não usam modelos 3D.' : (item.type === 'recipe' ? 'Gera um ícone para identificar a receita. Receitas não usam modelos 3D.' : 'Gera uma referência visual do conteúdo, remove automaticamente o fundo e salva PNG transparente para a reconstrução 3D.'));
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
  const questRewardItemsMarkup = (questData.rewardItems || []).length
    ? '<section class="content-detail-section"><h3>Itens concedidos</h3><ul>' + questData.rewardItems.map(reward => {
        const linked = state.gameContent.find(candidate => candidate.id === reward.itemId && candidate.projectId === item.projectId && candidate.type === 'item');
        return '<li>' + esc(linked?.name || reward.name || 'Item não encontrado') + ' <span>× ' + esc(formatGameNumber(reward.quantity)) + '</span></li>';
      }).join('') + '</ul><p class="content-model-help">Os itens entram no inventário quando a recompensa da missão é recebida.</p></section>'
    : '';
  const questMarkup = item.type === 'quest'
    ? '<section class="content-detail-section"><h3>Configuração da missão</h3><div class="content-detail-requirements"><span><strong>Nível recomendado</strong> ' + esc(formatGameNumber(questData.recommendedLevel)) + '</span><span><strong>XP</strong> ' + esc(formatGameNumber(questData.experienceReward)) + '</span><span><strong>Moedas</strong> ' + esc(formatGameNumber(questData.currencyReward)) + '</span><span><strong>Repetível</strong> ' + (questData.repeatable ? 'Sim' : 'Não') + '</span></div></section>' + questListMarkup('Objetivos', questData.objectives) + questListMarkup('Pré-requisitos', questData.prerequisites) + questListMarkup('Recompensas', questData.rewards) + questRewardItemsMarkup
    : '';
  const lootDrops = Array.isArray(enemyData.lootDrops) ? enemyData.lootDrops : [];
  const enemyLootMarkup = item.type === 'enemy'
    ? '<section class="content-detail-section"><h3>Tabela de loot</h3>' + (lootDrops.length
      ? '<div class="content-detail-loot-list">' + lootDrops.map(drop => {
          const linkedItem = state.gameContent.find(candidate => candidate.id === drop.itemId && candidate.type === 'item');
          const displayName = linkedItem?.name || drop.name || 'Item não encontrado';
          return '<div class="content-detail-loot-row"><strong>' + esc(displayName) + '</strong><span>' + esc(formatGameNumber(drop.chance)) + '% de chance · quantidade ' + esc(drop.minQuantity === drop.maxQuantity ? drop.minQuantity : drop.minQuantity + '–' + drop.maxQuantity) + (drop.itemId ? ' · vinculado' : ' · texto antigo') + '</span></div>';
        }).join('') + '</div>'
      : '<p class="content-detail-empty">Nenhum drop cadastrado.</p>') + '</section>'
    : '';
  const itemDataMarkup = item.type === 'item'
    ? '<section class="content-detail-section"><h3>Inventário e economia</h3><div class="content-detail-requirements"><span><strong>Empilhável</strong> ' + (itemData.stackable ? 'Sim' : 'Não') + '</span><span><strong>Limite por pilha</strong> ' + esc(formatGameNumber(itemData.maxStack || 1)) + '</span><span><strong>Peso</strong> ' + esc(formatGameNumber(itemData.weight || 0)) + '</span><span><strong>Compra</strong> ' + esc(formatGameNumber(itemData.buyPrice || 0)) + '</span><span><strong>Venda</strong> ' + esc(formatGameNumber(itemData.sellPrice || 0)) + '</span></div></section>'
    : '';
  const recipeEntriesMarkup = (label, entries) => entries?.length
    ? '<div class="content-detail-recipe-group"><strong>' + label + '</strong><ul>' + entries.map(line => {
        const linked = state.gameContent.find(candidate => candidate.id === line.itemId && candidate.type === 'item');
        return '<li>' + esc(linked?.name || line.name || 'Item não encontrado') + ' <span>× ' + esc(formatGameNumber(line.quantity)) + '</span></li>';
      }).join('') + '</ul></div>'
    : '<div class="content-detail-recipe-group"><strong>' + label + '</strong><p class="content-detail-empty">Não definido.</p></div>';
  const recipeMarkup = item.type === 'recipe'
    ? '<section class="content-detail-section content-detail-recipe"><h3>Receita de fabricação</h3><div class="content-detail-requirements"><span><strong>Estação</strong> ' + esc(recipeData.station || 'Sem estação definida') + '</span><span><strong>Habilidade</strong> ' + esc(recipeData.requiredSkillName || 'Nenhuma') + '</span><span><strong>Nível mínimo</strong> ' + esc(formatGameNumber(recipeData.minLevel || 0)) + '</span><span><strong>Tempo</strong> ' + esc(formatGameNumber(recipeData.craftingTimeSeconds || 0)) + ' s</span></div>' + recipeEntriesMarkup('Ingredientes', recipeData.ingredients) + recipeEntriesMarkup('Resultados', recipeData.outputs) + '</section>'
    : '';
  const dialogueMarkup = item.type === 'dialogue'
    ? '<section class="content-detail-section"><h3>Diálogo</h3><p><strong>Personagem:</strong> ' + esc(dialogueData.speaker || 'Não informado') + '</p><p><strong>Tom:</strong> ' + esc(dialogueData.tone || 'Não informado') + ' · <strong>Gatilho:</strong> ' + esc(dialogueData.trigger || 'Não informado') + '</p><p><strong>Texto:</strong></p><p>' + esc(dialogueData.text || '').replace(/\r?\n/g, '<br>') + '</p>' + questListMarkup('Condições', dialogueData.conditions) + questListMarkup('Escolhas de resposta', dialogueData.choices) + '</section>'
    : '';
  const loreMarkup = item.type === 'lore'
    ? '<section class="content-detail-section"><h3>Entrada de lore</h3><p><strong>Autor:</strong> ' + esc(loreData.author || 'Não informado') + ' · <strong>Época:</strong> ' + esc(loreData.era || 'Não informada') + ' · <strong>Local:</strong> ' + esc(loreData.location || 'Não informado') + '</p><p>' + esc(loreData.content || '').replace(/\r?\n/g, '<br>') + '</p>' + questListMarkup('Termos relacionados', loreData.relatedTerms) + '</section>'
    : '';
  const requirementsMarkup = requirementRows.length
    ? '<section class="content-detail-section"><h3>Requisitos de uso</h3><div class="content-detail-requirements">' + requirementRows.map(([label, value]) => '<span><strong>' + label + '</strong> ' + esc(formatGameNumber(value)) + '</span>').join('') + '</div></section>'
    : '';
  const folder = item.folderPath || gameContentFolderPath(item.type, item.subtype, item.name);
  $('#game-content-detail-information').innerHTML =
    description + visualMarkup + questMarkup + enemyLootMarkup + itemDataMarkup + recipeMarkup + dialogueMarkup + loreMarkup + statsMarkup + requirementsMarkup +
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
      (item.questData?.objectives || []).join(' '), (item.questData?.prerequisites || []).join(' '), (item.questData?.rewards || []).join(' '), (item.questData?.rewardItems || []).map(reward => reward.name).join(' '),
      item.dialogueData?.speaker || '', item.dialogueData?.text || '', item.dialogueData?.tone || '', item.dialogueData?.trigger || '',
      (item.dialogueData?.conditions || []).join(' '), (item.dialogueData?.choices || []).join(' '),
      item.loreData?.author || '', item.loreData?.era || '', item.loreData?.location || '', item.loreData?.content || '', (item.loreData?.relatedTerms || []).join(' '),
      (item.enemyData?.lootDrops || []).map(drop => drop.name).join(' '),
      (item.recipeData?.ingredients || []).map(line => line.name).join(' '),
      (item.recipeData?.outputs || []).map(line => line.name).join(' '),
      project?.name || '', CONTENT_LABELS[item.subtype] || item.subtype, CONTENT_LABELS[item.rarity] || item.rarity
    ].join(' ').toLowerCase();
    return projectOk && typeOk && folderOk && (!query || text.includes(query));
  });

  $('#game-content-count').textContent = filtered.length + ' de ' + state.gameContent.length + ' itens';
  $('#game-content-grid').innerHTML = filtered.map(item => {
    const project = state.projects.find(entry => entry.id === item.projectId);
    const linkedImage = state.assets.find(asset => asset.id === item.linkedImageAssetId);
    const imageVersion = linkedImage ? (linkedImage.currentVersion || linkedImage.versions?.at(-1)?.version || 1) : 0;
    const contentTypeIcon = { weapon: '⚔', character: '♙', enemy: '☠', skill: '✦', quest: '⚑', recipe: '⚒', dialogue: '◉', lore: '▤' }[item.type] || '◇';
    const thumbnail = linkedImage
      ? '<img src="' + assetFileUrl(linkedImage.id, imageVersion) + '" alt="" loading="lazy" />'
      : '<span>' + contentTypeIcon + '</span>';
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
    : 'Cadastre armas, armaduras, personagens, inimigos, habilidades, missões, itens, receitas, diálogos e lore para estruturar o conteúdo do jogo.';
}

function populateContentSubtypes(type, selected = '') {
  const subtypesByType = {
    weapon: [['sword','Espada'],['greatsword','Espadão'],['daggers','Adagas'],['bow','Arco'],['staff','Cajado'],['spear','Lança'],['axe','Machado'],['mace','Maça'],['other','Outro']],
    item: [['ore','Minério'],['wood','Madeira'],['stone','Pedra'],['leather','Couro'],['herb','Erva'],['gem','Gema'],['essence','Essência'],['crafted_material','Material processado'],['potion','Poção'],['food','Alimento'],['scroll','Pergaminho'],['quest_item','Item de missão'],['currency','Moeda'],['misc','Diversos']],
    recipe: [['smithing','Ferraria'],['alchemy','Alquimia'],['cooking','Culinária'],['refining','Refinamento'],['enchanting','Encantamento'],['other','Outra']],
    armor: [['helmet','Capacete'],['chest','Peitoral'],['gloves','Luvas'],['legs','Calças'],['boots','Botas'],['shield','Escudo'],['other','Outro']],
    character: [['playable','Personagem jogável'],['npc','NPC'],['companion','Companheiro'],['merchant','Comerciante'],['villager','Habitante'],['other','Outro']],
    enemy: [['beast','Fera'],['undead','Morto-vivo'],['humanoid','Humanoide'],['demon','Demônio'],['boss','Chefe'],['construct','Construto'],['other','Outro']],
    skill: [['active','Ativa'],['passive','Passiva'],['ultimate','Definitiva'],['buff','Bônus'],['debuff','Penalidade'],['heal','Cura'],['damage_over_time','Dano contínuo'],['crowd_control','Controle'],['shield','Escudo'],['mobility','Mobilidade'],['other','Outro']],
    quest: [['main','Principal'],['side','Secundária'],['daily','Diária'],['weekly','Semanal'],['bounty','Contrato'],['event','Evento'],['tutorial','Tutorial'],['other','Outra']],
    dialogue: [['greeting','Saudação'],['dialogue_quest','Missão'],['shop','Comércio'],['combat','Combate'],['farewell','Despedida'],['ambient','Ambiental'],['choice','Escolha'],['other','Outro']],
    lore: [['world','Mundo'],['history','História'],['location','Local'],['faction','Facção'],['culture','Cultura'],['artifact','Artefato'],['legend','Lenda'],['document','Documento'],['other','Outro']]
  };
  const subtypes = subtypesByType[type] || subtypesByType.weapon;
  $('#game-content-subtype').innerHTML = subtypes.map(([value,label]) => `<option value="${value}">${label}</option>`).join('');
  if (subtypes.some(([value]) => value === selected)) $('#game-content-subtype').value = selected;
}

function updateContentTypeFields() {
  const type = $('#game-content-type').value;
  $('#weapon-stat-fields').classList.toggle('hidden', type !== 'weapon');
  $('#armor-stat-fields').classList.toggle('hidden', type !== 'armor');
  $('#character-stat-fields').classList.toggle('hidden', type !== 'character');
  $('#enemy-stat-fields').classList.toggle('hidden', type !== 'enemy');
  $('#skill-stat-fields').classList.toggle('hidden', type !== 'skill');
  $('#quest-data-fields').classList.toggle('hidden', type !== 'quest');
  $('#dialogue-data-fields').classList.toggle('hidden', type !== 'dialogue');
  $('#lore-data-fields').classList.toggle('hidden', type !== 'lore');
  const isNarrative = ['dialogue', 'lore'].includes(type);
  $('#game-content-visual-fields').classList.toggle('hidden', isNarrative);
  $('#game-content-requirement-fields').classList.toggle('hidden', isNarrative);
  $('#enemy-loot-fields').classList.toggle('hidden', type !== 'enemy');
  $('#item-data-fields').classList.toggle('hidden', type !== 'item');
  $('#recipe-data-fields').classList.toggle('hidden', type !== 'recipe');
  $('#content-item-max-stack').disabled = !$('#content-item-stackable').checked;
  if (!$('#content-item-stackable').checked) $('#content-item-max-stack').value = 1;
  $('#game-content-model-link-field').classList.toggle('hidden', ['skill', 'quest', 'recipe', 'dialogue', 'lore'].includes(type));
  if (['skill', 'quest', 'recipe', 'dialogue', 'lore'].includes(type)) $('#game-content-model').value = '';
  $('#game-content-ai-panel').classList.toggle('hidden', type === 'recipe');
  $('#game-content-save').textContent = type === 'recipe' ? 'Salvar receita' : (isNarrative ? 'Salvar conteúdo' : 'Salvar item');
  $('#game-content-visual-heading').textContent = type === 'skill' ? 'Visual e identidade do efeito' : (type === 'quest' ? 'Identidade visual da missão' : 'Detalhes visuais');
  populateContentSubtypes(type);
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

function collectEnemyLootRows(includeEmpty = false) {
  return [...$('#content-enemy-loot-list').querySelectorAll('[data-enemy-loot-row]')]
    .map(row => {
      const selectedItem = row.querySelector('[data-loot-item]').value;
      return {
        itemId: selectedItem && selectedItem !== '__legacy__' ? selectedItem : null,
        name: selectedItem === '__legacy__' ? row.dataset.legacyName || '' : '',
        chance: row.querySelector('[data-loot-chance]').value || '100',
        minQuantity: row.querySelector('[data-loot-min]').value || '1',
        maxQuantity: row.querySelector('[data-loot-max]').value || '1'
      };
    })
    .filter(drop => includeEmpty || drop.itemId || drop.name);
}

function renderEnemyLootRows(drops = []) {
  const list = $('#content-enemy-loot-list');
  const entries = Array.isArray(drops) ? drops.slice(0, 20) : [];
  const projectId = $('#game-content-project').value;
  const catalogItems = state.gameContent
    .filter(entry => entry.type === 'item' && entry.projectId === projectId)
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  if (!entries.length) {
    list.innerHTML = '<p class="content-detail-empty">Nenhum drop cadastrado. Cadastre itens no Game Content e depois adicione-os à tabela.</p>';
    return;
  }
  list.innerHTML = entries.map(drop => {
    const linkedItem = catalogItems.find(entry => entry.id === drop.itemId);
    const legacyName = !drop.itemId && !linkedItem ? (drop.name || '') : '';
    const itemOptions = catalogItems.map(entry =>
      '<option value="' + escapeHtml(entry.id) + '"' + (entry.id === drop.itemId ? ' selected' : '') + '>' + escapeHtml(entry.name) + ' · ' + escapeHtml(CONTENT_LABELS[entry.subtype] || entry.subtype) + '</option>'
    ).join('');
    const legacyOption = legacyName
      ? '<option value="__legacy__" selected>Texto antigo: ' + escapeHtml(legacyName) + '</option>'
      : '';
    const unavailableOption = drop.itemId && !linkedItem
      ? '<option value="' + escapeHtml(drop.itemId) + '" selected disabled>Vínculo fora deste projeto</option>'
      : '';
    return '<div class="enemy-loot-row" data-enemy-loot-row data-legacy-name="' + escapeHtml(legacyName) + '">' +
      '<label class="field-label">Item cadastrado<select data-loot-item aria-label="Item do drop"><option value="">Selecione um item</option>' + itemOptions + legacyOption + unavailableOption + '</select></label>' +
      '<label class="field-label">Chance (%)<input data-loot-chance type="number" min="0" max="100" step="0.01" required value="' + escapeHtml(drop.chance ?? 100) + '" /></label>' +
      '<label class="field-label">Qtd. mínima<input data-loot-min type="number" min="1" max="9999" step="1" required value="' + escapeHtml(drop.minQuantity ?? 1) + '" /></label>' +
      '<label class="field-label">Qtd. máxima<input data-loot-max type="number" min="1" max="9999" step="1" required value="' + escapeHtml(drop.maxQuantity ?? drop.minQuantity ?? 1) + '" /></label>' +
      '<button class="button button-secondary enemy-loot-remove" type="button" data-enemy-loot-remove>Remover</button>' +
    '</div>';
  }).join('');
}

function collectQuestRewardItemRows(includeEmpty = false) {
  return [...$('#content-quest-reward-items').querySelectorAll('[data-quest-reward-row]')]
    .map(row => ({
      itemId: row.querySelector('[data-quest-reward-item]').value,
      quantity: row.querySelector('[data-quest-reward-quantity]').value || '1'
    }))
    .filter(reward => includeEmpty || reward.itemId);
}

function renderQuestRewardItemRows(rewards = []) {
  const list = $('#content-quest-reward-items');
  const entries = Array.isArray(rewards) ? rewards.slice(0, 20) : [];
  const catalog = state.gameContent
    .filter(entry => entry.type === 'item' && entry.projectId === $('#game-content-project').value)
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  if (!entries.length) {
    list.innerHTML = '<p class="content-detail-empty">Nenhum item vinculado. Adicione itens do catálogo para concedê-los ao concluir a missão.</p>';
    return;
  }
  list.innerHTML = entries.map(reward => {
    const linked = catalog.find(entry => entry.id === reward.itemId);
    const options = catalog.map(entry =>
      '<option value="' + escapeHtml(entry.id) + '"' + (entry.id === reward.itemId ? ' selected' : '') + '>' +
      escapeHtml(entry.name) + ' · ' + escapeHtml(CONTENT_LABELS[entry.subtype] || entry.subtype) + '</option>'
    ).join('');
    const missing = reward.itemId && !linked
      ? '<option value="' + escapeHtml(reward.itemId) + '" selected disabled>Item não disponível neste projeto</option>'
      : '';
    return '<div class="recipe-item-row" data-quest-reward-row>' +
      '<label class="field-label">Item da recompensa<select data-quest-reward-item required><option value="">Selecione um item</option>' + options + missing + '</select></label>' +
      '<label class="field-label">Quantidade<input data-quest-reward-quantity type="number" min="1" max="9999" step="1" required value="' + escapeHtml(reward.quantity ?? 1) + '" /></label>' +
      '<button class="button button-secondary recipe-item-remove" type="button" data-quest-reward-remove>Remover</button>' +
    '</div>';
  }).join('');
}

function addQuestRewardItemRow() {
  const rows = collectQuestRewardItemRows(true);
  if (rows.length >= 20) return toast('Uma missão aceita no máximo 20 itens de recompensa.', 'error');
  rows.push({ itemId: '', quantity: 1 });
  renderQuestRewardItemRows(rows);
  $('#content-quest-reward-items').querySelector('[data-quest-reward-row]:last-child [data-quest-reward-item]')?.focus();
}

function collectRecipeItemRows(kind, includeEmpty = false) {
  const listId = kind === 'ingredient' ? 'content-recipe-ingredients' : 'content-recipe-outputs';
  return [...$('#' + listId).querySelectorAll('[data-recipe-' + kind + '-row]')]
    .map(row => ({ itemId: row.querySelector('[data-recipe-item]').value, quantity: row.querySelector('[data-recipe-quantity]').value || '1' }))
    .filter(line => includeEmpty || line.itemId);
}

function renderRecipeItemRows(kind, entries = []) {
  const listId = kind === 'ingredient' ? 'content-recipe-ingredients' : 'content-recipe-outputs';
  const list = $('#' + listId), max = kind === 'ingredient' ? 20 : 10;
  const label = kind === 'ingredient' ? 'Ingrediente' : 'Resultado';
  const catalog = state.gameContent.filter(entry => entry.type === 'item' && entry.projectId === $('#game-content-project').value).sort((a,b) => a.name.localeCompare(b.name,'pt-BR'));
  const rows = Array.isArray(entries) ? entries.slice(0, max) : [];
  if (!rows.length) { list.innerHTML = '<p class="content-detail-empty">Nenhum ' + (kind === 'ingredient' ? 'ingrediente' : 'resultado') + ' adicionado.</p>'; return; }
  list.innerHTML = rows.map(line => {
    const linked = catalog.find(entry => entry.id === line.itemId);
    const options = catalog.map(entry => '<option value="' + escapeHtml(entry.id) + '"' + (entry.id === line.itemId ? ' selected' : '') + '>' + escapeHtml(entry.name) + ' · ' + escapeHtml(CONTENT_LABELS[entry.subtype] || entry.subtype) + '</option>').join('');
    const missing = line.itemId && !linked ? '<option value="' + escapeHtml(line.itemId) + '" selected disabled>Item não disponível neste projeto</option>' : '';
    return '<div class="recipe-item-row" data-recipe-' + kind + '-row><label class="field-label">' + label + '<select data-recipe-item required><option value="">Selecione um item</option>' + options + missing + '</select></label><label class="field-label">Quantidade<input data-recipe-quantity type="number" min="1" max="9999" step="1" required value="' + escapeHtml(line.quantity ?? 1) + '" /></label><button class="button button-secondary recipe-item-remove" type="button" data-recipe-' + kind + '-remove>Remover</button></div>';
  }).join('');
}

function addRecipeItemRow(kind) {
  const rows = collectRecipeItemRows(kind, true), max = kind === 'ingredient' ? 20 : 10;
  if (rows.length >= max) return toast('A receita aceita no máximo ' + max + ' linhas nesta lista.', 'error');
  rows.push({ itemId: '', quantity: 1 });
  renderRecipeItemRows(kind, rows);
  const listId = kind === 'ingredient' ? 'content-recipe-ingredients' : 'content-recipe-outputs';
  $('#' + listId).querySelector('[data-recipe-' + kind + '-row]:last-child [data-recipe-item]')?.focus();
}

function populateRecipeRequiredSkillSelect(selectedId = '') {
  const select = $('#content-recipe-required-skill');
  if (!select) return;
  const skills = state.gameContent.filter(entry => entry.type === 'skill' && entry.projectId === $('#game-content-project').value).sort((a,b) => a.name.localeCompare(b.name,'pt-BR'));
  const selected = skills.find(skill => skill.id === selectedId);
  const missing = selectedId && !selected ? '<option value="' + escapeHtml(selectedId) + '" selected disabled>Habilidade não disponível neste projeto</option>' : '';
  select.innerHTML = '<option value="">Nenhuma habilidade exigida</option>' + skills.map(skill => '<option value="' + escapeHtml(skill.id) + '">' + escapeHtml(skill.name) + '</option>').join('') + missing;
  select.value = selectedId || '';
}

function addEnemyLootRow() {
  const list = $('#content-enemy-loot-list');
  const entries = collectEnemyLootRows(true);
  if (entries.length >= 20) return toast('A tabela de loot aceita no máximo 20 itens.', 'error');
  entries.push({ itemId: '', name: '', chance: 100, minQuantity: 1, maxQuantity: 1 });
  renderEnemyLootRows(entries);
  list.querySelector('[data-enemy-loot-row]:last-child [data-loot-item]')?.focus();
}

function openGameContentModal(itemId = null) {
  if (!state.projects.length) {
    toast('Crie um projeto antes de cadastrar conteúdo do jogo.', 'error');
    openProjectModal();
    return;
  }
  populateProjectSelects();
  const item = state.gameContent.find(entry => entry.id === itemId);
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
  const itemData = item?.itemData || {};
  $('#content-item-stackable').checked = itemData.stackable !== false;
  $('#content-item-max-stack').value = itemData.maxStack ?? 99;
  $('#content-item-weight').value = itemData.weight ?? 0;
  $('#content-item-buy-price').value = itemData.buyPrice ?? 0;
  $('#content-item-sell-price').value = itemData.sellPrice ?? 0;
  const questData = item?.questData || {};
  $('#content-quest-objectives').value = (questData.objectives || []).join('\n');
  $('#content-quest-prerequisites').value = (questData.prerequisites || []).join('\n');
  $('#content-quest-rewards').value = (questData.rewards || []).join('\n');
  $('#content-quest-recommended-level').value = questData.recommendedLevel ?? 1;
  $('#content-quest-experience-reward').value = questData.experienceReward ?? 0;
  $('#content-quest-currency-reward').value = questData.currencyReward ?? 0;
  $('#content-quest-repeatable').checked = questData.repeatable === true;
  renderQuestRewardItemRows(questData.rewardItems || []);
  const dialogueData = item?.dialogueData || {};
  $('#content-dialogue-speaker').value = dialogueData.speaker || '';
  $('#content-dialogue-text').value = dialogueData.text || '';
  $('#content-dialogue-tone').value = dialogueData.tone || '';
  $('#content-dialogue-trigger').value = dialogueData.trigger || '';
  $('#content-dialogue-conditions').value = (dialogueData.conditions || []).join('\n');
  $('#content-dialogue-choices').value = (dialogueData.choices || []).join('\n');
  const loreData = item?.loreData || {};
  $('#content-lore-author').value = loreData.author || '';
  $('#content-lore-era').value = loreData.era || '';
  $('#content-lore-location').value = loreData.location || '';
  $('#content-lore-content').value = loreData.content || '';
  $('#content-lore-related-terms').value = (loreData.relatedTerms || []).join('\n');
  renderEnemyLootRows(item?.enemyData?.lootDrops || []);
  const recipeData = item?.recipeData || {};
  $('#content-recipe-station').value = recipeData.station || '';
  $('#content-recipe-required-level').value = recipeData.minLevel ?? 0;
  $('#content-recipe-time').value = recipeData.craftingTimeSeconds ?? 0;
  renderRecipeItemRows('ingredient', recipeData.ingredients || []);
  renderRecipeItemRows('output', recipeData.outputs || []);
  populateRecipeRequiredSkillSelect(recipeData.requiredSkillId || '');
  updateContentTypeFields();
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
  const rawItemData = raw.itemData && typeof raw.itemData === 'object' ? raw.itemData : {};
  const rawDialogueData = raw.dialogueData && typeof raw.dialogueData === 'object' ? raw.dialogueData : {};
  const rawLoreData = raw.loreData && typeof raw.loreData === 'object' ? raw.loreData : {};
  const questLines = (value, maxLength = 180) => (Array.isArray(value) ? value : String(value ?? '').split(/\r?\n/)).slice(0, 20).map(line => txt(line, maxLength)).filter(Boolean);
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
    itemData: type === 'item' ? {
      stackable: rawItemData.stackable !== false && rawItemData.stackable !== 'false',
      maxStack: rawItemData.stackable === false || rawItemData.stackable === 'false' ? 1 : Math.round(num(rawItemData.maxStack, 99, 9999)),
      weight: num(rawItemData.weight, 0, 100000), buyPrice: num(rawItemData.buyPrice, 0, 100000000), sellPrice: num(rawItemData.sellPrice, 0, 100000000)
    } : null,
    dialogueData: type === 'dialogue' ? {
      speaker: txt(rawDialogueData.speaker, 120), text: txt(rawDialogueData.text, 6000), tone: txt(rawDialogueData.tone, 120), trigger: txt(rawDialogueData.trigger, 180),
      conditions: questLines(rawDialogueData.conditions), choices: questLines(rawDialogueData.choices, 220)
    } : null,
    loreData: type === 'lore' ? {
      author: txt(rawLoreData.author, 120), era: txt(rawLoreData.era, 120), location: txt(rawLoreData.location, 120), content: txt(rawLoreData.content, 12000),
      relatedTerms: questLines(rawLoreData.relatedTerms, 120)
    } : null,
    stats: ['quest', 'item', 'dialogue', 'lore'].includes(type) ? {} : type === 'weapon'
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
  const stats = ['quest', 'item', 'dialogue', 'lore'].includes(item.type) ? [] : item.type === 'weapon'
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
  const itemData = item.itemData || {};
  const dialogueData = item.dialogueData || {};
  const loreData = item.loreData || {};
  const itemDataMarkup = item.type === 'item' ? '<div class="content-ai-preview-section"><strong>Inventário e economia</strong><p>' + (itemData.stackable ? 'Empilhável' : 'Não empilhável') + ' · limite: ' + esc(itemData.maxStack) + ' · peso: ' + esc(itemData.weight) + ' · compra: ' + esc(itemData.buyPrice) + ' · venda: ' + esc(itemData.sellPrice) + '</p></div>' : '';
  const questList = (label, values) => values?.length ? '<p><b>' + label + ':</b> ' + values.map(esc).join(' · ') + '</p>' : '';
  const questMarkup = item.type === 'quest' ? '<div class="content-ai-preview-section"><strong>Estrutura da missão</strong><p>Nível recomendado: ' + esc(questData.recommendedLevel) + ' · XP: ' + esc(questData.experienceReward) + ' · Moedas: ' + esc(questData.currencyReward) + ' · ' + (questData.repeatable ? 'Repetível' : 'Não repetível') + '</p>' + questList('Objetivos', questData.objectives) + questList('Pré-requisitos', questData.prerequisites) + questList('Recompensas', questData.rewards) + '</div>' : '';
  const dialogueMarkup = item.type === 'dialogue' ? '<div class="content-ai-preview-section"><strong>Rascunho do diálogo</strong><p><b>Personagem:</b> ' + esc(dialogueData.speaker) + ' · <b>Tom:</b> ' + esc(dialogueData.tone) + '</p><p>' + esc(dialogueData.text).replace(/\r?\n/g, '<br>') + '</p>' + questList('Condições', dialogueData.conditions) + questList('Escolhas', dialogueData.choices) + '</div>' : '';
  const loreMarkup = item.type === 'lore' ? '<div class="content-ai-preview-section"><strong>Entrada de lore</strong><p><b>Autor:</b> ' + esc(loreData.author) + ' · <b>Época:</b> ' + esc(loreData.era) + ' · <b>Local:</b> ' + esc(loreData.location) + '</p><p>' + esc(loreData.content).replace(/\r?\n/g, '<br>') + '</p>' + questList('Termos relacionados', loreData.relatedTerms) + '</div>' : '';
  const isNarrativeSuggestion = ['dialogue', 'lore'].includes(item.type);
  $('#game-content-ai-preview').innerHTML =
    '<div class="content-ai-preview-heading"><strong>Prévia da sugestão</strong><span>Não foi salva</span></div>' +
    '<h3>' + esc(item.name) + '</h3><div class="content-ai-preview-meta">' + esc(subtype) + ' · ' + esc(rarities[item.rarity]) + '</div>' +
    '<p class="content-ai-preview-description">' + esc(item.description || 'Sem descrição sugerida.') + '</p>' +
    (isNarrativeSuggestion ? '' : '<div class="content-ai-preview-section"><strong>Detalhes visuais</strong>' + visualHtml + '</div>') +
    (stats.length ? '<div class="content-ai-preview-section"><strong>Atributos sugeridos</strong><div class="content-ai-value-grid">' + statHtml + '</div></div>' : '') +
    questMarkup + itemDataMarkup + dialogueMarkup + loreMarkup +
    (isNarrativeSuggestion ? '' : '<div class="content-ai-preview-section"><strong>Requisitos</strong><p>' + escapeHtml(reqHtml) + '</p></div><p class="content-ai-disclaimer">Números iniciais: revise o equilíbrio conforme as regras do seu jogo.</p>');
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
    ? '{"name":"...","rarity":"common|uncommon|rare|epic|legendary","description":"...","dialogueData":{"speaker":"...","text":"...","tone":"...","trigger":"...","conditions":["..."],"choices":["..."]}}'
    : type === 'lore'
      ? '{"name":"...","rarity":"common|uncommon|rare|epic|legendary","description":"...","loreData":{"author":"...","era":"...","location":"...","content":"...","relatedTerms":["..."]}}'
      : type === 'weapon'
    ? '{"name":"...","rarity":"common|uncommon|rare|epic|legendary","description":"...","visual":{"materials":"...","colors":"...","details":"..."},"requirements":{"level":null,"strength":null,"dexterity":null,"intelligence":null},"stats":{"damage":0,"attackSpeed":1,"range":1,"weight":0,"criticalChance":0}}'
    : type === 'enemy'
       ? '{"name":"...","rarity":"common|uncommon|rare|epic|legendary","description":"...","visual":{"materials":"...","colors":"...","details":"..."},"requirements":{"level":null,"strength":null,"dexterity":null,"intelligence":null},"stats":{"enemyHealth":100,"enemyDamage":10,"enemyAttackSpeed":1,"enemyDefense":0,"enemyMovementSpeed":1,"detectionRange":1000,"attackRange":150,"xpReward":0}}'
     : type === 'skill'
       ? '{"name":"...","rarity":"common|uncommon|rare|epic|legendary","description":"...","visual":{"materials":"...","colors":"...","details":"..."},"requirements":{"level":null,"strength":null,"dexterity":null,"intelligence":null},"stats":{"power":0,"resourceCost":0,"cooldown":0,"duration":0,"range":0,"areaRadius":0,"castTime":0,"tickInterval":0,"maxStacks":1}}'
     : type === 'quest'
       ? '{"name":"...","rarity":"common|uncommon|rare|epic|legendary","description":"...","visual":{"materials":"","colors":"...","details":"..."},"requirements":{"level":null,"strength":null,"dexterity":null,"intelligence":null},"stats":{},"questData":{"objectives":["..."],"prerequisites":[],"rewards":["..."],"recommendedLevel":1,"experienceReward":0,"currencyReward":0,"repeatable":false}}'
     : type === 'item'
       ? '{"name":"...","rarity":"common|uncommon|rare|epic|legendary","description":"...","visual":{"materials":"...","colors":"...","details":"..."},"requirements":{"level":null,"strength":null,"dexterity":null,"intelligence":null},"stats":{},"itemData":{"stackable":true,"maxStack":99,"weight":0,"buyPrice":0,"sellPrice":0}}'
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
  if (item.type === 'item') {
    const itemData = item.itemData || {};
    $('#content-item-stackable').checked = itemData.stackable !== false;
    $('#content-item-max-stack').value = itemData.maxStack ?? 99;
    $('#content-item-weight').value = itemData.weight ?? 0;
    $('#content-item-buy-price').value = itemData.buyPrice ?? 0;
    $('#content-item-sell-price').value = itemData.sellPrice ?? 0;
  } else if (item.type === 'weapon') {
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
  } else if (item.type === 'dialogue') {
    const data = item.dialogueData || {};
    $('#content-dialogue-speaker').value = data.speaker || '';
    $('#content-dialogue-text').value = data.text || '';
    $('#content-dialogue-tone').value = data.tone || '';
    $('#content-dialogue-trigger').value = data.trigger || '';
    $('#content-dialogue-conditions').value = (data.conditions || []).join('\n');
    $('#content-dialogue-choices').value = (data.choices || []).join('\n');
  } else if (item.type === 'lore') {
    const data = item.loreData || {};
    $('#content-lore-author').value = data.author || '';
    $('#content-lore-era').value = data.era || '';
    $('#content-lore-location').value = data.location || '';
    $('#content-lore-content').value = data.content || '';
    $('#content-lore-related-terms').value = (data.relatedTerms || []).join('\n');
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
       : ['quest', 'item', 'recipe', 'dialogue', 'lore'].includes(type)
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
  const body = {
    projectId: $('#game-content-project').value,
    type,
    subtype: $('#game-content-subtype').value,
    name: $('#game-content-name').value,
    rarity: $('#game-content-rarity').value,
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
      rewardItems: collectQuestRewardItemRows(),
      recommendedLevel: $('#content-quest-recommended-level').value,
      experienceReward: $('#content-quest-experience-reward').value,
      currencyReward: $('#content-quest-currency-reward').value,
      repeatable: $('#content-quest-repeatable').checked
    } : null,
    enemyData: type === 'enemy' ? { lootDrops: collectEnemyLootRows() } : null,
    itemData: type === 'item' ? {
      stackable: $('#content-item-stackable').checked,
      maxStack: $('#content-item-max-stack').value,
      weight: $('#content-item-weight').value,
      buyPrice: $('#content-item-buy-price').value,
      sellPrice: $('#content-item-sell-price').value
    } : null,
    recipeData: type === 'recipe' ? { ingredients: collectRecipeItemRows('ingredient'), outputs: collectRecipeItemRows('output'), station: $('#content-recipe-station').value, requiredSkillId: $('#content-recipe-required-skill').value || null, minLevel: $('#content-recipe-required-level').value, craftingTimeSeconds: $('#content-recipe-time').value } : null,
    dialogueData: type === 'dialogue' ? {
      speaker: $('#content-dialogue-speaker').value, text: $('#content-dialogue-text').value, tone: $('#content-dialogue-tone').value, trigger: $('#content-dialogue-trigger').value,
      conditions: $('#content-dialogue-conditions').value.split(/\r?\n/).map(line => line.trim()).filter(Boolean),
      choices: $('#content-dialogue-choices').value.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
    } : null,
    loreData: type === 'lore' ? {
      author: $('#content-lore-author').value, era: $('#content-lore-era').value, location: $('#content-lore-location').value, content: $('#content-lore-content').value,
      relatedTerms: $('#content-lore-related-terms').value.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
    } : null,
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
    if (!response.ok) throw new Error(result.error || 'Falha ao enviar o arquivo.');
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
  const typeLabels = { weapon: 'Arma', armor: 'Armadura', character: 'Personagem', enemy: 'Inimigo', skill: 'Habilidade / efeito', quest: 'Missão', item: 'Item' };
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
      const itemData = item.itemData || {};
      const itemSummary = item.type === 'item' ? `empilhável: ${itemData.stackable ? 'sim' : 'não'}; limite por pilha: ${itemData.maxStack || 1}; peso: ${itemData.weight || 0}; compra: ${itemData.buyPrice || 0}; venda: ${itemData.sellPrice || 0}` : '';
      const lootSummary = item.type === 'enemy' && item.enemyData?.lootDrops?.length ? `loot: ${item.enemyData.lootDrops.map(drop => `${drop.name} (${drop.chance}%, ${drop.minQuantity}-${drop.maxQuantity})`).join('; ')}` : '';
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
        itemSummary ? `dados de inventário: ${itemSummary}` : '',
        lootSummary ? lootSummary : '',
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
  $('#game-content-inventory-open').addEventListener('click', openInventoryModal);
  $('#inventory-project').addEventListener('change', () => {
    const projectId = $('#inventory-project').value;
    state.inventory = null;
    state.inventoryProfile = null;
    state.inventoryProfileEditorDirty = false;
    loadProjectInventory(projectId);
    loadProjectProfile(projectId);
  });
  $('#inventory-profile-form').addEventListener('submit', saveInventoryProfile);
  $('#inventory-profile-attributes').addEventListener('click', event => {
    const button = event.target.closest('[data-profile-allocate]');
    if (button && !button.disabled) allocateProfileAttribute(button.dataset.profileAllocate);
  });
  $('#inventory-xp-award').addEventListener('click', awardInventoryExperience);
  $('#inventory-xp-source').addEventListener('change', () => {
    $('#inventory-xp-award').disabled = !state.inventoryProfile?.profile || state.inventoryProfileEditorDirty || state.inventoryExperienceBusy || !$('#inventory-xp-source').value;
  });
  $('#inventory-profile-character').addEventListener('change', () => { state.inventoryProfileEditorDirty = true; renderInventoryProfileEditor(); });
  $('#inventory-profile-level').addEventListener('change', () => { state.inventoryProfileEditorDirty = true; renderInventoryProfileEditor(); });
  $('#inventory-profile-skills').addEventListener('change', () => { state.inventoryProfileEditorDirty = true; renderInventoryProfileEditor(); });
  $('#inventory-adjust-form').addEventListener('submit', submitInventoryAdjustment);
  $('#inventory-currency-form').addEventListener('submit', submitInventoryCurrencyAdjustment);
  $('#inventory-craft-form').addEventListener('submit', submitInventoryCraft);
  $('#inventory-recipe-select').addEventListener('change', renderInventoryRecipePreview);
  $('#inventory-craft-quantity').addEventListener('input', renderInventoryRecipePreview);
  $('#game-content-empty-new').addEventListener('click', () => openGameContentModal());
  $('#game-content-form').addEventListener('submit', saveGameContent);
  $('#content-enemy-loot-add').addEventListener('click', addEnemyLootRow);
  $('#content-quest-reward-add').addEventListener('click', addQuestRewardItemRow);
  $('#content-quest-reward-items').addEventListener('click', event => {
    const remove = event.target.closest('[data-quest-reward-remove]');
    if (!remove) return;
    remove.closest('[data-quest-reward-row]')?.remove();
    if (!$('#content-quest-reward-items').querySelector('[data-quest-reward-row]')) renderQuestRewardItemRows([]);
  });
  $('#content-enemy-loot-list').addEventListener('click', event => {
    const removeButton = event.target.closest('[data-enemy-loot-remove]');
    if (!removeButton) return;
    removeButton.closest('[data-enemy-loot-row]')?.remove();
    if (!$('#content-enemy-loot-list').querySelector('[data-enemy-loot-row]')) renderEnemyLootRows([]);
  });
  $('#content-recipe-ingredient-add').addEventListener('click', () => addRecipeItemRow('ingredient'));
  $('#content-recipe-output-add').addEventListener('click', () => addRecipeItemRow('output'));
  ['ingredient', 'output'].forEach(kind => {
    const listId = kind === 'ingredient' ? 'content-recipe-ingredients' : 'content-recipe-outputs';
    $('#' + listId).addEventListener('click', event => {
      const remove = event.target.closest('[data-recipe-' + kind + '-remove]');
      if (!remove) return;
      remove.closest('[data-recipe-' + kind + '-row]')?.remove();
      if (!$('#' + listId).querySelector('[data-recipe-' + kind + '-row]')) renderRecipeItemRows(kind, []);
    });
  });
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
    const previousLootRows = collectEnemyLootRows(true);
    const previousQuestRewards = collectQuestRewardItemRows(true);
    const previousRecipeIngredients = collectRecipeItemRows('ingredient', true);
    const previousRecipeOutputs = collectRecipeItemRows('output', true);
    const previousRecipeSkill = $('#content-recipe-required-skill').value;
    startContentAiSession();
    clearContentSuggestion('Projeto alterado. Gere uma nova sugestão para este projeto.');
    populateContentModelSelect($('#game-content-project').value);
    populateContentImageSelect($('#game-content-project').value);
    renderEnemyLootRows(previousLootRows);
    renderQuestRewardItemRows(previousQuestRewards);
    renderRecipeItemRows('ingredient', previousRecipeIngredients);
    renderRecipeItemRows('output', previousRecipeOutputs);
    populateRecipeRequiredSkillSelect(previousRecipeSkill);
    updateGameContentFolderPreview();
  });
  $('#content-item-stackable').addEventListener('change', updateContentTypeFields);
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
    const inventoryAdjust = event.target.closest('[data-inventory-adjust]');
    if (inventoryAdjust) {
      adjustProjectInventory(inventoryAdjust.dataset.inventoryAdjust, Number(inventoryAdjust.dataset.delta));
      return;
    }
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
