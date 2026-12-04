/**
 * Zero-copy linear-memory typed array views backed directly by Rust WASM memory.
 *
 * Layout constants mirrored from `rust/juragan_core/src/world_sim.rs`:
 * - `VEHICLE_STRIDE = 9`: `[x, y, currentSpeed, wheelRot, isBraking, dir, halfLength, wheelRadius, currentZ]`
 * - `VEHICLE_BOX_STRIDE = 6`: `[x, currentZ, halfLength, halfWidth, dir, currentSpeed]`
 * - `TRAFFIC_TELEMETRY_LEN = 14`
 * - `STORE_TELEMETRY_LEN = 20` (`[16]` = `lifeTier`, `[17]` = `propertyStage`)
 */
export const VEHICLE_STRIDE = 9;
export const VEHICLE_BOX_STRIDE = 6;
export const TRAFFIC_TELEMETRY_LEN = 14;
export const STORE_TELEMETRY_LEN = 20;

export interface VehicleBoxSlice {
  x: number;
  z: number;
  halfLength: number;
  halfWidth: number;
  dir: number;
  speed: number;
}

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

  public readVehicleBoxes(ptr: number, len: number, out?: VehicleBoxSlice[]): VehicleBoxSlice[] {
    const raw = this.f32(ptr, len);
    const count = Math.floor(len / VEHICLE_BOX_STRIDE);
    const result = out ?? [];
    result.length = count;
    for (let i = 0; i < count; i++) {
      const b = i * VEHICLE_BOX_STRIDE;
      const existing = result[i];
      if (existing) {
        existing.x = raw[b];
        existing.z = raw[b + 1];
        existing.halfLength = raw[b + 2];
        existing.halfWidth = raw[b + 3];
        existing.dir = raw[b + 4];
        existing.speed = raw[b + 5];
      } else {
        result[i] = {
          x: raw[b],
          z: raw[b + 1],
          halfLength: raw[b + 2],
          halfWidth: raw[b + 3],
          dir: raw[b + 4],
          speed: raw[b + 5],
        };
      }
    }
    return result;
  }
}
