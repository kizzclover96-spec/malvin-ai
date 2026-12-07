export class LogicError extends Error { readonly code:string;constructor(code:string){super(code);this.code=code;this.name='LogicError';} }
export const invalid=(code='ALE_INVALID_INPUT'):never=>{throw new LogicError(code);};
export function finite(value:unknown):number{
  if(typeof value!=='number'||!Number.isFinite(value)||Math.abs(value)>1e15)return invalid('ALE_NUMERIC_RANGE');
  return Object.is(value,-0)?0:value;
}
/** Bounded recursive descent, never JavaScript evaluation. Exponent binds before unary. */
export function expression(text:string,maximumTokens=128,maximumAbsolute=1e15,maximumDepth=16):number{
  const number=(v:number)=>{if(!Number.isFinite(v)||Math.abs(v)>maximumAbsolute)return invalid('ALE_NUMERIC_RANGE');return Object.is(v,-0)?0:v;};
  if(typeof text!=='string'||text.length>500||!text.trim()||!/^[\d\s.+*/^()-]+$/.test(text))return invalid('ALE_INVALID_EXPRESSION');
  const tokens=text.match(/(?:\d+(?:\.\d*)?|\.\d+)|[()+*/^\-]/g)??[];
  if(tokens.length>maximumTokens||tokens.join('')!==text.replace(/\s/g,''))return invalid('ALE_INVALID_EXPRESSION');
  let at=0,depth=0;
  const primary=():number=>{if(++depth>maximumDepth)return invalid('ALE_EXPRESSION_LIMIT');let value:number;
    if(tokens[at]==='('){at++;value=sum();if(tokens[at++]!==')')return invalid('ALE_INVALID_EXPRESSION');}
    else {const t=tokens[at++];if(!t||!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(t))return invalid('ALE_INVALID_EXPRESSION');value=number(Number(t));}
    depth--;return value;};
  const power=():number=>{const left=primary();if(tokens[at]!=='^')return left;at++;const right=unary();if(!Number.isInteger(right)||Math.abs(right)>12||left===0&&right<=0)return invalid('ALE_INVALID_POWER');return number(left**right);};
  const unary=():number=>{if(++depth>maximumDepth)return invalid('ALE_EXPRESSION_LIMIT');const op=tokens[at];let value:number;
    if(op==='+'||op==='-'){at++;value=(op==='-'?-1:1)*unary();}else value=power();depth--;return number(value);};
  const product=():number=>{let v=unary();while(['*','/'].includes(tokens[at])){const op=tokens[at++],r=unary();if(op==='/'&&r===0)return invalid('ALE_DIVISION_BY_ZERO');v=number(op==='*'?v*r:v/r);}return v;};
  const sum=():number=>{let v=product();while(['+','-'].includes(tokens[at])){const op=tokens[at++],r=product();v=number(op==='+'?v+r:v-r);}return v;};
  const result=sum();if(at!==tokens.length)return invalid('ALE_INVALID_EXPRESSION');return number(result);
}
