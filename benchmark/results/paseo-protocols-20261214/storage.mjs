import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
registerHooks({resolve(s,c,n){try{return n(s,c)}catch(e){if(e.code!=='ERR_MODULE_NOT_FOUND'||!s.startsWith('.'))throw e;return n(s+'.ts',c)}}});
const {applyDisplay,project,persist}=await import('../../../plugin/shared/engine.ts');
const {gallery}=await import('../../../plugin/shared/gallery.ts');
const {runs}=JSON.parse(readFileSync(new URL('compact-recheck.json',import.meta.url)));
const cases=[...gallery,...runs.filter(r=>r.scenario==='work').map(r=>({id:'launch',source:r.turns[0].reply.split('\n').slice(2,-1).join('\n')}))];
const rows=cases.map(({id,source})=>{
 const p=applyDisplay(source,id); const saved=persist(p);
 const bytes=x=>Buffer.byteLength(JSON.stringify(x));
 const t=performance.now();for(let i=0;i<30;i++)project(saved);
 const m=performance.now();for(let i=0;i<30;i++)project(p);
 return {id,total:bytes(p),saved:bytes(saved),restoreAndProject:(m-t)/30,project:(performance.now()-m)/30};
});
for(const g of [rows.slice(0,-3),rows.slice(-3)]){
 const sum=k=>g.reduce((a,x)=>a+x[k],0);
 const median=k=>g.map(x=>x[k]).sort((a,b)=>a-b)[Math.floor(g.length/2)];
 console.log({n:g.length,bytes:sum('total'),saved:sum('saved'),medianRestoreAndProject:median('restoreAndProject'),medianProject:median('project')})
}
