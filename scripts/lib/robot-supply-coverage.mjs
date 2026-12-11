export function validateSupplyCoverage(manufacturers, stocks) {
  const ids=new Set(stocks.map(s=>s.id));
  for(const maker of manufacturers){
    const suppliers=[...(maker.suppliers||[]),...(maker.supplyGroups||[]).flatMap(g=>g.suppliers)];
    for(const entity of [maker,...suppliers]){
      for(const field of ['stockId','parentStockId']){
        if(entity[field]&&!ids.has(entity[field]))throw Error(`Supply map stock missing: ${entity.name} ${entity[field]}`);
      }
    }
    for(const s of suppliers){
      if(!s.stockId&&!s.parentStockId&&!s.listingNote)throw Error(`Supply map listing needs review: ${s.name}`);
    }
  }
}
