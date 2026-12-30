import luaparse from 'luaparse';

/**
 * Minimal Lua data-module evaluator.
 * The UTDX wiki stores its data in Lua modules made of plain table literals,
 * so we parse the source with luaparse and evaluate the AST into JS values.
 */

type Env = Record<string, unknown>;

class Multi {
  values: unknown[];
  constructor(values: unknown[]) {
    this.values = values;
  }
}

interface Ctx {
  modules: Record<string, string>;
  cache: Map<string, unknown>;
  depth: number;
}

const MISSING = Symbol('missing');

/**
 * luaparse with `encodingMode: 'none'` keeps string tokens as raw source text
 * (the parsed `value` is null). We decode them ourselves so that the UTF-8
 * characters coming from the wiki API stay intact.
 */
export function decodeLuaString(raw: string): string {
  if (!raw) return '';
  // Long strings: [=[ ... ]=]
  const long = raw.match(/^\[(=*)\[/);
  if (long) {
    const close = `]${long[1]}]`;
    let s = raw.slice(long[0].length, raw.length - close.length);
    if (s.startsWith('\r\n')) s = s.slice(2);
    else if (s.startsWith('\n')) s = s.slice(1);
    return s;
  }
  if (raw.length < 2) return raw;
  const body = raw.slice(1, -1);
  let out = '';
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (c !== '\\') {
      out += c;
      continue;
    }
    i++;
    const e = body[i];
    switch (e) {
      case 'n': out += '\n'; break;
      case 't': out += '\t'; break;
      case 'r': out += '\r'; break;
      case 'a': out += '\x07'; break;
      case 'b': out += '\b'; break;
      case 'f': out += '\f'; break;
      case 'v': out += '\v'; break;
      case '\\': out += '\\'; break;
      case '"': out += '"'; break;
      case "'": out += "'"; break;
      case '\n': out += '\n'; break;
      case '\r':
        if (body[i + 1] === '\n') i++;
        out += '\n';
        break;
      case 'x': {
        const hex = body.slice(i + 1, i + 3);
        out += String.fromCharCode(parseInt(hex, 16) || 0);
        i += 2;
        break;
      }
      case 'u': {
        const m = body.slice(i + 1).match(/^\{([0-9a-fA-F]+)\}/);
        if (m) {
          out += String.fromCodePoint(parseInt(m[1], 16));
          i += 1 + m[0].length;
        }
        break;
      }
      case 'z': {
        while (i + 1 < body.length && /\s/.test(body[i + 1])) i++;
        break;
      }
      default: {
        if (e >= '0' && e <= '9') {
          let num = e;
          while (num.length < 3 && body[i + 1] >= '0' && body[i + 1] <= '9') {
            num += body[++i];
          }
          out += String.fromCharCode(parseInt(num, 10));
        } else {
          out += e ?? '';
        }
      }
    }
  }
  return out;
}

function evalNode(node: any, env: Env, ctx: Ctx): unknown {
  if (!node) return undefined;
  switch (node.type) {
    case 'StringLiteral':
      return typeof node.value === 'string' ? node.value : decodeLuaString(String(node.raw ?? ''));
    case 'NumericLiteral':
    case 'BooleanLiteral':
      return node.value;
    case 'NilLiteral':
      return null;
    case 'Identifier': {
      const name = node.name;
      if (name in env) return env[name];
      if (name === 'nil') return null;
      return MISSING;
    }
    case 'TableConstructorExpression': {
      const out: Record<string, unknown> = {};
      let index = 1;
      for (const field of node.fields) {
        if (field.type === 'TableKey') {
          const key = evalNode(field.key, env, ctx);
          out[String(key)] = evalNode(field.value, env, ctx);
        } else if (field.type === 'TableKeyString') {
          out[field.key.name] = evalNode(field.value, env, ctx);
        } else if (field.type === 'TableValue') {
          out[String(index++)] = evalNode(field.value, env, ctx);
        }
      }
      return out;
    }
    case 'MemberExpression': {
      const base = evalNode(node.base, env, ctx);
      if (base == null || base === MISSING) return undefined;
      const key = node.indexer === '.' ? node.identifier.name : evalNode(node.index, env, ctx);
      return (base as Record<string, unknown>)[String(key)];
    }
    case 'IndexExpression': {
      const base = evalNode(node.base, env, ctx);
      if (base == null || base === MISSING) return undefined;
      const key = evalNode(node.index, env, ctx);
      return (base as Record<string, unknown>)[String(key)];
    }
    case 'UnaryExpression': {
      const v = evalNode(node.argument, env, ctx);
      if (node.operator === '-') return -(v as number);
      if (node.operator === 'not') return !v;
      if (node.operator === '#') return Array.isArray(v) ? v.length : 0;
      return v;
    }
    case 'BinaryExpression': {
      const a: any = evalNode(node.left, env, ctx);
      const b: any = evalNode(node.right, env, ctx);
      switch (node.operator) {
        case '+': return a + b;
        case '-': return a - b;
        case '*': return a * b;
        case '/': return a / b;
        case '%': return a % b;
        case '..': return String(a) + String(b);
        case '==': return a === b;
        case '~=': return a !== b;
        default: return undefined;
      }
    }
    case 'LogicalExpression': {
      const a: any = evalNode(node.left, env, ctx);
      if (node.operator === 'and') return a ? evalNode(node.right, env, ctx) : a;
      if (node.operator === 'or') return a ? a : evalNode(node.right, env, ctx);
      return undefined;
    }
    case 'CallExpression': {
      const callee = node.base;
      const name = callee?.type === 'Identifier' ? callee.name : callee?.type === 'MemberExpression' ? callee.identifier?.name : '';
      const args = node.arguments || [];
      if (name === 'require') {
        const modName = String(evalNode(args[0], env, ctx));
        return requireModule(modName, ctx);
      }
      if (name === 'pcall') {
        try {
          const value = evalNode(args[0], env, ctx);
          return new Multi([true, value]);
        } catch (err) {
          return new Multi([false, err instanceof Error ? err.message : String(err)]);
        }
      }
      if (name === 'tostring') return String(evalNode(args[0], env, ctx));
      if (name === 'tonumber') return Number(evalNode(args[0], env, ctx));
      return undefined;
    }
    case 'FunctionDeclaration':
      return undefined;
    default:
      return undefined;
  }
}

function assignTarget(target: any, value: unknown, env: Env, ctx: Ctx) {
  if (!target) return;
  if (target.type === 'Identifier') {
    env[target.name] = value;
    return;
  }
  if (target.type === 'MemberExpression') {
    const base = evalNode(target.base, env, ctx);
    if (base && typeof base === 'object') {
      const key = target.indexer === '.' ? target.identifier.name : evalNode(target.index, env, ctx);
      (base as Record<string, unknown>)[String(key)] = value;
    }
    return;
  }
  if (target.type === 'IndexExpression') {
    const base = evalNode(target.base, env, ctx);
    if (base && typeof base === 'object') {
      const key = evalNode(target.index, env, ctx);
      (base as Record<string, unknown>)[String(key)] = value;
    }
  }
}

function requireModule(name: string, ctx: Ctx): unknown {
  if (ctx.cache.has(name)) return ctx.cache.get(name);
  if (ctx.depth > 6) throw new Error('require depth exceeded');
  const src = ctx.modules[name];
  if (!src) throw new Error(`module not found: ${name}`);
  const childCtx: Ctx = { modules: ctx.modules, cache: ctx.cache, depth: ctx.depth + 1 };
  const result = evaluateLua(src, childCtx, name);
  ctx.cache.set(name, result);
  return result;
}

function evaluateLua(src: string, ctx: Ctx, name?: string): unknown {
  const ast: any = luaparse.parse(src, { comments: false });
  const env: Env = {};
  let result: unknown = undefined;
  const body: any[] = ast.body || [];
  for (const stmt of body) {
    switch (stmt.type) {
      case 'LocalStatement': {
        const values = (stmt.init || []).map((n: any) => evalNode(n, env, ctx));
        if (values.length === 1 && values[0] instanceof Multi && stmt.variables.length > 1) {
          const multi = values[0] as Multi;
          stmt.variables.forEach((v: any, i: number) => {
            env[v.name] = multi.values[i];
          });
        } else {
          stmt.variables.forEach((v: any, i: number) => {
            let val = values[i];
            if (val instanceof Multi) val = val.values[0];
            env[v.name] = val;
          });
        }
        break;
      }
      case 'AssignmentStatement': {
        const values = (stmt.init || []).map((n: any) => evalNode(n, env, ctx));
        stmt.variables.forEach((v: any, i: number) => {
          let val = values[i];
          if (val instanceof Multi) val = val.values[0];
          assignTarget(v, val, env, ctx);
        });
        break;
      }
      case 'ReturnStatement': {
        const first = stmt.arguments?.[0];
        if (first) {
          const val = evalNode(first, env, ctx);
          result = val instanceof Multi ? val.values[0] : val;
        }
        return result;
      }
      case 'CallStatement': {
        try {
          evalNode(stmt.expression, env, ctx);
        } catch {
          /* ignore top-level side-effect calls we don't model */
        }
        break;
      }
      case 'IfStatement': {
        // Not used by the data modules, but keep a safe fallback.
        break;
      }
      default:
        break;
    }
  }
  if (name && ctx.cache.has(name)) return ctx.cache.get(name);
  return result;
}

/** Evaluate a Lua data module into plain JS values. */
export function evalLuaModule(source: string, modules: Record<string, string> = {}): any {
  const ctx: Ctx = { modules, cache: new Map(), depth: 0 };
  return evaluateLua(source, ctx);
}
