#!/usr/bin/env python3
"""Restricted Python-syntax text transforms. Untrusted source is NEVER exec/eval'ed.

The host runs this trusted worker in a separate, timeout-limited Python -I -S
process. Only the AST subset below is interpreted; this is NOT full Python
plugin compatibility and is not an operating-system sandbox.
"""
import ast
import json
import re
import sys

MAX_INPUT_BYTES = 32768
MAX_SOURCE = 16384
MAX_TEXT = 4096
MAX_NODES = 160
MAX_DEPTH = 20
METHOD_ARITY = {
    "upper": 0, "lower": 0, "title": 0, "capitalize": 0,
    "casefold": 0, "swapcase": 0, "strip": 0, "lstrip": 0,
    "rstrip": 0, "replace": 2, "startswith": 1, "endswith": 1,
}
NAME = re.compile(r"[a-z][a-z0-9_]{0,31}\Z", flags=re.ASCII)


class Rejected(ValueError):
    pass


def _valid_name(name):
    return bool(NAME.fullmatch(name)) and "__" not in name


def _validate_expr(node, depth=0):
    if depth > MAX_DEPTH:
        raise Rejected("Expression too deep")
    if isinstance(node, ast.Constant):
        if type(node.value) not in (str, bool) or (
            isinstance(node.value, str) and len(node.value) > 256
        ):
            raise Rejected("Only short strings and booleans are allowed")
        return
    if isinstance(node, ast.Name):
        if not _valid_name(node.id):
            raise Rejected("Invalid variable name")
        return
    if isinstance(node, ast.BinOp) and isinstance(node.op, ast.Add):
        _validate_expr(node.left, depth + 1)
        _validate_expr(node.right, depth + 1)
        return
    if isinstance(node, ast.UnaryOp) and isinstance(node.op, ast.Not):
        _validate_expr(node.operand, depth + 1)
        return
    if isinstance(node, ast.BoolOp) and isinstance(node.op, (ast.And, ast.Or)):
        if not 2 <= len(node.values) <= 4:
            raise Rejected("Invalid boolean expression")
        for value in node.values:
            _validate_expr(value, depth + 1)
        return
    if isinstance(node, ast.Compare) and len(node.ops) == 1 and isinstance(
        node.ops[0], (ast.Eq, ast.NotEq)
    ):
        _validate_expr(node.left, depth + 1)
        _validate_expr(node.comparators[0], depth + 1)
        return
    if isinstance(node, ast.IfExp):
        for child in (node.test, node.body, node.orelse):
            _validate_expr(child, depth + 1)
        return
    if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute):
        attr = node.func.attr
        if attr not in METHOD_ARITY or node.keywords or len(node.args) != METHOD_ARITY[attr]:
            raise Rejected("Method is outside the text-only allowlist")
        _validate_expr(node.func.value, depth + 1)
        for arg in node.args:
            _validate_expr(arg, depth + 1)
        return
    raise Rejected("Unsupported Python expression")


def _validate_statements(statements, depth=0):
    if depth > MAX_DEPTH or not statements:
        raise Rejected("Invalid transform body")
    for stmt in statements:
        if isinstance(stmt, ast.Return) and stmt.value is not None:
            _validate_expr(stmt.value, depth + 1)
        elif isinstance(stmt, ast.Assign) and len(stmt.targets) == 1 and isinstance(
            stmt.targets[0], ast.Name
        ):
            name = stmt.targets[0].id
            if name == "text" or not _valid_name(name):
                raise Rejected("Immutable text input or unsafe assignment")
            _validate_expr(stmt.value, depth + 1)
        elif isinstance(stmt, ast.If):
            _validate_expr(stmt.test, depth + 1)
            _validate_statements(stmt.body, depth + 1)
            if stmt.orelse:
                _validate_statements(stmt.orelse, depth + 1)
        else:
            raise Rejected("Unsupported Python statement")


def validate(source):
    if not isinstance(source, str) or not 0 < len(source.encode("utf-8")) <= MAX_SOURCE:
        raise Rejected("Plugin must be UTF-8 and at most 16 KiB")
    try:
        tree = ast.parse(source, mode="exec")
    except (SyntaxError, ValueError, RecursionError) as error:
        raise Rejected("Invalid Python syntax") from error
    if len(list(ast.walk(tree))) > MAX_NODES:
        raise Rejected("Plugin is too complex")
    if len(tree.body) != 1 or not isinstance(tree.body[0], ast.FunctionDef):
        raise Rejected("Only def transform(text) is allowed")
    fn = tree.body[0]
    args = fn.args
    if (fn.name != "transform" or fn.decorator_list or fn.returns is not None
        or args.posonlyargs or args.kwonlyargs or args.vararg or args.kwarg
        or args.defaults or args.kw_defaults or len(args.args) != 1
        or args.args[0].arg != "text" or args.args[0].annotation is not None
        or fn.type_comment is not None):
        raise Rejected("Signature must be def transform(text)")
    _validate_statements(fn.body)
    return fn


