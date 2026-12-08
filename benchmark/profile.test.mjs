import test from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { createLibrary, defineComponent } from "@openuidev/lang-core";
import { createA2UIClient } from "@openuidev/a2ui";

test("OpenUI A2UI-profile supports independent surfaces and statement/data patches", async () => {
  const Text = defineComponent({name:"Text",component:null,description:"Text",props:z.object({value:z.string()})});
  const library = createLibrary({components:[Text],root:"Text"});
  const outbound = [];
  const id="urn:benchmark:profile";
  const client = createA2UIClient({schema:library.toJSONSchema(),rootName:library.root,
    rendererCapabilities:{"v1.0":{supportedCatalogIds:[id]}},onMessage:m=>outbound.push(m)});
  const apply=async m=>{
    const result=await client.process({version:"v1.0",...m});
    assert.equal(result.ok,true,JSON.stringify(result.issues));
  };
  await apply({createSurface:{surfaceId:"todo",catalogId:id,dataModel:{title:"Todo"},components:['root = Text($title)']}});
  await apply({createSurface:{surfaceId:"plan",catalogId:id,dataModel:{title:"Plan"},components:['root = Text($title)']}});
  await apply({updateDataModel:{surfaceId:"todo",path:"/title",value:"Todo revised"}});
  await apply({updateComponents:{surfaceId:"plan",components:['root = Text("Schedule revised")']}});
  assert.equal(client.getSurface("todo").dataModel.title,"Todo revised");
  assert.match(client.getSurface("todo").source,/Text\(\$title\)/);
  assert.match(client.getSurface("plan").source,/Schedule revised/);
  client.dispatchAction({surfaceId:"todo",name:"submit",sourceComponentId:"root",context:{title:"Todo revised"}});
  assert.equal(outbound.at(-1)?.action?.surfaceId,"todo");
  await apply({deleteSurface:{surfaceId:"todo"}});
  assert.equal(client.getSurface("todo"),undefined);
  assert.ok(client.getSurface("plan"));
});
