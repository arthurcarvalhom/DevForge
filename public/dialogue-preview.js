function copyDialogue(dialogue) {
  return JSON.parse(JSON.stringify(dialogue || {}));
}

function findNode(dialogue, id) {
  return (Array.isArray(dialogue?.nodes) ? dialogue.nodes : []).find(node => node?.id === id) || null;
}

export function createDialoguePreview(dialogue) {
  const snapshot = copyDialogue(dialogue);
  const startNodeId = String(snapshot.startNodeId || '');
  const startNode = findNode(snapshot, startNodeId);
  if (!startNode) return null;

  const ended = !Array.isArray(startNode.choices) || startNode.choices.length === 0;
  return {
    dialogue: snapshot,
    currentNodeId: startNodeId,
    route: [startNodeId],
    steps: 1,
    history: [],
    ended,
    endReason: ended ? 'Esta fala encerra a conversa.' : ''
  };
}

export function chooseDialoguePreview(state, choiceIndex) {
  if (!state || state.ended || !Number.isInteger(choiceIndex)) return state;
  const currentNode = findNode(state.dialogue, state.currentNodeId);
  const choices = Array.isArray(currentNode?.choices) ? currentNode.choices : [];
  const choice = choices[choiceIndex];
  if (!choice) return state;

  const historyEntry = {
    currentNodeId: state.currentNodeId,
    route: [...state.route],
    steps: state.steps,
    ended: state.ended,
    endReason: state.endReason
  };
  const history = [...state.history, historyEntry];
  const steps = state.steps + 1;
  const targetId = choice.nextNodeId ? String(choice.nextNodeId) : '';
  if (!targetId) {
    return {
      ...state,
      history,
      steps,
      ended: true,
      endReason: 'Conversa encerrada pela escolha: ' + String(choice.text || 'opção final')
    };
  }

  const target = findNode(state.dialogue, targetId);
  if (!target) {
    return {
      ...state,
      history,
      steps,
      ended: true,
      endReason: 'O destino desta escolha não existe. Revise o fluxo antes de salvar.'
    };
  }

  const route = [...state.route, targetId];
  const ended = !Array.isArray(target.choices) || target.choices.length === 0;
  return {
    ...state,
    currentNodeId: targetId,
    route,
    steps,
    history,
    ended,
    endReason: ended ? 'Esta fala encerra a conversa.' : ''
  };
}

export function stepBackDialoguePreview(state) {
  if (!state || !Array.isArray(state.history) || !state.history.length) return state;
  const history = state.history.slice(0, -1);
  const previous = state.history[state.history.length - 1];
  return {
    ...state,
    ...previous,
    history
  };
}

export function restartDialoguePreview(state) {
  return state ? createDialoguePreview(state.dialogue) : null;
}
