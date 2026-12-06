/* Uses one verified owned potion only when the game's energy dialog is open. No purchases. */
(() => {
    window.TOPWAR_MARCH_ENERGY={async useOne(){
        const cc=window.cc,sleep=ms=>new Promise(r=>setTimeout(r,ms));
        function find(){const stack=[cc.director.getScene()];while(stack.length){const n=stack.pop();if(!n?.activeInHierarchy)continue;const c=n.getComponent('BuyEnergyPanel');if(c)return c;stack.push(...(n.children||[]));}return null;}
        const result={ok:false,used:false};
        try{
            const p=find();if(!p)throw Error('체력 보충창 없음');
            const readyEnd=Date.now()+5000;
            while(p._energyUpdate===false&&Date.now()<readyEnd)await sleep(100);
            if(p._energyUpdate===false)throw Error('체력 정보 갱신 확인 실패');
            p.SecondUpdate?.();
            const energy=()=>{const m=String(p.LabEnergy?.string||'').replace(/,/g,'').match(/(\d+)\s*\/\s*(\d+)/);if(!m)throw Error('현재 체력 확인 실패');return {current:Number(m[1]),max:Number(m[2])};};
            const id=c=>Number(c.ItemId??c._ItemId);
            const owned=c=>c?.node?.activeInHierarchy!==false&&c.getShopItemType?.()===0&&Number(c.PropItem?._itemCount)>0;
            const recovery={600001:10,700003:30,700004:30,600002:50};
            const item=[600001,700003,700004,600002].map(itemId=>(p.ItemList||[]).find(c=>id(c)===itemId&&owned(c))).find(Boolean);
            if(!item)throw Error('보유한 사용 가능 체력 아이템 없음');
            if(p._useItemLock)throw Error('다른 체력 아이템 사용 처리 중');
            const before=energy();if(before.current>=before.max)throw Error('체력이 이미 가득 참');
            const itemId=id(item),count=Number(item.PropItem._itemCount);
            if(typeof p.OnUserItemClick!=='function'||typeof p.UseItem!=='function'||typeof p.OnCloseClick!=='function')throw Error('체력 아이템 기능 확인 실패');
            p.OnUserItemClick(itemId);
            const selected=p.ItemList[p.CurrItemIndex];
            if(id(selected)!==itemId||!owned(selected)||p.BtnUse?.active!==true)throw Error('보유 포션 선택 확인 실패');
            if(window.TOPWAR_SURVEY_CONTROL?.cancelled)throw Error('사용자 중지');
            result.itemId=itemId;result.expectedRecovery=recovery[itemId];result.amount=1;result.before=before.current;result.countBefore=count;
            p.UseItem();result.used=true;
            const end=Date.now()+10000;
            while(Date.now()<end){
                p.SecondUpdate?.();
                const after=energy(),now=(p.ItemList||[]).find(c=>id(c)===itemId),remaining=now?.node?.activeInHierarchy===false?0:Number(now?.PropItem?._itemCount??0);
                if(remaining===count-1&&after.current>before.current){result.after=after.current;result.countAfter=remaining;break;}
                await sleep(100);
            }
            if(result.after==null)throw Error('포션 사용 후 수량 감소·체력 증가 확인 실패 — 추가 사용하지 않음');
            p.OnCloseClick();const endClose=Date.now()+3000;
            while(find()&&Date.now()<endClose)await sleep(100);
            if(find())throw Error('체력 보충창 닫힘 확인 실패');
            result.ok=true;
        }catch(e){result.reason=e.message||String(e);}
        return result;
    }};
})();
