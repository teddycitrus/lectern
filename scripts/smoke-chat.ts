/** Headless classroom turn: npx tsx --conditions=react-server scripts/smoke-chat.ts <stageId> "question" [sceneIndex] */
import { loadStage } from '../lib/server/storage';
import { runClassroomTurn } from '../lib/server/classroom/director';
import { emptyBoard } from '../lib/whiteboard';

async function main() {
  const [stageId, question, idx, trigger] = process.argv.slice(2);
  const discussion = !!trigger;
  const stage = await loadStage(stageId);
  if (!stage) throw new Error('no stage');
  const scene = stage.scenes[Number(idx ?? 1)] ?? null;
  console.log(`scene: ${scene?.title}`);
  const t0 = Date.now();
  let cur = '';
  await runClassroomTurn({
    ctx: { stage, scene, agents: stage.agents, whiteboard: emptyBoard(), sessionType: discussion ? "discussion" : "qa", discussionTopic: discussion ? question : undefined, triggerAgentId: trigger, agentResponses: [], depth: "thorough" },
    history: discussion ? [] : [{ role: "user", content: question }],
    emit: (e) => {
      const t = ((Date.now() - t0) / 1000).toFixed(1);
      if (e.type === 'text_delta') { if (cur !== e.messageId) { cur = e.messageId; } process.stdout.write(e.delta); return; }
      if (e.type === 'agent_start') console.log(`\n[${t}s] >> ${e.agentName}`);
      else if (e.type === 'action') console.log(`\n[${t}s]   action ${e.action.type} ${JSON.stringify(e.action).slice(0, 160)}`);
      else if (e.type === 'done') console.log(`\n[${t}s] done closed=${e.closed} reason=${e.endReason ?? ''} board=${e.whiteboard.elements.length} els`);
      else console.log(`\n[${t}s] ${JSON.stringify(e).slice(0, 200)}`);
    },
  });
}
main().catch((e) => { console.error(e); process.exit(1); });
