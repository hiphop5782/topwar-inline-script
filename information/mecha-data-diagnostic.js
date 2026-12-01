/* On the HT/Mecha screen. Read-only; does not change army, parts or deployment. */
(async () => {
    const cc=window.cc, result={version:1,ok:false,selectedMecha:null,mechas:[],components:[],methods:{},errors:[]};
    function path(node){const parts=[];for(;node;node=node.parent)parts.unshift(node.name);return parts.join('/');}
    function walk(root,fn){const stack=[root],seen=new Set();while(stack.length){const node=stack.pop();if(!node||seen.has(node))continue;seen.add(node);fn(node);stack.push(...(node.children||[]));}}
    function compact(value,depth=0,seen=new Set()){
        if(value==null||['number','string','boolean'].includes(typeof value))return value;
        if(typeof value!=='object'||depth>5||seen.has(value))return undefined;
        if(cc.Node&&value instanceof cc.Node)return {node:path(value)};
        if(cc.Component&&value instanceof cc.Component)return {component:cc.js.getClassName(value)};
        if(cc.Asset&&value instanceof cc.Asset)return {asset:value.name||value._name};
        seen.add(value);
        if(Array.isArray(value))return value.slice(0,500).map(item=>compact(item,depth+1,seen));
        const out={};
        for(const key of Object.keys(value).slice(0,300)){
            if(/eventtarget|assembler|material|texture|^node$|^_parent$|^_children$/i.test(key))continue;
            try{const data=compact(value[key],depth+1,seen);if(data!==undefined)out[key]=data;}catch{}
        }
        return out;
    }
    try{
        if(!cc?.director)throw new Error('게임 프레임에서 실행해 주세요.');
        let panel;
        walk(cc.director.getScene(),node=>{if(node.name==='MechaMainPanel'&&node.activeInHierarchy!==false)panel=node;});
        if(!panel)throw new Error('HT(메카) 화면을 먼저 열어 주세요.');
        const main=panel.getComponent('MechaMainPanel');
        result.selectedMecha=main._curSelectMecha;
        result.mechaCount=main._mechaList?.length;
        result.mechas=(main._mechaList||[]).map(value=>compact(value));
        result.displayedFixedPartCount=main._hadFixPartCount;
        const names=['changeCurMechaClick','onCLickChangeArmyType','onlevelUpClick','onChipClick','onSkillClick','onPreviewClick','onTurnOverBtnClick'];
        for(const name of names)if(typeof main[name]==='function')result.methods[name]=String(main[name]).slice(0,20000);
        walk(panel,node=>{
            if(node.activeInHierarchy===false)return;
            for(const component of node._components||[]){
                const type=cc.js.getClassName(component);
                if(!/Mecha/i.test(type))continue;
                const fields={};
                for(const key of Object.keys(component)){
                    if(!/data|part|list|mecha|level|rank|quality|count|select|index|uid|^_?id$|star/i.test(key))continue;
                    try{const data=compact(component[key]);if(data!==undefined)fields[key]=data;}catch{}
                }
                result.components.push({path:path(node),type,fields});
            }
        });
        result.ok=true;
    }catch(error){result.errors.push(error?.message||String(error));}
    window.TOPWAR_MECHA_DATA_DIAGNOSTIC=result;
    const json=JSON.stringify(result,null,2);console.log(json);
    try{await navigator.clipboard.writeText(json);}catch{}
    return result;
})();
