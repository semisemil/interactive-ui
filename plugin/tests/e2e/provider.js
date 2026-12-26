import answers from "./server/answers";

const catalog = {
  models: [{id:"local", label:"Local fixture"}], defaultModel:"local",
  modes: [{id:"default", label:"Default"}], defaultMode:"default", thinkingOptions:[],
};

export default function contribute(server) {
  server.registerProvider({
    id:"ui-fixture", label:"UI fixture",
    async connect() {
      const capabilities = ["prompt.message"];
      const listeners = new Set();
      const emit = event => listeners.forEach(listener => listener(event));
      let next = 0;
      return {
        version:1, capabilities,
        onEvent(listener) { listeners.add(listener); return () => listeners.delete(listener); },
        async close() { listeners.clear(); },
        async send(input) {
          const {sessionId, requestId} = input;
          if (input.type === "catalog") return emit({type:"catalog", requestId, catalog});
          if (input.type === "session.open") {
            emit({type:"session.opened", requestId, sessionId, capabilities, restoration:"core", cwd:input.config.cwd});
            emit({type:"session.config", sessionId, config:{...catalog, model:"local", mode:"default"}});
            return emit({type:"session.ready", sessionId, requestId});
          }
          if (input.type === "session.close") return emit({type:"session.closed", sessionId});
          if (input.type !== "session.prompt") return;
          const {clientMessageId} = input.prompt;
          const text = input.prompt.input.content.find(part => part.type === "text")?.text.trim();
          if (!Object.hasOwn(answers, text)) throw Error("Unexpected fixture prompt: " + text);
          const turnId = "turn-" + ++next;
          emit({type:"timeline.item", sessionId, item:{type:"user_message", id:"user:"+turnId, text, clientMessageId}});
          emit({type:"session.prompt_result", sessionId, clientMessageId, result:{type:"turn", turnId}});
          emit({type:"session.turn", sessionId, turnId, state:"started"});
          const answer = answers[text];
          if (Array.isArray(answer)) {
            const chunk=index=>emit({type:"timeline.item",sessionId,item:{type:"assistant_message",id:"answer:"+turnId+":"+index,messageId:turnId,text:answer[index]}});
            const delays = answer.length === 2 ? [250, 5200] : answer.map((_, index) => 250 + index * 1800);
            answer.forEach((_, index) => {
              setTimeout(() => {
                chunk(index);
                if (index === answer.length - 1) emit({type:"session.turn",sessionId,turnId,state:"completed"});
              }, delays[index]);
            });
            return;
          } else emit({type:"timeline.item", sessionId, item:{type:"assistant_message", id:"answer:"+turnId, text:answer}});
          emit({type:"session.turn", sessionId, turnId, state:"completed"});
        },
      };
    },
  });
  return () => {};
}
