const key = process.env.GEMINI_API_KEY;
if (!key) throw new Error('GEMINI_API_KEY is missing');
let url = 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=100';
const all = [];
do {
  const r = await fetch(url,{headers:{'x-goog-api-key':key}});
  const d = await r.json();
  if (!r.ok) throw new Error(`Gemini models request: HTTP ${r.status} ${d.error?.status ?? ''}`);
  all.push(...d.models);
  url=d.nextPageToken?'https://generativelanguage.googleapis.com/v1beta/models?pageSize=100&pageToken='+encodeURIComponent(d.nextPageToken):null;
} while(url);
console.log(all.filter(m=>m.supportedGenerationMethods?.includes('generateContent')).map(m=>m.name).join('\n'));
