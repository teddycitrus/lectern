import { extractText, getDocumentProxy } from 'unpdf';

const MAX_FILES = 5;
const MAX_TOTAL_CHARS = 50_000;

/**
 * Extracts text from up to 5 course material files (PDF, Markdown, plain text)
 * and bundles them the way OpenMAIC does: one "Source Document N" section per
 * file, separated by ---, sharing a 50k character budget.
 */
export async function POST(req: Request) {
  const form = await req.formData();
  const files = form.getAll('files').filter((f): f is File => f instanceof File).slice(0, MAX_FILES);
  if (!files.length) return Response.json({ error: 'No files' }, { status: 400 });
  const docs: { name: string; pages?: number; text: string }[] = [];
  for (const f of files) {
    const buf = new Uint8Array(await f.arrayBuffer());
    if (f.name.toLowerCase().endsWith('.pdf') || f.type === 'application/pdf') {
      const pdf = await getDocumentProxy(buf);
      const { totalPages, text } = await extractText(pdf, { mergePages: false });
      const pages = (text as string[]).map((t, i) => `[Page ${i + 1}]\n${t.trim()}`).join('\n\n');
      docs.push({ name: f.name, pages: totalPages, text: pages });
    } else {
      docs.push({ name: f.name, text: new TextDecoder().decode(buf) });
    }
  }
  // Even split of a reserved budget, remainder proportional to unmet length.
  const reserve = Math.min(1500 * docs.length, MAX_TOTAL_CHARS * 0.4);
  const per = Math.floor(reserve / docs.length);
  const remaining = MAX_TOTAL_CHARS - reserve;
  const unmet = docs.map((d) => Math.max(0, d.text.length - per));
  const totalUnmet = unmet.reduce((a, b) => a + b, 0) || 1;
  let truncated = false;
  const sections = docs.map((d, i) => {
    const budget = per + Math.floor((remaining * unmet[i]) / totalUnmet);
    let text = d.text;
    if (text.length > budget) {
      truncated = true;
      const cut = text.lastIndexOf(' ', budget);
      text = text.slice(0, cut > budget * 0.8 ? cut : budget);
    }
    return `## Source Document ${i + 1}: ${d.name}\n- Order: ${i + 1}${d.pages ? `\n- Pages: ${d.pages}` : ''}\n\n${text}`;
  });
  return Response.json({
    text: sections.join('\n\n---\n\n'),
    files: docs.map((d) => ({ name: d.name, pages: d.pages, chars: d.text.length })),
    truncated,
  });
}
