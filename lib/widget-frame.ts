/**
 * Widgets run in an iframe sandboxed without allow-same-origin, so touching
 * localStorage, sessionStorage or document.cookie throws a SecurityError.
 * Libraries such as Pyodide read sessionStorage while loading and die there,
 * which leaves `loadPyodide` undefined. This shim swaps in in-memory storage
 * before any widget script runs; widgets lose nothing they could have kept.
 */
export const STORAGE_SHIM = `<script data-lectern-shim>(function(){
function mem(){var m=new Map();return{get length(){return m.size},key:function(i){var k=Array.from(m.keys())[i];return k===undefined?null:k},getItem:function(k){k=String(k);return m.has(k)?m.get(k):null},setItem:function(k,v){m.set(String(k),String(v))},removeItem:function(k){m.delete(String(k))},clear:function(){m.clear()}}}
["localStorage","sessionStorage"].forEach(function(n){try{window[n].length}catch(e){try{Object.defineProperty(window,n,{value:mem(),configurable:true})}catch(_){}}});
try{document.cookie}catch(e){try{var c="";Object.defineProperty(document,"cookie",{get:function(){return c},set:function(v){c=String(v)},configurable:true})}catch(_){}}
})();</script>`;

/** Put the storage shim first in the document so it runs before any widget script. */
export function prepareWidgetHtml(html: string): string {
  if (html.includes('data-lectern-shim')) return html;
  const head = html.match(/<head[^>]*>/i);
  if (head && head.index !== undefined) {
    const at = head.index + head[0].length;
    return html.slice(0, at) + STORAGE_SHIM + html.slice(at);
  }
  const doc = html.match(/<html[^>]*>/i);
  if (doc && doc.index !== undefined) {
    const at = doc.index + doc[0].length;
    return html.slice(0, at) + '<head>' + STORAGE_SHIM + '</head>' + html.slice(at);
  }
  return STORAGE_SHIM + html;
}
