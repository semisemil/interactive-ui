import assert from 'node:assert/strict';

export async function mermaidThemes(t,{theme,open,allThemes,visible,until,role}){
  const {page}=t;
  await open(t,'MermaidThemes');
  for(const scheme of ['light','dark']){
    await page.emulateMedia({colorScheme:scheme});
    const root=visible(page.getByTestId('iui-'+scheme)).first();
    await root.waitFor();
    for(const style of allThemes){
      await theme(page,style);
      await page.setViewportSize({width:390,height:950});
      const checkbox=role(root,'checkbox','결제 승인');
      const answer=await checkbox.isChecked()?'거절':'승인';
      await checkbox.press('Enter');
      await until(page,async()=>await checkbox.isChecked()===(answer==='승인'),'keyboard toggle');
      const image=role(root,'group','결제 흐름');
      await image.waitFor();
      assert(await image.getAttribute('aria-describedby'),await image.evaluate(el=>el.outerHTML.slice(0,450)));
      await until(page,async()=>await image.evaluate((el,value)=>
        document.getElementById(el.getAttribute('aria-describedby'))?.textContent.includes(': '+value),answer),'accessible response');
      const svg=root.frameLocator('iframe').locator('svg.pele-sequence');
      await svg.waitFor();
      await until(page,async()=>await svg.locator('text').evaluateAll((items,value)=>
        items.filter(el=>el.textContent===value).length===2,answer),'both responses');
      const result=await svg.evaluate(el=>{
        const rect=el.getBoundingClientRect();
        const labels=[...el.querySelectorAll('text')];
        const markers=[...el.querySelectorAll('.pele-marker')];
        const bg=document.createElement('span');
        bg.style.color='var(--pele-bg)';
        document.body.append(bg);
        const color=getComputedStyle(bg).color;
        bg.remove();
        return {
          labels:labels.every(label=>{
            const box=label.getBoundingClientRect();
            return box.width>0&&box.left>=rect.left-1&&box.right<=rect.right+1&&box.bottom<=rect.bottom+1&&
              box.top>=rect.top-1&&getComputedStyle(label).fill!==color;
          }),
          arrows:markers.filter(m=>m.getBoundingClientRect().width>0&&getComputedStyle(m).fill!==color).length,
          fits:rect.width<=innerWidth+1&&rect.height<=innerHeight+1,
        };
      });
      assert.deepEqual(result,{labels:true,arrows:4,fits:true},style+' '+scheme+' '+JSON.stringify(result));
      await page.setViewportSize({width:1280,height:1000});
    }
  }
}