def _limited(value):
    if isinstance(value, str) and len(value) > MAX_TEXT:
        raise Rejected("Text exceeds 4096 characters")
    return value


def _eval(node, env, depth=0):
    if depth > MAX_DEPTH:
        raise Rejected("Expression too deep")
    if isinstance(node, ast.Constant):
        return node.value
    if isinstance(node, ast.Name):
        if node.id not in env:
            raise Rejected("Unknown variable")
        return env[node.id]
    if isinstance(node, ast.BinOp):
        left, right = _eval(node.left, env, depth + 1), _eval(node.right, env, depth + 1)
        if not isinstance(left, str) or not isinstance(right, str):
            raise Rejected("Only string concatenation is allowed")
        return _limited(left + right)
    if isinstance(node, ast.UnaryOp):
        return not bool(_eval(node.operand, env, depth + 1))
    if isinstance(node, ast.BoolOp):
        if isinstance(node.op, ast.And):
            return all(bool(_eval(item, env, depth + 1)) for item in node.values)
        return any(bool(_eval(item, env, depth + 1)) for item in node.values)
    if isinstance(node, ast.Compare):
        left = _eval(node.left, env, depth + 1)
        right = _eval(node.comparators[0], env, depth + 1)
        equal = left == right
        return equal if isinstance(node.ops[0], ast.Eq) else not equal
    if isinstance(node, ast.IfExp):
        branch = node.body if bool(_eval(node.test, env, depth + 1)) else node.orelse
        return _eval(branch, env, depth + 1)
    if isinstance(node, ast.Call):
        target = _eval(node.func.value, env, depth + 1)
        if not isinstance(target, str):
            raise Rejected("Methods operate on strings only")
        args = [_eval(arg, env, depth + 1) for arg in node.args]
        if not all(isinstance(arg, str) for arg in args):
            raise Rejected("String arguments required")
        result = getattr(target, node.func.attr)(*args)
        return _limited(result)
    raise Rejected("Invalid expression")


def _run(statements, env, depth=0):
    if depth > MAX_DEPTH:
        raise Rejected("Too much nesting")
    for stmt in statements:
        if isinstance(stmt, ast.Return):
            return True, _eval(stmt.value, env, depth + 1)
        if isinstance(stmt, ast.Assign):
            env[stmt.targets[0].id] = _eval(stmt.value, env, depth + 1)
        elif isinstance(stmt, ast.If):
            branch = stmt.body if bool(_eval(stmt.test, env, depth + 1)) else stmt.orelse
            if branch:
                finished, result = _run(branch, env, depth + 1)
                if finished:
                    return True, result
    return False, None


def transform(source, text):
    fn = validate(source)
    if not isinstance(text, str) or len(text) > MAX_TEXT:
        raise Rejected("Input text exceeds limit")
    finished, output = _run(fn.body, {"text": text})
    if not finished or not isinstance(output, str):
        raise Rejected("transform must return a string")
    return _limited(output)


def main():
    try:
        raw = sys.stdin.buffer.read(MAX_INPUT_BYTES + 1)
        if len(raw) > MAX_INPUT_BYTES:
            raise Rejected("Request exceeds limit")
        request = json.loads(raw)
        if not isinstance(request, dict) or set(request) != {"mode", "source", "text"}:
            raise Rejected("Invalid worker request")
        if request["mode"] == "validate":
            validate(request["source"])
            reply = {"ok": True}
        elif request["mode"] == "run":
            reply = {"ok": True, "text": transform(request["source"], request["text"])}
        else:
            raise Rejected("Unknown operation")
    except (Rejected, ValueError, TypeError, KeyError, RuntimeError, RecursionError) as error:
        reply = {"ok": False, "error": str(error)[:160]}
    except Exception:
        reply = {"ok": False, "error": "Worker refused invalid input"}
    sys.stdout.write(json.dumps(reply, ensure_ascii=False, separators=(",", ":")))


if __name__ == "__main__":
    main()
