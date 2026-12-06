import { callLLM } from '@/lib/server/llm';

/** Short-answer grading. Same prompt, parse and fallback as OpenMAIC's /api/quiz-grade. */
export async function POST(req: Request) {
  const { question, userAnswer, points = 1, commentPrompt } = (await req.json()) as {
    question: string;
    userAnswer: string;
    points?: number;
    commentPrompt?: string;
  };
  const system = `You are a professional educational assessor. Grade the student's answer and provide brief feedback.
You must reply in the following JSON format only (no other content):
{"score": <integer from 0 to ${points}>, "comment": "<one or two sentences of feedback>"}`;
  const user = `Question: ${question}
Full marks: ${points} points
${commentPrompt ? `Grading guidance: ${commentPrompt}\n` : ''}Student answer: ${userAnswer}`;
  try {
    const raw = await callLLM({ system, messages: [{ role: 'user', content: user }], fast: true });
    const m = raw.match(/\{[\s\S]*\}/);
    const parsed = m ? (JSON.parse(m[0]) as { score?: number; comment?: string }) : null;
    if (!parsed || typeof parsed.score !== 'number') throw new Error('unparseable');
    const score = Math.round(Math.max(0, Math.min(points, parsed.score)));
    return Response.json({ score, comment: String(parsed.comment ?? '') });
  } catch {
    return Response.json({ score: points / 2, comment: 'Answer received. Please refer to the standard answer.' });
  }
}
