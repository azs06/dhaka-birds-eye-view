import * as THREE from "three";

// Plain painted surfaces differ only in colour and the two PBR factors.
// Bake those constants per vertex so adjoining parts can share a single draw.
// Keep windows, cutouts, foliage and any special shader on their own paths.
export function createMasonryBatch() {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true });
  material.onBeforeCompile = shader => {
    shader.vertexShader = "varying vec2 finishFactors;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\nfinishFactors = uv;",
    );
    shader.fragmentShader = "varying vec2 finishFactors;\n" + shader.fragmentShader
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = finishFactors.x;")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = finishFactors.y;");
  };
  const compatible = new WeakMap<THREE.Material, boolean>();
  function plain(source: THREE.MeshStandardMaterial) {
    const cached = compatible.get(source);
    if (cached !== undefined) return cached;
    const ok = source.type === "MeshStandardMaterial" && !source.transparent && !source.wireframe
      && !source.polygonOffset && source.side === THREE.FrontSide && source.depthWrite && source.depthTest
      && !source.alphaTest && source.opacity === 1 && !source.vertexColors && !source.flatShading
      && source.emissive.getHex() === 0 && source.fog && source.toneMapped
      && source.onBeforeCompile === THREE.Material.prototype.onBeforeCompile
      && !Object.values(source).some(value => value instanceof THREE.Texture);
    compatible.set(source, ok);
    return ok;
  }
  return (source: THREE.Material, geometry: THREE.BufferGeometry) => {
    if (!(source instanceof THREE.MeshStandardMaterial) || !plain(source)) return source;
    const count = geometry.attributes.position.count;
    const colors = new Float32Array(count * 3);
    const finish = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      source.color.toArray(colors, i * 3);
      finish[i * 2] = source.roughness;
      finish[i * 2 + 1] = source.metalness;
    }
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute("uv", new THREE.BufferAttribute(finish, 2));
    return material;
  };
}
