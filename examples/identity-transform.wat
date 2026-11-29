(module
  ;; Pure in-place UTF-8 identity transform; no WASI or host imports.
  (memory (export "memory") 1 16)
  (func (export "transform") (param $ptr i32) (param $len i32) (result i32)
    local.get $len
  )
)
