import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDialoguePreview,
  chooseDialoguePreview,
  stepBackDialoguePreview,
  restartDialoguePreview
} from '../public/dialogue-preview.js';

const node = (id, choices = [], text = 'Texto de teste.') => ({
  id, speaker: 'Guarda', text, choices
});
const choice = (text, nextNodeId = null) => ({ text, nextNodeId });
const dialogue = (nodes, startNodeId = 'inicio') => ({
  startNodeId,
  participants: ['Guarda', 'Jogador'],
  nodes
});

test('inicia na fala configurada sem alterar o diálogo original', () => {
  const source = dialogue([
    node('inicio', [choice('Continuar', 'fim')]),
    node('fim')
  ]);
  const before = JSON.stringify(source);
  const preview = createDialoguePreview(source);
  assert.equal(preview.currentNodeId, 'inicio');
  assert.deepEqual(preview.route, ['inicio']);
  assert.equal(preview.steps, 1);
  assert.equal(preview.ended, false);
  assert.equal(JSON.stringify(source), before);
});

test('avança quando o jogador escolhe um destino existente', () => {
  const preview = createDialoguePreview(dialogue([
    node('inicio', [choice('Ir ao mercado', 'mercado')]),
    node('mercado')
  ]));
  const next = chooseDialoguePreview(preview, 0);
  assert.equal(next.currentNodeId, 'mercado');
  assert.deepEqual(next.route, ['inicio', 'mercado']);
  assert.equal(next.steps, 2);
  assert.equal(next.ended, true);
  assert.equal(next.endReason, 'Esta fala encerra a conversa.');
});

test('encerra a conversa quando uma escolha não possui destino', () => {
  const preview = createDialoguePreview(dialogue([
    node('inicio', [choice('Encerrar por aqui')])
  ]));
  const ended = chooseDialoguePreview(preview, 0);
  assert.equal(ended.ended, true);
  assert.match(ended.endReason, /Encerrar por aqui/);
  assert.equal(ended.currentNodeId, 'inicio');
  assert.equal(ended.steps, 2);
});

test('permite voltar mesmo depois de selecionar uma opção final', () => {
  const preview = createDialoguePreview(dialogue([
    node('inicio', [choice('Finalizar')])
  ]));
  const ended = chooseDialoguePreview(preview, 0);
  const restored = stepBackDialoguePreview(ended);
  assert.equal(restored.currentNodeId, 'inicio');
  assert.equal(restored.ended, false);
  assert.equal(restored.steps, 1);
  assert.equal(restored.history.length, 0);
});

test('reinicia o teste no nó inicial e limpa o histórico de navegação', () => {
  const preview = createDialoguePreview(dialogue([
    node('inicio', [choice('Continuar', 'meio')]),
    node('meio', [choice('Voltar ao meio', 'meio')])
  ]));
  const progressed = chooseDialoguePreview(preview, 0);
  const looped = chooseDialoguePreview(progressed, 0);
  const restarted = restartDialoguePreview(looped);
  assert.equal(restarted.currentNodeId, 'inicio');
  assert.deepEqual(restarted.route, ['inicio']);
  assert.equal(restarted.steps, 1);
  assert.equal(restarted.history.length, 0);
  assert.equal(restarted.ended, false);
});

test('suporta ciclos intencionais sem travar a simulação', () => {
  const preview = createDialoguePreview(dialogue([
    node('inicio', [choice('Repetir', 'inicio'), choice('Terminar')])
  ]));
  const looped = chooseDialoguePreview(preview, 0);
  assert.equal(looped.currentNodeId, 'inicio');
  assert.deepEqual(looped.route, ['inicio', 'inicio']);
  assert.equal(looped.ended, false);
  assert.equal(looped.steps, 2);
});

test('ignora seleção inválida e não avança depois do encerramento', () => {
  const preview = createDialoguePreview(dialogue([
    node('inicio', [choice('Encerrar')])
  ]));
  assert.equal(chooseDialoguePreview(preview, -1), preview);
  assert.equal(chooseDialoguePreview(preview, 3), preview);
  const ended = chooseDialoguePreview(preview, 0);
  assert.equal(chooseDialoguePreview(ended, 0), ended);
});

test('recusa uma conversa sem nó inicial válido', () => {
  assert.equal(createDialoguePreview(dialogue([node('outro')], 'inexistente')), null);
});

test('a prévia pode retornar da fala final anterior', () => {
  const preview = createDialoguePreview(dialogue([
    node('inicio', [choice('Avançar', 'fim')]),
    node('fim')
  ]));
  const ended = chooseDialoguePreview(preview, 0);
  assert.equal(ended.ended, true);
  const back = stepBackDialoguePreview(ended);
  assert.equal(back.currentNodeId, 'inicio');
  assert.equal(back.route.length, 1);
  assert.equal(back.ended, false);
});
