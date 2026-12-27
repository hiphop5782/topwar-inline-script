export async function collectAppearanceImages(nav, exporter, progress, cancelled, onFiles) {
  const check = () => { if (cancelled()) throw new Error("사용자 중지"); };

  let opened = false;
  try {
    check();
    if (!nav.findProfileRoot()) {
      progress("프로필 열기");
      const result = await nav.openOwnProfile();
      if (!result?.ok) throw new Error(result?.reason || "프로필 열기 실패");
      opened = !result.alreadyOpen;
    }
    async function activate(key, name) {
      check();
      let data;
      for (let attempt = 0; attempt < 3; attempt++) {
        check();
        progress(name + " 목록 준비" + (attempt ? " · 재시도 " + attempt : ""));
        data = await nav.collectProfileTab(key);
        if (data?.ok) break;
        if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 500));
      }
      check();
      if (!data?.ok) throw new Error(name + " · " + (data?.reason || "목록 로딩 실패"));
      return data;
    }
    check();
    return await exporter({activate, progress, cancelled, onFiles});
  } finally {
    if (opened && nav.findProfileRoot()) await nav.closeOwnProfile();
  }
}

export async function uploadAppearance(files,progress,signal) {
    async function post(route,payload) {
        const res=await fetch("https://assets.progamer.info/assets/"+route,{
            credentials:"omit",method:"POST",redirect:"error",signal:signal,
            headers:{"Content-Type":"application/json",},
            body:JSON.stringify(payload)
        });
        if(!res.ok) {
            const detail=await res.json().catch(()=>null);
            const reason=String(detail?.error || '').slice(0,100);
            throw new Error(payload.category+' '+route+' HTTP '+res.status+' '+reason);
        }
        return res.json();
    }
    async function validate(blob) {
        if (!(blob instanceof Blob) || blob.size>450000 || blob.type!=="image/png") return null;
        const img=await createImageBitmap(blob);
        try {
            if(Math.min(img.width,img.height)<8 || Math.max(img.width,img.height)>4096) return null;
            const canvas=document.createElement("canvas");
            canvas.width=img.width; canvas.height=img.height;
            const ctx=canvas.getContext("2d");
            ctx.drawImage(img,0,0);
            const pixels=new Uint32Array(ctx.getImageData(0,0,img.width,img.height).data.buffer);
            if(!pixels.some(pixel=>pixel!==pixels[0])) return null;
        } finally { img.close(); }
        const bytes=await blob.arrayBuffer();
        const git=await new Blob(["blob "+blob.size+"\0",bytes]).arrayBuffer();
        return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-1",git)),v=>v.toString(16).padStart(2,"0")).join("");
    }
    function stable(v) {
        return Array.isArray(v)?v.map(stable):v && typeof v==="object"?
            Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;
    }
    async function sync() {
        const read=name=>JSON.parse(files.get("apperance/"+name));
        const index=read("index.json"), report=read("export-report.json");
        const rejected=new Set(["metadataFailures","unresolvedEffects","imageFailures"].flatMap(
            field=>(report[field]||[]).map(item=>item.category+"/"+item.id)));
        const plan=[];
        const totals={accepted:0,unchanged:0,invalid:0,older:0,conflicts:0};
        for(const [category,meta] of Object.entries(index.categories)) {
            if(report.tabFailures?.some(row=>row.name===meta.name)){totals.invalid++;continue;}
            const data=read(category+"/data.json");
            if(data.category!==category || data.count!==data.items.length || data.count!==meta.count ||
                !Number.isFinite(Date.parse(data.generatedAt))) throw new Error("목록 불일치 "+category);
            progress(meta.name+" · 저장소 대조 중");
            const snapshot=await post("inspect",{category});
            const old=new Map(snapshot.items.map(row=>[String(row.id),row]));
            const ids=data.items.map(r=>String(r.id));
            const pending=[];
            for(const row of data.items) {
                if(signal.aborted) throw new Error("중지");
                const id=String(row.id);
                if(!/^\d{1,15}$/.test(id) || ids.indexOf(id)!==ids.lastIndexOf(id) || !row.name ||
                   row.image!=="images/"+id+".png" || row.metadataError || rejected.has(category+"/"+id)){
                    totals.invalid++;continue;
                }
                const before={...old.get(id)};
                if(old.has(id) && Date.parse(before.surveyedAt||snapshot.generatedAt)>Date.parse(data.generatedAt)){
                    totals.older++;continue;
                }
                delete before.surveyedAt;
                const next={...before,...row};
                if(["transport-effect","march-enigma","castle-enigma"].includes(category))
                    for(const field of ["ownBuff","equipBuff"]) if(before[field]) next[field]=before[field];
                const blob=files.get("apperance/"+category+"/"+row.image);
                const hash=await validate(blob).catch(()=>null);
                if(!hash){totals.invalid++;continue;}
                const previous=snapshot.hashes[row.image]||null;
                if(hash===previous && JSON.stringify(stable(before))===JSON.stringify(stable(next))) {
                    totals.unchanged++;continue;
                }
                pending.push({record:row,previous,blob});
            }
            plan.push({category,generatedAt:data.generatedAt,pending});
        }
        for(const {category,generatedAt,pending} of plan) {
            while(pending.length) {
                const items=[];
                let size=0;
                while(pending.length && items.length<10) {
                    const {record,previous,blob}=pending[0];
                    const cost=blob.size*1.4+JSON.stringify(record).length*3;
                    if(size+cost>3500000) break;
                    size+=cost;
                    const bytes=new Uint8Array(await blob.arrayBuffer());
                    let raw="";
                    for(let i=0;i<bytes.length;i+=8192) raw+=String.fromCharCode(...bytes.subarray(i,i+8192));
                    items.push({record,previous,png:btoa(raw),ok:true});
                    pending.shift();
                }
                if(!items.length) throw new Error("항목 용량 초과");
                progress(category+" · 업로드 중 · 반영 "+totals.accepted+"개");
                const result=await post("upload",{category,generatedAt,items});
                totals.accepted+=result.accepted;
                totals.conflicts+=result.skipped.length;
            }
        }
        return {...totals,ok:!totals.invalid && !totals.conflicts,message:"반영 "+totals.accepted+" · 동일 "+totals.unchanged+" · 오류 "+totals.invalid+
            " · 구버전 "+totals.older+" · 충돌 "+totals.conflicts};
    }
    return sync();
}

