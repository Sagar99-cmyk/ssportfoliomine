import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
import { completeChat, type ChatTurn } from './router';
import { searchPortfolioKnowledge } from './knowledgeEngine';
import { addVisitorMemory, searchVisitorMemories } from './memoryService';

export type GraphIntent = 'portfolio' | 'general' | 'smalltalk';

const JarvisGraphState = Annotation.Root({
  sessionKey: Annotation<string>(),
  message: Annotation<string>(),
  intent: Annotation<GraphIntent>(),
  ragContext: Annotation<string>(),
  memoryContext: Annotation<string>(),
  systemPrompt: Annotation<string>(),
  historyTurns: Annotation<ChatTurn[]>(),
  maxTokens: Annotation<number>(),
  temperature: Annotation<number>(),
  reply: Annotation<string>(),
  providerName: Annotation<string>(),
  model: Annotation<string>(),
});

async function classifyNode(state: typeof JarvisGraphState.State) {
  const q = state.message.toLowerCase();
  if (/^(hi|hello|hey|thanks|thank you|ok|okay|bye|good\s+(morning|afternoon|evening))\b/i.test(q.trim())) {
    return { intent: 'smalltalk' as GraphIntent };
  }
  if (/(sagar|project|skill|power bi|mysql|python|resume|bca|presidency|dashboard|pg rental|contact|email|hire)/i.test(q)) {
    return { intent: 'portfolio' as GraphIntent };
  }
  return { intent: state.intent || ('general' as GraphIntent) };
}

async function knowledgeNode(state: typeof JarvisGraphState.State) {
  if (state.intent !== 'portfolio' || process.env.AI_RAG_ENABLED === 'false') {
    return { ragContext: '' };
  }
  try {
    const hits = await searchPortfolioKnowledge(state.message, 3);
    const ragContext = hits.map((h) => `[RAG: ${h.title}] ${h.content}`).join('\n');
    return { ragContext };
  } catch {
    return { ragContext: '' };
  }
}

async function memoryNode(state: typeof JarvisGraphState.State) {
  if (!state.sessionKey || process.env.AI_MEMORY_ENABLED === 'false') {
    return { memoryContext: '' };
  }
  try {
    // Capture explicit visitor preference statements (e.g. "I'm interested in Python projects")
    if (/\b(i am|i'm|interested in|looking for|prefer|focus on)\b/i.test(state.message)) {
      await addVisitorMemory({
        userId: state.sessionKey,
        content: state.message.slice(0, 300),
        memoryType: 'preference',
        source: 'langgraph',
      });
    }
    const memories = await searchVisitorMemories(state.sessionKey, state.message, 3);
    const memoryContext = memories.map((m) => `- ${m.content}`).join('\n');
    return { memoryContext };
  } catch {
    return { memoryContext: '' };
  }
}

async function generateNode(state: typeof JarvisGraphState.State) {
  const enrichedSystem = [
    state.systemPrompt,
    state.ragContext ? `\nRETRIEVED PORTFOLIO KNOWLEDGE:\n${state.ragContext}` : '',
    state.memoryContext ? `\nVISITOR CONTEXT MEMORY:\n${state.memoryContext}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const turns: ChatTurn[] = [
    { role: 'system', content: enrichedSystem },
    ...state.historyTurns,
    { role: 'user', content: state.message },
  ];

  const result = await completeChat({
    messages: turns,
    task: 'chat',
    maxTokens: state.maxTokens,
    temperature: state.temperature,
  });

  let cleanText = String(result.text || '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/^(?:Here's a thinking process:|Thinking Process:|\d+\.\s*\*\*?Analyze User Input)[\s\S]*/i, '')
    .trim();
  if (cleanText.includes('<think>')) cleanText = cleanText.split('<think>')[0].trim();

  return {
    reply: cleanText || result.text,
    providerName: result.providerName,
    model: result.model,
  };
}

const workflow = new StateGraph(JarvisGraphState)
  .addNode('classify', classifyNode)
  .addNode('knowledge', knowledgeNode)
  .addNode('memory', memoryNode)
  .addNode('generate', generateNode)
  .addEdge(START, 'classify')
  .addEdge('classify', 'knowledge')
  .addEdge('knowledge', 'memory')
  .addEdge('memory', 'generate')
  .addEdge('generate', END);

const compiledJarvisGraph = workflow.compile();

export async function runJarvisLangGraph(input: {
  sessionKey: string;
  message: string;
  intent: GraphIntent;
  systemPrompt: string;
  historyTurns: ChatTurn[];
  maxTokens: number;
  temperature: number;
}): Promise<{
  reply: string;
  providerName: string;
  model: string;
  ragContext: string;
  memoryContext: string;
}> {
  const out = await compiledJarvisGraph.invoke({
    sessionKey: input.sessionKey,
    message: input.message,
    intent: input.intent,
    ragContext: '',
    memoryContext: '',
    systemPrompt: input.systemPrompt,
    historyTurns: input.historyTurns,
    maxTokens: input.maxTokens,
    temperature: input.temperature,
    reply: '',
    providerName: '',
    model: '',
  });

  return {
    reply: out.reply,
    providerName: out.providerName,
    model: out.model,
    ragContext: out.ragContext,
    memoryContext: out.memoryContext,
  };
}
