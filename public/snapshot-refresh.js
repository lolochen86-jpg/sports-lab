export function selectGameDate(dates, today, selected = '') {
 if(dates.includes(selected))return selected;
 // Dates appear newest first. Prefer the nearest past date over a future date.
 return dates.find(date=>date<=today)??dates.at(-1)??'';
}

// Serialise refreshes and retain the last usable snapshot on network failure.
export function createSnapshotRefresh({fetchSnapshot, apply, status, failed, hasAdditionalChange}) {
 let current, pending;
 return function refresh() {
  if(pending)return pending;
  pending=(async()=>{
   try {
    const next=await fetchSnapshot();
    if(next.schemaVersion!==1||!Array.isArray(next.targetDates)||!next.targetDates.length||!Number.isFinite(Date.parse(next.generatedAt)))throw new Error('Invalid snapshot');
    if(current&&Date.parse(next.generatedAt)<Date.parse(current.generatedAt))throw new Error('Older snapshot');
    if(!current||next.runId!==current.runId||next.generatedAt!==current.generatedAt||hasAdditionalChange?.(next,current)){apply(next,current);current=next;}
    status(current);
   }catch(error){failed(error,current);}
   finally{pending=null;}
  })();
  return pending;
 };
}
