export function analyzeDialogueFlow(input) {
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const nodes = Array.isArray(source.nodes) ? source.nodes.filter(node => node && typeof node === 'object' && !Array.isArray(node)) : [];
  const participants = Array.isArray(source.participants)
    ? new Set(source.participants.map(value => String(value ?? '').trim().toLocaleLowerCase('pt-BR')).filter(Boolean))
    : new Set();
  const issues = [];
  const nodeIds = new Set();
  const nodeById = new Map();
  const adjacency = new Map();
  let choiceCount = 0;

  const addIssue = (severity, code, nodeId, message, focusField = 'node', choiceIndex = null) => {
    issues.push({ severity, code, nodeId: nodeId || '', message, focusField, choiceIndex });
  };

  if (!nodes.length) {
    addIssue('error', 'empty-dialogue', '', 'Adicione pelo menos uma fala ao diálogo.');
  }

  for (const node of nodes) {
    const id = String(node.id ?? '').trim();
    if (!id) {
      addIssue('error', 'missing-node-id', '', 'Existe uma fala sem identificador.');
      continue;
    }
    if (nodeIds.has(id)) {
      addIssue('error', 'duplicate-node-id', id, 'O identificador desta fala está duplicado.');
      continue;
    }
    nodeIds.add(id);
    nodeById.set(id, node);
    adjacency.set(id, []);
  }

  const startNodeId = String(source.startNodeId ?? '').trim();
  if (!nodeById.has(startNodeId)) {
    addIssue('error', 'invalid-start', startNodeId, 'A fala inicial não aponta para um nó existente.');
  }

  for (const [id, node] of nodeById) {
    const speaker = String(node.speaker ?? '').trim();
    const speech = String(node.text ?? '').trim();
    if (!speaker) {
      addIssue('error', 'empty-speaker', id, 'Defina o personagem que fala.', 'speaker');
    } else if (participants.size && !participants.has(speaker.toLocaleLowerCase('pt-BR'))) {
      addIssue('error', 'unknown-speaker', id, 'O personagem não aparece na lista de participantes.', 'speaker');
    }
    if (!speech) {
      addIssue('error', 'empty-speech', id, 'Esta fala está sem texto.', 'text');
    }

    const choices = Array.isArray(node.choices) ? node.choices : [];
    choiceCount += choices.length;
    if (choices.length > 8) {
      addIssue('error', 'too-many-choices', id, 'Esta fala ultrapassa o limite de 8 escolhas.');
    }
    const labels = new Map();
    for (let index = 0; index < choices.length; index += 1) {
      const choice = choices[index] && typeof choices[index] === 'object' ? choices[index] : {};
      const label = String(choice.text ?? '').trim();
      if (!label) {
        addIssue('error', 'empty-choice-label', id, 'A escolha ' + (index + 1) + ' está sem texto.', 'choice', index);
      } else {
        const normalizedLabel = label.toLocaleLowerCase('pt-BR');
        if (labels.has(normalizedLabel)) {
          addIssue('warning', 'duplicate-choice-label', id, 'Esta escolha repete o texto de outra opção da mesma fala.', 'choice', index);
        } else {
          labels.set(normalizedLabel, index);
        }
      }

      const target = choice.nextNodeId === null || choice.nextNodeId === undefined || choice.nextNodeId === ''
        ? null : String(choice.nextNodeId).trim();
      if (target) {
        if (!nodeById.has(target)) {
          addIssue('error', 'missing-target', id, 'A escolha ' + (index + 1) + ' aponta para a fala inexistente "' + target + '".', 'choice', index);
        } else {
          adjacency.get(id).push(target);
        }
      }
    }
  }

  const reachable = new Set();
  if (nodeById.has(startNodeId)) {
    const queue = [startNodeId];
    reachable.add(startNodeId);
    for (let cursor = 0; cursor < queue.length; cursor += 1) {
      const current = queue[cursor];
      for (const target of adjacency.get(current) || []) {
        if (!reachable.has(target)) {
          reachable.add(target);
          queue.push(target);
        }
      }
    }
  }

  for (const id of nodeById.keys()) {
    if (!reachable.has(id)) {
      addIssue('warning', 'unreachable-node', id, 'Esta fala não pode ser alcançada a partir do início.');
    }
  }

  // Um nó consegue terminar quando não tem escolhas, possui uma opção de encerrar
  // ou aponta para outro nó que já tem algum caminho até um final.
  const canFinish = new Set();
  for (const [id, node] of nodeById) {
    const choices = Array.isArray(node.choices) ? node.choices : [];
    if (!choices.length || choices.some(choice => !choice?.nextNodeId)) canFinish.add(id);
  }
  let changed = true;
  while (changed) {
    changed = false;
    for (const id of nodeById.keys()) {
      if (canFinish.has(id)) continue;
      if ((adjacency.get(id) || []).some(target => canFinish.has(target))) {
        canFinish.add(id);
        changed = true;
      }
    }
  }
  const nonTerminatingNodes = [...reachable].filter(id => !canFinish.has(id));
  for (const id of nonTerminatingNodes) {
    addIssue('warning', 'no-ending-path', id, 'A partir desta fala não existe caminho conhecido até um final.');
  }

  // Conta arestas de retorno durante uma busca em profundidade; ciclos podem ser intencionais.
  const visited = new Set();
  const active = new Set();
  let cycleEdges = 0;
  const visit = id => {
    visited.add(id);
    active.add(id);
    for (const target of adjacency.get(id) || []) {
      if (active.has(target)) cycleEdges += 1;
      else if (!visited.has(target)) visit(target);
    }
    active.delete(id);
  };
  for (const id of nodeById.keys()) {
    if (!visited.has(id)) visit(id);
  }

  const endingCount = [...nodeById.values()].reduce((total, node) => {
    const choices = Array.isArray(node.choices) ? node.choices : [];
    return total + (choices.length ? choices.filter(choice => !choice?.nextNodeId).length : 1);
  }, 0);
  const severityOrder = { error: 0, warning: 1, info: 2 };
  issues.sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity]);

  const stats = {
    nodeCount: nodeById.size,
    choiceCount,
    reachableCount: reachable.size,
    unreachableCount: Math.max(0, nodeById.size - reachable.size),
    endingCount,
    cycleEdges,
    nonTerminatingCount: nonTerminatingNodes.length,
    errorCount: issues.filter(issue => issue.severity === 'error').length,
    warningCount: issues.filter(issue => issue.severity === 'warning').length
  };

  return { issues, stats, ok: stats.errorCount === 0 };
}
