"""Local, compact aggregation; never sends provider requests or prints conversations.
python benchmark/current-install-summary.py <prepared-root>
Refuses incomplete campaigns and unmatched call-level accounting.
"""
import collections,json,pathlib,sys
root=pathlib.Path(sys.argv[1]).resolve()
assert root.name.startswith('iui-current-install-')
meta=json.loads((root/'campaign.json').read_text(encoding='utf-8'))
assert len(meta['ledger'])==60
assert all(x['status']=='completed' for x in meta['ledger'])
assert all(x['wait']['status']=='idle' for x in meta['ledger']), 'Not all turns settled idle'
groups=collections.defaultdict(list)
for x in meta['ledger']: groups[(x['arm'],x['agentId'])].append(x)
assert len(groups)==40
sessions=[]
for (arm,aid),turns in groups.items():
 home=root/arm
 agents=list((home/'agents').rglob(aid+'.json'));assert len(agents)==1
 agent=json.loads(agents[0].read_text(encoding='utf-8'))
 runtime=agent.get('runtimeInfo') or agent.get('persistence',{}).get('runtimeInfo') or {}
 sid=runtime.get('sessionId') or agent.get('persistence',{}).get('sessionId')
 assert sid, 'Missing provider session identity'
 rolls=list((home/'codex/sessions').rglob('*'+sid+'.jsonl'));assert len(rolls)==1
 records=[json.loads(s) for s in rolls[0].read_text(encoding='utf-8').splitlines()]
 contexts=[r['payload'] for r in records if r['type']=='turn_context']
 assert contexts and all(c.get('model')==meta['model'] and c.get('effort')=='medium' for c in contexts)
 assert all(c.get('approvals_reviewer')=='auto_review' for c in contexts),'Approval mode mismatch'
 calls=[];seen=set();pending=None
 for r in records:
  p=r.get('payload',{})
  if r['type']=='token_usage_record' and p.get('model')==meta['model']:
   assert pending is None,'Missing token_count for previous call'
   assert p['response_id'] not in seen;seen.add(p['response_id'])
   pending=p
  elif r['type']=='event_msg' and p.get('type')=='token_count' and pending is not None:
   usage=p['info']['last_token_usage']
   assert usage==pending['usage'],'Call accounting mismatch'
   calls.append({'responseId':pending['response_id'],'turnId':pending['turn_id'],'usage':pending['usage']});pending=None
 assert pending is None and calls,'Incomplete call accounting'
 totals={k:sum(c['usage'].get(k,0) for c in calls) for k in ['input_tokens','cached_input_tokens','output_tokens','reasoning_output_tokens','total_tokens']}
 assert totals['total_tokens']==totals['input_tokens']+totals['output_tokens']
 cost=((totals['input_tokens']-totals['cached_input_tokens'])+totals['cached_input_tokens']*.05+totals['output_tokens']*5)/1e6
 sessions.append({'arm':arm,'agentId':aid,'sessionId':sid,'workspaceId':agent.get('workspaceId'),'repeat':turns[0]['repeat'],'scenario':turns[0]['scenario'],'turns':len(turns),'elapsedMs':sum(t['elapsedMs'] for t in turns),'usage':totals,'costUSD':cost,'calls':calls})
summary={}
for scenario in ['plain','inline','logs','code']:
 pair={}
 for arm in ['before','after']:
  rows=[s for s in sessions if s['arm']==arm and s['scenario']==scenario];assert len(rows)==5
  values={'seconds':[s['elapsedMs']/1000 for s in rows],'tokens':[s['usage']['total_tokens'] for s in rows],'costUSD':[s['costUSD'] for s in rows]}
  pair[arm]={k:dict(zip(['p25','median','p75'],sorted(v)[1:4])) for k,v in values.items()}
 pair['changePercent']={k:(pair['after'][k]['median']/pair['before'][k]['median']-1)*100 for k in values}
 summary[scenario]=pair
result={'versions':meta.get('versions'),'pluginVersion':meta['pluginVersion'],'model':meta['model'],'reasoning':meta['reasoning'],'mode':meta['mode'],'summary':summary,'sessions':sessions,'browserStatus':'UNVERIFIED: audit 20 original after conversations before publication'}
(root/'summary.json').write_text(json.dumps(result,indent=2),encoding='utf-8')
print(json.dumps({'sessions':len(sessions),'turns':sum(s['turns'] for s in sessions),'summary':summary}))
