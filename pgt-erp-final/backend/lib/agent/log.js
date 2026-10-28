import { writeAudit } from '../audit.js';

/** Question, tool names, and a short answer. Never throws to the caller. */
export async function logAgentQuery(prisma, entry) {
  const question = String(entry.question || '').slice(0, 2000);
  const answerSummary = String(entry.answerSummary || '').replace(/\s+/g, ' ').trim().slice(0, 500);
  const tools = entry.tools || [];
  let id = null;
  try {
    const row = await prisma.agentQueryLog.create({
      data: {
        userId: entry.userId || null,
        apiKeyId: entry.apiKeyId || null,
        source: entry.source || 'chat',
        question,
        toolsCalled: JSON.stringify(tools),
        answerSummary,
        denied: Boolean(entry.denied),
      },
    });
    id = row.id;
  } catch (err) {
    console.error('[agent log]', err.message);
  }
  await writeAudit(prisma, {
    table: 'agent_query',
    recordId: id ?? entry.source ?? 'chat',
    action: 'ask',
    newValues: { source: entry.source || 'chat', tools, summary: answerSummary, denied: Boolean(entry.denied) },
    userId: entry.userId || null,
    ip: entry.ip || null,
  });
  return id;
}
