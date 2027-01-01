type Item = {name:string;unit:string|null;article?:string|null}
export type Product = Item & {id:string;category:string|null}
export const norm=(s?:string|null)=>s?.trim().toLowerCase()||""
export function matchCatalog(unit:Item, products:Product[], source?:Item) {
  const same=products.filter(p=>norm(unit.unit)&&norm(p.unit)===norm(unit.unit))
  const exact=same.filter(p=>norm(unit.name)&&norm(p.name)===norm(unit.name))
  const article=norm(source?.article)
  const byArticle=same.filter(p=>article&&norm(p.article)===article)
  // Existing supply reservations may rely on the unique name fallback.
  const options=exact.length===1?exact:[...new Set([...byArticle,...exact,...same])]
  const conflict=!!source&&(norm(source.unit)!==norm(unit.unit)||norm(source.name)!==norm(unit.name)||
    (!!article&&(byArticle.length!==1||byArticle[0]?.id!==exact[0]?.id)))
  return {options,exact,byArticle,conflict,bulk:exact.length===1&&!conflict&&!!source&&!!article}
}
