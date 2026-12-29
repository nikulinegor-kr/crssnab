// Exact rational arithmetic for decimal inputs. Monetary output uses ROUND_HALF_UP.
export class Decimal {
  constructor(readonly n: bigint, readonly d: bigint = 1n) {
    if (d === 0n) throw new Error("Division by zero");
    if (d < 0n) { n = -n; d = -d; }
    let a=n<0n?-n:n, b=d;
    while(b!==0n){const t=a%b;a=b;b=t;}
    this.n=n/a; this.d=d/a;
  }
  static from(value: unknown): Decimal {
    if (typeof value !== "string" && typeof value !== "number") throw new Error("Invalid decimal");
    const s = String(value).trim();
    if (!/^[+-]?\d{1,24}(?:\.\d{1,18})?$/.test(s)) throw new Error("Invalid decimal");
    const negative = s.startsWith("-");
    const [a,b=""] = s.replace(/^[+-]/,"").split(".");
    return new Decimal(BigInt(a+b)*(negative?-1n:1n), 10n**BigInt(b.length));
  }
  add(x: Decimal) { return new Decimal(this.n*x.d+x.n*this.d,this.d*x.d); }
  sub(x: Decimal) { return new Decimal(this.n*x.d-x.n*this.d,this.d*x.d); }
  mul(x: Decimal) { return new Decimal(this.n*x.n,this.d*x.d); }
  div(x: Decimal) { return new Decimal(this.n*x.d,this.d*x.n); }
  compare(x: Decimal) { const d=this.n*x.d-x.n*this.d; return d<0n?-1:d>0n?1:0; }
  round(places=2): Decimal {
    const scale=10n**BigInt(places), abs=this.n<0n?-this.n:this.n;
    const rounded=(abs*scale*2n+this.d)/(2n*this.d);
    return new Decimal(rounded*(this.n<0n?-1n:1n),scale);
  }
  fixed(places=2): string {
    const r=this.round(places), scale=10n**BigInt(places), n=(r.n<0n?-r.n:r.n)*scale/r.d;
    return (r.n<0n?"-":"")+(n/scale).toString()+(places?"."+(n%scale).toString().padStart(places,"0"):"");
  }
}
export const dec = Decimal.from;
export const zero = () => dec(0);
