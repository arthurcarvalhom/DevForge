import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeDialogueFlow } from '../public/dialogue-analysis.js';

const node = (id, choices = [], text = 'Uma fala válida.', speaker = 'Guarda') => ({
  id, speaker, text, choices
});
const choice = (text, nextNodeId = null) => ({ text, nextNodeId });
const graph = (nodes, startNodeId = 'fala_1', participants = ['Guarda']) => ({
  startNodeId, participants, nodes
});

test('reconhece um diálogo ramificado e alcançável', () => {
  const result = analyzeDialogueFlow(graph([
    node('fala_1', [choice('Entrar', 'fala_2'), choice('Sair')]),
    node('fala_2')
  ]));
  assert.equal(result.ok, true);
  assert.equal(result.stats.nodeCount, 2);
  assert.equal(result.stats.reachableCount, 2);
  assert.equal(result.stats.endingCount, 2);
  assert.equal(result.stats.errorCount, 0);
  assert.equal(result.stats.warningCount, 0);
});

test('identifica falas que não podem ser alcançadas', () => {
  const result = analyzeDialogueFlow(graph([
    node('fala_1', [choice('Continuar', 'fala_2')]),
    node('fala_2'),
    node('fala_3')
  ]));
  assert.equal(result.stats.unreachableCount, 1);
  assert.ok(result.issues.some(issue => issue.code === 'unreachable-node' && issue.nodeId === 'fala_3'));
});

test('aponta texto de fala e texto de escolha obrigatórios', () => {
  const result = analyzeDialogueFlow(graph([
    node('fala_1', [choice('   ')], '   ')
  ]));
  assert.equal(result.ok, false);
  assert.ok(result.issues.some(issue => issue.code === 'empty-speech' && issue.focusField === 'text'));
  assert.ok(result.issues.some(issue => issue.code === 'empty-choice-label' && issue.choiceIndex === 0));
});

test('avisa quando duas escolhas na mesma fala têm o mesmo rótulo', () => {
  const result = analyzeDialogueFlow(graph([
    node('fala_1', [choice('Abrir porta'), choice('abrir PORTA')])
  ]));
  assert.equal(result.stats.errorCount, 0);
  assert.equal(result.stats.warningCount, 1);
  assert.equal(result.issues[0].code, 'duplicate-choice-label');
});

test('diferencia um ciclo com saída de um ciclo sem caminho até um final', () => {
  const withExit = analyzeDialogueFlow(graph([
    node('fala_1', [choice('Repetir', 'fala_1'), choice('Encerrar')])
  ]));
  const closedLoop = analyzeDialogueFlow(graph([
    node('fala_1', [choice('Ir', 'fala_2')]),
    node('fala_2', [choice('Voltar', 'fala_1')])
  ]));
  assert.equal(withExit.stats.cycleEdges, 1);
  assert.equal(withExit.stats.nonTerminatingCount, 0);
  assert.equal(closedLoop.stats.cycleEdges, 1);
  assert.equal(closedLoop.stats.nonTerminatingCount, 2);
  assert.ok(closedLoop.issues.some(issue => issue.code === 'no-ending-path'));
});

test('detecta destino inexistente e personagem fora dos participantes', () => {
  const result = analyzeDialogueFlow(graph([
    node('fala_1', [choice('Seguir', 'nao_existe')], 'Uma fala.', 'Mercador')
  ]));
  assert.ok(result.issues.some(issue => issue.code === 'missing-target'));
  assert.ok(result.issues.some(issue => issue.code === 'unknown-speaker'));
  assert.ok(result.stats.errorCount >= 2);
});

test('detecta início inválido e diálogo vazio', () => {
  const empty = analyzeDialogueFlow(graph([], 'fala_1'));
  const invalidStart = analyzeDialogueFlow(graph([node('fala_1')], 'fala_9'));
  assert.ok(empty.issues.some(issue => issue.code === 'empty-dialogue'));
  assert.ok(invalidStart.issues.some(issue => issue.code === 'invalid-start'));
});


test('detecta identificadores duplicados e limite excedido de escolhas', () => {
  const tooManyChoices = Array.from({ length: 9 }, (_, index) => choice('Opção ' + index));
  const result = analyzeDialogueFlow(graph([
    node('fala_1', tooManyChoices),
    node('fala_1')
  ]));
  assert.ok(result.issues.some(issue => issue.code === 'duplicate-node-id'));
  assert.ok(result.issues.some(issue => issue.code === 'too-many-choices'));
});

test('identifica personagem que não pertence aos participantes', () => {
  const result = analyzeDialogueFlow(graph([
    node('fala_1', [], 'Mensagem.', 'Viajante')
  ]));
  assert.ok(result.issues.some(issue => issue.code === 'unknown-speaker'));
});
