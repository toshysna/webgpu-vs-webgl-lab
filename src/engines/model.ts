// Adaptation des chargeurs v7. Les deux API partagent une géométrie intercalée
// et les mêmes pixels décodés. Aucun chemin contenu dans un GLB ne quitte la page.
import { mat4, mat3, vec3 } from 'gl-matrix';
import type { Part, Picture, Model } from './types';
const pixel = (r: number, g: number, b: number): Picture => ({
  width: 1,
  height: 1,
  pixels: new Uint8Array([r, g, b, 255]),
});
const white = pixel(255, 255, 255),
  flat = pixel(128, 128, 255);
const invalid = () => new Error('GLB incomplet ou invalide.');
export async function decode(buffer: ArrayBuffer): Promise<Model> {
  const dv = new DataView(buffer);
  const u = (i: number) => dv.getUint32(i, true);
  if (
    buffer.byteLength < 28 ||
    u(0) !== 0x46546c67 ||
    u(4) !== 2 ||
    u(8) !== buffer.byteLength ||
    u(16) !== 0x4e4f534a
  )
    throw new Error('Choisis un fichier GLB 2.0 autonome.');
  const offset = u(12) + 28;
  if (
    offset > buffer.byteLength ||
    u(offset - 4) !== 0x004e4942 ||
    offset + u(offset - 8) > buffer.byteLength
  )
    throw invalid();
  const g = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, u(12))));
  if (g.extensionsRequired?.some((k: string) => /draco|meshopt|basisu|instancing/i.test(k)))
    throw new Error('Ce GLB nécessite une extension. Exporte une version sans compression ni instanciation.');
  function range(i: number) {
    const view = g.bufferViews[i],
      start = offset + (view.byteOffset ?? 0);
    if (
      view.buffer !== 0 ||
      start < offset ||
      start + view.byteLength > buffer.byteLength ||
      view.byteLength < 0
    )
      throw invalid();
    return { start, length: view.byteLength, stride: view.byteStride };
  }
  function attribute(i: number, channels: number[]) {
    const a = g.accessors[i],
      n = ['', 'SCALAR', 'VEC2', 'VEC3', 'VEC4'].indexOf(a.type);
    if (a.sparse) throw new Error('Les accesseurs sparse ne sont pas pris en charge.');
    const { start, length, stride } = range(a.bufferView);
    const type = a.componentType,
      size = [1, 1, 2, 2, 0, 4, 4][type - 5120],
      step = stride ?? size * n;
    const skip = a.byteOffset ?? 0;
    if (
      !size ||
      !channels.includes(n) ||
      skip < 0 ||
      !Number.isSafeInteger(a.count) ||
      a.count <= 0 ||
      step < size * n ||
      skip + (a.count - 1) * step + n * size > length
    )
      throw invalid();
    const scale = a.normalized ? [127, 255, 32767, 65535, 0, 4294967295, 1][type - 5120] : 1;
    return {
      n,
      count: a.count as number,
      get: (v: number, c = 0) => {
        const p = start + skip + v * step + c * size;
        const val =
          type === 5126
            ? dv.getFloat32(p, true)
            : type === 5125
              ? dv.getUint32(p, true)
              : type === 5123
                ? dv.getUint16(p, true)
                : type === 5122
                  ? dv.getInt16(p, true)
                  : type === 5121
                    ? dv.getUint8(p)
                    : dv.getInt8(p);
        if (!Number.isFinite(val)) throw invalid();
        return val / scale;
      },
    };
  }
  const images = new Map<number, Picture>();
  let bytes = 0;
  async function texture(info: any, fallback: Picture) {
    if (info == null) return fallback;
    const id = g.textures[info.index].source,
      image = g.images[id];
    if (images.has(id)) return images.get(id)!;
    if (image.bufferView == null) throw new Error('Les images doivent être intégrées au GLB.');
    const { start, length } = range(image.bufferView);
    const bitmap = await createImageBitmap(
      new Blob([new Uint8Array(buffer, start, length)], { type: image.mimeType }),
    );
    const { width, height } = bitmap;
    try {
      if (width > 8192 || height > 8192 || bytes + width * height * 4 > 512e6)
        throw new Error('Textures trop grandes.');
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(bitmap, 0, 0);
      const pixels = new Uint8Array(ctx.getImageData(0, 0, width, height).data.buffer);
      const pic = { pixels, width, height };
      images.set(id, pic);
      bytes += pixels.byteLength;
      return pic;
    } finally {
      bitmap.close();
    }
  }
  const parts: Part[] = [],
    seen = new Set<number>();
  const lo = vec3.fromValues(Infinity, Infinity, Infinity),
    hi = vec3.fromValues(-Infinity, -Infinity, -Infinity);
  let triangles = 0,
    vertices = 0;
  async function node(id: number, parent: mat4, level: number) {
    if (level > 256 || seen.has(id)) throw invalid();
    seen.add(id);
    const nd = g.nodes[id],
      local =
        nd.matrix ??
        mat4.fromRotationTranslationScale(
          mat4.create(),
          nd.rotation ?? [0, 0, 0, 1],
          nd.translation ?? [0, 0, 0],
          nd.scale ?? [1, 1, 1],
        );
    const world = mat4.multiply(mat4.create(), parent, local),
      normal = mat3.normalFromMat4(mat3.create(), world);
    if (!normal) return;
    for (const child of nd.children ?? []) await node(child, world, level + 1);
    if (nd.mesh == null) return;
    for (const prim of g.meshes[nd.mesh].primitives) {
      if ((prim.mode ?? 4) !== 4) continue;
      const a = prim.attributes;
      const pos = attribute(a.POSITION, [3]),
        idx = prim.indices != null ? attribute(prim.indices, [1]) : null;
      const nor = a.NORMAL != null ? attribute(a.NORMAL, [3]) : null,
        uv = a.TEXCOORD_0 != null ? attribute(a.TEXCOORD_0, [2]) : null;
      const col = a.COLOR_0 != null ? attribute(a.COLOR_0, [3, 4]) : null;
      const count = pos.count,
        len = idx?.count ?? count;
      if (len % 3 || [nor, uv, col].some((x) => x && x.count !== count)) throw invalid();
      bytes += count * 44 + len * 4;
      triangles += len / 3;
      vertices += count;
      if (bytes > 512e6 || triangles > 6000000 || parts.length > 15000)
        throw new Error('Scène trop lourde. Essaie un GLB simplifié.');
      const data = new Float32Array(count * 11),
        indices = new Uint32Array(len),
        p = vec3.create();
      for (let j = 0; j < count; j++) {
        const o = j * 11;
        vec3.set(p, pos.get(j), pos.get(j, 1), pos.get(j, 2));
        vec3.transformMat4(p, p, world);
        vec3.min(lo, lo, p);
        vec3.max(hi, hi, p);
        data.set(p, o);
        if (nor) {
          vec3.set(p, nor.get(j), nor.get(j, 1), nor.get(j, 2));
          vec3.transformMat3(p, p, normal);
          vec3.normalize(p, p);
          data.set(p, o + 3);
        }
        if (uv) {
          data[o + 6] = uv.get(j);
          data[o + 7] = uv.get(j, 1);
        }
        for (let c = 0; c < 3; c++) data[o + 8 + c] = col?.get(j, c) ?? 1;
      }
      const flip = mat4.determinant(world) < 0;
      for (let j = 0; j < len; j++) {
        const v = idx ? idx.get(j) : j;
        if (!Number.isInteger(v) || v < 0 || v >= count) throw invalid();
        indices[flip ? j + 2 - 2 * (j % 3) : j] = v;
      }
      if (!nor) {
        for (let i = 0; i < len; i += 3) {
          const a = 11 * indices[i],
            b = 11 * indices[i + 1],
            c = 11 * indices[i + 2];
          const dx = data[b] - data[a],
            dy = data[b + 1] - data[a + 1],
            dz = data[b + 2] - data[a + 2];
          const ex = data[c] - data[a],
            ey = data[c + 1] - data[a + 1],
            ez = data[c + 2] - data[a + 2];
          for (let k = i; k < i + 3; k++) {
            const o = 11 * indices[k] + 3;
            data[o] += dy * ez - dz * ey;
            data[o + 1] += dz * ex - dx * ez;
            data[o + 2] += dx * ey - dy * ex;
          }
        }
        for (let o = 3; o < data.length; o += 11) {
          vec3.set(p, data[o], data[o + 1], data[o + 2]);
          data.set(vec3.normalize(p, p), o);
        }
      }
      const mat = g.materials?.[prim.material],
        m = mat?.pbrMetallicRoughness ?? {};
      const maps = [
        await texture(m.baseColorTexture, white),
        await texture(m.metallicRoughnessTexture, white),
        await texture(mat?.normalTexture, flat),
      ];
      parts.push({
        data,
        indices,
        maps,
        color: m.baseColorFactor ?? [1, 1, 1, 1],
        metal: m.metallicFactor ?? 1,
        rough: m.roughnessFactor ?? 1,
      });
    }
  }
  for (const id of g.scenes[g.scene ?? 0].nodes) await node(id, mat4.create(), 0);
  if (!triangles) throw new Error('Aucun maillage triangulé dans cette scène.');
  const center = vec3.lerp(vec3.create(), lo, hi, 0.5);
  let r2 = 0;
  for (const { data } of parts)
    for (let i = 0; i < data.length; i += 11) {
      const x = (data[i] -= center[0]),
        y = (data[i + 1] -= center[1]),
        z = (data[i + 2] -= center[2]);
      r2 = Math.max(r2, x * x + y * y + z * z);
    }
  if (!(r2 > 0 && isFinite(r2))) throw invalid();
  const scale = 1 / Math.sqrt(r2);
  for (const { data } of parts)
    for (let i = 0; i < data.length; i += 11) {
      data[i] *= scale;
      data[i + 1] *= scale;
      data[i + 2] *= scale;
    }
  return { parts, vertices, triangles, bytes };
}
