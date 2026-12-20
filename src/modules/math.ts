// Recursive descent. No JavaScript, names or implicit calls in the input language.
export function calculate(input: string) {
  if (input.length > 160) throw Error();
  const s = input.replaceAll("×", "*").replaceAll("÷", "/").replaceAll("−", "-");
  let i = 0;
  function take(x: string) {
    while (s[i] === " ") i++;
    if (s[i] !== x) return false;
    i++;
    return true;
  }
  function factor(): number {
    if (take("-")) return -factor();
    if (take("+")) return factor();
    let value: number;
    if (take("(")) {
      value = sum();
      if (!take(")")) throw Error();
    } else {
      const num = /^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/i.exec(s.slice(i))?.[0];
      if (!num) throw Error();
      value = Number(num);
      i += num.length;
    }
    if (!Number.isFinite(value)) throw Error();
    return take("%") ? value / 100 : value;
  }
  function product() {
    let n = factor();
    while (true) {
      if (take("*")) n *= factor();
      else if (take("/")) n /= factor();
      else return n;
    }
  }
  function sum() {
    let n = product();
    while (true) {
      if (take("+")) n += product();
      else if (take("-")) n -= product();
      else return n;
    }
  }
  const value = sum();
  if (i !== s.length || !Number.isFinite(value)) throw Error();
  return Number(value.toPrecision(14));
}
