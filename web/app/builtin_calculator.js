// Trusted, strictly bounded two-operand arithmetic. Never eval user input.
const expressionPattern = /^\s*(-?\d{1,12}(?:\.\d{1,6})?)\s*([+\-*/])\s*(-?\d{1,12}(?:\.\d{1,6})?)\s*$/u;
export function calculateBasic(expression) {
  if(typeof expression!=="string"||Array.from(expression).length>80)
    throw Error("Expression too long");
  const parts=expressionPattern.exec(expression);
  if(!parts)throw Error("Expected two numbers and one operator");
  const left=Number(parts[1]),right=Number(parts[3]);
  let value;
  switch(parts[2]){
    case "+":value=left+right;break;
    case "-":value=left-right;break;
    case "*":value=left*right;break;
    case "/":
      if(right===0)throw Error("Division by zero");
      value=left/right;break;
    default:throw Error("Unsupported operator");
  }
  if(!Number.isFinite(value)||Math.abs(value)>9999999999999)
    throw Error("Result out of range");
  if(Math.abs(value)<0.0000005)return "0";
  return value.toFixed(6).replace(/0+$/u,"").replace(/\.$/u,"");
}
