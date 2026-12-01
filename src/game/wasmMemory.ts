/**
 * Zero-copy linear-memory typed array views backed directly by Rust WASM memory.
 *
 * Automatically refreshes underlying views whenever `WebAssembly.Memory.buffer`
 * detaches after heap growth (`memory.grow`).
 */
export class WasmMemoryViews {
  private memory: WebAssembly.Memory;

  constructor(memory: WebAssembly.Memory) {
    this.memory = memory;
  }

  public get buffer(): ArrayBuffer {
    return this.memory.buffer;
  }

  public f32(ptr: number, len: number): Float32Array {
    return new Float32Array(this.memory.buffer, ptr, len);
  }

  public f64(ptr: number, len: number): Float64Array {
    return new Float64Array(this.memory.buffer, ptr, len);
  }
}
