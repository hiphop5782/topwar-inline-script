// Read only resource tiles already in the local map, without socket interception.
function objects(){
  const serverId=Number(range()?.k);
  if(!serverId)return [];
  const time=new Date().toISOString(),rows=[],seen=new WeakSet();
  let budget=12000;
  function visit(v,depth){
    if(!v||typeof v!=='object'||depth>6||seen.has(v)||--budget<0)return;
    seen.add(v);
    if(v.pointType!=null&&Number.isInteger(v.x)&&Number.isInteger(v.y)){
      if(Number(v.k||v.serverId)===serverId)rows.push({serverId,x:v.x,y:v.y,pointType:v.pointType,r:v.r,time,c:'localMap'});
      return;
    }
    const values=v instanceof Map?v.values():Array.isArray(v)?v:Object.values(Object.getOwnPropertyDescriptors(v)).slice(0,80).map(d=>d.value);
    for(const child of values){
      if(budget<=0)break;
      visit(child,depth+1);
    }
  }
  visit(getWorldMapComponent(),0);
  return rows;
}
async function moveMapToStableUnified(x,y,options={}){
  const serverId=Number(options.serverId??range()?.k),map=getWorldMapComponent();
  if(!serverId||!map?.onFMessage_WorldMapSetTileView)return {ok:false};
  map.onFMessage_WorldMapSetTileView({data:{x,y,s:serverId,subMap:options.subMap??range()?.sub??0,scale:options.scale??0.27,noZoomChange:true}});
  for(let i=0;i<10;i++){
    await new Promise(r=>setTimeout(r,250));
    if(i>=2&&Number(range()?.k)===serverId)return {ok:true,source:'localMap',actualServerId:serverId};
  }
  return {ok:false};
}
window.TOPWAR={mapCtrl:getMapCtrl,range,objects,moveMapToStableUnified,clickCanvasCenter,clickCanvasRatio};
