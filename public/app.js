const state = {
  projects: [],
  assets: [],
  selectedView: 'overview',
  aiConnected: false,
  aiModelAvailable: false,
  chatHistory: [],
  busy: false
};

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const projectModal = $('#project-modal');
const uploadModal = $('#upload-modal');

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
  const labels = { overview: 'Visão geral', projects: 'Projetos', assets: 'Biblioteca de assets', assistant: 'Assistente IA' };
  $('#breadcrumb-current').textContent = labels[view] || 'Workspace';
  $('#sidebar').classList.remove('open');
  if (view === 'assets') renderAssets();
  if (view === 'projects') renderProjects();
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
}

function projectCard(project) {
  const date = formatDate(project.updatedAt || project.createdAt);
  return `<article class="project-card" data-project-open="${project.id}" tabindex="0" role="button" aria-label="Abrir projeto ${escapeHtml(project.name)}">
    <div class="project-card-top"><span class="project-symbol">▦</span><span class="project-more">↗</span></div>
    <h3>${escapeHtml(project.name)}</h3><p>${escapeHtml(project.description || 'Sem descrição adicionada.')}</p>
    <div class="project-meta"><span>${project.assetCount || 0} assets · Atualizado ${date}</span><span>Abrir →</span></div>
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

function renderAssets() {
  const query = $('#asset-search').value.trim().toLowerCase();
  const projectId = $('#asset-project-filter').value;
  const category = $('#asset-category-filter').value;
  const filtered = state.assets.filter(asset => {
    const projectOk = !projectId || asset.projectId === projectId;
    const categoryOk = category === 'Todas' || asset.category === category;
    const text = `${asset.name} ${asset.description || ''} ${(asset.tags || []).join(' ')}`.toLowerCase();
    return projectOk && categoryOk && (!query || text.includes(query));
  });
  $('#asset-grid').innerHTML = filtered.length ? filtered.map(asset => {
    const isImage = (asset.mimeType || '').startsWith('image/');
    const isVideo = (asset.mimeType || '').startsWith('video/');
    const preview = isImage
      ? `<img src="/api/assets/${asset.id}/file" alt="${escapeHtml(asset.name)}" loading="lazy" />`
      : isVideo
        ? `<video src="/api/assets/${asset.id}/file" muted preload="metadata"></video>`
        : `<span class="asset-file-icon">${assetIcon(asset.category)}</span>`;
    const project = state.projects.find(item => item.id === asset.projectId);
    return `<article class="asset-card"><div class="asset-preview">${preview}<span class="asset-category">${escapeHtml(asset.category)}</span></div>
      <div class="asset-info"><h3 title="${escapeHtml(asset.name)}">${escapeHtml(asset.name)}</h3><p title="${escapeHtml(asset.description || '')}">${escapeHtml(asset.description || project?.name || 'Sem descrição')}</p>
      <div class="asset-info-bottom"><span>${formatBytes(asset.size)}</span><span><button data-open-file="${asset.id}" title="Abrir arquivo">↗</button><button data-delete-asset="${asset.id}" title="Excluir arquivo">×</button></span></div></div></article>`;
  }).join('') : `<div class="no-results">${state.assets.length ? 'Nenhum asset corresponde aos filtros.' : 'Ainda não há arquivos na biblioteca.'}</div>`;
  $('#assets-empty').classList.toggle('hidden', state.assets.length > 0);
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
        'X-Asset-Tags': encodeURIComponent($('#asset-tags').value)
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

async function deleteAsset(id) {
  const asset = state.assets.find(item => item.id === id);
  if (!asset || !confirm(`Excluir “${asset.name}” da biblioteca? O arquivo local também será apagado.`)) return;
  try {
    await api(`/api/assets/${id}`, { method: 'DELETE' });
    await Promise.all([loadProjects(), loadAssets()]);
    toast('Asset excluído.');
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
    const result = await api('/api/ai/chat', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: state.chatHistory })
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
  $('#asset-search').addEventListener('input', renderAssets);
  $('#asset-project-filter').addEventListener('change', renderAssets);
  $('#asset-category-filter').addEventListener('change', renderAssets);
  $('#chat-form').addEventListener('submit', sendChat);
  $('#check-ai').addEventListener('click', refreshAiStatus);
  $('#clear-chat').addEventListener('click', () => {
    state.chatHistory = [];
    $('#chat-messages').innerHTML = '<div class="message assistant-message"><div class="message-avatar">✧</div><div class="message-content"><strong>Conversa reiniciada.</strong><p>O que você gostaria de criar?</p></div></div>';
  });
  $('#mobile-menu').addEventListener('click', () => $('#sidebar').classList.toggle('open'));
  document.addEventListener('click', event => {
    const open = event.target.closest('[data-project-open]');
    if (open) checkProjectOpen(open.dataset.projectOpen);
    const remove = event.target.closest('[data-delete-asset]');
    if (remove) deleteAsset(remove.dataset.deleteAsset);
    const file = event.target.closest('[data-open-file]');
    if (file) window.open(`/api/assets/${file.dataset.openFile}/file`, '_blank', 'noopener');
    const suggestion = event.target.closest('.suggestion-chip');
    if (suggestion) {
      $('#chat-input').value = suggestion.textContent;
      $('#chat-input').focus();
    }
  });
  document.addEventListener('keydown', event => {
    const card = event.target.closest('[data-project-open]');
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
  } catch (error) {
    toast(`Não foi possível carregar os dados: ${error.message}`, 'error');
  }
  await refreshAiStatus();
}

init();