let card;
export function mountAppearanceImages(host, status) {
  status.textContent = "외관 이미지 수집";
  if (card) return host.replaceChildren(card);
  card = document.createElement("section");
  card.className = "tw-all-embedded-tool";
  const help = document.createElement("p");
  help.textContent = "기지 또는 월드에서 시작하세요. 기지 외관, 대열 외관, 기지 효과, 이동 효과, 행군 참여, 수호 효과, 기지 오라의 PNG와 JSON을 ZIP으로 저장하고 변경분만 자동 업로드합니다.";
  const label = document.createElement("label");
  const auto = document.createElement("input");
  auto.type = "checkbox";
  auto.checked = true;
  label.append(auto," 조사 후 검증·자동 업로드");
  const action = document.createElement("button");
  action.textContent = "외관 이미지 수집";
  const output = document.createElement("div");
  output.className = "tw-all-embedded-result";
  const progress = text => { output.textContent = text; };
  let running = false, stopped = false, controller;
  action.onclick = async () => {
    if (running) {
      stopped = true;
      controller?.abort();
      action.disabled = true;
      progress("중지 요청됨");
      return;
    }
    running = true;
    stopped = false;
    action.textContent = "중지";
    action.style.background = "#c62828";
    try {
      auto.disabled=true;
      let files;
      controller = auto.checked ? new AbortController() : null;
      window.__TOPWAR_ALLINONE_INSTALLERS__.appearanceImages();
      const result = await collectAppearanceImages(window.TOPWAR_NAV, window.TOPWAR_EXPORT_APPEARANCE,
        progress, () => stopped, value => { if(controller) files=value; });
      if(controller && !stopped) {
        progress("ZIP 저장 완료 · 저장소 확인 중");
        try {
          result.upload=await uploadAppearance(files,progress,controller.signal);
        } catch (error) {
          result.upload={ok:false,message:"업로드 실패 · ZIP 보존 · "+error.message};
        }
        if(!result.upload.ok) { result.qualityOk=false; result.ok=false; }
        if(stopped) throw new Error("사용자 중지");
      }
      window.TOPWAR_APPEARANCE_RESULT = result;
      progress((result.qualityOk ? "완료" : "일부 누락") + " · " + result.saved + "/" + result.total +
        "장 · " + result.filename + (result.reason ? "\n" + result.reason : "") + (result.upload ? "\n"+result.upload.message : ""));
    } catch (error) {
      window.TOPWAR_APPEARANCE_RESULT = {ok:false,qualityOk:false,cancelled:stopped,reason:error.message};
      progress(stopped ? "사용자 중지" : "실패 · " + error.message);
    } finally {
      controller?.abort();
      controller=null;
      auto.disabled=false;
      running = false;
      action.disabled = false;
      action.textContent = "외관 이미지 수집";
      action.style.background = "";
    }
  };
  card.append(help, label, action, output);
  host.replaceChildren(card);
}
