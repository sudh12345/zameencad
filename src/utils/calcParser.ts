import { ValidationError } from './geometry';

/**
 * Safe recursive-descent math expression parser (ported from KhetNaap Phase 0).
 * Supports +, -, *, ×, /, ÷, %, parentheses, unary +/-, and sqrt() / √.
 * Zero eval() / Function constructor usage.
 */
export function evaluateSafeExpression(expr: string): number {
  if (typeof expr !== 'string' || expr.trim() === '') {
    throw new ValidationError('EMPTY_EXPR', 'Enter a calculation first.');
  }
  const normalized = expr
    .replaceAll('×', '*')
    .replaceAll('÷', '/')
    .replaceAll('−', '-')
    .replace(/√\s*\(/g, 'sqrt(')
    .replace(/√\s*(\d+(?:\.\d+)?)/g, 'sqrt($1)')
    .replace(/\s+/g, '');

  type Tok =
    | { type: 'num'; value: number }
    | { type: 'op'; value: string }
    | { type: 'func'; value: string }
    | { type: 'lparen' }
    | { type: 'rparen' };

  const tokens: Tok[] = [];
  let i = 0;
  while (i < normalized.length) {
    const ch = normalized[i];
    if (/[0-9.]/.test(ch)) {
      let numStr = '';
      let dots = 0;
      while (i < normalized.length && /[0-9.]/.test(normalized[i])) {
        if (normalized[i] === '.') dots++;
        numStr += normalized[i++];
      }
      if (dots > 1 || numStr === '.') {
        throw new ValidationError('BAD_NUMBER', 'Invalid number in expression.');
      }
      tokens.push({ type: 'num', value: Number(numStr) });
    } else if (normalized.startsWith('sqrt(', i)) {
      tokens.push({ type: 'func', value: 'sqrt' });
      tokens.push({ type: 'lparen' });
      i += 5;
    } else if ('+-*/%'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i++;
    } else if (ch === '(') {
      tokens.push({ type: 'lparen' });
      i++;
    } else if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i++;
    } else {
      throw new ValidationError('BAD_CHAR', `Unsupported character "${ch}".`);
    }
  }

  let pos = 0;
  const peek = () => tokens[pos];
  const eat = () => tokens[pos++];

  function parseExpr(): number {
    let val = parseTerm();
    while (peek()?.type === 'op' && (peek() as { type: 'op'; value: string }).value.match(/^[+-]$/)) {
      const op = (eat() as { type: 'op'; value: string }).value;
      const right = parseTerm();
      val = op === '+' ? val + right : val - right;
    }
    return val;
  }

  function parseTerm(): number {
    let val = parseFactor();
    while (peek()?.type === 'op' && (peek() as { type: 'op'; value: string }).value.match(/^[*/%]$/)) {
      const op = (eat() as { type: 'op'; value: string }).value;
      const right = parseFactor();
      if (op === '*') val *= right;
      else if (op === '/') {
        if (right === 0) throw new ValidationError('DIV_ZERO', 'Cannot divide by zero.');
        val /= right;
      } else {
        if (right === 0) throw new ValidationError('DIV_ZERO', 'Cannot compute modulo by zero.');
        val %= right;
      }
    }
    return val;
  }

  function parseFactor(): number {
    const tok = peek();
    if (!tok) throw new ValidationError('UNEXPECTED_END', 'Incomplete expression.');
    if (tok.type === 'op' && (tok.value === '-' || tok.value === '+')) {
      eat();
      const v = parseFactor();
      return tok.value === '-' ? -v : v;
    }
    if (tok.type === 'func' && tok.value === 'sqrt') {
      eat();
      if (peek()?.type !== 'lparen') throw new ValidationError('BAD_SQRT', 'Expected "(" after sqrt.');
      eat();
      const inner = parseExpr();
      if (peek()?.type !== 'rparen') throw new ValidationError('UNCLOSED_PAREN', 'Missing closing parenthesis.');
      eat();
      if (inner < 0) throw new ValidationError('NEG_SQRT', 'Cannot take square root of a negative number.');
      return Math.sqrt(inner);
    }
    if (tok.type === 'lparen') {
      eat();
      const inner = parseExpr();
      if (peek()?.type !== 'rparen') throw new ValidationError('UNCLOSED_PAREN', 'Missing closing parenthesis.');
      eat();
      return inner;
    }
    if (tok.type === 'num') {
      eat();
      const nextTok = peek();
      if (nextTok?.type === 'op' && nextTok.value === '%') {
        const nextAfter = tokens[pos + 1];
        if (
          !nextAfter ||
          nextAfter.type === 'rparen' ||
          (nextAfter.type === 'op' && '+-*/'.includes(nextAfter.value))
        ) {
          eat();
          return tok.value / 100;
        }
      }
      return tok.value;
    }
    throw new ValidationError('BAD_SYNTAX', 'Invalid expression syntax.');
  }

  const result = parseExpr();
  if (pos < tokens.length) throw new ValidationError('BAD_SYNTAX', 'Unexpected trailing input.');
  if (!Number.isFinite(result)) throw new ValidationError('OVERFLOW', 'Result is out of range.');
  return result;
}
